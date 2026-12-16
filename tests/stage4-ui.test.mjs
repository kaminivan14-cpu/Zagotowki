import test from 'node:test'
import assert from 'node:assert/strict'
import {
 sprintTitle, quarterLabel, sprintRange, sprintTone, sanitizeTypes, toggleType, rowFilter, typeCounts, tabCounts, peopleCounts, quickPeople,
 togglePerson, buildGroupRows, sprintProgress, groupSummary, weekView, weekStart, weekBounds, boardColumns, boardDropProblem, isOverdue,
 deadlineOutsideSprint, moveTargets, daysLeft, groupOf, compareRows, completionPercent, pageTree, windowOf, sprintToneOf, daysLeftLabel,
} from '../src/tasks/sprints.js'
import { historySummary } from '../src/tasks/sprintHistory.js'

// Stage 4 client logic (src/tasks/sprints.js): grouping, counts, progress, week and board rules on server-shaped rows.
const S = (id, y, m, state) => ({ id, year: y, month: m, quarter: Math.ceil(m / 3), state, month_start: `${y}-${String(m).padStart(2, '0')}-01`,
 month_end: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) })
const DEC = S(1, 2026, 12, 'active'), JAN = S(2, 2027, 1, 'future'), FEB = S(3, 2027, 2, 'future'), MAR = S(4, 2027, 3, 'future'), NOV = S(9, 2026, 11, 'completed')
const sprints = [NOV, DEC, JAN, FEB, MAR], byId = new Map(sprints.map(s => [s.id, s]))
const zone = 'Europe/Warsaw'
let n = 100
const row = (extra = {}) => ({ id: ++n, title: `T${n}`, status: 'todo', priority: 'medium', sprint_id: DEC.id, parent_task_id: null, deadline_at: null,
 created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', in_scope: true, mine: false, team: false, relevant: true, type: 'regular',
 assigned_to_employee_id: 5, assignee: { id: 5, name: 'Nazar' }, overdue: false, child_sprints: [], can_status: true, ...extra })

test('labels: localised month + year, quarter, local date range, four alternating tones', () => {
 assert.equal(sprintTitle(DEC, 'uk'), 'Грудень 2026'); assert.equal(sprintTitle(JAN, 'pl'), 'Styczeń 2027')
 assert.equal(quarterLabel(DEC), 'Q4 2026'); assert.equal(quarterLabel(FEB), 'Q1 2027')
 assert.equal(sprintRange(FEB), '01.02 – 28.02'); assert.equal(sprintRange(S(5, 2028, 2)), '01.02 – 29.02')
 assert.deepEqual([0, 1, 2, 3, 4].map(sprintTone), ['tone-1', 'tone-2', 'tone-3', 'tone-4', 'tone-1'])
 assert.equal(daysLeft(DEC, '2026-12-16'), 16)
 assert.deepEqual(moveTargets(sprints, '2026-12-16').map(s => s.id), [1, 2, 3, 4], 'completed sprints are never a destination')
})

test('РБ-052: chips default on, at least one stays on; counts per type with the other filters; process roots and steps together', () => {
 assert.deepEqual(sanitizeTypes(undefined), ['regular', 'recurring', 'process']); assert.deepEqual(sanitizeTypes([]), ['regular', 'recurring', 'process'])
 assert.deepEqual(toggleType(['regular'], 'regular'), ['regular'], 'the last chip cannot be switched off')
 assert.deepEqual(toggleType(['regular', 'recurring', 'process'], 'recurring'), ['regular', 'process'])
 const root = row({ type: 'process', process_root: 7 }), step = row({ type: 'process', parent_task_id: root.id }), rec = row({ type: 'recurring', priority: 'high' }), plain = row({ priority: 'high' })
 const rows = [root, step, rec, plain]
 assert.deepEqual(typeCounts(rows, { view: 'all', query: {}, types: ['regular'] }), { regular: 1, recurring: 1, process: 2 }, 'own filter excluded from its count')
 assert.deepEqual(typeCounts(rows, { view: 'all', query: { priorities: ['high'] }, types: ['regular'] }), { regular: 1, recurring: 1, process: 0 }, 'other filters apply')
 const pass = rowFilter({ view: 'all', query: {}, types: ['regular', 'recurring'] })
 assert.deepEqual(rows.filter(pass).map(r => r.id), [rec.id, plain.id], 'switching «Процеси» off hides the root and its steps')
})

