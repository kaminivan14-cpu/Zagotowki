import { test, expect } from '@playwright/test'
import { setup, person, row } from './plan2-mock.js'
import { stage4Data } from './stage4-mock.js'
// Stage 5, sections 5–6 (РБ-071 … РБ-082) on a mocked backend (no network). Rows live in the active sprint (id 1) of
// October 2030; every command and preference save is recorded. The mock opens «Планування завдань» first.
const me = person(6, 'Олена Коваль'), ivan = person(8, 'Іван')
const tags = [{ id: 1, name: 'Банан', color: 'amber', active: true }, { id: 2, name: 'Яблуко', color: 'green', active: true }]
const base = () => [
 row(226, 'ABC-аналіз', { status: 'todo', version: 7, sprint_id: 1, tags: [tags[0], tags[1]], can_assign: true, can_planned: true, author: me }),
 row(227, 'Звіт', { status: 'todo', version: 3, sprint_id: 1, tags: [tags[0]], can_assign: true, can_planned: true, author: me, overdue: true, deadline_at: '2030-09-30T15:00:00Z' }),
 row(228, 'Чуже завдання', { status: 'todo', version: 2, sprint_id: 1, tags: [], can_edit: false, can_assign: false, can_planned: false, assigned_to_employee_id: 8, assignee: ivan, author: ivan }),
 row(229, 'Без виконавця', { status: 'todo', version: 1, sprint_id: 1, tags: [], assigned_to_employee_id: null, assignee: null, author: me }),
 row(111, 'Батько', { status: 'todo', version: 5, sprint_id: 1, tags: [], author: me }),
]
const context = (extra = {}) => ({ employee_id: 6, today: '2030-10-02', capabilities: ['tasks.access', 'tasks.create.self', 'tasks.assign', 'tasks.plan.scope', 'tasks.read.scope', 'tags.create'], categories: [], category_history: [],
 departments: [], department_directory: [], roles: [], tags, tag_directory: tags, settings: { company_timezone: 'Europe/Warsaw' }, ...extra })
function details(id, rows) {
 const t = rows.find(r => r.id === id) || row(id, `Підзавдання ${id}`, { parent_task_id: 226 })
 return { task: t, assignee: me, creator: me, ancestors: [], children: id === 226 ? [{ ...row(230, 'Підзавдання 230', { parent_task_id: 226 }), can_status: true, can_edit: true }] : [], children_hidden: 0, incomplete_children: 0,
  progress: null, attachments: [], dependencies: [], checklist: [], events: [], events_total: 0, tags: t.tags || [], departments: [], participants: [],
  permissions: { edit: true, assign: true, delete: true, attach: true, work: true, checklist: true, checklist_toggle: true, status: true, cancel: true, planned_for: true, tags: true, tag_create: true },
  timer: { running: false, mine: false, sessions: 0, minutes: 0 }, time: { estimate_minutes: 30, actual_seconds: 0, subtasks_seconds: 0, total_seconds: 0, can_add: true, entries: [] } }
}
async function open(page, { rows = base(), prefs = null, command, ctx = {}, extra = {}, path = '/' } = {}) {
 const saves = []
 const c = await setup(page, {
  path,
  overrides: {
   tasks_list: () => ({ items: rows }),
   tasks_context: () => context(ctx),
   tasks_details: a => details(a.p_task, rows),
   tasks_view_preferences: () => (prefs ? { schema_version: 1, pages: prefs } : null),
   tasks_view_preferences_save: a => { saves.push(a); return { page: a.p_page, data: a.p_reset ? {} : a.p_patch, revision: saves.length } },
   tasks_command: async a => {
    const r = command ? await command(a.p_action, a.p_args) : undefined
    if (r !== undefined) return r
    if (a.p_action === 'create') return { id: 500 + c.commands().filter(x => x.p_action === 'create').length, version: 1, status: a.p_args.sprint === 'backlog' ? 'backlog' : 'todo', title: a.p_args.title }
    return { id: a.p_args.task_id || 226, version: (a.p_args.version || 1) + 1, status: 'todo' }
   },
   ...extra,
  },
 })
 await expect(page.getByRole('navigation', { name: 'Розділи роботи' })).toBeVisible()
 return { ...c, saves }
}
const table = page => page.locator('.task-tree').first()
const rowOf = (page, title) => page.locator('tr.task-tree-row', { hasText: title }).first()
const last = (ctx, action) => ctx.commands().filter(c => c.p_action === action).at(-1)?.p_args

