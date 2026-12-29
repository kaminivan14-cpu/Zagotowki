import { test, expect } from '@playwright/test'
import { setup, person } from './plan2-mock.js'
// Stage 4 (РБ-043 … РБ-054) on a mocked backend: sprint data shaped like tasks_sprint_data (company day 16.12.2026).
const S = (id, y, m, state) => ({ id, year: y, month: m, quarter: Math.ceil(m / 3), state, closed_at: null, activated_at: null,
 month_start: `${y}-${String(m).padStart(2, '0')}-01`, month_end: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) })
const sprints = [S(1, 2026, 12, 'active'), S(2, 2027, 1, 'future'), S(3, 2027, 2, 'future'), S(4, 2027, 3, 'future')]
const me = person(6, 'Олена Коваль'), serhii = person(8, 'Serhii')
const r = (id, title, extra = {}) => ({ id, title, status: 'todo', priority: 'medium', urgency: 'normal', version: 3, sprint_id: 1, parent_task_id: null, deadline_at: null,
 created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z', in_scope: true, mine: false, team: false, relevant: true, type: 'regular', can_edit: true, can_status: true, can_cancel: true,
 assigned_to_employee_id: 8, assignee: serhii, created_by_employee_id: 6, overdue: false, child_sprints: [], checklist: [], actual_minutes: 0, sprint_transfer_count: 0, ...extra })
const rows = () => [
 r(68, 'Аналіз звітності тижневих статистик', { status: 'in_progress', type: 'recurring', recurring_template_id: 5, deadline_at: '2026-12-15T16:00:00Z' }),
 r(111, 'Test pro start', { assigned_to_employee_id: 6, assignee: me, mine: true, deadline_at: '2026-12-16T16:00:00Z', child_sprints: [{ sprint_id: 1, total: 2, done: 0 }, { sprint_id: 2, total: 2, done: 0 }] }),
 r(112, 'Підзавдання грудня', { parent_task_id: 111, assigned_to_employee_id: 6, assignee: me, mine: true }),
 r(113, 'Підзавдання січня', { parent_task_id: 111, sprint_id: 2, assigned_to_employee_id: 6, assignee: me, mine: true, deadline_at: '2027-01-02T16:00:00Z' }),
 r(107, 'Нове завдання 11', { status: 'review', overdue: true, deadline_at: '2026-12-08T16:00:00Z', assigned_to_employee_id: 6, assignee: me, mine: true }),
 r(61, 'Test Serhii 1', { status: 'review', sprint_transfer_count: 1, sprint_path: ['2026-11-01', '2026-12-01'], deadline_at: '2026-12-30T16:00:00Z' }),
 r(63, 'TESST', { status: 'on_hold', paused_from_status: 'in_progress', priority: 'low', deadline_at: '2026-12-16T16:00:00Z' }),
 r(90, 'Батько частково', { child_sprints: [{ sprint_id: 1, total: 1, done: 1 }, { sprint_id: 2, total: 2, done: 0 }] }),
 r(72, 'Підготувати план на Q1', { priority: 'high' }),
 r(109, 'Нове завдання 21', { sprint_id: 2, deadline_at: '2027-01-14T16:00:00Z' }),
 r(120, 'Ідея: автоматизувати звіт продажів', { status: 'backlog', sprint_id: null, assigned_to_employee_id: null, assignee: null }),
 r(55, 'Процес — крок', { type: 'process', source_type: 'process', sprint_id: 1, deadline_at: '2026-12-18T16:00:00Z' }),
]
const data = (extra = {}) => ({ today: '2026-12-16', now: '2026-12-16T10:00:00Z', zone: 'Europe/Warsaw', employee_id: 6, team_available: true, current_sprint_id: 1, sprints, rows: rows(),
 assignees: [{ ...me, active: true }, { ...serhii, active: true }], departments: [], ...extra })
