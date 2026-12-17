import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { workDatabase } from './helpers/work-db.mjs'
import { completeTask } from './helpers/stage3.mjs'

// Stage 4 — monthly sprints on the real migration chain in PGlite (РБ-042, РБ-045 … РБ-049, РБ-053; У-036 … У-039,
// У-043, У-050 … У-052; П-18, П-21, П-22, П-25). Company time zone Europe/Warsaw. "Today" is pinned per test by
// replacing app_private.task_today() in this disposable database; rollovers get an explicit instant.
// Fixture (helpers/work-db.mjs): 1 specialist (other location), 2 manager, 5 specialist reporting to 2, 6 administrator.
async function sdb(today = '2026-12-16', extra = '') {
 const h = await workDatabase(extra)
 h.today = async d => h.db.exec(`RESET ROLE; CREATE OR REPLACE FUNCTION app_private.task_today() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT '${d}'::date $$;`)
 await h.today(today)
 h.maintain = async iso => (await h.sql('SELECT app_private.sprint_maintain($1::timestamptz) v', [iso]))[0].v
 h.sprints = async () => (await h.sql(`SELECT to_char(month_start,'YYYY-MM') m,state FROM public."Task_sprints" ORDER BY month_start`)).map(r => `${r.m} ${r.state}`)
 h.sid = async m => (await h.sql(`SELECT id FROM public."Task_sprints" WHERE month_start=($1||'-01')::date`, [m]))[0]?.id
 h.row = async id => (await h.sql(`SELECT t.id,t.status,t.deadline_at,t.version,t.sprint_transfer_count n,t.assigned_to_employee_id,to_char(s.month_start,'YYYY-MM') sprint
  FROM public."Tasks" t LEFT JOIN public."Task_sprints" s ON s.id=t.sprint_id WHERE t.id=$1`, [id]))[0]
 h.path = async id => (await h.sql(`SELECT m.reason,coalesce(to_char(f.month_start,'YYYY-MM'),'-') f,coalesce(to_char(s.month_start,'YYYY-MM'),'-') t,m.actor_employee_id actor,m.deadline_before
  FROM public."Task_sprint_memberships" m LEFT JOIN public."Task_sprints" f ON f.id=m.from_sprint_id LEFT JOIN public."Task_sprints" s ON s.id=m.to_sprint_id WHERE m.task_id=$1 ORDER BY m.id`, [id]))
 h.count = async (q, p = []) => (await h.sql(`SELECT count(*)::int n FROM ${q}`, p))[0].n
 h.move = async (task, sprint, extra = {}) => { const t = await h.row(task.id ?? task); return h.cmd('sprint_move', { task_id: t.id, version: t.version, sprint, ...extra }) }
 h.status = async (task, status, extra = {}) => { const t = await h.row(task.id ?? task); return h.cmd('status', { task_id: t.id, version: t.version, status, ...extra }) }
 return h
}
const at = (day, time = '12:00') => `${day}T${time}:00+01:00` // Warsaw winter time

test('РБ-042 / У-036: current + 3 months, idempotent, deadline months beyond the horizon (П-25), stable month data, immutable rows', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 const first = await h.maintain('2026-12-16T10:00:00Z')
 assert.equal(first.created, 4)
 assert.deepEqual(await h.sprints(), ['2026-12 active', '2027-01 future', '2027-02 future', '2027-03 future'])
 const ids = await h.sql('SELECT id FROM public."Task_sprints" ORDER BY id')
 const again = await h.maintain('2026-12-16T10:15:00Z'); await h.maintain('2026-12-16T23:00:00Z')
 assert.equal(again.created, 0); assert.deepEqual(await h.sql('SELECT id FROM public."Task_sprints" ORDER BY id'), ids, 'repeated runs create nothing')
 const [dec] = await h.sql(`SELECT year,month,quarter,to_char(month_start,'YYYY-MM-DD') s,to_char(month_end,'YYYY-MM-DD') e FROM public."Task_sprints" WHERE month_start='2026-12-01'`)
 assert.deepEqual(dec, { year: 2026, month: 12, quarter: 4, s: '2026-12-01', e: '2026-12-31' })
 const [feb] = await h.sql(`SELECT quarter,to_char(month_end,'YYYY-MM-DD') e FROM public."Task_sprints" WHERE month_start='2027-02-01'`)
 assert.deepEqual(feb, { quarter: 1, e: '2027-02-28' }, 'February of a common year')
 await h.sql(`SELECT app_private.sprint_ensure('2028-02-01','horizon','2026-12-16')`)
 assert.equal((await h.sql(`SELECT to_char(month_end,'YYYY-MM-DD') e FROM public."Task_sprints" WHERE month_start='2028-02-01'`))[0].e, '2028-02-29', 'leap February')
 await assert.rejects(h.sql(`SELECT app_private.sprint_ensure('2026-11-01','horizon','2026-12-16')`), /SPRINT_PAST/)
 // П-25: a deadline beyond the horizon creates that month in advance; the task never lands in Backlog
 await h.as(2)
 const far = await h.cmd('create', { title: 'Далекий', assigned_to_employee_id: 5, deadline_at: at('2027-08-10') })
 assert.equal((await h.row(far.id)).sprint, '2027-08')
 assert.equal((await h.sql(`SELECT created_reason r FROM public."Task_sprints" WHERE month_start='2027-08-01'`))[0].r, 'deadline')
 await h.as(2)
 const list = await h.rpc('tasks_sprints')
 assert.deepEqual(list.sprints.map(s => `${s.month_start} ${s.state}`), ['2026-12-01 active', '2027-01-01 future', '2027-02-01 future', '2027-03-01 future', '2027-08-01 future', '2028-02-01 future'])
 assert.equal(list.current_sprint_id, await h.sid('2026-12'))
 // rows are system-managed: never deleted, identity never changes; no direct client access
 await assert.rejects(h.sql(`UPDATE public."Task_sprints" SET month=11 WHERE month_start='2027-01-01'`), /SPRINT_IMMUTABLE|task_sprints_month/)
 await assert.rejects(h.sql(`DELETE FROM public."Task_sprints" WHERE month_start='2027-03-01'`), /SPRINT_IMMUTABLE/)
 await h.as(2)
 for (const table of ['Task_sprints', 'Task_sprint_memberships', 'Task_sprint_snapshots']) await assert.rejects(h.db.query(`SELECT * FROM public."${table}"`), /permission denied/)
 await assert.rejects(h.db.query(`SELECT app_private.sprint_maintain(now())`), /permission denied/)
})

