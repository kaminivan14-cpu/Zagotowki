import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { workDatabase, FIXTURE_FROM } from './helpers/work-db.mjs'
import { completeTask } from './helpers/stage3.mjs'

// Plan 2 Stage 3 (task2.md РБ-023 … РБ-025; У-012 … У-014, У-020; П-3, П-4) on the real migration chain in PGlite.
// "Today" is pinned per test by replacing app_private.task_today() in this disposable database only.
const extra = `INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(2,4,${FIXTURE_FROM});`
// Stage 5 (РБ-080 / У-063) generates up to the end of the sprint horizon (current + 3 sprints); the sprints of this
// disposable database come from the real clock, so these Plan 2 scenarios pin the horizon to its former minimum (one
// month from "today") to stay deterministic. The occurrence rules themselves are the production code; the sprint
// horizon is covered by tests/stage5-batch2-server.test.mjs.
async function rdb() {
 const h = await workDatabase(extra)
 await h.db.exec(`RESET ROLE; CREATE OR REPLACE FUNCTION app_private.rt_horizon() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT (app_private.task_today()+interval '1 month')::date $$;`)
 h.today = async d => { await h.db.exec(`RESET ROLE; CREATE OR REPLACE FUNCTION app_private.task_today() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT '${d}'::date $$;`) }
 h.instances = async (template, { all = false } = {}) => { await h.db.exec('RESET ROLE'); return (await h.db.query(`SELECT id,title,status,recurring_occurrence::text d,deadline_at,deleted_at,assigned_to_employee_id a,parent_task_id,recurring_edited,source_metadata FROM public."Tasks" WHERE recurring_template_id=$1 ${all ? '' : 'AND deleted_at IS NULL'} ORDER BY recurring_occurrence`, [template])).rows }
 h.generate = async () => { await h.db.exec('RESET ROLE; SET ROLE service_role'); try { return (await h.db.query('SELECT public.tasks_maintenance_recurring_generate(1000) v')).rows[0].v } finally { await h.db.exec('RESET ROLE') } }
 h.rlist = async (q = {}) => (await h.db.query('SELECT public.tasks_recurring_list($1::jsonb) v', [JSON.stringify(q)])).rows[0].v
 h.rdetails = async id => (await h.db.query('SELECT public.tasks_recurring_details($1) v', [id])).rows[0].v
 return h
}
const rule = (r) => ({ time: '11:00', ...r })
const days = (from, to) => { const out = []; for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10)); return out }
const dow = s => new Date(s + 'T00:00:00Z').getUTCDay() // 0 = Sunday

test('example 1 «Daily із керівником»: Mon–Fri 11:00 — every weekday of the next calendar month, no weekends, deadline 11:00 Warsaw', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 const tpl = await h.cmd('recurring_create', { template: { title: 'Daily із керівником', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'weekly', days_of_week: [1, 2, 3, 4, 5], starts_on: '2026-11-01' }) } })
 const got = await h.instances(tpl.id)
 const expected = days('2026-11-23', '2026-12-23').filter(d => ![0, 6].includes(dow(d)))
 assert.deepEqual(got.map(x => x.d), expected); assert.equal(got.length, 23)
 assert.ok(got.every(x => new Date(x.deadline_at).toISOString().endsWith('T10:00:00.000Z')), 'CET: 11:00 Warsaw = 10:00 UTC')
 assert.ok(got.every(x => x.status === 'todo' && x.a === 5 && x.source_metadata.recurring.template_id === tpl.id))
 // shown in the assignee's «Мої завдання» and counted there; no assignment notification, an «automatic» activity entry
 await h.as(5); const mine = await h.list({ view: 'my', show_closed: false, page_size: 50 })
 assert.equal(mine.views.my, 23); assert.ok(mine.items.every(x => x.recurring_template_id === tpl.id))
 assert.equal((await h.sql('SELECT count(*)::int n FROM public."Task_notifications" n JOIN public."Tasks" t ON t.id=n.task_id WHERE t.recurring_template_id=$1', [tpl.id]))[0].n, 0)
 await h.as(5); const ev = (await h.details(got[0].id)).events[0]; assert.equal(ev.event_type, 'TASK_CREATED'); assert.equal(ev.metadata.automatic, true); assert.equal(ev.metadata.reason, 'recurring_generated')
 // repeated generation (job + immediate triggers) creates no duplicates
 assert.equal((await h.generate()).created, 0); assert.equal((await h.generate()).created, 0)
 assert.equal((await h.instances(tpl.id)).length, 23)
 // the next day the window moves by one day: one more weekday at most
 await h.today('2026-11-24'); assert.equal((await h.generate()).created, 1); assert.equal((await h.instances(tpl.id)).at(-1).d, '2026-12-24')
})

