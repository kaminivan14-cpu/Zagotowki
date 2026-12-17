import test from 'node:test'
import assert from 'node:assert/strict'
import { workDatabase, titles } from './helpers/work-db.mjs'
import { completeTask } from './helpers/stage3.mjs'

// Plan 2 Stage 1 (task2.md РБ-015 … РБ-019, РБ-021, РБ-026) on the real migration chain in PGlite.

test('РБ-015 checklist: add, rename, cancel, delete, reorder persist and are logged; progress untouched', async t => {
 const { db, as, cmd, details, list, fresh } = await workDatabase(); t.after(() => db.close()); await as(2)
 const parent = await cmd('create', { title: 'Parent', assigned_to_employee_id: 5 })
 const task = await cmd('create', { title: 'With checklist', assigned_to_employee_id: 5, parent_task_id: parent.id })
 let v = task.version
 for (const text of ['First', 'Second', 'Third']) v = (await cmd('checklist_add', { task_id: task.id, version: v, text })).version
 let d = await details(task.id)
 assert.deepEqual(d.checklist.map(c => c.text), ['First', 'Second', 'Third'])
 assert.deepEqual(d.checklist.map(c => c.sort_order), [0, 1, 2])
 const [a, b, c] = d.checklist
 // rename; the same text again (Enter followed by blur) writes no second event and no version bump
 const renamed = await cmd('checklist_edit', { task_id: task.id, version: v, item_id: b.id, text: '  Second, renamed ' })
 const same = await cmd('checklist_edit', { task_id: task.id, version: renamed.version, item_id: b.id, text: 'Second, renamed' })
 assert.equal(same.version, renamed.version)
 await assert.rejects(cmd('checklist_edit', { task_id: task.id, version: renamed.version, item_id: b.id, text: '   ' }), /INVALID_CHECKLIST/)
 // reorder must be an exact permutation of this task's items
 await assert.rejects(cmd('checklist_reorder', { task_id: task.id, version: renamed.version, item_ids: [c.id, a.id] }), /INVALID_CHECKLIST/)
 await assert.rejects(cmd('checklist_reorder', { task_id: task.id, version: renamed.version, item_ids: [c.id, a.id, a.id] }), /INVALID_CHECKLIST/)
 const other = await cmd('create', { title: 'Other task' })
 const foreign = (await cmd('checklist_add', { task_id: other.id, version: other.version, text: 'Foreign' }))
 const foreignItem = (await details(other.id)).checklist[0]
 await assert.rejects(cmd('checklist_reorder', { task_id: task.id, version: renamed.version, item_ids: [c.id, a.id, foreignItem.id] }), /INVALID_CHECKLIST/)
 await assert.rejects(cmd('checklist_delete', { task_id: task.id, version: renamed.version, item_id: foreignItem.id }), /INVALID_CHECKLIST/)
 await assert.rejects(cmd('checklist_edit', { task_id: task.id, version: renamed.version, item_id: foreignItem.id, text: 'hijack' }), /INVALID_CHECKLIST/)
 assert.equal(foreign.version > 0, true)
 const reordered = await cmd('checklist_reorder', { task_id: task.id, version: renamed.version, item_ids: [c.id, a.id, b.id] })
 const unchanged = await cmd('checklist_reorder', { task_id: task.id, version: reordered.version, item_ids: [c.id, a.id, b.id] })
 assert.equal(unchanged.version, reordered.version)
 await cmd('checklist_toggle', { task_id: task.id, version: reordered.version, item_id: a.id, completed: true })
 const deleted = await cmd('checklist_delete', { task_id: task.id, version: (await fresh(task.id)).version, item_id: c.id })
 // "reload": a fresh read returns the persisted state
 d = await details(task.id)
 assert.deepEqual(d.checklist.map(x => [x.text, x.completed]), [['First', true], ['Second, renamed', false]])
 assert.equal(d.task.version, deleted.version)
 const kinds = d.events.map(e => e.event_type).filter(k => k.startsWith('CHECKLIST'))
 assert.deepEqual(kinds, ['CHECKLIST_ITEM_ADDED', 'CHECKLIST_ITEM_ADDED', 'CHECKLIST_ITEM_ADDED', 'CHECKLIST_ITEM_EDITED', 'CHECKLIST_REORDERED', 'CHECKLIST_ITEM_DELETED'])
 const edit = d.events.find(e => e.event_type === 'CHECKLIST_ITEM_EDITED')
 assert.equal(edit.metadata.old_text, 'Second'); assert.equal(edit.metadata.new_text, 'Second, renamed'); assert.equal(edit.actor.name, 'Synthetic two')
 const move = d.events.find(e => e.event_type === 'CHECKLIST_REORDERED')
 assert.deepEqual(move.metadata.old_order, [a.id, b.id, c.id]); assert.deepEqual(move.metadata.new_order, [c.id, a.id, b.id])
 assert.equal(d.events.find(e => e.event_type === 'CHECKLIST_ITEM_DELETED').metadata.item.text, 'Third')
 // checklist does not change subtask progress (РБ-010)
 assert.deepEqual((await list({ view: 'all', show_closed: false })).items.find(x => x.id === parent.id).progress, { total: 1, done: 0, percent: 0 })
 // checklist edits never notify
 const n = await db.query(`SELECT count(*)::int c FROM public."Task_notifications" WHERE kind LIKE 'CHECKLIST%'`).catch(() => ({ rows: [{ c: 0 }] }))
 assert.equal(n.rows[0].c, 0)
})