test('company time zone at the month boundary: 31.12 23:59 vs 01.01 00:00, DST (CEST) and February', async t => {
 const h = await sdb('2026-12-31'); t.after(() => h.db.close())
 await h.maintain('2026-12-31T22:59:00Z') // 23:59 in Warsaw
 assert.deepEqual(await h.sprints(), ['2026-12 active', '2027-01 future', '2027-02 future', '2027-03 future'])
 await h.as(2)
 const late = await h.cmd('create', { title: 'О 23:59', assigned_to_employee_id: 5, deadline_at: '2026-12-31T22:59:00Z' })
 const early = await h.cmd('create', { title: 'О 00:00', assigned_to_employee_id: 5, deadline_at: '2026-12-31T23:00:00Z' })
 assert.equal((await h.row(late.id)).sprint, '2026-12'); assert.equal((await h.row(early.id)).sprint, '2027-01')
 await h.today('2027-01-01')
 await h.maintain('2026-12-31T23:00:00Z') // 00:00 in Warsaw
 assert.deepEqual(await h.sprints(), ['2026-12 completed', '2027-01 active', '2027-02 future', '2027-03 future', '2027-04 future'])
 assert.equal((await h.row(late.id)).sprint, '2027-01')
 // through February (28 days) into spring time: 1 April 00:00 CEST = 31 March 22:00 UTC
 await h.today('2027-02-01'); await h.maintain('2027-01-31T23:00:00Z')
 await h.today('2027-03-01'); await h.maintain('2027-02-28T23:00:00Z')
 await h.today('2027-03-31'); await h.maintain('2027-03-31T21:59:00Z')
 assert.equal((await h.sprints()).find(s => s.startsWith('2027-03')), '2027-03 active', '23:59 CEST still March')
 await h.today('2027-04-01'); await h.maintain('2027-03-31T22:00:00Z')
 assert.deepEqual((await h.sprints()).slice(0, 5), ['2026-12 completed', '2027-01 completed', '2027-02 completed', '2027-03 completed', '2027-04 active'])
 // autumn: 1 November 00:00 CET = 31 October 23:00 UTC
 assert.equal((await h.sql(`SELECT to_char(('2027-10-31T23:00:00Z'::timestamptz AT TIME ZONE app_private.sprint_zone())::date,'YYYY-MM-DD') d`))[0].d, '2027-11-01')
 assert.equal((await h.sql(`SELECT to_char(('2027-10-31T22:59:00Z'::timestamptz AT TIME ZONE app_private.sprint_zone())::date,'YYYY-MM-DD') d`))[0].d, '2027-10-31')
})

test('РБ-045 / У-037 / П-18 / У-050: 1 January — open tasks incl. On hold move with ↪ 1, status and deadline kept, Done / Cancelled stay, no notification, one snapshot', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 await h.maintain('2026-12-16T10:00:00Z'); await h.as(2)
 const mk = (title, extra = {}) => h.cmd('create', { title, assigned_to_employee_id: 5, deadline_at: at('2026-12-14'), ...extra })
 const a = await mk('A to do (прострочене)')
 const b = await mk('B в роботі'); await h.status(b, 'in_progress')
 const c = await mk('C на перевірці'); await h.status(c, 'in_progress'); await h.status(c, 'review')
 const d = await mk('D призупинено'); await h.status(d, 'on_hold', { reason: 'Чекаємо' })
 const e = await mk('E виконано'); await completeTask(h.cmd, e.id, e.version)
 const f = await mk('F скасовано'); await h.status(f, 'cancelled')
 const g = await h.cmd('create', { title: 'G без дедлайну', assigned_to_employee_id: 5, deadline_at: null })
 const idea = await h.cmd('create', { title: 'Ідея', sprint: 'backlog' })
 const before = await h.sql('SELECT id,status,deadline_at FROM public."Tasks" ORDER BY id')
 const notes = await h.count('public."Task_notifications"')
 await h.today('2027-01-01')
 const run = await h.maintain('2026-12-31T23:00:00Z')
 assert.equal(run.closed.length, 1); assert.deepEqual(await h.sprints(), ['2026-12 completed', '2027-01 active', '2027-02 future', '2027-03 future', '2027-04 future'])
 for (const x of [a, b, c, d, g]) { const r = await h.row(x.id); assert.equal(r.sprint, '2027-01', x.title); assert.equal(r.n, 1, `↪ 1 ${x.title}`) }
 for (const x of [e, f]) { const r = await h.row(x.id); assert.equal(r.sprint, '2026-12'); assert.equal(r.n, 0) }
 assert.equal((await h.row(idea.id)).sprint, null)
 assert.deepEqual(await h.sql('SELECT id,status,deadline_at FROM public."Tasks" ORDER BY id'), before, 'statuses and deadlines unchanged (У-050)')
 assert.equal(await h.count('public."Task_notifications"'), notes, 'no notification for automatic transfers')
 const [ev] = await h.sql(`SELECT metadata FROM public."Task_events" WHERE task_id=$1 AND event_type='TASK_SPRINT_CHANGED'`, [a.id])
 assert.equal(ev.metadata.automatic, true); assert.equal(ev.metadata.sprint_reason, 'rollover'); assert.equal(ev.metadata.transfer_count, 1)
 assert.equal(ev.metadata.from_sprint.month_start, '2026-12-01'); assert.equal(ev.metadata.to_sprint.month_start, '2027-01-01')
 assert.deepEqual((await h.path(a.id)).map(p => `${p.reason} ${p.f}→${p.t} ${p.actor}`), ['rollover 2026-12→2027-01 null'])
 assert.deepEqual((await h.details(a.id)).sprint_path.map(p => `${p.reason} ${p.to?.month_start}`), ['created 2026-12-01', 'rollover 2027-01-01'])
 const [snap] = await h.sql(`SELECT planned,done,cancelled,moved,removed,percent,items FROM public."Task_sprint_snapshots"`)
 assert.deepEqual({ ...snap, items: undefined }, { planned: 7, done: 1, cancelled: 1, moved: 5, removed: 0, percent: 17, items: undefined })
 // У-032: Cancelled is in neither part — 1 / (1 + 5) = 17 %, not 1 / 7 = 14 % (planned) nor 1 / 6 with cancelled as done
 assert.equal(snap.percent, Math.round(100 * snap.done / (snap.done + snap.moved))); assert.notEqual(snap.percent, Math.round(100 * snap.done / snap.planned))
 const grp = Object.fromEntries(snap.items.map(i => [i.task_id, i.group]))
 assert.deepEqual([a, b, c, d, e, f, g].map(x => grp[x.id]), ['moved', 'moved', 'moved', 'moved', 'done', 'cancelled', 'moved'])
 assert.equal(snap.items.find(i => i.task_id === d.id).status, 'on_hold'); assert.equal(snap.items.find(i => i.task_id === f.id).cancelled_by, 2)
 // idempotent: a second (and a concurrent-retry) run changes nothing
 const counts = async () => [await h.count('public."Task_sprint_memberships"'), await h.count('public."Task_events"'), await h.count('public."Task_sprint_snapshots"'), await h.count('public."Task_sprints"')]
 const c1 = await counts(); await h.maintain('2026-12-31T23:15:00Z'); await h.maintain('2027-01-01T09:00:00Z')
 assert.deepEqual(await counts(), c1); assert.equal((await h.row(a.id)).n, 1)
 // the snapshot never changes afterwards, even when the task does
 await h.as(2); await completeTask(h.cmd, a.id, (await h.row(a.id)).version)
 assert.deepEqual((await h.sql(`SELECT planned,done,moved FROM public."Task_sprint_snapshots"`))[0], { planned: 7, done: 1, moved: 5 })
 await assert.rejects(h.sql(`UPDATE public."Task_sprint_snapshots" SET done=2`), /APPEND_ONLY/)
 await assert.rejects(h.sql(`DELETE FROM public."Task_sprint_memberships"`), /APPEND_ONLY/)
 // the overdue task keeps its status and deadline in January and is overdue there (У-050, РБ-050)
 await h.as(5); const data = await h.rpc('tasks_sprint_data', ['{}'])
 const rb = data.rows.find(r => r.id === b.id); assert.equal(rb.status, 'in_progress'); assert.equal(rb.overdue, true); assert.equal(rb.sprint_transfer_count, 1)
 assert.equal(data.rows.find(r => r.id === d.id).overdue, false, 'On hold is never overdue (У-031)')
 assert.deepEqual(rb.sprint_path, ['2026-12-01', '2027-01-01'])
})

