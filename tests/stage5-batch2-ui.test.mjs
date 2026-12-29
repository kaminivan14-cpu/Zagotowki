import test from 'node:test'
import assert from 'node:assert/strict'
import { COLUMN_IDS, DEFAULT_COLUMNS, normalizeColumns, visibleColumns, toggleColumn, moveColumn, isDefaultColumns, columnsFromLegacy, columnsPref } from '../src/tasks/listColumns.js'
import { viewFromPrefs, prefsFromView, filtersChanged, viewChanged, cleanFilters, PAGE_DEFAULTS } from '../src/tasks/viewState.js'
import { inlineCommand, inlineEditable, inlineValue, INLINE_FIELDS } from '../src/tasks/inlineEdit.js'
import { mergeIds, withoutSelectedDescendants, bulkSummary } from '../src/tasks/bulk.js'
import { matchesFilters, compareRows, listSummary, TYPES } from '../src/tasks/sprints.js'
import { sortTeam } from '../src/tasks/team.js'
import { drillFromSearch, urlFor } from '../src/tasks/shell/history.js'
import { taskUrl, copyText } from '../src/tasks/taskUrl.js'
import { availableSections, resolveScreen, isWorkView } from '../src/tasks/shell/navigation.js'
import { NOTIFICATION_TYPES, defaultMode } from '../src/tasks/notifications/notificationTypes.js'
import { DUPLICATE_OPTIONS } from '../src/tasks/duplicate.js'

// Stage 5, sections 5–6 (РБ-071 … РБ-082): the pure client rules.
test('РБ-071: the registry has exactly the 15 optional columns; «Назва» is not hideable; order / visibility / standard set / unknown ids', () => {
 assert.deepEqual(COLUMN_IDS, ['status', 'priority', 'assignee', 'participants', 'departments', 'category', 'tags', 'sprint', 'progress', 'deadline', 'planned', 'estimate', 'actual', 'author', 'created'])
 assert.ok(!COLUMN_IDS.includes('title'))
 assert.deepEqual(visibleColumns(DEFAULT_COLUMNS), ['status', 'priority', 'assignee', 'progress', 'deadline'])
 let c = toggleColumn(DEFAULT_COLUMNS, 'tags', true)
 c = moveColumn(c, 'tags', { target: 'status' })
 assert.deepEqual(visibleColumns(c), ['tags', 'status', 'priority', 'assignee', 'progress', 'deadline'])
 c = moveColumn(c, 'tags', { delta: 1 })
 assert.deepEqual(visibleColumns(c).slice(0, 2), ['status', 'tags'])
 c = toggleColumn(c, 'priority', false)
 assert.ok(!visibleColumns(c).includes('priority'))
 assert.equal(isDefaultColumns(c), false); assert.equal(isDefaultColumns(columnsPref(DEFAULT_COLUMNS)), true)
 // a saved value with an unknown id and a missing one is repaired; a later-version column keeps its standard visibility
 const repaired = normalizeColumns({ order: ['deadline', 'bogus', 'status'], hidden: ['bogus'] })
 assert.equal(repaired.order.length, 15); assert.equal(repaired.order[0], 'deadline'); assert.ok(!repaired.order.includes('bogus'))
 const old = normalizeColumns({ order: COLUMN_IDS.filter(id => id !== 'created'), hidden: [], known: COLUMN_IDS.filter(id => id !== 'created') })
 assert.ok(old.hidden.includes('created'), 'a new column of a later version is not shown by surprise')
 // the Stage 4 «Вид» switches become the first choice
 assert.deepEqual(visibleColumns(columnsFromLegacy({ category: true, department: true, planned: true })), ['status', 'priority', 'assignee', 'departments', 'category', 'progress', 'deadline', 'planned'])
})

