import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { uid } from './helpers/audit-db.mjs'
import { workDatabase } from './helpers/work-db.mjs'
import { completeTask } from './helpers/stage3.mjs'

// Plan 2 Stage 2 (task2.md РБ-020, У-010, У-011) on the real migration chain in PGlite.
// 2 reports to the director (4) so the director can read 2's and 5's tasks.
const extra = `INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(2,4,CURRENT_DATE-1);`

async function tree(h) {
 const { as, cmd } = h; await as(2)
 const root = await cmd('create', { title: 'Root', assigned_to_employee_id: 5 })
 const a = await cmd('create', { title: 'Level 1 A', parent_task_id: root.id, assigned_to_employee_id: 5 })
 const b = await cmd('create', { title: 'Level 1 B', parent_task_id: root.id })
 const c = await cmd('create', { title: 'Level 2', parent_task_id: a.id, assigned_to_employee_id: 5 })
 const d = await cmd('create', { title: 'Level 3', parent_task_id: c.id })
 return { root, a, b, c, d }
}
const purge = async (h, fn, arg) => { await h.db.exec('RESET ROLE; SET ROLE service_role'); try { return (await h.db.query(`SELECT public.${fn}($1) v`, [arg])).rows[0].v } finally { await h.db.exec('RESET ROLE') } }

test('РБ-020 rights: author, Director and Administrator delete; assignee, planner and others are refused by the API', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { as, cmd, details, rpc } = h
 await as(5); const own = await cmd('create', { title: 'Created by five' })
 // the manager plans 5's work but is not the author: no delete right any more (D-26 superseded)
 await as(2); assert.equal((await details(own.id)).permissions.delete, false)
 await assert.rejects(cmd('delete', { task_id: own.id, version: own.version }), /TASKS_DENIED/)
 await assert.rejects(rpc('tasks_delete_preview', [own.id]), /TASKS_DENIED/)
 await as(2); const byManager = await cmd('create', { title: 'Created by two', assigned_to_employee_id: 5 })
 await as(5); assert.equal((await details(byManager.id)).permissions.delete, false) // assignee
 await assert.rejects(cmd('delete', { task_id: byManager.id, version: byManager.version }), /TASKS_DENIED/)
 await as(1); await assert.rejects(cmd('delete', { task_id: byManager.id, version: byManager.version }), /TASKS_DENIED/)
 // forged keys are rejected before anything runs
 await as(2); await assert.rejects(cmd('delete', { task_id: byManager.id, version: byManager.version, deleted_by_employee_id: 1 }), /INVALID_ARGUMENTS/)
 await as(4); assert.equal((await details(own.id)).permissions.delete, true)
 assert.ok((await cmd('delete', { task_id: own.id, version: own.version })).deletion_id)
 await as(6); assert.ok((await cmd('delete', { task_id: byManager.id, version: byManager.version })).deletion_id)
 // owner: P-6 decided (202611190008) — the owner holds every administrator permission, incl. tasks.delete.any
 await as(2); const third = await cmd('create', { title: 'Third' })
 await as(7); assert.equal((await details(third.id)).permissions.delete, true)
 assert.ok((await cmd('delete', { task_id: third.id, version: third.version })).deletion_id)
})

