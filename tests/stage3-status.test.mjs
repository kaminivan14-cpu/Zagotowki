import test from 'node:test'
import assert from 'node:assert/strict'
import { workDatabase } from './helpers/work-db.mjs'

// Stage 3 — РБ-032 status model (У-021 … У-023, У-031, У-032, П-8, П-9, П-11, П-13) and the server part of РБ-031, on
// the real migration chain in PGlite. Fixture: 1 specialist, 2 manager, 4 director, 5 specialist reporting to 2,
// 6 administrator, 7 owner, 8 expert.
const move = (cmd, task, status, extra = {}) => cmd('status', { task_id: task.id, version: task.version, status, ...extra })

test('forward one step at a time, no skipping (UI and API), backward to any earlier status, Done reopens backwards', async t => {
 const { db, as, cmd, fresh } = await workDatabase(); t.after(() => db.close()); await as(2)
 let task = await cmd('create', { title: 'Sequence', assigned_to_employee_id: 5 })
 assert.equal(task.status, 'todo')
 await assert.rejects(move(cmd, task, 'review'), /STATUS_SKIP/)
 await assert.rejects(move(cmd, task, 'completed'), /STATUS_SKIP/)
 task = await move(cmd, task, 'in_progress'); assert.equal(task.status, 'in_progress')
 task = await move(cmd, task, 'review'); assert.equal(task.status, 'review')
 task = await move(cmd, task, 'in_progress'); assert.equal(task.status, 'in_progress') // back to rework (П-8)
 task = await move(cmd, task, 'review')
 const done = await move(cmd, task, 'completed')
 assert.equal(done.status, 'completed'); assert.ok(done.completed_at); assert.equal(done.checklist_open, 0)
 task = await move(cmd, done, 'review'); assert.equal(task.status, 'review'); assert.equal(task.completed_at, null)
 // Stage 4 П-22: Review / In progress / On hold never go back to Backlog; To do → Backlog does (deadline cleared after confirmation, У-039)
 await assert.rejects(move(cmd, task, 'backlog'), /BACKLOG_ACTIVE_STATE/)
 task = await move(cmd, task, 'todo'); assert.equal(task.status, 'todo') // backward to any earlier status
 task = await move(cmd, task, 'backlog', { confirm: true }); assert.equal(task.status, 'backlog')
 await assert.rejects(move(cmd, task, 'in_progress'), /STATUS_SKIP/)
 task = await move(cmd, task, 'todo'); assert.equal((await fresh(task.id)).status, 'todo')
 await assert.rejects(move(cmd, task, 'planned'), /STATUS_INVALID/)
 await assert.rejects(move(cmd, { ...task, version: task.version - 1 }, 'in_progress'), /TASK_VERSION_CONFLICT/)
})

test('On hold: only from To do / In progress / Review, resumes exactly where it was, active, not overdue, blocks the parent', async t => {
 const { db, as, cmd, fresh, list } = await workDatabase(); t.after(() => db.close()); await as(2)
 const parent = await cmd('create', { title: 'Parent', assigned_to_employee_id: 5 })
 let child = await cmd('create', { title: 'Child', assigned_to_employee_id: 5, parent_task_id: parent.id, deadline_at: '2020-01-01T10:00:00Z' })
 child = await move(cmd, child, 'in_progress')
 child = await move(cmd, child, 'on_hold', { reason: 'Чекаємо постачальника' })
 assert.equal(child.status, 'on_hold'); assert.equal(child.paused_from_status, 'in_progress')
 await assert.rejects(move(cmd, child, 'todo'), /STATUS_RESUME_PREVIOUS/)
 await assert.rejects(move(cmd, child, 'review'), /STATUS_RESUME_PREVIOUS/)
 const row = (await list({ view: 'all', show_closed: false })).items.find(x => x.id === child.id)
 assert.ok(row, 'an on-hold task stays in active lists'); assert.equal(row.overdue, false)
 // parent cannot be completed while a direct child is on hold (У-031)
 let p = await fresh(parent.id); p = await move(cmd, p, 'in_progress'); p = await move(cmd, p, 'review')
 await assert.rejects(move(cmd, p, 'completed'), /SUBTASKS_INCOMPLETE/)
 child = await move(cmd, await fresh(child.id), 'in_progress')
 assert.equal(child.status, 'in_progress'); assert.equal(child.paused_from_status, null)
 let backlog = await cmd('create', { title: 'Backlog item' }); backlog = await fresh(backlog.id)
 if (backlog.status === 'backlog') await assert.rejects(move(cmd, backlog, 'on_hold'), /STATUS_HOLD_SOURCE/)
 const done = await move(cmd, await move(cmd, await move(cmd, await cmd('create', { title: 'D', assigned_to_employee_id: 5 }), 'in_progress'), 'review'), 'completed')
 await assert.rejects(move(cmd, done, 'on_hold'), /STATUS_HOLD_SOURCE/)
})