test('РБ-076: saved preferences → page state (validated, versionless), state → saved keys, «Фільтри змінено» and reset detection', () => {
 const s = viewFromPrefs('planning', { view: 'all', tab: 'overdue', sort: 'tag', dir: 'desc', filters: { statuses: ['todo', 'x;drop'], assignees: [5, 'none', -1, 'abc'], tags: [3, 3, 'none'], tags_all: true, deadline_from: '2027-01-01', deadline_to: 'bad' }, types: ['regular'], show_closed: true, collapsed: { backlog: true, x: 'no' } })
 assert.deepEqual([s.view, s.tab, s.sort, s.dir, s.show_closed], ['all', 'overdue', 'tag', 'desc', true])
 assert.deepEqual(s.filters.statuses, ['todo']); assert.deepEqual(s.filters.assignees, [5, 'none']); assert.deepEqual(s.filters.tags, [3]); assert.equal(s.filters.tags_all, true)
 assert.equal(s.filters.deadline_to, ''); assert.deepEqual(s.types, ['regular']); assert.deepEqual(s.collapsed, { backlog: true })
 assert.equal(filtersChanged('planning', s), true)
 const d = viewFromPrefs('active_sprint', {})
 assert.deepEqual([d.view, d.layout, d.period, d.summary], ['relevant', 'list', 'month', false])
 assert.equal(filtersChanged('active_sprint', d), false); assert.equal(viewChanged('active_sprint', d), false)
 assert.equal(viewChanged('active_sprint', { ...d, layout: 'board' }), true); assert.equal(filtersChanged('active_sprint', { ...d, layout: 'board' }), false)
 assert.equal(viewChanged('planning', { ...viewFromPrefs('planning', {}), summary: true }), true)
 const back = prefsFromView(s)
 assert.deepEqual(viewFromPrefs('planning', back).filters, s.filters, 'a round trip keeps the filters')
 assert.deepEqual(Object.keys(cleanFilters({})).sort(), ['assignees', 'categories', 'deadline_from', 'deadline_to', 'departments', 'participants', 'priorities', 'statuses', 'tags', 'tags_all'])
 assert.equal(PAGE_DEFAULTS.planning.view, 'my')
})

test('РБ-072: inline edits are the card commands with the row version; read-only rows and closed tasks are not editable', () => {
 const row = { id: 7, version: 4, title: 'A', status: 'todo', can_edit: true, can_assign: false, can_planned: true, priority: 'medium', participants: [{ id: 2 }], departments: [{ id: 9 }], tags: [{ id: 3 }], planned_for_date: '2027-01-14', planned_for_time: '09:30:00' }
 assert.deepEqual(INLINE_FIELDS, ['priority', 'assignee', 'participants', 'departments', 'category', 'tags', 'deadline', 'planned', 'estimate', 'sprint'])
 assert.deepEqual(inlineCommand(row, 'priority', 'high'), ['update', { task_id: 7, version: 4, priority: 'high' }])
 assert.deepEqual(inlineCommand(row, 'assignee', '5'), ['assign', { task_id: 7, version: 4, assigned_to_employee_id: 5 }])
 assert.deepEqual(inlineCommand(row, 'tags', [3, '4']), ['set_tags', { task_id: 7, version: 4, tag_ids: [3, 4] }])
 assert.deepEqual(inlineCommand(row, 'planned', { date: '2027-01-15', time: '' }), ['set_planned_for', { task_id: 7, version: 4, date: '2027-01-15', time: null }])
 assert.deepEqual(inlineCommand(row, 'planned', null), ['set_planned_for', { task_id: 7, version: 4, date: null, time: null }])
 assert.deepEqual(inlineCommand(row, 'category', ''), ['update', { task_id: 7, version: 4, category_id: null }])
 assert.deepEqual(inlineCommand(row, 'deadline', null), ['update', { task_id: 7, version: 4, deadline_at: null }])
 assert.deepEqual(inlineValue(row, 'planned'), { date: '2027-01-14', time: '09:30' })
 assert.deepEqual([inlineValue(row, 'participants'), inlineValue(row, 'departments'), inlineValue(row, 'tags')], [[2], [9], [3]])
 assert.equal(inlineEditable(row, 'priority'), true); assert.equal(inlineEditable(row, 'assignee'), false, 'assign needs tasks.assign')
 assert.equal(inlineEditable({ ...row, status: 'completed' }, 'priority'), false); assert.equal(inlineEditable({ ...row, match: false }, 'tags'), false)
 assert.equal(inlineEditable({ ...row, can_edit: false, can_planned: true }, 'planned'), true, 'the assignee may plan')
 assert.equal(inlineEditable({ ...row, can_edit: false }, 'tags'), false)
})