test('РБ-071: «Колонки» — 15 columns, «Назва» always first, hide / show / reorder, «Стандартний набір»; the choice is saved for the page', async ({ page }) => {
 const ctx = await open(page, { prefs: {} })
 await page.getByRole('button', { name: 'Вид', exact: true }).click()
 const menu = page.getByRole('group', { name: 'Колонки' })
 await expect(menu.getByRole('checkbox')).toHaveCount(15)
 await menu.getByRole('checkbox', { name: 'Теги' }).check()
 await menu.getByRole('checkbox', { name: 'Пріоритет' }).uncheck()
 await menu.getByRole('button', { name: 'Вище: Теги' }).click()
 const heads = table(page).locator('thead th')
 await expect(heads.nth(1)).toHaveText('Назва')
 await expect(table(page).locator('thead th.tk-col-tags')).toHaveText('Теги'); await expect(table(page).locator('thead th.tk-col-priority')).toHaveCount(0)
 await expect(rowOf(page, 'ABC-аналіз').locator('.tk-tag-chip')).toHaveCount(2)
 await expect.poll(() => ctx.saves.at(-1)?.p_patch?.columns?.hidden?.includes('priority')).toBe(true)
 expect(ctx.saves.at(-1).p_page).toBe('planning')
 await menu.getByRole('button', { name: 'Стандартний набір' }).click()
 await expect(table(page).locator('thead th.tk-col-priority')).toHaveCount(1); await expect(table(page).locator('thead th.tk-col-tags')).toHaveCount(0)
})

test('РБ-072: a cell edits in place with the card command and the row version; read-only rows are not interactive; a refusal shows the reason', async ({ page }) => {
 const ctx = await open(page, { command: (a, args) => (a === 'update' && args.task_id === 227 ? { status: 400, body: { code: 'P0001', message: 'BACKLOG_DEADLINE' } } : undefined) })
 await rowOf(page, 'ABC-аналіз').getByRole('button', { name: 'Змінити пріоритет: ABC-аналіз' }).click()
 await page.getByRole('option', { name: 'Високий' }).click()
 await expect.poll(() => last(ctx, 'update')).toEqual({ task_id: 226, version: 7, priority: 'high' })
 await expect(page.getByRole('dialog')).toHaveCount(0) // the card did not open
 await expect(rowOf(page, 'Чуже завдання').getByRole('button', { name: /Змінити пріоритет/ })).toHaveCount(0)
 await rowOf(page, 'Звіт').getByRole('button', { name: 'Змінити пріоритет: Звіт' }).click()
 await page.getByRole('option', { name: 'Низький' }).click()
 await expect(page.locator('.sprint-inline-error')).toContainText('#227 Звіт')
})

test('РБ-073: «+ Додати завдання» — Enter creates one task in this sprint (no deadline) and leaves a clean field; Esc cancels without a request', async ({ page }) => {
 const ctx = await open(page)
 await page.getByRole('button', { name: /^Додати завдання:/ }).first().click()
 const input = page.getByRole('textbox', { name: 'Назва нового завдання' })
 await input.fill('Швидке 1'); await input.press('Enter')
 await expect.poll(() => last(ctx, 'create')).toEqual({ title: 'Швидке 1', sprint: 1, deadline_at: null })
 await expect(input).toHaveValue(''); await expect(input).toBeFocused()
 await input.fill('Швидке 2'); await input.press('Enter'); await input.press('Enter')
 await expect.poll(() => ctx.commands().filter(c => c.p_action === 'create').length).toBe(2) // an empty Enter sends nothing
 await input.fill('Не треба'); await input.press('Escape')
 await expect(input).toHaveCount(0)
 expect(ctx.commands().filter(c => c.p_action === 'create').length).toBe(2)
})

