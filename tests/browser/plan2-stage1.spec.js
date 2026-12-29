import { test, expect } from '@playwright/test'
import { setup, person, row, detailsWith } from './plan2-mock.js'
import { stage4Data } from './stage4-mock.js'
// Plan 2 Stage 1 UI (task2.md РБ-015 … РБ-019, РБ-021, РБ-026). Every Supabase call is mocked; no network, no
// screenshots. The server rules themselves are proven in tests/plan2-stage1.test.mjs.
test('РБ-015 checklist: inline rename (Enter, Esc, blur once), reorder by keyboard buttons, delete', async ({ page }) => {
 const { commands } = await setup(page, { details: detailsWith({}) })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 await d.getByRole('button', { name: 'Перший', exact: true }).click()
 const input = d.getByRole('textbox', { name: 'Текст пункту' }); await input.fill('Перший — змінений'); await input.press('Enter')
 await expect.poll(() => commands().filter(c => c.p_action === 'checklist_edit').length).toBe(1)
 expect(commands().find(c => c.p_action === 'checklist_edit').p_args).toEqual({ task_id: 5, version: 3, item_id: 11, text: 'Перший — змінений' })
 // Escape restores without a request
 await d.getByRole('button', { name: 'Третій', exact: true }).click(); await d.getByRole('textbox', { name: 'Текст пункту' }).fill('скасовано'); await d.getByRole('textbox', { name: 'Текст пункту' }).press('Escape')
 await expect(d.getByRole('button', { name: 'Третій', exact: true })).toBeVisible(); expect(commands().filter(c => c.p_action === 'checklist_edit').length).toBe(1)
 // unchanged text on blur sends nothing
 await d.getByRole('button', { name: 'Другий', exact: true }).click(); await d.getByRole('textbox', { name: 'Текст пункту' }).blur()
 expect(commands().filter(c => c.p_action === 'checklist_edit').length).toBe(1)
 await d.getByRole('button', { name: 'Перемістити вниз: Перший', exact: true }).focus(); await page.keyboard.press('Enter')
 await expect.poll(() => commands().find(c => c.p_action === 'checklist_reorder')?.p_args).toEqual({ task_id: 5, version: 3, item_ids: [12, 11, 13] })
 await expect(d.getByRole('button', { name: 'Перемістити вгору: Перший', exact: true })).toBeDisabled()
 await d.getByRole('button', { name: 'Видалити пункт: Третій', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'checklist_delete')?.p_args).toEqual({ task_id: 5, version: 3, item_id: 13 })
 await d.getByLabel('Новий пункт переліку').fill('Четвертий'); await d.getByRole('button', { name: 'Додати пункт', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'checklist_add')?.p_args).toEqual({ task_id: 5, version: 3, text: 'Четвертий' })
})

test('РБ-015 checklist is read-only without the edit right', async ({ page }) => {
 await setup(page, { details: detailsWith({ permissions: { edit: false, checklist: false, checklist_toggle: true } }) })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 await expect(d.getByText('Перший', { exact: true })).toBeVisible()
 await expect(d.getByRole('button', { name: 'Перший', exact: true })).toHaveCount(0)
 await expect(d.getByRole('button', { name: /^Видалити пункт/ })).toHaveCount(0); await expect(d.getByLabel('Новий пункт переліку')).toHaveCount(0)
 await expect(d.getByLabel('Виконано: Перший')).toBeEnabled()
})

