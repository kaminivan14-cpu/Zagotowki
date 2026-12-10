import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { workDatabase, FIXTURE_FROM } from './helpers/work-db.mjs'

// РБ-021 (202611280001): replies to comments, and deleting a comment that has replies, on the real migration chain.
// 2 = manager (task author), 5 = specialist reporting to 2 (assignee), 4 = director (2 reports to 4), 6 = administrator,
// 1 = specialist in another location (cannot read the task).
const extra = `INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(2,4,${FIXTURE_FROM});`
const comments = d => d.events.filter(e => e.event_type === 'COMMENT_ADDED')
const version = async (h, id) => (await h.details(id)).task.version

async function thread(h) {
 await h.as(2); const task = await h.cmd('create', { title: 'Обговорення', assigned_to_employee_id: 5 })
 await h.as(5); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Питання від виконавця' })
 const parent = comments(await h.details(task.id))[0]
 return { task, parent }
}

test('РБ-021 replies: saved with their thread, rendered with the parent, notify, logged; one level; server-side checks', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close())
 const { task, parent } = await thread(h)
 // the author of the task answers in the thread; then the assignee answers that reply (joins the same thread)
 await h.as(2); const op = randomUUID()
 const r1 = await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Відповідь автора', reply_to: parent.id }, op)
 // a retried request (same operation id) returns the same result and writes no second reply
 assert.deepEqual(await h.cmd('comment', { task_id: task.id, version: r1.version - 1, text: 'Відповідь автора', reply_to: parent.id }, op), r1)
 let d = await h.details(task.id); const first = comments(d).find(c => c.metadata.text === 'Відповідь автора')
 await h.as(5); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Дякую', reply_to: first.id })
 await h.as(2); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Окремий коментар' })
 d = await h.details(task.id)
 const list = comments(d)
 assert.deepEqual(list.map(c => [c.metadata.text, c.metadata.reply_to ?? null]), [
  ['Питання від виконавця', null], ['Відповідь автора', parent.id], ['Дякую', parent.id], ['Окремий коментар', null]])
 // the parent knows its replies; each reply carries the parent summary (works even if the parent is not loaded)
 assert.equal(list[0].comment.reply_count, 2); assert.equal(list[3].comment.reply_count, 0)
 assert.deepEqual([list[1].reply_to.id, list[1].reply_to.actor.name, list[1].reply_to.deleted, list[1].reply_to.text], [parent.id, 'Synthetic five', false, 'Питання від виконавця'])
 assert.ok(list.every(c => c.comment.can_reply === true))
 // reply rights follow the comment rights: author edits own reply only, moderators may delete it
 assert.equal(list[1].comment.can_edit, true); assert.equal(list[2].comment.can_edit, false)
 // activity: each reply is a COMMENT_ADDED event of its author; the parent's author is notified about the reply
 const notes = await h.sql(`SELECT recipient_employee_id r FROM public."Task_notifications" WHERE event_id=$1`, [list[1].id])
 assert.deepEqual(notes.map(n => n.r).sort(), [5])
 assert.equal(list[1].actor.name, 'Synthetic two')
 // the link lives in the immutable event; nobody can change or remove it afterwards
 await assert.rejects(h.sql(`UPDATE public."Task_events" SET metadata=metadata-'reply_to' WHERE id=$1`, [list[1].id]), /APPEND_ONLY/)
 // invalid parents, arguments and access are refused by the server
 await h.as(2); const other = await h.cmd('create', { title: 'Інше', assigned_to_employee_id: 5 })
 await h.cmd('comment', { task_id: other.id, version: other.version, text: 'Чужий потік' })
 const foreign = comments(await h.details(other.id))[0]
 const v = await version(h, task.id)
 await assert.rejects(h.cmd('comment', { task_id: task.id, version: v, text: 'x', reply_to: foreign.id }), /INVALID_COMMENT/)
 await assert.rejects(h.cmd('comment', { task_id: task.id, version: v, text: 'x', reply_to: d.events.find(e => e.event_type === 'TASK_CREATED').id }), /INVALID_COMMENT/)
 await assert.rejects(h.cmd('comment', { task_id: task.id, version: v, text: 'x', reply_to: String(parent.id) }), /INVALID_ARGUMENTS/)
 await assert.rejects(h.cmd('comment', { task_id: task.id, version: v, text: 'x', reply_to: -1 }), /INVALID_ARGUMENTS/)
 await assert.rejects(h.cmd('comment', { task_id: task.id, version: v, text: '   ', reply_to: parent.id }), /INVALID_COMMENT/)
 await assert.rejects(h.cmd('comment', { task_id: task.id, version: v - 1, text: 'stale', reply_to: parent.id }), /TASK_VERSION_CONFLICT/)
 await h.as(1); await assert.rejects(h.cmd('comment', { task_id: task.id, version: v, text: 'x', reply_to: parent.id }), /TASKS_DENIED/)
 // the server writes the link: a forged metadata key in the arguments is rejected
 await h.as(2); await assert.rejects(h.cmd('comment', { task_id: task.id, version: v, text: 'x', metadata: { reply_to: parent.id } }), /INVALID_ARGUMENTS/)
 // a reply is allowed on a completed task (like comments) and refused on a trashed one
 await h.as(2); const done = await h.cmd('create', { title: 'Готове', assigned_to_employee_id: 2 })
 let cur = await h.cmd('comment', { task_id: done.id, version: done.version, text: 'Підсумок' })
 cur = await h.cmd('mark_completed', { task_id: done.id, version: cur.version, confirmed: true })
 const summary = comments(await h.details(done.id))[0]
 cur = await h.cmd('comment', { task_id: done.id, version: cur.version, text: 'Прийнято', reply_to: summary.id })
 await h.cmd('delete', { task_id: done.id, version: cur.version })
 await assert.rejects(h.cmd('comment', { task_id: done.id, version: cur.version + 1, text: 'після видалення', reply_to: summary.id }), /TASKS_DENIED/)
 // nothing outside the reply path ever receives a link
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_events" WHERE event_type<>'COMMENT_ADDED' AND metadata ? 'reply_to'`))[0].n, 0)
})