test('Cancelled: author, director, administrator, owner only (П-9); not from Done; reopens only into To do; excluded from progress, never blocks', async t => {
 // the manager (2) reports to the director (4), so the director reads the tasks of 2's team
 const { db, as, cmd, fresh, details } = await workDatabase(`INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(2,4,DATE '2026-01-01');`); t.after(() => db.close()); await as(1)
 // the specialist (1) authors a task for 5; manager 2 manages 5 (edit right through the scope) but is not the author
 const own = await cmd('create', { title: 'Own task' })
 await as(2)
 const managed = await cmd('create', { title: 'Managed', assigned_to_employee_id: 5 })
 await as(5)
 await assert.rejects(move(cmd, await fresh(managed.id), 'cancelled'), /STATUS_CANCEL_DENIED/) // the assignee may not cancel
 await as(4)
 const byDirector = await move(cmd, await fresh(managed.id), 'cancelled', { reason: 'Не потрібно' })
 assert.equal(byDirector.status, 'cancelled')
 await assert.rejects(move(cmd, byDirector, 'in_progress'), /STATUS_REOPEN_TODO/)
 await as(2)
 const reopened = await move(cmd, await fresh(managed.id), 'todo'); assert.equal(reopened.status, 'todo')
 await as(1)
 assert.equal((await move(cmd, await fresh(own.id), 'cancelled')).status, 'cancelled') // author
 // legacy cancel action follows the same rule
 await as(2)
 const second = await cmd('create', { title: 'Second', assigned_to_employee_id: 5 })
 await as(5)
 await assert.rejects(cmd('cancel', { task_id: second.id, version: second.version }), /STATUS_CANCEL_DENIED|TASKS_DENIED/)
 // progress: 4 children, 1 cancelled, 2 done → 2/3; cancelled children never block completion (У-032, П-13)
 await as(2)
 const parent = await cmd('create', { title: 'Progress parent', assigned_to_employee_id: 5 })
 const kids = []
 for (const n of [1, 2, 3, 4]) kids.push(await cmd('create', { title: `Kid ${n}`, assigned_to_employee_id: 5, parent_task_id: parent.id }))
 const finish = async k => move(cmd, await move(cmd, await move(cmd, await fresh(k.id), 'in_progress'), 'review'), 'completed')
 await finish(kids[0]); await finish(kids[1])
 await move(cmd, await fresh(kids[2].id), 'cancelled')
 assert.deepEqual((await details(parent.id)).progress, { total: 3, done: 2, percent: 67 })
 await finish(kids[3])
 let p = await move(cmd, await move(cmd, await fresh(parent.id), 'in_progress'), 'review')
 assert.equal((await move(cmd, p, 'completed')).status, 'completed')
 const done = await fresh(parent.id)
 await assert.rejects(move(cmd, done, 'cancelled'), /STATUS_DONE_CANCEL/)
 // all children cancelled: no eligible child, progress «—»
 const lone = await cmd('create', { title: 'Lone', assigned_to_employee_id: 5 })
 const only = await cmd('create', { title: 'Only child', assigned_to_employee_id: 5, parent_task_id: lone.id })
 await move(cmd, only, 'cancelled')
 assert.equal((await details(lone.id)).progress, null)
})

