import { test, expect } from '@playwright/test'
import { setup, person } from './plan2-mock.js'
// task2.md §12 «Періодичні завдання»: «Спроба зберегти періодичне дерево без жодного повторення — відмова з поясненням».
// The server rule itself (RECURRING_TREE_WITHOUT_RULE) is tested in tests/plan2-recurring.test.mjs; here the refusal
// must reach the user as an explanation, not as a generic failure, and the template stays open for correction.
const rule = { version: 2, frequency: 'weekly', interval: 1, days_of_week: [1, 2, 3, 4, 5], time: '11:00', starts_on: '2030-10-01', end_type: 'never' }
const list = { counts: { all: 1, active: 1, inactive: 0 }, items: [
 { id: 12, parent_id: null, tree_parent_id: null, depth: 0, match: true, title: 'Daily із керівником', kind: 'recurring', recurrence: rule, assignee: person(8, 'Іван'), active: true, effective_active: true, next_occurrence: '2030-10-02', version: 4, can_edit: true },
] }
const details = () => ({ template: { id: 12, title: 'Daily із керівником', description: '', priority: 'medium', category_id: null, assigned_to_employee_id: 8, estimated_minutes: 30, checklist: [], recurrence: rule, active: true, version: 4 },
 kind: 'recurring', effective_active: true, next_occurrence: '2030-10-02', assignee: person(8, 'Іван'), parent: null, children: [], instances: [], events: [], files: [], permissions: { edit: true, delete: true } })

test('§12: saving a recurring tree without any rule is refused with an explanation', async ({ page }) => {
 const { commands } = await setup(page, { overrides: {
  tasks_recurring_list: () => list, tasks_recurring_details: details,
  tasks_command: a => a.p_action === 'recurring_update' ? { status: 400, body: { code: 'P0001', message: 'RECURRING_TREE_WITHOUT_RULE', details: null, hint: null } } : { ok: true },
 } })
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Періодичні завдання', exact: true }).click()
 await page.getByRole('button', { name: 'Daily із керівником' }).click()
 const dlg = page.getByRole('dialog')
 await dlg.getByRole('combobox', { name: 'Повторення' }).first().selectOption('none')
 await dlg.getByRole('button', { name: 'Зберегти шаблон' }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'recurring_update')?.p_args.recurrence).toBeNull()
 await expect(page.getByText('У дереві періодичного завдання хоча б один шаблон має мати правило повторення.').first()).toBeVisible()
 await expect(dlg.getByRole('button', { name: 'Зберегти шаблон' })).toBeVisible()
})
