import { test, expect } from '@playwright/test'
import { setup, person, row } from './plan2-mock.js'
// Stage 3 UI (screens/prompt3_1.md, РБ-030 … РБ-041) on the mocked backend (no network; the server rules are covered by
// tests/stage3-*.test.mjs and the UAT checks). Rows carry the Stage 3 fields (can_status / can_cancel, parent_ref, …).
const list = (items, extra = {}) => ({ items, total: items.filter(t => !t.tree_parent_id).length, matching: items.length, page: 1, page_size: 10, counts: { all: items.length, active: items.length, completed: 0, overdue: 0 }, views: { my: items.length, team: 0, relevant: items.length, all: items.length }, show_closed: false, team_available: false, assignees: [], departments: [], ...extra })
const s3 = (id, title, extra = {}) => row(id, title, { status: 'todo', can_status: true, can_cancel: true, task_department: null, ...extra })
const details = (task, extra = {}) => () => ({
 task, assignee: person(6, 'Олена'), creator: person(6, 'Олена'), ancestors: [], children: [], children_hidden: 0, incomplete_children: 0, progress: null, attachments: [], dependencies: [],
 permissions: { edit: true, assign: true, delete: true, attach: true, checklist: true, checklist_toggle: true, status: true, cancel: true },
 checklist: [], events: [], events_total: 0, timer: { running: false, mine: false, sessions: 0, minutes: 0 }, task_department: null, ...extra,
})
const sidebar = page => page.getByRole('navigation', { name: 'Розділи роботи' })