test('missed rollovers: the next run closes every missed month in order, one snapshot each, no duplicates', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 await h.maintain('2026-12-16T10:00:00Z'); await h.as(2)
 const a = await h.cmd('create', { title: 'Довге', assigned_to_employee_id: 5, deadline_at: at('2026-12-20') })
 const j = await h.cmd('create', { title: 'Січневе', assigned_to_employee_id: 5, deadline_at: at('2027-01-20') })
 await h.today('2027-02-03') // the scheduler was down on 1 January and 1 February
 const run = await h.maintain('2027-02-03T08:00:00Z')
 assert.deepEqual(run.closed.map(c => c.month_start), ['2026-12-01', '2027-01-01'])
 assert.deepEqual((await h.sprints()).slice(0, 3), ['2026-12 completed', '2027-01 completed', '2027-02 active'])
 assert.ok((await h.sprints()).includes('2027-05 future'), 'horizon follows the current month')
 const ra = await h.row(a.id); assert.equal(ra.sprint, '2027-02'); assert.equal(ra.n, 2)
 assert.deepEqual((await h.path(a.id)).map(p => `${p.f}→${p.t}`), ['2026-12→2027-01', '2027-01→2027-02'])
 assert.equal((await h.row(j.id)).n, 1)
 const snaps = await h.sql(`SELECT to_char(s.month_start,'YYYY-MM') m,n.planned,n.moved FROM public."Task_sprint_snapshots" n JOIN public."Task_sprints" s ON s.id=n.sprint_id ORDER BY 1`)
 assert.deepEqual(snaps, [{ m: '2026-12', planned: 1, moved: 1 }, { m: '2027-01', planned: 2, moved: 2 }])
 const before = await h.count('public."Task_sprint_memberships"')
 await h.maintain('2027-02-03T08:15:00Z'); assert.equal(await h.count('public."Task_sprint_memberships"'), before)
})