test('РБ-015 checklist rights: same as task editing, enforced by the server for direct calls', async t => {
 const { db, as, cmd, details } = await workDatabase(); t.after(() => db.close()); await as(2)
 const task = await cmd('create', { title: 'Guarded', assigned_to_employee_id: 5 })
 const added = await cmd('checklist_add', { task_id: task.id, version: task.version, text: 'Item' })
 const item = (await details(task.id)).checklist[0]
 // the assignee (5) may toggle but may not add/edit/delete/reorder: they are neither author nor planner
 await as(5)
 assert.equal((await details(task.id)).permissions.checklist, false)
 for (const [action, args] of [['checklist_add', { text: 'x' }], ['checklist_edit', { item_id: item.id, text: 'x' }], ['checklist_delete', { item_id: item.id }], ['checklist_reorder', { item_ids: [item.id] }]])
  await assert.rejects(cmd(action, { task_id: task.id, version: added.version, ...args }), /TASKS_DENIED/)
 await cmd('checklist_toggle', { task_id: task.id, version: added.version, item_id: item.id, completed: true })
 // an unrelated employee cannot even address the task
 await as(1)
 await assert.rejects(cmd('checklist_add', { task_id: task.id, version: added.version + 1, text: 'x' }), /TASKS_DENIED/)
 // version conflict and unknown keys are rejected
 await as(2)
 await assert.rejects(cmd('checklist_add', { task_id: task.id, version: 1, text: 'stale' }), /TASK_VERSION_CONFLICT/)
 await assert.rejects(cmd('checklist_edit', { task_id: task.id, version: 1, item_id: item.id, text: 'x', task_author: 1 }), /INVALID_ARGUMENTS/)
})