test('example 2 «Місячна перевірка звіту продаж»: first Monday — every occurrence in the horizon, an open overdue one no longer holds the next back (П-31, changes П-3)', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 const tpl = await h.cmd('recurring_create', { template: { title: 'Місячна перевірка звіту продаж', assigned_to_employee_id: 2, recurrence: rule({ frequency: 'monthly', monthly_mode: 'weekday', week_of_month: 1, weekday: 1, starts_on: '2026-01-01' }) } })
 let got = await h.instances(tpl.id); assert.deepEqual(got.map(x => x.d), ['2026-12-07'])
 // overdue and still open: the next occurrence in the horizon is created anyway (П-31); the open one stays visible
 await h.today('2027-01-10'); assert.equal((await h.generate()).created, 1)
 got = await h.instances(tpl.id); assert.deepEqual(got.map(x => [x.d, x.status]), [['2026-12-07', 'todo'], ['2027-02-01', 'todo']])
 await h.as(2); assert.ok((await h.list({ view: 'my', show_closed: false })).items.some(x => x.id === got[0].id), 'the open instance stays in the list')
 // completing instances creates nothing beyond the horizon; repeated runs add nothing
 await completeTask(h.cmd, got[0].id, (await h.fresh(got[0].id)).version)
 await h.as(2); await completeTask(h.cmd, got[1].id, (await h.fresh(got[1].id)).version)
 assert.equal((await h.generate()).created, 0); assert.equal((await h.instances(tpl.id)).length, 2)
 assert.equal((await h.rlist()).items.find(x => x.id === tpl.id).next_occurrence, '2027-02-01', 'the next occurrence from today')
 await h.today('2027-02-01'); assert.equal((await h.generate()).created, 1); assert.equal((await h.instances(tpl.id)).at(-1).d, '2027-03-01')
})

test('example 3 + У-020 grouping: one-to-one quarterly children — 3 weeks away visible, 2 months away not; only children appear, labelled with the group', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 const group = await h.cmd('recurring_create', { template: { title: 'Проведення one-to-one із працівниками', children: [
  { title: 'Провести one-to-one з Артуром', assigned_to_employee_id: 2, recurrence: rule({ frequency: 'monthly', interval: 3, starts_on: '2026-12-14' }) },
  { title: 'Провести one-to-one з Марією', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'monthly', interval: 3, starts_on: '2027-01-22' }) },
 ] } })
 const kids = (await h.rdetails(group.id)).children
 assert.equal(group.recurrence, null); assert.equal(group.assigned_to_employee_id, null)
 assert.equal((await h.instances(group.id)).length, 0, 'the grouping parent creates no task')
 const arthur = await h.instances(kids[0].id), maria = await h.instances(kids[1].id)
 assert.deepEqual(arthur.map(x => x.d), ['2026-12-14']); assert.deepEqual(maria, [])
 assert.deepEqual(arthur[0].source_metadata.recurring.group, { id: group.id, title: 'Проведення one-to-one із працівниками' })
 const listed = (await h.rlist()).items
 assert.deepEqual(listed.map(x => [x.title, x.depth, x.kind]), [['Проведення one-to-one із працівниками', 0, 'group'], ['Провести one-to-one з Артуром', 1, 'recurring'], ['Провести one-to-one з Марією', 1, 'recurring']])
 assert.equal(listed[2].next_occurrence, '2027-01-22')
 // three weeks before Maria's date it appears
 await h.today('2027-01-01'); assert.equal((await h.generate()).created, 1); assert.deepEqual((await h.instances(kids[1].id)).map(x => x.d), ['2027-01-22'])
})

