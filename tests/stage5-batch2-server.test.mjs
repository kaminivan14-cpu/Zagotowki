import test from 'node:test'
import assert from 'node:assert/strict'
import { workDatabase } from './helpers/work-db.mjs'
import { completeTask } from './helpers/stage3.mjs'

// Stage 5, sections 5–6 (РБ-071 … РБ-082) — the server parts on the real migration chain in PGlite. "Today" is pinned to
// 2026-12-24 and the sprints exist (Грудень active, Січень, Лютий, Березень). Fixture (helpers/work-db.mjs): 1 specialist
// (location 1), 2 manager, 3 inactive employee, 4 director, 5 specialist reporting to 2, 6 administrator, 7 owner, 8 expert.
async function s5(extra = '') {
 const h = await workDatabase(extra)
 h.today = async d => h.db.exec(`RESET ROLE; CREATE OR REPLACE FUNCTION app_private.task_today() RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$ SELECT '${d}'::date $$;`)
 await h.today('2026-12-24')
 await h.sql(`SELECT app_private.sprint_maintain('2026-12-24T10:00:00Z')`)
 h.sid = async m => Number((await h.sql(`SELECT id FROM public."Task_sprints" WHERE month_start=($1||'-01')::date`, [m]))[0]?.id)
 h.row = async id => (await h.sql(`SELECT * FROM public."Tasks" WHERE id=$1`, [id]))[0]
 h.caps = async n => { await h.as(n); return (await h.rpc('tasks_context')).capabilities || [] }
 h.deny = (p, re = /TASKS_DENIED/) => assert.rejects(p, re)
 h.notes = async (task, who) => h.sql(`SELECT recipient_employee_id::int r,kind,delivery,preference_type type FROM public."Task_notifications" WHERE task_id=$1 ${who ? 'AND recipient_employee_id=' + Number(who) : ''} ORDER BY id`, [task])
 h.prefs = async (page, patch, reset = false) => (await h.db.query('SELECT public.tasks_view_preferences_save($1,$2::jsonb,$3) v', [page, JSON.stringify(patch), reset])).rows[0].v
 h.instances = async tpl => h.sql(`SELECT id,status,recurring_occurrence::text d,sprint_id::int s,deleted_at,recurring_edited,title,priority FROM public."Tasks" WHERE recurring_template_id=$1 AND deleted_at IS NULL ORDER BY recurring_occurrence`, [tpl])
 return h
}