test('У-039 / У-043 / У-052 / П-22: Backlog ↔ sprint, confirmation, forbidden active states, subtree, no move into a closed sprint, rights', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 await h.maintain('2026-12-16T10:00:00Z'); await h.as(2)
 const feb = await h.sid('2027-02'), mar = await h.sid('2027-03'), dec = await h.sid('2026-12')
 // Backlog → sprint: Backlog → To do, deadline stays empty
 let idea = await h.cmd('create', { title: 'Ідея', sprint: 'backlog', assigned_to_employee_id: 5 })
 assert.equal(idea.status, 'backlog'); assert.equal(idea.sprint_id, null)
 idea = await h.move(idea, feb); assert.equal(idea.status, 'todo'); assert.equal(idea.sprint_id, feb); assert.equal(idea.deadline_at, null)
 const ev = (await h.details(idea.id)).events.find(e => e.event_type === 'TASK_STATUS_CHANGED')
 assert.equal(ev.metadata.from, 'backlog'); assert.equal(ev.metadata.to_sprint.id, feb)
 idea = await h.move(idea, 'backlog'); assert.equal(idea.status, 'backlog'); assert.equal(idea.sprint_id, null)
 // unassigned Backlog task cannot become To do
 const loose = await h.cmd('create', { title: 'Без виконавця', sprint: 'backlog' })
 await assert.rejects(h.move(loose, feb), /BACKLOG_ASSIGNEE_REQUIRED/)
 // a deadline is cleared only after confirmation; the old deadline is kept in the history
 const dl = await h.cmd('create', { title: 'З дедлайном', assigned_to_employee_id: 5, deadline_at: at('2026-12-20') })
 await assert.rejects(h.move(dl, 'backlog'), /BACKLOG_DEADLINE_CONFIRM/)
 await assert.rejects(h.status(dl, 'backlog'), /BACKLOG_DEADLINE_CONFIRM/)
 const cleared = await h.status(dl, 'backlog', { confirm: true })
 assert.equal(cleared.status, 'backlog'); assert.equal(cleared.deadline_at, null); assert.equal(cleared.sprint_id, null)
 assert.ok((await h.path(dl.id)).at(-1).deadline_before, 'old deadline recorded')
 // П-22: In progress / Review / On hold never go to Backlog (move and status alike)
 const busy = await h.cmd('create', { title: 'В роботі', assigned_to_employee_id: 5 }); await h.status(busy, 'in_progress')
 await assert.rejects(h.move(busy, 'backlog', { confirm: true }), /BACKLOG_ACTIVE_STATE/)
 await assert.rejects(h.status(busy, 'backlog', { confirm: true }), /BACKLOG_ACTIVE_STATE/)
 // У-052: a parent goes to Backlog with its subtasks of the same sprint; the subtask of January stays; preview counts
 const parent = await h.cmd('create', { title: 'Батько', assigned_to_employee_id: 5, deadline_at: at('2026-12-22') })
 const kid1 = await h.cmd('create', { title: 'Дитина грудень', assigned_to_employee_id: 5, parent_task_id: parent.id, deadline_at: at('2026-12-21') })
 const kid2 = await h.cmd('create', { title: 'Дитина січень', assigned_to_employee_id: 5, parent_task_id: parent.id, deadline_at: at('2027-01-21') })
 const pre = await h.rpc('tasks_sprint_move_preview', [JSON.stringify({ task_ids: [parent.id], sprint: 'backlog' })])
 assert.deepEqual(pre.task_ids, [parent.id, kid1.id]); assert.equal(pre.subtasks, 1); assert.equal(pre.with_deadline, 2); assert.deepEqual(pre.active_state, [])
 const moved = await h.move(parent, 'backlog', { confirm: true })
 assert.deepEqual(moved.moved_task_ids, [parent.id, kid1.id])
 for (const id of [parent.id, kid1.id]) { const r = await h.row(id); assert.equal(r.status, 'backlog'); assert.equal(r.deadline_at, null); assert.equal(r.sprint, null) }
 assert.equal((await h.row(kid2.id)).sprint, '2027-01')
 // a busy subtask of the same sprint blocks the parent (П-22 applies to the subtasks as well)
 const p2 = await h.cmd('create', { title: 'Батько 2', assigned_to_employee_id: 5, deadline_at: null })
 const k2 = await h.cmd('create', { title: 'Зайнята дитина', assigned_to_employee_id: 5, parent_task_id: p2.id, deadline_at: null }); await h.status(k2, 'in_progress')
 assert.deepEqual((await h.rpc('tasks_sprint_move_preview', [JSON.stringify({ task_ids: [p2.id], sprint: 'backlog' })])).active_state, [k2.id])
 await assert.rejects(h.move(p2, 'backlog'), /BACKLOG_ACTIVE_STATE/)
 // between sprints: status and deadline kept (У-043); the parent drags its subtasks of the same sprint only
 const rev = await h.cmd('create', { title: 'На перевірці', assigned_to_employee_id: 5, deadline_at: at('2026-12-23') }); await h.status(rev, 'in_progress'); await h.status(rev, 'review')
 const revKid = await h.cmd('create', { title: 'Під перевіркою', assigned_to_employee_id: 5, parent_task_id: rev.id, deadline_at: at('2026-12-23') })
 const r1 = await h.row(rev.id)
 const m1 = await h.move(rev, mar)
 assert.equal(m1.status, 'review'); assert.equal(new Date(m1.deadline_at).getTime(), r1.deadline_at.getTime()); assert.equal(m1.sprint_id, mar); assert.equal((await h.row(revKid.id)).sprint, '2027-03')
 assert.equal((await h.details(rev.id)).events.filter(e => e.event_type === 'TASK_SPRINT_CHANGED').length, 1)
 assert.equal((await h.path(rev.id)).at(-1).reason, 'manual')
 // bulk: three tasks into March in one operation
 const bulk = []; for (const n of [1, 2, 3]) bulk.push(await h.cmd('create', { title: `Масове ${n}`, assigned_to_employee_id: 5 }))
 const res = await h.cmd('sprint_move_bulk', { task_ids: bulk.map(x => x.id), sprint: mar })
 assert.equal(res.moved, 3); for (const x of bulk) assert.equal((await h.row(x.id)).sprint, '2027-03')
 // no notification for any sprint move; the Backlog → To do status change notifies as in Stage 3
 assert.equal(await h.count(`public."Task_notifications" n JOIN public."Task_events" e ON e.id=n.event_id WHERE e.event_type='TASK_SPRINT_CHANGED'`), 0)
 // rights: edit right required; the assignee without it cannot move; an unrelated employee sees nothing
 await h.as(5); await assert.rejects(h.move(bulk[0], feb), /TASKS_DENIED/)
 await h.as(1); await assert.rejects(h.move(bulk[0], feb), /TASKS_DENIED/)
 await assert.rejects(h.rpc('tasks_sprint_move_preview', [JSON.stringify({ task_ids: [bulk[0].id], sprint: feb })]), /TASKS_DENIED/)
 // a completed sprint is never a destination
 await h.today('2027-01-01'); await h.maintain('2026-12-31T23:00:00Z'); await h.as(2)
 await assert.rejects(h.move(bulk[1], dec), /SPRINT_CLOSED/)
 await assert.rejects(h.cmd('create', { title: 'У минулий', assigned_to_employee_id: 5, sprint: dec }), /SPRINT_CLOSED/)
 await assert.rejects(h.cmd('sprint_move', { task_id: bulk[1].id, version: 1, sprint: 'march' }), /INVALID_ARGUMENTS/)
})