test('РБ-074: bulk — «Вибрано: 5», each task its own command, «Змінено 4 з 5» with the skipped task and its reason', async ({ page }) => {
 const ctx = await open(page, { command: (a, args) => (a === 'update' && args.task_id === 111 ? { status: 400, body: { code: 'P0001', message: 'TASKS_DENIED' } } : undefined) })
 for (const title of ['ABC-аналіз', 'Звіт', 'Без виконавця', 'Батько']) await rowOf(page, title).getByRole('checkbox').check()
 await expect(page.getByRole('region', { name: 'Дії з вибраними завданнями' })).toContainText('Вибрано: 4')
 const bar = page.getByRole('region', { name: 'Дії з вибраними завданнями' })
 await bar.getByRole('button', { name: 'Пріоритет', exact: true }).click()
 await page.getByRole('dialog').getByRole('combobox', { name: 'Новий пріоритет' }).selectOption('high')
 await page.getByRole('dialog').getByRole('button', { name: 'Застосувати' }).click()
 await expect(page.locator('.tk-bulk-result')).toContainText('Змінено 3 з 4.')
 await expect(page.locator('.tk-bulk-result')).toContainText('#111 Батько — Немає дозволу')
 expect(ctx.commands().filter(c => c.p_action === 'update').map(c => [c.p_args.task_id, c.p_args.version, c.p_args.priority])).toEqual([[226, 7, 'high'], [227, 3, 'high'], [229, 1, 'high'], [111, 5, 'high']])
 // the read-only row is skipped without a request and named
 await rowOf(page, 'Чуже завдання').getByRole('checkbox').check()
 await bar.getByRole('button', { name: 'Теги', exact: true }).click()
 await page.getByRole('dialog').getByRole('radio', { name: 'Додати' }).click()
 await page.getByRole('dialog').getByRole('button', { name: 'Змінити: Теги' }).click()
 await page.getByRole('checkbox', { name: /Яблуко/ }).check()
 await page.keyboard.press('Escape')
 await page.getByRole('dialog').getByRole('button', { name: 'Застосувати' }).click()
 await expect(page.locator('.tk-bulk-result')).toContainText('#228 Чуже завдання — немає права змінювати це завдання')
 expect(ctx.commands().filter(c => c.p_action === 'set_tags').map(c => c.p_args.task_id)).not.toContain(228)
})

test('РБ-075: «Копіювати посилання» — «Посилання скопійовано» after the clipboard accepts; a refused clipboard shows the address to copy', async ({ page, context: browser }) => {
 await browser.grantPermissions(['clipboard-read', 'clipboard-write'])
 await open(page)
 await rowOf(page, 'ABC-аналіз').getByRole('button', { name: 'Дії: ABC-аналіз' }).click()
 await page.getByRole('menuitem', { name: 'Копіювати посилання' }).click()
 await expect(page.getByRole('status').filter({ hasText: 'Посилання скопійовано' })).toBeVisible()
 expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/\?task=226$/)
 await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('denied')) })
 await rowOf(page, 'Звіт').getByRole('button', { name: 'Дії: Звіт' }).click()
 await page.getByRole('menuitem', { name: 'Копіювати посилання' }).click()
 const d = page.getByRole('dialog', { name: 'Скопіюйте посилання' })
 await expect(d.getByRole('textbox', { name: 'Посилання на завдання #227' })).toHaveValue(/\/\?task=227$/)
})

