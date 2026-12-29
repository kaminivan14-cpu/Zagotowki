import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { workDatabase } from './helpers/work-db.mjs'
import { uid } from './helpers/audit-db.mjs'
import { completeTask } from './helpers/stage3.mjs'

// Stage 5, sections 1–4 (РБ-055 … РБ-070) on the real migration chain in PGlite. "Today" is pinned to 2026-12-24 and the
// sprints exist (current + 3). Fixture (helpers/work-db.mjs): 1 specialist (location 1), 2 manager, 3 inactive employee,
// 4 director, 5 specialist reporting to 2, 6 administrator, 7 owner, 8 expert.
async function s5(extra = '') {
 const h = await workDatabase(extra)
 await h.db.exec(`RESET ROLE; CREATE OR REPLACE FUNCTION app_private.task_today() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT '2026-12-24'::date $$;`)
 await h.sql(`SELECT app_private.sprint_maintain('2026-12-24T10:00:00Z')`)
 h.sid = async m => (await h.sql(`SELECT id FROM public."Task_sprints" WHERE month_start=($1||'-01')::date`, [m]))[0]?.id
 h.row = async id => (await h.sql(`SELECT * FROM public."Tasks" WHERE id=$1`, [id]))[0]
 h.caps = async n => { await h.as(n); return (await h.rpc('tasks_context')).capabilities || [] }
 h.deny = (p, re = /TASKS_DENIED/) => assert.rejects(p, re)
 h.departments = async () => {
  await h.sql(`INSERT INTO public."Departments"(id,code,name,active,color) OVERRIDING SYSTEM VALUE VALUES(901,'s5a','Alpha',true,'blue'),(902,'s5b','Beta',true,'teal'),(903,'s5c','Archived',false,'red')`)
 }
 return h
}