// ---- РБ-077 tags ---------------------------------------------------------------------------------------------------------
test('РБ-077: tags — created from the field with tags.create (existing name reused, inactive refused), set_tags rules, create / duplicate copy tags, subtasks never inherit', async t => {
 const h = await s5(); t.after(() => h.db.close())
 assert.ok((await h.caps(5)).includes('tags.create'), 'every role that creates tasks may create tags')
 assert.ok(!(await h.caps(5)).includes('dictionaries.manage'))
 await h.as(5); const urgent = await h.cmd('tag_create', { name: '  Терміново  ' })
 assert.deepEqual([urgent.name, urgent.existing, urgent.active], ['Терміново', false, true])
 await h.as(5); const again = await h.cmd('tag_create', { name: 'ТЕРМІНОВО' })
 assert.deepEqual([again.id, again.existing], [urgent.id, true], 'the same name (any case) selects the existing tag')
 await h.as(5); const client = await h.cmd('tag_create', { name: 'Клієнт   А', color: 'teal' })
 assert.deepEqual([client.name, client.color], ['Клієнт А', 'teal'])
 await h.as(5); await assert.rejects(h.cmd('tag_create', { name: 'X', color: 'neon' }), /INVALID_COLOR/)
 await h.as(5); await assert.rejects(h.cmd('tag_create', { name: '   ' }), /INVALID_TAG_NAME/)
 // the directory is for dictionaries.manage only
 await h.as(5); await h.deny(h.cmd('tag_update', { id: urgent.id, name: 'Інше' }))
 await h.as(5); await h.deny(h.cmd('tag_set_active', { id: urgent.id, active: false }))
 await h.as(5); await h.deny(h.cmd('tag_merge', { source_id: urgent.id, target_id: client.id }))
 // create with tags; subtasks do not inherit them
 await h.as(5); let task = await h.cmd('create', { title: 'З тегами', tag_ids: [urgent.id, client.id, urgent.id], deadline_at: null })
 let card = await h.details(task.id)
 assert.deepEqual(card.tags.map(x => x.name), ['Клієнт А', 'Терміново'], 'deduplicated, alphabetical')
 assert.equal(card.permissions.tags, true); assert.equal(card.permissions.tag_create, true)
 const created = card.events.find(e => e.event_type === 'TASK_CREATED')
 assert.deepEqual(created.metadata.tags.map(Number).sort(), [urgent.id, client.id].sort())
 const sub = await h.cmd('create', { title: 'Підзавдання', parent_task_id: task.id, deadline_at: null })
 assert.deepEqual((await h.details(sub.id)).tags, [])
 // set_tags: editor only, new ids active, an existing link of a deactivated tag may stay
 await h.as(6); const archive = await h.cmd('tag_create', { name: 'Архів', color: 'slate' })
 await h.as(5); task = await h.row(task.id)
 task = await h.cmd('set_tags', { task_id: task.id, version: task.version, tag_ids: [urgent.id, archive.id] })
 await h.as(6); await h.cmd('tag_set_active', { id: archive.id, active: false })
 await h.as(6); await assert.rejects(h.cmd('tag_create', { name: 'архів' }), /TAG_INACTIVE/)
 await h.as(5); task = await h.cmd('set_tags', { task_id: task.id, version: task.version, tag_ids: [archive.id] })
 assert.deepEqual((await h.details(task.id)).tags.map(x => [x.name, x.active]), [['Архів', false]])
 await h.as(5); await assert.rejects(h.cmd('set_tags', { task_id: task.id, version: task.version, tag_ids: [archive.id, 999999] }), /INVALID_TAG/)
 await h.as(5); await assert.rejects(h.cmd('set_tags', { task_id: task.id, version: task.version - 1, tag_ids: [] }), /TASK_VERSION_CONFLICT/)
 await h.as(1); await h.deny(h.cmd('set_tags', { task_id: task.id, version: task.version, tag_ids: [] }))
 const ev = await h.sql(`SELECT metadata FROM public."Task_events" WHERE task_id=$1 AND event_type='TASK_TAGS_CHANGED' ORDER BY id`, [task.id])
 assert.equal(ev.length, 2)
 assert.deepEqual(ev[1].metadata.removed.map(x => x.name), ['Терміново']); assert.deepEqual(ev[1].metadata.added, [])
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_notifications" n JOIN public."Task_events" e ON e.id=n.event_id WHERE e.event_type='TASK_TAGS_CHANGED'`))[0].n, 0, 'tag changes notify nobody')
 // a repeated identical set is a no-op (no version, no event)
 await h.as(5); const same = await h.cmd('set_tags', { task_id: task.id, version: task.version, tag_ids: [archive.id] })
 assert.equal(same.version, task.version)
 // duplicate copies the active tags (default on), never the inactive ones; tags:false copies none
 await h.as(5); task = await h.cmd('set_tags', { task_id: task.id, version: task.version, tag_ids: [archive.id, urgent.id, client.id] })
 const copy = await h.cmd('duplicate', { task_id: task.id, title: 'З тегами (копія)', options: { subtasks: false } })
 assert.deepEqual((await h.details(copy.id)).tags.map(x => x.name), ['Клієнт А', 'Терміново'])
 await h.as(5); const bare = await h.cmd('duplicate', { task_id: task.id, title: 'Без тегів', options: { subtasks: false, tags: false } })
 assert.deepEqual((await h.details(bare.id)).tags, [])
 // list rows carry tags, author and the inline rights
 await h.as(5); const row = (await h.rpc('tasks_sprint_data', [JSON.stringify({})])).rows.find(r => r.id === task.id)
 assert.deepEqual(row.tags.map(x => x.name), ['Архів', 'Клієнт А', 'Терміново'])
 assert.equal(row.author.id, 5); assert.equal(row.can_edit, true); assert.equal(row.can_assign, false, 'a specialist has no tasks.assign'); assert.equal(row.can_planned, true)
 await h.as(2); const managerRow = (await h.rpc('tasks_sprint_data', [JSON.stringify({})])).rows.find(r => r.id === task.id)
 assert.equal(managerRow.can_assign, true, 'the manager plans and assigns the subordinate\'s task')
 // the context lists active tags for choices and every tag for chips
 await h.as(5); const ctx = await h.rpc('tasks_context')
 assert.ok(!ctx.tags.some(x => x.id === archive.id)); assert.ok(ctx.tag_directory.some(x => x.id === archive.id && x.active === false))
 // the matrix can take tags.create away
 await h.as(6); await h.cmd('role_permission_set', { role: 'specialist', permission: 'tags.create', granted: false })
 await h.as(5); await h.deny(h.cmd('tag_create', { name: 'Новий' }))
})