test('РБ-031: an incomplete checklist never blocks Done (count returned); U-003 subtasks and dependencies do', async t => {
 const { db, as, cmd, fresh } = await workDatabase(); t.after(() => db.close()); await as(2)
 let task = await cmd('create', { title: 'With checklist', assigned_to_employee_id: 5 })
 for (const text of ['A', 'B']) task = await cmd('checklist_add', { task_id: task.id, version: task.version, text })
 task = await move(cmd, await move(cmd, await fresh(task.id), 'in_progress'), 'review')
 const done = await move(cmd, task, 'completed')
 assert.equal(done.status, 'completed'); assert.equal(done.checklist_open, 2)
 const parent = await cmd('create', { title: 'Blocked parent', assigned_to_employee_id: 5 })
 await cmd('create', { title: 'Open child', assigned_to_employee_id: 5, parent_task_id: parent.id })
 const p = await move(cmd, await move(cmd, await fresh(parent.id), 'in_progress'), 'review')
 await assert.rejects(move(cmd, p, 'completed'), /SUBTASKS_INCOMPLETE/)
 const before = await cmd('create', { title: 'Predecessor', assigned_to_employee_id: 5 })
 const after = await cmd('create', { title: 'Successor', assigned_to_employee_id: 5 })
 await cmd('dependency', { task_id: after.id, version: after.version, depends_on_task_id: before.id })
 await assert.rejects(move(cmd, await fresh(after.id), 'in_progress'), /DEPENDENCY_INCOMPLETE/)
})

test('status changes never touch the timer (У-023); the timer is a separate assignee action that never changes the status', async t => {
 const { db, as, cmd, fresh, sql } = await workDatabase(); t.after(() => db.close()); await as(2)
 let task = await cmd('create', { title: 'Timed', assigned_to_employee_id: 5 })
 task = await move(cmd, task, 'in_progress')
 assert.equal((await sql('SELECT count(*)::int n FROM public."Task_work_sessions" WHERE task_id=$1', [task.id]))[0].n, 0)
 await as(2)
 await assert.rejects(cmd('timer_start', { task_id: task.id }), /TASKS_DENIED/) // only the assignee
 await as(5)
 const started = await cmd('timer_start', { task_id: task.id })
 assert.equal(started.status, 'in_progress'); assert.equal(started.timer.running, true)
 await as(5)
 const other = await (async () => { await as(2); const o = await cmd('create', { title: 'Other', assigned_to_employee_id: 5 }); await as(5); return o })()
 await assert.rejects(cmd('timer_start', { task_id: other.id }), /ACTIVE_TASK_EXISTS/)
 const reviewed = await move(cmd, await fresh(task.id), 'review')
 assert.equal(reviewed.status, 'review')
 assert.equal((await sql('SELECT count(*)::int n FROM public."Task_work_sessions" WHERE task_id=$1 AND ended_at IS NULL', [task.id]))[0].n, 1)
 await as(5)
 const stopped = await cmd('timer_stop', { task_id: task.id })
 assert.equal(stopped.status, 'review'); assert.equal(stopped.timer.running, false)
})

test('activity and notifications for status changes; assignee may move own task; generated tasks never go to Backlog; legacy codes normalised', async t => {
 const { db, as, cmd, fresh, sql, details } = await workDatabase(); t.after(() => db.close()); await as(2)
 let task = await cmd('create', { title: 'Notify', assigned_to_employee_id: 5 })
 await as(5)
 task = await move(cmd, await fresh(task.id), 'in_progress') // assignee without edit right moves the own task
 const ev = (await details(task.id)).events.find(e => e.event_type === 'TASK_STATUS_CHANGED')
 assert.ok(ev); assert.equal(ev.metadata.from, 'todo'); assert.equal(ev.metadata.to, 'in_progress')
 const notes = await sql(`SELECT recipient_employee_id, kind FROM public."Task_notifications" WHERE task_id=$1 AND kind='TASK_STATUS_CHANGED'`, [task.id])
 assert.deepEqual(notes.map(n => n.recipient_employee_id), [2]) // the author, never the actor
 await sql(`UPDATE public."Tasks" SET source_type='recurring' WHERE id=$1`, [task.id])
 await as(2)
 await assert.rejects(move(cmd, await fresh(task.id), 'backlog'), /BACKLOG_ACTIVE_STATE/) // Stage 4 П-22 is checked first for In progress
 await sql(`UPDATE public."Tasks" SET status='todo' WHERE id=$1`, [task.id])
 await as(2)
 await assert.rejects(move(cmd, await fresh(task.id), 'backlog', { confirm: true }), /STATUS_BACKLOG_GENERATED/)
 await sql(`UPDATE public."Tasks" SET status='planned' WHERE id=$1`, [task.id])
 assert.equal((await sql('SELECT status FROM public."Tasks" WHERE id=$1', [task.id]))[0].status, 'todo')
 const codes = (await sql(`SELECT DISTINCT status FROM public."Tasks"`)).map(r => r.status)
 assert.ok(codes.every(c => ['backlog', 'todo', 'in_progress', 'review', 'completed', 'on_hold', 'cancelled'].includes(c)))
})

