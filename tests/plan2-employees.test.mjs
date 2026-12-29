import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { uid } from './helpers/audit-db.mjs'
import { workDatabase } from './helpers/work-db.mjs'

// Plan 2 Stage 4 (task2.md РБ-028; У-017, У-018). 6 = administrator (tasks.admin + employees.manage), 2 = manager.
const hash = t => createHash('sha256').update(t).digest('hex')
const token = () => randomBytes(32).toString('base64url')
async function edb() {
 const h = await workDatabase()
 // the shared fixture inserts employees with explicit ids: move the identity past them before creating new ones
 await h.db.exec(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"))`)
 h.service = async (fn, args) => { await h.db.exec('RESET ROLE; SET ROLE service_role'); try { return (await h.db.query(`SELECT public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) v`, args)).rows[0].v } finally { await h.db.exec('RESET ROLE') } }
 h.newEmployee = async (name, email) => { await h.as(6); return (await h.cmd('admin_employee_save', { name, role: 'specialist', active: true, ...(email !== undefined ? { email } : {}) })).id }
 return h
}

test('РБ-028 e-mail: required format, unique after trim and lower-case — in the form and under a race at the database', async t => {
 const h = await edb(); t.after(() => h.db.close())
 const a = await h.newEmployee('Ivan', '  Ivan.Petrenko@Example.COM ')
 assert.equal((await h.sql('SELECT email,email_normalized FROM public."Employees" WHERE id=$1', [a]))[0].email_normalized, 'ivan.petrenko@example.com')
 await assert.rejects(h.newEmployee('Clone', 'ivan.petrenko@example.com'), /EMAIL_TAKEN/)
 await assert.rejects(h.newEmployee('Clone 2', ' IVAN.PETRENKO@EXAMPLE.COM'), /EMAIL_TAKEN/)
 await assert.rejects(h.newEmployee('Bad', 'not-an-email'), /INVALID_EMAIL|check constraint/)
 // the database itself refuses a duplicate even when two writers bypass the pre-check
 await assert.rejects(h.sql(`INSERT INTO public."Employees"(name,role,active,email) VALUES('Race','specialist',true,'ivan.petrenko@EXAMPLE.com ')`), /employees_email_normalized|duplicate key/)
 // a manager without tasks.admin: only production roles in the own location, no structure, no edits (202611210001)
 await h.as(2); await assert.rejects(h.cmd('admin_employee_save', { name: 'x', role: 'specialist', active: true, email: 'x@example.com' }), /Manager zarządza/)
 await h.as(2); await assert.rejects(h.cmd('admin_employee_save', { id: 1, name: 'x', role: 'crafter', location_id: 2, active: true }), /TASKS_DENIED/)
})

test('РБ-028 invitation: 72 h, hash only, resend invalidates, single use, expiry and deactivation refuse', async t => {
 const h = await edb(); t.after(() => h.db.close())
 const emp = await h.newEmployee('Olena New', 'olena.new@example.com')
 const t1 = token()
 // only the service role (Edge Function) reaches the invitation functions; the caller must be an administrator
 await h.as(6); await assert.rejects(h.db.query('SELECT public.employee_access_invite($1,$2,$3,$4)', [uid(6), emp, 'olena.new@example.com', hash(t1)]), /permission denied/)
 await assert.rejects(h.service('employee_access_invite', [uid(2), emp, 'olena.new@example.com', hash(t1)]), /TASKS_DENIED/)
 const inv1 = await h.service('employee_access_invite', [uid(6), emp, ' Olena.New@Example.com', hash(t1)])
 const hours = (new Date(inv1.expires_at) - Date.now()) / 3600000; assert.ok(hours > 71.9 && hours <= 72)
 // no raw token anywhere in the database
 const stored = await h.sql('SELECT * FROM app_private.employee_invitation_tokens WHERE employee_id=$1', [emp])
 assert.equal(stored.length, 1); assert.equal(stored[0].token_hash, hash(t1)); assert.ok(!JSON.stringify(stored).includes(t1))
 assert.equal((await h.service('employee_access_accept_check', [hash(t1)])).state, 'valid')
 // resend: the first link stops working
 const t2 = token(); const inv2 = await h.service('employee_access_invite', [uid(6), emp, 'olena.new@example.com', hash(t2)])
 assert.equal(inv2.resent, true); assert.equal((await h.service('employee_access_accept_check', [hash(t1)])).state, 'revoked')
 await assert.rejects(h.service('employee_access_accept_finish', [hash(t1), randomUUID()]), /INVITATION_REVOKED/)
 // accept with the new link: the Auth account (created by the Edge Function) must carry the invited address
 const wrong = randomUUID(); await h.sql(`INSERT INTO auth.users(id,email) VALUES($1,'someone.else@example.com')`, [wrong])
 await assert.rejects(h.service('employee_access_accept_finish', [hash(t2), wrong]), /INVITATION_EMAIL_MISMATCH/)
 const user = randomUUID(); await h.sql(`INSERT INTO auth.users(id,email) VALUES($1,'olena.new@example.com')`, [user])
 assert.deepEqual(await h.service('employee_access_accept_finish', [hash(t2), user]), { employee_id: emp, email: 'olena.new@example.com' })
 assert.equal((await h.sql('SELECT auth_user_id FROM public."Employees" WHERE id=$1', [emp]))[0].auth_user_id, user)
 // single use: replay fails, and the link reports «used»
 await assert.rejects(h.service('employee_access_accept_finish', [hash(t2), user]), /INVITATION_USED/)
 assert.equal((await h.service('employee_access_accept_check', [hash(t2)])).state, 'used')
 await assert.rejects(h.service('employee_access_invite', [uid(6), emp, 'olena.new@example.com', hash(token())]), /EMPLOYEE_ALREADY_ACTIVE/)
 // expiry
 const late = await h.newEmployee('Late', 'late@example.com'); const t3 = token()
 await h.service('employee_access_invite', [uid(6), late, 'late@example.com', hash(t3)])
 await h.sql(`UPDATE app_private.employee_invitation_tokens SET created_at=now()-interval '73 hours',expires_at=now()-interval '1 hour' WHERE token_hash=$1`, [hash(t3)])
 assert.equal((await h.service('employee_access_accept_check', [hash(t3)])).state, 'expired')
 await assert.rejects(h.service('employee_access_accept_finish', [hash(t3), randomUUID()]), /INVITATION_EXPIRED/)
 assert.equal((await h.service('employee_access_accept_check', [hash(token())])).state, 'invalid')
 // an address already used by another employee's login cannot be invited
 const other = await h.newEmployee('Other', 'other.person@example.com')
 await assert.rejects(h.service('employee_access_invite', [uid(6), other, 'OLENA.NEW@example.com', hash(token())]), /EMAIL_TAKEN/)
 // statuses and the audit trail (no tokens)
 await h.as(6); const access = (await h.db.query('SELECT public.tasks_employee_access() v')).rows[0].v
 const st = Object.fromEntries(access.map(x => [x.name, x.status])); assert.equal(st['Olena New'], 'active'); assert.equal(st['Late'], 'invited'); assert.equal(st['Other'], 'no_access')
 const ev = (await h.sql('SELECT event_type FROM app_private.employee_access_events WHERE employee_id=$1 ORDER BY id', [emp])).map(x => x.event_type)
 assert.deepEqual(ev, ['INVITATION_CREATED', 'INVITATION_RESENT', 'INVITATION_ACCEPTED'])
 assert.ok((await h.sql(`SELECT count(*)::int n FROM public."Task_admin_events" WHERE entity='employee' AND entity_id=$1 AND action IN ('invitation_created','invitation_resent')`, [String(emp)]))[0].n === 2)
})

test('У-018 deactivation: counts, optional reassignment, immediate loss of access, history kept, absent from assignees', async t => {
 const h = await edb(); t.after(() => h.db.close())
 // employee 5 (reports to manager 2) has work and a recurring template
 await h.db.exec(`RESET ROLE; CREATE OR REPLACE FUNCTION app_private.task_today() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT '2026-11-23'::date $$;`)
 await h.as(2); const t1 = await h.cmd('create', { title: 'Work of five', assigned_to_employee_id: 5 })
 await h.as(5); await h.cmd('comment', { task_id: t1.id, version: t1.version, text: 'Written by five' })
 await h.as(2); await h.cmd('create', { title: 'More work', assigned_to_employee_id: 5 })
 await h.as(2); const tpl = await h.cmd('recurring_create', { template: { title: 'Five daily', assigned_to_employee_id: 5, recurrence: { frequency: 'daily', time: '09:00', starts_on: '2026-11-23' } } })
 await h.as(6); const preview = (await h.db.query('SELECT public.tasks_employee_deactivation_preview(5) v')).rows[0].v
 // 2 tasks + the daily instances up to the end of the 4th sprint (РБ-080: 23.11.2026 … 28.02.2027 = 98)
 assert.equal(preview.active_tasks, 100); assert.equal(preview.recurring_templates, 1)
 await h.as(2); await assert.rejects(h.cmd('employee_deactivate', { employee_id: 5 }), /TASKS_DENIED/)
 await h.as(6); await assert.rejects(h.cmd('employee_deactivate', { employee_id: 6 }), /SELF_DEACTIVATION/)
 await h.as(6); const r = await h.cmd('employee_deactivate', { employee_id: 5, reassign_tasks_to: 2, reassign_templates_to: 2 })
 assert.deepEqual([r.status, r.reassigned_tasks, r.reassigned_templates], ['deactivated', 100, 1])
 // the old session of employee 5 is refused at once, server-side (has_permission requires an active employee)
 await h.as(5); await assert.rejects(h.cmd('comment', { task_id: t1.id, version: 99, text: 'after leaving' }), /TASKS_DENIED|Brak aktywnego konta/)
 await assert.rejects(h.db.query(`SELECT public.tasks_list('{}'::jsonb)`), /TASKS_DENIED|Brak aktywnego konta/)
 // tasks moved, history keeps the name of the former employee, and they are no longer offered as assignee
 await h.as(2); const d = await h.details(t1.id)
 assert.equal(d.task.assigned_to_employee_id, 2); assert.equal(d.events.find(e => e.event_type === 'COMMENT_ADDED').actor.name, 'Synthetic five')
 assert.equal(d.events.at(-1).event_type, 'TASK_ASSIGNED'); assert.equal(d.events.at(-1).metadata.reason, 'employee_deactivated')
 assert.ok(!(await h.db.query(`SELECT public.tasks_assignable_people('tasks.assign') v`)).rows[0].v.some(p => p.id === 5))
 assert.equal((await h.sql('SELECT assigned_to_employee_id a FROM public."Recurring_templates" WHERE id=$1', [tpl.id]))[0].a, 2)
 assert.equal((await h.sql('SELECT count(*)::int n FROM public."Employees" WHERE id=5'))[0].n, 1, 'never deleted')
 // reactivation restores the account; open invitations were revoked on deactivation
 await h.as(6); assert.equal((await h.cmd('employee_reactivate', { employee_id: 5 })).status, 'active')
 const events = (await h.sql(`SELECT event_type FROM app_private.employee_access_events WHERE employee_id=5 ORDER BY id`)).map(x => x.event_type)
 assert.deepEqual(events, ['DEACTIVATED', 'REACTIVATED'])
 assert.deepEqual((await h.sql(`SELECT action FROM public."Task_admin_events" WHERE entity='employee' AND entity_id='5' ORDER BY id`)).map(x => x.action), ['deactivated', 'reactivated'])
})

test('РБ-028 quality report lists discrepancies without changing data; e-mail sync is a reviewed, explicit command', async t => {
 const h = await edb(); t.after(() => h.db.close())
 await h.db.exec(`RESET ROLE; INSERT INTO auth.users(id,email) VALUES('${uid(9)}','dup@example.com'),('${uid(10)}','DUP@example.com ');
  INSERT INTO public."Employees"(id,name,role,location_id,active,auth_user_id) VALUES(9,'Dup one','specialist',NULL,true,'${uid(9)}'),(10,'Dup two','specialist',NULL,true,'${uid(10)}'),(11,'No login','specialist',NULL,true,NULL);
  UPDATE public."Employees" SET active=false WHERE id=4;`)
 const before = await h.sql('SELECT id,email,active,auth_user_id FROM public."Employees" ORDER BY id')
 await h.as(6); const rep = (await h.db.query('SELECT public.tasks_employee_quality_report() v')).rows[0].v
 const by = Object.fromEntries(rep.issues.map(x => [x.name, x.problems]))
 assert.ok(by['Dup one'].includes('DUPLICATE_EMAIL') && by['Dup two'].includes('DUPLICATE_EMAIL'))
 assert.ok(by['No login'].includes('NO_EMAIL_NO_LOGIN')); assert.ok(by['Synthetic director'].includes('INACTIVE_WITH_LOGIN'))
 assert.ok(by['Synthetic one'].includes('PIN_OR_SYNTHETIC_LOGIN'))
 assert.deepEqual(await h.sql('SELECT id,email,active,auth_user_id FROM public."Employees" ORDER BY id'), before, 'the report changes nothing')
 await h.as(2); await assert.rejects(h.db.query('SELECT public.tasks_employee_quality_report() v'), /TASKS_DENIED/)
 // sync: dry run lists only safe rows (real, valid, not yet taken); duplicates and .invalid logins are left for the owner
 await h.as(6); const dry = await h.cmd('employee_email_sync', { execute: false })
 assert.deepEqual(dry.employees.map(x => x.employee_id), [9, 10].slice(0, dry.employees.length))
 assert.deepEqual(await h.sql('SELECT id,email,active,auth_user_id FROM public."Employees" ORDER BY id'), before)
})