test('РБ-020 cascade: exact server count, every level soft-deleted, gone from lists, counters, search and progress', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { as, cmd, list, details, rpc, sql } = h
 await as(2); const top = await cmd('create', { title: 'Top' })
 const x = await tree(h); await cmd('set_parent', { task_id: x.root.id, version: x.root.version, parent_task_id: top.id })
 const other = await cmd('create', { title: 'Untouched sibling', parent_task_id: top.id })
 const before = await list({ view: 'all', show_closed: false })
 assert.deepEqual((await list({ view: 'all', show_closed: false })).items.find(r => r.id === top.id).progress, { total: 2, done: 0, percent: 0 })
 const root = (await details(x.root.id)).task
 const preview = await rpc('tasks_delete_preview', [root.id]); assert.equal(preview.subtasks, 4); assert.equal(preview.blocked, 0)
 await assert.rejects(cmd('delete', { task_id: root.id, version: root.version, expected_subtasks: 3 }), /DELETE_COUNT_CHANGED/)
 const op = randomUUID()
 const r = await cmd('delete', { task_id: root.id, version: root.version, expected_subtasks: 4 }, op)
 assert.equal(r.subtasks, 4)
 // a retried request (same operation id) returns the same result and does not delete twice
 assert.deepEqual(await cmd('delete', { task_id: root.id, version: root.version, expected_subtasks: 4 }, op), r)
 const rows = await sql('SELECT id,deleted_at IS NOT NULL d,deletion_id FROM public."Tasks" WHERE id=ANY($1) ORDER BY id', [[x.root.id, x.a.id, x.b.id, x.c.id, x.d.id, other.id, top.id]])
 const deleted = Object.fromEntries(rows.map(z => [z.id, z.d]))
 assert.deepEqual([x.root.id, x.a.id, x.b.id, x.c.id, x.d.id, other.id, top.id].map(id => deleted[id]), [true, true, true, true, true, false, false])
 assert.equal(new Set(rows.filter(z => z.d).map(z => z.deletion_id)).size, 1)
 await as(2)
 const after = await list({ view: 'all', show_closed: true })
 for (const id of [x.root.id, x.a.id, x.b.id, x.c.id, x.d.id]) assert.ok(!after.items.some(z => z.id === id))
 assert.equal((await list({ view: 'all', show_closed: false })).views.all, before.views.all - 5)
 assert.equal((await list({ view: 'all', show_closed: true, search: 'Level' })).items.length, 0)
 assert.deepEqual((await list({ view: 'all', show_closed: false })).items.find(z => z.id === top.id).progress, { total: 1, done: 0, percent: 0 })
 assert.ok(!(await rpc('tasks_parent_candidates', [null, 'Level', 20])).some(z => z.title.startsWith('Level')))
 // every level carries its own TASK_DELETED event; only the root event notifies, once per assignee
 assert.equal((await sql(`SELECT count(*)::int c FROM public."Task_events" WHERE event_type='TASK_DELETED' AND operation_id=$1`, [op]))[0].c, 5)
 const notes = await sql(`SELECT recipient_employee_id r,task_id FROM public."Task_notifications" WHERE kind='TASK_DELETED' ORDER BY 1`)
 assert.deepEqual(notes, [{ r: 5, task_id: x.root.id }])
 // a command on a trashed task is refused (it can only be restored)
 await as(2); await assert.rejects(cmd('comment', { task_id: x.c.id, version: 99, text: 'x' }), /TASKS_DENIED/)
 // the assignee following the notification sees «Завдання видалено», not an error and not the content
 await as(5); const seen = await details(x.root.id); assert.equal(seen.deleted, true); assert.equal(seen.task.id, x.root.id); assert.equal(seen.checklist, undefined)
 const inbox = await rpc('tasks_notifications', ['all']); assert.ok(inbox.items.some(n => n.kind === 'TASK_DELETED' && n.task.deleted))
 assert.ok(!inbox.items.some(n => n.kind !== 'TASK_DELETED' && [x.root.id, x.a.id, x.c.id].includes(n.task_id)), 'other notifications of trashed tasks are hidden')
 assert.equal(await rpc('tasks_notifications_unread'), inbox.items.filter(n => !n.read_at).length)
})

test('РБ-020 in-progress work blocks a cascade; nothing changes', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { as, cmd, sql } = h
 await as(2); const p = await cmd('create', { title: 'P' }); const c = await cmd('create', { title: 'C', parent_task_id: p.id, assigned_to_employee_id: 2 })
 await sql(`INSERT INTO public."Task_work_sessions"(task_id,employee_id) VALUES($1,2)`, [c.id]); await as(2) // Stage 3: «busy» = a running timer
 const v = (await h.details(p.id)).task.version
 await assert.rejects(cmd('delete', { task_id: p.id, version: v }), /TASK_STATE_CONFLICT/)
 assert.equal((await sql('SELECT count(*)::int n FROM public."Tasks" WHERE deleted_at IS NOT NULL'))[0].n, 0)
})

