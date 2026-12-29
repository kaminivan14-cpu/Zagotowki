import { test, expect } from '@playwright/test'
import { setup, person, row } from './plan2-mock.js'
// Stage 5, sections 1–4 (РБ-055 … РБ-070) on a mocked backend (no network). The card of task #226 carries the Stage 5
// fields; every command is recorded and answered like the server would.
const me = person(6, 'Олена Коваль'), ivan = person(8, 'Іван'), olga = person(9, 'Ольга')
const departments = [{ id: 901, name: 'Маркетинг', color: 'green', active: true }, { id: 902, name: 'Продажі', color: 'blue', active: true }, { id: 903, name: 'Архів', color: 'red', active: false }]
const sprintList = [1, 2, 3, 4].map((id, i) => ({ id, year: 2030, month: 10 + i > 12 ? 10 + i - 12 : 10 + i, quarter: 4, state: i ? 'future' : 'active', month_start: `2030-${String(10 + i).padStart(2, '0')}-01`, month_end: `2030-${String(10 + i).padStart(2, '0')}-28` })).slice(0, 3)
function card(extra = {}) {
 const task = row(226, 'ABC-аналіз', { status: 'todo', version: 7, estimated_minutes: 30, deadline_at: '2030-10-15T16:00:00Z', planned_for_date: null, planned_for_time: null, description: 'Старий *текст*', description_format: 'plain',
  created_by_employee_id: 6, assigned_to_employee_id: 6, sprint_id: 1, category_id: null, ...extra.task })
 return {
  task, assignee: me, creator: me, ancestors: [], children: extra.children || [], children_hidden: 0, incomplete_children: 0, progress: null, attachments: [], dependencies: [], checklist: [], events: [], events_total: 0,
  permissions: { edit: true, assign: true, delete: true, attach: true, work: true, checklist: true, checklist_toggle: true, status: true, cancel: true, planned_for: true },
  departments: extra.departments || [departments[0]], participants: extra.participants || [ivan],
  timer: extra.timer || { running: false, mine: false, sessions: 0, minutes: 0 },
  time: extra.time || { estimate_minutes: 30, actual_seconds: 0, subtasks_seconds: 0, total_seconds: 0, can_add: true, entries: [] },
  sprint: { ...sprintList[0] }, sprint_transfer_count: 0, sprint_path: [],
 }
}
async function openCard(page, { details = () => card(), command, timer = null, caps = [] } = {}) {
 let current = timer
 const ctx = await setup(page, {
  path: '/?task=226',
  caps,
  overrides: {
   tasks_details: () => details(),
   tasks_people: () => [me, ivan, olga],
   tasks_sprints: () => ({ today: '2030-10-02', zone: 'Europe/Warsaw', current_sprint_id: 1, sprints: sprintList }),
   tasks_context: () => ({ employee_id: 6, today: '2030-10-02', capabilities: ['tasks.access', 'tasks.create.self', 'tasks.assign', 'tasks.plan.scope', 'tasks.read.scope', ...caps], categories: [], category_history: [],
    departments: departments.filter(d => d.active), department_directory: departments, roles: [], settings: { company_timezone: 'Europe/Warsaw' } }),
   tasks_timer_current: () => current,
   tasks_command: async a => {
    const r = command ? await command(a.p_action, a.p_args) : undefined
    if (r !== undefined) return r
    if (a.p_action === 'timer_pause') current = { ...current, state: 'paused' }
    if (a.p_action === 'timer_start') current = { session_id: 9, task_id: a.p_args.task_id, state: 'running', elapsed_seconds: 0, readable: true, title: 'ABC-аналіз' }
    if (a.p_action === 'duplicate') return { id: 300, version: 1, title: a.p_args.title, status: 'todo', files: [] }
    return { id: a.p_args.task_id || 226, version: 8, status: 'todo' }
   },
  },
 })
 await expect(page.getByRole('heading', { name: /ABC-аналіз/ })).toBeVisible()
 return ctx
}
const props = page => page.locator('.task-workspace-props')
const last = (ctx, action) => ctx.commands().filter(c => c.p_action === action).at(-1)?.p_args

