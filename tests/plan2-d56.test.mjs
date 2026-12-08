import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { workDatabase } from './helpers/work-db.mjs'

// D-56: once organisation-structure versions exist, the unified employee form (РБ-028) must still save department and
// direct manager — through a same-day structure revision, like organization_move_department — for new and existing
// employees, keep scheduled future versions consistent, and never write the legacy columns the guard protects.
async function orgDb() {
 const h = await workDatabase()
 await h.db.exec(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"));
  INSERT INTO public."Departments"(name,active) VALUES('Kitchen',true),('Office',true);`)
 h.org = async (action, args) => (await h.db.query('SELECT public.organization_command($1,$2::jsonb,$3::uuid) v', [action, JSON.stringify(args), randomUUID()])).rows[0].v
 h.effective = async id => (await h.sql('SELECT department_id d,manager_employee_id m FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=$1', [id]))[0]
 h.versions = async () => (await h.sql(`SELECT status,count(*)::int n FROM public.organization_structure_versions GROUP BY 1 ORDER BY 1`)).map(r => `${r.status}:${r.n}`)
 const deps = await h.sql('SELECT id,name FROM public."Departments" ORDER BY id'); h.kitchen = deps.find(d => d.name === 'Kitchen').id; h.office = deps.find(d => d.name === 'Office').id
 return h
}

test('D-56: new employee with department and manager is saved into the current structure once versions exist', async t => {
 const h = await orgDb(); t.after(() => h.db.close())
 await h.as(6); const draft = await h.org('create', { name: 'Draft' }) // creates the baseline: versions now exist
 assert.deepEqual(await h.versions(), ['active:1', 'draft:1'])
 await h.as(6); const r = await h.cmd('admin_employee_save', { name: 'New cook', role: 'specialist', active: true, email: 'cook@example.com', department_id: h.kitchen, manager_id: 2 })
 assert.deepEqual(await h.effective(r.id), { d: h.kitchen, m: 2 })
 // the guarded legacy columns stay untouched
 assert.deepEqual((await h.sql('SELECT department_id FROM public."Employees" WHERE id=$1', [r.id]))[0], { department_id: null })
 assert.equal((await h.sql('SELECT count(*)::int n FROM public."Employee_reporting_lines" WHERE employee_id=$1', [r.id]))[0].n, 0)
 // a same-day revision became active, the previous one is archived, the draft is untouched
 assert.deepEqual(await h.versions(), ['active:1', 'archived:1', 'draft:1'])
 assert.equal((await h.sql('SELECT count(*)::int n FROM public.organization_structure_assignments WHERE structure_version_id=$1 AND employee_id=$2', [draft.id, r.id]))[0].n, 0)
 const ev = (await h.sql(`SELECT action,after_value FROM app_private.organization_structure_events ORDER BY id DESC LIMIT 1`))[0]
 assert.equal(ev.action, 'employee_assignment'); assert.equal(ev.after_value.employee_id, r.id)
 // the new employee belongs to the manager's team (У-002) — the team view reads the same structure
 await h.as(2); assert.ok((await h.list({ view: 'team', show_closed: false })).team_available)
})

test('D-56: editing an employee changes department / manager through a revision; an unchanged save creates none', async t => {
 const h = await orgDb(); t.after(() => h.db.close())
 await h.as(6); await h.org('create', { name: 'Draft' })
 await h.as(6); await h.cmd('admin_employee_save', { id: 5, name: 'Synthetic five', role: 'specialist', active: true, department_id: h.office, manager_id: 4 })
 assert.deepEqual(await h.effective(5), { d: h.office, m: 4 })
 const before = await h.versions()
 await h.as(6); await h.cmd('admin_employee_save', { id: 5, name: 'Synthetic five', role: 'specialist', active: true, department_id: h.office, manager_id: 4 })
 assert.deepEqual(await h.versions(), before, 'no revision for an unchanged structure')
 await h.as(6); await h.cmd('admin_employee_save', { id: 5, name: 'Five renamed', role: 'specialist', active: true, department_id: h.office, manager_id: 4 })
 assert.equal((await h.sql('SELECT name FROM public."Employees" WHERE id=5'))[0].name, 'Five renamed')
 await h.as(6); await assert.rejects(h.cmd('admin_employee_save', { id: 5, name: 'Five', role: 'specialist', active: true, department_id: h.office, manager_id: 5 }), /REPORTING_CYCLE/)
 await h.as(6); await assert.rejects(h.cmd('admin_employee_save', { id: 5, name: 'Five', role: 'specialist', active: true, department_id: 999999, manager_id: 4 }), /INVALID_DEPARTMENT/)
 // historical versions keep their own values
 const archived = await h.sql(`SELECT a.department_id d,a.manager_employee_id m FROM public.organization_structure_assignments a JOIN public.organization_structure_versions v ON v.id=a.structure_version_id WHERE v.status='archived' AND a.employee_id=5 ORDER BY v.id LIMIT 1`)
 assert.deepEqual(archived, [{ d: null, m: 2 }])
})

test('D-56: scheduled future versions receive a new employee; without organization.manage the change is refused', async t => {
 const h = await orgDb(); t.after(() => h.db.close())
 await h.as(6); const future = await h.org('create', { name: 'Future' })
 const tomorrow = (await h.sql('SELECT (app_private.task_today()+1)::text d'))[0].d
 await h.as(6); await h.org('schedule', { id: future.id, revision: future.revision, effective_from: tomorrow })
 await h.as(6); const r = await h.cmd('admin_employee_save', { name: 'Joins today', role: 'specialist', active: true, email: 'joins.today@example.com', department_id: h.kitchen, manager_id: 2 })
 assert.deepEqual((await h.sql('SELECT department_id d,manager_employee_id m FROM public.organization_structure_assignments WHERE structure_version_id=$1 AND employee_id=$2', [future.id, r.id])), [{ d: h.kitchen, m: 2 }])
 await h.sql(`DELETE FROM app_private.role_permissions WHERE role='administrator' AND permission='organization.manage'`)
 await h.as(6); await assert.rejects(h.cmd('admin_employee_save', { name: 'No org right', role: 'specialist', active: true, email: 'no.org.right@example.com', department_id: h.kitchen }), /ORG_USE_VERSION/)
 // the same save without structure fields still works
 await h.as(6); assert.ok((await h.cmd('admin_employee_save', { name: 'No structure fields', role: 'specialist', active: true, email: 'no.structure@example.com' })).id)
})
