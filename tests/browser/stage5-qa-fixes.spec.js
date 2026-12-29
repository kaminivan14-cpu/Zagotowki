import { test, expect } from '@playwright/test'
import { setup, person, row } from './plan2-mock.js'
// Stage 5 QA fixes on the mocked backend (no network): D1 — the bulk summary survives the bar (full success, partial,
// all failed, unchanged, repeat, «Зняти вибір»); D2 — a view change right before F5 / sign-out reaches the server and an
// independent session opens with it. The preference «server» below applies the rule of 202612280002.
const me = person(6, 'Олена Коваль')
const rows = () => [
 row(226, 'ABC-аналіз', { status: 'todo', version: 7, sprint_id: 1, tags: [], can_assign: true, can_planned: true, author: me }),
 row(227, 'Звіт', { status: 'todo', version: 3, sprint_id: 1, tags: [], can_assign: true, can_planned: true, author: me }),
 row(229, 'Без виконавця', { status: 'todo', version: 1, sprint_id: 1, tags: [], assigned_to_employee_id: null, assignee: null, author: me }),
 row(111, 'Батько', { status: 'todo', version: 5, sprint_id: 1, tags: [], author: me }),
 row(230, 'Бюджет', { status: 'todo', version: 2, sprint_id: 1, tags: [], author: me }),
]
const context = () => ({ employee_id: 6, today: '2030-10-02', capabilities: ['tasks.access', 'tasks.create.self', 'tasks.assign', 'tasks.plan.scope', 'tasks.read.scope', 'tags.create'], categories: [], category_history: [],
 departments: [], department_directory: [], roles: [], tags: [], tag_directory: [], settings: { company_timezone: 'Europe/Warsaw' } })
function prefServer() {
 const pages = {}
 return {
  pages,
  read: () => ({ schema_version: 1, pages: Object.fromEntries(Object.entries(pages).map(([p, r]) => [p, { data: { ...r.data }, revision: 1, write_order: { ...r.write_order } }])) }),
  save(a) {
   const row = (pages[a.p_page] ||= { data: {}, write_order: {} })
   if (a.p_reset) { row.data = {}; row.write_order = a.p_writer ? { _reset: { w: a.p_writer, s: a.p_seq } } : {}; return { page: a.p_page, data: {}, write_order: row.write_order, reset: true } }
   const ignored = []
   for (const [k, v] of Object.entries(a.p_patch || {})) {
    const o = row.write_order[k]
    if (a.p_writer && o && o.w === a.p_writer && o.s > a.p_seq) { ignored.push(k); continue }
    row.data[k] = v; row.write_order[k] = { w: a.p_writer, s: a.p_seq }
   }
   return { page: a.p_page, data: { ...row.data }, write_order: { ...row.write_order }, ignored }
  },
 }
}
async function open(page, { command, prefs = prefServer(), saveDelay = 0, list = rows(), extra = {} } = {}) {
 const saves = []
 const c = await setup(page, {
  overrides: {
   tasks_list: () => ({ items: list }),
   tasks_context: () => context(),
   tasks_details: () => null,
   tasks_view_preferences: () => prefs.read(),
   tasks_view_preferences_save: async a => { const s = { ...a, at: Date.now() }; saves.push(s); if (saveDelay) await new Promise(r => setTimeout(r, saveDelay)); s.confirmed = Date.now(); return prefs.save(a) },
   tasks_command: async a => {
    const r = command ? await command(a.p_action, a.p_args) : undefined
    if (r !== undefined) return r
    return { id: a.p_args.task_id, version: (a.p_args.version || 1) + 1, status: 'todo' }
   },
   ...extra,
  },
 })
 await expect(page.getByRole('navigation', { name: 'Розділи роботи' })).toBeVisible()
 return { ...c, saves, prefs }
}
const rowOf = (page, title) => page.locator('tr.task-tree-row').filter({ has: page.locator('.task-tree-name').getByText(title, { exact: true }) }).first()
const bar = page => page.getByRole('region', { name: 'Дії з вибраними завданнями' })
async function bulkPriority(page, titles, value = 'low') {
 for (const t of titles) await rowOf(page, t).getByRole('checkbox').check()
 await expect(bar(page)).toContainText(`Вибрано: ${titles.length}`)
 await bar(page).getByRole('button', { name: 'Пріоритет', exact: true }).click()
 await page.getByRole('dialog').getByRole('combobox', { name: 'Новий пріоритет' }).selectOption(value)
 await page.getByRole('dialog').getByRole('button', { name: 'Застосувати' }).click()
}

test('D1: full success 2 з 2 and 5 з 5 — the bar closes, the summary stays (also after 3 s) until it is closed', async ({ page }) => {
 await open(page)
 await bulkPriority(page, ['ABC-аналіз', 'Звіт'])
 await expect(bar(page)).toHaveCount(0)
 const result = page.locator('.tk-bulk-result')
 await expect(result).toContainText('Змінено 2 з 2.')
 await page.waitForTimeout(3000)
 await expect(result).toContainText('Змінено 2 з 2.')
 await result.getByRole('button', { name: 'Закрити повідомлення' }).click()
 await expect(result).toHaveCount(0)
 await bulkPriority(page, ['ABC-аналіз', 'Звіт', 'Без виконавця', 'Батько', 'Бюджет'], 'high')
 await expect(bar(page)).toHaveCount(0)
 await expect(result).toHaveText(/Змінено 5 з 5\./)
})

