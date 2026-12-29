# Stage 5, batch 1 — РБ-055 … РБ-070 (task5.pdf §§1–4): implementation and UAT report

Date: 2026-12-24. Prompt: `screens/prompt5_1-4.md`. Spec: `task5.pdf` (authoritative), plan: `plan5.md`.
Scope: the 16 requirements РБ-055 … РБ-070 only; РБ-071 … РБ-082 are not implemented (later batches).

## 1. Environment

| Target | Evidence |
|---|---|
| UAT `meuzkduxttjcuiynsnaa` (https://meuzkduxttjcuiynsnaa.supabase.co) | `.env` active `VITE_SUPABASE_URL` = UAT, PROD lines commented; publishable key (opaque) — no other Supabase variables; CLI link `supabase/.temp/linked-project.json` = UAT; DB access only through a short-lived CLI login whose host had to be `db.meuzkduxttjcuiynsnaa.supabase.co` (the runner refused anything else; read-only transactions by default) |
| Writes on UAT | migrations 202612240001 … 006 + their history rows; the acceptance run was one ROLLED BACK transaction (data fingerprint before = after) |
| Production | not accessed, not changed. No deployment, no Edge Function, no Storage object change, no Git operation |

Backup before any write: `backups/test/stage5/20261224-122322-UTC` (pg_dump of public, app_private, auth, storage,
supabase_migrations; restore into a local PostgreSQL 18: 105 tables, row counts and 336 function bodies identical).

## 2. Requirements

| РБ | Status | What changed | Verified |
|---|---|---|---|
| 055 | Done | Role directory (`app_private.roles`, custom roles `custom-<n>`), permission catalog, key `roles.manage` (owner + administrator), commands role_create / role_update / role_set_active / role_permission_set, deferred lockout guard (last role / last active employee with `roles.manage`, every path, serialised), editable matrix in «Доступи» with «Показати неактивні», administrator log under the matrix (006) | PGlite tests, UAT acceptance 055-1…16 (rolled back), local two-session race (second removal refused), browser |
| 056 | Done | Inactive employees / categories / departments / roles hidden by default with «Показати неактивні» + «Відновити»; selectors offer active values only (parent category, departments, participants, roles, assignee); server refuses new inactive references (INACTIVE_CATEGORY, INVALID_DEPARTMENT, INVALID_PARTICIPANT, INACTIVE_ROLE); existing references shown «(неактивний)» | tests + UAT 056-1…3 |
| 057 | Done | Departments: colour (12 tokens), create / rename / recolour / deactivate / restore with `dictionaries.manage` (П-26), refused while active employees belong to it; one chip component in lists, card, create form, filters | tests + UAT 057-1…5 |
| 058 | Done | Right column of the card saves itself (per-field queue with the newest version, optimistic value, «Збережено», reason + confirmed value after a refusal); shared «calendar + time» field (15-minute steps, 09:00 / 12:00 / 18:00 / 23:59, manual entry, clearing) in the card, creation form, «Заплановано на», deadline filters; client commands queue instead of being dropped | browser |
| 059 | Done | Presets 15 хв … 8 год + «Інше…» (hours / minutes or text), 30 min on every create path (column default + create), «2 год 30 хв» display | tests + UAT 059-1 |
| 060 | Done | Status on the right of the header removed; chip under the title + «Статус» field | browser |
| 061 | Done | Sprint chip per subtask in the parent card → open sprints / «Беклог», server preview, Backlog confirmation when a deadline is cleared, refusals for In progress / In review / On hold | browser |
| 062 | Done | `Task_departments` (migrated from `task_department_id`, kept as mirror), `Task_participants` (participants read the task, «Релевантні мені», notifications), set_departments / set_participants, multi-value filters «Відділ» / «Учасник» | tests + UAT 062-1…5 |
| 063 | Done | New subtasks (all create paths) copy the parent's active departments and category; no cascade later | tests + UAT 063-1…2 |
| 064 | Done | `planned_for_date` + optional time, set_planned_for (edit right or assignee), week view by planned date (П-27), sprint / overdue by deadline, past planned date yellow, sort + optional column | tests + UAT 064-1…2 |
| 065 | Done | Rich editor (toolbar, Ctrl/Cmd shortcuts, Markdown input rules) for descriptions, comments, replies, edits; `description_format` / comment `format`; server sanitiser; legacy texts shown as typed | tests + UAT 065-1…3 |
| 066 | Done | 5 MB in the bucket and in file_register / recurring files (exact boundary), «до 5 МБ», multi-file with per-file progress / reason, drag-and-drop on the card, Ctrl+V screenshots in the card, description and comment (stored as task attachments, referenced as `attachment:<id>`) | tests + UAT 066-1…4, browser (6 MB refused) |
| 067 | Done | «Дублювати» in the card and row menus, options (all on, П-29), «(копія)», same sprint / Backlog, To do / Backlog, unchecked checklist, subtasks, attachments copied with `file_copy`, «Створено як копію #id»; never comments / activity / time; copy of a subtask of a closed parent becomes top-level (005) | tests + UAT 067-1…5 |
| 068 | Done | Drafts (description, comment / reply / edit, title, time form, creation form, duplicate name) protect closing (×, Esc), opening another task, leaving the page, «Модулі», sign-out, tab close (beforeunload); «Є незбережені зміни. Закрити без збереження?» — «Залишитися» / «Закрити»; autosaved fields never ask | browser |
| 069 | Done | Header timer on every page («⏱ 00:12:34 · #226 Назва», 1-second display from server time), card plate with Пауза / Продовжити / Стоп, one open session per person (also paused), confirmed switch («Таймер працює на #226 (…). Зупинити його і запустити тут?»), retries create no duplicate entry, > 10 h highlighted (П-32) | tests + UAT 069-1…8, browser |
| 070 | Done | `Task_time_entries` (timer / manual / legacy), «Облік часу» block (estimate, actual, «Разом з підзавданнями»), «+ Додати час» («1h 30m», today), own edit / delete, others only `tasks.admin`, activity events, `actual_minutes` = cache of entries | tests + UAT 070-1…8 |

## 3. Database (all applied on UAT, one transaction per file, function-fingerprint gate against a rehearsal on the backup restore)

| Migration | UAT history | Content |
|---|---|---|
| 202612240001_stage5_access | 20261224123025 | roles, catalog, `roles.manage`, lockout guard, inactive guards, department colours, role / department commands, `tasks_roles`, `tasks_context` (+department_directory, roles) |
| 202612240002_stage5_task_fields | 20261224123033 | Task_departments, Task_participants, planned_for_*, description_format, comment format, sanitiser, inheritance, 30-minute default, `tasks_people`; tasks_details / tasks_sprint_data / tasks_list / task_can_read / notifications patched |
| 202612240003_stage5_time | 20261224123040 | pause / resume / switch, Task_time_entries + backfill (12 timer entries from 12 closed sessions), actual cache, `tasks_timer_current`, time block in tasks_details |
| 202612240004_stage5_files_duplicate | 20261224123045 | 5 MB (bucket + server), duplicate, file_copy |
| 202612240005_stage5_duplicate_parent | 20261224124907 | copy of a subtask of a closed parent → top-level |
| 202612240006_stage5_role_journal | 20261224125643 | administrator log of roles / departments in `tasks_roles` |

Integrity on UAT after the apply: no task row, version or description changed; 0 orphan / duplicate links; 0 closed
sessions without entry; `actual_minutes` = entries (total +0.54 min from second-precision rounding of existing
sessions); new tables RLS on, no client grants; 0 existing files > 5 MB. Rollbacks: `supabase/rollback/stage5`
(README) — rehearsed on the restore: exact catalog and data back.

## 4. Tests (final run 2026-12-24)

| Command | Result |
|---|---|
| `npm run lint` (oxlint) | clean |
| `npm test` (node, PGlite; incl. `tests/stage5-server.test.mjs` 16, `tests/stage5-ui.test.mjs` 12) | 424 / 424 passed |
| `npx playwright test` (all of `tests/browser`, mocked backend, port 5174; incl. `stage5.spec.js` 18) | 337 passed, 0 failed, 32 skipped (pre-existing `test.skip`, none added) |
| `npx vite build --mode uat` | OK; the bundle references only `meuzkduxttjcuiynsnaa` |
| UAT acceptance (`acceptance.sql`, one rolled-back transaction, JWT claims of real accounts) | 65 / 65 PASS, data fingerprint unchanged |
| Local real PostgreSQL 18: rehearsal + rollback on the backup restore, two-session lockout race | catalog + data identical after rollback; second removal refused |

## 5. Decisions to review (details in `docs/work-module-decisions.md` D-124 … D-135)

- D-125: «Заплановано на» is a new field; the scheduler's `planned_date` (96 UAT tasks, mostly process steps) is untouched
  and its old card form («Планування» with a Save button) is no longer shown.
- D-126: new key `roles.manage`; the lockout guard covers application requests (JWT), not owner maintenance sessions.
- D-127: participants may read the task (spec «Учасники бачать завдання»); the plan's «without bypassing visibility» is
  read as «only by an explicit grant of somebody who may edit the task» — the owner may restrict this.
- D-130: rich text = Markdown subset + server sanitiser; recurring templates and process drafts stay plain text.
- D-132: subtask time counts every live descendant (like progress); manual entries by assignee, participant or editor.

## 6. Not done / deferred

- UI on UAT itself (signed in) — not run: needs an interactive sign-in; all UI checks ran on the mocked browser suite.
- РБ-071 … РБ-082 (columns registry, inline / quick / bulk, links, preferences, tags, summaries, Team, recurrence horizon,
  notification modes, browser history) — not implemented; only the minimal integration points listed in D-124.
- Timer start stays assignee-only (D-92); participants log time manually.
- Copying an attachment above 5 MB depends on the Storage copy endpoint (not testable on UAT: no such files).
- Production: needs the РБ-029 release with a new approval.