test('РБ-077: merge moves every link to the active target in one transaction, collapses duplicates, keeps the source as history and rewrites saved tag filters; rename / colour / restore audited', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(6); const report = await h.cmd('tag_create', { name: 'Звіт' })
 await h.as(6); const reports = await h.cmd('tag_create', { name: 'Звіти', color: 'blue' })
 await h.as(5)
 const a = await h.cmd('create', { title: 'A', tag_ids: [report.id], deadline_at: null })
 const b = await h.cmd('create', { title: 'B', tag_ids: [report.id, reports.id], deadline_at: null })
 const c = await h.cmd('create', { title: 'C', tag_ids: [reports.id], deadline_at: null })
 await h.as(5); await h.prefs('planning', { filters: { tags: [report.id], tags_all: false }, sort: 'tag' })
 const versions = Object.fromEntries((await h.sql(`SELECT id,version FROM public."Tasks" WHERE id IN ($1,$2,$3)`, [a.id, b.id, c.id])).map(r => [r.id, r.version]))
 await h.as(6); const merged = await h.cmd('tag_merge', { source_id: report.id, target_id: reports.id })
 assert.deepEqual([merged.id, merged.moved, merged.collapsed], [reports.id, 1, 1])
 const links = await h.sql(`SELECT task_id::int t,tag_id::int g FROM public."Task_tag_links" WHERE task_id IN ($1,$2,$3) ORDER BY 1,2`, [a.id, b.id, c.id])
 assert.deepEqual(links, [{ t: a.id, g: reports.id }, { t: b.id, g: reports.id }, { t: c.id, g: reports.id }], 'no task lost, no duplicate pair')
 const src = (await h.sql(`SELECT active,merged_into_id::int m FROM public."Task_tags" WHERE id=$1`, [report.id]))[0]
 assert.deepEqual(src, { active: false, m: reports.id })
 assert.deepEqual(Object.fromEntries((await h.sql(`SELECT id,version FROM public."Tasks" WHERE id IN ($1,$2,$3)`, [a.id, b.id, c.id])).map(r => [r.id, r.version])), versions, 'open cards keep their versions')
 await h.as(5); const saved = await h.rpc('tasks_view_preferences')
 assert.deepEqual(saved.pages.planning.data.filters.tags, [reports.id]); assert.equal(saved.pages.planning.data.sort, 'tag')
 const audit = await h.sql(`SELECT action,new_value FROM public."Task_admin_events" WHERE entity='tag' AND entity_id=$1 ORDER BY id`, [String(report.id)])
 assert.deepEqual(audit.map(x => x.action), ['created', 'merged'])
 assert.deepEqual(audit[1].new_value.tasks.map(Number), [a.id, b.id]); assert.equal(audit[1].new_value.preferences, 1)
 // invalid merges / restores
 await h.as(6); await assert.rejects(h.cmd('tag_merge', { source_id: report.id, target_id: reports.id }), /INVALID_TAG/)
 await h.as(6); await assert.rejects(h.cmd('tag_merge', { source_id: reports.id, target_id: reports.id }), /INVALID_TAG/)
 await h.as(6); await assert.rejects(h.cmd('tag_set_active', { id: report.id, active: true }), /TAG_MERGED/)
 // rename / colour / deactivate / restore
 await h.as(6); const other = await h.cmd('tag_create', { name: 'Інше' })
 await h.as(6); await assert.rejects(h.cmd('tag_update', { id: other.id, name: 'звіти' }), /TAG_NAME_TAKEN/)
 await h.as(6); const renamed = await h.cmd('tag_update', { id: reports.id, name: 'Звітність', color: 'violet' })
 assert.deepEqual([renamed.name, renamed.color], ['Звітність', 'violet'])
 await h.as(6); await h.cmd('tag_set_active', { id: other.id, active: false })
 await h.as(6); assert.equal((await h.cmd('tag_set_active', { id: other.id, active: true })).active, true)
 assert.deepEqual((await h.sql(`SELECT action FROM public."Task_admin_events" WHERE entity='tag' AND entity_id=$1 ORDER BY id`, [String(other.id)])).map(x => x.action), ['created', 'deactivated', 'reactivated'])
 // the directory: usage for the administrator; others see the live tags without counts or merged rows
 await h.as(6); const dir = await h.rpc('tasks_tags')
 assert.equal(dir.can_manage, true); assert.equal(dir.tags.find(x => x.id === reports.id).usage, 3)
 await h.as(5); const mine = await h.rpc('tasks_tags')
 assert.equal(mine.can_manage, false); assert.equal(mine.can_create, true)
 assert.ok(!mine.tags.some(x => x.id === report.id)); assert.ok(!('usage' in mine.tags[0]))
})

// ---- РБ-076 preferences --------------------------------------------------------------------------------------------------
test('РБ-076 / У-062: preferences per employee and page on the server — shallow merge, null removes a key, reset one page only, validation, no access to others', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(5)
 let r = await h.prefs('planning', { sort: 'priority', dir: 'desc', columns: { order: ['status', 'tags'], hidden: [] } })
 assert.equal(r.revision, 1)
 r = await h.prefs('planning', { filters: { statuses: ['todo'] } }) // another device changes another key
 assert.deepEqual(Object.keys(r.data).sort(), ['columns', 'dir', 'filters', 'sort']); assert.equal(r.revision, 2)
 r = await h.prefs('planning', { dir: null })
 assert.ok(!('dir' in r.data))
 assert.equal((await h.prefs('planning', { sort: 'priority' })).revision, r.revision, 'an identical value is not a new revision')
 await h.prefs('active_sprint', { layout: 'board', period: 'week', summary: true })
 await h.as(2); await h.prefs('planning', { sort: 'title' })
 // each person reads only their own pages
 await h.as(5); let mine = await h.rpc('tasks_view_preferences')
 assert.deepEqual(Object.keys(mine.pages).sort(), ['active_sprint', 'planning']); assert.equal(mine.pages.planning.data.sort, 'priority')
 await h.as(2); assert.deepEqual(Object.keys((await h.rpc('tasks_view_preferences')).pages), ['planning'])
 // reset: the current page only
 await h.as(5); await h.prefs('planning', {}, true)
 mine = await h.rpc('tasks_view_preferences')
 assert.deepEqual(Object.keys(mine.pages), ['active_sprint']); assert.equal(mine.pages.active_sprint.data.layout, 'board')
 // validation
 await h.as(5); await assert.rejects(h.prefs('orders', { a: 1 }), /INVALID_PREFERENCES/)
 await h.as(5); await assert.rejects(h.prefs('planning', { 'Bad-Key': 1 }), /INVALID_PREFERENCES/)
 await h.as(5); await assert.rejects(h.prefs('planning', { big: 'x'.repeat(17000) }), /INVALID_PREFERENCES|task_view_preferences_data/)
 await h.as(5); await assert.rejects(h.db.query(`SELECT public.tasks_view_preferences_save('planning','[1]'::jsonb,false)`), /INVALID_PREFERENCES/)
 // the table is not reachable directly
 await h.as(5); await assert.rejects(h.db.query(`SELECT * FROM public."Task_view_preferences"`), /permission denied/)
 await h.db.exec(`RESET ROLE; SET ROLE anon`); await assert.rejects(h.db.query(`SELECT public.tasks_view_preferences()`), /permission denied/)
 // an inactive employee loses the access with the rest of the module
 await h.sql(`UPDATE public."Employees" SET active=false WHERE id=8`)
 await h.as(8); await h.deny(h.rpc('tasks_view_preferences'), /TASKS_DENIED|Brak aktywnego konta/)
})

