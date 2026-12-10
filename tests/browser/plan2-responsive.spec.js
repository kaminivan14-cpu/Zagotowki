import { test, expect } from '@playwright/test'
import { setup, person, row } from './plan2-mock.js'
import { layoutIssues } from './layout-audit.js'
// UI/UX audit of the Plan 2 screens at large desktop, desktop, tablet and phone widths (DOM measurements, no
// screenshots): no horizontal page scroll, every visible control inside the viewport (or inside an intentional
// horizontal scroll container), no clipped button text, dialogs fit the screen.
const widths = [375, 768, 1280, 1920]

const details = { task: row(1, 'Корінь', { description: 'Опис', created_by_employee_id: 6, assigned_to_employee_id: 6, version: 3 }), assignee: person(6, 'Олена Коваль'), creator: person(6, 'Олена Коваль'),
 checklist: [{ id: 1, text: 'Перший пункт з довшим текстом, щоб перевірити перенесення', completed: false, sort_order: 0 }, { id: 2, text: 'Другий', completed: true, sort_order: 1 }],
 events: [{ id: 5, event_type: 'COMMENT_ADDED', created_at: '2030-10-01T09:00:00Z', actor: person(6, 'Олена Коваль'), metadata: { text: 'Коментар' }, comment: { can_edit: true, can_delete: true } }],
 events_total: 1, children: [], ancestors: [], attachments: [], dependencies: [], progress: { done: 0, total: 0, percent: 0 },
 permissions: { edit: true, assign: true, delete: true, attach: true, work: true, checklist: true, checklist_toggle: true } }

for (const width of widths) {
 test(`responsive audit ${width}: task list, filters, Show closed and task details`, async ({ page }) => {
  await setup(page, { width, details: () => details })
  await expect(page.getByText('Корінь').first()).toBeVisible()
  expect(await layoutIssues(page)).toEqual([])
  await page.getByText('Корінь').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog').locator('.task-checklist-text').first()).toBeVisible()
  expect(await layoutIssues(page)).toEqual([])
 })
 test(`responsive audit ${width}: trash`, async ({ page }) => {
  const trash = { all: true, items: [{ id: 41, root_task_id: 7, title: 'Видалений проєкт з дуже довгою назвою для перевірки переносу тексту', subtasks: 3, deleted_at: '2030-10-01T10:00:00Z', purge_at: '2030-10-31T10:00:00Z', days_left: 12, deleted_by: person(8, 'Іван'), parent: { id: 2, title: 'Батько', active: false }, can_restore: true }] }
  await setup(page, { width, overrides: { tasks_trash: () => trash } })
  await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click(); await page.getByRole('button', { name: 'Видалені завдання', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Видалені завдання' })).toBeVisible()
  expect(await layoutIssues(page)).toEqual([])
  await page.locator('.task-trash-table tbody tr').getByRole('button', { name: 'Відновити', exact: true }).click()
  await expect(page.getByRole('dialog').filter({ hasText: 'Відновити завдання?' })).toBeVisible()
  expect(await layoutIssues(page)).toEqual([])
 })
 test(`responsive audit ${width}: recurring tasks`, async ({ page }) => {
  const rule = { version: 2, frequency: 'weekly', interval: 2, days_of_week: [1, 2, 3], time: '17:00', starts_on: '2030-10-01', end_type: 'never' }
  const list = { counts: { all: 1, active: 1, inactive: 0 }, items: [{ id: 3, parent_id: null, tree_parent_id: null, depth: 0, match: true, title: 'TASK12', kind: 'recurring', recurrence: rule, assignee: person(6, 'Олена Коваль'), active: true, effective_active: true, next_occurrence: '2030-10-07', version: 1, can_edit: true }] }
  await setup(page, { width, overrides: { tasks_recurring_list: () => list } })
  await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Періодичні завдання', exact: true }).click()
  await expect(page.getByText('TASK12').first()).toBeVisible()
  expect(await layoutIssues(page)).toEqual([])
 })
}