test('РБ-076: the saved view of the page is applied before the list, «Фільтри змінено» is shown, «Скинути до стандартних» resets this page in one call', async ({ page }) => {
 const ctx = await open(page, { prefs: { planning: { data: { filters: { priorities: ['high'] }, sort: 'title', summary: false } } } })
 await expect(page.locator('.task-filter-chips')).toContainText('Пріоритет: Високий')
 await expect(page.getByText('Фільтри змінено', { exact: true })).toBeVisible()
 await expect(page.getByRole('combobox', { name: 'Сортування' })).toHaveValue('title')
 await page.getByRole('button', { name: 'Скинути до стандартних' }).click()
 await expect(page.locator('.task-filter-chips')).toHaveCount(0)
 await expect(page.getByText('Фільтри змінено', { exact: true })).toHaveCount(0)
 await expect.poll(() => ctx.saves.filter(s => s.p_reset).map(s => s.p_page)).toEqual(['planning'])
})

test('РБ-077: «Теги» filter — OR by default, «Усі вибрані теги» = AND; sort by the first tag, tasks without tags last', async ({ page }) => {
 await open(page)
 await page.getByRole('button', { name: 'Фільтри', exact: true }).click()
 await page.getByRole('button', { name: /^Теги/ }).click()
 await page.getByRole('checkbox', { name: 'Банан' }).check(); await page.getByRole('checkbox', { name: 'Яблуко' }).check()
 await page.keyboard.press('Escape')
 await expect(table(page).locator('tbody tr.task-tree-row')).toHaveCount(2)
 await page.getByLabel('Усі вибрані теги').check()
 await expect(table(page).locator('tbody tr.task-tree-row')).toHaveCount(1)
 await expect(page.locator('.task-filter-chips')).toContainText('Теги (усі): Банан, Яблуко')
 await page.locator('.task-filter-chips').getByRole('button', { name: /Прибрати фільтр: Теги/ }).click()
 await page.getByRole('combobox', { name: 'Сортування' }).selectOption('tag')
 // the first tag alphabetically (Банан: #227 and #226, newest first on a tie), then the tasks without tags (newest first)
 await expect(table(page).locator('tbody tr.task-tree-row .task-tree-name')).toHaveText(['Звіт', 'ABC-аналіз', 'Без виконавця', 'Чуже завдання', 'Батько'])
})

test('РБ-057 / РБ-077 UX: in the «Відділ» and «Теги» filters the colour dot sits on the middle of the first text line, like the checkbox (a long name wraps beside them)', async ({ page }) => {
 const depts = [{ id: 1, name: 'HR', color: 'lime', active: true }, { id: 2, name: 'Фінанси', color: 'red', active: true },
  { id: 3, name: 'Дуже довга назва відділу, яка переноситься на другий рядок у списку', color: 'teal', active: true }]
 await open(page, { ctx: { departments: depts, department_directory: depts }, extra: { tasks_sprint_data: () => stage4Data('tasks_sprint_data', {}, { items: base(), departments: depts }) } })
 await page.getByRole('button', { name: 'Фільтри', exact: true }).click()
 for (const [filter, expected] of [['Відділ', 3], ['Теги', 2]]) {
  await page.getByRole('button', { name: new RegExp('^' + filter) }).click()
  const rows = await page.locator('.task-multi-panel .task-multi-options .tk-check').filter({ has: page.locator('.tk-dept-dot') }).evaluateAll(ls => ls.map(l => {
   const range = document.createRange(); range.selectNodeContents(l.querySelector('.task-multi-label'))
   const line = range.getClientRects()[0], mid = line.top + line.height / 2, box = l.querySelector('input').getBoundingClientRect(), dot = l.querySelector('.tk-dept-dot').getBoundingClientRect()
   return { name: l.textContent.trim(), dot: dot.top + dot.height / 2 - mid, box: box.top + box.height / 2 - mid, lines: range.getClientRects().length }
  }))
  expect(rows, filter).toHaveLength(expected)
  for (const r of rows) {
   expect(Math.abs(r.dot), `${filter}: ${r.name}`).toBeLessThanOrEqual(2) // was −3.5 px: the dot sat on the top edge of the row
   expect(Math.abs(r.dot - r.box), `${filter}: ${r.name}`).toBeLessThanOrEqual(2)
  }
  if (filter === 'Відділ') expect(rows.find(r => r.name.startsWith('Дуже')).lines).toBeGreaterThan(1)
  await page.keyboard.press('Escape')
 }
})