test('РБ-074: add / remove / replace are explicit; descendants of a selected task are not duplicated twice; the summary names the skipped tasks', () => {
 assert.deepEqual(mergeIds([1, 2], [2, 3], 'add'), [1, 2, 3])
 assert.deepEqual(mergeIds([1, 2], [2, 3], 'remove'), [1])
 assert.deepEqual(mergeIds([1, 2], [3], 'replace'), [3])
 assert.deepEqual(mergeIds([1, 2], [], 'replace'), [], 'replace with nothing clears — only when chosen explicitly')
 const byId = new Map([[1, { id: 1 }], [2, { id: 2, parent_task_id: 1 }], [3, { id: 3, parent_task_id: 2 }], [4, { id: 4 }]])
 assert.deepEqual(withoutSelectedDescendants([byId.get(1), byId.get(3), byId.get(4)], byId).map(r => r.id), [1, 4])
 const r = bulkSummary([1, 2, 3, 4].map(id => ({ task: { id, title: `T${id}` }, ok: true })).concat([{ task: { id: 111, title: 'Звіт' }, ok: false, reason: 'є незавершені підзавдання' }]))
 assert.equal(r.text, 'Змінено 4 з 5. Пропущено: 1.')
 assert.deepEqual(r.skipped, [{ id: 111, title: 'Звіт', reason: 'є незавершені підзавдання' }])
})

test('РБ-077: tag filter OR (default) / AND («усі вибрані»); sort by the alphabetically first tag, tasks without tags last; no duplicate rows', () => {
 const rows = [
  { id: 1, title: 'a', status: 'todo', tags: [{ id: 2, name: 'Яблуко' }, { id: 1, name: 'Банан' }] },
  { id: 2, title: 'b', status: 'todo', tags: [{ id: 1, name: 'Банан' }] },
  { id: 3, title: 'c', status: 'todo', tags: [] },
  { id: 4, title: 'd', status: 'todo', tags: [{ id: 3, name: 'Абрикос' }] },
 ]
 assert.deepEqual(rows.filter(r => matchesFilters(r, { tags: [1, 2] })).map(r => r.id), [1, 2])
 assert.deepEqual(rows.filter(r => matchesFilters(r, { tags: [1, 2], tags_all: true })).map(r => r.id), [1])
 assert.deepEqual(rows.filter(r => matchesFilters(r, { tags: [] })).map(r => r.id), [1, 2, 3, 4])
 const sorted = [...rows].sort(compareRows('tag', 'asc')).map(r => r.id)
 assert.deepEqual(sorted, [4, 2, 1, 3], 'Абрикос, Банан (2 then 1 by the usual tie-break), no tags last')
 assert.equal(new Set(sorted).size, rows.length)
 assert.equal([...rows].sort(compareRows('tag', 'desc')).at(-1).id, 3, 'still last in the other direction')
})

test('РБ-078: the summary counts every row once — statuses, overdue, completion without Cancelled, estimate without Cancelled, own time only, unassigned', () => {
 const rows = [
  { id: 1, status: 'todo', estimated_minutes: 30, actual_minutes: 10, assigned_to_employee_id: 5, overdue: true },
  { id: 2, status: 'completed', estimated_minutes: 60, actual_minutes: 50, assigned_to_employee_id: 5, parent_task_id: 1 },
  { id: 3, status: 'cancelled', estimated_minutes: 90, actual_minutes: 5, assigned_to_employee_id: null },
  { id: 4, status: 'in_progress', estimated_minutes: 15, actual_minutes: 0, assigned_to_employee_id: null },
 ]
 const s = listSummary(rows)
 assert.deepEqual(s.byStatus, { todo: 1, completed: 1, cancelled: 1, in_progress: 1 })
 assert.deepEqual([s.total, s.overdue, s.unassigned, s.estimate, s.actual], [4, 1, 2, 105, 65])
 assert.deepEqual(s.completion, { total: 3, done: 1, percent: 33 })
 assert.deepEqual(listSummary([]).completion, { total: 0, done: 0, percent: 0 })
})