test('D-103: an approval request waits in Backlog with the approver; approval → To do, rejection → Cancelled', async t => {
 const { db, as, cmd, sql } = await workDatabase(); t.after(() => db.close())
 await as(5) // specialist 5 reports to manager 2
 const asked = await cmd('request_creation', { title: 'Потрібен новий інвентар', reason: 'Старий зламався' })
 assert.equal(asked.status, 'backlog'); assert.equal(asked.assigned_to_employee_id, 2)
 const second = await cmd('request_creation', { title: 'Друга заявка', reason: 'Тест' })
 const requests = await sql(`SELECT id,task_id FROM public."Task_approval_requests" ORDER BY id`)
 await as(2)
 await cmd('resolve_approval', { request_id: Number(requests[0].id), decision: 'approved' })
 await cmd('resolve_approval', { request_id: Number(requests[1].id), decision: 'rejected' })
 const rows = await sql(`SELECT id,status FROM public."Tasks" WHERE id IN (${asked.id},${second.id}) ORDER BY id`)
 assert.deepEqual(rows.map(r => r.status), ['todo', 'cancelled'])
 await assert.rejects(sql(`UPDATE public."Tasks" SET status='draft' WHERE id=${asked.id}`), /STATUS_RETIRED/)
})

test('D-105 / РБ-037: recurring status-tab counters follow the chosen view, search and filters', async t => {
 const { db, as, cmd, rpc } = await workDatabase(); t.after(() => db.close())
 const rule = { time: '11:00', frequency: 'weekly', days_of_week: [1], starts_on: '2026-11-23' }
 await as(6) // administrator: reads every template
 const mine = await cmd('recurring_create', { template: { title: 'Моя щотижнева', assigned_to_employee_id: 6, recurrence: rule } })
 await cmd('recurring_create', { template: { title: 'Чужа щотижнева', assigned_to_employee_id: 5, recurrence: rule } })
 const off = await cmd('recurring_create', { template: { title: 'Моя неактивна', assigned_to_employee_id: 6, recurrence: rule } })
 await cmd('recurring_set_active', { template_id: off.id, version: off.version, active: false })
 const list = q => rpc('tasks_recurring_list', [JSON.stringify(q)])
 assert.deepEqual((await list({ view: 'all' })).counts, { all: 3, active: 2, inactive: 1 })
 assert.deepEqual((await list({ view: 'my' })).counts, { all: 2, active: 1, inactive: 1 })
 assert.deepEqual((await list({ view: 'my', status: 'active' })).counts, { all: 2, active: 1, inactive: 1 }) // tab-independent
 assert.deepEqual((await list({ view: 'all', search: 'чужа' })).counts, { all: 1, active: 1, inactive: 0 })
 assert.deepEqual((await list({ view: 'all', assignees: [5] })).counts, { all: 1, active: 1, inactive: 0 })
 // the view counters keep counting inside the chosen status tab
 assert.deepEqual((await list({ view: 'my', status: 'active' })).views, { my: 1, team: 0, relevant: 2, all: 2 }) // author of both
 assert.equal((await list({ view: 'my', status: 'active' })).items.filter(x => x.match).map(x => x.id).join(), String(mine.id))
})