test('РБ-016 + РБ-021: Activity collapsed with count; comment menu follows server rights; edit, delete, tombstone', async ({ page }) => {
 const ev = (id, actor, text, comment) => ({ id, task_id: 5, event_type: 'COMMENT_ADDED', actor_employee_id: actor.id, created_at: '2030-10-01T10:00:00Z', metadata: text == null ? { deleted: true } : { text }, actor, comment })
 const { commands } = await setup(page, {
  details: detailsWith({
   events_total: 12, events: [
    ev(1, person(6, 'Олена'), 'Мій коментар', { can_edit: true, can_delete: true, edited_at: '2030-10-01T11:30:00Z' }),
    ev(2, person(8, 'Іван'), 'Чужий коментар', { can_edit: false, can_delete: false }),
    ev(3, person(8, 'Іван'), null, { deleted_at: '2030-10-01T12:00:00Z', can_edit: false, can_delete: false }),
   ],
  }),
 })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 const activity = d.getByRole('button', { name: /^Активність/ }); await expect(activity).toHaveAttribute('aria-expanded', 'false'); await expect(activity).toContainText('12')
 await expect(d.getByLabel('Додати коментар')).toBeVisible()
 await expect(d.locator('.task-comment-edited')).toContainText('змінено')
 await expect(d.getByText('Коментар видалено')).toBeVisible()
 const menus = d.getByRole('button', { name: 'Дії з коментарем' }); await expect(menus).toHaveCount(1) // only on the own comment
 await menus.click(); await page.getByRole('menuitem', { name: 'Редагувати' }).click()
 await d.getByRole('textbox', { name: 'Текст коментаря' }).fill('Мій коментар, виправлений'); await d.locator('.task-comment-edit').getByRole('button', { name: 'Зберегти', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'comment_edit')?.p_args).toEqual({ task_id: 5, version: 3, comment_id: 1, text: 'Мій коментар, виправлений', format: 'markdown' }) // Stage 5 (РБ-065)
 await d.getByRole('button', { name: 'Дії з коментарем' }).click(); await page.getByRole('menuitem', { name: 'Видалити' }).click()
 const confirm = page.getByRole('dialog').filter({ hasText: 'Видалити коментар?' }); await confirm.getByRole('button', { name: 'Видалити', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'comment_delete')?.p_args).toEqual({ task_id: 5, version: 3, comment_id: 1 })
})

test('РБ-017/РБ-018: Show closed off by default, multi-select filters with counts, clear one and clear all', async ({ page }) => {
 const { calls } = await setup(page)
 // Stage 4: «Планування завдань» reads tasks_sprint_data once and applies the filters to its rows (no tasks_list query)
 expect(calls.some(c => c.name === 'tasks_sprint_data')).toBe(true)
 await expect(page.getByLabel('Показати закриті')).not.toBeChecked()
 await expect(page.locator('.task-tree-row', { hasText: 'Закрите' })).toHaveCount(0)
 await page.getByLabel('Показати закриті').check(); await page.getByRole('button', { name: 'Розгорнути: Корінь', exact: true }).click()
 await expect(page.locator('.task-tree-row.is-closed', { hasText: 'Закрите' })).toHaveCount(1)
 await page.getByRole('button', { name: 'Фільтри', exact: true }).click()
 await page.getByRole('button', { name: 'Статус', exact: true }).click()
 const statusPanel = page.locator('.task-multi-panel') // the Backlog sprint section is labelled «Беклог» too
 await statusPanel.getByLabel('Беклог', { exact: true }).check(); await statusPanel.getByLabel('В роботі', { exact: true }).check(); await page.keyboard.press('Escape')
 await expect(page.getByRole('button', { name: 'Статус (2)', exact: true })).toBeVisible()
 await page.getByRole('button', { name: 'Пріоритет', exact: true }).click(); await page.getByLabel('Високий', { exact: true }).check(); await page.getByLabel('Критичний', { exact: true }).check(); await page.keyboard.press('Escape')
 await expect(page.locator('.task-filter-chips')).toContainText('Статус: Беклог, В роботі'); await expect(page.locator('.task-filter-chips')).toContainText('Пріоритет: Високий, Критичний')
 await page.getByRole('button', { name: /^Прибрати фільтр: Статус/ }).click()
 await expect(page.locator('.task-filter-chips')).not.toContainText('Статус:'); await expect(page.locator('.task-filter-chips')).toContainText('Пріоритет: Високий, Критичний')
 await page.locator('.task-filter-chips').getByRole('button', { name: 'Скинути фільтри', exact: true }).click()
 await expect(page.locator('.task-filter-chips')).toHaveCount(0)
 // the switch survives a reload within the session …
 await page.reload(); await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Планування завдань', exact: true }).click()
 await expect(page.getByLabel('Показати закриті')).toBeChecked()
 // … and is cleared when the session ends (sign-out handler / new login)
 await page.evaluate(() => { for (const k of Object.keys(sessionStorage)) if (k.startsWith('tasks-show-closed:')) sessionStorage.removeItem(k) })
 await page.reload(); await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Планування завдань', exact: true }).click()
 await expect(page.getByLabel('Показати закриті')).not.toBeChecked()
})