test('РБ-021 every user who may read the task replies to any comment (own, someone else\'s, a reply), also on a completed task', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close())
 // 8 = expert who reads 5's tasks through an explicit scope grant (Task_scope_grants)
 await h.sql(`INSERT INTO public."Task_scope_grants"(grantee_employee_id,permission,scope_type,employee_id) VALUES(8,'tasks.read.scope','employee',5)`)
 const { task, parent } = await thread(h)
 await h.as(2); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Відповідь автора завдання', reply_to: parent.id })
 const reply = comments(await h.details(task.id)).at(-1)
 const readers = [[5, 'виконавець'], [2, 'автор / менеджер'], [4, 'директор'], [6, 'адміністратор'], [7, 'власник'], [8, 'фахівець за дозволом']]
 for (const [who, label] of readers) {
  await h.as(who)
  // every comment offers a reply to this reader
  assert.ok(comments(await h.details(task.id)).every(c => c.comment.can_reply === true), `${label}: can_reply on every comment`)
  await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: `${label} → коментар`, reply_to: parent.id })
  await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: `${label} → відповідь`, reply_to: reply.id })
  const own = comments(await h.details(task.id)).filter(c => c.actor.id === who).at(-1)
  await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: `${label} → власна`, reply_to: own.id })
 }
 const all = comments(await h.details(task.id))
 assert.equal(all.filter(c => c.metadata.reply_to === parent.id).length, 1 + readers.length * 3, 'every reply joined the thread')
 assert.deepEqual([...new Set(all.filter(c => c.metadata.reply_to).map(c => c.actor.id))].sort(), [2, 4, 5, 6, 7, 8])
 // a completed task still takes replies; a user who cannot read the task is refused
 await h.as(5); await h.cmd('mark_completed', { task_id: task.id, version: await version(h, task.id), confirmed: true }) // the assignee completes
 assert.equal((await h.details(task.id)).task.status, 'completed')
 await h.as(4); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Після завершення', reply_to: parent.id })
 assert.equal(comments(await h.details(task.id)).at(-1).metadata.reply_to, parent.id)
 await h.as(1); await assert.rejects(h.cmd('comment', { task_id: task.id, version: 99, text: 'x', reply_to: parent.id }), /TASKS_DENIED/)
})