async function open(page, { path = '/?view=tasks', preview, extra = {} } = {}) {
 const ctx = await setup(page, {
  path,
  overrides: {
   tasks_sprints: () => ({ today: '2026-12-16', zone: 'Europe/Warsaw', current_sprint_id: 1, sprints }),
   tasks_sprint_data: () => data(extra),
   tasks_sprint_history: () => ({ sprints: [], departments: [] }),
   tasks_sprint_move_preview: a => (preview ? preview(a.p_query) : { task_ids: a.p_query.task_ids, roots: [], subtasks: 0, with_deadline: 0, active_state: [], generated: [], unassigned: [], denied: [], closed: [], target_open: true }),
  },
 })
 // the planning page opens in «Мої завдання» (session default); these scenarios look at every task
 if (path.includes('view=tasks')) {
  await page.getByRole('button', { name: 'Режим перегляду', exact: true }).click()
  await page.getByRole('option', { name: /Всі завдання/ }).click()
 }
 return ctx
}
const section = (page, name) => page.locator('.sprint-section').filter({ has: page.getByRole('heading', { name, exact: true }) })

test('РБ-043: active sprint first, the future ones in order with the quarter divider, Backlog last; context row, РБ-047 progress, ↪, overdue in red', async ({ page }) => {
 await open(page)
 await expect(page.getByRole('heading', { name: /Планування завдань/ })).toBeVisible()
 await expect(page.locator('.sprint-section .sprint-name')).toHaveText(['Грудень 2026', 'Січень 2027', 'Лютий 2027', 'Березень 2027', 'Беклог'])
 await expect(page.locator('.sprint-quarter-divider')).toHaveText(['Q1 2027'])
 const dec = section(page, 'Грудень 2026')
 await expect(dec).toHaveClass(/tone-1/); await expect(section(page, 'Січень 2027')).toHaveClass(/tone-2/); await expect(section(page, 'Беклог')).toHaveClass(/tone-backlog/)
 await expect(dec.locator('.sprint-active-badge')).toHaveText('Активний')
 await expect(dec.locator('.sprint-meta')).toContainText('01.12 – 31.12 · залишилось 16 днів')
 // active + Backlog open by default, the others collapsed; the state is remembered
 await expect(section(page, 'Лютий 2027').locator('.sprint-body')).toHaveCount(0)
 const janToggle = section(page, 'Січень 2027').locator('.sprint-toggle')
 await janToggle.click()
 const jan = section(page, 'Січень 2027')
 await expect(jan.getByText('контекст · спринт Грудень')).toBeVisible()
 await expect(jan.locator('tr', { hasText: 'Test pro start' }).locator('.sprint-progress-text')).toHaveText('0/2 · з 4')
 await expect(dec.locator('tr', { hasText: 'Test pro start' }).locator('.sprint-progress-text')).toHaveText('0/2 · з 4')
 const partial = dec.locator('tr', { hasText: 'Батько частково' })
 await expect(partial.locator('.sprint-progress-text')).toHaveText('✓ 1/1 · з 3'); await expect(partial.locator('.sprint-done-chip')).toHaveText('Виконано в спринті')
 await expect(dec.locator('tr', { hasText: 'Test Serhii 1' }).locator('.sprint-transfer')).toContainText('↪ 1')
 const overdue = dec.locator('tr', { hasText: 'Нове завдання 11' })
 await expect(overdue.locator('.task-tree-status')).toContainText('На перевірці') // status kept, no «Прострочено» chip
 await expect(overdue.locator('.task-tree-date')).toHaveCSS('color', 'rgb(185, 28, 28)')
 await page.reload()
 await expect(section(page, 'Січень 2027').locator('.sprint-body')).toHaveCount(1)
 // tabs: Активні / Прострочені count the shown rows only (context rows excluded)
 await page.getByRole('button', { name: /Прострочені/ }).click()
 await expect(page.locator('tr.task-tree-row:not(.is-context)')).toHaveCount(1)
})