// ---- РБ-081 notifications ------------------------------------------------------------------------------------------------
test('РБ-081 / У-064 / П-30: defaults, off / background / normal at delivery, reset; own actions never; reply and participant types; settings per user only', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(5); let s = await h.rpc('tasks_notification_settings')
 assert.equal(s.types.length, 11)
 assert.deepEqual(s.types.filter(x => x.mode !== 'normal').map(x => [x.type, x.mode]), [['progress_changed', 'background']])
 // assigned to me: the manager creates a task for 5 → 'assigned', normal, counted
 await h.as(2); let task = await h.cmd('create', { title: 'Для п’ятого', assigned_to_employee_id: 5, deadline_at: '2026-12-30T17:00:00+01:00' })
 assert.deepEqual((await h.notes(task.id, 5)).map(n => [n.kind, n.type, n.delivery]), [['TASK_CREATED', 'assigned', 'normal']])
 await h.as(5); assert.equal(await h.rpc('tasks_notifications_unread'), 1)
 // «Зміна статусу» off → the status change reaches 5 no more; «Новий коментар» background → in the centre, not counted
 await h.as(5); s = await h.db.query(`SELECT public.tasks_notification_settings_save($1::jsonb,false) v`, [JSON.stringify({ status_changed: 'off', comment_added: 'background' })])
 await h.as(2); task = await h.cmd('status', { task_id: task.id, version: task.version, status: 'in_progress' })
 assert.equal((await h.notes(task.id, 5)).filter(n => n.type === 'status_changed').length, 0, 'off: not delivered')
 await h.as(2); task = await h.cmd('comment', { task_id: task.id, version: task.version, text: 'Перевір, будь ласка' })
 const bg = (await h.notes(task.id, 5)).filter(n => n.kind === 'COMMENT_ADDED')
 assert.deepEqual(bg.map(n => [n.type, n.delivery]), [['comment_added', 'background']])
 await h.as(5); assert.equal(await h.rpc('tasks_notifications_unread'), 1, 'background does not raise the counter')
 await h.as(5); const centre = await h.db.query(`SELECT public.tasks_notifications('all',NULL,30) v`)
 const items = centre.rows[0].v.items
 assert.ok(items.some(i => i.kind === 'COMMENT_ADDED' && i.delivery === 'background'), 'background is in the centre')
 assert.equal(centre.rows[0].v.unread, 1); assert.equal(centre.rows[0].v.unread_background, 1)
 // pop-ups: «Звичайне» only, after the baseline id
 await h.as(5); const base = (await h.db.query(`SELECT public.tasks_notifications_latest(NULL) v`)).rows[0].v
 assert.deepEqual(base.items, [])
 // reply to my comment (5 writes, 2 answers 5's comment) — its own type
 await h.as(5); task = await h.cmd('comment', { task_id: task.id, version: task.version, text: 'Готово?' })
 const myComment = (await h.sql(`SELECT id FROM public."Task_events" WHERE task_id=$1 AND event_type='COMMENT_ADDED' AND actor_employee_id=5`, [task.id]))[0].id
 assert.equal((await h.notes(task.id, 5)).filter(n => n.kind === 'COMMENT_ADDED').length, 1, 'own comment: nothing for me')
 await h.as(2); task = await h.cmd('comment', { task_id: task.id, version: task.version, text: 'Так', reply_to: Number(myComment) })
 const reply = (await h.notes(task.id, 5)).at(-1)
 assert.deepEqual([reply.kind, reply.type, reply.delivery], ['COMMENT_ADDED', 'comment_reply', 'normal'])
 await h.as(5); const pop = (await h.db.query(`SELECT public.tasks_notifications_latest($1) v`, [base.latest_id])).rows[0].v
 assert.deepEqual(pop.items.map(i => i.kind), ['COMMENT_ADDED']); assert.equal(pop.items[0].delivery, 'normal')
 // participants: added → own type; later events reach them once (also when author / assignee / commenter at once)
 await h.as(2); task = await h.cmd('set_participants', { task_id: task.id, version: task.version, participant_ids: [4, 5] })
 assert.deepEqual((await h.notes(task.id, 4)).map(n => [n.kind, n.type]), [['TASK_PARTICIPANT_ADDED', 'participant_added']])
 await h.as(2); task = await h.cmd('update', { task_id: task.id, version: task.version, deadline_at: '2027-01-05T17:00:00+01:00' })
 const dl = (await h.notes(task.id, 4)).at(-1)
 assert.deepEqual([dl.type, dl.delivery], ['deadline_changed', 'normal'])
 assert.equal((await h.notes(task.id, 5)).filter(n => n.type === 'deadline_changed').length, 1, 'one per event and recipient')
 // a notification never exists for one's own action, whatever the generator
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_notifications" n JOIN public."Task_events" e ON e.id=n.event_id WHERE e.actor_employee_id=n.recipient_employee_id`))[0].n, 0)
 // reset → defaults; another person's settings are untouched
 await h.as(4); await h.db.query(`SELECT public.tasks_notification_settings_save($1::jsonb,false)`, [JSON.stringify({ deadline_changed: 'off' })])
 await h.as(5); s = (await h.db.query(`SELECT public.tasks_notification_settings_save('{}'::jsonb,true) v`)).rows[0].v
 assert.ok(s.types.every(x => x.mode === x.default && !x.custom))
 await h.as(4); assert.equal((await h.rpc('tasks_notification_settings')).types.find(x => x.type === 'deadline_changed').mode, 'off')
 await h.as(5); await assert.rejects(h.db.query(`SELECT public.tasks_notification_settings_save($1::jsonb,false)`, [JSON.stringify({ status_changed: 'loud' })]), /INVALID_PREFERENCES/)
 await h.as(5); await assert.rejects(h.db.query(`SELECT public.tasks_notification_settings_save($1::jsonb,false)`, [JSON.stringify({ whatever: 'off' })]), /INVALID_PREFERENCES/)
 // progress changed is background by default (parent's assignee)
 await h.as(5); const parent = await h.cmd('create', { title: 'Батьківське', deadline_at: null })
 await h.as(2); const child = await h.cmd('create', { title: 'Дитина', parent_task_id: parent.id, assigned_to_employee_id: 2, deadline_at: null })
 await h.as(2); await completeTask(h.cmd, child.id, child.version)
 const progress = (await h.notes(parent.id, 5)).filter(n => n.kind === 'PROGRESS_CHANGED')
 assert.ok(progress.length >= 1 && progress.every(n => n.delivery === 'background' && n.type === 'progress_changed'))
})

