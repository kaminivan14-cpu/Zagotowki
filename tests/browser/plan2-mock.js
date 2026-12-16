import { isStage4, stage4Data } from './stage4-mock.js'
// Shared mocked backend for the Plan 2 browser specs (no network, no screenshots).
// `overrides[name](args)` replaces the response of one RPC; every request is recorded in `calls`.
const user = { id: '20000000-0000-4000-8000-000000000006', email: 'stage1@example.invalid', aud: 'authenticated', role: 'authenticated' }
export const person = (id, name) => ({ id, name, avatar_path: null })
export const row = (id, title, extra = {}) => ({ id, title, status: 'planned', priority: 'medium', urgency: 'normal', estimated_minutes: 30, actual_minutes: 0, deadline_at: '2030-10-20T15:00:00Z', overdue: false, assigned_to_employee_id: 6, created_by_employee_id: 6, assignee: person(6, 'Олена'), category: null, checklist: [], version: 3, description: '', parent_task_id: null, tree_parent_id: null, depth: 0, match: true, progress: null, ...extra })

export async function setup(page, { width = 1440, views = { my: 7, team: 0, relevant: 123, all: 999 }, details, overrides = {}, caps: extraCaps = [], path = '/' } = {}) {
 await page.setViewportSize({ width, height: 1000 })
 const calls = [], caps = ['tasks.access', 'tasks.create.self', 'tasks.assign', 'tasks.plan.scope', 'tasks.read.scope', 'worktime.self', ...extraCaps]
 const exp = Math.floor(Date.now() / 1000) + 3600, b = v => Buffer.from(JSON.stringify(v)).toString('base64url')
 await page.addInitScript(s => localStorage.setItem('sb-auth-tests-auth-token', JSON.stringify(s)), { access_token: `${b({ alg: 'HS256' })}.${b({ sub: user.id, exp, role: 'authenticated' })}.test`, refresh_token: 'test', expires_at: exp, expires_in: 3600, token_type: 'bearer', user })
 await page.routeWebSocket(/.*/, s => s.close())
 const rows = [row(1, 'Корінь', { progress: { done: 1, total: 2, percent: 50 } }), row(2, 'Закрите', { status: 'completed', parent_task_id: 1, tree_parent_id: 1, depth: 1 }), row(3, 'Ідея', { status: 'backlog', assigned_to_employee_id: null, assignee: null, deadline_at: null })]
 await page.route('**/*', async r => {
  const req = r.request(), url = new URL(req.url())
  if (url.origin === 'http://127.0.0.1:5173') return r.continue()
  if (url.hostname !== 'auth-tests.supabase.co') return r.abort()
  const name = url.pathname.split('/').at(-1), args = req.postDataJSON() || {}; calls.push({ name, args }); let data
  if (overrides[name]) { const o = await overrides[name](args); if (typeof o?.status === 'number') return r.fulfill({ status: o.status, contentType: 'application/json', body: JSON.stringify(o.body) }); data = o }
  else if (name === 'user') data = user
  else if (name === 'auth_employee_profile') data = [{ id: 6, name: 'Олена Коваль', role: 'manager', active: true, auth_user_id: user.id, location_id: 1 }]
  else if (name === 'auth_capabilities') data = caps
  else if (name === 'worktime_current') data = null
  else if (name === 'tasks_context') data = { employee_id: 6, today: '2030-10-02', capabilities: caps, categories: [], category_history: [], departments: [], settings: { company_timezone: 'Europe/Warsaw' } }
  else if (name === 'tasks_assignable_people') data = [person(6, 'Олена Коваль'), person(8, 'Іван')]
  else if (name === 'tasks_execution_state') data = { current: null, next: null, critical: [], locations: [], task_count: 0, planned_minutes: 0, capacity_minutes: 360 }
  else if (name === 'tasks_result_inbox') data = []
  else if (name === 'tasks_notifications_unread') data = 0
  else if (isStage4(name)) {
   // Stage 4: the planning / active sprint pages read the same rows as the former list (its override, if any)
   const list = overrides.tasks_list ? await overrides.tasks_list({ p_query: { show_closed: true, page_size: 50 } }) : null
   data = stage4Data(name, args, { items: list ? list.items || [] : rows, assignees: list?.assignees, departments: list?.departments, today: '2030-10-02' })
  }
  else if (name === 'tasks_list') {
   const q = args.p_query, items = rows.filter(t => q.show_closed || !['completed', 'cancelled'].includes(t.status))
   data = { items, total: items.filter(t => !t.tree_parent_id).length, matching: items.length, page: 1, page_size: 10, counts: { all: 3, active: 2, completed: 1, overdue: 0 }, views, show_closed: q.show_closed, team_available: false, assignees: [] }
  } else if (name === 'tasks_details') data = details ? details(args.p_task) : { task: rows.find(t => t.id === args.p_task) || rows[0], checklist: [], events: [], events_total: 0, permissions: { edit: true, assign: true, delete: true, attach: true, checklist: true, checklist_toggle: true } }
  else if (name === 'tasks_command') data = { id: args.p_args.task_id || 99, version: 4, title: 'x', status: args.p_args.status || 'planned' }
  else data = null
  return r.fulfill({ contentType: 'application/json', body: JSON.stringify(data) })
 })
 await page.goto(path)
 if (path === '/') await page.getByRole('navigation', { name: 'Розділи роботи' }).getByRole('button', { name: 'Планування завдань', exact: true }).click()
 return { calls, commands: () => calls.filter(c => c.name === 'tasks_command').map(c => c.args) }
}
export const detailsWith = extra => id => ({
 task: row(id, 'Завдання з чек-листом', { status: 'planned' }), assignee: person(6, 'Олена'), creator: person(6, 'Олена'), ancestors: [], children: [], children_hidden: 0, incomplete_children: 0, progress: null, attachments: [], dependencies: [],
 permissions: { edit: true, assign: true, delete: true, attach: true, work: true, checklist: true, checklist_toggle: true },
 checklist: [{ id: 11, text: 'Перший', completed: false, sort_order: 0 }, { id: 12, text: 'Другий', completed: true, sort_order: 1 }, { id: 13, text: 'Третій', completed: false, sort_order: 2 }],
 events: [], events_total: 12, ...extra,
})

