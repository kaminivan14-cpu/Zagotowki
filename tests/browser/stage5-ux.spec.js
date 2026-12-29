import { test, expect } from '@playwright/test'
import { setup } from './plan2-mock.js'
// Stage 5 UX corrections (owner feedback 2026-12-28) on the mocked backend: the chosen notification mode is visible at a
// glance and the dialog has one way to finish; the header timer stays on one line and the language field is never cut;
// the role actions are visible buttons (no «⋮» menu).

test('РБ-081 UX: the chosen mode of every type is filled and checked, the others are not; «Готово» is the only way to finish', async ({ page }) => {
 const saves = []
 const types = ['comment_added', 'comment_reply', 'assigned', 'participant_added', 'status_changed', 'completed_reopened', 'deadline_changed', 'deadline_tomorrow', 'overdue', 'progress_changed', 'task_deleted']
  .map(t => ({ type: t, mode: t === 'progress_changed' ? 'background' : 'normal', default: t === 'progress_changed' ? 'background' : 'normal' }))
 await setup(page, { overrides: { tasks_notification_settings: () => ({ types }), tasks_notification_settings_save: a => { saves.push(a); for (const x of types) if (a.p_reset) x.mode = x.default; else if (a.p_modes[x.type]) x.mode = a.p_modes[x.type]; return { types } } } })
 await page.getByRole('button', { name: 'Обліковий запис', exact: true }).click()
 await page.locator('.work-account-panel').getByRole('button', { name: 'Сповіщення', exact: true }).click()
 const d = page.getByRole('dialog', { name: 'Сповіщення' })
 const group = d.getByRole('group', { name: 'Зміна прогресу' })
 const look = el => el.evaluate(b => { const s = getComputedStyle(b); return { bg: s.backgroundColor, color: s.color, mark: getComputedStyle(b, '::before').content } })
 const chosen = await look(group.getByRole('button', { name: 'Фонове' })), other = await look(group.getByRole('button', { name: 'Звичайне' }))
 expect(chosen.bg).not.toBe(other.bg)
 expect(chosen.color).not.toBe(other.color)
 expect(chosen.mark).toContain('✓')
 expect(other.mark).not.toContain('✓')
 // a change moves the mark at once and says «Збережено»
 const status = d.getByRole('group', { name: 'Зміна статусу' })
 await status.getByRole('button', { name: 'Вимкнено' }).click()
 await expect(status.getByRole('button', { name: 'Вимкнено' })).toHaveAttribute('aria-pressed', 'true')
 expect((await look(status.getByRole('button', { name: 'Вимкнено' }))).mark).toContain('✓')
 await expect(d.locator('.tk-notification-settings-status')).toHaveText(/Збережено/)
 // one footer: status, «Скинути до стандартних» (a framed secondary button), «Готово»; no second «Закрити» button
 // (the corner ✕ stays as the usual way out)
 await expect(d.locator('.tk-dialog-foot')).toHaveCount(1)
 await expect(d.locator('.tk-dialog-foot').getByRole('button')).toHaveText(['Скинути до стандартних', 'Готово'])
 const reset = d.getByRole('button', { name: 'Скинути до стандартних' })
 await expect(reset).toHaveClass(/tk-btn-secondary/)
 await expect(reset).toBeEnabled()
 const foot = await d.locator('.tk-notification-settings-actions').boundingBox(), vh = page.viewportSize().height
 expect(foot.y + foot.height).toBeLessThanOrEqual(vh + 1) // the footer stays on screen while the list scrolls
 await reset.click()
 await expect.poll(() => saves.at(-1)?.p_reset).toBe(true)
 await expect(reset).toBeDisabled()
 await d.getByRole('button', { name: 'Готово' }).click()
 await expect(d).toHaveCount(0)
})