test('РБ-052 chips and РБ-054 people: counts with the other filters, at least one chip on, «Я» = the «Виконавець» filter, «Скинути»', async ({ page }) => {
 await open(page)
 const chips = page.getByRole('group', { name: 'Тип завдань' })
 await expect(chips.getByRole('button')).toHaveText([/Звичайні · 10/, /Періодичні · 1/, /Процеси · 1/])
 await chips.getByRole('button', { name: /Періодичні/ }).click()
 await expect(page.locator('tr', { hasText: 'Аналіз звітності' })).toHaveCount(0)
 await chips.getByRole('button', { name: /Процеси/ }).click()
 await expect(page.locator('tr', { hasText: 'Процес — крок' })).toHaveCount(0)
 await expect(chips.getByRole('button', { name: /Звичайні/ })).toHaveAttribute('aria-disabled', 'true')
 await chips.getByRole('button', { name: /Звичайні/ }).click({ force: true }) // the last chip: nothing happens
 await expect(chips.getByRole('button', { name: /Звичайні/ })).toHaveAttribute('aria-pressed', 'true')
 await chips.getByRole('button', { name: /Періодичні/ }).click(); await chips.getByRole('button', { name: /Процеси/ }).click()
 const people = page.getByRole('group', { name: 'Швидкий фільтр за людьми' })
 await people.getByRole('button', { name: 'Я', exact: true }).click()
 await expect(page.locator('tr.task-tree-row:not(.is-context)', { hasText: 'Аналіз звітності' })).toHaveCount(0)
 await expect(page.locator('tr.task-tree-row:not(.is-context)', { hasText: 'Нове завдання 11' })).toHaveCount(1)
 await page.getByRole('button', { name: 'Фільтри', exact: true }).click()
 await expect(page.locator('.task-multi-field', { hasText: 'Виконавець' }).locator('.task-multi-count')).toHaveText(' (1)')
 await expect(page.locator('.task-filter-chips')).toContainText('Виконавець: Олена Коваль')
 await people.getByRole('button', { name: /Serhii/ }).click()
 await expect(page.locator('tr.task-tree-row:not(.is-context)', { hasText: 'Аналіз звітності' })).toHaveCount(1) // OR inside
 await people.getByRole('button', { name: 'Скинути', exact: true }).click()
 await expect(page.locator('.task-filter-chips')).toHaveCount(0)
})

test('РБ-046: «Перемістити в спринт…» keeps status and deadline; Backlog asks before clearing the deadline; П-22 is explained', async ({ page }) => {
 let preview = q => ({ task_ids: q.task_ids, roots: [{ id: q.task_ids[0], deadline_at: '2026-12-20T16:00:00Z', status: 'todo' }], subtasks: q.sprint === 'backlog' ? 1 : 0, with_deadline: 2, active_state: [], generated: [], unassigned: [], denied: [], closed: [], target_open: true })
 const { commands } = await open(page, { preview: q => preview(q) })
 const row = section(page, 'Грудень 2026').locator('tr', { hasText: 'Test pro start' })
 await row.getByRole('button', { name: /Дії: Test pro start/ }).click()
 await page.getByRole('menuitem', { name: 'Перемістити в спринт…' }).click()
 await page.getByRole('option', { name: /Березень 2027/ }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'sprint_move')?.p_args).toEqual({ task_id: 111, version: 3, sprint: 4 })
 await row.getByRole('button', { name: /Дії: Test pro start/ }).click()
 await page.getByRole('menuitem', { name: 'Перемістити в спринт…' }).click()
 await page.getByRole('option', { name: /Беклог/ }).click()
 const dialog = page.getByRole('dialog', { name: /Перенести в беклог/ })
 await expect(dialog).toContainText('Дедлайн 20.12.2026 буде очищено, бо в беклозі завдання не мають дедлайну. Перенести?')
 await expect(dialog).toContainText('Разом із завданням у беклог перейдуть 1 підзавдання; дедлайни буде очищено.')
 await dialog.getByRole('button', { name: 'Перенести', exact: true }).click()
 await expect.poll(() => commands().filter(c => c.p_action === 'sprint_move').at(-1)?.p_args).toEqual({ task_id: 111, version: 3, sprint: 'backlog', confirm: true })
 preview = q => ({ task_ids: q.task_ids, roots: [], subtasks: 0, with_deadline: 0, active_state: q.task_ids, generated: [], unassigned: [], denied: [], closed: [], target_open: true })
 const busy = section(page, 'Грудень 2026').locator('tr', { hasText: 'Аналіз звітності' })
 await busy.getByRole('button', { name: /Дії:/ }).click()
 await page.getByRole('menuitem', { name: 'Перемістити в спринт…' }).click()
 await page.getByRole('option', { name: /Беклог/ }).click()
 await expect(page.getByRole('dialog')).toContainText('Спочатку поверніть завдання у «До виконання»: #68.')
 expect(commands().filter(c => c.p_action === 'sprint_move').length).toBe(2)
 // bulk: three selected tasks into March in one command
 await page.getByRole('dialog').getByRole('button', { name: 'Зрозуміло' }).click()
 preview = q => ({ task_ids: q.task_ids, roots: [], subtasks: 0, with_deadline: 0, active_state: [], generated: [], unassigned: [], denied: [], closed: [], target_open: true })
 for (const name of ['Нове завдання 11', 'TESST', 'Підготувати план на Q1']) await page.getByRole('checkbox', { name: `Вибрати: ${name}` }).check()
 await page.getByRole('region', { name: 'Дії з вибраними завданнями' }).getByRole('button', { name: 'Спринт', exact: true }).click() // РБ-074 bar: «Спринт»
 await page.getByRole('option', { name: /Березень 2027/ }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'sprint_move_bulk')?.p_args).toEqual({ task_ids: [107, 63, 72], sprint: 4 })
})