test('У-038: creation defaults — deadline month, past → active, none → active / chosen, explicit Backlog, subtasks, П-21 no silent move', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 await h.maintain('2026-12-16T10:00:00Z'); await h.as(2)
 const feb = await h.sid('2027-02')
 const jan = await h.cmd('create', { title: 'Січень', assigned_to_employee_id: 5, deadline_at: at('2027-01-20') })
 assert.equal((await h.row(jan.id)).sprint, '2027-01')
 const none = await h.cmd('create', { title: 'Без дедлайну', assigned_to_employee_id: 5, deadline_at: null })
 assert.equal(none.deadline_at, null); assert.equal((await h.row(none.id)).sprint, '2026-12')
 const past = await h.cmd('create', { title: 'Минуле', assigned_to_employee_id: 5, deadline_at: at('2026-11-05') })
 assert.equal((await h.row(past.id)).sprint, '2026-12', 'a past deadline goes to the active sprint')
 const chosen = await h.cmd('create', { title: '+ Завдання в лютому', assigned_to_employee_id: 5, deadline_at: null, sprint: feb })
 assert.equal((await h.row(chosen.id)).sprint, '2027-02')
 const legacy = await h.cmd('create', { title: 'Старий клієнт', assigned_to_employee_id: 5 }) // no deadline key → +7 days (unchanged API)
 assert.equal((await h.row(legacy.id)).sprint, '2026-12'); assert.ok(legacy.deadline_at)
 const back = await h.cmd('create', { title: 'Беклог', sprint: 'backlog' })
 assert.equal(back.status, 'backlog'); assert.equal(back.sprint_id, null)
 await assert.rejects(h.cmd('create', { title: 'Беклог з дедлайном', sprint: 'backlog', deadline_at: at('2027-01-02') }), /BACKLOG_DEADLINE/)
 await assert.rejects(h.cmd('create', { title: 'Беклог з дедлайном', status: 'backlog', deadline_at: at('2027-01-02') }), /BACKLOG_DEADLINE/)
 // subtasks without a deadline follow the parent; a parent in Backlog keeps them in Backlog
 const sub = await h.cmd('create', { title: 'Підзавдання', assigned_to_employee_id: 5, parent_task_id: chosen.id, deadline_at: null })
 assert.equal((await h.row(sub.id)).sprint, '2027-02')
 const subB = await h.cmd('create', { title: 'Підзавдання беклогу', assigned_to_employee_id: 5, parent_task_id: back.id, deadline_at: null })
 assert.equal(subB.status, 'backlog'); assert.equal((await h.row(subB.id)).sprint, null)
 // П-21: a new deadline in another month never moves the task by itself
 const r = await h.row(none.id)
 await h.cmd('update', { task_id: none.id, version: r.version, deadline_at: at('2027-03-10') })
 assert.equal((await h.row(none.id)).sprint, '2026-12')
 // У-036 / П-25: a deadline moved beyond the horizon creates that month's sprint at once; the task still stays (П-21)
 const r2 = await h.row(none.id)
 await h.cmd('update', { task_id: none.id, version: r2.version, deadline_at: at('2027-10-05') })
 assert.equal((await h.row(none.id)).sprint, '2026-12')
 assert.equal((await h.sql(`SELECT created_reason r FROM public."Task_sprints" WHERE month_start='2027-10-01'`))[0]?.r, 'deadline')
 // a Backlog task that gets a deadline goes to that month as To do (У-039)
 const assignedIdea = await h.cmd('create', { title: 'Ідея з виконавцем', sprint: 'backlog', assigned_to_employee_id: 5 })
 await h.cmd('update', { task_id: assignedIdea.id, version: assignedIdea.version, deadline_at: at('2027-03-10') })
 const ai = await h.row(assignedIdea.id); assert.equal(ai.status, 'todo'); assert.equal(ai.sprint, '2027-03')
 assert.equal((await h.path(assignedIdea.id)).at(-1).reason, 'deadline')
 await assert.rejects(h.cmd('update', { task_id: back.id, version: back.version, deadline_at: at('2027-03-10') }), /BACKLOG_ASSIGNEE_REQUIRED/)
 // To do in Backlog → active sprint without a deadline; leaving Backlog no longer needs a deadline (set_backlog)
 const idea2 = await h.cmd('create', { title: 'Ідея 2', sprint: 'backlog', assigned_to_employee_id: 5 })
 const todo = await h.status(idea2, 'todo'); assert.equal(todo.sprint_id, await h.sid('2026-12')); assert.equal(todo.deadline_at, null)
 const idea3 = await h.cmd('create', { title: 'Ідея 3', sprint: 'backlog', assigned_to_employee_id: 5 })
 const out = await h.cmd('set_backlog', { task_id: idea3.id, version: idea3.version, backlog: false })
 assert.equal(out.status, 'todo'); assert.equal((await h.row(idea3.id)).sprint, '2026-12')
})