test('РБ-020 trash and restore: visibility, exact hierarchy, statuses, comments, checklist, files and history', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { db, as, cmd, details, rpc, sql, list } = h
 const x = await tree(h)
 // content that must survive: comment, checklist, attachment, completed and Backlog statuses
 let cur = await cmd('comment', { task_id: x.c.id, version: x.c.version, text: 'Keep me' })
 cur = await cmd('checklist_add', { task_id: x.c.id, version: cur.version, text: 'Step' })
 const fileId = randomUUID(), key = `${uid(2)}/${fileId}`
 await db.exec(`RESET ROLE; INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('tasks-private','${key}','{"mimetype":"image/png","size":12}')`); await as(2)
 await cmd('file_register', { id: fileId, object_key: key, name: 'photo.png', mime: 'image/png', size_bytes: 12, task_id: x.c.id })
 await completeTask(cmd, x.d.id, x.d.version)
 const idea = await cmd('create', { title: 'Backlog leaf', status: 'backlog', parent_task_id: x.b.id })
 const eventsBefore = (await details(x.c.id)).events.length
 const root = (await details(x.root.id)).task
 const del = await cmd('delete', { task_id: root.id, version: root.version })
 assert.equal(del.subtasks, 5)
 // the file stays in Storage and in the database while the task is in the trash
 assert.equal((await sql(`SELECT count(*)::int n FROM storage.objects WHERE name=$1`, [key]))[0].n, 1); await as(2)
 // visibility: the deleter sees it; another author (5) does not; Director and Administrator see all
 let trash = await rpc('tasks_trash'); assert.deepEqual(trash.items.map(z => [z.title, z.subtasks, z.days_left, z.deleted_by.name]), [['Root', 5, 30, 'Synthetic two']]); assert.equal(trash.all, false)
 await as(5); assert.deepEqual((await rpc('tasks_trash')).items, [])
 await assert.rejects(cmd('trash_restore', { deletion_id: del.deletion_id }), /TASKS_DENIED/)
 await as(1); await assert.rejects(cmd('trash_restore', { deletion_id: del.deletion_id }), /TASKS_DENIED/)
 await as(4); trash = await rpc('tasks_trash'); assert.equal(trash.all, true); assert.equal(trash.items.length, 1)
 await as(6); assert.equal((await rpc('tasks_trash')).items.length, 1)
 // restore by the deleter
 await as(2); const restored = await cmd('trash_restore', { deletion_id: del.deletion_id })
 assert.equal(restored.id, x.root.id); assert.equal(restored.restored_subtasks, 5)
 await assert.rejects(cmd('trash_restore', { deletion_id: del.deletion_id }), /TRASH_NOT_RESTORABLE/)
 const rows = await sql('SELECT id,parent_task_id,status,deleted_at,deletion_id FROM public."Tasks" WHERE id=ANY($1) ORDER BY id', [[x.root.id, x.a.id, x.b.id, x.c.id, x.d.id, idea.id]])
 assert.deepEqual(rows.map(z => [z.id, z.parent_task_id, z.status, z.deleted_at, z.deletion_id]), [
  [x.root.id, null, 'todo', null, null], [x.a.id, x.root.id, 'todo', null, null], [x.b.id, x.root.id, 'todo', null, null],
  [x.c.id, x.a.id, 'todo', null, null], [x.d.id, x.c.id, 'completed', null, null], [idea.id, x.b.id, 'backlog', null, null]])
 await as(2)
 const d = await details(x.c.id)
 assert.equal(d.events.find(e => e.event_type === 'COMMENT_ADDED').metadata.text, 'Keep me')
 assert.deepEqual(d.checklist.map(c => c.text), ['Step']); assert.deepEqual(d.attachments.map(f => f.name), ['photo.png'])
 assert.deepEqual(d.events.slice(-2).map(e => e.event_type), ['TASK_DELETED', 'TASK_RESTORED']); assert.equal(d.events.length, eventsBefore + 2)
 const rootEvent = (await details(x.root.id)).events.at(-1); assert.equal(rootEvent.metadata.restored_subtasks, 5); assert.equal(rootEvent.actor.name, 'Synthetic two')
 assert.ok((await list({ view: 'all', show_closed: false })).items.some(z => z.id === x.root.id))
 assert.deepEqual((await rpc('tasks_trash')).items, [])
})