for (const width of [375, 1440]) test(`РБ-019 counters: one column for 1- and 3-digit values, no shift between states ${width}`, async ({ page }) => {
 // Stage 4: the view counters come from the sprint rows — 7 mine, 123 relevant, 999 in all, every one overdue
 const many = Array.from({ length: 999 }, (_, i) => ({ id: 1000 + i, title: `T${i}`, status: 'todo', priority: 'medium', overdue: true, deadline_at: '2030-09-01T10:00:00Z', mine: i < 7, team: false, relevant: i < 123, assignee: null }))
 await setup(page, { width, overrides: { tasks_sprint_data: () => stage4Data('tasks_sprint_data', {}, { items: many, today: '2030-10-02' }) } })
 const tabs = page.locator('.tk-list-tabs button')
 const geometry = () => tabs.evaluateAll(b => b.map(e => { const r = e.getBoundingClientRect(), c = e.querySelector('.tk-tab-count').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width), Math.round(c.top - r.top), Math.round(c.height)] }))
 const before = await geometry()
 await page.getByRole('button', { name: /^Прострочені/ }).click(); await expect(page.getByRole('button', { name: /^Прострочені/ })).toHaveAttribute('aria-pressed', 'true')
 expect(await geometry()).toEqual(before)
 await page.getByRole('button', { name: 'Режим перегляду', exact: true }).click()
 const counters = page.locator('.task-list-view-options .tk-tab-count')
 await expect(counters.first()).toBeVisible()
 const boxes = await counters.evaluateAll(cs => cs.map(c => { const r = c.getBoundingClientRect(), p = c.parentElement.getBoundingClientRect(); return [Math.round(p.right - r.right), Math.round(r.top - p.top + r.height / 2 - p.height / 2), c.textContent] }))
 // same right edge and vertical centre for «7», «123», «999» in selected and unselected options
 expect(new Set(boxes.map(x => x[0])).size).toBe(1); expect(boxes.every(x => Math.abs(x[1]) <= 1)).toBe(true)
 expect(boxes.map(x => x[2])).toEqual(expect.arrayContaining(['7', '123', '999']))
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

// Stage 3 (РБ-032): Backlog → До виконання is an ordinary status step (the server asks for an assignee first).
test('РБ-026: create a Backlog task without assignee and deadline; leaving Backlog is the next status step', async ({ page }) => {
 const { commands } = await setup(page, { details: () => ({ task: row(3, 'Ідея', { status: 'backlog', assigned_to_employee_id: null, deadline_at: null }), assignee: null, creator: person(6, 'Олена'), ancestors: [], children: [], checklist: [], events: [], events_total: 1, permissions: { status: true, cancel: true, edit: true, assign: true, delete: true, checklist: true, checklist_toggle: true } }) })
 await page.getByRole('button', { name: 'Створити завдання', exact: true }).first().click(); const d = page.getByRole('dialog')
 await d.getByLabel('Назва', { exact: true }).fill('Ідея на потім'); await d.getByLabel('Статус', { exact: true }).selectOption('backlog')
 await d.getByLabel('Виконавець', { exact: true }).selectOption(''); await expect(d.locator('.tk-create-side').getByText('Без дедлайну', { exact: true })).toBeVisible() // Stage 4 У-039: Backlog has no deadline (Stage 5: no deadline picker at all)
 await d.getByRole('button', { name: 'Створити', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'create')?.p_args).toMatchObject({ title: 'Ідея на потім', status: 'backlog' })
 const args = commands().find(c => c.p_action === 'create').p_args
 expect(args).not.toHaveProperty('assigned_to_employee_id'); expect(args).not.toHaveProperty('deadline_at'); expect(args).not.toHaveProperty('recurrence')
 await page.goto('/?task=3'); const w = page.getByRole('dialog')
 // Stage 5 (РБ-060): the status chip under the title (no next-step button on the right of the header)
 await w.locator('.task-workspace-badges').getByRole('button', { name: /Змінити статус/ }).click(); await page.getByRole('menuitemradio', { name: 'До виконання', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'status')?.p_args).toEqual({ task_id: 3, version: 3, status: 'todo' })
})