test('РБ-048 / У-042 (Stage 4, changes РБ-041): sidebar order, «Кошик» only in the account menu, old pages resolve to their successors', async ({ page }) => {
 const { calls } = await setup(page, { caps: ['processes.read'], overrides: { tasks_processes: () => ({ templates: [], versions: [], instances: [], positions: [] }), organization_structure: () => null } })
 await expect(sidebar(page).getByRole('button')).toHaveText(['Активний спринт', 'Планування завдань', 'Періодичні завдання', 'Процеси'])
 await expect(page.locator('.work-sidebar').getByRole('button', { name: 'Кошик', exact: true })).toHaveCount(0) // owner decisions 2026-12-10 / 2026-12-16
 for (const name of ['Робота', 'Планування']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)
 for (const [view, section, url] of [['work', 'Активний спринт', /^[^?]*$/], ['planning', 'Планування завдань', /view=tasks/], ['tasks', 'Планування завдань', /view=tasks/], ['orders', 'Активний спринт', /^[^?]*$/]]) {
  await page.goto(`/?view=${view}`)
  await expect(sidebar(page).getByRole('button', { name: section, exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(url)
 }
 await page.goto('/?view=recurring'); await expect(sidebar(page).getByRole('button', { name: 'Періодичні завдання', exact: true })).toHaveAttribute('aria-pressed', 'true')
 await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click(); await page.locator('.work-header').getByRole('button', { name: 'Кошик', exact: true }).click()
 await expect(page.getByRole('heading', { name: 'Кошик' })).toBeVisible(); await expect(page).toHaveURL(/view=trash/)
 expect(calls.some(c => c.name === 'tasks_planning')).toBe(false)
})

test('РБ-040: /robota/ shows only Work (no module selector, no «Модулі»), unknown /robota/* paths normalise; the old address keeps the modules', async ({ page }) => {
 await setup(page, { caps: ['orders.access', 'audit.access'], path: '/robota/orders' })
 await expect(sidebar(page)).toBeVisible()
 await expect(page).toHaveURL(/\/robota\/$/)
 await expect(page.getByRole('button', { name: 'Модулі', exact: true })).toHaveCount(0)
 await expect(page.getByRole('heading', { name: 'Оберіть модуль' })).toHaveCount(0)
 await expect(sidebar(page).getByRole('button', { name: 'Активний спринт', exact: true })).toHaveAttribute('aria-pressed', 'true') // Stage 4 start page (У-053)
 // profile, language, notifications and settings stay available inside Work
 await expect(page.getByRole('banner').getByLabel('Мова', { exact: true })).toBeVisible()
 await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click()
 await expect(page.getByRole('button', { name: 'Налаштування', exact: true })).toBeVisible()
 await expect(page.getByRole('button', { name: 'Вийти', exact: true })).toBeVisible()
 // the multi-module application is unchanged on the old address
 await page.goto('/?entry=old')
 await expect(page.getByRole('heading', { name: 'Оберіть модуль' })).toBeVisible()
})

test('РБ-032: status changes in place in the list; refused steps are disabled with the reason; no «Розпочати» step', async ({ page }) => {
 const rows = [s3(1, 'Підготувати меню', { can_cancel: false })]
 const { commands } = await setup(page, { overrides: { tasks_list: () => list(rows) } })
 await page.getByRole('button', { name: 'Статус: До виконання. Змінити статус', exact: true }).click()
 const menu = page.getByRole('menu', { name: 'Змінити статус' })
 await expect(menu.getByRole('menuitemradio')).toHaveCount(7)
 await expect(menu.getByRole('separator')).toHaveCount(1)
 await expect(menu.getByRole('menuitemradio', { name: /На перевірці/ })).toHaveAttribute('aria-disabled', 'true')
 await expect(menu.getByRole('menuitemradio', { name: /На перевірці/ })).toContainText('Статуси змінюються по черзі')
 await expect(menu.getByRole('menuitemradio', { name: /Скасовано/ })).toContainText('Скасувати може автор, директор або адміністратор.')
 await menu.getByRole('menuitemradio', { name: /В роботі/ }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'status')?.p_args).toEqual({ task_id: 1, version: 3, status: 'in_progress' })
 expect(commands().some(c => ['start_task', 'plan', 'timer_start'].includes(c.p_action))).toBe(false)
})

test('РБ-032: «Призупинено» asks for an optional reason and sends it with the status', async ({ page }) => {
 const { commands } = await setup(page, { overrides: { tasks_list: () => list([s3(1, 'Підготувати меню', { status: 'in_progress' })]) } })
 await page.getByRole('button', { name: /^Статус: В роботі/ }).click()
 await page.getByRole('menu', { name: 'Змінити статус' }).getByRole('menuitemradio', { name: /Призупинено/ }).click()
 const form = page.getByRole('dialog', { name: 'Призупинено' })
 await form.getByLabel('Причина (необов’язково)').fill('Чекаємо постачальника')
 await form.getByRole('button', { name: 'Призупинити', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'status')?.p_args).toEqual({ task_id: 1, version: 3, status: 'on_hold', reason: 'Чекаємо постачальника' })
})

test('РБ-030 / РБ-031: completion asks once (open checklist + no recorded time) without moving the header; Done is sent', async ({ page }) => {
 const task = s3(5, 'Перевірити склад', { status: 'review' })
 const { commands } = await setup(page, { path: '/?task=5', details: details(task, { checklist: [{ id: 1, text: 'A', completed: false }, { id: 2, text: 'B', completed: false }, { id: 3, text: 'C', completed: true }] }) })
 const d = page.getByRole('dialog'); await expect(d.getByRole('heading', { name: /Перевірити склад/ })).toBeVisible()
 const head = d.locator('.task-workspace-head'), before = await head.boundingBox()
 // Stage 5 (РБ-060): no next-step button on the right of the header; the chip under the title changes the status
 await d.locator('.task-workspace-badges').getByRole('button', { name: /Змінити статус/ }).click(); await page.getByRole('menuitemradio', { name: 'Виконано', exact: true }).click()
 const confirm = page.getByRole('dialog', { name: 'Виконано' })
 await expect(confirm).toContainText('У чек-листі 2 невиконаних пунктів. Все одно завершити?')
 await expect(confirm.getByText('Додатковий час не буде записано', { exact: true })).toHaveCount(1)
 expect(await head.boundingBox()).toEqual(before) // the confirmation floats; the header keeps its size
 await expect(page.getByText('Підтверджую, що завдання виконано')).toHaveCount(0)
 await confirm.getByRole('button', { name: 'Завершити', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'status')?.p_args).toEqual({ task_id: 5, version: 3, status: 'completed' })
})

test('РБ-031: a refused completion is explained once, next to the action, with a link to the section and no retry', async ({ page }) => {
 const task = s3(5, 'Батьківське', { status: 'review' })
 await setup(page, { path: '/?task=5', details: details(task, { incomplete_children: 1, timer: { running: false, mine: false, sessions: 2, minutes: 40 } }),
  overrides: { tasks_command: a => (a.p_action === 'status' ? { status: 400, body: { code: 'P0001', message: 'SUBTASKS_INCOMPLETE' } } : { id: 5, version: 4 }) } })
 const d = page.getByRole('dialog').first()
 // Stage 5 (РБ-060): no next-step button on the right of the header; the chip under the title changes the status
 await d.locator('.task-workspace-badges').getByRole('button', { name: /Змінити статус/ }).click(); await page.getByRole('menuitemradio', { name: 'Виконано', exact: true }).click()
 const alert = page.getByRole('alert').filter({ hasText: 'Спочатку завершіть усі безпосередні підзавдання' })
 await expect(alert).toHaveCount(1)
 await expect(page.getByText(/Спочатку завершіть усі безпосередні підзавдання/)).toHaveCount(1) // no duplicate below the modal
 await expect(alert.getByRole('button', { name: 'Повторити' })).toHaveCount(0)
 await expect(page.getByRole('button', { name: 'Повторити дію' })).toHaveCount(0)
 await alert.getByRole('button', { name: 'Перейти до підзавдань', exact: true }).click()
 await expect(alert).toHaveCount(0)
})

test('РБ-031: a technical failure offers «Повторити» and succeeds on retry', async ({ page }) => {
 const task = s3(5, 'Звичайне', { status: 'todo' })
 await setup(page, { path: '/?task=5', details: details(task) })
 let attempts = 0
 await page.route('**/rest/v1/rpc/tasks_command', r => { if (r.request().postDataJSON()?.p_action === 'status' && ++attempts === 1) return r.abort('failed'); return r.fallback() })
 const d = page.getByRole('dialog').first()
 await d.locator('.task-workspace-badges').getByRole('button', { name: /Змінити статус/ }).click(); await page.getByRole('menuitemradio', { name: 'В роботі', exact: true }).click()
 const alert = page.getByRole('alert').filter({ hasText: 'Не вдалося підтвердити дію' })
 await alert.getByRole('button', { name: 'Повторити', exact: true }).click()
 await expect(alert).toHaveCount(0)
 expect(attempts).toBe(2)
})

test('D-106: a subtask\'s status changes inside the task card (same selector, the subtask\'s own id / version); no right → disabled selector', async ({ page }) => {
 const task = s3(5, 'TASK12', { status: 'in_progress' })
 const sub = (id, title, extra = {}) => ({ id, title, status: 'todo', priority: 'medium', deadline_at: '2030-12-18T15:00:00Z', version: 2, parent_task_id: 5, assigned_to_employee_id: 6, created_by_employee_id: 6,
  assignee: person(6, 'Назар'), progress: null, can_status: true, can_cancel: false, paused_from_status: null, source_type: 'manual', recurring_template_id: null, actual_minutes: 0, checklist_open: 0, ...extra })
 for (const width of [1440, 375]) {
  const { commands } = await setup(page, { width, path: '/?task=5', details: details(task, { incomplete_children: 2, progress: { done: 0, total: 2, percent: 0 },
   children: [sub(288, 'Tesr'), sub(289, 'Чуже підзавдання', { can_status: false, version: 7 })] }) })
  const d = page.getByRole('dialog').first(), rows = d.locator('.task-subtask')
  const mine = rows.filter({ hasText: 'Tesr' }), other = rows.filter({ hasText: 'Чуже підзавдання' })
  const trigger = mine.getByRole('button', { name: 'Статус: До виконання. Змінити статус', exact: true })
  await expect(trigger).toBeEnabled()
  // the selector stays inside its row on a phone as well
  const [rb, tb] = [await mine.boundingBox(), await trigger.boundingBox()]
  expect(tb.x >= rb.x && tb.x + tb.width <= rb.x + rb.width + 0.5).toBe(true)
  // no status right on the other subtask: the selector is shown but disabled with the reason
  await expect(other.getByRole('button', { name: /^Статус: До виконання/ })).toBeDisabled()
  await trigger.click()
  const menu = page.getByRole('menu', { name: 'Змінити статус' })
  await expect(menu.getByRole('menuitemradio')).toHaveCount(7)
  await expect(menu.getByRole('menuitemradio', { name: /Скасовано/ })).toContainText('Скасувати може автор, директор або адміністратор.')
  await menu.getByRole('menuitemradio', { name: /В роботі/ }).click()
  await expect.poll(() => commands().find(c => c.p_action === 'status')?.p_args).toEqual({ task_id: 288, version: 2, status: 'in_progress' })
  await page.unrouteAll({ behavior: 'ignoreErrors' })
 }
})

test('D-106: rows from an older server (no status-selector fields) keep the plain status badge', async ({ page }) => {
 const task = s3(5, 'TASK12', { status: 'in_progress' })
 await setup(page, { path: '/?task=5', details: details(task, { children: [{ id: 288, title: 'Tesr', status: 'todo', priority: 'medium', version: 2, parent_task_id: 5, assignee: person(6, 'Назар'), progress: null }] }) })
 const row = page.getByRole('dialog').first().locator('.task-subtask').filter({ hasText: 'Tesr' })
 await expect(row.getByText('До виконання', { exact: true })).toBeVisible()
 await expect(row.getByRole('button', { name: /Змінити статус/ })).toHaveCount(0)
})

test('РБ-035 / РБ-039: parent reference «↑ #89 … (виконано)», process root marker and progress', async ({ page }) => {
 const rows = [
  s3(90, 'Активне підзавдання', { parent_task_id: 89, parent_ref: { id: 89, title: 'sdfsf', status: 'completed' } }),
  s3(271, 'Введення нового меню — 08.12.2026', { source_type: 'process', process_root: 8, progress: { done: 0, total: 5, percent: 0 } }),
 ]
 await setup(page, { overrides: { tasks_list: () => list(rows) } })
 await expect(page.locator('.task-tree-parent-ref')).toHaveText('↑ #89 sdfsf (виконано)')
 const root = page.locator('.task-tree-row', { hasText: 'Введення нового меню' })
 await expect(root.locator('.task-tree-process')).toHaveCount(1)
 await expect(root).toContainText('0/5')
})

test('РБ-033: multi-select assignee / department filters with search, «Не вказано», counts and reset', async ({ page }) => {
 const { calls } = await setup(page, { overrides: { tasks_list: () => list([s3(1, 'Одне')], { assignees: [{ id: 6, name: 'Олена', active: true }, { id: 8, name: 'Іван', active: true }, { id: 9, name: 'Звільнений', active: false }], departments: [{ id: 1, name: 'Маркетинг', archived: false }, { id: 7, name: 'Старий відділ', archived: true }] }) } })
 const lists = () => calls.filter(c => c.name === 'tasks_list').map(c => c.args.p_query)
 await page.getByRole('button', { name: 'Фільтри', exact: true }).click()
 await page.getByRole('button', { name: 'Виконавець', exact: true }).click()
 const panel = page.locator('.task-multi-panel')
 await expect(panel.getByLabel('Звільнений')).toHaveCount(0) // inactive hidden by default …
 await panel.getByRole('searchbox').fill('звіл'); await expect(panel.getByLabel(/Звільнений/)).toHaveCount(1) // … found by search
 await panel.getByRole('searchbox').fill('')
 await panel.getByLabel('Олена', { exact: true }).check(); await panel.getByLabel('Не вказано', { exact: true }).check(); await page.keyboard.press('Escape')
 await expect(page.getByRole('button', { name: 'Виконавець (2)', exact: true })).toBeVisible()
 await page.getByRole('button', { name: 'Відділ', exact: true }).click()
 // Stage 5 (РБ-056): an inactive department is not offered by default, only found by search, marked «(неактивний)»
 await expect(page.locator('.task-multi-panel')).not.toContainText('Старий відділ')
 await page.locator('.task-multi-panel').getByRole('searchbox').fill('стар'); await expect(page.locator('.task-multi-panel')).toContainText('Старий відділ (неактивний)')
 await page.locator('.task-multi-panel').getByRole('searchbox').fill('')
 await page.locator('.task-multi-panel').getByLabel('Маркетинг', { exact: true }).check(); await page.keyboard.press('Escape')
 // Stage 4: the planning page applies the РБ-033 filters to its rows; the chips name the same selection
 await expect(page.locator('.task-filter-chips')).toContainText('Виконавець: Олена, Не вказано'); await expect(page.locator('.task-filter-chips')).toContainText('Відділ: Маркетинг')
 expect(lists().length).toBe(0)
 await page.locator('.task-filter-chips').getByRole('button', { name: 'Скинути фільтри', exact: true }).click()
 await expect(page.locator('.task-filter-chips')).toHaveCount(0)
})

test('РБ-037: Recurring Tasks choose the view from the title like «Завдання» (default «Мої», counters, session memory)', async ({ page }) => {
 const { calls } = await setup(page, { overrides: { tasks_recurring_list: () => ({ items: [], counts: { all: 0, active: 0, inactive: 0 }, views: { my: 2, team: 0, relevant: 3, all: 9 }, team_available: false, assignees: [], departments: [] }) } })
 const views = () => calls.filter(c => c.name === 'tasks_recurring_list').map(c => c.args.p_query.view)
 await sidebar(page).getByRole('button', { name: 'Періодичні завдання', exact: true }).click()
 await expect.poll(() => views().at(-1)).toBe('my')
 await expect(page.getByRole('heading', { name: 'Мої періодичні завдання' })).toBeVisible()
 await page.getByRole('button', { name: 'Режим перегляду', exact: true }).click()
 const options = page.getByRole('listbox', { name: 'Режим перегляду' }).getByRole('option')
 await expect(options).toHaveCount(3) // «Команди» only for people with a team (team_available)
 await expect(options.filter({ hasText: 'Мої періодичні завдання' })).toHaveAttribute('aria-selected', 'true')
 await expect(options.filter({ hasText: 'Всі періодичні завдання' })).toContainText('9')
 await options.filter({ hasText: 'Всі періодичні завдання' }).click()
 await expect.poll(() => views().at(-1)).toBe('all')
 await expect(page.getByRole('heading', { name: 'Всі періодичні завдання' })).toBeVisible()
 await page.reload(); await sidebar(page).getByRole('button', { name: 'Періодичні завдання', exact: true }).click()
 await expect.poll(() => views().at(-1)).toBe('all')
})

for (const width of [375, 768, 1024])
 test(`filter dropdowns stay inside the screen on Tasks and Recurring Tasks (${width})`, async ({ page }) => {
  await setup(page, { width, overrides: { tasks_list: () => list([s3(1, 'Одне')], { assignees: [{ id: 6, name: 'Олена', active: true }], departments: ['HR', 'Виробничий', 'IT', 'Маркетинг', 'Операційний', 'Фінанси', 'Якість'].map((name, i) => ({ id: i + 1, name, archived: false })) }) } })
  await page.setViewportSize({ width, height: 640 }) // short window: the panel has to limit its height
  await page.getByRole('button', { name: 'Фільтри', exact: true }).click()
  // owner review 2026-12-10: as wide as its field, inside the screen, one scrollbar (the option list only)
  const check = async name => {
   const trigger = page.getByRole('button', { name, exact: true })
   await trigger.scrollIntoViewIfNeeded(); await trigger.click()
   const panel = page.locator('.task-multi-panel'), box = await panel.boundingBox(), field = await trigger.boundingBox(), vw = page.viewportSize().width
   expect(box.x, `${name}: left edge`).toBeGreaterThanOrEqual(0)
   expect(box.x + box.width, `${name}: right edge`).toBeLessThanOrEqual(vw)
   expect(box.width, `${name}: not wider than its field (min 220 px)`).toBeLessThanOrEqual(Math.max(field.width, 220) + 1)
   const scroll = await panel.evaluate(el => ({ panel: el.scrollHeight > el.clientHeight + 1, list: el.querySelector('.task-multi-options').getBoundingClientRect().bottom <= el.getBoundingClientRect().bottom + 1 }))
   expect(scroll, `${name}: only the option list scrolls`).toEqual({ panel: false, list: true })
   await page.keyboard.press('Escape')
  }
  for (const name of ['Статус', 'Виконавець', 'Відділ']) await check(name)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  // the same filters on Recurring Tasks (the owner's screenshot: «Відділ», last column)
  await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Періодичні завдання', exact: true }).click()
  await page.getByRole('button', { name: 'Фільтри', exact: true }).click()
  await check('Відділ')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
 })

test('РБ-036: Trash search by name or deletion date; sort by name (А → Я, Я → А) and by deletion date', async ({ page }) => {
 const item = (id, title, at) => ({ id, root_task_id: id + 100, title, subtasks: 0, deleted_at: at, purge_at: '2030-11-01T10:00:00Z', days_left: 20, deleted_by: person(6, 'Олена'), can_restore: true, parent: null })
 await setup(page, { overrides: { tasks_trash: () => ({ all: true, items: [item(1, 'Бета', '2030-10-03T10:00:00Z'), item(2, 'альфа', '2030-10-01T10:00:00Z'), item(3, 'Ґанок', '2030-10-02T10:00:00Z'), item(4, 'Яблуко', '2030-10-04T10:00:00Z')] }) } })
 await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click(); await page.locator('.work-header').getByRole('button', { name: 'Кошик', exact: true }).click()
 const titles = () => page.locator('.task-trash-table tbody .task-crumb-text').allTextContents()
 const head = page.locator('.task-trash-table thead'), sortBy = name => head.getByRole('button', { name, exact: true })
 const header = name => head.locator('th').filter({ has: page.getByRole('button', { name, exact: true }) })
 // default: newest deletion first
 await expect.poll(titles).toEqual(['Яблуко', 'Бета', 'Ґанок', 'альфа'])
 await expect(header('Коли')).toHaveAttribute('aria-sort', 'descending'); await expect(header('Завдання')).toHaveAttribute('aria-sort', 'none')
 // by name: Ukrainian alphabet order, case-insensitive (а, б, ґ, я), then reversed
 await sortBy('Завдання').click()
 await expect.poll(titles).toEqual(['альфа', 'Бета', 'Ґанок', 'Яблуко'])
 await expect(header('Завдання')).toHaveAttribute('aria-sort', 'ascending'); await expect(header('Коли')).toHaveAttribute('aria-sort', 'none')
 await sortBy('Завдання').click()
 await expect.poll(titles).toEqual(['Яблуко', 'Ґанок', 'Бета', 'альфа'])
 await expect(header('Завдання')).toHaveAttribute('aria-sort', 'descending')
 // back to the deletion date: starts newest first, a second click shows the oldest first
 await sortBy('Коли').click()
 await expect.poll(titles).toEqual(['Яблуко', 'Бета', 'Ґанок', 'альфа'])
 await sortBy('Коли').click()
 await expect.poll(titles).toEqual(['альфа', 'Ґанок', 'Бета', 'Яблуко'])
 // the visible sort control next to the search (same as «Завдання»: field + direction) drives the same order
 const field = page.getByRole('combobox', { name: 'Сортування', exact: true }), direction = page.getByRole('button', { name: 'Напрямок сортування', exact: true })
 await expect(field).toHaveValue('deleted'); await expect(direction).toHaveAttribute('title', 'Спочатку старіші') // synced with the header
 await field.selectOption({ label: 'Назва' })
 await expect.poll(titles).toEqual(['альфа', 'Бета', 'Ґанок', 'Яблуко']); await expect(header('Завдання')).toHaveAttribute('aria-sort', 'ascending')
 await expect(direction).toHaveAttribute('title', 'За назвою: А → Я')
 await direction.click()
 await expect.poll(titles).toEqual(['Яблуко', 'Ґанок', 'Бета', 'альфа']); await expect(direction).toHaveAttribute('title', 'За назвою: Я → А')
 await field.selectOption({ label: 'Дата видалення' })
 await expect.poll(titles).toEqual(['Яблуко', 'Бета', 'Ґанок', 'альфа']); await expect(header('Коли')).toHaveAttribute('aria-sort', 'descending')
 await expect(sortBy('Коли')).toHaveClass(/is-active/); await expect(sortBy('Завдання')).not.toHaveClass(/is-active/)
 // search: by name (any case) and by the deletion date as shown in the table
 const search = page.getByPlaceholder('Пошук за назвою або датою…')
 await search.fill('БЕТ'); await expect.poll(titles).toEqual(['Бета'])
 await search.fill('02.10.2030'); await expect.poll(titles).toEqual(['Ґанок'])
 await search.fill('#104'); await expect.poll(titles).toEqual(['Яблуко'])
 await search.fill('немає такого'); await expect(page.getByText('Нічого не знайдено', { exact: true })).toBeVisible()
})

test('РБ-036: delete → «Завдання переміщено в кошик» → «Скасувати» restores the deletion', async ({ page }) => {
 const { commands } = await setup(page, { overrides: {
  tasks_list: () => list([s3(1, 'Корінь')]),
  tasks_delete_preview: () => ({ task_id: 1, version: 3, subtasks: 0, blocked: 0 }),
  tasks_command: a => (a.p_action === 'delete' ? { id: 1, title: 'Корінь', version: 4, deletion_id: 77 } : { id: 1, version: 5 }),
 } })
 await page.getByRole('button', { name: 'Дії: Корінь', exact: true }).click(); await page.getByRole('menuitem', { name: 'Видалити завдання' }).click()
 await page.getByRole('dialog').filter({ hasText: 'Видалити завдання?' }).getByRole('button', { name: 'Видалити', exact: true }).click()
 const toast = page.getByRole('status').filter({ hasText: 'Завдання переміщено в кошик' })
 await expect(toast).toBeVisible(); await expect(toast.getByRole('button', { name: 'Відкрити кошик' })).toBeVisible()
 await toast.getByRole('button', { name: 'Скасувати', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'trash_restore')?.p_args).toEqual({ deletion_id: 77 })
 await expect(toast).toHaveCount(0)
})

test('РБ-034 → РБ-062 (Stage 5): the card shows an inactive department «(неактивний)» and offers only active ones; a change is sent', async ({ page }) => {
 const task = s3(5, 'З відділом', { task_department_id: 7 })
 const { commands } = await setup(page, { path: '/?task=5', details: details(task, { task_department: { id: 7, name: 'Старий відділ', archived: true }, departments: [{ id: 7, name: 'Старий відділ', color: 'red', archived: true }], participants: [] }),
  overrides: { tasks_context: () => ({ employee_id: 6, today: '2030-10-02', capabilities: ['tasks.access', 'tasks.create.self', 'tasks.assign'], categories: [], category_history: [], departments: [{ id: 1, name: 'Маркетинг', active: true }], department_directory: [{ id: 1, name: 'Маркетинг', active: true }, { id: 7, name: 'Старий відділ', active: false }], settings: { company_timezone: 'Europe/Warsaw' } }) } })
 const field = page.getByRole('dialog').locator('#task-prop-department')
 await expect(field.locator('.tk-dept-chip')).toContainText('Старий відділ(неактивний)')
 await field.getByRole('button', { name: 'Змінити відділи' }).click()
 const panel = page.locator('.tk-multi-picker-panel')
 await expect(panel.locator('label')).toHaveText(['Маркетинг'])
 await panel.getByRole('checkbox', { name: 'Маркетинг' }).check()
 await expect.poll(() => commands().find(c => c.p_action === 'set_departments')?.p_args).toEqual({ task_id: 5, version: 3, department_ids: [7, 1] })
})

for (const width of [1024, 375])
 test(`filter options: long names wrap beside their checkbox, rows never overlap (${width})`, async ({ page }) => {
  const cats = ['Закриття місяця', 'Утримання команди', 'Аудити', 'Оновлення меню', 'Ребрендинг', 'Операційні', 'Проєктні', 'Дуже довга назва категорії для перевірки перенесення рядка'].map((name, i) => ({ id: i + 1, name, active: true, parent_id: null }))
  await setup(page, { width, overrides: {
   tasks_context: () => ({ employee_id: 6, today: '2030-10-02', capabilities: ['tasks.access', 'tasks.create.self', 'tasks.assign'], categories: cats, category_history: cats, departments: [], settings: { company_timezone: 'Europe/Warsaw' } }),
   tasks_list: () => list([s3(1, 'Одне')]),
  } })
  await page.setViewportSize({ width, height: 700 })
  await page.getByRole('button', { name: 'Фільтри', exact: true }).click()
  const trigger = page.getByRole('button', { name: 'Категорія', exact: true }); await trigger.scrollIntoViewIfNeeded(); await trigger.click()
  const rows = await page.locator('.task-multi-options .tk-check').evaluateAll(list => list.map(l => {
   const r = l.getBoundingClientRect(), box = l.querySelector('input').getBoundingClientRect(), text = l.querySelector('.task-multi-label').getBoundingClientRect()
   return { top: r.top, bottom: r.bottom, textInside: text.top >= r.top - 1 && text.bottom <= r.bottom + 1, besideBox: text.left >= box.right }
  }))
  expect(rows.length).toBe(cats.length + 1) // + «Не вказано»
  for (const [i, r] of rows.entries()) {
   expect(r.textInside, `row ${i}: text inside its row`).toBe(true)
   expect(r.besideBox, `row ${i}: text beside the checkbox`).toBe(true)
   if (i) expect(r.top, `row ${i}: no overlap`).toBeGreaterThanOrEqual(rows[i - 1].bottom - 1)
  }
  const box = await page.locator('.task-multi-panel').boundingBox()
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width)
 })
