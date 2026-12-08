import test from 'node:test'
import assert from 'node:assert/strict'
import { commentThreads } from '../src/tasks/components/commentThreads.js'

// РБ-021 replies: grouping of COMMENT_ADDED events into one-level threads (src/tasks/components/commentThreads.js).
const c = (id, extra = {}) => ({ id, event_type: 'COMMENT_ADDED', metadata: { text: `c${id}`, ...extra.metadata }, comment: extra.comment || {}, reply_to: extra.reply_to })

test('threads keep creation order; replies sit under their top-level comment in their own order', () => {
 const events = [c(30), { id: 31, event_type: 'TASK_UPDATED', metadata: {} }, c(32, { metadata: { reply_to: 30 } }), c(33), c(35, { metadata: { reply_to: 30 } }), c(36, { metadata: { reply_to: 33 } })]
 const t = commentThreads([...events].reverse()) // input order does not matter
 assert.deepEqual(t.map(x => [x.id, x.comment.id, x.replies.map(r => r.id)]), [[30, 30, [32, 35]], [33, 33, [36]]])
})

test('a deleted parent stays in its place with all its replies (rendered as «Коментар видалено»)', () => {
 const t = commentThreads([c(10, { metadata: { deleted: true, text: undefined }, comment: { deleted_at: 'x' } }), c(11, { metadata: { reply_to: 10 } }), c(12), c(13, { metadata: { reply_to: 10 } })])
 assert.deepEqual(t.map(x => [x.id, x.comment.metadata.deleted === true, x.replies.map(r => r.metadata.text)]), [[10, true, ['c11', 'c13']], [12, false, []]])
})

test('a parent outside the loaded activity window is represented by the server summary, in its chronological place', () => {
 const summary = { id: 5, deleted: false, text: 'старий коментар', actor: { name: 'Олена' }, created_at: '2030-01-01T10:00:00Z' }
 const t = commentThreads([c(20), c(21, { metadata: { reply_to: 5 }, reply_to: summary }), c(22, { metadata: { reply_to: 5 }, reply_to: summary })])
 assert.deepEqual(t.map(x => x.id), [5, 20])
 assert.equal(t[0].comment, null); assert.deepEqual(t[0].stub, summary); assert.deepEqual(t[0].replies.map(r => r.id), [21, 22])
 // no summary at all (older server): still one thread, never lost
 assert.deepEqual(commentThreads([c(21, { metadata: { reply_to: 5 } })])[0].stub, { id: 5 })
})

test('no comments, no threads; non-comment events are ignored', () => {
 assert.deepEqual(commentThreads([{ id: 1, event_type: 'TASK_CREATED', metadata: {} }]), [])
})