test('У-020 and Backlog: a tree without any rule is refused; a template cannot be Backlog; instances cannot enter Backlog', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 await assert.rejects(h.cmd('recurring_create', { template: { title: 'No rule', children: [{ title: 'Child', assigned_to_employee_id: 2 }] } }), /RECURRING_TREE_WITHOUT_RULE/)
 assert.equal((await h.sql('SELECT count(*)::int n FROM public."Recurring_templates"'))[0].n, 0, 'nothing saved')
 await h.as(2)
 await assert.rejects(h.cmd('recurring_create', { template: { title: 'Backlog tpl', assigned_to_employee_id: 2, status: 'backlog', recurrence: rule({ frequency: 'daily', starts_on: '2026-11-23' }) } }), /RECURRING_BACKLOG/)
 await assert.rejects(h.cmd('recurring_create', { template: { title: 'No assignee', recurrence: rule({ frequency: 'daily', starts_on: '2026-11-23' }) } }), /RECURRING_ASSIGNEE_REQUIRED/)
 await assert.rejects(h.cmd('recurring_create', { template: { title: 'Bad rule', assigned_to_employee_id: 2, recurrence: { frequency: 'daily', starts_on: '2026-11-23', time: '26:00' } } }), /INVALID_RECURRENCE/)
 const tree = await h.cmd('recurring_create', { template: { title: 'Group', children: [{ title: 'Only rule', assigned_to_employee_id: 2, recurrence: rule({ frequency: 'weekly', starts_on: '2026-11-23' }) }] } })
 const child = (await h.rdetails(tree.id)).children[0]
 // removing the only rule or deleting the only recurring node would leave a tree without rules
 await assert.rejects(h.cmd('recurring_update', { template_id: child.id, version: child.version, recurrence: null }), /RECURRING_TREE_WITHOUT_RULE/)
 await assert.rejects(h.cmd('recurring_delete', { template_id: child.id, version: child.version }), /RECURRING_TREE_WITHOUT_RULE/)
 await assert.rejects(h.cmd('recurring_update', { template_id: child.id, version: child.version, status: 'backlog' }), /RECURRING_BACKLOG/)
 const inst = (await h.instances(child.id))[0]
 await h.as(2); await assert.rejects(h.cmd('set_backlog', { task_id: inst.id, version: (await h.fresh(inst.id)).version, backlog: true }), /RECURRING_BACKLOG/)
})