// ---- РБ-055 ------------------------------------------------------------------------------------------------------------
test('РБ-055: a permission change applies at once (no new login), unauthorised mutation is refused, every change is audited', async t => {
 const h = await s5(); t.after(() => h.db.close())
 assert.ok(!(await h.caps(5)).includes('tasks.assign'))
 await h.as(5); await h.deny(h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.assign', granted: true }))
 await h.as(6) // administrator: roles.manage (owner + administrator by default)
 assert.ok((await h.caps(6)).includes('roles.manage'))
 await h.as(6); await h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.assign', granted: true })
 assert.ok((await h.caps(5)).includes('tasks.assign'), 'the same signed-in specialist has the permission immediately')
 await h.as(6); await h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.assign', granted: false })
 assert.ok(!(await h.caps(5)).includes('tasks.assign'), 'and loses it immediately')
 // server decisions follow the live matrix: a specialist without tasks.access is refused by every task RPC
 await h.as(6); await h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.access', granted: false })
 await h.as(5); await h.deny(h.rpc('tasks_context'))
 await h.as(6); await h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.access', granted: true })
 await h.as(5); assert.ok(await h.rpc('tasks_context'))
 const audit = await h.sql(`SELECT entity,entity_id,action,old_value->>'permission' p FROM public."Task_admin_events" WHERE entity='role' ORDER BY id`)
 assert.deepEqual(audit.map(a => `${a.entity_id}:${a.action}:${a.p}`), ['specialist:permission_granted:tasks.assign', 'specialist:permission_revoked:tasks.assign',
  'specialist:permission_revoked:tasks.access', 'specialist:permission_granted:tasks.access'])
 // unknown keys and owner-only keys
 await h.as(6); await assert.rejects(h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.everything', granted: true }), /INVALID_PERMISSION/)
 await h.as(6); await assert.rejects(h.cmd('role_permission_set', { role: 'administrator', permission: 'access.owner.manage', granted: true }), /OWNER_ONLY/)
 await h.as(6); await assert.rejects(h.cmd('role_permission_set', { role: 'owner', permission: 'tasks.assign', granted: false }), /OWNER_ONLY/)
 // a repeated identical change is a no-op (no audit row)
 const n = (await h.sql(`SELECT count(*)::int n FROM public."Task_admin_events" WHERE entity='role'`))[0].n
 await h.as(6); await h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.access', granted: true })
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_admin_events" WHERE entity='role'`))[0].n, n)
})

test('РБ-055: role lifecycle — create, rename, deactivate only without active holders, restore; a deactivated role grants nothing and is not assignable', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(6)
 const r = await h.cmd('role_create', { name: 'Аналітик' })
 assert.match(r.role, /^custom-\d+$/); assert.equal(r.active, true)
 await h.as(6); await assert.rejects(h.cmd('role_create', { name: ' аналітик ' }), /ROLE_NAME_TAKEN/)
 await h.as(6); await h.cmd('role_permission_set', { role: r.role, permission: 'tasks.access', granted: true })
 await h.as(6); await h.cmd('role_permission_set', { role: r.role, permission: 'tasks.create.self', granted: true })
 await h.as(6); const renamed = await h.cmd('role_update', { role: r.role, name: 'Бізнес-аналітик' })
 assert.equal(renamed.name, 'Бізнес-аналітик')
 // an employee with the custom role (no location needed) gets its permissions
 await h.sql(`UPDATE public."Employees" SET role=$1 WHERE id=8`, [r.role])
 assert.deepEqual((await h.caps(8)).sort(), ['tasks.access', 'tasks.create.self'])
 await h.as(6); await assert.rejects(h.cmd('role_set_active', { role: r.role, active: false }), /ROLE_IN_USE/)
 await h.sql(`UPDATE public."Employees" SET role='expert' WHERE id=8`)
 await h.as(6); const off = await h.cmd('role_set_active', { role: r.role, active: false })
 assert.equal(off.active, false)
 assert.equal((await h.sql(`SELECT app_private.role_has_permission($1,'tasks.access') v`, [r.role]))[0].v, false, 'a deactivated role grants nothing')
 await assert.rejects(h.sql(`UPDATE public."Employees" SET role=$1 WHERE id=8`, [r.role]), /INACTIVE_ROLE/)
 // an inactive employee may keep it as a historical reference, but cannot be reactivated with it
 await h.sql(`UPDATE public."Employees" SET role=$1 WHERE id=3`, [r.role])
 await assert.rejects(h.sql(`UPDATE public."Employees" SET active=true WHERE id=3`), /INACTIVE_ROLE/)
 await h.as(6); assert.equal((await h.cmd('role_set_active', { role: r.role, active: true })).active, true)
 await h.as(6); const list = await h.rpc('tasks_roles')
 assert.ok(list.roles.some(x => x.role === r.role && x.active && x.name === 'Бізнес-аналітик'))
 assert.ok(list.catalog.some(c => c.permission === 'roles.manage'))
 const actions = (await h.sql(`SELECT action FROM public."Task_admin_events" WHERE entity='role' AND entity_id=$1 ORDER BY id`, [r.role])).map(x => x.action)
 assert.deepEqual(actions, ['created', 'permission_granted', 'permission_granted', 'renamed', 'deactivated', 'reactivated'])
 // the log is visible in «Доступи» (202612240006): who, when, which role, what
 await h.as(6); const journal = (await h.rpc('tasks_roles')).journal
 assert.deepEqual(journal.filter(j => j.entity_id === r.role).map(j => j.action).reverse(), actions)
 assert.equal(journal.find(j => j.entity_id === r.role && j.action === 'permission_granted').permission, 'tasks.create.self')
 assert.equal(journal.find(j => j.action === 'renamed').name_after, 'Бізнес-аналітик'); assert.equal(journal[0].actor.id, 6)
})

test('РБ-055 / У-054: the last role and the last active employee with «Керування ролями» cannot be removed — permission, role, employee paths', async t => {
 const h = await s5(); t.after(() => h.db.close())
 // owner (7) and administrator (6) hold it; remove it from the administrator role: allowed (the owner keeps it)
 await h.as(7); await h.cmd('role_permission_set', { role: 'administrator', permission: 'roles.manage', granted: false })
 await h.as(6); await h.deny(h.cmd('role_create', { name: 'Ні' }))
 // the owner cannot take it from the owner role: no role would have it
 await h.as(7); await assert.rejects(h.cmd('role_permission_set', { role: 'owner', permission: 'roles.manage', granted: false }), /LAST_ROLE_MANAGER_ROLE/)
 // the only owner cannot lose the account by any path (deferred guard; plain SQL has no other check)
 await assert.rejects(h.sql(`UPDATE public."Employees" SET active=false WHERE id=7`), /LAST_ROLE_MANAGER/)
 await assert.rejects(h.sql(`UPDATE public."Employees" SET role='director' WHERE id=7`), /LAST_ROLE_MANAGER/)
 await assert.rejects(h.sql(`UPDATE public."Employees" SET auth_user_id=NULL WHERE id=7`), /LAST_ROLE_MANAGER/)
 assert.equal((await h.sql(`SELECT active FROM public."Employees" WHERE id=7`))[0].active, true)
 // a second manager keeps «Керування ролями» … but the only full owner still cannot step down (202612280003:
 // nobody would keep the owner level, LAST_OWNER_MANAGER); a second owner makes the change possible
 await h.as(7); await h.cmd('role_permission_set', { role: 'administrator', permission: 'roles.manage', granted: true })
 await assert.rejects(h.sql(`UPDATE public."Employees" SET role='director' WHERE id=7`), /LAST_OWNER_MANAGER/)
 await h.sql(`UPDATE public."Employees" SET role='owner' WHERE id=4`)
 await h.sql(`UPDATE public."Employees" SET role='director' WHERE id=7`)
 assert.ok((await h.caps(6)).includes('roles.manage'))
 // the role holding it cannot be deactivated while it is the last one … and not while it is assigned anyway
 await h.as(6); await assert.rejects(h.cmd('role_set_active', { role: 'administrator', active: false }), /ROLE_IN_USE/)
})

test('РБ-055 / У-054 (202612280003, PROD incident 2026-12-28): the last full owner cannot drop «Керування власниками» or «Керування ролями» — matrix, SQL, employee paths; another owner-level holder makes it possible', async t => {
 const h = await s5(); t.after(() => h.db.close())
 const keys = async role => (await h.sql(`SELECT permission FROM app_private.role_permissions WHERE role=$1 AND permission IN ('access.owner.manage','roles.manage') ORDER BY 1`, [role])).map(x => x.permission)
 const revokes = async () => (await h.sql(`SELECT count(*)::int n FROM public."Task_admin_events" WHERE entity='role' AND action='permission_revoked'`))[0].n
 // the incident: the only owner (7) switches off access.owner.manage on «Власник» — refused before the commit, nothing written
 await h.as(7); await assert.rejects(h.cmd('role_permission_set', { role: 'owner', permission: 'access.owner.manage', granted: false }), /LAST_OWNER_MANAGER/)
 // … and roles.manage while the administrator keeps it (the owner could not open the matrix, the admin may not edit «Власник»)
 await h.as(7); await assert.rejects(h.cmd('role_permission_set', { role: 'owner', permission: 'roles.manage', granted: false }), /LAST_OWNER_MANAGER/)
 assert.deepEqual(await keys('owner'), ['access.owner.manage', 'roles.manage'])
 assert.equal(await revokes(), 0, 'a refused change leaves no log row')
 await h.as(7); assert.equal((await h.rpc('tasks_roles')).can_manage_owner, true)
 // every other path with a JWT is caught by the deferred guard at commit
 await h.as(7)
 await assert.rejects(h.sql(`DELETE FROM app_private.role_permissions WHERE role='owner' AND permission='access.owner.manage'`), /LAST_OWNER_MANAGER/)
 await assert.rejects(h.sql(`UPDATE public."Employees" SET role='administrator' WHERE id=7`), /LAST_OWNER_MANAGER/)
 await assert.rejects(h.sql(`UPDATE public."Employees" SET active=false WHERE id=7`), /LAST_OWNER_MANAGER/)
 await assert.rejects(h.sql(`UPDATE public."Employees" SET active=false, archived_at=now() WHERE id=7`), /LAST_OWNER_MANAGER/)
 await assert.rejects(h.sql(`UPDATE public."Employees" SET auth_user_id=NULL WHERE id=7`), /LAST_OWNER_MANAGER/)
 await assert.rejects(h.cmd('role_set_active', { role: 'owner', active: false }), /ROLE_IN_USE|LAST_OWNER_MANAGER/)
 assert.deepEqual(await keys('owner'), ['access.owner.manage', 'roles.manage'])
 // the other owner-only key is not a lockout: the owner may switch it off and on again
 await h.as(7); await h.cmd('role_permission_set', { role: 'owner', permission: 'access.admin.manage', granted: false })
 await h.as(7); await h.cmd('role_permission_set', { role: 'owner', permission: 'access.admin.manage', granted: true })
 // a second holder of the owner level (a custom role with both keys) makes the change possible, and restores it
 await h.as(7); const co = await h.cmd('role_create', { name: 'Співвласник' })
 for (const permission of ['tasks.access', 'access.owner.manage', 'roles.manage']) { await h.as(7); await h.cmd('role_permission_set', { role: co.role, permission, granted: true }) }
 await h.sql(`UPDATE public."Employees" SET role=$1 WHERE id=4`, [co.role])
 await h.as(7); await h.cmd('role_permission_set', { role: 'owner', permission: 'access.owner.manage', granted: false })
 await h.as(7); await assert.rejects(h.cmd('role_permission_set', { role: 'owner', permission: 'access.owner.manage', granted: true }), /OWNER_ONLY/)
 // the co-owner cannot drop the level either now (the last holder), but can give it back to «Власник»
 await h.as(4); await assert.rejects(h.cmd('role_permission_set', { role: co.role, permission: 'access.owner.manage', granted: false }), /LAST_OWNER_MANAGER/)
 await h.as(4); await h.cmd('role_permission_set', { role: 'owner', permission: 'access.owner.manage', granted: true })
 assert.deepEqual(await keys('owner'), ['access.owner.manage', 'roles.manage'])
 // sessions without a JWT (migrations, maintenance) and grants are never blocked; without a full owner nothing else is blocked
 await h.db.exec(`RESET ROLE; RESET request.jwt.claim.sub; UPDATE public."Employees" SET role='director' WHERE id=4; DELETE FROM app_private.role_permissions WHERE permission='access.owner.manage'`)
 await h.as(6); await h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.assign', granted: true })
 await h.as(6); await h.cmd('role_permission_set', { role: 'specialist', permission: 'tasks.assign', granted: false })
 await h.as(7); await h.cmd('role_permission_set', { role: 'administrator', permission: 'roles.manage', granted: false })
})

// ---- РБ-056 / РБ-057 ----------------------------------------------------------------------------------------------------
test('РБ-057 / П-26: departments — create «Маркетинг» green, rename by id, palette validated, dictionaries.manage only, audited; deactivation hides it from selectors', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(5); await h.deny(h.cmd('department_create', { name: 'Маркетинг', color: 'green' }))
 await h.as(6)
 // the fixture database already has a «Маркетинг» department: the owner's example under a unique name
 const d = await h.cmd('department_create', { name: 'Маркетинг S5', color: 'green' })
 assert.equal(d.color, 'green')
 await h.as(6); await assert.rejects(h.cmd('department_create', { name: 'маркетинг s5 ' }), /DEPARTMENT_NAME_TAKEN/)
 await h.as(6); await assert.rejects(h.cmd('department_update', { id: Number(d.id), color: 'neon' }), /INVALID_COLOR/)
 await h.as(5)
 const task = await h.cmd('create', { title: 'Кампанія', department_ids: [Number(d.id)], deadline_at: null })
 await h.as(6); await h.cmd('department_update', { id: Number(d.id), name: 'Маркетинг і PR S5' })
 await h.as(5); const card = await h.details(task.id)
 assert.deepEqual(card.departments.map(x => [x.name, x.color, x.archived]), [['Маркетинг і PR S5', 'green', false]], 'rename is visible on the task (reference by id)')
 const ctx = await h.rpc('tasks_context')
 assert.ok(ctx.departments.some(x => Number(x.id) === Number(d.id)))
 await h.as(6); await h.cmd('department_set_active', { id: Number(d.id), active: false })
 await h.as(5)
 const after = await h.rpc('tasks_context')
 assert.ok(!after.departments.some(x => Number(x.id) === Number(d.id)), 'not offered for new choices')
 assert.ok(after.department_directory.some(x => Number(x.id) === Number(d.id) && x.active === false), 'still known for historical chips')
 assert.deepEqual((await h.details(task.id)).departments.map(x => x.archived), [true], 'the task keeps its (now inactive) department')
 await assert.rejects(h.cmd('create', { title: 'Нове', department_ids: [Number(d.id)] }), /INVALID_DEPARTMENT/)
 const audit = (await h.sql(`SELECT action FROM public."Task_admin_events" WHERE entity='department' AND entity_id=$1 ORDER BY id`, [String(d.id)])).map(x => x.action)
 assert.deepEqual(audit, ['created', 'updated', 'deactivated'])
})