test('РБ-054: «Я» + top eight by visible count, +N overflow, OR inside, AND with other filters, same filter as «Виконавець»', () => {
 const people = Array.from({ length: 11 }, (_, i) => ({ id: 10 + i, name: `P${i}` }))
 const rows = people.flatMap((p, i) => Array.from({ length: 11 - i }, () => row({ assigned_to_employee_id: p.id, assignee: p })))
 const counted = peopleCounts(rows, { view: 'all', query: { assignees: [12] }, types: ['regular'] })
 assert.equal(counted[0].id, 10); assert.equal(counted[0].count, 11); assert.equal(counted.length, 11, 'the avatar row ignores its own selection')
 const { top, overflow } = quickPeople(counted, 10)
 assert.equal(top.length, 8); assert.equal(overflow.length, 2); assert.ok(!top.some(p => p.id === 10), '«Я» is its own control')
 assert.deepEqual(togglePerson([12], 13), [12, 13]); assert.deepEqual(togglePerson([12, 13], 12), [13])
 const sel = rows.filter(rowFilter({ view: 'all', query: { assignees: [10, 11] }, types: ['regular'] }))
 assert.equal(sel.length, 21, 'OR inside the people filter')
 assert.equal(rows.filter(rowFilter({ view: 'my', query: { assignees: [10, 11] }, types: ['regular'] })).length, 0, 'AND with the view mode (my = none here)')
 // people of tasks the caller cannot read are never in the rows, so they never appear: nothing to expand
 assert.equal(peopleCounts([], { view: 'all', query: {}, types: ['regular'] }).length, 0)
})

test('РБ-047 table: «0/4», «0/2 · з 4» in both sprints, «✓ 1/1 · з 4» + Виконано в спринті / «0/3 · з 4»', () => {
 const p1 = row({ child_sprints: [{ sprint_id: DEC.id, total: 4, done: 0 }] })
 assert.equal(sprintProgress(p1, DEC.id, byId).label, '0/4'); assert.equal(sprintProgress(p1, DEC.id, byId).split, false)
 const p2 = row({ child_sprints: [{ sprint_id: DEC.id, total: 2, done: 0 }, { sprint_id: JAN.id, total: 2, done: 0 }] })
 const d2 = sprintProgress(p2, DEC.id, byId), j2 = sprintProgress(p2, JAN.id, byId)
 assert.equal(d2.label, '0/2 · з 4'); assert.equal(j2.label, '0/2 · з 4')
 assert.match(d2.tooltip, /У цьому спринті 0 з 2 · Всього 0 з 4 · Грудень: 2, Січень: 2/)
 const p3 = row({ child_sprints: [{ sprint_id: DEC.id, total: 1, done: 1 }, { sprint_id: JAN.id, total: 3, done: 0 }] })
 const d3 = sprintProgress(p3, DEC.id, byId), j3 = sprintProgress(p3, JAN.id, byId)
 assert.equal(d3.label, '✓ 1/1 · з 4'); assert.equal(d3.doneInSprint, true)
 assert.equal(j3.label, '0/3 · з 4'); assert.equal(j3.doneInSprint, false)
 assert.equal(sprintProgress(row(), DEC.id, byId), null, 'no subtasks: no progress')
 assert.equal(sprintProgress({ ...p3, status: 'completed' }, DEC.id, byId).doneInSprint, false)
})

test('РБ-043 / У-040: a group holds its members plus readable ancestors as muted context; counts exclude context; closed parent → parent_ref', () => {
 const parent = row({ title: '#111 Test pro start', sprint_id: DEC.id })
 const janKid = row({ sprint_id: JAN.id, parent_task_id: parent.id }), decKid = row({ sprint_id: DEC.id, parent_task_id: parent.id })
 const all = new Map([parent, janKid, decKid].map(r => [r.id, r]))
 const jan = buildGroupRows([janKid], all, { groupKey: JAN.id })
 assert.deepEqual(jan.map(r => [r.id, r.match, r.depth]), [[parent.id, false, 0], [janKid.id, true, 1]])
 assert.equal(jan[0].context_sprint_id, DEC.id, 'context label names the parent\'s sprint')
 const dec = buildGroupRows([parent, decKid], all, { groupKey: DEC.id })
 assert.deepEqual(dec.map(r => [r.id, r.match]), [[parent.id, true], [decKid.id, true]])
 assert.deepEqual(groupSummary([janKid]), { total: 1, done: 0, percent: 0 }, 'only members count')
 const doneParent = { ...parent, status: 'completed' }, m = new Map([[doneParent.id, doneParent], [janKid.id, janKid]])
 const hidden = buildGroupRows([janKid], m, { groupKey: JAN.id, showClosed: false })
 assert.deepEqual(hidden.map(r => r.id), [janKid.id]); assert.equal(hidden[0].parent_ref.id, parent.id)
 assert.equal(buildGroupRows([janKid], m, { groupKey: JAN.id, showClosed: true }).length, 2)
 assert.equal(groupOf(row({ sprint_id: null, status: 'backlog' })), 'backlog'); assert.equal(groupOf(row({ sprint_id: null, status: 'completed' })), 'before')
 // sorting inside the group (deadline ascending, nulls last; ties newest first)
 const a = row({ deadline_at: '2026-12-20T10:00:00Z' }), b = row({ deadline_at: '2026-12-10T10:00:00Z' }), c = row()
 assert.deepEqual([a, b, c].sort(compareRows('deadline')).map(r => r.id), [b.id, a.id, c.id])
})