test('РБ-025 / У-014: deactivation hides future incomplete instances everywhere, keeps completed; reactivation from today, no backfill; child stays off', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 const root = await h.cmd('recurring_create', { template: { title: 'Daily root', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'daily', starts_on: '2026-11-23' }), children: [
  { title: 'Weekly child', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'weekly', starts_on: '2026-11-23' }) },
  { title: 'Monthly child', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'monthly', starts_on: '2026-11-25' }) } ] } })
 const [weekly, monthly] = (await h.rdetails(root.id)).children
 let inst = await h.instances(root.id); assert.equal(inst.length, 31)
 // finish today's instance, then switch the employee-specific child off by itself
 await h.as(5); await completeTask(h.cmd, inst[0].id, (await h.fresh(inst[0].id)).version)
 await h.as(2); await h.cmd('recurring_set_active', { template_id: monthly.id, version: monthly.version, active: false })
 await h.as(2); const r1 = await h.cmd('recurring_set_active', { template_id: root.id, version: (await h.rdetails(root.id)).template.version, active: false })
 assert.ok(r1.affected_instances >= 30)
 const lists = async () => { await h.as(5); const out = []; for (const show_closed of [false, true]) for (const view of ['my', 'relevant', 'all']) out.push(await h.list({ view, show_closed, page_size: 50 })); return out }
 for (const l of await lists()) assert.ok(!l.items.some(x => x.recurring_template_id && x.status !== 'completed'), 'no future instance of an inactive template in any list mode')
 assert.deepEqual((await h.instances(root.id)).map(x => [x.d, x.status]), [['2026-11-23', 'completed']])
 const states = Object.fromEntries((await h.rlist({ status: 'all' })).items.map(x => [x.title, [x.active, x.inactive_reason]]))
 assert.deepEqual(states, { 'Daily root': [false, 'manual'], 'Weekly child': [false, 'parent'], 'Monthly child': [false, 'manual'] })
 assert.deepEqual((await h.rlist({ status: 'active' })).items.length, 0); assert.equal((await h.rlist({ status: 'inactive' })).items.length, 3)
 assert.equal((await h.generate()).created, 0)
 // ten days later: reactivation creates from today on; the inactive period is not backfilled; the manual child stays off
 await h.today('2026-12-03'); await h.as(2)
 await h.cmd('recurring_set_active', { template_id: root.id, version: (await h.rdetails(root.id)).template.version, active: true })
 inst = await h.instances(root.id)
 assert.deepEqual(inst.map(x => x.d), ['2026-11-23', ...days('2026-12-03', '2027-01-03')])
 assert.ok(!inst.some(x => x.d > '2026-11-23' && x.d < '2026-12-03'))
 assert.ok((await h.instances(weekly.id)).length > 0)
 assert.deepEqual(await h.instances(monthly.id), [])
 assert.equal((await h.rlist()).items.find(x => x.title === 'Monthly child').inactive_reason, 'manual')
 const hist = (await h.rdetails(root.id)).events.map(e => e.event_type); assert.deepEqual(hist.slice(0, 3), ['TEMPLATE_ACTIVATED', 'TEMPLATE_DEACTIVATED', 'TEMPLATE_CREATED'])
 // a child under an inactive parent cannot be switched on alone
 await h.as(2); await h.cmd('recurring_set_active', { template_id: root.id, version: (await h.rdetails(root.id)).template.version, active: false })
 await assert.rejects(h.cmd('recurring_set_active', { template_id: monthly.id, version: (await h.rdetails(monthly.id)).template.version, active: true }), /RECURRING_PARENT_INACTIVE/)
})

test('У-013: a template change reaches only future, incomplete, unedited instances; rule change re-plans; copied subtasks follow', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 const tpl = await h.cmd('recurring_create', { template: { title: 'Weekly report', assigned_to_employee_id: 5, checklist: ['Collect', 'Send'], recurrence: rule({ frequency: 'weekly', days_of_week: [1, 4], starts_on: '2026-11-23' }),
  children: [{ title: 'Copied subtask', assigned_to_employee_id: 5 }] } })
 let inst = await h.instances(tpl.id); assert.equal(inst.length, 9) // Mondays 23.11–21.12 (5) + Thursdays 26.11–17.12 (4)
 const copies = await h.sql('SELECT parent_task_id p,title FROM public."Tasks" WHERE parent_task_id=ANY($1) ORDER BY id', [inst.map(x => x.id)])
 assert.equal(copies.length, 9); assert.ok(copies.every(c => c.title === 'Copied subtask'))
 await h.as(5); const d0 = await h.details(inst[0].id); assert.deepEqual(d0.checklist.map(c => c.text), ['Collect', 'Send'])
 // one completed by its assignee (after its copied subtask), one edited by hand
 const kid0 = (await h.sql('SELECT id,version FROM public."Tasks" WHERE parent_task_id=$1', [inst[0].id]))[0]
 await h.as(5); await completeTask(h.cmd, kid0.id, kid0.version)
 for (const item of d0.checklist) { await h.as(5); await h.cmd('checklist_toggle', { task_id: inst[0].id, version: (await h.fresh(inst[0].id)).version, item_id: item.id, completed: true }) }
 await h.as(5); await completeTask(h.cmd, inst[0].id, (await h.fresh(inst[0].id)).version)
 await h.as(2); await h.cmd('update', { task_id: inst[1].id, version: (await h.fresh(inst[1].id)).version, title: 'Edited by hand' })
 await h.as(2); const cur = (await h.rdetails(tpl.id)).template
 const r = await h.cmd('recurring_update', { template_id: tpl.id, version: cur.version, assigned_to_employee_id: 2, title: 'Weekly report v2', checklist: ['Collect', 'Check', 'Send'] })
 assert.equal(r.updated_instances, 7) // 9 − 1 completed − 1 edited by hand
 inst = await h.instances(tpl.id)
 assert.deepEqual([inst[0].a, inst[0].title, inst[0].status], [5, 'Weekly report', 'completed'])
 assert.deepEqual([inst[1].a, inst[1].title, inst[1].recurring_edited], [5, 'Edited by hand', true])
 assert.ok(inst.slice(2).every(x => x.a === 2 && x.title === 'Weekly report v2'))
 await h.as(2); assert.deepEqual((await h.details(inst[2].id)).checklist.map(c => c.text), ['Collect', 'Check', 'Send'])
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_notifications" n JOIN public."Task_events" e ON e.id=n.event_id WHERE n.task_id=ANY($1) AND (e.metadata->>'automatic')::boolean`, [inst.map(x => x.id)]))[0].n, 0, 'automatic updates notify nobody')
 // rule change: Thursdays dropped, time moved to 09:30; the hand-edited Thursday instance (if any) is kept
 await h.as(2); const v2 = (await h.rdetails(tpl.id)).template.version
 await h.cmd('recurring_update', { template_id: tpl.id, version: v2, recurrence: rule({ frequency: 'weekly', days_of_week: [1], starts_on: '2026-11-23', time: '09:30' }) })
 inst = await h.instances(tpl.id)
 const future = inst.filter(x => x.status === 'todo' && !x.recurring_edited)
 assert.ok(future.length > 0 && future.every(x => dow(x.d) === 1 && new Date(x.deadline_at).toISOString().endsWith('T08:30:00.000Z')))
 assert.ok(inst.some(x => x.title === 'Edited by hand'))
 assert.ok((await h.instances(tpl.id, { all: true })).some(x => x.source_metadata.recurring.hidden === 'rule_changed'))
})