test('recurring instances use the occurrence month; process steps the deadline month (or active), never Backlog', async t => {
 const h = await sdb('2026-12-20'); t.after(() => h.db.close())
 await h.maintain('2026-12-20T10:00:00Z'); await h.as(2)
 const tpl = await h.cmd('recurring_create', { template: { title: 'Щотижня', assigned_to_employee_id: 5, recurrence: { time: '11:00', frequency: 'weekly', days_of_week: [1, 3], starts_on: '2026-12-01' } } })
 await h.db.exec('RESET ROLE; SET ROLE service_role'); await h.db.query('SELECT public.tasks_maintenance_recurring_generate(1000)'); await h.db.exec('RESET ROLE')
 const inst = await h.sql(`SELECT t.recurring_occurrence::text d,to_char(s.month_start,'YYYY-MM') m FROM public."Tasks" t JOIN public."Task_sprints" s ON s.id=t.sprint_id WHERE t.recurring_template_id=$1 ORDER BY 1`, [tpl.id])
 assert.ok(inst.length > 2 && inst.some(i => i.d >= '2027-01-01'), 'instances across the month boundary')
 for (const i of inst) assert.equal(i.m, i.d < '2026-12-01' ? '2026-12' : i.d.slice(0, 7), `instance ${i.d}`)
 const one = (await h.sql('SELECT id,version FROM public."Tasks" WHERE recurring_template_id=$1 LIMIT 1', [tpl.id]))[0]
 await h.as(2); await assert.rejects(h.cmd('sprint_move', { task_id: one.id, version: one.version, sprint: 'backlog' }), /RECURRING_BACKLOG/)
 // process run: steps and root follow their deadline month or the active sprint
 const step = (title, role) => ({ key: randomUUID(), title, description: '', responsible_role: role, estimated_minutes: 30, priority: 'medium', parallel: true, depends_on: [], raci: { accountable: [], consulted: [], informed: [] }, result_type: 'done' })
 await h.as(6)
 const doc = { schema_version: 2, name: 'Процес', goal: 'Мета', expected_result: 'Результат', responsible_role: 'administrator', involved_roles: ['administrator', 'specialist'], launch_type: 'manual', sequential_stages: false,
  stages: [{ key: randomUUID(), name: 'Етап', tasks: [step('Крок 1', 'administrator'), step('Крок 2', 'specialist')] }] }
 const p = await h.cmd('process_create', { definition: doc }); await h.cmd('process_publish', { version_id: p.version_id, revision: 1 })
 const run = await h.cmd('process_launch', { version_id: p.version_id, starts_on: '2026-12-20', deadline: '2027-01-12', name: 'Процес', role_assignments: { administrator: 6, specialist: 5 } })
 const rows = await h.sql(`SELECT t.id,t.deadline_at,t.status,to_char(s.month_start,'YYYY-MM') m,to_char((t.deadline_at AT TIME ZONE 'Europe/Warsaw')::date,'YYYY-MM') dm
  FROM public."Tasks" t LEFT JOIN public."Task_sprints" s ON s.id=t.sprint_id WHERE t.id=$1 OR t.parent_task_id=$1`, [run.root_task_id])
 assert.equal(rows.length, 3)
 for (const r of rows) { assert.notEqual(r.status, 'backlog'); assert.equal(r.m, r.dm && r.dm >= '2026-12' ? r.dm : '2026-12') }
 const s1 = rows.find(r => r.id !== run.root_task_id), v = (await h.row(s1.id)).version
 await assert.rejects(h.cmd('sprint_move', { task_id: s1.id, version: v, sprint: 'backlog' }), /STATUS_BACKLOG_GENERATED/)
})

test('РБ-047 / У-040 / У-003 / У-051: per-sprint subtask distribution, context rows, completion guard, partial parent at rollover without ↪', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 await h.maintain('2026-12-16T10:00:00Z'); await h.as(2)
 const jan = await h.sid('2027-01'), dec = await h.sid('2026-12')
 const kids = async (parent, months) => { const out = []; for (const [i, m] of months.entries()) out.push(await h.cmd('create', { title: `Дитина ${i + 1}`, assigned_to_employee_id: 5, parent_task_id: parent.id, deadline_at: null, sprint: m })); return out }
 const dist = async id => ((await h.details(id)).child_sprints).map(x => `${x.sprint_id === dec ? 'Dec' : x.sprint_id === jan ? 'Jan' : x.sprint_id}:${x.done}/${x.total}`)
 // example 1: all four in December → 0/4
 const p1 = await h.cmd('create', { title: '#111 a', assigned_to_employee_id: 5, deadline_at: null }); await kids(p1, [dec, dec, dec, dec])
 assert.deepEqual(await dist(p1.id), ['Dec:0/4'])
 // example 2: two in December, two in January → 0/2 · з 4 in both sprints, card 0/4, each subtask's sprint in the card
 const p2 = await h.cmd('create', { title: '#111 b', assigned_to_employee_id: 5, deadline_at: null }); await kids(p2, [dec, dec, jan, jan])
 assert.deepEqual(await dist(p2.id), ['Dec:0/2', 'Jan:0/2'])
 const d2 = await h.details(p2.id); assert.deepEqual(d2.progress, { total: 4, done: 0, percent: 0 }); assert.deepEqual(d2.children.map(c => c.sprint_id), [dec, dec, jan, jan])
 assert.equal(d2.sprint.id, dec)
 // example 3: one done in December, three in January → Dec 1/1 (Виконано в спринті), Jan 0/3, card 1/4
 const p3 = await h.cmd('create', { title: '#111 c', assigned_to_employee_id: 5, deadline_at: null }); const k3 = await kids(p3, [dec, jan, jan, jan])
 await completeTask(h.cmd, k3[0].id, k3[0].version)
 assert.deepEqual(await dist(p3.id), ['Dec:1/1', 'Jan:0/3']); assert.deepEqual((await h.details(p3.id)).progress, { total: 4, done: 1, percent: 25 })
 // cancelled subtasks are not counted (У-032)
 const extra = await h.cmd('create', { title: 'Скасована', assigned_to_employee_id: 5, parent_task_id: p3.id, deadline_at: null, sprint: dec }); await h.status(extra, 'cancelled')
 assert.deepEqual(await dist(p3.id), ['Dec:1/1', 'Jan:0/3'])
 // У-003: the parent cannot be finished while January subtasks are open
 await h.status(p3, 'in_progress'); await h.status(p3, 'review')
 await assert.rejects(h.status(p3, 'completed'), /SUBTASKS_INCOMPLETE/)
 // context row: the January subtask brings its December parent along, both readable
 await h.as(5); const data = await h.rpc('tasks_sprint_data', ['{}'])
 const pr = data.rows.find(r => r.id === p2.id); assert.equal(pr.sprint_id, dec); assert.deepEqual(pr.child_sprints.map(x => x.total), [2, 2])
 // У-051 at rollover: #111 c (1 done in December, 3 open in January) goes to January without ↪ and is «done in the sprint»
 await h.today('2027-01-01'); await h.maintain('2026-12-31T23:00:00Z')
 const r3 = await h.row(p3.id); assert.equal(r3.sprint, '2027-01'); assert.equal(r3.n, 0); assert.equal(r3.status, 'review')
 assert.equal((await h.path(p3.id)).at(-1).reason, 'partial_parent')
 const [snap] = await h.sql('SELECT items FROM public."Task_sprint_snapshots"')
 const item = snap.items.find(i => i.task_id === p3.id)
 assert.equal(item.group, 'done'); assert.deepEqual(item.partial, { done: 1, total: 1, all: 4 }); assert.equal(item.to_sprint_id, jan)
 // the normal parent #111 b (open subtasks in December) is a regular transfer
 assert.equal((await h.row(p2.id)).n, 1)
 // the finished December subtask stays in December; its parent (now January) is the context of the closed sprint
 assert.equal((await h.row(k3[0].id)).sprint, '2026-12')
})

