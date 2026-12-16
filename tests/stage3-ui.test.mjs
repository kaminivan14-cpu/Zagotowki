import test from 'node:test'
import assert from 'node:assert/strict'
import { auditDatabase } from './helpers/audit-db.mjs'
import { transitionProblem, statusOptions, nextStatus, canonicalStatus, PRIMARY, SPECIAL } from '../src/tasks/statusModel.js'
import { v1ListQuery, activeFilters, isFiltered, statusFilterIds } from '../src/tasks/taskFilters.js'

// Stage 3 client logic (РБ-032 / РБ-033): the status selector mirrors the server transition rules exactly, and the
// list filters keep working against a server without the Stage 3 keys.
const ALL = [...PRIMARY, ...SPECIAL]

test('the client transition mirror equals app_private.task_status_transition for every combination', async t => {
 const db = await auditDatabase(); t.after(() => db.close())
 const pausedFrom = [null, 'todo', 'in_progress', 'review']
 const { rows } = await db.query(`SELECT f,tt,p,g,app_private.task_status_transition(f,tt,p,g) AS err
   FROM unnest($1::text[]) f CROSS JOIN unnest($1::text[]) tt CROSS JOIN unnest($2::text[]) p CROSS JOIN unnest(ARRAY[true,false]) g`, [ALL, pausedFrom])
 assert.equal(rows.length, ALL.length * ALL.length * pausedFrom.length * 2)
 for (const r of rows) {
  const task = { status: r.f, paused_from_status: r.p, ...(r.g ? { source_type: 'process' } : {}) }
  assert.equal(transitionProblem(task, r.tt), r.err, `${r.f} → ${r.tt} (paused_from ${r.p}, generated ${r.g})`)
 }
})

test('selector: five primary statuses, divider, special ones; refused choices disabled with a reason; rights respected', () => {
 const task = { status: 'in_progress' }
 const o = statusOptions(task, { status: true, cancel: false })
 assert.deepEqual(o.primary.map(x => x.value), ['backlog', 'todo', 'in_progress', 'review', 'completed'])
 assert.deepEqual(o.special.map(x => x.value), ['on_hold', 'cancelled'])
 const by = Object.fromEntries([...o.primary, ...o.special].map(x => [x.value, x]))
 assert.equal(by.in_progress.current, true)
 assert.equal(by.review.disabled, false); assert.equal(by.todo.disabled, false)
 assert.equal(by.backlog.reason, 'BACKLOG_ACTIVE_STATE') // Stage 4 П-22: back to «До виконання» first
 assert.equal(statusOptions({ status: 'todo' }, { status: true }).primary[0].disabled, false)
 assert.equal(by.completed.reason, 'STATUS_SKIP')
 assert.equal(by.on_hold.disabled, false)
 assert.equal(by.cancelled.reason, 'STATUS_CANCEL_DENIED') // П-9: no cancel right
 const reader = statusOptions(task, { status: false, cancel: false })
 assert.ok([...reader.primary, ...reader.special].every(x => x.current || x.disabled), 'no status right → nothing active')
 // generated tasks never go to Backlog; Done cannot be cancelled; cancelled reopens only to To do
 assert.equal(statusOptions({ status: 'todo', recurring_template_id: 3 }, { status: true, cancel: true }).primary[0].reason, 'STATUS_BACKLOG_GENERATED')
 assert.equal(statusOptions({ status: 'completed' }, { status: true, cancel: true }).special[1].reason, 'STATUS_DONE_CANCEL')
 const reopened = statusOptions({ status: 'cancelled' }, { status: true, cancel: true })
 assert.deepEqual(reopened.primary.filter(x => !x.disabled).map(x => x.value), ['todo'])
})

test('next step button: one forward step, resume to the paused status, nothing after Done / Cancelled', () => {
 assert.equal(nextStatus({ status: 'backlog' }), 'todo')
 assert.equal(nextStatus({ status: 'todo' }), 'in_progress')
 assert.equal(nextStatus({ status: 'review' }), 'completed')
 assert.equal(nextStatus({ status: 'completed' }), null)
 assert.equal(nextStatus({ status: 'cancelled' }), null)
 assert.equal(nextStatus({ status: 'on_hold', paused_from_status: 'review' }), 'review')
 // former values read as their Stage 3 equivalent
 assert.equal(canonicalStatus('planned'), 'todo'); assert.equal(canonicalStatus('unplanned'), 'todo'); assert.equal(canonicalStatus('paused'), 'on_hold')
 assert.equal(nextStatus({ status: 'unplanned' }), 'in_progress')
})

test('filters: Stage 3 keys, «Не вказано», chips and the fallback for servers without them', () => {
 assert.deepEqual(statusFilterIds, ALL)
 const q = { statuses: [], priorities: [], assignees: [5, 'none'], categories: [2], departments: [7], deadline_from: '', deadline_to: '', search: '' }
 assert.equal(isFiltered(q), true)
 const chips = activeFilters(q, { assignees: [{ id: 5, name: 'Олена' }], categories: [{ id: 2, name: 'Кухня' }], departments: [{ id: 7, name: 'Виробничий' }] })
 assert.deepEqual(chips.map(c => c.label), ['Виконавець: Олена, Не вказано', 'Категорія: Кухня', 'Відділ: Виробничий'])
 // an older server gets the single old values where possible and the screen is told what was dropped
 const one = v1ListQuery({ ...q, assignees: [5], departments: [] })
 assert.equal(one.query.assignee, '5'); assert.equal(one.query.category, '2'); assert.equal(one.lossy, false)
 assert.ok(!('assignees' in one.query) && !('departments' in one.query))
 assert.equal(v1ListQuery(q).lossy, true)
 assert.equal(v1ListQuery({ ...q, assignees: ['none'], departments: [] }).lossy, true)
})