test('D-106: the subtask rows of the task card carry the status-selector fields, read with the caller\'s rights', async t => {
 const { db, as, cmd, details, fresh } = await workDatabase(); t.after(() => db.close()); await as(2)
 const parent = await cmd('create', { title: 'Батьківське', assigned_to_employee_id: 5 })
 let child = await cmd('create', { title: 'Підзавдання', assigned_to_employee_id: 5, parent_task_id: parent.id })
 child = await cmd('checklist_add', { task_id: child.id, version: child.version, text: 'Пункт' })
 await as(6) // administrator: a subtask for an employee outside 5's sight
 await cmd('create', { title: 'Чуже підзавдання', assigned_to_employee_id: 1, parent_task_id: parent.id })
 await as(2)
 const row = async () => (await details(parent.id)).children.find(c => c.id === child.id)
 // the author / manager may change and cancel
 assert.deepEqual((({ can_status, can_cancel, paused_from_status, source_type, recurring_template_id, checklist_open }) =>
  ({ can_status, can_cancel, paused_from_status, source_type, recurring_template_id, checklist_open }))(await row()),
  { can_status: true, can_cancel: true, paused_from_status: null, source_type: 'manager', recurring_template_id: null, checklist_open: 1 })
 assert.equal(Number((await row()).actual_minutes), 0)
 // the assignee changes the status but may not cancel (П-9); a subtask the caller cannot read stays hidden
 await as(5)
 const mine = await details(parent.id)
 assert.deepEqual(mine.children.map(c => c.id), [child.id]); assert.equal(Number(mine.children_hidden), 1)
 assert.equal((await row()).can_status, true); assert.equal((await row()).can_cancel, false)
 // the card's subtask selector sends the same command with the subtask's own id / version
 let r = await row(); child = await move(cmd, r, 'in_progress')
 child = await move(cmd, child, 'on_hold', { reason: 'Чекаємо' })
 r = await row(); assert.equal(r.status, 'on_hold'); assert.equal(r.paused_from_status, 'in_progress'); assert.equal(r.version, (await fresh(child.id)).version)
 // a reader without the edit right sees the selector disabled
 await as(1)
 const foreign = (await details(parent.id).catch(() => null))
 if (foreign) for (const c of foreign.children) if (c.assigned_to_employee_id !== 1) assert.equal(c.can_status, false)
})

test('D-107 / РБ-037: recurring views match a template through itself or any of its subtasks; participant = took part in a generated task', async t => {
 const { db, as, cmd, rpc, sql } = await workDatabase(`INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(1,6,DATE '2026-01-01');`)
 t.after(() => db.close())
 const rule = { time: '11:00', frequency: 'weekly', days_of_week: [1], starts_on: '2026-11-23' }
 await as(7) // the owner authors every template, so authorship never makes them relevant to the viewer (6)
 const mk = (title, children = []) => cmd('recurring_create', { template: { title, assigned_to_employee_id: 8, recurrence: rule, children } })
 const a = await mk('Мій через підзавдання', [{ title: 'Протокол наради', assigned_to_employee_id: 6 }])
 const b = await mk('Команди через підзавдання', [{ title: 'Звіт підлеглого', assigned_to_employee_id: 1 }])
 const c = await mk('Учасник через коментар')
 await mk('Чужий', [{ title: 'Чуже підзавдання', assigned_to_employee_id: 8 }])
 const rows = (await sql(`SELECT id,parent_id,title FROM public."Recurring_templates" WHERE deleted_at IS NULL ORDER BY id`))
 const id = title => Number(rows.find(r => r.title === title).id)
 // 6 comments on a task generated from template c → participant of c
 const [gen] = await sql(`SELECT id,version FROM public."Tasks" WHERE recurring_template_id=${c.id} ORDER BY id LIMIT 1`)
 assert.ok(gen, 'the template generated an occurrence')
 await as(6)
 await cmd('comment', { task_id: Number(gen.id), version: Number(gen.version), text: 'Беру участь' })
 const list = q => rpc('tasks_recurring_list', [JSON.stringify(q)])
 const matched = async view => (await list({ view })).items.filter(x => x.match).map(x => x.title).sort()
 assert.deepEqual(await matched('my'), ['Мій через підзавдання', 'Протокол наради'].sort())
 assert.deepEqual(await matched('team'), ['Звіт підлеглого', 'Команди через підзавдання'].sort())
 assert.deepEqual(await matched('relevant'), ['Мій через підзавдання', 'Протокол наради', 'Учасник через коментар'].sort())
 assert.equal((await matched('all')).length, rows.length)
 // the parent row is a real match (not a context row) and the counters count it
 const my = await list({ view: 'my' })
 assert.equal(my.items.find(x => x.id === a.id).match, true)
 assert.deepEqual(my.views, { my: 2, team: 2, relevant: 3, all: rows.length })
 assert.deepEqual(my.counts, { all: 2, active: 2, inactive: 0 })
 assert.ok(!my.items.some(x => x.id === b.id || x.id === id('Чужий')))
})