test('reopened and restored tasks never stay in a closed sprint; trashed tasks are frozen and outside the snapshot (РБ-020)', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 await h.maintain('2026-12-16T10:00:00Z'); await h.as(2)
 const done = await h.cmd('create', { title: 'Виконане', assigned_to_employee_id: 5, deadline_at: at('2026-12-18') }); await completeTask(h.cmd, done.id, done.version)
 const bin = await h.cmd('create', { title: 'У кошику', assigned_to_employee_id: 5, deadline_at: at('2026-12-18') })
 const del = await h.cmd('delete', { task_id: bin.id, version: bin.version })
 await h.today('2027-01-01'); await h.maintain('2026-12-31T23:00:00Z')
 assert.equal((await h.row(bin.id)).sprint, '2026-12', 'frozen in the trash')
 const [snap] = await h.sql('SELECT planned,items FROM public."Task_sprint_snapshots"'); assert.equal(snap.planned, 1); assert.ok(!snap.items.some(i => i.task_id === bin.id))
 await h.as(2)
 const reopened = await h.status(done, 'review'); assert.equal(reopened.sprint_id, await h.sid('2027-01'))
 assert.equal((await h.path(done.id)).at(-1).reason, 'reopen')
 await h.cmd('trash_restore', { deletion_id: del.deletion_id })
 assert.equal((await h.row(bin.id)).sprint, '2027-01'); assert.equal((await h.path(bin.id)).at(-1).reason, 'restore')
 // purge (30 days) removes the membership history with the task
 const gone = await h.cmd('create', { title: 'Під очищення', assigned_to_employee_id: 5 })
 const d2 = await h.cmd('delete', { task_id: gone.id, version: gone.version })
 await h.sql(`UPDATE public."Task_deletion_operations" SET deleted_at=now()-interval '31 days' WHERE id=$1`, [d2.deletion_id])
 await h.db.exec('RESET ROLE; SET ROLE service_role'); await h.db.query('SELECT public.tasks_maintenance_purge_claim(10)'); await h.db.query('SELECT public.tasks_maintenance_purge_finish($1)', [d2.deletion_id]); await h.db.exec('RESET ROLE')
 assert.equal(await h.count('public."Tasks" WHERE id=$1', [gone.id]), 0); assert.equal(await h.count('public."Task_sprint_memberships" WHERE task_id=$1', [gone.id]), 0)
})