test('РБ-057: a department with active employees today cannot be deactivated', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.departments()
 await h.sql(`UPDATE public."Employees" SET department_id=901 WHERE id=5`)
 await h.as(6); await assert.rejects(h.cmd('department_set_active', { id: 901, active: false }), /DEPARTMENT_IN_USE/)
 await h.as(6); assert.equal((await h.cmd('department_set_active', { id: 902, active: false })).active, false)
})

test('РБ-056: a deactivated category is not a valid new parent; existing references stay', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.sql(`INSERT INTO public."Task_categories"(name) VALUES('Old'),('Child')`)
 const [old, child] = await h.sql(`SELECT id FROM public."Task_categories" ORDER BY id`)
 await h.as(6); await h.cmd('category_save', { id: Number(old.id), name: 'Old', active: false })
 await h.as(6); await assert.rejects(h.cmd('category_save', { id: Number(child.id), name: 'Child', parent_id: Number(old.id) }), /INACTIVE_CATEGORY/)
 await h.as(6); await assert.rejects(h.cmd('category_save', { name: 'New', parent_id: Number(old.id) }), /INACTIVE_CATEGORY/)
 await h.as(5); assert.ok(!(await h.rpc('tasks_context')).categories.some(c => Number(c.id) === Number(old.id)))
})