test('РБ-020 restore: a still-deleted parent makes the task a root; a separate operation is never restored with it', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { as, cmd, details, sql } = h
 await as(2); const p = await cmd('create', { title: 'Parent' })
 const c1 = await cmd('create', { title: 'Child one', parent_task_id: p.id }), c2 = await cmd('create', { title: 'Child two', parent_task_id: p.id })
 const g = await cmd('create', { title: 'Grandchild', parent_task_id: c1.id })
 const op1 = await cmd('delete', { task_id: c1.id, version: c1.version }) // deletes c1 + g
 const op2 = await cmd('delete', { task_id: p.id, version: (await details(p.id)).task.version }) // deletes p + c2 only
 assert.equal(op2.subtasks, 1)
 await cmd('trash_restore', { deletion_id: op1.deletion_id })
 const rows = await sql('SELECT id,parent_task_id,deleted_at IS NOT NULL d FROM public."Tasks" WHERE id=ANY($1) ORDER BY id', [[p.id, c1.id, c2.id, g.id]])
 assert.deepEqual(rows.map(z => [z.id, z.parent_task_id, z.d]), [[p.id, null, true], [c1.id, null, false], [c2.id, p.id, true], [g.id, c1.id, false]])
 assert.equal((await sql('SELECT root_parent_reset r FROM public."Task_deletion_operations" WHERE id=$1', [op1.deletion_id]))[0].r, true)
 await as(2); assert.equal((await details(c1.id)).events.at(-1).metadata.parent_reset, true)
 // restoring the parent's operation does not resurrect anything of op1 twice and keeps c1 where it is now
 await cmd('trash_restore', { deletion_id: op2.deletion_id })
 assert.deepEqual((await sql('SELECT id,parent_task_id FROM public."Tasks" WHERE id=ANY($1) ORDER BY id', [[p.id, c1.id, c2.id]])).map(z => [z.id, z.parent_task_id]), [[p.id, null], [c1.id, null], [c2.id, p.id]])
})