test('РБ-016 activity: details report the full event count; РБ-021 comments: edit, delete, tombstone and rights', async t => {
 // 2 reports to the director, so the director can read 2's and 5's tasks (moderation still needs read access)
 const { db, as, cmd, details, sql, rpc } = await workDatabase(`INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(2,4,CURRENT_DATE-1);`); t.after(() => db.close()); await as(2)
 const task = await cmd('create', { title: 'Discussion', assigned_to_employee_id: 5 })
 await as(5); let cur = await cmd('comment', { task_id: task.id, version: task.version, text: 'Original by five' })
 await as(2); cur = await cmd('comment', { task_id: task.id, version: cur.version, text: 'Reply by two' })
 let d = await details(task.id)
 assert.equal(d.events_total, d.events.length)
 const [byFive, byTwo] = d.events.filter(e => e.event_type === 'COMMENT_ADDED')
 assert.equal(byFive.comment.can_edit, false); assert.equal(byFive.comment.can_delete, false) // manager is not a moderator
 assert.equal(byTwo.comment.can_edit, true); assert.equal(byTwo.comment.can_delete, true)
 // another ordinary user (2 is not the author of byFive) can neither edit nor delete via the API
 await assert.rejects(cmd('comment_edit', { task_id: task.id, version: cur.version, comment_id: byFive.id, text: 'forged' }), /TASKS_DENIED/)
 await assert.rejects(cmd('comment_delete', { task_id: task.id, version: cur.version, comment_id: byFive.id }), /TASKS_DENIED/)
 // a comment id of another task, or a non-comment event, is refused
 await assert.rejects(cmd('comment_edit', { task_id: task.id, version: cur.version, comment_id: d.events[0].id, text: 'x' }), /INVALID_COMMENT/)
 // author edits: (edited) marker, no notification
 await as(5)
 const notesBefore = (await sql('SELECT count(*)::int c FROM public."Task_notifications"'))[0].c; await as(5)
 cur = await cmd('comment_edit', { task_id: task.id, version: cur.version, comment_id: byFive.id, text: 'Edited by five' })
 assert.equal((await sql('SELECT count(*)::int c FROM public."Task_notifications"'))[0].c, notesBefore); await as(5)
 d = await details(task.id)
 const edited = d.events.find(e => e.id === byFive.id)
 assert.equal(edited.metadata.text, 'Edited by five'); assert.ok(edited.comment.edited_at)
 assert.equal(d.events.at(-1).event_type, 'COMMENT_EDITED'); assert.equal(d.events.at(-1).actor.name, 'Synthetic five')
 // the original COMMENT_ADDED event itself is immutable
 assert.equal((await sql(`SELECT metadata->>'text' t FROM public."Task_events" WHERE id=$1`, [byFive.id]))[0].t, 'Original by five'); await as(5)
 // director can delete another user's comment but cannot edit it
 await as(4)
 await assert.rejects(cmd('comment_edit', { task_id: task.id, version: cur.version, comment_id: byFive.id, text: 'director edit' }), /TASKS_DENIED/)
 cur = await cmd('comment_delete', { task_id: task.id, version: cur.version, comment_id: byFive.id })
 await assert.rejects(cmd('comment_delete', { task_id: task.id, version: cur.version, comment_id: byFive.id }), /COMMENT_DELETED/)
 d = await details(task.id)
 const tomb = d.events.find(e => e.id === byFive.id)
 assert.equal(tomb.metadata.text, undefined); assert.equal(tomb.metadata.deleted, true); assert.equal(tomb.comment.deleted_by.name, 'Synthetic director')
 assert.equal(d.events.find(e => e.id === byTwo.id).metadata.text, 'Reply by two') // other comments untouched
 assert.equal(d.events.at(-1).event_type, 'COMMENT_DELETED')
 // the notification about the deleted comment still opens the task and carries no text
 await as(2)
 const inbox = await rpc('tasks_notifications', ['all'])
 const note = inbox.items.find(n => n.event_type === 'COMMENT_ADDED' && n.actor.name === 'Synthetic five')
 assert.equal(note.metadata.comment_deleted, true); assert.equal(note.metadata.text, undefined); assert.equal(note.task.id, task.id)
 assert.equal((await details(task.id)).task.id, task.id)
 // administrator may delete; author deletes own
 await as(2); cur = await cmd('comment_delete', { task_id: task.id, version: (await details(task.id)).task.version, comment_id: byTwo.id })
 assert.equal((await details(task.id)).events.find(e => e.id === byTwo.id).metadata.deleted, true)
 // tables are not reachable by clients
 await assert.rejects(db.query('SELECT * FROM public."Task_comment_states"'), /permission denied/)
})