test('РБ-021 (202611290001) a reply to a reply records and shows whom it answers; a reply to the top comment does not', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close())
 const { task, parent } = await thread(h)
 const say = async (who, text, reply_to) => { await h.as(who); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text, ...(reply_to ? { reply_to } : {}) }); return comments(await h.details(task.id)).at(-1) }
 const a = await say(2, 'Відповідь менеджера', parent.id)
 const b = await say(5, 'Відповідь на відповідь менеджера', a.id)
 const c = await say(2, 'Відповідь на відповідь виконавця', b.id)
 const d = await say(4, 'Ще одна відповідь на коментар', parent.id)
 // every reply stays in the one thread; the answered reply is recorded only when it is not the top comment
 assert.deepEqual([a, b, c, d].map(x => [x.metadata.reply_to, x.metadata.reply_to_comment ?? null]), [[parent.id, null], [parent.id, a.id], [parent.id, b.id], [parent.id, null]])
 assert.deepEqual([b.reply_target.id, b.reply_target.actor.name, b.reply_target.text, b.reply_target.deleted], [a.id, 'Synthetic two', 'Відповідь менеджера', false])
 assert.deepEqual([c.reply_target.id, c.reply_target.text], [b.id, 'Відповідь на відповідь менеджера'])
 assert.equal(a.reply_target, undefined); assert.equal(d.reply_target, undefined)
 // an edited target shows its current text; a deleted target shows no text
 await h.as(2); await h.cmd('comment_edit', { task_id: task.id, version: await version(h, task.id), comment_id: a.id, text: 'Відповідь менеджера (уточнено)' })
 assert.equal(comments(await h.details(task.id)).find(x => x.id === b.id).reply_target.text, 'Відповідь менеджера (уточнено)')
 await h.as(2); await h.cmd('comment_delete', { task_id: task.id, version: await version(h, task.id), comment_id: a.id })
 const bb = comments(await h.details(task.id)).find(x => x.id === b.id)
 assert.deepEqual([bb.reply_target.deleted, bb.reply_target.text, bb.metadata.text], [true, null, 'Відповідь на відповідь менеджера'])
 // the link is written by the server only, and only to a reply of the same thread
 await h.as(2); await assert.rejects(h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'x', reply_to: parent.id, reply_to_comment: b.id }), /INVALID_ARGUMENTS/)
 await assert.rejects(h.sql(`UPDATE public."Task_events" SET metadata=metadata-'reply_to_comment' WHERE id=$1`, [b.id]), /APPEND_ONLY/)
 // a reply written before 202611290001 (only `reply_to`) renders without a target
 await h.db.exec(`RESET ROLE; INSERT INTO public."Task_events"(task_id,event_type,actor_employee_id,task_version,operation_id,metadata) SELECT id,'COMMENT_ADDED',5,version+1000,gen_random_uuid(),'{"text":"стара відповідь","reply_to":${parent.id}}' FROM public."Tasks" WHERE id=${task.id}`)
 await h.as(5); const old = comments(await h.details(task.id)).at(-1)
 assert.deepEqual([old.metadata.text, old.metadata.reply_to, old.reply_target], ['стара відповідь', parent.id, undefined])
})

