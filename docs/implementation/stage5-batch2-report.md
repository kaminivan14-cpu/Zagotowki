# Stage 5, batch 2 — РБ-071 … РБ-082 (task5.pdf §§5–6): implementation and UAT report

Date: 2026-12-24. Prompt: `screens/prompt5_5-6.md`. Spec: `task5.pdf` (authoritative), plan: `plan5.md`. Batch 1
(РБ-055 … РБ-070): `docs/implementation/stage5-batch1-report.md`. Decisions: `docs/work-module-decisions.md` D-136 … D-147.

## 1. Environment

| Target | Evidence |
|---|---|
| UAT `meuzkduxttjcuiynsnaa` (https://meuzkduxttjcuiynsnaa.supabase.co) | `.env` active `VITE_SUPABASE_URL` = UAT (PROD lines commented); CLI link = UAT; every DB call through a short-lived CLI login whose host had to be `db.meuzkduxttjcuiynsnaa.supabase.co` (anything else refused; read-only transaction unless an explicit write); the UAT build bundle references only `meuzkduxttjcuiynsnaa` |
| Writes on UAT | migrations 202612240007 … 011 + their history rows; the РБ-080 backfill (25 recurring instances of the 3 active UAT templates); the acceptance runs were ROLLED BACK (data fingerprint before = after) |
| Not touched | production (no access), deployment, Edge Functions, Storage objects, scheduler settings (reminders stay OFF), Git |

Backup before the first write: `backups/test/stage5/20261224-140214-UTC` (118 tables, row counts identical after a local
restore, function fingerprint `c67579ea…` identical to UAT).

## 2. Requirements

| РБ | Status | Implementation | Server / policy | Verified |
|---|---|---|---|---|
| 071 | Done | Column registry (`src/tasks/listColumns.js`): 15 optional columns, «Назва» fixed; «Вид» → «Колонки» with check boxes, drag-reorder, ↑/↓, «Стандартний набір» | stored by РБ-076; rows carry `author`, `tags` | unit, browser |
| 072 | Done | Editable cells (`InlineCell.jsx`): priority, assignee, participants, departments, category, tags, deadline, planned, estimate, sprint (move dialog) — the card's commands with the row version; read-only cells not interactive | rows `can_assign`, `can_planned` (same rules as the card) | unit, browser, PGlite, UAT 072-1 |
| 073 | Done | «+ Додати завдання» under every sprint / Backlog (`QuickTaskRow.jsx`), Enter = one task + clean field, Esc cancels; assignee / deadline / priority beside the title; subtask row keeps open | server defaults (П-28: author; To do / Backlog; Medium; 30 min; no deadline) | PGlite, browser, UAT 073-1/2 |
| 074 | Done | Bottom bar (`BulkBar.jsx`): Статус, Пріоритет, Виконавець, Учасники, Відділи, Теги (add / remove / replace), Спринт, Дедлайн, Дублювати (with attachments), Видалити, «Зняти вибір»; «Змінено 4 з 5 …» with each skipped task and the reason | each task's own command | unit, browser, PGlite, UAT 074-1/2 |
| 075 | Done | «Копіювати посилання» in the card and row menus (`?task=<id>` only); «Посилання скопійовано» only after the clipboard accepted, otherwise manual copy; a denied / missing task shows «Завдання недоступне» | tasks_details access unchanged | unit, browser |
| 076 | Done | Server preferences per user and page (`viewPrefs.js`, `viewState.js`, `useSprintPage.js`): filters, sort, mode, columns, compact, List/Board, Month/Week, groups, summary; «Фільтри змінено»; «Скинути до стандартних»; «Вигляд не збережено» on a failed save | `Task_view_preferences`, `tasks_view_preferences[_save]` (own rows only) | PGlite, unit, browser, UAT 076-1…4 |
| 077 | Done | Tags: picker with create-on-Enter (`TagPicker.jsx`), chips, column, inline, filter OR / «усі вибрані», sort by first tag, directory in Admin (rename, colour, merge, deactivate, restore), card / create / duplicate | `Task_tags`, `Task_tag_links`, `tags.create`, tag commands, `set_tags`, `tasks_tags` | PGlite, unit, browser, UAT 077-1…10 |
| 078 | Done | «Підсумки» (`SprintSummary.jsx`), collapsed by default and saved; statuses, overdue, completion, estimate, actual, unassigned; clicks apply filters | client, same rows as the list | unit, browser |
| 079 | Done | «Команда» (`TeamScreen.jsx`): period sprint / week, department filter, every column sortable, totals; a person → planning with assignee filter | `tasks_team`, `team_access`, `team.view(.all)` | PGlite, unit, browser, UAT 079-1…6 |
| 080 | Done | — | horizon = end of the 4th sprint, П-31, generation on a new sprint; backfill script | PGlite, UAT 080-1…4 + backfill |
| 081 | Done | «Сповіщення» settings (11 types × 3 modes, reset), pop-ups for «Звичайне», «Фонове» marked in the centre | `Task_notification_preferences`, delivery trigger, reminders (OFF), `tasks_notifications_latest` | PGlite, browser, UAT 081-1…8 |
| 082 | Done | History entries for pages and tasks (`shell/history.js`, TasksApp), filters replace the entry, scroll / context per entry, Back with drafts asks РБ-068, × = Back, direct link → list; main entry `?view=` opens Work | — | unit, browser |

Integration with batch 1: tags in duplicate (option «Теги») and create; quick subtask inherits departments / category, never
tags; participants are recipients (and «Мене додано учасником» a type); planned date column / sort / week; timer, notification
and Team links open the canonical task address; drafts guard Back / Forward; time totals in the summary / Team = own entries.

## 3. Database (UAT, one transaction per file, function-fingerprint gate against the rehearsal)

| Migration | UAT history | Content |
|---|---|---|
| 202612240007_stage5_view_preferences | 20261224140615 | `Task_view_preferences`, two RPCs |
| 202612240008_stage5_tags | 20261224140619 | tags, links, `tags.create`, commands, reads, list row fields |
| 202612240009_stage5_notifications | 20261224140624 | modes, delivery trigger, reminders (gate OFF), unread / centre / pop-up reads, tick hook |
| 202612240010_stage5_team | 20261224140629 | `team_access`, `tasks_team`, `team.view(.all)`, `tasks_context.team_access` |
| 202612240011_stage5_recurring_horizon | 20261224140633 | horizon, П-31, `rt_next`, generation on a new sprint |
| 202612240012_stage5_notification_delivery_commit | 20261224141811 | the РБ-081 classification at commit (deferred trigger), reminders skip «Вимкнено» |

Integrity on UAT after the apply (= rehearsal): 155 tasks, task versions md5 unchanged, 53 notifications (all «Звичайне»),
733 events, new tables RLS on and without client grants, new RPCs executable by `authenticated` only, reminders OFF.
Backfill (`supabase/upgrades/uat/stage5_rb080_recurring_backfill.sql`): 3 active templates, 23 → 48 instances, 0 existing
changed, 0 duplicate keys, 0 beyond the horizon, repeat run 0; 0 ambiguous rows (no instance without its key); the 6
non-Backlog instances without a sprint are old completed ones from before the sprints (unchanged).
Recovery: `supabase/rollback/stage5/202612240012 … 007` newest first (rehearsed: identical catalog and data), then the
backup restore if needed. The backfill instances stay after a rollback (ordinary tasks).

## 4. Tests

| Command | Result |
|---|---|
| `npm run lint` (oxlint) | clean (0 warnings) |
| `npm test` (node + PGlite; incl. `stage5-batch2-server` 9, `stage5-batch2-ui` 9, batch-1 suites, rollback chains) | 448 / 448 |
| `npx playwright test` (all of `tests/browser`, mocked backend, port 5174; incl. new `stage5b.spec.js` 14) | 351 passed, 0 failed, 32 skipped (pre-existing `test.skip`) |
| `npx vite build --mode uat` | OK; the bundle references only `meuzkduxttjcuiynsnaa` |
| UAT acceptance batch 2 (one rolled-back transaction, JWT claims of real accounts 1 / 2 / 9 / 10 / 14) | 41 / 41, data fingerprint unchanged |
| UAT regression batch 1 (same method) | 65 / 65, data fingerprint unchanged |
| Rehearsal on the backup restore (local PostgreSQL 18) | forward, integrity, rollback = identical catalog and data; backfill 25 / 0 changed / repeat 0 |

Tests whose expectations changed with the replaced behaviour (explicitly): Plan 2 recurring scenarios pin the former
one-month window (`plan2-recurring`), «П-3» example rewritten to П-31; У-018 deactivation counts the instances of the new
horizon (100); real-PostgreSQL rollback chain expects the 008 / 010 permission archives; duplicate options include «Теги»;
the bulk bar buttons (`Спринт`, `Видалити`); a denied direct link shows «Завдання недоступне».

## 5. Open decisions / limitations

- Reminders «Дедлайн завтра» / «Прострочене» are generated only when the owner switches
  `app_private.maintenance_settings.reminders_enabled` on (UAT: off — real people would receive them).
- D-141 (tag names unique case-insensitively, merge without task versions), D-142 (summary denominators), D-143 (Team
  scope: whole reporting subtree; actual time = time on the employee's tasks), D-145 (kinds outside the 11 types stay
  «Звичайне») — technical defaults to confirm.
- UI on UAT with a real sign-in: not run (needs an interactive sign-in); all UI checks on the mocked browser suite.
- Cross-device preference sync is shown by the server merge tests, not by two real browsers.
- Production: needs the РБ-029 release with its own approval (migrations 001 … 011 + the backfill).