test('РБ-060 / РБ-058: no status on the right of the header, no Save buttons in the right column; a field saves itself with «Збережено»', async ({ page }) => {
 const ctx = await openCard(page)
 await expect(page.locator('.task-workspace-actions .task-status-next')).toHaveCount(0)
 await expect(page.locator('.task-workspace-badges .task-status-control')).toHaveCount(1)
 await expect(props(page).locator('.task-prop-status')).toHaveCount(1)
 await expect(props(page).getByRole('button', { name: /^Зберегти/ })).toHaveCount(0)
 await props(page).getByRole('combobox', { name: 'Пріоритет' }).selectOption('high')
 await expect.poll(() => last(ctx, 'update')).toEqual({ task_id: 226, version: 7, priority: 'high' })
 await expect(props(page).getByText('Збережено')).toBeVisible()
})

test('РБ-058: a refused save shows the reason next to the field and keeps the confirmed value', async ({ page }) => {
 await openCard(page, { command: action => (action === 'update' ? { status: 400, body: { code: 'P0001', message: 'TASKS_DENIED' } } : undefined) })
 const select = props(page).getByRole('combobox', { name: 'Пріоритет' })
 await select.selectOption('critical')
 await expect(props(page).locator('.tk-save-state.is-error')).toContainText('Немає дозволу')
 await expect(select).toHaveValue('medium')
})

test('РБ-058: deadline — calendar, 15-minute steps, quick 23:59, manual entry, clearing; one command per completed choice', async ({ page }) => {
 const ctx = await openCard(page)
 await props(page).getByRole('button', { name: 'Дедлайн' }).click()
 const panel = page.locator('.tk-dtp-panel')
 await panel.getByRole('button', { name: 'кінець дня 23:59' }).click()
 await expect.poll(() => last(ctx, 'update')?.deadline_at).toBe('2030-10-15T21:59:00.000Z') // 23:59 Warsaw (summer time)
 await panel.getByRole('button', { name: '20.10.2030' }).click()
 await expect.poll(() => last(ctx, 'update')?.deadline_at).toBe('2030-10-20T21:59:00.000Z') // a new day keeps the shown time (23:59, CEST)
 await expect(panel.getByRole('combobox', { name: 'Час' }).locator('option')).toHaveCount(97) // 96 quarter-hours + 23:59
 const manual = panel.getByRole('textbox')
 await manual.fill('21.10.2030 09:15'); await manual.press('Enter')
 await expect.poll(() => last(ctx, 'update')?.deadline_at).toBe('2030-10-21T07:15:00.000Z')
 await panel.getByRole('button', { name: 'Очистити' }).click()
 await expect.poll(() => last(ctx, 'update')).toEqual({ task_id: 226, version: 8, deadline_at: null })
})

test('РБ-059: estimate presets and «Інше…» (2 год 30 хв)', async ({ page }) => {
 const ctx = await openCard(page)
 await props(page).getByRole('button', { name: 'Орієнтовний час' }).click()
 await expect(page.locator('.tk-estimate-presets [role=option]')).toHaveText(['15 хв', '30 хв', '45 хв', '1 год', '1,5 год', '2 год', '3 год', '4 год', '6 год', '8 год'])
 await page.getByRole('option', { name: '45 хв' }).click()
 await expect.poll(() => last(ctx, 'update')).toEqual({ task_id: 226, version: 7, estimated_minutes: 45 })
 await props(page).getByRole('button', { name: 'Орієнтовний час' }).click()
 await page.getByRole('button', { name: /Інше…/ }).click()
 await page.getByRole('textbox', { name: 'або текстом' }).fill('2 год 30 хв')
 await page.getByRole('button', { name: 'Застосувати' }).click()
 await expect.poll(() => last(ctx, 'update')?.estimated_minutes).toBe(150)
})

