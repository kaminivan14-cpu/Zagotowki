import test from 'node:test'
import assert from 'node:assert/strict'
import { formatMinutes, parseDuration, clock, ESTIMATE_PRESETS, DEFAULT_ESTIMATE, formatSeconds } from '../src/tasks/duration.js'
import { parseMarkdown, parseInline, editorHtml, safeUrl, domToMarkdown, escapeText, markdownToPlain, plainText } from '../src/tasks/richText.js'
import { weekView, plannedPast, matchesFilters, compareRows, rowDepartmentIds } from '../src/tasks/sprints.js'
import { fileProblem, namedScreenshot, ATTACHMENT_LIMIT } from '../src/tasks/attachmentRules.js'
import { parseManual, instantToLocal, TIME_STEPS, QUICK_TIMES } from '../src/tasks/dateTimePicker.js'
import { copyTitle, DUPLICATE_OPTIONS } from '../src/tasks/duplicate.js'
import { setRoleDirectory, activeCustomRoles } from '../src/tasks/admin/roleRegistry.js'
import { roleName } from '../src/tasks/admin/labels.js'
import { creatableRoles, roleNeedsLocation } from '../src/auth/employeeCreate.js'
import { elapsedNow, LONG_RUN_SECONDS } from '../src/tasks/timerState.js'
import { DEPARTMENT_COLORS } from '../src/tasks/departments.js'
import { activeFilters, filterKeys } from '../src/tasks/taskFilters.js'

// Stage 5 (РБ-055 … РБ-070) — pure client modules. Company time zone Europe/Warsaw.
const zone = 'Europe/Warsaw'

test('РБ-059: presets 15 хв … 8 год, default 30 хв, display below / above one hour', () => {
 assert.deepEqual(ESTIMATE_PRESETS, [15, 30, 45, 60, 90, 120, 180, 240, 360, 480])
 assert.equal(DEFAULT_ESTIMATE, 30)
 assert.deepEqual([15, 45, 60, 90, 150, 480].map(formatMinutes), ['15 хв', '45 хв', '1 год', '1 год 30 хв', '2 год 30 хв', '8 год'])
 assert.equal(formatMinutes(null), 'Час не оцінено')
})

test('РБ-070: «1h 30m» and the Ukrainian / Polish spellings parse to minutes; junk is refused', () => {
 const ok = { '1h 30m': 90, '1 год 30 хв': 90, '1г 30хв': 90, '1:30': 90, '1,5 год': 90, '90': 90, '2h': 120, '45m': 45, '8 godz': 480, '2 год 5 хв': 125 }
 for (const [text, minutes] of Object.entries(ok)) assert.equal(parseDuration(text), minutes, text)
 for (const bad of ['', 'abc', '1h foo', 'h1', '30 sec']) assert.equal(parseDuration(bad), null, bad)
 assert.equal(clock(3754), '01:02:34'); assert.equal(clock(36 * 3600 + 5), '36:00:05')
 assert.equal(formatSeconds(30), '< 1 хв'); assert.equal(formatSeconds(5400), '1 год 30 хв')
})