// ---- РБ-062 / РБ-063 ----------------------------------------------------------------------------------------------------
test('РБ-062: two departments and three participants persist; participants read the task and see it in «Релевантні мені»; inactive ids refused', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.departments()
 await h.as(2) // manager (assign scope over 5)
 const task = await h.cmd('create', { title: 'Спільне', assigned_to_employee_id: 5, department_ids: [901, 902, 901], participant_ids: [1, 4, 8], deadline_at: null })
 let card = await h.details(task.id)
 assert.deepEqual(card.departments.map(d => Number(d.id)), [901, 902], 'deduplicated, order kept')
 assert.deepEqual(card.participants.map(p => Number(p.id)).sort(), [1, 4, 8])
 assert.equal(Number((await h.row(task.id)).task_department_id), 901, 'compatibility mirror = first department')
 // participant 1 (specialist elsewhere) reads the task and sees it as relevant; not in «Мої»
 await h.as(1)
 assert.equal((await h.details(task.id)).task.id, task.id)
 const row = (await h.rpc('tasks_sprint_data', [JSON.stringify({})])).rows.find(r => r.id === task.id)
 assert.equal(row.relevant, true); assert.equal(row.mine, false); assert.equal(row.participant, true)
 assert.equal(row.departments.length, 2); assert.equal(row.participants.length, 3)
 // notifications «Вас додано учасником» for the added people, never the actor
 const notes = await h.sql(`SELECT recipient_employee_id r,kind FROM public."Task_notifications" WHERE task_id=$1 AND kind='TASK_PARTICIPANT_ADDED' ORDER BY 1`, [task.id])
 assert.deepEqual(notes.map(n => Number(n.r)), [1, 4, 8])
 // inactive values are refused as new links, kept as existing ones
 await h.as(2); card = await h.details(task.id)
 await assert.rejects(h.cmd('set_departments', { task_id: task.id, version: card.task.version, department_ids: [901, 903] }), /INVALID_DEPARTMENT/)
 await assert.rejects(h.cmd('set_participants', { task_id: task.id, version: card.task.version, participant_ids: [1, 3] }), /INVALID_PARTICIPANT/)
 await h.sql(`UPDATE public."Departments" SET active=false WHERE id=902`)
 await h.as(2); let r = await h.cmd('update', { task_id: task.id, version: card.task.version, priority: 'high' })
 r = await h.cmd('set_departments', { task_id: task.id, version: r.version, department_ids: [902] }) // existing (now inactive) link may stay
 assert.deepEqual((await h.details(task.id)).departments.map(d => [Number(d.id), d.archived]), [[902, true]])
 r = await h.cmd('set_participants', { task_id: task.id, version: r.version, participant_ids: [4] })
 const ev = await h.sql(`SELECT event_type,metadata->'removed' removed FROM public."Task_events" WHERE task_id=$1 AND event_type='TASK_PARTICIPANTS_CHANGED'`, [task.id])
 assert.deepEqual(ev[0].removed.map(p => Number(p.id)).sort(), [1, 8])
 // participant 1 removed: no access any more
 await h.as(1); await h.deny(h.details(task.id))
 // the Stage 3 single-department command maps onto the multi-value field
 await h.as(2); r = await h.cmd('set_department', { task_id: task.id, version: r.version, department_id: 901 })
 assert.deepEqual((await h.details(task.id)).departments.map(d => Number(d.id)), [901])
})

