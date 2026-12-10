import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { uid } from './helpers/audit-db.mjs'
import { workDatabase } from './helpers/work-db.mjs'

// task2.md §12 «Працівники», scenario 1, end to end at the database layer (real migration chain in PGlite):
// create with a manager → invitation (hash only) → acceptance links the login → the employee is in the manager's team.
// The e-mail delivery and the Supabase Auth password step are covered by tests/employee-access-handler.test.mjs
// (Edge handler) and tests/browser/plan2-employees.spec.js (UI); 6 = administrator, 2 = manager.
const hash = t => createHash('sha256').update(t).digest('hex')

test('§12 «Працівники» 1: new employee with a manager → invitation → login linked → in the manager\'s team', async t => {
 const h = await workDatabase(); t.after(() => h.db.close())
 await h.db.exec(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"))`)
 const service = async (fn, args) => { await h.db.exec('RESET ROLE; SET ROLE service_role'); try { return (await h.db.query(`SELECT public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) v`, args)).rows[0].v } finally { await h.db.exec('RESET ROLE') } }
 // administrator creates the employee in the one canonical form, with the manager
 await h.as(6); const created = await h.cmd('admin_employee_save', { name: 'Нова працівниця', role: 'specialist', active: true, email: ' Nova.Pratsivnytsia@Example.com ', manager_id: 2 })
 const emp = created.id
 assert.deepEqual((await h.sql('SELECT email_normalized e, auth_user_id a FROM public."Employees" WHERE id=$1', [emp]))[0], { e: 'nova.pratsivnytsia@example.com', a: null })
 assert.equal((await h.sql('SELECT manager_employee_id m FROM public."Employee_reporting_lines" WHERE employee_id=$1', [emp]))[0].m, 2)
 // before acceptance: status «Немає доступу», not assignable (no login yet)
 await h.as(6); assert.equal((await h.rpc('tasks_employee_access')).find(x => x.name === 'Нова працівниця').status, 'no_access')
 await h.as(2); await assert.rejects(h.cmd('create', { title: 'Too early', assigned_to_employee_id: emp }), /INVALID_ASSIGNEE/)
 // invitation (the Edge Function stores only the hash), then acceptance with the Auth account of the invited address
 const token = randomBytes(32).toString('base64url')
 const inv = await service('employee_access_invite', [uid(6), emp, 'nova.pratsivnytsia@example.com', hash(token)])
 assert.ok(new Date(inv.expires_at) > new Date())
 await h.as(6); assert.equal((await h.rpc('tasks_employee_access')).find(x => x.name === 'Нова працівниця').status, 'invited')
 await h.sql(`INSERT INTO auth.users(id,email) VALUES($1,'nova.pratsivnytsia@example.com')`, [uid(50)])
 assert.deepEqual(await service('employee_access_accept_finish', [hash(token), uid(50)]), { employee_id: emp, email: 'nova.pratsivnytsia@example.com' })
 await h.as(6); assert.equal((await h.rpc('tasks_employee_access')).find(x => x.name === 'Нова працівниця').status, 'active')
 // the manager now assigns work to the new employee and sees it in «Команда»; the employee sees it in «Мої»
 await h.as(2); const task = await h.cmd('create', { title: 'Перше завдання новенької', assigned_to_employee_id: emp })
 const team = await h.list({ view: 'team', show_closed: false })
 assert.equal(team.team_available, true)
 assert.ok(team.items.some(x => x.id === task.id && x.assigned_to_employee_id === emp), 'task of the new direct report is in the manager\'s team view')
 await h.db.exec(`RESET ROLE; SET request.jwt.claim.sub='${uid(50)}'; SET ROLE authenticated;`)
 const mine = await h.list({ view: 'my', show_closed: false })
 assert.deepEqual(mine.items.map(x => x.title), ['Перше завдання новенької'])
 // the administrator journal recorded the creation and the invitation
 const audit = (await h.sql(`SELECT action FROM public."Task_admin_events" WHERE entity='employee' AND entity_id=$1 ORDER BY id`, [String(emp)])).map(x => x.action)
 assert.ok(audit.includes('created') && audit.includes('invitation_created'), JSON.stringify(audit))
})