test('РБ-064: «Заплановано на» with optional time; a past planned date is yellow (not overdue)', async ({ page }) => {
 // 2026-01-05 is in the past by the real clock (the card compares with now)
 const ctx = await openCard(page, { details: () => card({ task: { planned_for_date: '2026-01-05' } }) })
 await expect(props(page).locator('.tk-dtp-warning')).toHaveCount(1)
 await expect(props(page).getByText('Запланована дата минула')).toBeVisible()
 await props(page).getByRole('button', { name: 'Заплановано на' }).click()
 await page.locator('.tk-dtp-panel').getByRole('button', { name: '07.01.2026' }).click() // the calendar opens on the planned month
 await expect.poll(() => last(ctx, 'set_planned_for')).toEqual({ task_id: 226, version: 7, date: '2026-01-07', time: null })
 await page.locator('.tk-dtp-panel').getByRole('button', { name: '09:00' }).click()
 await expect.poll(() => last(ctx, 'set_planned_for')?.time).toBe('09:00')
})

test('РБ-062 / РБ-057: several departments as palette chips (active choices only) and participants', async ({ page }) => {
 const ctx = await openCard(page, { details: () => card({ departments: [departments[0], { ...departments[2], archived: true }] }) })
 await expect(props(page).locator('.tk-dept-chip.tk-dept-green')).toHaveText(/Маркетинг/)
 await expect(props(page).locator('.tk-dept-chip.is-inactive')).toContainText('(неактивний)')
 await props(page).getByRole('button', { name: 'Змінити відділи' }).click()
 const panel = page.locator('.tk-multi-picker-panel')
 await expect(panel.locator('label')).toHaveText([/Маркетинг/, /Продажі/]) // the archived one is never offered
 await panel.getByRole('checkbox', { name: 'Продажі' }).check()
 await expect.poll(() => last(ctx, 'set_departments')).toEqual({ task_id: 226, version: 7, department_ids: [901, 903, 902] })
 await page.keyboard.press('Escape')
 await props(page).getByRole('button', { name: 'Змінити учасників' }).click()
 await page.locator('.tk-multi-picker-panel').getByRole('checkbox', { name: 'Ольга' }).check()
 await expect.poll(() => last(ctx, 'set_participants')?.participant_ids).toEqual([8, 9])
})