test('РБ-050: overdue is a flag (status kept); never for On hold, Done, Cancelled, Backlog; tabs count from the same predicate', () => {
 const now = new Date('2026-12-15T12:00:00Z').getTime(), past = '2026-12-14T16:00:00Z'
 assert.equal(isOverdue({ status: 'review', deadline_at: past }, now), true)
 for (const status of ['on_hold', 'completed', 'cancelled', 'backlog']) assert.equal(isOverdue({ status, deadline_at: past }, now), false, status)
 const rows = [row({ status: 'review', overdue: true }), row({ status: 'completed' }), row()]
 assert.deepEqual(tabCounts(rows, { view: 'all', query: {}, types: ['regular'] }), { active: 2, all: 3, overdue: 1 })
 assert.equal(deadlineOutsideSprint(row({ sprint_id: JAN.id, deadline_at: '2026-12-20T10:00:00Z' }), JAN, zone), true, 'У-043 warning')
 assert.equal(deadlineOutsideSprint(row({ sprint_id: JAN.id, deadline_at: '2027-01-20T10:00:00Z' }), JAN, zone), false)
})

test('РБ-051: week 14.12–20.12, cross-month week 28.12–03.01 with two groups, П-23 carry-over only in the current week, no-deadline blocks', () => {
 const today = '2026-12-16'
 const overdueOld = row({ deadline_at: '2026-12-08T10:00:00Z', overdue: true }), thisWeek = row({ deadline_at: '2026-12-15T10:00:00Z' })
 const lastDec = row({ deadline_at: '2026-12-30T10:00:00Z' }), firstJan = row({ sprint_id: JAN.id, deadline_at: '2027-01-02T10:00:00Z' })
 const noDec = row(), noJan = row({ sprint_id: JAN.id }), feb = row({ sprint_id: FEB.id, deadline_at: '2027-02-10T10:00:00Z' })
 const rows = [overdueOld, thisWeek, lastDec, firstJan, noDec, noJan, feb]
 const cur = weekView(rows, { sprints, currentSprintId: DEC.id, week: today, today, zone })
 assert.equal(cur.start, '2026-12-14'); assert.equal(cur.end, '2026-12-20')
 assert.deepEqual(cur.groups.map(g => [g.sprint.id, g.rows.map(r => r.id)]), [[DEC.id, [overdueOld.id, thisWeek.id]]])
 assert.deepEqual(cur.noDeadline.map(g => [g.sprint.id, g.rows.map(r => r.id)]), [[DEC.id, [noDec.id]]])
 const next = weekView(rows, { sprints, currentSprintId: DEC.id, week: '2026-12-21', today, zone })
 assert.ok(!next.groups.flatMap(g => g.rows).includes(overdueOld), 'earlier overdue only in the current week')
 const edge = weekView(rows, { sprints, currentSprintId: DEC.id, week: '2026-12-28', today, zone })
 assert.equal(edge.start, '2026-12-28'); assert.equal(edge.end, '2027-01-03')
 assert.deepEqual(edge.groups.map(g => [g.sprint.id, g.rows.map(r => r.id)]), [[DEC.id, [lastDec.id]], [JAN.id, [firstJan.id]]], 'Грудень then Січень')
 assert.deepEqual(edge.noDeadline.map(g => g.sprint.id), [DEC.id, JAN.id], 'no-deadline blocks of both sprints')
 const future = weekView(rows, { sprints, currentSprintId: DEC.id, week: '2027-02-08', today, zone })
 assert.deepEqual(future.groups.map(g => [g.sprint.id, g.rows.length]), [[FEB.id, 1]])
 assert.deepEqual(weekBounds(sprints, DEC.id), { min: weekStart('2026-12-01'), max: weekStart('2027-03-31') }, 'back to the start of the active sprint, forward to the last sprint')
})

