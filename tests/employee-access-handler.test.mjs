import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { employeeAccessHandler, mailerFromEnv, passwordProblem } from '../supabase/functions/_shared/employee-access-handler.js'
import { uid } from './helpers/audit-db.mjs'
import { workDatabase } from './helpers/work-db.mjs'

// employee-access handler against the real SQL (PGlite). The fake client runs RPCs as service_role, keeps an
// in-memory Auth admin API (create / update / delete / ban) mirrored into auth.users, and the mailer is a capture sink.
const ORIGIN = 'https://app.example.test'
function harness(h) {
 const auth = new Map(), sent = [], logs = []
 const rpc = async (name, args) => {
  try { await h.db.exec('RESET ROLE; SET ROLE service_role'); const k = Object.keys(args); return { data: (await h.db.query(`SELECT public.${name}(${k.map((x, i) => `${x}=>$${i + 1}`).join(',')}) v`, Object.values(args))).rows[0].v, error: null } }
  catch (e) { return { data: null, error: { message: e.message } } } finally { await h.db.exec('RESET ROLE') }
 }
 const client = { rpc, auth: {
  getUser: async jwt => ({ data: { user: jwt.startsWith('session-') ? { id: jwt.slice(8) } : null }, error: null }),
  admin: {
   createUser: async ({ email, password }) => { const id = randomUUID(); auth.set(id, { email, password, banned: false }); await h.db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)', [id, email]); return { data: { user: { id } }, error: null } },
   updateUserById: async (id, patch) => { const u = auth.get(id) || { email: null }; if (patch.password) u.password = patch.password; if (patch.ban_duration) u.banned = patch.ban_duration !== 'none'; auth.set(id, u); return { data: {}, error: null } },
   deleteUser: async id => { auth.delete(id); await h.db.query('DELETE FROM auth.users WHERE id=$1', [id]); return { error: null } },
  } } }
 const handler = employeeAccessHandler({ env: k => ({ INVITATION_APP_URL: ORIGIN + '/' })[k], createClient: () => client, mailer: { transport: 'capture', send: async m => sent.push(m) }, log: (...a) => logs.push(a) })
 const call = (body, session) => handler(new Request('https://fn.test/employee-access', { method: 'POST', headers: { origin: ORIGIN, ...(session ? { authorization: `Bearer session-${session}` } : {}) }, body: JSON.stringify(body) }))
 return { auth, sent, logs, call }
}
const linkToken = text => new URL(text.match(/https:\S+/)[0]).searchParams.get('invite')