test('РБ-081: «Дедлайн завтра» / «Прострочене» by the deadline (never the planned date), once per task × deadline × person; repeated runs add nothing; off is respected; the tick runs them only when enabled', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(2)
 const due = await h.cmd('create', { title: 'Завтра', assigned_to_employee_id: 5, participant_ids: [4], deadline_at: '2026-12-25T17:00:00+01:00' })
 const planned = await h.cmd('create', { title: 'Заплановано на завтра', assigned_to_employee_id: 5, deadline_at: '2027-01-20T17:00:00+01:00', planned_for_date: '2026-12-25' })
 const late = await h.cmd('create', { title: 'Прострочене', assigned_to_employee_id: 5, deadline_at: '2026-12-24T08:00:00+01:00' })
 const old = await h.cmd('create', { title: 'Давно', assigned_to_employee_id: 5, deadline_at: '2026-12-20T08:00:00+01:00' })
 const before = (await h.sql(`SELECT count(*)::int n FROM public."Task_notifications"`))[0].n
 // the scheduler tick: reminders OFF by default (an owner decision per environment)
 assert.equal((await h.sql(`SELECT reminders_enabled FROM app_private.maintenance_settings`))[0].reminders_enabled, false)
 await h.sql(`SELECT app_private.tasks_maintenance_tick('manual','2026-12-24T10:00:00Z')`)
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_notifications" WHERE event_id IS NULL`))[0].n, 0)
 await h.sql(`UPDATE app_private.maintenance_settings SET reminders_enabled=true`)
 await h.sql(`SELECT app_private.tasks_maintenance_tick('manual','2026-12-24T10:00:00Z')`)
 const rem = await h.sql(`SELECT task_id::int t,recipient_employee_id::int r,kind,preference_type type,delivery FROM public."Task_notifications" WHERE event_id IS NULL ORDER BY task_id,recipient_employee_id`)
 assert.deepEqual(rem.map(x => `${x.t}:${x.r}:${x.kind}`), [
  `${due.id}:2:TASK_DEADLINE_TOMORROW`, `${due.id}:4:TASK_DEADLINE_TOMORROW`, `${due.id}:5:TASK_DEADLINE_TOMORROW`,
  `${late.id}:2:TASK_OVERDUE`, `${late.id}:5:TASK_OVERDUE`])
 assert.ok(!rem.some(x => x.t === planned.id || x.t === old.id), 'planned date never; deadlines older than 24 h never')
 assert.ok(rem.every(x => x.delivery === 'normal' && ['deadline_tomorrow', 'overdue'].includes(x.type)))
 // repeated and overlapping runs add nothing
 const again = await h.sql(`SELECT app_private.task_deadline_reminders('2026-12-24T10:05:00Z') v`)
 assert.deepEqual([again[0].v.deadline_tomorrow, again[0].v.overdue], [0, 0])
 // shown in the centre without an actor and counted (normal)
 await h.as(5); const page = (await h.db.query(`SELECT public.tasks_notifications('all',NULL,30) v`)).rows[0].v
 const tomorrow = page.items.find(i => i.kind === 'TASK_DEADLINE_TOMORROW')
 assert.equal(tomorrow.actor, null); assert.equal(tomorrow.metadata.reminder, true); assert.equal(tomorrow.task.id, due.id)
 // a moved deadline is a new reminder; «Дедлайн завтра» off is respected
 await h.as(4); await h.db.query(`SELECT public.tasks_notification_settings_save($1::jsonb,false)`, [JSON.stringify({ deadline_tomorrow: 'off' })])
 await h.as(2); await h.cmd('update', { task_id: due.id, version: (await h.row(due.id)).version, deadline_at: '2026-12-25T12:00:00+01:00' })
 await h.sql(`SELECT app_private.task_deadline_reminders('2026-12-24T11:00:00Z')`)
 const moved = await h.sql(`SELECT recipient_employee_id::int r FROM public."Task_notifications" WHERE event_id IS NULL AND task_id=$1 AND kind='TASK_DEADLINE_TOMORROW' ORDER BY id`, [due.id])
 assert.deepEqual(moved.map(x => x.r), [2, 4, 5, 2, 5], 'person 4 switched «Дедлайн завтра» off')
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_notifications" WHERE event_id IS NULL`))[0].n, 7, 'reminder rows only: 5 + 2')
 assert.ok((await h.sql(`SELECT count(*)::int n FROM public."Task_notifications"`))[0].n > before)
})