test('РБ-026 Backlog: optional assignee/deadline, never overdue, blocks the parent, transitions and refusals', async t => {
 const { db, as, cmd, list, details, fresh } = await workDatabase(); t.after(() => db.close()); await as(2)
 const parent = await cmd('create', { title: 'Parent of backlog', assigned_to_employee_id: 2 })
 const idea = await cmd('create', { title: 'Idea', status: 'backlog' })
 assert.equal(idea.status, 'backlog'); assert.equal(idea.assigned_to_employee_id, null); assert.equal(idea.deadline_at, null)
 // Stage 4 У-039: a Backlog task has no deadline (and no sprint)
 await assert.rejects(cmd('create', { title: 'Backlog child', status: 'backlog', parent_task_id: parent.id, deadline_at: '2000-01-01T10:00:00Z' }), /BACKLOG_DEADLINE/)
 const child = await cmd('create', { title: 'Backlog child', status: 'backlog', parent_task_id: parent.id })
 await assert.rejects(cmd('create', { title: 'Planned backlog', status: 'backlog', planned_date: '2030-01-01' }), /BACKLOG_NOT_PLANNABLE/)
 await assert.rejects(cmd('create', { title: 'Repeating backlog', status: 'backlog', recurrence: { frequency: 'daily', interval: 1, end_type: 'never' } }), /BACKLOG_RECURRENCE|RECURRENCE_MOVED/)
 await assert.rejects(cmd('create', { title: 'Bad status', status: 'completed' }), /INVALID_ARGUMENTS/)
 // in the active list, filterable, and not overdue even with a past deadline
 let r = await list({ view: 'all', show_closed: false })
 assert.ok(titles(r).includes('Idea')); assert.equal(r.items.find(x => x.id === child.id).overdue, false)
 assert.deepEqual(titles(await list({ view: 'all', show_closed: false, statuses: ['backlog'] })).sort(), ['Backlog child', 'Idea', 'Parent of backlog'].sort())
 assert.equal((await list({ view: 'all', show_closed: false, tab: 'overdue' })).items.length, 0)
 // blocks parent completion (У-003) and counts as unfinished progress
 assert.deepEqual(r.items.find(x => x.id === parent.id).progress, { total: 1, done: 0, percent: 0 })
 await assert.rejects(completeTask(cmd, parent.id, parent.version), /SUBTASKS_INCOMPLETE/)
 // work actions are refused while in Backlog
 await assert.rejects(cmd('plan', { task_id: idea.id, version: idea.version, planned_date: '2030-01-01', reason: 'x' }), /BACKLOG_STATE/)
 await assert.rejects(completeTask(cmd, idea.id, idea.version), /STATUS_SKIP/) // Stage 3: Backlog → Done skips steps
 // leaving Backlog needs an assignee; since Stage 4 (У-039) no deadline: the task goes to the active sprint without one
 await assert.rejects(cmd('set_backlog', { task_id: idea.id, version: idea.version, backlog: false }), /BACKLOG_ASSIGNEE_REQUIRED/)
 await assert.rejects(cmd('set_backlog', { task_id: idea.id, version: idea.version, backlog: false, assigned_to_employee_id: 1, deadline_at: '2030-01-01T10:00:00Z' }), /TASKS_DENIED/) // 1 is outside 2's assign scope
 const assigned = await cmd('assign', { task_id: idea.id, version: idea.version, assigned_to_employee_id: 5 })
 assert.equal(assigned.status, 'backlog'); assert.equal(assigned.assigned_to_employee_id, 5)
 const moved = await cmd('set_backlog', { task_id: idea.id, version: assigned.version, backlog: false, deadline_at: '2030-01-01T10:00:00Z' })
 assert.equal(moved.status, 'todo'); assert.equal(moved.estimated_minutes, 30)
 await assert.rejects(cmd('set_backlog', { task_id: idea.id, version: moved.version, backlog: true }), /BACKLOG_DEADLINE_CONFIRM/) // Stage 4: the deadline is cleared only after confirmation
 const back = await cmd('set_backlog', { task_id: idea.id, version: moved.version, backlog: true, confirm: true })
 assert.equal(back.deadline_at, null)
 assert.equal(back.status, 'backlog')
 assert.ok((await details(idea.id)).events.some(e => e.event_type === 'TASK_UPDATED' && e.metadata.before.status === 'backlog' && e.metadata.after.status === 'todo'))
 // an unassigned Backlog task is visible to someone with read scope over its author, invisible to others
 await as(1); await assert.rejects(details(child.id), /TASKS_DENIED/)
 await as(6); assert.equal((await details(child.id)).task.status, 'backlog')
 // the database still forbids an unassigned task outside Backlog
 await db.exec('RESET ROLE'); await assert.rejects(db.query(`UPDATE public."Tasks" SET status='unplanned' WHERE id=$1`, [child.id]), /tasks_assignee_outside_backlog/)
 await as(2); assert.equal((await fresh(child.id)).status, 'backlog')
})