test('РБ-079: Team columns sort both ways with empty values last and a stable tie-break; the section needs server access', () => {
 const rows = [{ id: 1, name: 'Борис', percent: null, department: null, active: 2 }, { id: 2, name: 'Анна', percent: 50, department: { name: 'Б' }, active: 2 }, { id: 3, name: 'Віра', percent: 80, department: { name: 'А' }, active: 1 }]
 assert.deepEqual(sortTeam(rows, 'name').map(r => r.id), [2, 1, 3])
 assert.deepEqual(sortTeam(rows, 'percent', 'desc').map(r => r.id), [3, 2, 1])
 assert.deepEqual(sortTeam(rows, 'percent', 'asc').map(r => r.id), [2, 3, 1])
 assert.deepEqual(sortTeam(rows, 'department').map(r => r.id), [3, 2, 1])
 assert.deepEqual(sortTeam(rows, 'active', 'desc').map(r => r.id), [2, 1, 3])
 assert.ok(!availableSections(['tasks.access']).some(s => s.id === 'team'))
 assert.ok(availableSections(['tasks.access'], { team: 'subordinates' }).some(s => s.id === 'team'))
 assert.equal(resolveScreen('team', ['tasks.access']), 'active_sprint'); assert.equal(resolveScreen('team', ['tasks.access'], { team: 'all' }), 'team')
})

test('РБ-075 / РБ-082: canonical task link (only ?task=), strict address parameters, drill-down and history addresses; clipboard outcome reported', async () => {
 const loc = { origin: 'https://app.example.invalid', pathname: '/robota/', search: '?view=tasks&assignee=5&token=x', hash: '' }
 assert.equal(taskUrl(226, loc), 'https://app.example.invalid/robota/?task=226', 'no filters, tokens or other state in the link')
 assert.deepEqual(drillFromSearch('?view=tasks&assignee=5&sprint=12'), { assignee: 5, sprint: 12 })
 assert.equal(drillFromSearch('?assignee=5;drop&sprint=x'), null)
 assert.equal(urlFor({ screen: 'tasks', task: 228 }, { pathname: '/robota/', search: '?view=active_sprint&task=226&assignee=5', hash: '' }), '/robota/?view=tasks&task=228')
 assert.equal(urlFor({ screen: 'active_sprint', task: null }, { pathname: '/', search: '?view=tasks&task=1', hash: '' }), '/')
 assert.equal(urlFor({ screen: 'tasks', drill: { assignee: 5, sprint: 3 } }, { pathname: '/', search: '', hash: '' }), '/?view=tasks&assignee=5&sprint=3')
 assert.equal(isWorkView('?view=team'), true); assert.equal(isWorkView('?view=orders'), false); assert.equal(isWorkView('?view=https://evil'), false)
 assert.equal(await copyText('x', { clipboard: { writeText: async () => { throw new Error('denied') } } }), false)
 assert.equal(await copyText('x', {}), false)
 assert.equal(await copyText('x', { clipboard: { writeText: async () => undefined } }), true)
})

test('РБ-081: the 11 types with their defaults; РБ-077: duplicate offers tags (on by default)', () => {
 assert.deepEqual(NOTIFICATION_TYPES.map(([t]) => t), ['comment_added', 'comment_reply', 'assigned', 'participant_added', 'status_changed', 'completed_reopened', 'deadline_changed', 'deadline_tomorrow', 'overdue', 'progress_changed', 'task_deleted'])
 assert.deepEqual(NOTIFICATION_TYPES.filter(([t]) => defaultMode(t) !== 'normal').map(([t]) => t), ['progress_changed'])
 assert.ok(DUPLICATE_OPTIONS.some(([k]) => k === 'tags'))
 assert.deepEqual(TYPES, ['regular', 'recurring', 'process'])
})
