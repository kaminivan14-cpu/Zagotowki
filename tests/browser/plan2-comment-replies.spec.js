import { test, expect } from '@playwright/test'
import { setup, person, detailsWith } from './plan2-mock.js'
// РБ-021 replies (202611280001) in the task card. Every Supabase call is mocked; the server rules are proven in
// tests/plan2-comment-replies.test.mjs. No screenshots: DOM structure and requests are asserted.
const olena = person(6, 'Олена'), ivan = person(8, 'Іван')
const ev = (id, actor, text, comment = {}, extra = {}) => ({ id, task_id: 5, event_type: 'COMMENT_ADDED', actor_employee_id: actor.id, created_at: `2030-10-01T1${id % 10}:00:00Z`,
 metadata: text == null ? { deleted: true, ...extra.metadata } : { text, ...extra.metadata }, actor, comment: { can_edit: false, can_delete: false, can_reply: true, reply_count: 0, ...comment }, reply_to: extra.reply_to })
const threadTexts = d => d.locator('.task-comment-list > .task-comment-thread').evaluateAll(ts => ts.map(t => ({
 top: t.querySelector(':scope > .task-comment .task-comment-text')?.textContent.trim(),
 replies: [...t.querySelectorAll(':scope > .task-comment-replies .task-comment-text')].map(p => p.textContent.trim()),
})))

test('РБ-021 replies: shown under the parent comment; «Відповісти» sends a reply linked to it; Escape cancels', async ({ page }) => {
 const { commands } = await setup(page, { details: detailsWith({ events: [
  ev(1, ivan, 'Коли буде готово?', { reply_count: 1 }),
  ev(2, olena, 'Завтра зранку', { can_edit: true, can_delete: true }, { metadata: { reply_to: 1 }, reply_to: { id: 1, deleted: false, text: 'Коли буде готово?', actor: ivan } }),
  ev(3, ivan, 'Окреме питання'),
 ] }) })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 await expect.poll(() => threadTexts(d)).toEqual([{ top: 'Коли буде готово?', replies: ['Завтра зранку'] }, { top: 'Окреме питання', replies: [] }])
 // Escape closes the reply form without a request
 await d.getByRole('button', { name: 'Відповісти: Іван' }).first().click()
 await d.getByRole('textbox', { name: 'Текст відповіді' }).press('Escape')
 await expect(d.getByRole('textbox', { name: 'Текст відповіді' })).toHaveCount(0)
 // reply to the first comment: the request carries reply_to; the main comment field is untouched
 await d.getByRole('button', { name: 'Відповісти: Іван' }).first().click()
 await expect(d.locator('.task-comment-reply-form')).toContainText('Відповідь для Іван')
 await d.getByRole('textbox', { name: 'Текст відповіді' }).fill('Підтверджую')
 await d.getByRole('button', { name: 'Надіслати відповідь', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'comment')?.p_args).toEqual({ task_id: 5, version: 3, text: 'Підтверджую', format: 'markdown', reply_to: 1 }) // Stage 5 (РБ-065): rich text
 await expect(d.getByRole('textbox', { name: 'Додати коментар' })).toHaveText('') // Stage 5: the rich editor has text, not a value
 // replying to a reply addresses that reply; the server attaches it to the same thread
 await d.getByRole('button', { name: 'Відповісти: Олена' }).click()
 await d.getByRole('textbox', { name: 'Текст відповіді' }).fill('Дякую')
 await d.getByRole('button', { name: 'Надіслати відповідь', exact: true }).click()
 await expect.poll(() => commands().filter(c => c.p_action === 'comment').at(-1)?.p_args.reply_to).toBe(2)
})

test('РБ-021 deleting a comment with replies: «Коментар видалено» stays in place, replies keep their text and order', async ({ page }) => {
 const { commands } = await setup(page, { details: detailsWith({ events: [
  ev(1, ivan, null, { deleted_at: '2030-10-01T12:00:00Z', reply_count: 2, can_reply: false }),
  ev(2, olena, 'Перша відповідь', { can_edit: true, can_delete: true }, { metadata: { reply_to: 1 }, reply_to: { id: 1, deleted: true, text: null, actor: ivan } }),
  ev(3, ivan, 'Наступний коментар', { can_delete: true, reply_count: 0 }),
  ev(4, ivan, 'Друга відповідь', {}, { metadata: { reply_to: 1 }, reply_to: { id: 1, deleted: true, text: null, actor: ivan } }),
 ] }) })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 const threads = d.locator('.task-comment-list > .task-comment-thread')
 await expect(threads).toHaveCount(2)
 const first = threads.nth(0)
 await expect(first.locator(':scope > .task-comment.is-deleted .task-comment-text')).toHaveText('Коментар видалено')
 await expect(first.locator(':scope > .task-comment-replies .task-comment-text')).toHaveText(['Перша відповідь', 'Друга відповідь'])
 await expect(first.locator(':scope > .task-comment.is-deleted').getByRole('button')).toHaveCount(0) // no menu, no reply on the placeholder
 await expect(threads.nth(1).locator('.task-comment-text')).toHaveText('Наступний коментар')
 // deleting a parent that has replies explains that the replies stay
 await threads.nth(1).getByRole('button', { name: 'Дії з коментарем' }).click(); await page.getByRole('menuitem', { name: 'Видалити' }).click()
 const confirm = page.getByRole('dialog', { name: 'Видалити коментар?' })
 await expect(confirm).toContainText('На його місці залишиться позначка «Коментар видалено»')
 await confirm.getByRole('button', { name: 'Скасувати', exact: true }).click()
 await first.getByRole('button', { name: 'Дії з коментарем' }).click(); await page.getByRole('menuitem', { name: 'Видалити' }).click()
 await page.getByRole('dialog', { name: 'Видалити коментар?' }).getByRole('button', { name: 'Видалити', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'comment_delete')?.p_args).toEqual({ task_id: 5, version: 3, comment_id: 2 })
})