test('employee-access: invite → e-mail with link → password set → login account linked; replay, resend and expiry fail safely', async t => {
 const h = await workDatabase(); t.after(() => h.db.close())
 await h.db.exec(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"))`)
 await h.as(6); const emp = (await h.cmd('admin_employee_save', { name: 'Marta New', role: 'specialist', active: true, email: 'marta@example.com', manager_id: 2 })).id
 const x = harness(h)
 assert.equal((await x.call({ action: 'invite', employee_id: emp, email: 'marta@example.com' })).status, 401)
 assert.equal((await x.call({ action: 'invite', employee_id: emp, email: 'marta@example.com' }, uid(2))).status, 403) // manager: no admin right
 let res = await x.call({ action: 'invite', employee_id: emp, email: 'marta@example.com' }, uid(6)); assert.equal(res.status, 200)
 assert.equal(x.sent.length, 1); assert.equal(x.sent[0].to, 'marta@example.com'); assert.match(x.sent[0].text, /72 години/)
 const first = linkToken(x.sent[0].text)
 assert.equal((await (await x.call({ action: 'accept_check', token: first })).json()).state, 'valid')
 // resend invalidates the first link
 await x.call({ action: 'resend', employee_id: emp, email: 'marta@example.com' }, uid(6)); const second = linkToken(x.sent[1].text)
 assert.deepEqual(await (await x.call({ action: 'accept_check', token: first })).json(), { state: 'revoked', email: null })
 assert.equal((await x.call({ action: 'accept', token: first, password: 'Secret-pass-123' })).status, 410)
 // weak password refused, then accepted
 assert.equal((await x.call({ action: 'accept', token: second, password: 'short' })).status, 400)
 res = await x.call({ action: 'accept', token: second, password: 'Secret-pass-123' }); assert.equal(res.status, 200)
 const linked = (await h.sql('SELECT auth_user_id FROM public."Employees" WHERE id=$1', [emp]))[0].auth_user_id
 assert.equal(x.auth.get(linked).password, 'Secret-pass-123'); assert.equal(x.auth.get(linked).email, 'marta@example.com')
 // single use
 assert.equal((await x.call({ action: 'accept', token: second, password: 'Other-pass-456' })).status, 410); assert.equal(x.auth.get(linked).password, 'Secret-pass-123')
 // the new employee is in the manager's team (У-002) and can work with tasks
 await h.as(2); const team = await h.cmd('create', { title: 'For Marta', assigned_to_employee_id: emp }); assert.equal(team.assigned_to_employee_id, emp)
 // nothing secret in logs
 assert.ok(x.logs.every(([, e]) => !JSON.stringify(e).match(/invite=|Secret-pass|marta@/)))
 // expiry
 const late = (await (await h.as(6), h.cmd('admin_employee_save', { name: 'Late Joiner', role: 'specialist', active: true, email: 'late@example.com' }))).id
 await x.call({ action: 'invite', employee_id: late, email: 'late@example.com' }, uid(6))
 await h.sql(`UPDATE app_private.employee_invitation_tokens SET created_at=now()-interval '80 hours',expires_at=now()-interval '8 hours' WHERE employee_id=$1`, [late])
 const expired = linkToken(x.sent.at(-1).text)
 assert.deepEqual(await (await x.call({ action: 'accept_check', token: expired })).json(), { state: 'expired', email: null })
 assert.equal((await x.call({ action: 'accept', token: expired, password: 'Secret-pass-123' })).status, 410)
 assert.equal((await x.call({ action: 'accept_check', token: 'x'.repeat(43) })).status, 200)
})

test('employee-access: deactivation bans the login (sessions revoked), reactivation lifts it; refused while still active', async t => {
 const h = await workDatabase(); t.after(() => h.db.close())
 const x = harness(h); x.auth.set(uid(5), { email: 'five@example.invalid' })
 assert.equal((await x.call({ action: 'revoke', employee_id: 5 }, uid(6))).status, 409) // still active
 await h.as(6); await h.cmd('employee_deactivate', { employee_id: 5 })
 assert.equal((await x.call({ action: 'revoke', employee_id: 5 }, uid(2))).status, 403)
 assert.equal((await x.call({ action: 'revoke', employee_id: 5 }, uid(6))).status, 200); assert.equal(x.auth.get(uid(5)).banned, true)
 await h.as(6); await h.cmd('employee_reactivate', { employee_id: 5 })
 assert.equal((await x.call({ action: 'restore', employee_id: 5 }, uid(6))).status, 200); assert.equal(x.auth.get(uid(5)).banned, false)
 assert.deepEqual((await h.sql(`SELECT event_type FROM app_private.employee_access_events WHERE employee_id=5 ORDER BY id`)).map(e => e.event_type), ['DEACTIVATED', 'SESSIONS_REVOKED', 'REACTIVATED', 'SIGN_IN_RESTORED'])
})

test('mail transport selection: sink only outside production, SMTP needs every owner-supplied setting', () => {
 assert.throws(() => mailerFromEnv(k => ({ MAIL_TRANSPORT: 'sink', APP_ENV: 'production' })[k], { db: {} }), /not allowed in production/)
 assert.equal(mailerFromEnv(k => ({ MAIL_TRANSPORT: 'sink', APP_ENV: 'uat' })[k], { db: {} }).transport, 'sink')
 assert.throws(() => mailerFromEnv(k => ({ MAIL_TRANSPORT: 'smtp', SMTP_HOST: 'h' })[k], { db: {}, smtp: () => {} }), /missing SMTP_PORT/)
 assert.equal(passwordProblem('Secret-pass-123'), ''); assert.equal(passwordProblem('onlyletterslong'), 'WEAK_PASSWORD')
})

// ADDITIONAL_APP_ORIGINS (TEST: the owner's local dev server). The browser gets its own origin back only when allowed;
// http is accepted for localhost / 127.0.0.1 outside production; the invitation link opens the app the inviter uses.
test('employee-access origins: additional allowed origins, local http only outside production, everything else refused', async t => {
 const preflight = (env, origin) => employeeAccessHandler({ env: k => env[k], createClient: () => ({}), mailer: { send: async () => {} } })(new Request('https://fn.test/employee-access', { method: 'OPTIONS', headers: { origin } }))
 const env = { INVITATION_APP_URL: ORIGIN + '/', ADDITIONAL_APP_ORIGINS: 'http://localhost:5173, http://127.0.0.1:5173,https://preview.example.test,http://evil.example.com,https://x.test/path,not a url' }
 for (const o of ['http://localhost:5173', 'http://127.0.0.1:5173', 'https://preview.example.test', ORIGIN]) {
  const r = await preflight(env, o); assert.equal(r.status, 204, o); assert.equal(r.headers.get('access-control-allow-origin'), o)
 }
 for (const o of ['http://evil.example.com', 'https://x.test', 'http://localhost:3000', 'https://attacker.test']) assert.equal((await preflight(env, o)).status, 403, o)
 // production: no plain-http local origins, even if configured
 const prod = { ...env, APP_ENV: 'production' }
 assert.equal((await preflight(prod, 'http://localhost:5173')).status, 403)
 assert.equal((await preflight(prod, 'https://preview.example.test')).status, 204)
 // without INVITATION_APP_URL the function stays closed whatever else is listed
 assert.equal((await preflight({ ADDITIONAL_APP_ORIGINS: 'http://localhost:5173' }, 'http://localhost:5173')).status, 503)
 // an invitation sent from the local dev server carries a local link
 const h = await workDatabase(); t.after(() => h.db.close())
 await h.db.exec(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"))`)
 await h.as(6); const emp = (await h.cmd('admin_employee_save', { name: 'Local Link', role: 'specialist', active: true, email: 'local.link@example.com' })).id
 const sent = []
 const rpc = async (name, args) => { try { await h.db.exec('RESET ROLE; SET ROLE service_role'); const k = Object.keys(args); return { data: (await h.db.query(`SELECT public.${name}(${k.map((x, i) => `${x}=>$${i + 1}`).join(',')}) v`, Object.values(args))).rows[0].v, error: null } } catch (e) { return { data: null, error: { message: e.message } } } finally { await h.db.exec('RESET ROLE') } }
 const client = { rpc, auth: { getUser: async jwt => ({ data: { user: { id: jwt.slice(8) } }, error: null }) } }
 const handler = employeeAccessHandler({ env: k => env[k], createClient: () => client, mailer: { send: async m => sent.push(m) }, log: () => {} })
 const r = await handler(new Request('https://fn.test/employee-access', { method: 'POST', headers: { origin: 'http://localhost:5173', authorization: `Bearer session-${uid(6)}` }, body: JSON.stringify({ action: 'invite', employee_id: emp, email: 'local.link@example.com' }) }))
 assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:5173')
 assert.match(sent[0].text, /http:\/\/localhost:5173\/\?invite=[A-Za-z0-9_-]{40,}/)
 // РБ-040: sent from the standalone Work entry → the link opens /robota/; any other value keeps the root path
 const again = async entry => handler(new Request('https://fn.test/employee-access', { method: 'POST', headers: { origin: 'http://localhost:5173', authorization: `Bearer session-${uid(6)}` }, body: JSON.stringify({ action: 'resend', employee_id: emp, email: 'local.link@example.com', entry }) }))
 assert.equal((await again('work')).status, 200)
 assert.match(sent[1].text, /http:\/\/localhost:5173\/robota\/\?invite=[A-Za-z0-9_-]{40,}/)
 assert.equal((await again('https://evil.example/')).status, 200)
 assert.match(sent[2].text, /http:\/\/localhost:5173\/\?invite=[A-Za-z0-9_-]{40,}/)
})