test('РБ-065: Markdown subset — blocks, inline marks, escaping, only safe links', () => {
 const blocks = parseMarkdown('### Заголовок\n\n**Жирний** _курсив_ ~~закреслений~~ `код`\n\n- один\n- два\n\n1. перший\n2. другий\n\n> цитата\n\n```\nx < 1\n```')
 assert.deepEqual(blocks.map(b => b.type), ['h', 'p', 'ul', 'ol', 'quote', 'code'])
 assert.deepEqual(blocks[1].c.map(n => n.t), ['b', 'text', 'i', 'text', 's', 'text', 'code'])
 assert.equal(blocks[5].v, 'x < 1')
 assert.equal(safeUrl('javascript:alert(1)'), null); assert.equal(safeUrl('data:text/html,x'), null); assert.equal(safeUrl('https://a.example/x'), 'https://a.example/x')
 assert.equal(safeUrl('attachment:3f2a1c4e-1111-4222-8333-444455556666'), 'attachment:3f2a1c4e-1111-4222-8333-444455556666')
 const link = parseInline('[x](javascript:alert(1)) [y](https://example.com)')
 assert.equal(link[0].t, 'span', 'unsafe link becomes plain text'); assert.equal(link[2].t, 'a')
 assert.deepEqual(parseInline('\\*не жирний\\*').map(n => n.t), ['text'])
 // the editor HTML is built only from the parsed tree: typed HTML stays text
 assert.ok(!editorHtml('<script>alert(1)</script>', 'markdown').includes('<script>'))
 assert.ok(!editorHtml('<img src=x onerror=alert(1)>', 'plain').includes('<img'))
 assert.equal(editorHtml('a\nb', 'plain'), '<p>a</p><p>b</p>', 'legacy text: one paragraph per line, no interpretation')
 assert.equal(escapeText('- не список\n# ні'), '\\- не список\n\\# ні')
 assert.equal(markdownToPlain('**a**\n\n- b\n- c'), 'a\n\n• b\n• c')
 assert.equal(plainText('**Привіт** світ'), 'Привіт світ')
})

// a tiny DOM stand-in for the editor serializer
const el = (tagName, children = [], attrs = {}) => ({ nodeType: 1, tagName, childNodes: children, children: children.filter(c => c.nodeType === 1), getAttribute: k => attrs[k] ?? null, style: attrs.style || {}, get textContent() { return children.map(c => c.nodeType === 3 ? c.nodeValue : c.textContent).join('') } })
const txt = v => ({ nodeType: 3, nodeValue: v })
test('РБ-065: editor DOM → Markdown keeps formatting, drops unsafe links, escapes typed markers', () => {
 const root = el('DIV', [
  el('H3', [txt('План')]),
  el('P', [el('STRONG', [txt('Жирний')]), txt(' і '), el('EM', [txt('курсив')]), txt(' '), el('S', [txt('старе')])]),
  el('UL', [el('LI', [txt('один')]), el('LI', [txt('два')])]),
  el('OL', [el('LI', [txt('перший')])]),
  el('BLOCKQUOTE', [el('P', [txt('цитата')])]),
  el('PRE', [txt('a * b')]),
  el('P', [el('A', [txt('сайт')], { href: 'https://example.com' }), txt(' '), el('A', [txt('погано')], { href: 'javascript:x' })]),
  el('P', [txt('2 * 3 = 6 _ok_')]),
 ])
 assert.equal(domToMarkdown(root), '### План\n\n**Жирний** і _курсив_ ~~старе~~\n\n- один\n- два\n\n1. перший\n\n> цитата\n\n```\na * b\n```\n\n[сайт](https://example.com) погано\n\n2 \\* 3 = 6 \\_ok\\_')
 // round trip: the serialized text renders the same blocks again
 assert.deepEqual(parseMarkdown(domToMarkdown(root)).map(b => b.type), ['h', 'p', 'ul', 'ol', 'quote', 'code', 'p', 'p'])
})

test('РБ-064 / П-27: the week follows the planned date, else the deadline; overdue stays deadline-based; a past planned date is yellow', () => {
 const sprints = [{ id: 1, state: 'active', month_start: '2027-01-01', month_end: '2027-01-31' }, { id: 2, state: 'future', month_start: '2027-02-01', month_end: '2027-02-28' }]
 const rows = [
  { id: 1, sprint_id: 1, status: 'todo', deadline_at: '2027-01-15T16:00:00Z', planned_for_date: '2027-01-07' }, // ABC: deadline 15.01, planned Thursday 07.01
  { id: 2, sprint_id: 1, status: 'todo', deadline_at: '2027-01-08T16:00:00Z' },
  { id: 3, sprint_id: 1, status: 'todo', deadline_at: null },
  { id: 4, sprint_id: 1, status: 'todo', deadline_at: null, planned_for_date: '2027-01-05' },
 ]
 const wk = weekView(rows, { sprints, currentSprintId: 1, week: '2027-01-04', today: '2027-01-04', zone })
 assert.deepEqual(wk.groups[0].rows.map(r => r.id).sort(), [1, 2, 4])
 assert.deepEqual(wk.noDeadline[0].rows.map(r => r.id), [3])
 const next = weekView(rows, { sprints, currentSprintId: 1, week: '2027-01-11', today: '2027-01-04', zone })
 assert.deepEqual(next.groups[0].rows.map(r => r.id), [], 'the ABC task is no longer in the deadline week')
 const now = Date.parse('2027-01-08T10:00:00Z')
 assert.equal(plannedPast(rows[0], zone, now), true); assert.equal(plannedPast({ ...rows[0], status: 'completed' }, zone, now), false)
 assert.equal(plannedPast({ ...rows[0], planned_for_date: '2027-01-08' }, zone, now), false, 'a date-only plan expires at the end of its day')
 assert.equal(plannedPast({ ...rows[0], planned_for_date: '2027-01-08', planned_for_time: '09:00:00' }, zone, now), true, '09:00 Warsaw < 11:00 Warsaw')
 const sorted = [...rows].sort(compareRows('planned', 'asc')).map(r => r.id)
 assert.deepEqual(sorted.slice(0, 2), [4, 1], 'planned order, empty last')
})

