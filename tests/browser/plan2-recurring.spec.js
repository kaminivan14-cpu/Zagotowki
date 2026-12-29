import { test, expect } from '@playwright/test'
import { setup, person, row } from './plan2-mock.js'
// Plan 2 Stage 3 UI (task2.md РБ-022, РБ-023, РБ-025, РБ-027). Server rules: tests/plan2-recurring.test.mjs.
const rule = { version: 2, frequency: 'weekly', interval: 1, days_of_week: [1, 2, 3, 4, 5], time: '11:00', starts_on: '2030-10-01', end_type: 'never' }
const list = { counts: { all: 3, active: 2, inactive: 1 }, items: [
 { id: 10, parent_id: null, tree_parent_id: null, depth: 0, match: true, title: 'Проведення one-to-one', kind: 'group', recurrence: null, assignee: null, active: true, effective_active: true, next_occurrence: null, version: 1, can_edit: true },
 { id: 11, parent_id: 10, tree_parent_id: 10, depth: 1, match: true, title: 'One-to-one з Артуром', kind: 'recurring', recurrence: { ...rule, frequency: 'monthly', interval: 3, monthly_mode: 'day', day_of_month: 14 }, assignee: person(6, 'Олена'), active: true, effective_active: true, next_occurrence: '2030-12-14', version: 2, can_edit: true },
 { id: 12, parent_id: null, tree_parent_id: null, depth: 0, match: true, title: 'Daily із керівником', kind: 'recurring', recurrence: rule, assignee: person(8, 'Іван'), active: false, inactive_reason: 'manual', effective_active: false, next_occurrence: null, version: 4, can_edit: true },
] }
const details = id => ({ template: { id, title: 'Daily із керівником', description: '', priority: 'medium', category_id: null, assigned_to_employee_id: 8, estimated_minutes: 30, checklist: ['Підготувати'], recurrence: rule, active: true, version: 4 },
 kind: 'recurring', effective_active: true, next_occurrence: '2030-10-02', assignee: person(8, 'Іван'), parent: null, children: [], instances: [{ id: 501, occurrence_date: '2030-10-02', status: 'unplanned', edited: false, hidden: null }], events: [{ id: 1, event_type: 'TEMPLATE_CREATED', created_at: '2030-10-01T09:00:00Z', actor: person(6, 'Олена') }], permissions: { edit: true, delete: true } })

test('РБ-027: Create defaults to Ordinary; switching to Recurring and Process keeps the title; Recurring saves a template and opens it', async ({ page }) => {
 const { commands } = await setup(page, { caps: ['processes.read', 'processes.manage'], overrides: { tasks_recurring_list: () => list, tasks_recurring_details: a => details(a.p_template), recurring_create: undefined, tasks_command: a => a.p_action === 'recurring_create' ? { id: 12, title: 'Daily із керівником', version: 1 } : { id: 99, version: 1 } } })
 await page.getByRole('button', { name: 'Створити завдання', exact: true }).first().click(); const d = page.getByRole('dialog')
 const type = d.getByRole('navigation', { name: 'Тип' })
 await expect(type.getByRole('button', { name: 'Звичайне завдання' })).toHaveAttribute('aria-pressed', 'true')
 await expect(d.getByRole('combobox', { name: 'Повторювати завдання' })).toHaveCount(0) // РБ-022
 await d.getByLabel('Назва', { exact: true }).fill('Daily із керівником'); await d.getByLabel('Опис', { exact: true }).fill('15 хвилин')
 await type.getByRole('button', { name: 'Процес' }).click(); await expect(d.getByLabel('Назва', { exact: true })).toHaveValue('Daily із керівником'); await expect(d.getByRole('textbox', { name: 'Опис', exact: true })).toHaveText('15 хвилин') // Stage 5 (РБ-065): rich editor
 await type.getByRole('button', { name: 'Періодичне завдання' }).click(); await expect(d.getByLabel('Назва', { exact: true })).toHaveValue('Daily із керівником')
 await expect(d.getByLabel('Дедлайн', { exact: true })).toHaveCount(0)
 await d.getByRole('combobox', { name: 'Повторення' }).selectOption('weekdays')
 await expect(d.locator('.recurrence-control-summary')).toContainText('Щодня пн–пт о 17:00')
 await d.getByLabel('Час виконання').fill('11:00'); await expect(d.locator('.recurrence-control-summary')).toContainText('о 11:00')
 await d.getByRole('button', { name: 'Створити шаблон', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'recurring_create')?.p_args.template).toMatchObject({ title: 'Daily із керівником', description: '15 хвилин', assigned_to_employee_id: 6, recurrence: { frequency: 'weekly', days_of_week: [1, 2, 3, 4, 5], time: '11:00' } })
 // lands in «Періодичні завдання» with the template open
 await expect(page.getByRole('heading', { name: 'Періодичні завдання' })).toBeVisible()
 await expect(page.getByRole('dialog').getByRole('button', { name: 'Зберегти шаблон' })).toBeVisible()
})