test('РБ-063 / У-058: a subtask copies the parent departments (active) and category; later parent changes do not cascade; inactive values are skipped', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.departments()
 await h.sql(`INSERT INTO public."Task_categories"(name) VALUES('Аналітика')`)
 const [cat] = await h.sql(`SELECT id FROM public."Task_categories" ORDER BY id DESC LIMIT 1`)
 await h.as(5)
 const parent = await h.cmd('create', { title: 'ABC', category_id: Number(cat.id), department_ids: [901, 902], deadline_at: null })
 const child = await h.cmd('create', { title: 'Дані', parent_task_id: parent.id, deadline_at: null }) // quick / inline create: only a title
 assert.equal(Number((await h.row(child.id)).category_id), Number(cat.id))
 assert.deepEqual((await h.details(child.id)).departments.map(d => Number(d.id)), [901, 902])
 // explicit values in the request win (creation form)
 const own = await h.cmd('create', { title: 'Своє', parent_task_id: parent.id, category_id: null, department_ids: [], deadline_at: null })
 assert.equal((await h.row(own.id)).category_id, null); assert.deepEqual((await h.details(own.id)).departments, [])
 // the parent changes later: the existing subtask keeps its values
 const p = await h.row(parent.id)
 await h.cmd('set_departments', { task_id: parent.id, version: p.version, department_ids: [902] })
 assert.deepEqual((await h.details(child.id)).departments.map(d => Number(d.id)), [901, 902])
 // inactive department of the parent is not copied to a new subtask
 await h.sql(`UPDATE public."Departments" SET active=false WHERE id=902`)
 await h.as(5); const late = await h.cmd('create', { title: 'Пізніше', parent_task_id: parent.id, deadline_at: null })
 assert.deepEqual((await h.details(late.id)).departments, [])
})

// ---- РБ-059 / РБ-064 / РБ-065 -----------------------------------------------------------------------------------------
test('РБ-059: new tasks default to 30 minutes on every create path; explicit values persist', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(5)
 const a = await h.cmd('create', { title: 'A' })
 const b = await h.cmd('create', { title: 'B', status: 'backlog' })
 const c = await h.cmd('create', { title: 'C', parent_task_id: a.id, deadline_at: null })
 const d = await h.cmd('create', { title: 'D', estimated_minutes: 150 })
 assert.deepEqual([a, b, c, d].map(x => x.estimated_minutes), [30, 30, 30, 150])
})

test('РБ-064 / У-059: «Заплановано на» is separate from the deadline — sprint and overdue stay deadline-based; assignee may set it; validation', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(2)
 const task = await h.cmd('create', { title: 'ABC-аналіз', assigned_to_employee_id: 5, deadline_at: '2027-01-15T17:00:00+01:00' })
 const jan = await h.sid('2027-01')
 assert.equal(Number((await h.row(task.id)).sprint_id), jan)
 await h.as(5) // the assignee (no edit right) plans it for this Thursday
 let r = await h.cmd('set_planned_for', { task_id: task.id, version: task.version, date: '2026-12-24', time: null })
 const row = await h.row(task.id)
 assert.equal(Number(row.sprint_id), jan, 'planned date never moves the sprint')
 const sd = (await h.rpc('tasks_sprint_data', [JSON.stringify({})])).rows.find(x => x.id === task.id)
 assert.equal(sd.planned_for_date, '2026-12-24'); assert.equal(sd.overdue, false)
 r = await h.cmd('set_planned_for', { task_id: task.id, version: r.version, date: '2026-12-24', time: '09:00' })
 assert.equal((await h.rpc('tasks_sprint_data', [JSON.stringify({})])).rows.find(x => x.id === task.id).planned_for_time, '09:00:00')
 await assert.rejects(h.cmd('set_planned_for', { task_id: task.id, version: r.version, date: null, time: '09:00' }), /INVALID_PLANNED_FOR/)
 await assert.rejects(h.cmd('set_planned_for', { task_id: task.id, version: r.version, date: '24.12.2026' }), /INVALID_ARGUMENTS/)
 r = await h.cmd('set_planned_for', { task_id: task.id, version: r.version, date: null })
 assert.equal((await h.row(task.id)).planned_for_date, null)
 const ev = await h.sql(`SELECT metadata->'from' f,metadata->'to' t FROM public."Task_events" WHERE task_id=$1 AND event_type='TASK_PLANNED_FOR_CHANGED' ORDER BY id`, [task.id])
 assert.equal(ev.length, 3)
 // somebody else (no edit right, not the assignee) cannot
 await h.as(1); await h.deny(h.cmd('set_planned_for', { task_id: task.id, version: r.version, date: '2026-12-25' }))
 // create with a planned date
 await h.as(5); const n = await h.cmd('create', { title: 'N', planned_for_date: '2026-12-28', planned_for_time: '12:00', deadline_at: null })
 assert.equal(n.planned_for_time, '12:00:00')
})