test('РБ-021 delete confirmation for a parent with replies names them; a parent outside the loaded window is shown from its summary', async ({ page }) => {
 await setup(page, { details: detailsWith({ events: [
  ev(7, olena, 'Тема обговорення', { can_edit: true, can_delete: true, reply_count: 3 }),
  ev(8, ivan, 'Відповідь на старий коментар', {}, { metadata: { reply_to: 2 }, reply_to: { id: 2, deleted: false, text: 'Старий коментар', actor: ivan, created_at: '2030-09-01T10:00:00Z' } }),
 ] }) })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 // chronological: the older (summarised) thread first
 await expect.poll(() => threadTexts(d)).toEqual([{ top: 'Старий коментар', replies: ['Відповідь на старий коментар'] }, { top: 'Тема обговорення', replies: [] }])
 await expect(d.locator('.task-comment.is-stub').getByRole('button', { name: 'Дії з коментарем' })).toHaveCount(0)
 await d.getByRole('button', { name: 'Дії з коментарем' }).click(); await page.getByRole('menuitem', { name: 'Видалити' }).click()
 await expect(page.getByRole('dialog', { name: 'Видалити коментар?' })).toContainText('Відповіді на нього (3) залишаться')
})

test('РБ-021 a server without replies (no can_reply) offers no «Відповісти»; comments render as before', async ({ page }) => {
 await setup(page, { details: detailsWith({ events: [{ ...ev(1, ivan, 'Звичайний коментар'), comment: { can_edit: false, can_delete: false } }] }) })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 await expect(d.locator('.task-comment-text')).toHaveText('Звичайний коментар')
 await expect(d.getByRole('button', { name: /^Відповісти/ })).toHaveCount(0)
})

// Retired by Stage 3 (РБ-041): the «Робота» page is no longer routed; replies in the task card are covered above.
test.skip('РБ-021 «Робота»: an assignee without edit rights replies to any comment right from the work screen (retired page)', async ({ page }) => {
 const task = { id: 5, title: 'Завдання з чек-листом', status: 'planned', priority: 'medium', urgency: 'normal', estimated_minutes: 30, actual_minutes: 0, deadline_at: '2030-10-20T15:00:00Z', assigned_to_employee_id: 6, created_by_employee_id: 8, version: 3 }
 const { commands } = await setup(page, {
  // an open work session (worktime) shows the next task with its comments on the «Робота» screen
  overrides: { worktime_current: () => ({ id: 5, started_at: new Date().toISOString() }), tasks_execution_state: () => ({ current: null, next: task, critical: [], locations: [{ id: 1, name: 'Локал A' }], task_count: 1, planned_minutes: 30, capacity_minutes: 360 }) },
  details: detailsWith({ permissions: { edit: false, assign: false, delete: false, attach: false, work: true, checklist: false, checklist_toggle: true }, events: [
   ev(1, ivan, 'Інструкція від керівника', { reply_count: 1 }),
   ev(2, olena, 'Питання до інструкції', { can_edit: true, can_delete: true }, { metadata: { reply_to: 1 }, reply_to: { id: 1, deleted: false, text: 'Інструкція від керівника', actor: ivan } }),
   ev(3, ivan, 'Ще одна вказівка'),
  ] }),
 })
 await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Робота', exact: true }).click()
 const box = page.locator('.execution-comments'); await box.getByText('Коментарі / інструкції').click()
 await expect.poll(() => threadTexts(box)).toEqual([{ top: 'Інструкція від керівника', replies: ['Питання до інструкції'] }, { top: 'Ще одна вказівка', replies: [] }])
 // someone else's comment: no edit / delete menu, but «Відповісти» is there; the own reply keeps its menu
 await expect(box.getByRole('button', { name: 'Дії з коментарем' })).toHaveCount(1)
 await expect(box.getByRole('button', { name: /^Відповісти: / })).toHaveCount(3)
 await box.getByRole('button', { name: 'Відповісти: Іван' }).last().click()
 await box.getByRole('textbox', { name: 'Текст відповіді' }).fill('Зрозуміло')
 await box.getByRole('button', { name: 'Надіслати відповідь', exact: true }).click()
 await expect.poll(() => commands().find(c => c.p_action === 'comment')?.p_args).toEqual({ task_id: 5, version: 3, text: 'Зрозуміло', format: 'markdown', reply_to: 3 })
 await box.getByRole('button', { name: 'Відповісти: Олена' }).click()
 await box.getByRole('textbox', { name: 'Текст відповіді' }).fill('Доповнюю')
 await box.getByRole('button', { name: 'Надіслати відповідь', exact: true }).click()
 await expect.poll(() => commands().filter(c => c.p_action === 'comment').at(-1)?.p_args.reply_to).toBe(2)
 // a new top-level comment is still possible from the same place
 await expect(box.getByLabel('Додати коментар')).toBeVisible()
})