// Owner report 2026-11-24: long titles in «Залежності» (and the parent / breadcrumb buttons) showed only their middle —
// the shared button centred its content and clipped both ends. Titles must start at the left edge and end with «…»;
// the full title stays available as the tooltip and the accessible name is unchanged.
for (const width of [375, 1440])
 test(`long dependency, parent and breadcrumb titles start at the left edge and end with an ellipsis (${width})`, async ({ page }) => {
  const long = 'Внести нову позицію до Технологічної книги для партнерів і перевірити касовий апарат'
  await setup(page, { width, details: detailsWith({ dependencies: [{ ...row(131, long), status: 'planned' }], parent: { id: 77, title: long }, ancestors: [{ id: 77, title: long }] }) })
  await page.goto('/?task=5'); const d = page.getByRole('dialog')
  const dep = d.locator('.task-dependency-list').getByRole('button', { name: `#131 ${long}` })
  await expect(dep).toBeVisible(); await expect(dep).toHaveAttribute('title', `#131 ${long}`)
  const crumbs = await d.locator('.task-crumb').evaluateAll(list => list.map(b => {
   const s = getComputedStyle(b), r = b.getBoundingClientRect(), range = document.createRange(); range.selectNodeContents(b)
   const text = b.querySelector('.task-crumb-text'), t = getComputedStyle(text)
   return { start: Math.round(range.getClientRects()[0].left - (r.left + parseFloat(s.paddingLeft))), truncated: text.scrollWidth > text.clientWidth, ellipsis: t.textOverflow, inside: text.getBoundingClientRect().right <= r.right + 1 }
  }))
  expect(crumbs.length).toBe(3)
  for (const c of crumbs) { expect(Math.abs(c.start)).toBeLessThanOrEqual(2); expect(c.truncated).toBe(true); expect(c.ellipsis).toBe('ellipsis'); expect(c.inside).toBe(true) }
 })