test('РБ-044: board columns To do / In progress / Review / Done, On hold right only when non-empty; forward one column, back any', () => {
 const t = row(), w = row({ status: 'in_progress' }), r = row({ status: 'review' }), d = row({ status: 'completed' }), x = row({ status: 'cancelled' })
 assert.deepEqual(boardColumns([t, w, r, d, x]).map(c => c.status), ['todo', 'in_progress', 'review', 'completed'])
 const h = row({ status: 'on_hold', paused_from_status: 'in_progress' })
 const cols = boardColumns([t, h]); assert.deepEqual(cols.map(c => c.status), ['todo', 'in_progress', 'review', 'completed', 'on_hold'])
 assert.equal(cols.flatMap(c => c.rows).includes(x), false, 'Cancelled is never on the board')
 assert.equal(boardDropProblem(t, 'in_progress'), null); assert.equal(boardDropProblem(t, 'completed'), 'STATUS_SKIP'); assert.equal(boardDropProblem(t, 'review'), 'STATUS_SKIP')
 assert.equal(boardDropProblem(r, 'todo'), null, 'backwards to any earlier column'); assert.equal(boardDropProblem(d, 'in_progress'), null)
 assert.equal(boardDropProblem({ ...t, can_status: false }, 'in_progress'), 'STATUS_DENIED')
 assert.equal(boardDropProblem(h, 'in_progress'), null); assert.equal(boardDropProblem(h, 'review'), 'STATUS_RESUME_PREVIOUS')
})

test('У-032: completion = done / (done + moved); Cancelled is in neither part — the same number in headers, the history card and its tiles', () => {
 const items = [...Array(14)].map(() => ({ group: 'done' })).concat([...Array(6)].map(() => ({ group: 'moved' })), [{ group: 'cancelled' }], [{ group: 'removed' }])
 const s = historySummary(items)
 assert.deepEqual(s, { planned: 21, done: 14, moved: 6, cancelled: 1, removed: 1, counted: 20, percent: 70 })
 assert.equal(completionPercent(14, 20), 70); assert.equal(completionPercent(0, 0), null, 'nothing counted → no percent («—»)')
 assert.equal(historySummary([{ group: 'cancelled' }]).percent, null, 'only cancelled → no percent')
 // the live header of a sprint block uses the same rule
 const live = [...Array(3)].map(() => row({ status: 'completed' })).concat([row({ status: 'todo' }), row({ status: 'cancelled' }), row({ status: 'cancelled' })])
 assert.deepEqual(groupSummary(live), { total: 4, done: 3, percent: 75 })
})
test('РБ-043 / РБ-044: lists page by 20 top-level rows (a parent keeps its subtasks), board columns by 10 cards', () => {
 const tree = []
 for (let i = 1; i <= 45; i++) { tree.push({ id: i, depth: 0 }); if (i % 10 === 0) tree.push({ id: 1000 + i, depth: 1 }, { id: 2000 + i, depth: 2 }) }
 const p1 = pageTree(tree, 1, 20), p3 = pageTree(tree, 3, 20)
 assert.deepEqual([p1.pages, p1.roots, p1.from, p1.to, p1.rows.filter(r => !r.depth).length], [3, 45, 1, 20, 20])
 assert.ok(p1.rows.some(r => r.id === 1020) && p1.rows.some(r => r.id === 2020), 'the subtasks of row 20 stay on its page')
 assert.deepEqual([p3.page, p3.from, p3.to, p3.rows.map(r => r.id).join()], [3, 41, 45, '41,42,43,44,45'])
 assert.equal(pageTree(tree, 9, 20).page, 3, 'a page past the end is clamped (rows were filtered away)')
 assert.deepEqual([pageTree([], 1, 20).pages, pageTree([], 1, 20).from], [1, 0])
 const cards = [...Array(23)].map((_, i) => i + 1)
 const w0 = windowOf(cards, 0, 10), w2 = windowOf(cards, 20, 10)
 assert.deepEqual([w0.items.length, w0.prev, w0.next, w0.from, w0.to, w0.total], [10, false, true, 0, 10, 23])
 assert.deepEqual([w2.items, w2.prev, w2.next, w2.to], [[21, 22, 23], true, false, 23])
 assert.equal(windowOf(cards.slice(0, 12), 20, 10).from, 10, 'a column that shrank keeps a valid window')
})

test('tones by calendar month (a sprint keeps its colour on every page and in the history); «залишилось N днів»', () => {
 assert.deepEqual([DEC, JAN, FEB, MAR, S(5, 2027, 4, 'future'), NOV].map(sprintToneOf), ['tone-1', 'tone-2', 'tone-3', 'tone-4', 'tone-1', 'tone-4'])
 assert.equal(sprintToneOf(null), 'tone-backlog')
 assert.deepEqual(['2026-12-16', '2026-12-30', '2026-12-31', '2026-12-27'].map(d => daysLeftLabel(DEC, d)), ['залишилось 16 днів', 'залишилось 2 дні', 'залишилось 1 день', 'залишилось 5 днів'])
})
