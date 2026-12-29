import test from 'node:test'
import assert from 'node:assert/strict'
import { workDatabase } from './helpers/work-db.mjs'

// Stage 5 QA fixes on the real migration chain (PGlite): D3 (202612280001 — a command that changes nothing is not a
// change) and D2 (202612280002 — ordered preference writes). Fixture (helpers/work-db.mjs): 1 specialist, 2 manager,
// 4 director, 5 specialist reporting to 2, 6 administrator, 7 owner.
async function db() {
 const h = await workDatabase()
 h.events = async id => (await h.sql(`SELECT event_type FROM public."Task_events" WHERE task_id=$1 ORDER BY id`, [id])).map(r => r.event_type)
 h.notes = async id => Number((await h.sql(`SELECT count(*) n FROM public."Task_notifications" WHERE task_id=$1`, [id]))[0].n)
 h.version = async id => Number((await h.sql(`SELECT version FROM public."Tasks" WHERE id=$1`, [id]))[0].version)
 h.prefs = async (page, patch, { reset = false, writer = null, seq = null } = {}) =>
  (await h.db.query('SELECT public.tasks_view_preferences_save($1,$2::jsonb,$3,$4,$5) v', [page, JSON.stringify(patch), reset, writer, seq])).rows[0].v
 return h
}
const dept = async (h, name) => { await h.as(6); return (await h.cmd('department_create', { name, color: 'green' })).id }

// ---- D3 ------------------------------------------------------------------------------------------------------------
test('D3: the same priority / deadline / estimate / assignee is «unchanged» — no version, no event, no notification', async t => {
 const h = await db(); t.after(() => h.db.close())
 await h.as(7); const task = await h.cmd('create', { title: 'Звіт', assigned_to_employee_id: 5, priority: 'medium', deadline_at: null })
 const ev0 = await h.events(task.id), n0 = await h.notes(task.id), v0 = await h.version(task.id)
 for (const [action, args] of [['update', { priority: 'medium' }], ['update', { estimated_minutes: 30 }], ['update', { deadline_at: null }], ['assign', { assigned_to_employee_id: 5 }]]) {
  await h.as(7); const r = await h.cmd(action, { task_id: task.id, version: v0, ...args })
  assert.equal(r.unchanged, true, `${action} ${JSON.stringify(args)} is unchanged`)
  assert.equal(r.version, v0, 'the answer carries the current version')
 }
 assert.equal(await h.version(task.id), v0, 'no new version')
 assert.deepEqual(await h.events(task.id), ev0, 'no TASK_UPDATED / TASK_ASSIGNED')
 assert.equal(await h.notes(task.id), n0, 'nobody is notified')
 // a real change still records its activity and raises the version
 await h.as(7); const changed = await h.cmd('update', { task_id: task.id, version: v0, priority: 'high' })
 assert.equal(changed.unchanged, undefined)
 assert.equal(changed.version, v0 + 1)
 assert.deepEqual((await h.events(task.id)).slice(ev0.length), ['TASK_UPDATED'])
 // the repeat of the same real change is unchanged again
 await h.as(7); const again = await h.cmd('update', { task_id: task.id, version: v0 + 1, priority: 'high' })
 assert.equal(again.unchanged, true)
 assert.equal(await h.version(task.id), v0 + 1)
})

test('D3: sets compare as sets — participants / departments / tags in another order are unchanged', async t => {
 const h = await db(); t.after(() => h.db.close())
 const d1 = await dept(h, 'Відділ А'), d2 = await dept(h, 'Відділ Б')
 await h.as(7); const tagA = await h.cmd('tag_create', { name: 'Альфа' }); await h.as(7); const tagB = await h.cmd('tag_create', { name: 'Бета' })
 await h.as(7); let task = await h.cmd('create', { title: 'Набори', deadline_at: null, participant_ids: [4, 5], department_ids: [d1, d2], tag_ids: [tagA.id, tagB.id] })
 const v = await h.version(task.id), ev = await h.events(task.id)
 const mirror = (await h.sql(`SELECT task_department_id FROM public."Tasks" WHERE id=$1`, [task.id]))[0].task_department_id
 for (const [action, args] of [['set_participants', { participant_ids: [5, 4] }], ['set_departments', { department_ids: [d2, d1] }], ['set_tags', { tag_ids: [tagB.id, tagA.id] }], ['set_planned_for', { date: null, time: null }]]) {
  await h.as(7); const r = await h.cmd(action, { task_id: task.id, version: v, ...args })
  assert.equal(r.unchanged, true, `${action} in another order is unchanged`)
 }
 assert.equal(await h.version(task.id), v)
 assert.deepEqual(await h.events(task.id), ev)
 assert.equal((await h.sql(`SELECT task_department_id FROM public."Tasks" WHERE id=$1`, [task.id]))[0].task_department_id, mirror, 'the first-department mirror stays')
 // adding one more participant is a change
 await h.as(7); task = await h.cmd('set_participants', { task_id: task.id, version: v, participant_ids: [4, 5, 2] })
 assert.equal(task.unchanged, undefined); assert.equal(task.version, v + 1)
})