test('РБ-049: deterministic dry-run, gated apply, reconciliation, anomalies blocked, idempotent, no fabricated past sprints', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 // pre-Stage-4 rows (the membership rules are bypassed exactly as they were absent before the release)
 const ins = async (title, status, deadline, assignee = 5, trashed = false) => (await h.sql(`INSERT INTO public."Tasks"(title,status,created_by_employee_id,assigned_to_employee_id,deadline_at,completed_at,deleted_at)
  VALUES($1,$2,2,$3,$4,${status === 'completed' ? 'now()' : 'NULL'},${trashed ? 'now()' : 'NULL'}) RETURNING id`, [title, status, assignee, deadline]))[0].id
 await h.sql(`SELECT set_config('app.sprint_system','on',false)`)
 const ids = {
  overdue: await ins('Прострочене', 'in_progress', at('2026-11-05')), current: await ins('Грудень', 'todo', at('2026-12-28')), feb: await ins('Лютий', 'review', at('2027-02-10')),
  far: await ins('Вересень', 'todo', at('2027-09-01')), nodl: await ins('Без дедлайну', 'todo', null), idea: await ins('Ідея', 'backlog', null, null),
  backlogDl: await ins('Беклог із дедлайном', 'backlog', at('2027-01-15')), anomaly: await ins('Беклог без виконавця', 'backlog', at('2027-01-16'), null),
  done: await ins('Виконане', 'completed', at('2026-10-01')), cancelled: await ins('Скасоване', 'cancelled', null), trashed: await ins('У кошику', 'todo', at('2026-12-20'), 5, true),
 }
 await h.sql(`UPDATE public."Tasks" SET status='on_hold' WHERE id=$1`, [ids.nodl]) // On hold only comes from an earlier status
 await h.sql(`SELECT set_config('app.sprint_system','',false)`)
 const rep = (await h.sql(`SELECT app_private.sprint_bootstrap_report('2026-12-16') v`))[0].v
 assert.deepEqual(rep.by_sprint, { '2026-12': 3, '2027-01': 1, '2027-02': 1, '2027-09': 1 })
 assert.equal(rep.backlog, 1); assert.equal(rep.closed_without_sprint, 2); assert.equal(rep.trashed_open_without_sprint, 1)
 assert.deepEqual(rep.far_future_months, ['2027-09']); assert.deepEqual(rep.sprints_to_create, ['2026-12', '2027-01', '2027-02', '2027-03', '2027-09'])
 assert.deepEqual(rep.backlog_to_todo, [{ id: ids.backlogDl, deadline: '2027-01-15', sprint: '2027-01', status_from: 'backlog', status_to: 'todo' }])
 assert.deepEqual(rep.anomalies, [{ id: ids.anomaly, reason: 'backlog_deadline_without_assignee' }])
 assert.equal((await h.sql(`SELECT app_private.sprint_bootstrap_report('2026-12-16') v`))[0].v.digest, rep.digest, 'deterministic')
 assert.equal(await h.count('public."Task_sprints"'), 0, 'the dry-run changes nothing')
 await assert.rejects(h.sql(`SELECT app_private.sprint_bootstrap_apply('wrong','2026-12-16')`), /BOOTSTRAP_PLAN_CHANGED/)
 const notes = await h.count('public."Task_notifications"')
 const res = (await h.sql(`SELECT app_private.sprint_bootstrap_apply($1,'2026-12-16') v`, [rep.digest]))[0].v
 assert.equal(res.assigned, 6); assert.equal(res.backlog_to_todo, 1); assert.equal(res.skipped_anomalies, 1)
 assert.equal(res.constraint, true, 'the skipped Backlog anomaly stays in Backlog and does not block the invariant')
 const r = async k => h.row(ids[k])
 assert.deepEqual([await r('overdue'), await r('current'), await r('nodl')].map(x => x.sprint), ['2026-12', '2026-12', '2026-12'])
 assert.equal((await r('feb')).sprint, '2027-02'); assert.equal((await r('far')).sprint, '2027-09')
 const bd = await r('backlogDl'); assert.equal(bd.status, 'todo'); assert.equal(bd.sprint, '2027-01'); assert.ok(bd.deadline_at, 'deadline kept during the migration')
 for (const k of ['idea', 'done', 'cancelled', 'trashed', 'anomaly']) assert.equal((await r(k)).sprint, null, k)
 assert.equal((await r('feb')).status, 'review'); assert.equal((await r('feb')).version, 1, 'relabelling: no version bump')
 assert.equal(await h.count('public."Task_sprints" WHERE month_start<\'2026-12-01\''), 0, 'no historical sprints')
 assert.equal(await h.count('public."Task_notifications"'), notes)
 assert.equal(await h.count(`public."Task_sprint_memberships" WHERE reason='bootstrap' AND actor_employee_id IS NULL`), 6)
 assert.equal(await h.count(`public."Task_events" WHERE event_type='TASK_SPRINT_CHANGED'`), 0)
 // the anomaly is fixed by a person, then a second dry-run + apply finishes and locks the invariant in
 await h.sql(`UPDATE public."Tasks" SET assigned_to_employee_id=5 WHERE id=$1`, [ids.anomaly])
 const rep2 = (await h.sql(`SELECT app_private.sprint_bootstrap_report('2026-12-16') v`))[0].v
 assert.equal(rep2.anomalies.length, 0)
 const res2 = (await h.sql(`SELECT app_private.sprint_bootstrap_apply($1,'2026-12-16') v`, [rep2.digest]))[0].v
 assert.equal(res2.assigned, 1); assert.equal(res2.constraint, true); assert.equal((await r('anomaly')).status, 'todo')
 // idempotent: nothing left to do
 const rep3 = (await h.sql(`SELECT app_private.sprint_bootstrap_report('2026-12-16') v`))[0].v
 const res3 = (await h.sql(`SELECT app_private.sprint_bootstrap_apply($1,'2026-12-16') v`, [rep3.digest]))[0].v
 assert.equal(res3.assigned, 0); assert.equal(await h.count('public."Task_sprint_memberships"'), 7)
 assert.equal(await h.count('public."Tasks"'), 11, 'no task lost or duplicated')
 await h.db.exec('RESET ROLE')
 await assert.rejects(h.db.exec(`BEGIN; SET LOCAL app.sprint_system='on'; UPDATE public."Tasks" SET sprint_id=NULL WHERE id=${ids.current}; COMMIT;`), /tasks_open_in_sprint/)
 await h.db.exec('ROLLBACK').catch(() => {})
 // the trashed open task gets a sprint when restored
 await h.sql(`UPDATE public."Tasks" SET deleted_at=NULL WHERE id=$1`, [ids.trashed])
 assert.equal((await r('trashed')).sprint, '2026-12')
})

test('privacy: the sprint rows and the history only contain tasks the caller can read; tasks-maintenance tick runs the sprints', async t => {
 const h = await sdb(); t.after(() => h.db.close())
 const tick = (await h.sql(`SELECT app_private.tasks_maintenance_tick('cron','2026-12-16T10:00:00Z') v`))[0].v
 assert.ok(tick.state, 'the daily jobs keep their own answer'); assert.equal(await h.count('public."Task_sprints"'), 4, 'the tick maintains the sprints')
 await h.as(2)
 const mine = await h.cmd('create', { title: 'Команди 2', assigned_to_employee_id: 5, deadline_at: at('2026-12-20') })
 await h.as(1); const own = await h.cmd('create', { title: 'Своє 1', deadline_at: at('2026-12-21') })
 const d1 = await h.rpc('tasks_sprint_data', ['{}'])
 assert.deepEqual(d1.rows.map(r => r.id), [own.id]); assert.ok(!d1.assignees.some(a => a.id === 5))
 await h.as(2); const d2 = await h.rpc('tasks_sprint_data', ['{}'])
 assert.ok(d2.rows.some(r => r.id === mine.id) && !d2.rows.some(r => r.id === own.id))
 const row = d2.rows.find(r => r.id === mine.id)
 assert.equal(row.type, 'regular'); assert.equal(row.can_edit, true); assert.equal(row.team, true); assert.equal(row.mine, false); assert.equal(row.relevant, true)
 await h.today('2027-01-01'); await h.maintain('2026-12-31T23:00:00Z')
 await h.as(1); const h1 = await h.rpc('tasks_sprint_history', ['{}'])
 assert.deepEqual(h1.sprints[0].items.map(i => i.task_id), [own.id])
 await h.as(2); const h2 = await h.rpc('tasks_sprint_history', ['{}'])
 const it = h2.sprints[0].items.find(i => i.task_id === mine.id)
 assert.equal(it.group, 'moved'); assert.equal(it.to_sprint.month_start, '2027-01-01'); assert.equal(it.current_status, 'todo'); assert.equal(it.assignee.id, 5)
 await assert.rejects(h.rpc('tasks_sprint_data', [JSON.stringify({ show_closed: 'yes' })]), /INVALID_QUERY/)
})
