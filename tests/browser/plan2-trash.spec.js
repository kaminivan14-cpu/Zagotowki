import { test, expect } from '@playwright/test'
import { setup, person, row, detailsWith } from './plan2-mock.js'
import { layoutIssues } from './layout-audit.js'
// Plan 2 Stage 2 UI (task2.md РБ-020): delete confirmation with the server count, delete visibility, trash, restore,
// and the «Завдання видалено» state. Server rules: tests/plan2-trash.test.mjs.

test('РБ-020 delete: the confirmation shows the exact server count and sends it back', async ({ page }) => {
 const { commands, calls } = await setup(page, { details: detailsWith({}), overrides: { tasks_delete_preview: () => ({ task_id: 1, version: 7, subtasks: 7, blocked: 0 }) } })
 await page.getByRole('button', { name: 'Дії: Корінь', exact: true }).click(); await page.getByRole('menuitem', { name: 'Видалити завдання' }).click()
 const dlg = page.getByRole('dialog').filter({ hasText: 'Видалити завдання?' })
 await expect(dlg).toContainText('Буде видалено завдання та 7 підзавдань. Їх можна відновити протягом 30 днів.')
 expect(calls.find(c => c.name === 'tasks_delete_preview').args).toEqual({ p_task: 1 })
 await dlg.getByRole('button', { name: 'Видалити', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'delete')?.p_args).toEqual({ task_id: 1, version: 7, expected_subtasks: 7 })
})

test('РБ-020 delete: in-progress work in the hierarchy is explained instead of deleted', async ({ page }) => {
 const { commands } = await setup(page, { overrides: { tasks_delete_preview: () => ({ task_id: 1, version: 7, subtasks: 2, blocked: 1 }) } })
 await page.getByRole('button', { name: 'Дії: Корінь', exact: true }).click(); await page.getByRole('menuitem', { name: 'Видалити завдання' }).click()
 const dlg = page.getByRole('dialog').filter({ hasText: 'Видалити завдання?' })
 await expect(dlg).toContainText('в роботі, на паузі або на погодженні (1)'); await dlg.getByRole('button', { name: 'Зрозуміло', exact: true }).click()
 expect(commands().some(c => c.p_action === 'delete')).toBe(false)
})

test('РБ-020 delete is offered only to the author, Director or Administrator', async ({ page }) => {
 // rows created by someone else; the viewer has neither authorship nor tasks.delete.any
 await setup(page, { overrides: { tasks_list: () => ({ items: [row(1, 'Чуже', { created_by_employee_id: 9 })], total: 1, matching: 1, page: 1, page_size: 10, counts: { all: 1, active: 1, completed: 0, overdue: 0 }, views: { my: 1, team: 0, relevant: 1, all: 1 }, show_closed: false, team_available: false, assignees: [] }) } })
 await page.getByRole('button', { name: 'Дії: Чуже', exact: true }).click()
 await expect(page.getByRole('menuitem', { name: 'Відкрити завдання' })).toBeVisible(); await expect(page.getByRole('menuitem', { name: 'Видалити завдання' })).toHaveCount(0)
})

test('РБ-020 trash: who, when, days left, parent context, restore with confirmation', async ({ page }) => {
 const trash = { all: true, items: [
  { id: 41, root_task_id: 7, title: 'Видалений проєкт', subtasks: 3, deleted_at: '2030-10-01T10:00:00Z', purge_at: '2030-10-31T10:00:00Z', days_left: 12, deleted_by: person(8, 'Іван'), parent: { id: 2, title: 'Батько', active: false }, can_restore: true },
 ] }
 const { commands } = await setup(page, { overrides: { tasks_trash: () => trash } })
 await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click(); await page.locator('.work-header').getByRole('button', { name: 'Кошик', exact: true }).click()
 await expect(page.getByRole('heading', { name: 'Кошик' })).toBeVisible() // Stage 3 (РБ-036) name of the same screen
 const r = page.locator('.task-trash-table tbody tr'); await expect(r).toHaveCount(1)
 await expect(r).toContainText('Видалений проєкт'); await expect(r.locator('td').nth(1)).toHaveText('3'); await expect(r).toContainText('Іван'); await expect(r).toContainText('12 дн.')
 await expect(r).toContainText('відновиться як кореневе')
 await r.getByRole('button', { name: 'Відновити', exact: true }).click()
 const dlg = page.getByRole('dialog').filter({ hasText: 'Відновити завдання?' }); await expect(dlg).toContainText('разом із 3 підзавданнями')
 await dlg.getByRole('button', { name: 'Відновити', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'trash_restore')?.p_args).toEqual({ deletion_id: 41 })
})

test('РБ-020 a notification to a deleted task opens «Завдання видалено», not an error', async ({ page }) => {
 await setup(page, { path: '/?task=9', overrides: { tasks_details: () => ({ deleted: true, task: { id: 9, title: 'Стара задача', deleted_at: '2030-10-01T10:00:00Z', status: 'cancelled' } }) } })
 const d = page.getByRole('dialog'); await expect(d.getByText('Завдання видалено')).toBeVisible(); await expect(d).toContainText('Стара задача')
 await expect(page.getByText('Не вдалося')).toHaveCount(0)
})

// Owner request 2026-11-24: long titles in «Видалені завдання» truncate with «…» (full title in the tooltip) instead of
// widening the table — no sideways scrolling on desktop, «Відновити» stays in view.
for (const width of [1024, 1440, 375])
 test(`РБ-020 trash: long titles truncate, the table fits, restore stays visible (${width})`, async ({ page }) => {
  const long = '[DISPOSABLE 2026-11-21 maintenance check] D3 recently deleted: must stay in the trash and keep every detail visible'
  const item = (id, title, parent) => ({ id, root_task_id: id + 100, title, subtasks: 0, deleted_at: '2030-10-01T10:00:00Z', purge_at: '2030-10-31T10:00:00Z', days_left: 27, deleted_by: person(1, 'UAT Administrator'), parent, can_restore: true })
  // the long title is the newest deletion, so it is the first row (Stage 3: newest first)
  const trash = { all: true, items: [{ ...item(1, long, { id: 2, title: `Батьківське завдання з дуже довгою назвою ${long}`, active: true }), deleted_at: '2030-10-02T10:00:00Z' }, item(2, 'TTest1', null)] }
  await setup(page, { width, overrides: { tasks_trash: () => trash } })
  await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click(); await page.locator('.work-header').getByRole('button', { name: 'Кошик', exact: true }).click()
  const title = page.locator('.task-trash-table tbody tr').first().locator('.task-trash-title')
  await expect(title).toHaveAttribute('title', `#101 ${long}`)
  if (width < 600) { expect(await layoutIssues(page)).toEqual([]); return } // the table scrolls inside its own region on phones
  const m = await page.evaluate(() => {
   const wrap = document.querySelector('.task-trash-table').closest('.tk-table-wrap'), text = document.querySelector('.task-trash-title .task-crumb-text'), w = wrap.getBoundingClientRect()
   const restore = [...document.querySelectorAll('.task-trash-table tbody tr')].map(r => r.querySelector('td:last-child .tk-btn').getBoundingClientRect())
   return { scrolls: wrap.scrollWidth > wrap.clientWidth + 1, truncated: text.scrollWidth > text.clientWidth, ellipsis: getComputedStyle(text).textOverflow, restoreInside: restore.every(b => b.right <= w.right + 1 && b.width > 60) }
  })
  expect(m).toEqual({ scrolls: false, truncated: true, ellipsis: 'ellipsis', restoreInside: true })
 })