test('РБ-062: department / participant filters match any of several values; «Не вказано» matches none', () => {
 const row = { id: 1, title: 'x', status: 'todo', departments: [{ id: 901 }, { id: 902 }], participants: [{ id: 5 }, { id: 8 }] }
 assert.deepEqual(rowDepartmentIds(row), [901, 902]); assert.deepEqual(rowDepartmentIds({ task_department_id: 7 }), [7])
 assert.ok(matchesFilters(row, { departments: [902] }, zone)); assert.ok(!matchesFilters(row, { departments: [903] }, zone))
 assert.ok(matchesFilters(row, { participants: [8] }, zone)); assert.ok(!matchesFilters(row, { participants: ['none'] }, zone))
 assert.ok(matchesFilters({ ...row, departments: [], participants: [] }, { departments: ['none'], participants: ['none'] }, zone))
 assert.ok(filterKeys.includes('participants'))
 assert.deepEqual(activeFilters({ participants: [8] }, { participants: [{ id: 8, name: 'Олена' }] }).map(c => c.label), ['Учасник: Олена'])
})

test('РБ-066: one 5 MB limit (exact boundary), allowed types with matching names; screenshots get a name', () => {
 assert.equal(ATTACHMENT_LIMIT, 5 * 1024 * 1024)
 const f = (size, type = 'application/pdf', name = 'a.pdf') => ({ size, type, name })
 assert.equal(fileProblem(f(ATTACHMENT_LIMIT)), null)
 assert.equal(fileProblem(f(ATTACHMENT_LIMIT + 1)), 'too_large')
 assert.equal(fileProblem(f(6 * 1048576)), 'too_large')
 assert.equal(fileProblem(f(0)), 'empty')
 assert.equal(fileProblem(f(100, 'application/x-msdownload', 'a.exe')), 'type')
 assert.equal(fileProblem(f(100, 'application/pdf', 'a.exe')), 'type', 'the name must match the type')
 const shot = namedScreenshot({ name: 'image.png', type: 'image/png', size: 10 }, new Date(2026, 11, 24, 9, 5, 7))
 assert.equal(shot.name, 'screenshot-20261224-090507.png')
})

test('РБ-058: «calendar + time» — 15-minute steps with 23:59, manual entry, the company time zone', () => {
 assert.equal(TIME_STEPS.length, 97); assert.equal(TIME_STEPS[1], '00:15'); assert.equal(TIME_STEPS.at(-1), '23:59')
 assert.deepEqual(QUICK_TIMES, ['09:00', '12:00', '18:00', '23:59'])
 assert.deepEqual(parseManual('24.12.2026 18:30', 2026), { date: '2026-12-24', time: '18:30' })
 assert.deepEqual(parseManual('5.1', 2027), { date: '2027-01-05', time: '' })
 assert.deepEqual(parseManual('2027-01-15 9:05', 2026), { date: '2027-01-15', time: '09:05' })
 assert.equal(parseManual('31.02.2027', 2027), null); assert.equal(parseManual('24.12.2026 25:00', 2026), null)
 assert.deepEqual(instantToLocal('2026-12-31T22:59:00Z', zone), { date: '2026-12-31', time: '23:59' })
 assert.deepEqual(instantToLocal('2027-07-01T21:30:00Z', zone), { date: '2027-07-01', time: '23:30' }, 'summer time')
})