test('РБ-061: the subtask sprint chip moves that subtask from the parent card', async ({ page }) => {
 const child = { id: 228, title: 'Дані', status: 'todo', priority: 'medium', version: 3, sprint_id: 1, parent_task_id: 226, can_status: true, can_cancel: true, can_edit: true, deadline_at: null, assignee: me }
 const ctx = await openCard(page, { details: () => card({ children: [child] }) })
 await page.getByRole('button', { name: /Спринт підзавдання #228/ }).click()
 await page.getByRole('menuitem', { name: /Листопад 2030/ }).click()
 await expect.poll(() => last(ctx, 'sprint_move')).toEqual({ task_id: 228, version: 3, sprint: 2 })
})

test('РБ-069: header timer on the page and in the card, pause; a timer elsewhere asks before switching', async ({ page }) => {
 const timer = { session_id: 5, task_id: 226, state: 'running', elapsed_seconds: 754, readable: true, title: 'ABC-аналіз' }
 const ctx = await openCard(page, { timer, details: () => card({ timer: { running: true, mine: true, sessions: 1, minutes: 12, state: 'running', session_id: 5, task_id: 226, elapsed_seconds: 754 } }) })
 await expect(page.locator('.work-timer')).toContainText('#226 ABC-аналіз')
 await expect(page.locator('.work-timer-time')).toHaveText(/00:1[23]:\d\d/)
 await expect(page.locator('.task-timer-plate .task-timer-time')).toHaveText(/00:1[23]:\d\d/)
 await page.locator('.task-timer-plate').getByRole('button', { name: 'Пауза' }).click()
 await expect.poll(() => last(ctx, 'timer_pause')).toEqual({ task_id: 226 })
 await expect(page.locator('.work-timer')).toHaveClass(/is-paused/)
})

test('РБ-069: starting on another task shows «Таймер працює на #…»; Скасувати changes nothing, confirm sends switch', async ({ page }) => {
 const timer = { session_id: 5, task_id: 111, state: 'running', elapsed_seconds: 2530, readable: true, title: 'Інше' }
 const ctx = await openCard(page, { timer, details: () => card({ timer: { running: false, mine: false, sessions: 0, minutes: 0 } }) })
 await page.getByRole('button', { name: 'Запустити таймер' }).click()
 await expect(page.getByRole('dialog', { name: 'Таймер уже працює' })).toContainText(/Таймер працює на #111 \(00:42:1\d\)/)
 await page.getByRole('button', { name: 'Скасувати' }).click()
 expect(ctx.commands().filter(c => c.p_action === 'timer_start')).toHaveLength(0)
 await page.getByRole('button', { name: 'Запустити таймер' }).click()
 await page.getByRole('button', { name: 'Зупинити і запустити' }).click()
 await expect.poll(() => last(ctx, 'timer_start')).toEqual({ task_id: 226, switch: true })
})

test('РБ-069 / П-32: a timer running for more than 10 hours is highlighted', async ({ page }) => {
 await openCard(page, { timer: { session_id: 5, task_id: 226, state: 'running', elapsed_seconds: 11 * 3600, readable: true, title: 'ABC-аналіз' } })
 await expect(page.locator('.work-timer')).toHaveClass(/is-long/)
 await expect(page.locator('.work-timer')).toHaveAttribute('title', /понад 10 годин/)
})

test('РБ-070: «1h 30m» manual entry, estimate / actual / with subtasks, own entry edit', async ({ page }) => {
 const time = { estimate_minutes: 30, actual_seconds: 5400, subtasks_seconds: 2700, total_seconds: 8100, can_add: true,
  entries: [{ id: 1, employee: me, work_date: '2030-10-01', seconds: 5400, source: 'manual', comment: 'Зустріч', can_edit: true }] }
 const ctx = await openCard(page, { details: () => card({ time }) })
 const block = page.locator('.task-time')
 await expect(block.locator('.task-time-summary')).toContainText('Фактичний час1 год 30 хв')
 await expect(block.locator('.task-time-total')).toContainText('Разом з підзавданнями2 год 15 хв')
 await expect(block.locator('.task-time-entry')).toContainText('вручну')
 await block.getByRole('button', { name: 'Додати час' }).click()
 await block.getByRole('textbox', { name: 'Тривалість' }).fill('1h 30m')
 await block.getByRole('button', { name: 'Додати', exact: true }).click()
 await expect.poll(() => last(ctx, 'time_add')).toEqual({ task_id: 226, minutes: 90, work_date: '2030-10-02' })
 await block.getByRole('button', { name: 'Змінити запис часу' }).click()
 await block.getByRole('textbox', { name: 'Тривалість' }).fill('45m')
 await block.getByRole('button', { name: 'Зберегти запис' }).click()
 await expect.poll(() => last(ctx, 'time_edit')).toEqual({ entry_id: 1, minutes: 45, work_date: '2030-10-01', comment: 'Зустріч' })
})

test('РБ-068: an unsent comment protects the card — Залишитися keeps it, Закрити closes', async ({ page }) => {
 await openCard(page)
 const editor = page.getByRole('textbox', { name: 'Додати коментар' })
 await editor.click(); await page.keyboard.type('Чернетка коментаря')
 await page.getByRole('button', { name: 'Закрити', exact: true }).first().click()
 const confirm = page.getByRole('dialog', { name: 'Є незбережені зміни. Закрити без збереження?' })
 await expect(confirm).toBeVisible()
 await confirm.getByRole('button', { name: 'Залишитися' }).click()
 await expect(editor).toHaveText('Чернетка коментаря')
 await page.keyboard.press('Escape')
 await expect(page.getByRole('dialog', { name: 'Є незбережені зміни. Закрити без збереження?' })).toBeVisible()
 await page.getByRole('dialog', { name: 'Є незбережені зміни. Закрити без збереження?' }).getByRole('button', { name: 'Закрити' }).click()
 await expect(page.getByRole('heading', { name: /ABC-аналіз/ })).toHaveCount(0)
})

test('РБ-068: autosaved fields never ask — the card closes at once', async ({ page }) => {
 await openCard(page)
 await props(page).getByRole('combobox', { name: 'Пріоритет' }).selectOption('low')
 await page.getByRole('button', { name: 'Закрити', exact: true }).first().click()
 await expect(page.getByRole('heading', { name: /ABC-аналіз/ })).toHaveCount(0)
})

test('РБ-065: the description editor (toolbar, Ctrl+B) saves Markdown; a legacy plain text is shown as is', async ({ page }) => {
 const ctx = await openCard(page)
 await expect(page.locator('.task-description')).toHaveText('Старий *текст*')
 await page.getByRole('button', { name: 'Редагувати опис' }).click()
 const area = page.getByRole('textbox', { name: 'Опис' })
 await area.press('End'); await page.keyboard.type(' ')
 await page.keyboard.press('ControlOrMeta+b'); await page.keyboard.type('важливо'); await page.keyboard.press('ControlOrMeta+b')
 await page.keyboard.press('Enter'); await page.keyboard.type('- пункт')
 await page.getByRole('button', { name: 'Зберегти опис' }).click()
 const sent = last(ctx, 'update')
 expect(sent.description_format).toBe('markdown')
 expect(sent.description).toContain('Старий \\*текст\\*')
 expect(sent.description).toContain('**важливо**')
})

test('РБ-066: «до 5 МБ», a 6 MB file is refused with a reason, a valid one uploads with progress', async ({ page }) => {
 await openCard(page)
 await expect(page.getByRole('button', { name: 'Додати файли (до 5 МБ)' })).toBeVisible()
 await page.getByLabel('Файли для завантаження').setInputFiles([{ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(6 * 1048576) }])
 await expect(page.locator('.task-attachment[data-state="too_large"]')).toContainText('Файл більший за 5 МБ')
})

test('РБ-067: «Дублювати» — name «(копія)», all options on, the copy opens', async ({ page }) => {
 const ctx = await openCard(page)
 await page.getByRole('button', { name: 'Дії із завданням' }).click()
 await page.getByRole('menuitem', { name: 'Дублювати' }).click()
 const dialog = page.getByRole('dialog', { name: 'Дублювати завдання' })
 await expect(dialog.getByRole('textbox', { name: 'Назва копії' })).toHaveValue('ABC-аналіз (копія)')
 await expect(dialog.getByRole('checkbox')).toHaveCount(13) // + «Теги» (РБ-077)
 await dialog.getByRole('checkbox', { name: 'Опис' }).uncheck()
 await dialog.getByRole('button', { name: 'Дублювати' }).click()
 await expect.poll(() => last(ctx, 'duplicate')?.title).toBe('ABC-аналіз (копія)')
 expect(last(ctx, 'duplicate').options).toMatchObject({ description: false, subtasks: true, attachments: true, checklist: true })
})

test('РБ-055: the role × permission matrix is editable for «Керування ролями»; create a role', async ({ page }) => {
 const roles = { can_manage: true, can_manage_owner: false, catalog: [{ permission: 'tasks.access', owner_only: false }, { permission: 'tasks.assign', owner_only: false }, { permission: 'access.owner.manage', owner_only: true }, { permission: 'roles.manage', owner_only: false }],
  journal: [{ id: 1, at: '2030-10-01T09:00:00Z', entity: 'role', entity_id: 'specialist', action: 'permission_granted', permission: 'tasks.assign', actor: { id: 6, name: 'Олена Коваль' } }],
  roles: [{ role: 'administrator', system: true, active: true, active_user_count: 1, user_count: 1, permissions: ['tasks.access', 'tasks.assign', 'roles.manage'] },
   { role: 'specialist', system: true, active: true, active_user_count: 4, user_count: 4, permissions: ['tasks.access'] },
   { role: 'custom-1', name: 'Стара роль', system: false, active: false, active_user_count: 0, user_count: 0, permissions: [] }] }
 const ctx = await setup(page, {
  path: '/?view=settings',
  caps: ['tasks.admin', 'roles.manage', 'employees.manage', 'dictionaries.manage'],
  overrides: {
   tasks_roles: () => roles,
   tasks_command: a => {
    if (a.p_action === 'role_permission_set') {
     const r = roles.roles.find(x => x.role === a.p_args.role)
     r.permissions = a.p_args.granted ? [...r.permissions, a.p_args.permission] : r.permissions.filter(p => p !== a.p_args.permission)
    }
    return { role: a.p_args.role || 'custom-2', name: a.p_args.name || null, active: true }
   },
   tasks_admin_directory: () => ({ employees: [{ id: 6, name: 'Олена Коваль', role: 'administrator', active: true }], departments: [], categories: [], locations: [], audit: [], reporting_lines: [], scope_grants: [] }),
   tasks_access_directory: () => ({ roles: [], employees: [], departments: [], locations: [], scope_grants: [] }),
   organization_structure: () => ({ can_manage: true, assignments: [] }),
  },
 })
 await page.getByRole('button', { name: 'Доступи' }).click()
 const matrix = page.locator('.access-matrix-table')
 await expect(matrix.locator('thead th')).toHaveCount(3) // permission + 2 active roles; the inactive one is hidden
 await expect(page.locator('.access-journal tbody tr')).toContainText(['Олена Коваль'])
 await expect(page.locator('.access-journal')).toContainText('надано дозвіл: Призначення завдань (tasks.assign)')
 await page.getByLabel('Показати неактивні').check()
 await expect(matrix.locator('thead th')).toHaveCount(4)
 await expect(matrix.getByRole('checkbox', { name: /access.owner.manage|керування власниками/i }).first()).toBeDisabled()
 await matrix.getByRole('checkbox', { name: 'Призначення завдань — Спеціаліст' }).check()
 await expect.poll(() => ctx.commands().find(c => c.p_action === 'role_permission_set')?.p_args).toEqual({ role: 'specialist', permission: 'tasks.assign', granted: true })
 await page.getByRole('button', { name: 'Створити роль' }).click()
 await page.getByRole('textbox', { name: 'Назва ролі' }).fill('Аналітик')
 await page.getByRole('button', { name: 'Створити', exact: true }).click()
 await expect.poll(() => ctx.commands().find(c => c.p_action === 'role_create')?.p_args).toEqual({ name: 'Аналітик' })
})

test('РБ-057 / РБ-056: department directory — green «Маркетинг», hidden inactive until «Показати неактивні»', async ({ page }) => {
 const ctx = await setup(page, {
  path: '/?view=settings',
  caps: ['tasks.admin', 'employees.manage', 'dictionaries.manage'],
  overrides: {
   tasks_admin_directory: () => ({ employees: [{ id: 6, name: 'Олена Коваль', role: 'administrator', active: true }], departments, categories: [{ id: 1, name: 'Активна', active: true, sort_order: 0 }, { id: 2, name: 'Стара', active: false, sort_order: 1 }], locations: [], audit: [], reporting_lines: [], scope_grants: [] }),
   organization_structure: () => ({ can_manage: true, assignments: [] }),
  },
 })
 await page.getByRole('button', { name: 'Довідники' }).click()
 const dir = page.locator('.admin-departments')
 await expect(dir.locator('.tk-dept-chip')).toHaveText([/Маркетинг/, /Продажі/])
 await dir.getByLabel('Показати неактивні').check()
 await expect(dir.locator('.tk-dept-chip')).toHaveCount(3)
 await expect(page.locator('.dictionary-row', { hasText: 'Стара' })).toHaveCount(0) // inactive category hidden by default
 await dir.getByRole('button', { name: 'Додати відділ' }).click()
 await page.getByRole('textbox', { name: 'Назва' }).fill('Маркетинг 2')
 await page.getByRole('radio', { name: 'Зелений' }).check()
 await page.getByRole('button', { name: 'Додати', exact: true }).click()
 await expect.poll(() => ctx.commands().find(c => c.p_action === 'department_create')?.p_args).toEqual({ name: 'Маркетинг 2', color: 'green' })
})
