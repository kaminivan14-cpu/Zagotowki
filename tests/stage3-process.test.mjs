import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { workDatabase } from './helpers/work-db.mjs'
import { completeTask } from './helpers/stage3.mjs'

// Stage 3 — РБ-039 / У-029 (process run = one root task with the steps as subtasks), П-12 (root assignee), РБ-010 /
// П-13 (root progress), РБ-034 for process templates (step / run department → task department, new launches only).
// Fixture (helpers/work-db.mjs): 5 specialist reporting to 2, 6 administrator.
const step = (title, role, extra = {}) => ({ key: randomUUID(), title, description: '', responsible_role: role, estimated_minutes: 30, priority: 'medium', parallel: true, depends_on: [], raci: { accountable: [], consulted: [], informed: [] }, result_type: 'done', checklist: [], attachments: [], offset_days: 0, ...extra })
// Company calendar days (Europe/Warsaw, the zone of app_private.task_today()). A UTC date is still «yesterday» between
// 00:00 and 01:00/02:00 Warsaw time, and the server refuses a launch that starts in the past (INVALID_PLAN_DATE).
const companyToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
const day = n => { const d = new Date(`${companyToday}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

async function launchFiveSteps({ cmd, as, sql }, { archivedDepartment = false } = {}) {
 await sql(`INSERT INTO public."Departments"(id,code,name,active) OVERRIDING SYSTEM VALUE VALUES(901,'s3a','S3 Alpha',true),(902,'s3b','S3 Beta',true),(903,'s3c','S3 Archived',${!archivedDepartment})`)
 await as(6)
 const steps = [step('Крок 1', 'administrator', { department_id: 901 }), step('Крок 2', 'specialist'), step('Крок 3', 'specialist'), step('Крок 4', 'administrator', { department_id: 903 }), step('Крок 5', 'specialist')]
 const doc = { schema_version: 2, name: 'Введення новинки', goal: 'Мета', expected_result: 'Результат', responsible_role: 'administrator', involved_roles: ['administrator', 'specialist'], launch_type: 'manual', sequential_stages: false, attachments: [],
  stages: [{ key: randomUUID(), name: 'Етап 1', tasks: steps.slice(0, 3) }, { key: randomUUID(), name: 'Етап 2', tasks: steps.slice(3) }] }
 const p = await cmd('process_create', { definition: doc })
 await cmd('process_publish', { version_id: p.version_id, revision: 1 })
 const launch = await cmd('process_launch', { version_id: p.version_id, starts_on: day(0), deadline: day(7), name: 'Введення новинки', role_assignments: { administrator: 6, specialist: 5 }, department_id: 902 })
 return { launch, version: p.version_id, steps }
}

test('a launch creates one root task «<name> — dd.mm.yyyy» with all steps as ordered subtasks, progress 0/5', async t => {
 const ctx = await workDatabase(); t.after(() => ctx.db.close())
 const { cmd, sql, details, list } = ctx
 const { launch, version } = await launchFiveSteps(ctx)
 assert.ok(launch.root_task_id, 'launch returns the root')
 const [run] = await sql(`SELECT * FROM public."Process_instances" WHERE id=$1`, [launch.instance_id])
 assert.equal(run.root_task_id, launch.root_task_id)
 const [root] = await sql(`SELECT * FROM public."Tasks" WHERE id=$1`, [launch.root_task_id])
 const today = (await sql(`SELECT to_char(app_private.task_today(),'DD.MM.YYYY') d`))[0].d
 assert.equal(root.title, `Введення новинки — ${today}`)
 assert.equal(root.status, 'todo'); assert.equal(root.assigned_to_employee_id, 6) // launcher: v2 templates name no person (П-12)
 assert.equal(root.source_type, 'process'); assert.equal(root.source_metadata.process_root, true); assert.equal(root.source_namespace, null)
 const children = await sql(`SELECT id,title,status,parent_task_id FROM public."Tasks" WHERE parent_task_id=$1 ORDER BY id`, [root.id])
 assert.deepEqual(children.map(c => c.title), ['Крок 1', 'Крок 2', 'Крок 3', 'Крок 4', 'Крок 5'])
 assert.ok(children.every(c => c.status === 'todo'), 'generated steps start in To do, never Backlog')
 assert.equal((await sql(`SELECT count(*)::int n FROM public."Tasks" WHERE source_namespace=$1 AND parent_task_id IS NULL`, ['process:' + launch.instance_id]))[0].n, 0)
 await ctx.as(6)
 const d = await details(root.id)
 assert.deepEqual([d.progress.done, d.progress.total], [0, 5])
 assert.equal(d.process_root?.instance_id ?? d.task.source_metadata.process_instance_id, launch.instance_id)
 const row = (await list({ view: 'all', show_closed: false, page_size: 50 })).items.find(x => x.id === root.id)
 assert.equal(row.process_root, launch.instance_id); assert.equal(row.depth, 0)
 assert.deepEqual([row.progress.done, row.progress.total], [0, 5])
 // the root cannot be completed while a step is incomplete (У-003)
 let r = await cmd('status', { task_id: root.id, version: root.version, status: 'in_progress' })
 r = await cmd('status', { task_id: root.id, version: r.version, status: 'review' })
 await assert.rejects(cmd('status', { task_id: root.id, version: r.version, status: 'completed' }), /SUBTASKS_INCOMPLETE/)
 // the template is never changed by work on the run
 const before = (await sql(`SELECT md5(definition::text) h FROM public."Process_versions" WHERE id=$1`, [version]))[0].h
 await ctx.as(6)
 const first = (await details(children[0].id)).task
 await cmd('update', { task_id: first.id, version: first.version, priority: 'high' })
 assert.equal((await sql(`SELECT md5(definition::text) h FROM public."Process_versions" WHERE id=$1`, [version]))[0].h, before)
})

test('steps get the template / launch department; the root gets the run department; archived template departments refuse the launch', async t => {
 const ctx = await workDatabase(); t.after(() => ctx.db.close())
 const { launch } = await launchFiveSteps(ctx)
 const rows = await ctx.sql(`SELECT title,task_department_id FROM public."Tasks" WHERE source_namespace=$1 ORDER BY id`, ['process:' + launch.instance_id])
 assert.deepEqual(rows.map(r => [r.title, r.task_department_id == null ? null : Number(r.task_department_id)]),
  [['Крок 1', 901], ['Крок 2', 902], ['Крок 3', 902], ['Крок 4', 903], ['Крок 5', 902]])
 const [root] = await ctx.sql(`SELECT task_department_id FROM public."Tasks" WHERE id=$1`, [launch.root_task_id])
 assert.equal(Number(root.task_department_id), 902)
 // an archived department in a published template: the existing launch rule refuses the run (nothing is created)
 const other = await workDatabase(); t.after(() => other.db.close())
 await assert.rejects(launchFiveSteps(other, { archivedDepartment: true }), /INVALID_DEPARTMENT/)
})

test('a step assignee sees the root once as context and only their own steps; progress counts done, excludes cancelled', async t => {
 const ctx = await workDatabase(); t.after(() => ctx.db.close())
 const { cmd, as, list, details, sql } = ctx
 const { launch } = await launchFiveSteps(ctx)
 await as(5)
 const mine = await list({ view: 'my', show_closed: false, page_size: 50 })
 const root = mine.items.find(x => x.id === launch.root_task_id)
 assert.ok(root, 'root shown as minimal context'); assert.equal(root.match, false)
 const under = mine.items.filter(x => x.tree_parent_id === launch.root_task_id)
 assert.deepEqual(under.map(x => x.title), ['Крок 2', 'Крок 3', 'Крок 5']) // template order (same deadline)
 assert.ok(under.every(x => x.assigned_to_employee_id === 5), 'no step of another user')
 const card = await details(launch.root_task_id)
 assert.equal(card.task.id, launch.root_task_id); assert.equal(card.children_hidden, 2)
 // progress of the root: Done counts, Cancelled is excluded (П-13)
 await as(6)
 const steps = await sql(`SELECT id,version FROM public."Tasks" WHERE parent_task_id=$1 ORDER BY id`, [launch.root_task_id])
 await as(6)
 await completeTask(cmd, steps[0].id, steps[0].version)
 await cmd('status', { task_id: steps[3].id, version: steps[3].version, status: 'cancelled' })
 const d = await details(launch.root_task_id)
 assert.deepEqual([d.progress.done, d.progress.total], [1, 4])
})
