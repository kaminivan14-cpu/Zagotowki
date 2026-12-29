// Stage 4 browser mocks (no network): the sprint RPCs derived from the task rows a spec already mocks. Since РБ-048 the
// Work module lands on «Активний спринт» and «Планування завдань» replaces «Завдання», so every mocked backend answers
// tasks_sprints / tasks_sprint_data / tasks_sprint_history / tasks_sprint_move_preview (four open sprints from `today`,
// open rows in the active sprint, Backlog rows without a sprint).
// Stage 5 (РБ-055 … РБ-070) reads answer like a backend without a running timer / extra directories: tasks_timer_current
// (no open session), tasks_people (none — the card falls back to the assignable people), tasks_roles (no role directory).
// Stage 5 reads a mock answers with null: the client falls back (no timer, no people directory, local view preferences, no pop-ups)
export const STAGE5_READS = ['tasks_timer_current', 'tasks_people', 'tasks_roles', 'tasks_view_preferences', 'tasks_view_preferences_save', 'tasks_notifications_latest', 'tasks_notification_settings', 'tasks_tags', 'tasks_team']
export const isStage4 = name => ['tasks_sprints', 'tasks_sprint_data', 'tasks_sprint_history', 'tasks_sprint_move_preview', ...STAGE5_READS].includes(name)
export function mockSprints(today = '2030-10-02') {
 const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7))
 return [0, 1, 2, 3].map(i => {
  const d = new Date(Date.UTC(y, m - 1 + i, 1)), yy = d.getUTCFullYear(), mm = d.getUTCMonth() + 1
  return { id: i + 1, year: yy, month: mm, quarter: Math.ceil(mm / 3), state: i === 0 ? 'active' : 'future', closed_at: null, activated_at: null,
   month_start: `${yy}-${String(mm).padStart(2, '0')}-01`, month_end: new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10) }
 })
}
// The older mocks answered every view mode with the same rows: the derived rows match every mode (mine / team /
// relevant) unless a row says otherwise. A `parent_ref` without its parent row becomes that parent (closed / context),
// and `progress` without the subtask rows becomes the subtask distribution of the row's sprint.
export function sprintRows(items = []) {
 const base = (items || []).map(r => ({ ...r, status: ['planned', 'unplanned'].includes(r.status) ? 'todo' : r.status === 'paused' ? 'in_progress' : r.status }))
 const ids = new Set(base.map(r => r.id))
 const parents = [...new Map(base.filter(r => r.parent_ref && !ids.has(r.parent_ref.id)).map(r => [r.parent_ref.id, { id: r.parent_ref.id, title: r.parent_ref.title, status: r.parent_ref.status, priority: 'medium', parent_task_id: null, in_scope: false }])).values()]
 const rows = [...base.map(r => (r.parent_ref && !(r.parent_task_id ?? r.tree_parent_id) ? { ...r, parent_task_id: r.parent_ref.id } : r)), ...parents]
 const sprintOf = r => ('sprint_id' in r ? r.sprint_id : r.status === 'backlog' ? null : 1)
 return rows.map(r => {
  const parent = r.parent_task_id ?? r.tree_parent_id ?? null
  const kids = rows.filter(c => (c.parent_task_id ?? c.tree_parent_id) === r.id && c.status !== 'cancelled')
  return {
   in_scope: true, mine: true, team: true, relevant: true, can_edit: true, can_status: true, can_cancel: true, sprint_transfer_count: 0, checklist: [], ...r,
   sprint_id: sprintOf(r), parent_task_id: parent, assigned_to_employee_id: r.assigned_to_employee_id ?? r.assignee?.id ?? null,
   child_sprints: r.progress?.total ? [{ sprint_id: sprintOf(r), total: r.progress.total, done: r.progress.done }]
    : kids.length ? [{ sprint_id: sprintOf(r), total: kids.length, done: kids.filter(c => c.status === 'completed').length }] : [],
  }
 })
}
export function stage4Data(name, args = {}, { items = [], today = '2030-10-02', employeeId = 6, zone = 'Europe/Warsaw', assignees, departments } = {}) {
 if (STAGE5_READS.includes(name)) return null
 const sprints = mockSprints(today)
 if (name === 'tasks_sprints') return { today, now: `${today}T09:00:00Z`, zone, current_month: sprints[0].month_start, current_sprint_id: 1, sprints }
 if (name === 'tasks_sprint_data') {
  const rows = sprintRows(items)
  return { today, now: `${today}T09:00:00Z`, zone, employee_id: employeeId, team_available: true, current_sprint_id: 1, sprints, rows,
   assignees: assignees || [...new Map(rows.filter(r => r.assignee).map(r => [r.assignee.id, { ...r.assignee, active: true }])).values()], departments: departments || [] }
 }
 if (name === 'tasks_sprint_history') return { today, employee_id: employeeId, team_available: true, sprints: [], departments: [] }
 if (name === 'tasks_sprint_move_preview') {
  const ids = args.p_query?.task_ids || []
  return { task_ids: ids, roots: ids.map(id => ({ id, deadline_at: null, status: 'todo' })), subtasks: 0, with_deadline: 0, active_state: [], generated: [], unassigned: [], denied: [], closed: [], target_open: true }
 }
 return null
}