test('РБ-065: rich descriptions and comments are sanitised on the server; legacy text keeps plain format; failed save changes nothing', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(5)
 const task = await h.cmd('create', { title: 'Текст', description: 'Стара *зірочка*\n- не список' })
 assert.equal(task.description_format, 'plain')
 const md = '**Жирний** _курсив_ ~~закреслений~~\n\n- пункт\n1. перший\n\n### Заголовок\n> цитата\n\n```\ncode\n```\n[ok](https://example.com) [bad](javascript:alert(1)) <script>alert(1)</script><img src=x onerror=alert(1)><b onclick="x()">b</b>'
 let r = await h.cmd('update', { task_id: task.id, version: task.version, description: md, description_format: 'markdown' })
 const saved = await h.row(task.id)
 assert.equal(saved.description_format, 'markdown')
 assert.ok(!/<script|onerror|onclick|<img|<b|javascript:/i.test(saved.description), saved.description)
 assert.ok(saved.description.includes('[ok](https://example.com)') && saved.description.includes(' bad <') === false && / bad\s/.test(saved.description), `safe link kept, unsafe link reduced to its text: ${saved.description}`)
 assert.ok(saved.description.includes('**Жирний**') && saved.description.includes('```\ncode\n```'))
 // an older client saving plain text resets the format
 r = await h.cmd('update', { task_id: task.id, version: r.version, description: '<i>plain</i>' })
 assert.equal((await h.row(task.id)).description_format, 'plain')
 assert.equal((await h.row(task.id)).description, '<i>plain</i>', 'plain text is stored as typed and rendered escaped')
 // comments
 r = await h.cmd('comment', { task_id: task.id, version: r.version, text: '**так** <script>x</script>', format: 'markdown' })
 let ev = (await h.details(task.id)).events.find(e => e.event_type === 'COMMENT_ADDED')
 assert.equal(ev.metadata.text, '**так**'); assert.equal(ev.comment.format, 'markdown')
 r = await h.cmd('comment_edit', { task_id: task.id, version: r.version, comment_id: ev.id, text: 'простий', format: 'plain' })
 ev = (await h.details(task.id)).events.find(e => e.event_type === 'COMMENT_ADDED')
 assert.equal(ev.metadata.text, 'простий'); assert.equal(ev.comment.format, 'plain')
 r = await h.cmd('comment', { task_id: task.id, version: r.version, text: 'відповідь _md_', format: 'markdown', reply_to: ev.id })
 const reply = (await h.details(task.id)).events.filter(e => e.event_type === 'COMMENT_ADDED').at(-1)
 assert.equal(reply.comment.format, 'markdown'); assert.equal(reply.metadata.reply_to, ev.id)
 await assert.rejects(h.cmd('comment', { task_id: task.id, version: r.version, text: 'x', format: 'html' }), /INVALID_ARGUMENTS/)
})

// ---- РБ-066 ---------------------------------------------------------------------------------------------------------------
test('РБ-066 / У-061: 5 MB per new file at the bucket and in file_register (exact boundary); legacy larger rows stay', async t => {
 const h = await s5(); t.after(() => h.db.close())
 assert.equal(Number((await h.sql(`SELECT file_size_limit FROM storage.buckets WHERE id='tasks-private'`))[0].file_size_limit), 5242880)
 await h.as(5)
 const task = await h.cmd('create', { title: 'Файли' })
 const put = async (size) => {
  const id = randomUUID(), key = `${uid(5)}/${id}`
  await h.sql(`INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('tasks-private',$1,$2::jsonb)`, [key, JSON.stringify({ mimetype: 'application/pdf', size })])
  await h.as(5)
  return h.cmd('file_register', { id, object_key: key, name: 'a.pdf', mime: 'application/pdf', size_bytes: size, task_id: task.id })
 }
 assert.ok(await put(5242880), 'exactly 5 MB is accepted')
 await assert.rejects(put(5242881), /ATTACHMENT_TOO_LARGE/)
 await assert.rejects(put(6 * 1048576), /ATTACHMENT_TOO_LARGE/)
 // an existing 12 MB file (before Stage 5) stays valid and listed
 await h.sql(`INSERT INTO public."Task_files"(id,object_key,name,mime,size_bytes,uploaded_by,task_id) VALUES($1,'legacy/big','big.pdf','application/pdf',12582912,5,$2)`, [randomUUID(), task.id])
 await h.as(5); assert.ok((await h.details(task.id)).attachments.some(f => Number(f.size_bytes) === 12582912))
})

// ---- РБ-067 ---------------------------------------------------------------------------------------------------------------
test('РБ-067 / У-066 / П-29: duplicate — new ids, «(копія)» title, same sprint, To do, unchecked checklist, subtasks, no comments / time; source intact', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.departments()
 await h.as(2)
 const jan = await h.sid('2027-01')
 let src = await h.cmd('create', { title: 'Звіт', description: '**md**', description_format: 'markdown', assigned_to_employee_id: 5, priority: 'high', estimated_minutes: 90,
  deadline_at: '2027-01-20T17:00:00+01:00', department_ids: [901], participant_ids: [4], planned_for_date: '2027-01-14' })
 src = await h.cmd('checklist_add', { task_id: src.id, version: src.version, text: 'Пункт', sort_order: 0 })
 const item = (await h.details(src.id)).checklist[0]
 src = await h.cmd('checklist_toggle', { task_id: src.id, version: src.version, item_id: item.id, completed: true })
 src = await h.cmd('comment', { task_id: src.id, version: src.version, text: 'Коментар' })
 const kid = await h.cmd('create', { title: 'Частина', parent_task_id: src.id, assigned_to_employee_id: 5, deadline_at: null })
 await h.cmd('create', { title: 'Деталь', parent_task_id: kid.id, assigned_to_employee_id: 5, deadline_at: null })
 await h.as(5); await h.cmd('time_add', { task_id: kid.id, minutes: 30 })
 await h.as(2); src = await h.row(src.id)
 const before = JSON.stringify(await h.sql(`SELECT * FROM public."Tasks" ORDER BY id`))
 const copy = await h.cmd('duplicate', { task_id: src.id, title: 'Звіт (копія)' })
 assert.notEqual(copy.id, src.id); assert.equal(copy.title, 'Звіт (копія)')
 assert.equal(copy.status, 'todo'); assert.equal(Number(copy.sprint_id), jan); assert.equal(copy.priority, 'high'); assert.equal(copy.estimated_minutes, 90)
 assert.equal(Number(copy.assigned_to_employee_id), 5); assert.equal(copy.description, '**md**'); assert.equal(copy.description_format, 'markdown')
 assert.equal(new Date(copy.deadline_at).toISOString(), new Date(src.deadline_at).toISOString())
 const card = await h.details(copy.id)
 assert.deepEqual(card.checklist.map(c => [c.text, c.completed]), [['Пункт', false]])
 assert.deepEqual(card.departments.map(d => Number(d.id)), [901]); assert.deepEqual(card.participants.map(p => Number(p.id)), [4])
 assert.equal(card.events.filter(e => e.event_type === 'COMMENT_ADDED').length, 0, 'no comments')
 assert.equal(card.time.total_seconds, 0, 'no time')
 const created = card.events.find(e => e.event_type === 'TASK_CREATED')
 assert.equal(Number(created.metadata.copied_from), src.id)
 const kids = await h.sql(`SELECT id,title,parent_task_id FROM public."Tasks" WHERE parent_task_id=$1`, [copy.id])
 assert.deepEqual(kids.map(x => x.title), ['Частина'])
 assert.deepEqual((await h.sql(`SELECT title FROM public."Tasks" WHERE parent_task_id=$1`, [kids[0].id])).map(x => x.title), ['Деталь'])
 assert.equal(Number(copy.map[String(kid.id)]), kids[0].id)
 assert.equal(JSON.stringify(await h.sql(`SELECT * FROM public."Tasks" WHERE id<=$1 ORDER BY id`, [kid.id + 1])), before, 'source rows unchanged')
 // options off + Backlog source
 const idea = await h.cmd('create', { title: 'Ідея', status: 'backlog' })
 const c2 = await h.cmd('duplicate', { task_id: idea.id, title: 'Ідея (копія)', options: { subtasks: false, description: false } })
 assert.equal(c2.status, 'backlog'); assert.equal(c2.sprint_id, null); assert.equal(c2.deadline_at, null)
 // unreadable source
 await h.as(1); await h.deny(h.cmd('duplicate', { task_id: src.id, title: 'x' }))
})

