import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { workDatabase } from './helpers/work-db.mjs'
import { auditDatabase, uid } from './helpers/audit-db.mjs'
import { rollbackStage3 } from './helpers/stage3.mjs'

// P-6 (202611190008): OWNER > ADMINISTRATOR > every other role — effective permissions and every account path.
// Fixture: 1 specialist (loc 1), 2 manager (loc 2), 4 director, 5 specialist, 6 administrator, 7 owner, 8 expert.
const hash = () => createHash('sha256').update(randomBytes(32)).digest('hex')
async function db() {
 const h = await workDatabase()
 await h.db.exec(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"));
  INSERT INTO auth.users(id,email) VALUES('${uid(20)}','second.admin@example.invalid'),('${uid(21)}','second.owner@example.invalid');`)
 h.save = (args) => h.cmd('admin_employee_save', args)
 h.legacy = (args) => h.db.query('SELECT public.auth_save_employee($1,$2,$3,$4,$5) v', args)
 h.lifecycle = (id, action) => h.db.query('SELECT public.auth_employee_lifecycle($1,$2)', [id, action])
 h.service = async (fn, args) => { await h.db.exec('RESET ROLE; SET ROLE service_role'); try { return (await h.db.query(`SELECT public.${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) v`, args)).rows[0].v } finally { await h.db.exec('RESET ROLE') } }
 h.role = async id => (await h.sql('SELECT role,active FROM public."Employees" WHERE id=$1', [id]))[0]
 return h
}
const perms = async (h, role) => (await h.sql('SELECT permission FROM app_private.role_permissions WHERE role=$1 ORDER BY 1', [role])).map(r => r.permission)

test('P-6: owner permissions are a strict superset of administrator permissions', async t => {
 const h = await db(); t.after(() => h.db.close())
 const admin = await perms(h, 'administrator'), owner = await perms(h, 'owner')
 assert.deepEqual(admin.filter(p => !owner.includes(p)), [], 'administrator has nothing the owner lacks')
 assert.deepEqual(owner.filter(p => !admin.includes(p)), ['access.admin.manage', 'access.owner.manage'])
 for (const p of ['worktime.access', 'worktime.correct', 'worktime.export', 'worktime.read.all', 'worktime.read.scope']) assert.ok(owner.includes(p), p)
 // no other role holds the owner-exclusive permissions
 assert.deepEqual((await h.sql(`SELECT DISTINCT role FROM app_private.role_permissions WHERE permission LIKE 'access.%'`)).map(r => r.role), ['owner'])
 // effective (has_permission) agrees with the table for a signed-in owner and administrator
 await h.as(7); assert.equal(await h.rpc('tasks_context').then(c => c.capabilities.includes('access.owner.manage')), true)
 await h.as(6); assert.equal(await h.rpc('tasks_context').then(c => c.capabilities.includes('access.owner.manage')), false)
})

test('P-6: administrator cannot create, promote to, edit, deactivate or archive owner / administrator accounts', async t => {
 const h = await db(); t.after(() => h.db.close())
 await h.as(6); await assert.rejects(h.save({ name: 'New owner', role: 'owner', active: true, email: 'new.owner@example.com' }), /OWNER_ONLY/)
 await h.as(6); await assert.rejects(h.save({ name: 'New admin', role: 'administrator', active: true, email: 'new.admin@example.com' }), /OWNER_ONLY/)
 await h.as(6); await assert.rejects(h.save({ id: 8, name: 'Synthetic expert', role: 'owner', active: true }), /OWNER_ONLY/, 'promote another account to owner')
 await h.as(6); await assert.rejects(h.save({ id: 8, name: 'Synthetic expert', role: 'administrator', active: true }), /OWNER_ONLY/)
 await h.as(6); await assert.rejects(h.save({ id: 7, name: 'Renamed owner', role: 'owner', active: true }), /OWNER_ONLY/, 'edit the owner')
 await h.as(6); await assert.rejects(h.save({ id: 7, name: 'Synthetic owner', role: 'specialist', active: true }), /OWNER_ONLY/, 'demote the owner')
 await h.as(6); await assert.rejects(h.legacy([7, 'Synthetic owner', 'owner', null, false]), /OWNER_ONLY/, 'legacy RPC: deactivate the owner')
 for (const action of ['deactivate', 'archive']) { await h.as(6); await assert.rejects(h.lifecycle(7, action), /OWNER_ONLY/, action) }
 await h.as(6); await assert.rejects(h.cmd('employee_deactivate', { employee_id: 7 }), /OWNER_ONLY/, 'Plan 2 deactivation')
 // self escalation is refused by the existing self-edit rule and by the guard
 await h.as(6); await assert.rejects(h.save({ id: 6, name: 'Synthetic admin', role: 'owner', active: true }), /Brak uprawnień|SELF_ROLE_CHANGE|OWNER_ONLY/)
 assert.deepEqual(await h.role(7), { role: 'owner', active: true }); assert.deepEqual(await h.role(6), { role: 'administrator', active: true }); assert.equal((await h.role(8)).role, 'expert')
 // invitation and session control of owner/administrator records (service-role Edge paths) are owner-only too
 await h.db.exec(`RESET ROLE; INSERT INTO public."Employees"(id,name,role,location_id,active) VALUES(30,'Unlinked admin','administrator',NULL,true),(31,'Unlinked owner','owner',NULL,true)`)
 for (const target of [30, 31]) await assert.rejects(h.service('employee_access_invite', [uid(6), target, `t${target}@example.com`, hash()]), /OWNER_ONLY/)
 await assert.rejects(h.service('employee_access_session_target', [uid(6), 7]), /OWNER_ONLY/)
 // operator linking cannot attach an Auth account to an owner record on an administrator's behalf
 await h.db.exec('RESET ROLE'); await assert.rejects(h.db.query('SELECT public.auth_link_employee($1,$2,$3)', [uid(6), 31, uid(21)]), /OWNER_ONLY/)
 // ordinary administration still works for the administrator
 await h.as(6); const r = await h.save({ name: 'New cook', role: 'specialist', active: true, email: 'new.cook@example.com' }); assert.ok(r.id)
 await h.as(6); await h.save({ id: r.id, name: 'New cook', role: 'director', active: true })
 await h.as(6); await h.cmd('employee_deactivate', { employee_id: r.id }); assert.equal((await h.role(r.id)).active, false)
})

test('P-6: owner can do everything the administrator can plus manage administrators and owners', async t => {
 const h = await db(); t.after(() => h.db.close())
 await h.as(7); const admin2 = await h.save({ name: 'Second admin', role: 'administrator', active: true, email: 'second.admin@example.com' })
 await h.as(7); const owner2 = await h.save({ name: 'Second owner', role: 'owner', active: true, email: 'second.owner@example.com' })
 await h.db.exec(`RESET ROLE; UPDATE public."Employees" SET auth_user_id='${uid(20)}' WHERE id=${admin2.id}; UPDATE public."Employees" SET auth_user_id='${uid(21)}' WHERE id=${owner2.id}`)
 await h.as(7); await h.save({ id: 6, name: 'Synthetic admin', role: 'director', active: true }); assert.equal((await h.role(6)).role, 'director', 'revoke administrator')
 await h.as(7); await h.save({ id: 6, name: 'Synthetic admin', role: 'administrator', active: true }); assert.equal((await h.role(6)).role, 'administrator', 'assign administrator')
 await h.as(7); await h.cmd('employee_deactivate', { employee_id: admin2.id }); assert.equal((await h.role(admin2.id)).active, false)
 await h.as(7); await h.cmd('employee_reactivate', { employee_id: admin2.id }); assert.equal((await h.role(admin2.id)).active, true)
 assert.ok(await h.service('employee_access_session_target', [uid(7), 6]))
 // with a second linked owner, an owner may demote another owner; the remaining owner keeps control
 await h.as(7); await h.save({ id: owner2.id, name: 'Second owner', role: 'administrator', active: true }); assert.equal((await h.role(owner2.id)).role, 'administrator')
 await h.as(7); await assert.rejects(h.save({ id: 7, name: 'Synthetic owner', role: 'administrator', active: true }), /Brak uprawnień|SELF_ROLE_CHANGE/, 'no self demotion')
 // administrator-level operations are available to the owner (worktime permissions previously missing)
 await h.as(7); assert.ok((await h.rpc('tasks_context')).capabilities.includes('worktime.read.all'))
})

test('P-6: the last active owner can never be demoted, deactivated or archived', async t => {
 const h = await db(); t.after(() => h.db.close())
 // reachable only if a non-owner-account path ever passed the authority check: verify the guard itself
 const guard = (actor, target, role, active) => h.db.query(`SELECT app_private.account_authority((SELECT e FROM public."Employees" e WHERE id=$1),(SELECT e FROM public."Employees" e WHERE id=$2),$3,$4)`, [actor, target, role, active])
 await h.db.exec(`RESET ROLE; INSERT INTO auth.users(id,email) VALUES('${uid(40)}','owner.two@example.invalid'); INSERT INTO public."Employees"(id,name,role,active,auth_user_id) VALUES(40,'Owner two','owner',true,'${uid(40)}')`)
 await guard(40, 7, 'administrator', true) // another active linked owner exists → allowed
 await h.db.exec(`UPDATE public."Employees" SET active=false WHERE id=40`)
 for (const [role, active] of [['administrator', true], ['owner', false], ['specialist', true]]) await assert.rejects(guard(40, 7, role, active), /LAST_OWNER/)
 await guard(40, 7, 'owner', true) // unchanged owner is fine
 // an owner record without a sign-in account does not count as a remaining owner
 await h.db.exec(`UPDATE public."Employees" SET active=true,auth_user_id=NULL WHERE id=40`)
 await assert.rejects(guard(40, 7, 'administrator', true), /LAST_OWNER/)
})

test('P-6: managers and ordinary employees cannot manage administrator or owner accounts', async t => {
 const h = await db(); t.after(() => h.db.close())
 await h.as(2); await assert.rejects(h.legacy([null, 'X', 'administrator', 2, true]), /EMPLOYEE_CREATE_CANONICAL/, 'legacy creation is closed (РБ-028, 202611210001)')
 await h.as(2); await assert.rejects(h.save({ name: 'X', role: 'administrator', location_id: 2, active: true, email: 'x.admin@example.com' }), /Manager|OWNER_ONLY/)
 await h.as(2); await assert.rejects(h.legacy([7, 'X', 'owner', null, true]), /Manager|OWNER_ONLY/)
 for (const n of [1, 4, 8]) { await h.as(n); await assert.rejects(h.save({ id: 7, name: 'X', role: 'owner', active: false }), /TASKS_DENIED|Brak/) }
 await h.as(1); await assert.rejects(h.legacy([6, 'X', 'administrator', null, false]), /Brak uprawnień/)
 await assert.rejects(h.service('employee_access_invite', [uid(2), 7, 'x@example.com', hash()]), /TASKS_DENIED/)
})

test('P-6: legacy production-plan functions treat the owner like the administrator (no location restriction)', async t => {
 const h = await db(); t.after(() => h.db.close())
 const rows = await h.sql(`SELECT p.oid::regprocedure::text f,p.prosrc ~* 'v_role\\s*<>\\s*''administrator''' old,p.prosrc LIKE '%v_role NOT IN (''owner'',''administrator'')%' fixed FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN ('add_plan_item','update_plan_item','delete_plan_item','create_production_plan','update_production_plan','complete_production_plan')`)
 assert.ok(rows.length >= 6)
 for (const r of rows) assert.equal(r.old, false, r.f)
 assert.ok(rows.some(r => r.fixed))
})

test('P-6 rollback restores the exact permission rows and function bodies', async t => {
 const before = await auditDatabase({ migrations: f => f < '202611190008' }); t.after(() => before.close())
 const after = await auditDatabase(); t.after(() => after.close())
 await rollbackStage3(after)
 // later Plan 2 migrations are rolled back first, newest first (supabase/rollback/plan2/README.md)
 const later = (await readdir('supabase/rollback/plan2')).filter(f => /^\d{12}_rollback\.sql$/.test(f) && f.slice(0, 12) > '202611190008').sort().reverse()
 for (const f of later) await after.exec(await readFile(`supabase/rollback/plan2/${f}`, 'utf8'))
 await after.exec(await readFile('supabase/rollback/plan2/202611190008_rollback.sql', 'utf8'))
 const q = `SELECT (SELECT string_agg(role||':'||permission,',' ORDER BY role,permission) FROM app_private.role_permissions) p,
  (SELECT md5(string_agg(md5(pg_get_functiondef(oid)),'' ORDER BY oid::regprocedure::text)) FROM pg_proc WHERE pronamespace IN ('public'::regnamespace,'app_private'::regnamespace) AND prokind='f') f`
 assert.deepEqual((await after.query(q)).rows[0], (await before.query(q)).rows[0])
})