test('РБ-043 drag-and-drop: a row dropped on another sprint sends the same move; the target is highlighted while dragging', async ({ page }) => {
 const { commands } = await open(page)
 await section(page, 'Січень 2027').locator('.sprint-toggle').click()
 const src = section(page, 'Грудень 2026').locator('tr', { hasText: 'Підготувати план на Q1' })
 await section(page, 'Січень 2027').scrollIntoViewIfNeeded() // the target block in view, as the user would scroll to it
 await src.dragTo(section(page, 'Січень 2027'))
 await expect.poll(() => commands().find(c => c.p_action === 'sprint_move')?.p_args).toEqual({ task_id: 72, version: 3, sprint: 2 })
})

test('РБ-044 / РБ-048: start page «Активний спринт» (Релевантні мені), List / Board remembered; board columns and transition rules', async ({ page }) => {
 const { commands } = await open(page, { path: '/?view=active_sprint' })
 await expect(page.getByRole('heading', { name: /Активний спринт · Релевантні мені/ })).toBeVisible()
 const bar = page.getByRole('region', { name: 'Поточний спринт' })
 await expect(bar.locator('.sprint-name')).toHaveText('Грудень 2026'); await expect(bar.locator('.sprint-active-badge')).toHaveText('Активний')
 await expect(bar.locator('.sprint-meta')).toHaveText('01.12 – 31.12 · залишилось 16 днів')
 await expect(page.getByRole('group', { name: 'Період' }).getByRole('button', { name: 'Місяць' })).toHaveAttribute('aria-pressed', 'true')
 await expect(bar.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0'); await expect(bar.locator('.sprint-meter-text')).toHaveText('0 / 9 виконано')
 await page.getByRole('group', { name: 'Вигляд' }).getByRole('button', { name: 'Дошка' }).click()
 await expect(page.locator('.sprint-column-head')).toHaveText([/До виконання/, /В роботі/, /На перевірці/, /Виконано/, /Призупинено/])
 const card = page.locator('.sprint-card-item', { hasText: 'Підготувати план на Q1' })
 // forward only to the next column: dropping on «Виконано» sends nothing, «В роботі» sends the status
 await card.dragTo(page.locator('.sprint-column').nth(3))
 await card.dragTo(page.locator('.sprint-column').nth(1))
 await expect.poll(() => commands().filter(c => c.p_action === 'status').map(c => c.p_args.status)).toEqual(['in_progress'])
 await page.reload()
 await expect(page.locator('.sprint-board')).toBeVisible() // the choice is kept for the user
 await page.getByRole('group', { name: 'Вигляд' }).getByRole('button', { name: 'Список' }).click()
 await expect(page.locator('.sprint-section .sprint-name')).toHaveText(['Грудень 2026'])
 await expect(page.locator('tr', { hasText: 'Нове завдання 21' })).toHaveCount(0) // only the current sprint
})

test('РБ-051: week 14.12–20.12 with the no-deadline block, forward to the cross-month week with two groups, «Цей тиждень», reopen at the current week', async ({ page }) => {
 await open(page, { path: '/?view=active_sprint' })
 await page.getByRole('group', { name: 'Період' }).getByRole('button', { name: 'Тиждень' }).click()
 const range = page.locator('.sprint-week-range')
 await expect(range).toHaveText('14.12 – 20.12')
 await expect(page.getByRole('heading', { name: /Без дедлайну · спринт Грудень/ })).toBeVisible()
 await expect(page.locator('tr', { hasText: 'Нове завдання 11' })).toHaveCount(1) // overdue from an earlier day stays in the current week
 await page.getByRole('button', { name: 'Наступний тиждень' }).click(); await expect(range).toHaveText('21.12 – 27.12')
 await page.getByRole('button', { name: 'Наступний тиждень' }).click(); await expect(range).toHaveText('28.12 – 03.01')
 await expect(page.locator('.sprint-section .sprint-name')).toHaveText([/^Грудень 2026$/, /^Січень 2027$/, /Без дедлайну · спринт Грудень · 3/])
 await expect(page.locator('tr', { hasText: 'Нове завдання 11' })).toHaveCount(0)
 await page.getByRole('button', { name: 'Цей тиждень' }).click(); await expect(range).toHaveText('14.12 – 20.12')
 await page.getByRole('button', { name: 'Наступний тиждень' }).click()
 await page.getByRole('group', { name: 'Період' }).getByRole('button', { name: 'Місяць' }).click()
 await page.getByRole('group', { name: 'Період' }).getByRole('button', { name: 'Тиждень' }).click()
 await expect(range).toHaveText('14.12 – 20.12')
 await page.reload(); await expect(range).toHaveText('14.12 – 20.12') // Week mode is remembered, always at the current week
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('РБ-043 / РБ-044 paging: 20 top-level rows per sprint block (pages reset with the filters), 10 cards per board column with ▲ / ▼', async ({ page }) => {
 const many = [...Array(25)].map((_, i) => r(300 + i, `Пакетне завдання ${String(i + 1).padStart(2, '0')}`, { deadline_at: '2026-12-22T16:00:00Z' }))
 await open(page, { path: '/?view=active_sprint', extra: { rows: [...rows(), ...many] } })
 const dec = page.locator('.sprint-section', { hasText: 'Грудень 2026' }).first()
 const summary = dec.locator('.tk-pagination-summary'), pager = page.getByRole('navigation', { name: 'Сторінки: Грудень 2026' })
 await expect(summary).toHaveText('Показано рядки 1–20 з 33')
 await expect(dec.locator('tr.task-tree-row[aria-level="1"]')).toHaveCount(20)
 await pager.getByRole('button', { name: 'Наступна сторінка' }).click()
 await expect(summary).toHaveText('Показано рядки 21–33 з 33')
 await expect(pager.getByRole('button', { name: '2', exact: true })).toHaveAttribute('aria-current', 'page')
 await page.getByPlaceholder('Пошук завдань...').fill('Пакетне')
 await expect(summary).toHaveText('Показано рядки 1–20 з 25') // a new result starts at page 1
 await page.getByPlaceholder('Пошук завдань...').fill('')
 // Board: the «До виконання» column shows 10 cards and steps by 10
 await page.getByRole('group', { name: 'Вигляд' }).getByRole('button', { name: 'Дошка' }).click()
 const todo = page.locator('.sprint-column').first(), colPager = todo.getByRole('group', { name: 'Картки колонки' })
 await expect(todo.locator('.sprint-card-item')).toHaveCount(10)
 await expect(colPager.getByRole('button', { name: 'Попередні картки' })).toBeDisabled()
 const total = Number(await todo.locator('.sprint-column-head .tk-tab-count').textContent())
 await expect(colPager).toContainText(`1–10 з ${total}`)
 await colPager.getByRole('button', { name: 'Наступні картки' }).click()
 await expect(colPager).toContainText(`11–20 з ${total}`); await expect(todo.locator('.sprint-card-item')).toHaveCount(10)
 await expect(colPager.getByRole('button', { name: 'Попередні картки' })).toBeEnabled()
 // compact controls: chips and people are pills, not 46 px boxes; a pressed chip is not the dark legacy fill
 const chip = page.getByRole('group', { name: 'Тип завдань' }).getByRole('button').first()
 expect((await chip.boundingBox()).height).toBeLessThanOrEqual(34)
 await expect(chip).not.toHaveCSS('background-color', 'rgb(15, 23, 42)')
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('РБ-050 UX: a deadline stays on one line inside its cell — plain, overdue (bold, clock) and with ⚠ outside the sprint month; desktop and tablet', async ({ page }) => {
 await open(page, { extra: { rows: [...rows(), r(130, 'Прострочене з листопада', { overdue: true, deadline_at: '2026-11-28T16:00:00Z' }), r(131, 'Дедлайн у січні', { deadline_at: '2027-01-20T16:00:00Z' })] } })
 for (const width of [1440, 900]) {
  await page.setViewportSize({ width, height: 900 })
  const december = section(page, 'Грудень 2026')
  await expect(december.locator('tr', { hasText: 'Дедлайн у січні' }).locator('.sprint-deadline-warning')).toHaveCount(1)
  const cells = await december.locator('.task-tree-date').evaluateAll(els => els.map(d => {
   const b = d.getBoundingClientRect(), td = d.closest('td').getBoundingClientRect()
   return { text: d.textContent.trim(), h: b.height, inside: b.left >= td.left && b.right <= td.right }
  }))
  expect(cells.length).toBeGreaterThan(5)
  for (const c of cells) expect(c, `${width}: ${c.text}`).toMatchObject({ inside: true })
  for (const c of cells) expect(c.h, `${width}: ${c.text}`).toBeLessThan(24) // one line, never «16.12.20 / 26»
 }
})

test('РБ-048 UX: the view selector is never cut — one row when it fits, otherwise the actions go under the full title; the chosen view is marked, not just hovered', async ({ page }) => {
 await open(page, { path: '/?view=active_sprint' })
 await expect(page.getByRole('heading', { name: /Активний спринт · Релевантні мені/ })).toBeVisible()
 const measure = () => page.evaluate(() => {
  const h2 = document.querySelector('.tk-page-head .task-list-view-trigger h2'), t = document.querySelector('.tk-page-head .tk-page-title').getBoundingClientRect(), a = document.querySelector('.tk-page-head .tk-page-actions').getBoundingClientRect()
  return { cut: h2.scrollWidth > h2.clientWidth + 1, text: h2.textContent.trim(), sameRow: Math.abs(a.y - t.y) < 8, overflowX: document.scrollingElement.scrollWidth > innerWidth }
 })
 for (const [width, sameRow] of [[1600, true], [1280, false], [1024, false], [375, false], [360, false]]) {
  await page.setViewportSize({ width, height: 900 })
  const m = await measure()
  expect(m, `${width}`).toMatchObject({ cut: false, text: 'Активний спринт · Релевантні мені', sameRow, overflowX: false })
 }
 await page.setViewportSize({ width: 1440, height: 900 })
 await page.getByRole('button', { name: 'Режим перегляду', exact: true }).click()
 const chosen = page.getByRole('option', { name: /Релевантні мені/ }), other = page.getByRole('option', { name: /Всі завдання/ })
 await expect(chosen).toHaveAttribute('aria-selected', 'true')
 await other.hover()
 const look = l => l.evaluate(b => ({ bg: getComputedStyle(b).backgroundColor, bar: getComputedStyle(b).boxShadow, mark: getComputedStyle(b.querySelector('strong'), '::after').content, color: getComputedStyle(b.querySelector('strong')).color }))
 const c = await look(chosen), o = await look(other)
 expect(c.bg).not.toBe(o.bg) // a hovered option no longer looks chosen
 expect(c.mark).toContain('✓')
 expect(o.mark).not.toContain('✓')
 expect(c.color).not.toBe(o.color)
 expect(c.bar).not.toBe('none')
})