// ---- РБ-069 ---------------------------------------------------------------------------------------------------------------
test('РБ-069 / У-060: one open session per person, pause excluded, stop writes exactly one entry (retries too), switch needs confirmation', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(5)
 const a = await h.cmd('create', { title: 'A' }), b = await h.cmd('create', { title: 'B' })
 let r = await h.cmd('timer_start', { task_id: a.id })
 assert.equal(r.timer.state, 'running')
 // simulate: started 60 min ago, paused 20 min ago … resumed now, stopped 10 min later
 await h.sql(`UPDATE public."Task_work_sessions" SET started_at=clock_timestamp()-interval '60 minutes' WHERE task_id=$1`, [a.id])
 await h.as(5); r = await h.cmd('timer_pause', { task_id: a.id }); assert.equal(r.timer.state, 'paused')
 await h.sql(`UPDATE public."Task_work_sessions" SET paused_at=clock_timestamp()-interval '20 minutes' WHERE task_id=$1`, [a.id])
 await h.as(5); const cur = await h.rpc('tasks_timer_current')
 assert.equal(cur.state, 'paused'); assert.equal(cur.task_id, a.id); assert.equal(cur.title, 'A')
 assert.ok(Math.abs(cur.elapsed_seconds - 40 * 60) <= 2, `paused time excluded: ${cur.elapsed_seconds}`)
 r = await h.cmd('timer_resume', { task_id: a.id }); assert.equal(r.timer.state, 'running')
 // a second timer elsewhere needs the explicit switch
 await assert.rejects(h.cmd('timer_start', { task_id: b.id }), /ACTIVE_TASK_EXISTS/)
 assert.equal((await h.rpc('tasks_timer_current')).task_id, a.id, 'cancel / refusal changes nothing')
 const op = randomUUID()
 r = await h.cmd('timer_stop', { task_id: a.id }, op)
 const again = await h.cmd('timer_stop', { task_id: a.id }, op) // retry of the same operation
 assert.deepEqual(again, r)
 let entries = await h.sql(`SELECT task_id,seconds,source FROM public."Task_time_entries" WHERE employee_id=5`)
 assert.equal(entries.length, 1); assert.equal(entries[0].source, 'timer')
 assert.ok(Math.abs(entries[0].seconds - 40 * 60) <= 2)
 assert.ok(Math.abs(Number((await h.row(a.id)).actual_minutes) - 40) < 0.1, 'actual time = entries')
 // switch: the first session is recorded, the new one starts, atomically
 await h.as(5); await h.cmd('timer_start', { task_id: b.id })
 await h.sql(`UPDATE public."Task_work_sessions" SET started_at=clock_timestamp()-interval '5 minutes' WHERE task_id=$1 AND ended_at IS NULL`, [b.id])
 await h.as(5); r = await h.cmd('timer_start', { task_id: a.id, switch: true })
 assert.equal((await h.rpc('tasks_timer_current')).task_id, a.id)
 entries = await h.sql(`SELECT task_id,source FROM public."Task_time_entries" WHERE employee_id=5 ORDER BY id`)
 assert.deepEqual(entries.map(e => Number(e.task_id)), [a.id, b.id])
 // at most one open session per person, enforced by the database
 await assert.rejects(h.sql(`INSERT INTO public."Task_work_sessions"(task_id,employee_id) VALUES($1,5)`, [b.id]), /one_task_session|duplicate/)
 // a failed switch keeps the old session: a completed task cannot start
 await h.as(5); const c = await h.cmd('create', { title: 'C' }); await completeTask(h.cmd, c.id, c.version)
 await assert.rejects(h.cmd('timer_start', { task_id: c.id, switch: true }), /TASK_FINAL/)
 assert.equal((await h.rpc('tasks_timer_current')).task_id, a.id)
 // only the assignee starts a timer; pause / stop act on the own session only
 await h.as(2); await h.deny(h.cmd('timer_start', { task_id: b.id }))
 await h.as(2); await assert.rejects(h.cmd('timer_stop', { task_id: a.id }), /TIMER_NOT_RUNNING/)
 const evs = (await h.sql(`SELECT event_type FROM public."Task_events" WHERE task_id=$1 AND event_type LIKE 'TASK_TIMER_%' ORDER BY id`, [a.id])).map(e => e.event_type)
 assert.deepEqual(evs, ['TASK_TIMER_STARTED', 'TASK_TIMER_PAUSED', 'TASK_TIMER_RESUMED', 'TASK_TIMER_STOPPED', 'TASK_TIMER_STARTED'])
})