test('РБ-027: Create from Recurring preselects Recurring; from Processes preselects Process and hands over to the process wizard', async ({ page }) => {
 await setup(page, { caps: ['processes.read', 'processes.manage'], overrides: { tasks_recurring_list: () => list, tasks_processes: () => ({ templates: [], instances: [], positions: [], categories: [] }) } })
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Періодичні завдання', exact: true }).click()
 await page.locator('.work-sidebar').getByRole('button', { name: 'Створити завдання', exact: true }).click()
 await expect(page.getByRole('dialog').getByRole('navigation', { name: 'Тип' }).getByRole('button', { name: 'Періодичне завдання' })).toHaveAttribute('aria-pressed', 'true')
 await page.getByRole('dialog').getByRole('button', { name: 'Скасувати', exact: true }).click()
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Процеси', exact: true }).click()
 await page.locator('.work-sidebar').getByRole('button', { name: 'Створити завдання', exact: true }).click(); const d = page.getByRole('dialog')
 await expect(d.getByRole('navigation', { name: 'Тип' }).getByRole('button', { name: 'Процес' })).toHaveAttribute('aria-pressed', 'true')
 await d.getByLabel('Назва', { exact: true }).fill('Запуск нового закладу')
 await d.getByRole('button', { name: 'Продовжити в майстрі процесу', exact: true }).click()
 await expect(page.getByRole('dialog').getByRole('heading', { name: 'Створити процес' }).first()).toBeVisible()
 await expect(page.getByRole('dialog').locator('input').first()).toHaveValue('Запуск нового закладу')
})

test('РБ-023 / РБ-025: hierarchical template list with rule, assignee, next run, Active switch and Active/Inactive/All filter', async ({ page }) => {
 const { calls, commands } = await setup(page, { overrides: { tasks_recurring_list: () => list, tasks_recurring_details: a => details(a.p_template) } })
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Періодичні завдання', exact: true }).click()
 const rows = page.locator('.recurring-table tbody tr'); await expect(rows).toHaveCount(3)
 await expect(rows.nth(0)).toContainText('Група'); await expect(rows.nth(1)).toContainText('Щокварталу, 14-го числа о 11:00'); await expect(rows.nth(1)).toContainText('14.12.2030')
 await expect(rows.nth(2)).toContainText('Щодня пн–пт о 11:00'); await expect(rows.nth(2)).toHaveClass(/is-inactive/)
 await page.getByRole('button', { name: 'Згорнути: Проведення one-to-one', exact: true }).click(); await expect(rows).toHaveCount(2)
 await rows.nth(1).getByRole('switch').click() // controlled by server data: the row flips after the refresh
 await expect.poll(() => commands().find(c => c.p_action === 'recurring_set_active')?.p_args).toEqual({ template_id: 12, version: 4, active: true })
 await page.getByRole('button', { name: /^Неактивні/ }).click(); await expect.poll(() => calls.filter(c => c.name === 'tasks_recurring_list').at(-1).args.p_query.status).toBe('inactive')
 await page.getByRole('button', { name: 'Daily із керівником' }).click()
 const dlg = page.getByRole('dialog'); await expect(dlg.getByText('Має власне правило')).toBeVisible(); await expect(dlg.locator('.recurring-instances')).toContainText('02.10.2030')
 await dlg.getByLabel('Назва', { exact: true }).fill('Daily v2'); await dlg.getByRole('button', { name: 'Зберегти шаблон' }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'recurring_update')?.p_args).toMatchObject({ template_id: 12, version: 4, title: 'Daily v2', checklist: ['Підготувати'] })
})

test('РБ-024: instances carry the ↻ marker and the «↑ group» label in the task list', async ({ page }) => {
 await setup(page, { overrides: { tasks_list: () => ({ items: [row(1, 'One-to-one з Артуром', { recurring_template_id: 11, recurring_occurrence: '2030-12-14', source_metadata: { recurring: { template_id: 11, group: { id: 10, title: 'Проведення one-to-one' } } } })], total: 1, matching: 1, page: 1, page_size: 10, counts: { all: 1, active: 1, completed: 0, overdue: 0 }, views: { my: 1, team: 0, relevant: 1, all: 1 }, show_closed: false, team_available: false, assignees: [] }) } })
 const r = page.locator('.task-tree-row').first()
 await expect(r.locator('.task-tree-recurring')).toBeVisible(); await expect(r.locator('.task-tree-group')).toHaveText('↑ Проведення one-to-one')
})

test('D-63: template files appear in the template card and read-only in each instance', async ({ page }) => {
 const file = { id: 'f1f1f1f1-0000-4000-8000-000000000001', name: 'instrukcja.pdf', mime: 'application/pdf', size_bytes: 2048, created_at: '2030-10-01T09:00:00Z', uploaded_by: person(6, 'Олена'), can_remove: true }
 await setup(page, { path: '/?task=501', overrides: {
  tasks_recurring_list: () => list, tasks_recurring_details: a => details(a.p_template), tasks_recurring_files: () => [file],
  tasks_details: () => ({ task: { ...row(501, 'Daily із керівником'), recurring_template_id: 12, recurring_occurrence: '2030-10-02', source_metadata: { recurring: { template_id: 12 }, attachments: [file.id] } }, assignee: person(6, 'Олена'), creator: person(6, 'Олена'), ancestors: [], children: [], checklist: [], events: [], events_total: 0, attachments: [], template_attachments: [{ ...file, can_remove: undefined }], permissions: { edit: true } }) } })
 const d = page.getByRole('dialog')
 await expect(d.locator('.task-template-files')).toContainText('instrukcja.pdf'); await expect(d.locator('.task-template-files').getByRole('button', { name: /Видалити/ })).toHaveCount(0)
 await d.getByRole('button', { name: 'Відкрити шаблон' }).click()
 const card = page.getByRole('dialog').filter({ hasText: 'Вкладення шаблону' }); await expect(card).toContainText('instrukcja.pdf')
})