// ---- РБ-079 Team -----------------------------------------------------------------------------------------------------------
test('РБ-079 / П-33: «Команда» — all employees for owner / administrator / director, only real subordinates for a manager, denied otherwise; metrics over readable tasks only', async t => {
 const h = await s5(); t.after(() => h.db.close())
 const access = async n => { await h.as(n); return (await h.rpc('tasks_context')).team_access }
 assert.deepEqual([await access(7), await access(6), await access(4), await access(2), await access(1), await access(8)], ['all', 'all', 'all', 'subordinates', null, null])
 await h.as(1); await h.deny(h.rpc('tasks_team', [JSON.stringify({})]))
 await h.as(8); await h.deny(h.rpc('tasks_team', [JSON.stringify({})]))
 // tasks of 5 in the current sprint (Грудень)
 await h.as(2)
 const open = await h.cmd('create', { title: 'Відкрите', assigned_to_employee_id: 5, deadline_at: '2026-12-29T17:00:00+01:00', estimated_minutes: 60 })
 const overdue = await h.cmd('create', { title: 'Прострочене', assigned_to_employee_id: 5, deadline_at: '2026-12-22T17:00:00+01:00' })
 const done = await h.cmd('create', { title: 'Виконане', assigned_to_employee_id: 5, deadline_at: '2026-12-28T17:00:00+01:00' })
 const cancelled = await h.cmd('create', { title: 'Скасоване', assigned_to_employee_id: 5, deadline_at: '2026-12-28T17:00:00+01:00' })
 const january = await h.cmd('create', { title: 'Січень, але цей тиждень', assigned_to_employee_id: 5, deadline_at: '2027-01-15T17:00:00+01:00', planned_for_date: '2026-12-23' })
 await h.as(5); await completeTask(h.cmd, done.id, done.version)
 await h.as(2); await h.cmd('status', { task_id: cancelled.id, version: cancelled.version, status: 'cancelled', reason: 'не потрібно' })
 await h.as(5); await h.cmd('time_add', { task_id: open.id, minutes: 45 }); await h.cmd('time_add', { task_id: done.id, minutes: 15 })
 // a task of employee 1 that the director cannot read (1 is not below 4)
 await h.as(1); await h.cmd('create', { title: 'Своє', deadline_at: '2026-12-29T17:00:00+01:00' })
 // manager 2: only 5
 await h.as(2); let team = await h.rpc('tasks_team', [JSON.stringify({})])
 assert.equal(team.scope, 'subordinates'); assert.deepEqual(team.employees.map(e => e.id), [5])
 const five = team.employees[0]
 assert.deepEqual([five.active, five.overdue, five.completed, five.counted, five.percent, five.estimated_minutes, five.actual_minutes],
  [2, 1, 1, 3, 33, 120, 60], 'Done / (not Cancelled) = 1 / 3; estimate without the cancelled task; time on the tasks themselves')
 assert.equal(team.sprint.id, await h.sid('2026-12'))
 // week of 21–27 Dec: the planned date pulls the January task into the week (РБ-064 / П-27)
 await h.as(2); team = await h.rpc('tasks_team', [JSON.stringify({ period: 'week', week: '2026-12-24' })])
 assert.deepEqual(team.week, { start: '2026-12-21', end: '2026-12-27' })
 assert.deepEqual([team.employees[0].active, team.employees[0].overdue, team.employees[0].counted], [2, 1, 2], 'overdue (22nd) + the planned January task')
 // the January sprint
 await h.as(2); team = await h.rpc('tasks_team', [JSON.stringify({ period: 'sprint', sprint_id: await h.sid('2027-01') })])
 assert.equal(team.employees[0].active, 1)
 // owner: every active employee with Work access (3 is inactive)
 await h.as(7); team = await h.rpc('tasks_team', [JSON.stringify({})])
 assert.equal(team.scope, 'all'); assert.deepEqual(team.employees.map(e => e.id).sort((a, b) => a - b), [1, 2, 4, 5, 6, 7, 8])
 assert.equal(team.employees.find(e => e.id === 1).active, 1)
 // director: lists everyone, but counts only tasks he may read (employee 1's own task is not readable for him)
 await h.as(4); team = await h.rpc('tasks_team', [JSON.stringify({})])
 assert.equal(team.employees.find(e => e.id === 1).active, 0, 'no unreadable task leaks into a figure')
 // department filter, validation, deactivated employees hidden
 await h.sql(`INSERT INTO public."Departments"(id,code,name,active,color) OVERRIDING SYSTEM VALUE VALUES(911,'team','Команда A',true,'blue')`)
 await h.sql(`INSERT INTO public."Employee_department_assignments"(employee_id,department_id,effective_from) VALUES(5,911,'2026-01-01')`).catch(() => null)
 await h.as(7); await assert.rejects(h.rpc('tasks_team', [JSON.stringify({ period: 'year' })]), /INVALID_QUERY/)
 await h.as(7); await assert.rejects(h.rpc('tasks_team', [JSON.stringify({ sprint_id: 999999 })]), /SPRINT_NOT_FOUND/)
 await h.sql(`UPDATE public."Employees" SET active=false WHERE id=8`)
 await h.as(7); assert.ok(!(await h.rpc('tasks_team', [JSON.stringify({})])).employees.some(e => e.id === 8))
 // the matrix decides: without team.view the manager has no «Команда»
 await h.as(6); await h.cmd('role_permission_set', { role: 'manager', permission: 'team.view', granted: false })
 assert.equal(await access(2), null)
 await h.as(2); await h.deny(h.rpc('tasks_team', [JSON.stringify({})]))
 void overdue; void january
})