test('РБ-078: «Підсумки» collapsed by default; figures of the shown rows; «Прострочені» and «Без виконавця» apply their filter', async ({ page }) => {
 await open(page)
 const toggle = page.getByRole('button', { name: 'Показати підсумки' })
 await expect(toggle).toHaveAttribute('aria-expanded', 'false')
 await toggle.click()
 const panel = page.getByRole('region', { name: 'Підсумки' })
 await expect(panel.getByRole('button', { name: '1' }).first()).toBeVisible()
 await panel.locator('.sprint-summary-item', { hasText: 'Без виконавця' }).getByRole('button').click()
 await expect(page.locator('.task-filter-chips')).toContainText('Виконавець: Не вказано')
 await page.getByRole('button', { name: 'Скинути фільтри' }).first().click()
 await panel.locator('.sprint-summary-item', { hasText: 'Прострочені' }).getByRole('button').click()
 await expect(page.locator('.sprint-tabs').getByRole('button', { name: /Прострочені/ })).toHaveAttribute('aria-pressed', 'true')
})

test('РБ-079: «Команда» only with server access; sortable table; a person opens «Планування завдань» with the assignee filter', async ({ page }) => {
 await open(page, {
  ctx: { team_access: 'subordinates' },
  extra: { tasks_team: () => ({ scope: 'subordinates', period: 'sprint', today: '2030-10-02', sprint: { id: 1, year: 2030, month: 10, quarter: 4, state: 'active', month_start: '2030-10-01', month_end: '2030-10-31' }, sprints: [{ id: 1, year: 2030, month: 10, quarter: 4, state: 'active', month_start: '2030-10-01', month_end: '2030-10-31' }], departments: [],
   employees: [{ id: 8, name: 'Іван', active: 3, overdue: 1, completed: 1, counted: 4, percent: 25, estimated_minutes: 120, actual_minutes: 30, department: null }, { id: 9, name: 'Ольга', active: 1, overdue: 2, completed: 3, counted: 4, percent: 75, estimated_minutes: 60, actual_minutes: 90, department: null }] }) },
 })
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Команда', exact: true }).click()
 await expect(page).toHaveURL(/view=team/)
 const t = page.locator('.team-table')
 await expect(t.locator('tbody tr')).toHaveCount(2)
 await t.getByRole('button', { name: 'Прострочені' }).click()
 await expect(t.locator('tbody tr').first()).toContainText('Ольга')
 await t.getByRole('button', { name: 'Іван', exact: true }).click()
 await expect(page).toHaveURL(/view=tasks&assignee=8/)
 await expect(page.locator('.task-filter-chips')).toContainText('Виконавець: Іван')
})