test('РБ-021 (202611290001) a reply to a reply says whom it answers; the line jumps to that comment', async ({ page }) => {
 const uat = person(9, 'UAT Unlinked'), nazar = person(14, 'Назар')
 const target = (c) => ({ id: c.id, deleted: Boolean(c.deleted), text: c.deleted ? null : c.text, actor: c.actor })
 const tesst = { id: 873, text: 'tesst', actor: uat }
 const long = 'Дуже довга відповідь, яку цитують у наступному коментарі і яка не повинна ламати розмітку на вузькому екрані телефона'
 const answered = (e, t) => ({ ...e, reply_target: target(t) })
 await setup(page, { width: 375, details: detailsWith({ events: [
  ev(848, uat, 'теееест', { reply_count: 6 }),
  ev(872, nazar, 'тесссссссстттт', {}, { metadata: { reply_to: 848 } }),
  ev(873, uat, 'tesst', {}, { metadata: { reply_to: 848 } }),
  answered(ev(875, nazar, 'ntttttt', {}, { metadata: { reply_to: 848, reply_to_comment: 873 } }), tesst),
  ev(876, uat, long, {}, { metadata: { reply_to: 848, reply_to_comment: 875 } }),
  answered(ev(877, nazar, 'відповідь на довгу', {}, { metadata: { reply_to: 848, reply_to_comment: 876 } }), { id: 876, text: long, actor: uat }),
  answered(ev(878, uat, 'на видалений', {}, { metadata: { reply_to: 848, reply_to_comment: 880 } }), { id: 880, deleted: true, actor: nazar }),
 ] }) })
 await page.goto('/?task=5'); const d = page.getByRole('dialog')
 const comment = id => d.locator(`.task-comment[data-comment-id="${id}"]`)
 // only replies to replies carry the line; the first replies to the top comment need none
 await expect(d.locator('.task-comment-reply-target')).toHaveCount(3)
 await expect(comment(872).locator('.task-comment-reply-target')).toHaveCount(0)
 await expect(comment(873).locator('.task-comment-reply-target')).toHaveCount(0)
 await expect(comment(875).locator('.task-comment-reply-target')).toHaveText('↪ Відповідь на коментар UAT Unlinked: tesst')
 await expect(comment(878).locator('.task-comment-reply-target')).toHaveText('↪ Відповідь на видалений коментар')
 // only the beginning of the answered comment (10 characters + «…»); a short one is shown whole
 const line = comment(877).locator('.task-comment-reply-target'), quote = line.locator('q')
 await expect(quote).toHaveText(`${long.slice(0, 10).trimEnd()}…`)
 await expect(comment(875).locator('.task-comment-reply-target q')).toHaveText('tesst')
 // nothing sticks out of the comment on a 375 px screen: the label wraps, the short quote stays whole
 expect(await line.evaluate(b => { const c = b.closest('.task-comment').getBoundingClientRect(); return [...b.getClientRects(), ...[...b.querySelectorAll('q, span')].flatMap(x => [...x.getClientRects()])].every(r => r.right <= c.right + 1) })).toBe(true)
 // a plain text line: no button height, border or background, also on hover
 await line.hover()
 const box = await line.evaluate(b => { const st = getComputedStyle(b); return { h: b.getBoundingClientRect().height, minH: st.minHeight, bg: st.backgroundColor, border: st.borderTopWidth } })
 // one or two text lines of 12px, never a 46px button
 expect(box.h).toBeLessThan(40)
 expect(box.minH).toBe('0px')
 expect(box.bg).toBe('rgba(0, 0, 0, 0)')
 expect(box.border).toBe('0px')
 // on a desktop width the whole line is one row of text
 await page.setViewportSize({ width: 1440, height: 1000 })
 expect(await line.evaluate(b => b.getBoundingClientRect().height)).toBeLessThan(20)
 // clicking the line brings the answered comment into view and highlights it
 await comment(875).locator('.task-comment-reply-target').click()
 await expect(comment(873)).toHaveClass(/is-highlighted/)
 await expect(comment(873)).toBeInViewport()
 await expect(comment(873)).not.toHaveClass(/is-highlighted/, { timeout: 4000 })
})