// ---- РБ-080 recurring horizon ----------------------------------------------------------------------------------------------
test('РБ-080 / У-063 / П-31: instances for the whole sprint horizon (current + 3), monthly / quarterly in their month sprints, count from the rule start, no duplicates, new sprint extends', async t => {
 const h = await s5(); t.after(() => h.db.close())
 const dec = await h.sid('2026-12'), jan = await h.sid('2027-01'), feb = await h.sid('2027-02'), mar = await h.sid('2027-03')
 assert.equal((await h.sql(`SELECT app_private.rt_horizon()::text v`))[0].v, '2027-03-31', 'the end of the last sprint, not a fixed window')
 await h.as(2)
 const rule = r => ({ time: '11:00', ...r })
 const daily = await h.cmd('recurring_create', { template: { title: 'Daily', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'weekly', days_of_week: [1, 2, 3, 4, 5], starts_on: '2026-12-01' }) } })
 const monthly = await h.cmd('recurring_create', { template: { title: 'Щомісячне', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'monthly', day_of_month: 5, starts_on: '2026-11-05' }) } })
 const quarterly = await h.cmd('recurring_create', { template: { title: 'Квартальне', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'monthly', interval: 3, day_of_month: 15, starts_on: '2026-11-15' }) } })
 const counted = await h.cmd('recurring_create', { template: { title: '10 разів', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'daily', starts_on: '2026-12-20', end_type: 'count', count: 10 }) } })
 const until = await h.cmd('recurring_create', { template: { title: 'До 10.01', assigned_to_employee_id: 5, recurrence: rule({ frequency: 'weekly', days_of_week: [1], starts_on: '2026-12-01', end_type: 'until', until: '2027-01-10' }) } })
 const d = await h.instances(daily.id)
 const sprintsOf = list => [...new Set(list.map(x => x.s))].sort((a, b) => a - b)
 assert.deepEqual(sprintsOf(d), [dec, jan, feb, mar], 'a weekday task is in all four sprints')
 assert.equal(d[0].d, '2026-12-24'); assert.equal(d.at(-1).d, '2027-03-31')
 assert.ok(d.every(x => ![0, 6].includes(new Date(x.d + 'T00:00:00Z').getUTCDay())))
 const m = await h.instances(monthly.id)
 assert.deepEqual(m.map(x => [x.d, x.s]), [['2027-01-05', jan], ['2027-02-05', feb], ['2027-03-05', mar]], 'one in each sprint, unfinished at the same time (П-31)')
 assert.ok(m.every(x => x.status === 'todo'))
 assert.deepEqual((await h.instances(quarterly.id)).map(x => [x.d, x.s]), [['2027-02-15', feb]], 'quarterly: only the sprint of its month')
 assert.deepEqual((await h.instances(counted.id)).map(x => x.d), ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29'], 'count from the rule start (20th … 29th)')
 assert.deepEqual((await h.instances(until.id)).map(x => x.d), ['2026-12-28', '2027-01-04'])
 // repeated / overlapping generation adds nothing
 const total = (await h.sql(`SELECT count(*)::int n FROM public."Tasks" WHERE recurring_template_id IS NOT NULL`))[0].n
 assert.equal((await h.sql(`SELECT app_private.rt_generate(NULL,1000) v`))[0].v.created, 0)
 assert.equal((await h.sql(`SELECT app_private.rt_generate(NULL,1000) v`))[0].v.created, 0)
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Tasks" WHERE recurring_template_id IS NOT NULL`))[0].n, total)
 assert.equal((await h.sql(`SELECT count(*)::int n FROM (SELECT recurring_template_id,recurring_occurrence FROM public."Tasks" WHERE recurring_template_id IS NOT NULL GROUP BY 1,2 HAVING count(*)>1) x`))[0].n, 0)
 // a hand-edited instance keeps its changes, a completed one stays; the template change updates the other future ones
 await h.as(2); const [feb5] = m.filter(x => x.d === '2027-02-05')
 await h.cmd('update', { task_id: feb5.id, version: (await h.row(feb5.id)).version, priority: 'critical' })
 const [jan5] = m
 await h.as(5); await completeTask(h.cmd, jan5.id, (await h.row(jan5.id)).version)
 await h.as(2); const tpl = (await h.db.query('SELECT public.tasks_recurring_details($1) v', [monthly.id])).rows[0].v.template
 await h.cmd('recurring_update', { template_id: monthly.id, version: tpl.version, title: 'Щомісячний звіт' })
 const after = await h.instances(monthly.id)
 assert.deepEqual(after.map(x => [x.d, x.title, x.status]), [['2027-01-05', 'Щомісячне', 'completed'], ['2027-02-05', 'Щомісячне', 'todo'], ['2027-03-05', 'Щомісячний звіт', 'todo']])
 // deactivation removes the future unfinished instances in every sprint, keeps the completed one
 await h.as(2); const tpl2 = (await h.db.query('SELECT public.tasks_recurring_details($1) v', [daily.id])).rows[0].v.template
 const dailyDone = d[0]
 await h.as(5); await completeTask(h.cmd, dailyDone.id, (await h.row(dailyDone.id)).version)
 await h.as(2); await h.cmd('recurring_set_active', { template_id: daily.id, version: tpl2.version, active: false })
 assert.deepEqual((await h.instances(daily.id)).map(x => x.d), ['2026-12-24'])
 // a new sprint (1 April's rollover on 1 January's horizon move) extends the instances to its end at once
 await h.today('2027-01-01')
 await h.sql(`SELECT app_private.sprint_maintain('2027-01-01T08:00:00Z')`)
 const apr = await h.sid('2027-04')
 assert.ok(apr > 0)
 assert.deepEqual((await h.instances(monthly.id)).map(x => x.d), ['2027-01-05', '2027-02-05', '2027-03-05', '2027-04-05'])
 assert.equal((await h.instances(daily.id)).length, 1, 'an inactive template stays off')
})

