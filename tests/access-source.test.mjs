import test from 'node:test'
import assert from 'node:assert/strict'
import { loadEmployeeAccess, resetEmployeeAccessProbe, legacyInvitationsPossible } from '../src/auth/accessSource.js'

// Regression for the TEST PGRST202 reports (tasks_employee_access / auth_email_access): one lookup per screen,
// the right backend, no calls without a session, and a function reported missing is not requested again.
const missing = name => ({ data: null, error: { code: 'PGRST202', message: `Could not find the function public.${name}` } })
function client({ session = true, rpc = {} } = {}) {
 const calls = []
 return { calls,
  auth: { getSession: async () => ({ data: { session: session ? { access_token: 'jwt' } : null } }) },
  rpc: async name => { calls.push(name); const r = rpc[name]; return typeof r === 'function' ? r() : r ?? missing(name) } }
}
test('Plan 2 server: tasks_employee_access rows, legacy never asked', async () => {
 resetEmployeeAccessProbe()
 const c = client({ rpc: { tasks_employee_access: { data: [{ id: 5, status: 'invited' }], error: null } } })
 const r = await loadEmployeeAccess(c)
 assert.equal(r.source, 'plan2'); assert.equal(r.rows.get(5).status, 'invited'); assert.deepEqual(c.calls, ['tasks_employee_access'])
})
test('legacy server (Production release employee_invitation_v1): falls back to auth_email_access once', async () => {
 resetEmployeeAccessProbe()
 const c = client({ rpc: { auth_email_access: { data: [{ employee_id: 6, access_state: 'none', can_invite: true }], error: null } } })
 const r = await loadEmployeeAccess(c)
 assert.equal(r.source, 'legacy'); assert.equal(r.rows.get(6).access_state, 'none'); assert.deepEqual(c.calls, ['tasks_employee_access', 'auth_email_access'])
 // the next screen load does not probe the missing Plan 2 function again
 await loadEmployeeAccess(c); assert.deepEqual(c.calls, ['tasks_employee_access', 'auth_email_access', 'auth_email_access'])
})
test('UAT before 202611190006 (neither installed): source none, and later loads send no request at all', async () => {
 resetEmployeeAccessProbe()
 const c = client()
 assert.deepEqual(await loadEmployeeAccess(c), { source: 'none', reason: 'NOT_INSTALLED' })
 assert.deepEqual(c.calls, ['tasks_employee_access', 'auth_email_access'])
 await loadEmployeeAccess(c); await loadEmployeeAccess(c)
 assert.deepEqual(c.calls, ['tasks_employee_access', 'auth_email_access'], 'no repeated PGRST202 requests')
})
test('no signed-in session: no request is sent (both functions are authenticated-only)', async () => {
 resetEmployeeAccessProbe()
 const c = client({ session: false, rpc: { tasks_employee_access: { data: [], error: null } } })
 assert.deepEqual(await loadEmployeeAccess(c), { source: 'none', reason: 'NO_SESSION' }); assert.deepEqual(c.calls, [])
})
test('other errors are not mistaken for a missing function (the caller keeps the invitation form)', async () => {
 resetEmployeeAccessProbe()
 const c = client({ rpc: { tasks_employee_access: { data: null, error: Object.assign(new Error('TASKS_DENIED'), { code: '42501' }) } } })
 await assert.rejects(loadEmployeeAccess(c), /TASKS_DENIED/)
 await assert.rejects(loadEmployeeAccess(c), /TASKS_DENIED/, 'a permission error is retried on the next load')
})
test('legacy lookup only when the caller may show the legacy UI; concurrent loads share one request', async () => {
 resetEmployeeAccessProbe()
 const c = client()
 assert.deepEqual(await loadEmployeeAccess(c, { legacy: false }), { source: 'none', reason: 'NOT_INSTALLED' })
 assert.deepEqual(c.calls, ['tasks_employee_access'])
 resetEmployeeAccessProbe()
 const d = client({ rpc: { tasks_employee_access: { data: [{ id: 1, status: 'active' }], error: null } } })
 const [a, b] = await Promise.all([loadEmployeeAccess(d), loadEmployeeAccess(d)])
 assert.equal(a.source, 'plan2'); assert.equal(b.source, 'plan2'); assert.deepEqual(d.calls, ['tasks_employee_access'], 'StrictMode double mount → one request')
})
test('D-68: the TEST project never gets an auth_email_access request; other projects keep the legacy fallback', async () => {
 assert.equal(legacyInvitationsPossible('https://meuzkduxttjcuiynsnaa.supabase.co'), false)
 assert.equal(legacyInvitationsPossible('https://meuzkduxttjcuiynsnaa.supabase.co/'), false)
 assert.equal(legacyInvitationsPossible('https://ssheqxdgsmndiutthxvd.supabase.co'), true, 'production has employee_invitation_v1')
 assert.equal(legacyInvitationsPossible('https://auth-tests.supabase.co'), true)
 resetEmployeeAccessProbe()
 const c = client()
 // what the admin screens do on TEST: legacy disabled by the project rule
 assert.deepEqual(await loadEmployeeAccess(c, { legacy: legacyInvitationsPossible('https://meuzkduxttjcuiynsnaa.supabase.co') }), { source: 'none', reason: 'NOT_INSTALLED' })
 assert.deepEqual(c.calls, ['tasks_employee_access'], 'only the required Plan 2 function is probed, once')
})