test('РБ-021 deleting a comment with replies keeps the replies, their text and order; «Коментар видалено» stays in place', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close())
 const { task, parent } = await thread(h)
 await h.as(2); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Перша відповідь', reply_to: parent.id })
 await h.as(5); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Друга відповідь', reply_to: parent.id })
 await h.as(2); await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Наступний коментар' })
 const before = comments(await h.details(task.id))
 const eventsBefore = (await h.sql('SELECT count(*)::int n FROM public."Task_events" WHERE task_id=$1', [task.id]))[0].n
 // rights (У-009): another user without moderation may not delete the parent; the director may
 await h.as(2); await assert.rejects(h.cmd('comment_delete', { task_id: task.id, version: await version(h, task.id), comment_id: parent.id }), /TASKS_DENIED/)
 await h.as(4); await h.cmd('comment_delete', { task_id: task.id, version: await version(h, task.id), comment_id: parent.id })
 // «refresh»: a fresh read for each viewer gives the same, consistent thread
 for (const viewer of [5, 2, 4]) {
  await h.as(viewer); const after = comments(await h.details(task.id))
  assert.deepEqual(after.map(c => c.id), before.map(c => c.id), `same comments, same order (viewer ${viewer})`)
  const [p, a, b, next] = after
  assert.equal(p.metadata.deleted, true); assert.equal(p.metadata.text, undefined, 'original text no longer delivered')
  assert.equal(p.comment.reply_count, 2); assert.equal(p.comment.can_reply, false); assert.equal(p.comment.can_delete, false)
  assert.deepEqual([a.metadata.text, b.metadata.text, next.metadata.text], ['Перша відповідь', 'Друга відповідь', 'Наступний коментар'])
  assert.deepEqual([a.metadata.reply_to, b.metadata.reply_to], [parent.id, parent.id])
  assert.deepEqual([a.reply_to.deleted, a.reply_to.text], [true, null], 'the reply shows the deleted parent without its text')
  assert.ok(!JSON.stringify(after).includes('Питання від виконавця'), 'the deleted text appears nowhere in the payload')
 }
 // nothing was removed: one more event (COMMENT_DELETED), every reply event still there
 assert.equal((await h.sql('SELECT count(*)::int n FROM public."Task_events" WHERE task_id=$1', [task.id]))[0].n, eventsBefore + 1)
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_events" WHERE task_id=$1 AND metadata->>'reply_to'=$2`, [task.id, String(parent.id)]))[0].n, 2)
 await assert.rejects(h.sql('DELETE FROM public."Task_events" WHERE id=$1', [parent.id]), /APPEND_ONLY/)
 // a deleted comment takes no direct reply; the discussion continues on a surviving reply, in the same thread
 await h.as(5); await assert.rejects(h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'x', reply_to: parent.id }), /COMMENT_DELETED/)
 await h.cmd('comment', { task_id: task.id, version: await version(h, task.id), text: 'Продовження', reply_to: before[1].id })
 assert.equal(comments(await h.details(task.id)).at(-1).metadata.reply_to, parent.id)
 // deleting a reply leaves its parent and siblings untouched; the activity records the deletion with author and time
 await h.as(2); await h.cmd('comment_delete', { task_id: task.id, version: await version(h, task.id), comment_id: before[1].id })
 const final = await h.details(task.id), fc = comments(final)
 assert.deepEqual(fc.map(c => c.metadata.deleted === true), [true, true, false, false, false])
 assert.deepEqual(fc.slice(2).map(c => c.metadata.text), ['Друга відповідь', 'Наступний коментар', 'Продовження'])
 const logged = final.events.filter(e => e.event_type === 'COMMENT_DELETED').map(e => [e.metadata.comment_id, e.actor.name, Boolean(e.created_at)])
 assert.deepEqual(logged, [[parent.id, 'Synthetic director', true], [before[1].id, 'Synthetic two', true]])
})