test('D3: an unchanged request is still refused without the right, with a stale version, and for the same status it is flagged', async t => {
 const h = await db(); t.after(() => h.db.close())
 await h.as(7); const task = await h.cmd('create', { title: 'Чуже', assigned_to_employee_id: 7, priority: 'medium', deadline_at: null })
 const v = await h.version(task.id)
 await h.as(1); await assert.rejects(h.cmd('update', { task_id: task.id, version: v, priority: 'medium' }), /TASKS_DENIED/, 'no access bypass through a no-op')
 await h.as(7); await h.cmd('update', { task_id: task.id, version: v, title: 'Чуже (нове)' })
 await h.as(7); await assert.rejects(h.cmd('update', { task_id: task.id, version: v, priority: 'medium' }), /TASK_VERSION_CONFLICT/, 'the version check comes first')
 await h.as(7); const same = await h.cmd('status', { task_id: task.id, version: v + 1, status: 'todo' })
 assert.equal(same.unchanged, true); assert.equal(await h.version(task.id), v + 1)
 await h.as(7); const moved = await h.cmd('status', { task_id: task.id, version: v + 1, status: 'in_progress' })
 assert.equal(moved.unchanged, undefined); assert.equal(moved.version, v + 2)
})

test('D3: a retried operation returns the stored «unchanged» answer; a recurring instance is not marked edited by a no-op', async t => {
 const h = await db(); t.after(() => h.db.close())
 await h.as(7); const task = await h.cmd('create', { title: 'Повтор', priority: 'low', deadline_at: null })
 const op = '7a5e0000-0000-4000-8000-000000000001'
 await h.as(7); const a = await h.cmd('update', { task_id: task.id, version: task.version, priority: 'low' }, op)
 await h.as(7); const b = await h.cmd('update', { task_id: task.id, version: task.version, priority: 'low' }, op)
 assert.deepEqual(b, a); assert.equal(a.unchanged, true)
 await h.sql(`UPDATE public."Tasks" SET recurring_edited=false WHERE id=$1`, [task.id])
 await h.as(7); await h.cmd('update', { task_id: task.id, version: task.version, priority: 'low' })
 assert.equal((await h.sql(`SELECT recurring_edited FROM public."Tasks" WHERE id=$1`, [task.id]))[0].recurring_edited, false)
})

// ---- D2 ------------------------------------------------------------------------------------------------------------
test('D2: a write overtaken by a newer one of the same tab is ignored per key; another tab simply writes', async t => {
 const h = await db(); t.after(() => h.db.close())
 const W = 'tab-aaaaaaaa', X = 'tab-bbbbbbbb'
 await h.as(5); await h.prefs('active_sprint', { period: 'week' }, { writer: W, seq: 1 })
 await h.as(5); const newer = await h.prefs('active_sprint', { period: 'month', layout: 'board' }, { writer: W, seq: 3 })
 assert.deepEqual(newer.data, { period: 'month', layout: 'board' })
 // the older request of the same tab arrives last (keepalive after reload): it does not bring «week» back
 await h.as(5); const late = await h.prefs('active_sprint', { period: 'week', compact: true }, { writer: W, seq: 2 })
 assert.deepEqual(late.ignored, ['period'])
 assert.deepEqual(late.data, { period: 'month', layout: 'board', compact: true }, 'keys the newer write did not touch are still applied')
 assert.deepEqual(late.write_order.period, { w: W, s: 3 })
 // another tab / device: last arrival wins as before
 await h.as(5); const other = await h.prefs('active_sprint', { period: 'week' }, { writer: X, seq: 1 })
 assert.equal(other.data.period, 'week'); assert.deepEqual(other.ignored, [])
 // the read returns the write order (a reloaded page decides about its unconfirmed change with it)
 await h.as(5); const read = await h.rpc('tasks_view_preferences')
 assert.deepEqual(read.pages.active_sprint.write_order.period, { w: X, s: 1 })
 // the other person's pages are untouched
 await h.as(1); assert.deepEqual((await h.rpc('tasks_view_preferences')).pages, {})
})

test('D2: reset by a tab leaves an empty page that an overtaken older write cannot refill; old clients keep the old behaviour', async t => {
 const h = await db(); t.after(() => h.db.close())
 const W = 'tab-cccccccc'
 await h.as(5); await h.prefs('planning', { sort: 'title', summary: true }, { writer: W, seq: 1 })
 await h.as(5); const reset = await h.prefs('planning', {}, { reset: true, writer: W, seq: 5 })
 assert.deepEqual([reset.reset, reset.data], [true, {}])
 await h.as(5); const late = await h.prefs('planning', { sort: 'title' }, { writer: W, seq: 4 })
 assert.deepEqual([late.data, late.ignored], [{}, ['sort']])
 await h.as(5); const next = await h.prefs('planning', { sort: 'priority' }, { writer: W, seq: 6 })
 assert.deepEqual(next.data, { sort: 'priority' })
 // a client without writer: merge and reset exactly as 202612240007
 await h.as(5); assert.deepEqual((await h.prefs('planning', { compact: true })).data, { sort: 'priority', compact: true })
 await h.as(5); assert.deepEqual(await h.prefs('planning', {}, { reset: true }), { page: 'planning', data: {}, revision: 0, reset: true })
 // invalid writer / sequence
 await h.as(5); await assert.rejects(h.prefs('planning', { sort: 'title' }, { writer: 'x', seq: 1 }), /INVALID_PREFERENCES/)
 await h.as(5); await assert.rejects(h.prefs('planning', { sort: 'title' }, { writer: W, seq: -1 }), /INVALID_PREFERENCES/)
 await h.as(5); await assert.rejects(h.prefs('planning', { sort: 'title' }, { seq: 3 }), /INVALID_PREFERENCES/)
})