// Owner request 2026-11-24: a long view description («Релевантні мені») must not push the actions onto their own line on
// laptop widths — the description wraps (≤ 2 lines) beside the actions; narrow layouts still stack, without overflow.
// Stage 4 (mock-up, owner 2026-12-16): the planning header carries [Показати закриті] [Завершені спринти] [Фільтри]
// [Створити завдання] — beside the full title at 1440 px; on narrower laptops the four actions take their own row
// (no overflow, the title stays whole).
// D-154 (owner 2026-12-28): the view selector is never cut — the actions stay beside the FULL title when both fit and
// take their own row otherwise. Whether they fit at 1440 px depends on the font: yes with the macOS / Windows defaults,
// no with the wider DejaVu Sans of the Linux CI (there the title used to end with «…»). The test checks the rule itself:
// same row ⇔ title + gap + actions fit the header; the narrower layouts never fit.
for (const [width, sameRow] of [[1100, false], [1440, true], [1024, false], [375, false]])
 test(`list header keeps the actions beside a long view description (${width})`, async ({ page }) => {
  await setup(page, { width })
  await page.locator('.task-list-view-trigger').click()
  await page.getByRole('option', { name: /Релевантні мені/ }).click()
  // Stage 4: the planning page keeps its own description under the title (mock-up), whatever the view mode
  await expect(page.locator('.tk-page-description')).toHaveText('Активний спринт, 3 наступні та беклог. Перетягуйте завдання між ними.')
  const m = await page.evaluate(() => {
   const head = document.querySelector('.tk-page-head'), title = head.querySelector('.tk-page-title'), actions = head.querySelector('.tk-page-actions'), desc = head.querySelector('.tk-page-description'), r = e => e.getBoundingClientRect()
   const h2 = title.querySelector('h2')
   const need = r(title.querySelector('.task-list-view-trigger')).width + parseFloat(getComputedStyle(head).columnGap) + r(actions).width
   return { sameRow: Math.abs(r(actions).top - r(title).top) < 8, fits: need <= head.clientWidth + 0.5, need: Math.round(need), room: head.clientWidth,
    lines: Math.round(r(desc).height / parseFloat(getComputedStyle(desc).lineHeight)), titleRow: Math.round(r(title.firstElementChild).height), overflow: document.documentElement.scrollWidth > innerWidth, truncated: h2.scrollWidth > h2.clientWidth + 1 }
  })
  if (width >= 1024) expect(m.truncated, JSON.stringify(m)).toBe(false) // the selector is whole on every desktop width
  expect(m.sameRow, JSON.stringify(m)).toBe(m.fits) // beside the title exactly when both fit (font-dependent at 1440 px)
  if (!sameRow) expect(m.sameRow, JSON.stringify(m)).toBe(false) // the narrower layouts never fit, whatever the font
  if (m.sameRow) expect(m.lines).toBeLessThanOrEqual(2)
  expect(m.titleRow).toBeLessThanOrEqual(44) // the view selector itself stays on one line
  expect(m.overflow).toBe(false)
 })

// Owner decision 2026-11-24: pages are made of top-level rows, so the footer shows the row range and, separately, the
// number of matching tasks — «Показано рядки 1–10 з 44 · 45 завдань» (the same number as the active tab).
for (const [matching, label] of [[45, '45 завдань'], [21, '21 завдання']])
 // Stage 4 (РБ-043): the planning page shows whole sprint groups (no pages); the footer of the former list is not on it.
 test.skip(`list footer: row range plus matching task count (${matching})`, async ({ page }) => {
  const list = () => ({ items: [row(1, 'Корінь')], total: 44, matching, page: 1, page_size: 10, counts: { all: matching + 8, active: matching, completed: 8, overdue: 0 }, views: { my: matching, team: 0, relevant: 47, all: 81 }, show_closed: false, team_available: false, assignees: [] })
  await setup(page, { overrides: { tasks_list: list } })
  await expect(page.getByText(`Показано рядки 1–10 з 44 · ${label}`, { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: new RegExp(`^Активні ${matching}$`) })).toBeVisible()
  if (matching === 45) {
   await page.getByLabel('Мова', { exact: true }).filter({ visible: true }).selectOption('pl')
   await expect(page.getByText('Wyświetlono wiersze 1–10 z 44 · 45 zadań', { exact: true })).toBeVisible()
  }
 })

// Owner request 2026-11-25: the checklist item being edited must not touch «Новий пункт переліку» below it.
test('checklist: space between the edited item and the add-item row', async ({ page }) => {
 await setup(page, { details: detailsWith({}) })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 await d.getByRole('button', { name: 'Третій', exact: true }).click()
 const edit = d.getByRole('textbox', { name: 'Текст пункту' }), add = d.getByRole('textbox', { name: 'Новий пункт переліку' })
 await expect(edit).toBeFocused()
 const [e, a] = await Promise.all([edit.boundingBox(), add.boundingBox()])
 expect(a.y - (e.y + e.height)).toBeGreaterThanOrEqual(8)
})