test('РБ-024 edge dates: month end, February, leap year, year change, DST in Europe/Warsaw, count/until end, window boundary', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.as(2)
 const make = async (title, r) => h.cmd('recurring_create', { template: { title, assigned_to_employee_id: 2, recurrence: rule(r) } })
 await h.today('2027-01-31')
 // window = 2027-01-31 … 2027-02-28 (calendar month, inclusive); the 31st of February does not exist
 const eom = await make('31st', { frequency: 'monthly', day_of_month: 31, starts_on: '2026-10-31' })
 assert.deepEqual((await h.instances(eom.id)).map(x => x.d), ['2027-01-31'])
 const boundary = await make('Boundary', { frequency: 'daily', starts_on: '2027-02-28' })
 assert.deepEqual((await h.instances(boundary.id)).map(x => x.d), ['2027-02-28'], 'a date exactly on the window end is included')
 await h.today('2028-02-01')
 const leap = await make('Leap', { frequency: 'yearly', starts_on: '2024-02-29' })
 assert.deepEqual((await h.instances(leap.id)).map(x => x.d), ['2028-02-29'])
 await h.today('2026-12-20')
 const ny = await make('Year change', { frequency: 'weekly', days_of_week: [5], starts_on: '2026-12-01' })
 assert.deepEqual((await h.instances(ny.id)).map(x => x.d), ['2026-12-25', '2027-01-01', '2027-01-08', '2027-01-15'])
 // DST: 2027-03-28 02:30 does not exist (→ 03:30 CEST = 01:30Z); 2027-10-31 02:30 happens twice (→ the later, CET = 01:30Z)
 await h.today('2027-03-20')
 const spring = await make('Spring', { frequency: 'weekly', days_of_week: [7], starts_on: '2027-03-01', time: '02:30' })
 const sp = Object.fromEntries((await h.instances(spring.id)).map(x => [x.d, new Date(x.deadline_at).toISOString()]))
 assert.equal(sp['2027-03-21'], '2027-03-21T01:30:00.000Z'); assert.equal(sp['2027-03-28'], '2027-03-28T01:30:00.000Z'); assert.equal(sp['2027-04-04'], '2027-04-04T00:30:00.000Z')
 await h.today('2027-10-25')
 const autumn = await make('Autumn', { frequency: 'weekly', days_of_week: [7], starts_on: '2027-10-01', time: '02:30' })
 const au = Object.fromEntries((await h.instances(autumn.id)).map(x => [x.d, new Date(x.deadline_at).toISOString()]))
 assert.equal(au['2027-10-31'], '2027-10-31T01:30:00.000Z'); assert.equal(au['2027-11-07'], '2027-11-07T01:30:00.000Z')
 assert.equal(Object.keys(au).length, new Set(Object.keys(au)).size, 'one occurrence per local date across the DST change')
 // end conditions
 await h.today('2026-11-23')
 const counted = await make('Three times', { frequency: 'daily', interval: 2, starts_on: '2026-11-21', end_type: 'count', count: 3 })
 assert.deepEqual((await h.instances(counted.id)).map(x => x.d), ['2026-11-23', '2026-11-25'], 'the first of three was before today (not backfilled)')
 const until = await make('Until', { frequency: 'daily', starts_on: '2026-11-23', end_type: 'until', until: '2026-11-25' })
 assert.deepEqual((await h.instances(until.id)).map(x => x.d), ['2026-11-23', '2026-11-24', '2026-11-25'])
 assert.equal((await h.rlist()).items.find(x => x.title === 'Until').next_occurrence, '2026-11-23')
 await h.today('2026-11-26'); assert.equal((await h.rlist()).items.find(x => x.title === 'Until').next_occurrence, null)
})