// ---- РБ-072 / РБ-073 / РБ-074 server contract ----------------------------------------------------------------------------
test('РБ-073 / П-28: quick creation defaults on the server — chosen sprint, To do, author as assignee, Medium, 30 min, no deadline; Backlog; subtask inherits departments / category, not tags', async t => {
 const h = await s5(); t.after(() => h.db.close())
 const feb = await h.sid('2027-02')
 await h.as(5)
 const quick = await h.cmd('create', { title: 'Швидке', sprint: feb, deadline_at: null })
 assert.deepEqual([quick.status, Number(quick.assigned_to_employee_id), Number(quick.created_by_employee_id), quick.priority, quick.estimated_minutes, quick.deadline_at, Number(quick.sprint_id)],
  ['todo', 5, 5, 'medium', 30, null, feb])
 const back = await h.cmd('create', { title: 'У беклог', sprint: 'backlog' })
 assert.deepEqual([back.status, back.deadline_at, back.sprint_id], ['backlog', null, null])
 // optional controls beside the title
 const withDeadline = await h.cmd('create', { title: 'З дедлайном', sprint: feb, deadline_at: '2027-02-10T17:00:00+01:00', priority: 'high' })
 assert.deepEqual([withDeadline.priority, Number(withDeadline.sprint_id)], ['high', feb])
 await assert.rejects(h.cmd('create', { title: 'Беклог з дедлайном', sprint: 'backlog', deadline_at: '2027-02-10T17:00:00+01:00' }), /BACKLOG_DEADLINE/)
 // subtask from the parent row: departments + category of the parent, never its tags
 await h.sql(`INSERT INTO public."Departments"(id,code,name,active,color) OVERRIDING SYSTEM VALUE VALUES(901,'s5a','Alpha',true,'blue')`)
 await h.as(5); const tag = await h.cmd('tag_create', { name: 'Важливо' })
 const parent = await h.cmd('create', { title: 'Батько', department_ids: [901], tag_ids: [tag.id], sprint: feb, deadline_at: null })
 const child = await h.cmd('create', { title: 'Дитина', parent_task_id: parent.id, deadline_at: null })
 const card = await h.details(child.id)
 assert.deepEqual(card.departments.map(x => Number(x.id)), [901]); assert.deepEqual(card.tags, [])
 // a person without create rights is refused
 await h.as(6); await h.cmd('role_permission_set', { role: 'expert', permission: 'tasks.create.self', granted: false })
 await h.as(6); await h.cmd('role_permission_set', { role: 'expert', permission: 'tasks.assign', granted: false })
 await h.as(8); await assert.rejects(h.cmd('create', { title: 'Ні', sprint: feb, deadline_at: null }), /TASKS_DENIED|denied|DENIED/i)
})

test('РБ-072 / РБ-074: inline and bulk edits use the card commands — the same rights, versions and status rules; 4 of 5 change, the blocked one names its reason and writes no history', async t => {
 const h = await s5(); t.after(() => h.db.close())
 await h.as(2)
 const make = async title => completeTask(async (a, b) => h.cmd(a, b), (await h.cmd('create', { title, assigned_to_employee_id: 5, deadline_at: '2026-12-30T17:00:00+01:00' })).id, 1).catch(() => null)
 void make
 const ids = []
 for (const title of ['T1', 'T2', 'T3', 'T4', 'T5']) {
  let x = await h.cmd('create', { title, assigned_to_employee_id: 5, deadline_at: '2026-12-30T17:00:00+01:00' })
  x = await h.cmd('status', { task_id: x.id, version: x.version, status: 'in_progress' })
  x = await h.cmd('status', { task_id: x.id, version: x.version, status: 'review' })
  ids.push(x.id)
 }
 // T5 has an unfinished subtask
 await h.cmd('create', { title: 'Незавершене', parent_task_id: ids[4], assigned_to_employee_id: 5, deadline_at: null })
 const results = []
 for (const id of ids) {
  try { await h.cmd('status', { task_id: id, version: (await h.row(id)).version, status: 'completed' }); results.push([id, 'ok']) } catch (e) { results.push([id, /SUBTASKS_INCOMPLETE/.test(e.message) ? 'SUBTASKS_INCOMPLETE' : e.message]) }
 }
 assert.deepEqual(results.map(r => r[1]), ['ok', 'ok', 'ok', 'ok', 'SUBTASKS_INCOMPLETE'], '«Змінено 4 з 5. 1 пропущено: #… — є незавершені підзавдання»')
 const ev = await h.sql(`SELECT task_id::int t,count(*)::int n FROM public."Task_events" WHERE task_id = ANY($1::bigint[]) AND event_type='TASK_STATUS_CHANGED' AND metadata->>'to'='completed' GROUP BY 1 ORDER BY 1`, [ids])
 assert.deepEqual(ev.map(x => x.t), ids.slice(0, 4), 'each change in the history of its own task, nothing for the skipped one')
 // inline: priority / assignee / deadline through update / assign; another person without rights is refused
 await h.as(1); await h.deny(h.cmd('update', { task_id: ids[4], version: (await h.row(ids[4])).version, priority: 'low' }))
 await h.as(5); await h.deny(h.cmd('assign', { task_id: ids[4], version: (await h.row(ids[4])).version, assigned_to_employee_id: 1 }))
 await h.as(2); const pr = await h.cmd('update', { task_id: ids[4], version: (await h.row(ids[4])).version, priority: 'low' })
 assert.equal(pr.priority, 'low')
 await h.as(2); await assert.rejects(h.cmd('update', { task_id: ids[4], version: pr.version - 1, priority: 'high' }), /TASK_VERSION_CONFLICT/)
 // backlog rules are the same inline (a Backlog task has no deadline)
 await h.as(5); const back = await h.cmd('create', { title: 'Беклог', sprint: 'backlog' })
 await h.as(5); await assert.rejects(h.cmd('update', { task_id: back.id, version: back.version, deadline_at: '2027-01-05T17:00:00+01:00' }), /BACKLOG/)
})