test('РБ-020 purge after 30 days: claim, Storage removal, finish; retries, leases and the 30-day boundary', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { db, as, cmd, details, sql } = h
 await as(2); const old = await cmd('create', { title: 'Old', assigned_to_employee_id: 5 }); const kid = await cmd('create', { title: 'Old kid', parent_task_id: old.id })
 let v = (await cmd('comment', { task_id: kid.id, version: kid.version, text: 'bye' })).version
 v = (await cmd('checklist_add', { task_id: kid.id, version: v, text: 'item' })).version
 const fileId = randomUUID(), key = `${uid(2)}/${fileId}`
 await db.exec(`RESET ROLE; INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('tasks-private','${key}','{"mimetype":"image/png","size":12}')`); await as(2)
 await cmd('file_register', { id: fileId, object_key: key, name: 'p.png', mime: 'image/png', size_bytes: 12, task_id: kid.id })
 const outside = await cmd('create', { title: 'Depends on kid' }); await cmd('dependency', { task_id: outside.id, version: outside.version, depends_on_task_id: kid.id })
 const fresh = await cmd('create', { title: 'Recent' })
 const opOld = await cmd('delete', { task_id: old.id, version: (await details(old.id)).task.version })
 const opNew = await cmd('delete', { task_id: fresh.id, version: (await details(fresh.id)).task.version })
 // the operator ages the old deletion on TEST (task2.md §12); the recent one stays within 30 days
 await sql(`UPDATE public."Task_deletion_operations" SET deleted_at=now()-interval '31 days' WHERE id=$1`, [opOld.deletion_id])
 await sql(`UPDATE public."Task_deletion_operations" SET deleted_at=now()-interval '29 days 23 hours' WHERE id=$1`, [opNew.deletion_id])
 // clients cannot call the maintenance RPCs
 await as(6); await assert.rejects(db.query('SELECT public.tasks_maintenance_purge_claim(10)'), /permission denied/)
 await assert.rejects(db.query('SELECT public.tasks_maintenance_purge_finish(1)'), /permission denied/)
 const claim = await purge(h, 'tasks_maintenance_purge_claim', 10)
 assert.deepEqual(claim.operations.map(o => [o.id, o.files]), [[opOld.deletion_id, [key]]])
 assert.deepEqual((await purge(h, 'tasks_maintenance_purge_claim', 10)).operations, [], 'a claimed operation is leased, not claimed twice')
 // restore of an expired or claimed operation is refused
 await as(2); await assert.rejects(cmd('trash_restore', { deletion_id: opOld.deletion_id }), /TRASH_NOT_RESTORABLE/)
 // finish refuses while the Storage object still exists (the Edge Function must remove it through the Storage API)
 await assert.rejects(purge(h, 'tasks_maintenance_purge_finish', opOld.deletion_id), /PURGE_FILES_REMAIN/)
 await sql('DELETE FROM storage.objects WHERE name=$1', [key]) // what the Storage API does
 const done = await purge(h, 'tasks_maintenance_purge_finish', opOld.deletion_id)
 assert.deepEqual(done, { id: opOld.deletion_id, tasks: 2, files: 1 })
 assert.deepEqual(await purge(h, 'tasks_maintenance_purge_finish', opOld.deletion_id), { id: opOld.deletion_id, already_purged: true })
 for (const [table, col] of [['Tasks', 'id'], ['Task_events', 'task_id'], ['Task_checklist_items', 'task_id'], ['Task_files', 'task_id'], ['Task_notifications', 'task_id'], ['Task_comment_states', 'task_id']])
  assert.equal((await sql(`SELECT count(*)::int n FROM public."${table}" WHERE ${col}=ANY($1)`, [[old.id, kid.id]]))[0].n, 0, table)
 assert.equal((await sql('SELECT count(*)::int n FROM public."Task_dependencies" WHERE depends_on_task_id=$1', [kid.id]))[0].n, 0)
 const audit = (await sql('SELECT status,root_title,task_count,purge_result FROM public."Task_deletion_operations" WHERE id=$1', [opOld.deletion_id]))[0]
 assert.deepEqual(audit, { status: 'purged', root_title: null, task_count: 2, purge_result: { tasks: 2, files: 1 } })
 // the recent deletion is untouched and still restorable; active data is never purged
 assert.deepEqual((await purge(h, 'tasks_maintenance_purge_claim', 10)).operations, [])
 assert.equal((await sql('SELECT count(*)::int n FROM public."Tasks" WHERE id=ANY($1)', [[fresh.id, outside.id]]))[0].n, 2)
 await as(2); await cmd('trash_restore', { deletion_id: opNew.deletion_id }); assert.equal((await details(fresh.id)).task.deleted_at, null)
 // an expired lease (crashed worker) is claimed again; a restored operation can never be purged
 await as(2); const third = await cmd('create', { title: 'Third' }); const opThird = await cmd('delete', { task_id: third.id, version: third.version })
 await sql(`UPDATE public."Task_deletion_operations" SET deleted_at=now()-interval '40 days' WHERE id=$1`, [opThird.deletion_id])
 await purge(h, 'tasks_maintenance_purge_claim', 10)
 await sql(`UPDATE public."Task_deletion_operations" SET purge_claimed_at=now()-interval '20 minutes' WHERE id=$1`, [opThird.deletion_id])
 assert.deepEqual((await purge(h, 'tasks_maintenance_purge_claim', 10)).operations.map(o => o.id), [opThird.deletion_id])
 await assert.rejects(purge(h, 'tasks_maintenance_purge_finish', opNew.deletion_id), /PURGE_NOT_CLAIMED/)
 // Task_events stay append-only outside a purge
 await assert.rejects(sql('DELETE FROM public."Task_events" WHERE task_id=$1', [outside.id]), /APPEND_ONLY/)
})

test('D-1 / РБ-020 counters: a trashed completed task leaves «completed today» and the planning days; restore brings it back', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { as, cmd, details, rpc } = h
 await as(2); const task = await cmd('create', { title: 'Done today', assigned_to_employee_id: 2 })
 const today = (await h.sql('SELECT app_private.task_today()::text d'))[0].d
 await as(2); const planned = await cmd('plan', { task_id: task.id, version: task.version, planned_date: today, reason: 'x' })
 await completeTask(cmd, task.id, planned.version)
 const state = async () => (await rpc('tasks_execution_state')).completed_today
 const day = async () => { const p = await rpc('tasks_planning', [2, today, today, 0]); return [p.days[0].task_count, p.tasks.some(x => x.id === task.id)] }
 assert.equal(await state(), 1); assert.deepEqual(await day(), [1, true])
 const del = await cmd('delete', { task_id: task.id, version: (await details(task.id)).task.version })
 assert.equal(await state(), 0); assert.deepEqual(await day(), [0, false])
 await cmd('trash_restore', { deletion_id: del.deletion_id })
 assert.equal(await state(), 1); assert.deepEqual(await day(), [1, true])
})