test('РБ-024 idempotency: the unique (template, date) key refuses duplicates; concurrent runs and retries create each occurrence once', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 const tpl = await h.cmd('recurring_create', { template: { title: 'Daily', assigned_to_employee_id: 2, recurrence: rule({ frequency: 'daily', starts_on: '2026-11-23' }) } })
 const one = (await h.instances(tpl.id))[0]
 await assert.rejects(h.sql(`INSERT INTO public."Tasks"(title,created_by_employee_id,assigned_to_employee_id,recurring_template_id,recurring_occurrence) VALUES('dup',2,2,$1,$2)`, [tpl.id, one.d]), /tasks_recurring_occurrence|duplicate key/)
 // two "workers" in one transaction (the second sees the first's rows) and a retried command with the same operation id
 await h.db.exec('RESET ROLE; BEGIN'); await h.db.query('SELECT app_private.rt_generate(NULL,1000)'); await h.db.query('SELECT app_private.rt_generate(NULL,1000)'); await h.db.exec('COMMIT')
 const op = randomUUID(); await h.as(2)
 const v = (await h.rdetails(tpl.id)).template.version
 await h.cmd('recurring_update', { template_id: tpl.id, version: v, title: 'Daily v2' }, op)
 await h.cmd('recurring_update', { template_id: tpl.id, version: v, title: 'Daily v2' }, op)
 const all = await h.instances(tpl.id)
 assert.equal(all.length, new Set(all.map(x => x.d)).size); assert.equal(all.length, 31)
})

test('РБ-020 for templates and rights: delete hides future incomplete instances and keeps completed; rights follow task rules; job is service-role only', async t => {
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 const tpl = await h.cmd('recurring_create', { template: { title: 'Owned by two', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'daily', starts_on: '2026-11-23' }) } })
 const first = (await h.instances(tpl.id))[0]
 await h.as(5); await completeTask(h.cmd, first.id, (await h.fresh(first.id)).version)
 // the assignee may read but neither edit nor delete; an unrelated employee cannot even read
 const v = (await h.rdetails(tpl.id)).template.version
 assert.deepEqual((await h.rdetails(tpl.id)).permissions, { edit: false, delete: false })
 await assert.rejects(h.cmd('recurring_update', { template_id: tpl.id, version: v, title: 'x' }), /TASKS_DENIED/)
 await assert.rejects(h.cmd('recurring_delete', { template_id: tpl.id, version: v }), /TASKS_DENIED/)
 await h.as(1); await assert.rejects(h.rdetails(tpl.id), /TASKS_DENIED/)
 assert.equal((await h.rlist()).items.length, 0)
 await assert.rejects(h.cmd('recurring_create', { template: { title: 'For someone else', assigned_to_employee_id: 2, recurrence: rule({ frequency: 'daily', starts_on: '2026-11-23' }) } }), /TASKS_DENIED/)
 await assert.rejects(h.db.query('SELECT public.tasks_maintenance_recurring_generate(10)'), /permission denied/)
 await assert.rejects(h.sql('SELECT 1').then(() => h.as(1)).then(() => h.db.query('SELECT * FROM public."Recurring_templates"')), /permission denied/)
 // the director (2 reports to 4) deletes it
 await h.as(4); const del = await h.cmd('recurring_delete', { template_id: tpl.id, version: v })
 assert.equal(del.hidden_instances, 30)
 assert.deepEqual((await h.instances(tpl.id)).map(x => [x.d, x.status]), [['2026-11-23', 'completed']])
 assert.equal((await h.generate()).created, 0)
 await h.as(5); assert.ok(!(await h.list({ view: 'my', show_closed: true, page_size: 50 })).items.some(x => x.status !== 'completed' && x.recurring_template_id === tpl.id))
})