// ---- РБ-070 ---------------------------------------------------------------------------------------------------------------
test('РБ-070: manual entries (1h 30m) add to the timer time; own edit / delete; others only by an administrator; subtasks separately; validation', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(2)
 const parent = await h.cmd('create', { title: 'Батько', assigned_to_employee_id: 5, deadline_at: null })
 const child = await h.cmd('create', { title: 'Дитина', parent_task_id: parent.id, assigned_to_employee_id: 5, deadline_at: null })
 await h.as(5)
 await h.cmd('timer_start', { task_id: parent.id })
 await h.sql(`UPDATE public."Task_work_sessions" SET started_at=clock_timestamp()-interval '30 minutes' WHERE task_id=$1`, [parent.id])
 await h.as(5); await h.cmd('timer_stop', { task_id: parent.id })
 const added = await h.cmd('time_add', { task_id: parent.id, minutes: 90, comment: 'Зустріч' })
 assert.equal(added.entry.source, 'manual'); assert.equal(added.entry.work_date, '2026-12-24')
 await h.cmd('time_add', { task_id: child.id, minutes: 45, work_date: '2026-12-20' })
 let time = (await h.details(parent.id)).time
 assert.ok(Math.abs(time.actual_seconds - 120 * 60) <= 2, 'timer 30 min + manual 90 min')
 assert.equal(time.subtasks_seconds, 45 * 60); assert.equal(time.total_seconds, time.actual_seconds + 45 * 60)
 assert.equal(time.entries.length, 2); assert.ok(time.entries.every(e => e.can_edit))
 await h.cmd('time_edit', { entry_id: added.entry.id, minutes: 60, comment: null })
 time = (await h.details(parent.id)).time
 assert.ok(Math.abs(time.actual_seconds - 90 * 60) <= 2)
 // validation
 for (const bad of [{ minutes: 0 }, { minutes: 1441 }, { minutes: 30, work_date: '2026-12-25' }])
  await assert.rejects(h.cmd('time_add', { task_id: parent.id, ...bad }), /INVALID_TIME_ENTRY/)
 await assert.rejects(h.cmd('time_add', { task_id: parent.id, minutes: -5 }), /INVALID_ARGUMENTS/)
 // another person (manager 2 with edit right) may add own time, but not edit 5's entry; the administrator may
 await h.as(2); await h.deny(h.cmd('time_edit', { entry_id: added.entry.id, minutes: 10 }))
 await h.as(2); await h.deny(h.cmd('time_delete', { entry_id: added.entry.id }))
 await h.as(6); await h.cmd('time_edit', { entry_id: added.entry.id, minutes: 15 })
 await h.as(5); await h.cmd('time_delete', { entry_id: added.entry.id })
 time = (await h.details(parent.id)).time
 assert.ok(Math.abs(time.actual_seconds - 30 * 60) <= 2, 'deleted entry no longer counts')
 assert.ok(Math.abs(Number((await h.row(parent.id)).actual_minutes) - 30) < 0.1)
 const evs = (await h.sql(`SELECT event_type FROM public."Task_events" WHERE task_id=$1 AND event_type LIKE 'TIME_ENTRY_%' ORDER BY id`, [parent.id])).map(e => e.event_type)
 assert.deepEqual(evs, ['TIME_ENTRY_ADDED', 'TIME_ENTRY_CHANGED', 'TIME_ENTRY_CHANGED', 'TIME_ENTRY_DELETED'])
 // the history keeps the deleted value
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_time_entries" WHERE deleted_at IS NOT NULL`))[0].n, 1)
 // somebody without any relation to the task cannot add time
 await h.as(1); await h.deny(h.cmd('time_add', { task_id: parent.id, minutes: 10 }))
})

test('РБ-067 (202612240005): a copy of a subtask of a completed parent becomes a top-level task; an open parent keeps it', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(5)
 const parent = await h.cmd('create', { title: 'Батько', deadline_at: null })
 const child = await h.cmd('create', { title: 'Дитина', parent_task_id: parent.id, deadline_at: null })
 const openCopy = await h.cmd('duplicate', { task_id: child.id, title: 'Дитина (копія)' })
 assert.equal(Number(openCopy.parent_task_id), parent.id, 'open parent: the copy stays its sibling')
 await completeTask(h.cmd, openCopy.id, openCopy.version)
 const c = await h.row(child.id); await completeTask(h.cmd, child.id, c.version)
 const p = await h.row(parent.id); await completeTask(h.cmd, parent.id, p.version)
 const late = await h.cmd('duplicate', { task_id: child.id, title: 'Дитина (копія 2)' })
 assert.equal(late.parent_task_id, null); assert.equal(late.status, 'todo')
 assert.equal((await h.row(child.id)).status, 'completed', 'the original is untouched')
})