test('РБ-067 / У-066: copy name in the app language; П-29 option set', () => {
 assert.equal(copyTitle('Звіт', 'uk'), 'Звіт (копія)'); assert.equal(copyTitle('Raport', 'pl'), 'Raport (kopia)')
 assert.equal(copyTitle('x'.repeat(300), 'uk').length, 300)
 assert.deepEqual(DUPLICATE_OPTIONS.map(o => o[0]), ['description', 'checklist', 'deadline', 'planned_for', 'assignee', 'participants', 'priority', 'category', 'departments', 'tags', 'estimate', 'attachments', 'subtasks']) // + «Теги» (РБ-077, batch 2)
})

test('РБ-055: roles created in «Доступи» — stored names, offered to owner / administrator, no location needed', () => {
 setRoleDirectory([{ role: 'owner', system: true, active: true }, { role: 'custom-1', name: 'Аналітик', system: false, active: true }, { role: 'custom-2', name: 'Стара', system: false, active: false }])
 assert.equal(roleName('custom-1'), 'Аналітик'); assert.equal(roleName('administrator'), 'Адміністратор')
 assert.deepEqual(activeCustomRoles(), ['custom-1'], 'a deactivated role is never offered')
 assert.ok(creatableRoles({ role: 'administrator' }).includes('custom-1')); assert.ok(!creatableRoles({ role: 'manager' }).includes('custom-1'))
 assert.equal(roleNeedsLocation('custom-1'), false); assert.equal(roleNeedsLocation('crafter'), true)
 setRoleDirectory([])
})

test('РБ-069: the display adds only the seconds since the server answer; a pause stops it; 10-hour reminder', () => {
 const t = { state: 'running', elapsed_seconds: 100 }
 assert.equal(elapsedNow(t, 1_000, 6_500), 105)
 assert.equal(elapsedNow({ ...t, state: 'paused' }, 1_000, 60_000), 100)
 assert.equal(elapsedNow(null, 0, 0), 0)
 assert.equal(LONG_RUN_SECONDS, 36000)
})

test('РБ-057: 12 palette tokens, the same list as the server', () => {
 assert.deepEqual(DEPARTMENT_COLORS, ['slate', 'red', 'orange', 'amber', 'lime', 'green', 'teal', 'cyan', 'blue', 'indigo', 'violet', 'pink'])
})

test('РБ-065 fixes: a line break inside a list item survives save and reload; the editor\'s zero-width caret helpers are never saved', () => {
 const root = el('DIV', [
  el('OL', [el('LI', [txt('перший'), el('BR'), txt('друга лінія')]), el('LI', [txt('другий')]), el('LI', [el('BR')])]),
  el('UL', [el('LI', [txt('пункт'), el('BR'), txt('- не маркер')])]),
  el('P', [el('STRONG', [txt('жирний')]), txt('​ далі')]),
 ])
 const md = domToMarkdown(root)
 assert.equal(md, '1. перший\n   друга лінія\n2. другий\n\n- пункт\n  \\- не маркер\n\n**жирний** далі', 'empty items dropped, continuation indented, a marker-like line escaped')
 assert.ok(!md.includes('​'))
 const blocks = parseMarkdown(md)
 assert.deepEqual(blocks.map(b => [b.type, b.items?.length ?? 0]), [['ol', 2], ['ul', 1], ['p', 0]])
 assert.deepEqual(blocks[0].items[0], [{ t: 'text', v: 'перший' }, { t: 'br' }, { t: 'text', v: 'друга лінія' }])
 assert.equal(blocks[1].items[0].at(-1).v, '- не маркер')
 // a list that switches type is still two lists (an unindented marker is never a continuation)
 assert.deepEqual(parseMarkdown('- a\n1. b').map(b => b.type), ['ul', 'ol'])
})