test('РБ-024 / D-63 template attachments: validated like task files, offered read-only to instances, synced for unedited future ones', async t => {
 const { uid } = await import('./helpers/audit-db.mjs')
 const h = await rdb(); t.after(() => h.db.close()); await h.today('2026-11-23'); await h.as(2)
 const tpl = await h.cmd('recurring_create', { template: { title: 'With manual', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'weekly', starts_on: '2026-11-23' }) } })
 const fileId = randomUUID(), key = `${uid(2)}/${fileId}`
 await h.db.exec(`RESET ROLE; INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('tasks-private','${key}','{"mimetype":"application/pdf","size":10}')`)
 // only an editor of the template may attach; the object must exist and belong to the uploader
 await h.as(5); await assert.rejects(h.cmd('recurring_file_register', { template_id: tpl.id, id: fileId, object_key: key, name: 'manual.pdf', mime: 'application/pdf', size_bytes: 10 }), /TASKS_DENIED/)
 await h.as(2); await assert.rejects(h.cmd('recurring_file_register', { template_id: tpl.id, id: randomUUID(), object_key: `${uid(2)}/missing`, name: 'x.pdf', mime: 'application/pdf', size_bytes: 10 }), /INVALID_ATTACHMENT/)
 await assert.rejects(h.cmd('recurring_file_register', { template_id: tpl.id, id: randomUUID(), object_key: key, name: 'manual.exe', mime: 'application/pdf', size_bytes: 10 }), /ATTACHMENT_TYPE/)
 const reg = await h.cmd('recurring_file_register', { template_id: tpl.id, id: fileId, object_key: key, name: 'manual.pdf', mime: 'application/pdf', size_bytes: 10 })
 assert.equal(reg.instances, 5)
 // the assignee reads the file through an instance; the instance shows it as a template attachment
 const inst = await h.instances(tpl.id)
 await h.as(5); const d = await h.details(inst[0].id); assert.deepEqual(d.template_attachments.map(f => f.name), ['manual.pdf'])
 assert.equal((await h.db.query('SELECT public.tasks_file($1::uuid) v', [fileId])).rows[0].v.name, 'manual.pdf')
 // an unrelated employee cannot read it
 await h.as(1); await assert.rejects(h.db.query('SELECT public.tasks_file($1::uuid) v', [fileId]), /TASKS_DENIED/)
 // a hand-edited instance keeps its list; the others follow the removal; history records both events
 await h.as(5); await h.cmd('update', { task_id: inst[1].id, version: (await h.fresh(inst[1].id)).version, title: 'Edited' }).catch(() => null)
 await h.as(2); await h.cmd('update', { task_id: inst[1].id, version: (await h.fresh(inst[1].id)).version, title: 'Edited' })
 await h.as(2); const rm = await h.cmd('recurring_file_remove', { template_id: tpl.id, file_id: fileId }); assert.equal(rm.instances, 4)
 const after = await h.instances(tpl.id)
 assert.deepEqual(after.map(x => x.source_metadata.attachments.length), [0, 1, 0, 0, 0])
 assert.deepEqual((await h.rdetails(tpl.id)).events.slice(0, 2).map(e => e.event_type), ['TEMPLATE_FILE_REMOVED', 'TEMPLATE_FILE_ADDED'])
 // instances generated later carry the current list (empty now)
 await h.today('2026-12-28'); await h.generate(); assert.deepEqual((await h.instances(tpl.id)).at(-1).source_metadata.attachments, [])
})