test('РБ-079: without server access there is no «Команда» and its address falls back to the start page', async ({ page }) => {
 await open(page, { path: '/?view=team' })
 await expect(page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Команда', exact: true })).toHaveCount(0)
 await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBeNull()
})

test('РБ-081: «Сповіщення» — 11 types with the defaults, a mode saves at once for me only, «Скинути до стандартних»', async ({ page }) => {
 const saves = []
 const types = ['comment_added', 'comment_reply', 'assigned', 'participant_added', 'status_changed', 'completed_reopened', 'deadline_changed', 'deadline_tomorrow', 'overdue', 'progress_changed', 'task_deleted'].map(t => ({ type: t, mode: t === 'progress_changed' ? 'background' : 'normal', default: t === 'progress_changed' ? 'background' : 'normal' }))
 await open(page, { extra: { tasks_notification_settings: () => ({ types }), tasks_notification_settings_save: a => { saves.push(a); return { types: types.map(x => ({ ...x, mode: a.p_reset ? x.default : a.p_modes[x.type] || x.mode })) } } } })
 await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click()
 await page.locator('.work-account-panel').getByRole('button', { name: 'Сповіщення', exact: true }).click()
 const d = page.getByRole('dialog', { name: 'Сповіщення' })
 await expect(d.locator('.tk-notification-modes li')).toHaveCount(11)
 await expect(d.getByRole('group', { name: 'Зміна прогресу' }).getByRole('button', { name: 'Фонове' })).toHaveAttribute('aria-pressed', 'true')
 await d.getByRole('group', { name: 'Зміна статусу' }).getByRole('button', { name: 'Вимкнено' }).click()
 await expect.poll(() => saves.at(-1)).toEqual({ p_modes: { status_changed: 'off' }, p_reset: false })
 await expect(d.getByText('Збережено')).toBeVisible()
 await d.getByRole('button', { name: 'Скинути до стандартних' }).click()
 await expect.poll(() => saves.at(-1)?.p_reset).toBe(true)
})

test('РБ-081: «Звичайне» pops up a new notification once; the click opens the task by its address', async ({ page }) => {
 let unread = 0, latest = 0
 await open(page, { extra: {
  tasks_notifications_unread: () => unread,
  tasks_notifications_latest: a => (a.p_after == null || latest === 0 ? { latest_id: 10, items: [] } : { latest_id: 11, items: [{ id: 11, kind: 'COMMENT_ADDED', delivery: 'normal', actor: ivan, metadata: { text: 'Глянь' }, task: { id: 227, title: 'Звіт' } }] }),
 } })
 unread = 1; latest = 1
 await page.evaluate(() => window.dispatchEvent(new Event('focus')))
 const toast = page.locator('.tk-notification-toast')
 await expect(toast).toContainText('Іван'); await expect(toast).toContainText('Звіт')
 await toast.locator('.tk-notification-toast-body').click()
 await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBe('227')
})

test('РБ-082: Planning → #226 → subtask #230 → Active sprint, Back / Forward one step at a time; sorting adds no step; F5 keeps the task', async ({ page }) => {
 await open(page)
 const len0 = await page.evaluate(() => history.length)
 await page.getByRole('combobox', { name: 'Сортування' }).selectOption('title')
 expect(await page.evaluate(() => history.length)).toBe(len0)
 await rowOf(page, 'ABC-аналіз').getByRole('button', { name: /ABC-аналіз/ }).first().click()
 await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBe('226')
 await page.locator('.task-subtask-title', { hasText: 'Підзавдання 230' }).click()
 await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBe('230')
 await page.getByRole('dialog').locator('.tk-modal-close').click()
 await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBe('226') // × goes back one step
 await page.goForward(); await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBe('230')
 await page.goBack(); await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBe('226')
 await expect(page.getByRole('dialog').getByRole('heading', { name: /ABC-аналіз/ })).toBeVisible()
 await page.goBack(); await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBeNull()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 await expect(page.getByRole('combobox', { name: 'Сортування' })).toHaveValue('title') // the list as it was
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Активний спринт', exact: true }).click()
 await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBeNull()
 await page.goBack(); await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('tasks')
 await expect(page.getByRole('combobox', { name: 'Сортування' })).toHaveValue('title') // the entry keeps its list context
 await page.goForward(); await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBeNull()
 await page.goto('/?view=tasks&task=226'); await expect(page.getByRole('dialog').getByRole('heading', { name: /ABC-аналіз/ })).toBeVisible() // F5 / direct link
})

test('РБ-082 / РБ-068: Back with an unsent comment asks first — «Залишитися» stays on the task with the text, «Закрити» goes back once', async ({ page }) => {
 await open(page)
 await rowOf(page, 'ABC-аналіз').getByRole('button', { name: /ABC-аналіз/ }).first().click()
 await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBe('226')
 const editor = page.getByRole('textbox', { name: 'Додати коментар' })
 await editor.click(); await page.keyboard.type('Чернетка')
 await page.goBack()
 const confirm = page.getByRole('dialog', { name: 'Є незбережені зміни. Закрити без збереження?' })
 await expect(confirm).toBeVisible()
 await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBe('226')
 await confirm.getByRole('button', { name: 'Залишитися' }).click()
 await expect(editor).toHaveText('Чернетка')
 await page.goBack()
 await page.getByRole('dialog', { name: 'Є незбережені зміни. Закрити без збереження?' }).getByRole('button', { name: 'Закрити' }).click()
 await expect.poll(() => new URL(page.url()).searchParams.get('task')).toBeNull()
 await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('РБ-065 editor: the toolbar shows what is on at the caret; Shift+Enter in a list item is kept; a link can be changed and removed', async ({ page }) => {
 const ctx = await open(page, { path: '/?task=226' })
 await page.getByRole('button', { name: 'Додати опис' }).click()
 const area = page.getByRole('textbox', { name: 'Опис' })
 const tool = name => page.getByRole('toolbar', { name: 'Форматування' }).first().getByRole('button', { name, exact: true })
 // a toolbar button pressed before clicking into the field still formats the field
 await tool('Жирний').click()
 await expect(tool('Жирний')).toHaveAttribute('aria-pressed', 'true')
 await page.keyboard.type('жирний')
 await page.keyboard.press('ControlOrMeta+b')
 await expect(tool('Жирний')).toHaveAttribute('aria-pressed', 'false')
 await page.keyboard.type(' звичайний')
 await tool('Нумерований список').click()
 await expect(tool('Нумерований список')).toHaveAttribute('aria-pressed', 'true')
 await expect(tool('Маркований список')).toHaveAttribute('aria-pressed', 'false')
 await page.keyboard.press('Shift+Enter'); await page.keyboard.type('друга лінія')
 await page.keyboard.press('Enter'); await page.keyboard.press('Enter') // leave the list
 await expect(tool('Нумерований список')).toHaveAttribute('aria-pressed', 'false')
 // a link: add, then change and remove it from the caret inside it
 await page.keyboard.type('сайт')
 await area.evaluate(e => { const t = [...e.querySelectorAll('p')].at(-1).firstChild; getSelection().setBaseAndExtent(t, 0, t, t.length) }) // select the word
 await tool('Посилання').click()
 await page.getByRole('textbox', { name: 'Адреса посилання' }).fill('https://example.com'); await page.keyboard.press('Enter')
 await area.locator('a', { hasText: 'сайт' }).click()
 await expect(tool('Посилання')).toHaveAttribute('aria-pressed', 'true')
 await tool('Посилання').click()
 await expect(page.getByRole('textbox', { name: 'Адреса посилання' })).toHaveValue('https://example.com')
 await page.getByRole('button', { name: 'Прибрати посилання' }).click()
 await expect(area.locator('a')).toHaveCount(0)
 await page.getByRole('button', { name: 'Зберегти опис' }).click()
 const sent = last(ctx, 'update')
 expect(sent.description).toBe('1. **жирний** звичайний\n   друга лінія\n\nсайт')
 expect(sent.description).not.toContain('​')
})

test('Admin: «Показати неактивні» — the check box and its text on one line, level with the filter fields', async ({ page }) => {
 await setup(page, {
  path: '/?view=settings',
  caps: ['tasks.admin', 'employees.manage', 'dictionaries.manage'],
  overrides: {
   tasks_admin_directory: () => ({ employees: [{ id: 6, name: 'Олена Коваль', role: 'administrator', active: true }], departments: [], categories: [], locations: [], audit: [], reporting_lines: [], scope_grants: [] }),
   tasks_access_directory: () => ({ roles: [], employees: [], departments: [], locations: [], scope_grants: [] }),
   organization_structure: () => ({ can_manage: true, assignments: [] }),
  },
 })
 const label = page.locator('.admin-filters label.tk-check', { hasText: 'Показати неактивні' })
 await expect(label).toBeVisible()
 const box = await label.locator('input[type="checkbox"]').boundingBox(), text = await label.boundingBox()
 const select = await page.locator('.admin-filters select').first().boundingBox()
 expect(text.height).toBeLessThan(48) // one line, not checkbox above text
 expect(Math.abs(box.y + box.height / 2 - (text.y + text.height / 2))).toBeLessThan(3)
 expect(Math.abs(text.y + text.height - (select.y + select.height))).toBeLessThan(6) // bottom-aligned with the selects
})