test('D1: partial 4 з 5 keeps the selection and names the skipped task; «Зняти вибір» keeps the summary; a repeat replaces it', async ({ page }) => {
 const ctx = await open(page, { command: (a, args) => (a === 'update' && args.task_id === 111 ? { status: 400, body: { code: 'P0001', message: 'TASKS_DENIED' } } : undefined) })
 await bulkPriority(page, ['ABC-аналіз', 'Звіт', 'Без виконавця', 'Батько', 'Бюджет'])
 const result = page.locator('.tk-bulk-result')
 await expect(result).toContainText('Змінено 4 з 5. Пропущено: 1.')
 await expect(result).toContainText('#111 Батько — Немає дозволу')
 await expect(bar(page)).toContainText('Вибрано: 5')
 await bar(page).getByRole('button', { name: 'Зняти вибір' }).click()
 await expect(bar(page)).toHaveCount(0)
 await expect(result).toContainText('Змінено 4 з 5.')
 await bulkPriority(page, ['ABC-аналіз'], 'high')
 await expect(result).toHaveCount(1)
 await expect(result).toHaveText(/Змінено 1 з 1\./)
 expect(ctx.commands().filter(c => c.p_action === 'update').length).toBe(6)
})

test('D1 / D3: all failed — «Змінено 0 з 2», both reasons; unchanged answers are counted as «Без змін», not as changed', async ({ page }) => {
 await open(page, {
  command: (a, args) => {
   if (args.task_id === 226 || args.task_id === 227) return { status: 400, body: { code: 'P0001', message: 'TASKS_DENIED' } }
   if (a === 'update' && args.task_id === 229) return { id: 229, version: 1, status: 'todo', priority: 'low', unchanged: true }
   return undefined
  },
 })
 await bulkPriority(page, ['ABC-аналіз', 'Звіт'])
 const result = page.locator('.tk-bulk-result')
 await expect(result).toContainText('Змінено 0 з 2. Пропущено: 2.')
 await expect(result).toContainText('#226 ABC-аналіз — Немає дозволу')
 await expect(result).toContainText('#227 Звіт — Немає дозволу')
 await bar(page).getByRole('button', { name: 'Зняти вибір' }).click()
 await bulkPriority(page, ['Без виконавця', 'Бюджет'])
 await expect(result).toContainText('Змінено 1 з 2. Без змін: 1.')
 await expect(result).toContainText('#229 Без виконавця — без змін: значення вже таке')
})

test('D2: «Тиждень» → «Місяць» and F5 at once — the server stores «Місяць»; an independent session opens with «Місяць»', async ({ page, browser }) => {
 const prefs = prefServer()
 const ctx = await open(page, { prefs, saveDelay: 300 })
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Активний спринт', exact: true }).click()
 const period = page.getByRole('group', { name: 'Період' })
 await period.getByRole('button', { name: 'Тиждень' }).click()
 await period.getByRole('button', { name: 'Місяць' }).click()
 await page.reload() // within the former 400 ms window, the first save still open
 await expect(page.getByRole('navigation', { name: 'Розділи роботи' })).toBeVisible()
 await expect.poll(() => prefs.pages.active_sprint?.data.period, { timeout: 10000 }).toBe('month')
 const periodSaves = ctx.saves.filter(s => s.p_patch?.period)
 expect(periodSaves.every(s => typeof s.p_writer === 'string' && Number.isSafeInteger(s.p_seq))).toBe(true)
 expect(periodSaves.at(-1).p_patch.period).toBe('month')
 // an independent session (new browser context: no history entry, no local data) reads the server value
 const other = await browser.newContext(); const p2 = await other.newPage()
 await open(p2, { prefs })
 await p2.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Активний спринт', exact: true }).click()
 await expect(p2.getByRole('group', { name: 'Період' }).getByRole('button', { name: 'Місяць' })).toHaveAttribute('aria-pressed', 'true')
 await other.close()
})

test('D2: sign-out right after a change waits until the server confirmed it', async ({ page }) => {
 const prefs = prefServer()
 let logoutAt = 0
 const ctx = await open(page, { prefs, saveDelay: 600, extra: { logout: () => { logoutAt = Date.now(); return {} } } })
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Активний спринт', exact: true }).click()
 await page.getByRole('group', { name: 'Період' }).getByRole('button', { name: 'Тиждень' }).click()
 await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click()
 await page.locator('.work-account-panel').getByRole('button', { name: /Вийти/ }).click()
 await expect.poll(() => logoutAt, { timeout: 10000 }).toBeGreaterThan(0)
 const save = ctx.saves.find(s => s.p_patch?.period === 'week')
 expect(save?.confirmed, 'the save was answered').toBeTruthy()
 expect(save.confirmed).toBeLessThanOrEqual(logoutAt)
 expect(prefs.pages.active_sprint.data.period).toBe('week')
})