const timer = { session_id: 9, task_id: 8, state: 'running', elapsed_seconds: 822, readable: true, title: 'Алгоритм роботи з кандидатами: оптимізація процесу найму персоналу' }
for (const width of [1440, 1024, 768, 375]) test(`РБ-069 UX ${width}: the header timer is one line inside its pill, the language field is complete, no horizontal scroll`, async ({ page }) => {
 await setup(page, { width, overrides: { tasks_timer_current: () => timer } })
 await expect(page.locator('.work-timer').first()).toBeVisible()
 const m = await page.evaluate(() => {
  const pill = document.querySelector('.work-timer').getBoundingClientRect(), time = document.querySelector('.work-timer-time').getBoundingClientRect()
  const lang = document.querySelector('.work-header .tk-language').getBoundingClientRect(), sel = document.querySelector('.work-header .tk-language select')
  return { pillH: pill.height, timeH: time.height, inside: time.right <= pill.right + 0.5 && time.left >= pill.left - 0.5, langH: lang.height, selClipped: sel.scrollWidth > sel.clientWidth + 1,
   option: sel.options[sel.selectedIndex].text, overflowX: document.scrollingElement.scrollWidth > innerWidth, actionsRight: document.querySelector('.work-header-actions').getBoundingClientRect().right }
 })
 expect(m.timeH).toBeLessThan(24) // one line
 expect(m.pillH).toBeLessThanOrEqual(34)
 expect(m.inside).toBe(true)
 expect(m.langH).toBeLessThanOrEqual(34) // «Мова» never drops under the field
 expect(m.selClipped).toBe(false)
 expect(m.option).toBe(width <= 900 ? 'UA' : 'Українська')
 expect(m.overflowX).toBe(false)
 expect(m.actionsRight).toBeLessThanOrEqual(width)
 if (width >= 1280) await expect(page.locator('.work-timer-task')).toHaveText(/^#8 Алгоритм/)
})

test('РБ-055 UX: every role column has visible «Перейменувати» / «Деактивувати» buttons; deactivation asks first', async ({ page }) => {
 const roles = { can_manage: true, can_manage_owner: false, catalog: [{ permission: 'tasks.access', owner_only: false }, { permission: 'roles.manage', owner_only: false }], journal: [],
  roles: [{ role: 'administrator', system: true, active: true, active_user_count: 1, user_count: 1, permissions: ['tasks.access', 'roles.manage'] },
   { role: 'owner', system: true, active: true, active_user_count: 1, user_count: 1, permissions: ['tasks.access', 'roles.manage'] },
   { role: 'custom-7', name: 'Старший працівник виробництва та логістики', system: false, active: true, active_user_count: 2, user_count: 2, permissions: ['tasks.access'] },
   { role: 'specialist', system: true, active: true, active_user_count: 0, user_count: 0, permissions: ['tasks.access'] }] }
 const ctx = await setup(page, {
  path: '/?view=settings',
  caps: ['tasks.admin', 'roles.manage', 'employees.manage', 'dictionaries.manage'],
  overrides: {
   tasks_roles: () => roles,
   tasks_command: a => ({ role: a.p_args.role, name: a.p_args.name || null, active: a.p_args.active ?? true }),
   tasks_admin_directory: () => ({ employees: [{ id: 6, name: 'Олена Коваль', role: 'administrator', active: true }], departments: [], categories: [], locations: [], audit: [], reporting_lines: [], scope_grants: [] }),
   tasks_access_directory: () => ({ roles: [], employees: [], departments: [], locations: [], scope_grants: [] }),
   organization_structure: () => ({ can_manage: true, assignments: [] }),
  },
 })
 await page.getByRole('button', { name: 'Доступи' }).click()
 const head = page.locator('.access-matrix-table thead')
 await expect(head.getByRole('button', { name: 'Перейменувати роль Спеціаліст' })).toBeVisible()
 await expect(head.getByRole('button', { name: 'Деактивувати роль Спеціаліст' })).toBeVisible()
 await expect(head.getByRole('button', { name: /^Дії з роллю/ })).toHaveCount(0)
 await expect(head.getByRole('button', { name: 'Перейменувати роль Спеціаліст' })).toHaveAttribute('title', 'Перейменувати')
 // «Власник» has no buttons for an administrator (can_manage_owner false) and a long name wraps (PROD: «Працівник
 // виробництва») — the last line of every name, «Користувачів: N» and the buttons still line up across the columns
 await expect(head.getByRole('button', { name: /роль Власник/ })).toHaveCount(0)
 await page.setViewportSize({ width: 640, height: 900 }) // columns at their minimum width (120 px), as with the 11 roles of PROD
 const cols = await head.locator('th:not(.access-matrix-perm)').evaluateAll(ths => ths.map(th => { const n = th.querySelector('.access-matrix-role-name').getBoundingClientRect(), a = th.querySelector('.access-matrix-role-actions')?.getBoundingClientRect()
  return { name: Math.round(n.bottom), lines: Math.round(n.height / 17), count: Math.round(th.querySelector('small.tk-muted').getBoundingClientRect().top), actions: a ? Math.round(a.bottom) : null } }))
 expect(cols).toHaveLength(4)
 expect(Math.max(...cols.map(c => c.lines)), JSON.stringify(cols)).toBeGreaterThan(1) // the long name really wraps
 expect(new Set(cols.map(c => c.name)).size, JSON.stringify(cols)).toBe(1)
 expect(new Set(cols.map(c => c.count)).size, JSON.stringify(cols)).toBe(1)
 expect(new Set(cols.map(c => c.actions)).size, JSON.stringify(cols)).toBe(1)
 await page.setViewportSize({ width: 1440, height: 900 })
 await head.getByRole('button', { name: 'Деактивувати роль Спеціаліст' }).click()
 const confirm = page.getByRole('dialog').filter({ hasText: /Деактивувати/ }).last()
 await expect(confirm).toBeVisible()
 expect(ctx.commands().filter(c => c.p_action === 'role_set_active')).toHaveLength(0) // nothing before the confirmation
 await page.keyboard.press('Escape')
 await head.getByRole('button', { name: 'Перейменувати роль Спеціаліст' }).click()
 await expect(page.getByRole('textbox', { name: 'Назва ролі' })).toHaveValue('Спеціаліст')
})

test('РБ-077 UX: «Новий тег» opens a dialog — fields from the left edge, compact palette, named colour, live preview, «Створити» waits for a name, Enter saves; a refusal stays in the dialog', async ({ page }) => {
 const tags = [{ id: 1, name: 'Звіт', color: 'green', active: true, usage: 3 }]
 let refuse = true
 const ctx = await setup(page, {
  path: '/?view=settings',
  caps: ['tasks.admin', 'employees.manage', 'dictionaries.manage'],
  overrides: {
   tasks_tags: () => ({ can_manage: true, tags }),
   tasks_command: a => (a.p_action === 'tag_create' && refuse ? { status: 400, body: { code: 'P0001', message: 'TAG_NAME_TAKEN' } } : { id: 2, ...a.p_args }),
   tasks_admin_directory: () => ({ employees: [{ id: 6, name: 'Олена Коваль', role: 'administrator', active: true }], departments: [], categories: [], locations: [], audit: [], reporting_lines: [], scope_grants: [] }),
   organization_structure: () => ({ can_manage: true, assignments: [] }),
  },
 })
 await page.getByRole('button', { name: 'Довідники' }).click()
 const section = page.locator('.admin-tags')
 // the toolbar keeps «Показати неактивні» next to «Новий тег» on the right, not floating in the middle
 const [title, check, add] = await Promise.all([section.getByRole('heading', { name: 'Теги' }), section.getByLabel('Показати неактивні'), section.getByRole('button', { name: 'Новий тег' })].map(l => l.boundingBox()))
 expect(add.x - (check.x + check.width)).toBeLessThan(200)
 expect(check.x - (title.x + title.width)).toBeGreaterThan(200)
 // the three dictionary add buttons look the same: blue, small, with «+»
 for (const label of ['Додати відділ', 'Новий тег', 'Додати категорію']) {
  const b = page.getByRole('button', { name: label, exact: true })
  await expect(b, label).toHaveClass(/tk-btn-primary/)
  await expect(b, label).toHaveClass(/tk-btn-sm/)
  await expect(b.locator('svg'), label).toHaveCount(1)
 }
 const heights = await Promise.all(['Додати відділ', 'Новий тег', 'Додати категорію'].map(async l => Math.round((await page.getByRole('button', { name: l, exact: true }).boundingBox()).height)))
 expect(new Set(heights).size).toBe(1)
 await section.getByRole('button', { name: 'Новий тег' }).click()
 const d = page.getByRole('dialog', { name: 'Новий тег' })
 const name = d.getByRole('textbox', { name: 'Назва тегу' })
 await expect(name).toBeFocused()
 await expect(d.getByRole('button', { name: 'Створити' })).toBeDisabled()
 const box = async l => (await l.boundingBox())
 const form = await box(d.locator('.admin-tag-form')), label = await box(d.getByText('Назва тегу', { exact: true }))
 expect(Math.abs(label.x - form.x)).toBeLessThan(2) // not centred
 const sw = await d.locator('.tk-palette-swatch').evaluateAll(els => els.map(e => e.getBoundingClientRect()).map(r => ({ x: r.x, y: r.y, b: r.bottom, r: r.right })))
 expect(sw).toHaveLength(12)
 expect(sw[6].y - sw[0].b).toBeLessThanOrEqual(8) // rows close together
 expect(sw[1].x - sw[0].r).toBeLessThanOrEqual(8)
 await expect(d.locator('.admin-tag-color-name')).toHaveText('· Сірий')
 await name.fill('Звіт')
 await d.getByRole('radio', { name: 'Синій' }).check()
 await expect(d.locator('.admin-tag-color-name')).toHaveText('· Синій')
 await expect(d.locator('.admin-tag-preview .tk-tag-chip')).toHaveText('#Звіт')
 await expect(d.locator('.admin-tag-preview .tk-tag-chip')).toHaveClass(/tk-dept-blue/)
 await name.press('Enter')
 await expect(d.getByRole('alert')).toHaveText('Тег із такою назвою вже існує.')
 await expect(name).toHaveValue('Звіт') // the dialog keeps what was typed
 refuse = false
 await name.fill('  Маркетинг ')
 await name.press('Enter')
 await expect(d).toHaveCount(0)
 expect(ctx.commands().filter(c => c.p_action === 'tag_create').map(c => c.p_args)).toEqual([{ name: 'Звіт', color: 'blue' }, { name: 'Маркетинг', color: 'blue' }])
 // edit opens the same dialog with the current values
 await section.getByRole('row', { name: /Звіт/ }).getByRole('button', { name: 'Змінити' }).click()
 const e = page.getByRole('dialog', { name: 'Змінити тег' })
 await expect(e.getByRole('textbox', { name: 'Назва тегу' })).toHaveValue('Звіт')
 await expect(e.getByRole('radio', { name: 'Зелений' })).toBeChecked()
 await expect(e.getByRole('button', { name: 'Зберегти' })).toBeEnabled()
 await e.getByRole('button', { name: 'Скасувати' }).click()
 await expect(e).toHaveCount(0)
})

test('РБ-055 (202612280003): the last owner switching off «Керування власниками» on «Власник» gets the reason; the switch stays on', async ({ page }) => {
 const roles = { can_manage: true, can_manage_owner: true, journal: [],
  catalog: [{ permission: 'tasks.access', owner_only: false }, { permission: 'access.owner.manage', owner_only: true }, { permission: 'roles.manage', owner_only: false }],
  roles: [{ role: 'owner', system: true, active: true, active_user_count: 1, user_count: 1, permissions: ['tasks.access', 'access.owner.manage', 'roles.manage'] },
   { role: 'administrator', system: true, active: true, active_user_count: 1, user_count: 1, permissions: ['tasks.access', 'roles.manage'] }] }
 const ctx = await setup(page, {
  path: '/?view=settings',
  caps: ['tasks.admin', 'roles.manage', 'employees.manage', 'dictionaries.manage', 'access.owner.manage'],
  overrides: {
   tasks_roles: () => roles,
   tasks_command: a => (a.p_action === 'role_permission_set' && a.p_args.role === 'owner' && !a.p_args.granted ? { status: 400, body: { code: '42501', message: 'LAST_OWNER_MANAGER' } } : { role: a.p_args.role, active: true }),
   tasks_admin_directory: () => ({ employees: [{ id: 9, name: 'Власник', role: 'owner', active: true }], departments: [], categories: [], locations: [], audit: [], reporting_lines: [], scope_grants: [] }),
   tasks_access_directory: () => ({ roles: [], employees: [], departments: [], locations: [], scope_grants: [] }),
   organization_structure: () => ({ can_manage: true, assignments: [] }),
  },
 })
 await page.getByRole('button', { name: 'Доступи' }).click()
 const cell = page.locator('.access-matrix-table').getByRole('checkbox', { name: 'Керування власниками (лише власник) — Власник' })
 await expect(cell).toBeChecked()
 await cell.uncheck({ force: true })
 await expect(page.locator('.access-matrix').getByRole('alert')).toHaveText(/Це останній власник із «Керуванням власниками» та «Керуванням ролями»/)
 await expect(cell).toBeChecked()
 expect(ctx.commands().filter(c => c.p_action === 'role_permission_set').map(c => c.p_args)).toEqual([{ role: 'owner', permission: 'access.owner.manage', granted: false }])
})