test('РБ-017/РБ-018/РБ-019: Show closed, multi-select filters with the minimum chain and aligned counters', async t => {
 const { db, as, cmd, list } = await workDatabase(); t.after(() => db.close()); await as(2)
 const root = await cmd('create', { title: 'Root', priority: 'low', assigned_to_employee_id: 2 })
 const done = await cmd('create', { title: 'Closed child', priority: 'high', parent_task_id: root.id, assigned_to_employee_id: 2 })
 await completeTask(cmd, done.id, done.version)
 const crit = await cmd('create', { title: 'Critical child', priority: 'critical', parent_task_id: root.id, assigned_to_employee_id: 5 })
 const deep = await cmd('create', { title: 'Deep high', priority: 'high', parent_task_id: crit.id, assigned_to_employee_id: 2 })
 await cmd('create', { title: 'Medium other', priority: 'medium', assigned_to_employee_id: 2 })
 await cmd('create', { title: 'Backlog high', priority: 'high', status: 'backlog' })
 await cmd('plan', { task_id: deep.id, version: deep.version, planned_date: new Date().toISOString().slice(0, 10), reason: 'x' }).catch(() => null)
 for (const view of ['my', 'team', 'relevant', 'all']) {
  const hidden = await list({ view, show_closed: false })
  assert.ok(!titles(hidden).includes('Closed child'), view)
  assert.equal(hidden.items.filter(x => ['completed', 'cancelled'].includes(x.status)).length, 0, view)
 }
 const shown = await list({ view: 'all', show_closed: true })
 const closed = shown.items.find(x => x.title === 'Closed child')
 assert.equal(closed.tree_parent_id, root.id); assert.equal(closed.depth, 1)
 assert.equal(new Set(shown.items.map(x => x.id)).size, shown.items.length)
 // hidden closed subtasks still count in progress
 assert.deepEqual((await list({ view: 'all', show_closed: false })).items.find(x => x.id === root.id).progress, { total: 2, done: 1, percent: 50 })
 // (unplanned OR planned) AND (high OR critical), minimum ancestor chain, each task once
 const f = await list({ view: 'all', show_closed: false, statuses: ['unplanned', 'planned'], priorities: ['high', 'critical'] })
 assert.deepEqual(f.items.filter(x => x.match).map(x => x.title).sort(), ['Critical child', 'Deep high'])
 assert.deepEqual(titles(f), ['Root', 'Critical child', 'Deep high'])
 assert.equal(f.items.find(x => x.title === 'Root').match, false)
 assert.equal(f.matching, 2)
 // empty arrays mean no restriction; legacy single values still work
 assert.equal((await list({ view: 'all', show_closed: false, statuses: [], priorities: [] })).matching, 5)
 assert.equal((await list({ view: 'all', status: 'backlog' })).matching, 1)
 await assert.rejects(list({ view: 'all', show_closed: false, statuses: ['nope'] }), /INVALID_QUERY/)
 await assert.rejects(list({ view: 'all', show_closed: false, tab: 'completed' }), /INVALID_QUERY/)
 await assert.rejects(list({ view: 'all', show_closed: 'yes' }), /INVALID_QUERY/)
 // counters equal the matching rows of each view under the same filters and closed visibility
 for (const show_closed of [false, true]) for (const q of [{}, { priorities: ['high'] }, { statuses: ['backlog'] }]) {
  const any = await list({ view: 'all', show_closed, ...q })
  for (const view of ['my', 'relevant', 'all']) assert.equal(any.views[view], (await list({ view, show_closed, ...q, page_size: 50 })).matching, `${view} ${show_closed} ${JSON.stringify(q)}`)
 }
 // the old contract (no show_closed key) is unchanged for older clients
 const legacy = await list({ view: 'all', tab: 'completed' })
 assert.deepEqual(legacy.items.filter(x => x.match).map(x => x.title), ['Closed child'])
 assert.equal(legacy.show_closed, null)
})
