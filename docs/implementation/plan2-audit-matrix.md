# Plan 2 — audit matrix and Stage 0 findings (task2.md РБ-015 … РБ-029)

Date: 2026-11-19. Branch: `feature/TASK2-claude-implementation` (working tree only; the owner commits).
Sources: `task2.md`, `plan2.md`, `task1.md` (the prompt calls it `task.md`; that path does not exist — `task1.md`
is the previous specification), `plan.md`, `docs/work-module-decisions.md`, the code and a PGlite replay of the full
migration chain. Status vocabulary: **Implemented + tested locally** (real migration SQL in PGlite and/or mocked
browser) / **Blocked on TEST** (not executed against `meuzkduxttjcuiynsnaa`) / **Not implemented**.

## 0. Stage 0 safety gates — result

| Gate | Result |
|---|---|
| Repository root | `/Users/nazarii/Desktop/Zagotowki` (git top level verified). |
| `.mcp.json` target | `https://mcp.supabase.com/mcp?project_ref=meuzkduxttjcuiynsnaa` — TEST ref, matches the allowlist. Not edited. |
| Supabase MCP connection | 2026-11-20: connected; `get_project_url` = `https://meuzkduxttjcuiynsnaa.supabase.co`; PostgreSQL 17.6; TEST lacks 202610070001 and 202610100001/2; no Plan 2 object present (see `plan2-execution-log.md`). |
| Other DB access | `.env` points the frontend at `meuzkduxttjcuiynsnaa` with the public anon key only. No service key, no DB URL, no Supabase CLI. |
| Pre-change backup | **Not created** — needs the TEST DB password + service-role key (MCP is SQL only). Tool ready and verified end to end on real PostgreSQL: `scripts/plan2-test-backup.mjs` (TEST-only guard, pg_dump, Storage archive, manifest + SHA-256, restore into a disposable local PostgreSQL 18 cluster). |
| Database changes on TEST | **None executed.** All seven migrations are prepared and tested on disposable PGlite copies only. |
| Rollback | One rollback per migration, catalog-exact on disposable copies (`tests/plan2-rollback.test.mjs`). README: `supabase/rollback/plan2/README.md`. |
| Production | **NOT EXECUTED — PRODUCTION NOT AUTHORIZED.** No production access attempted. |

Consequence: every requirement below is at most "implemented + tested locally"; acceptance on TEST is blocked until
the owner authorizes MCP (or supplies TEST credentials), the backup is taken and verified, and the migrations are applied.

## 1. Requirement → implementation matrix

| Req | Before this work | Change | Files / DB objects | Rights (server) | Tests | Status |
|---|---|---|---|---|---|---|
| РБ-015 checklist | add + toggle only | edit (Enter/blur, Esc), delete, reorder (keyboard ↑↓), activity events `CHECKLIST_*`; append order | `202611190001`: `task_checklist_command`, `task_can_edit`; `ChecklistSection.jsx` | task-edit right (author / planner); toggle unchanged | `plan2-stage1.test.mjs` (2), `plan2-stage1.spec.js` (2) | Implemented + tested locally |
| РБ-016 activity | expanded list | collapsed by default, «Активність (N)» from `events_total`, animated, comments outside | `TaskDetailsDialog.jsx` `CollapsibleSection`; `tasks_details.events_total` | — | stage1 DB + browser, `tasks-shell.spec.js` workspace | Implemented + tested locally |
| РБ-021 comments | append-only events, no edit | edit (author), delete (author/director/admin) as overlay `Task_comment_states`; tombstone; no notification on edit; notifications show current text / deleted state | `task_comment_command`, `task_event_json`, `tasks_notifications`; `CommentsSection.jsx` | `comment_edit`: author; `comment_delete`: author or `tasks.comments.moderate` (administrator, director) + read access | stage1 DB (direct API attempts), browser | Implemented + tested locally |
| РБ-017 Show closed | «Завершені» tab | tab removed (П-1); session switch «Показати закриті» (reset on sign-out/new login); closed rows muted in place | `tasks_list` (`show_closed`), `TaskListScreen.jsx`, `taskFilters.js` | read rules unchanged | stage1 DB, browser | Implemented + tested locally |
| РБ-018 multi-select | single status/priority | `statuses[]`/`priorities[]` (OR inside, AND across), «Статус (2)», clear one / all, Backlog option; U-004 chain kept | `tasks_list`, `TaskFilters.jsx` | — | stage1 DB (exact set + chain), browser | Implemented + tested locally |
| РБ-019 counters | shifting badges | same geometry selected/unselected (tabular digits, min width, fixed column); counters = matching rows under the same filters + closed visibility | `tasks-ui.css`, `task-list.css`, `tasks_list.views` | — | stage1 DB (counter = rows for 3 views × filters), browser (1/3 digits, 375 / 1440) | Implemented + tested locally |
| РБ-026 Backlog | — | first status; assignee/deadline optional; never overdue; blocks parent; `set_backlog` in/out; refused for templates and instances | `Tasks_status_check`, `tasks_assignee_outside_backlog`, `task_backlog_*`; `BacklogControl.jsx`, create dialog | create: `tasks.create.self` / assign scope; transitions: edit right. NULL-assignee hardening of older checks (toggle, attach, result) | stage1 DB, browser | Implemented + tested locally |
| РБ-020 delete / trash | leaf-only soft delete (D-1/D-26) | cascade soft delete as one operation, exact server count, trash (own / all), restore exact operation (root becomes root if parent gone), notifications once per assignee, «Завдання видалено» state, 30-day purge via claim → Storage API → finish | `202611190002`: `Task_deletion_operations/_items`, `task_trash_command`, `tasks_trash`, `tasks_delete_preview`, `tasks_maintenance_purge_*`; Edge `tasks-maintenance`; `TrashScreen.jsx`, `DeleteTaskDialog.jsx` | delete/restore/trash: author or `tasks.delete.any` (administrator, director); purge: service role only | `plan2-trash.test.mjs` (6), `maintenance-handler.test.mjs` (2), `plan2-trash.spec.js` (5) | Implemented + tested locally |
| РБ-023 recurring section | legacy `Recurring_task_templates` (no scheduler) | `Recurring_templates` tree, rule v2 (daily, Mon–Fri, weekdays, monthly date / Nth weekday incl. last, quarterly, yearly, interval, time, start, end never/until/count), У-020 tree rule, grouping / copied nodes | `202611190003`; `RecurringScreen.jsx`, `RecurringTemplateDialog.jsx`, `TasksRecurrenceRuleControl.jsx`, `src/shared/recurringRule.js` | read/edit like tasks, delete like tasks; no new rights | `plan2-recurring.test.mjs` (9), `recurring-rule.test.mjs` (JS = SQL on 52 rules), `plan2-recurring.spec.js` (4) | Implemented + tested locally |
| РБ-024 template files (D-63) | — | template attachments offered read-only to instances | `202611190007`, `RecurringTemplateDialog.jsx`, `TaskAttachments.jsx` | template edit right | `plan2-recurring.test.mjs` «template attachments», browser «D-63» | Implemented + tested locally |
| РБ-024 generation | — | window today … +1 calendar month (inclusive, Europe/Warsaw); daily/weekly fill the window; monthly/yearly one open instance (П-3); idempotent unique `(template, local date)`; triggers: job, template change, completion; no assignment notifications; «automatic» activity | `rt_generate`, `rt_create_instance`, `tasks_maintenance_recurring_generate` | job: service role | recurring DB (3 examples, DST, leap, month end, year change, retries) | Implemented + tested locally |
| РБ-025 active/inactive | — | switch in list and card; cascade with reason `parent`/`manual`; hide future open instances; reactivate from today, no backfill; filter Active/Inactive/All; template history | `rt_command recurring_set_active`, `rt_hide_future`, `rt_restore_future` | edit right | recurring DB, browser | Implemented + tested locally |
| РБ-027 create type | one ordinary form | Звичайне (default) · Періодичне · Процес; shared fields kept; section preselects type; lands in the object's section; Process hands over to the existing wizard | `TaskCreateDialog.jsx`, `TasksApp.jsx`, `Processes.jsx` | entity's own server rules | `plan2-recurring.spec.js` (2) | Implemented + tested locally |
| РБ-022 legacy recurrence | recurrence on ordinary tasks | inventory, dry run = execution, idempotent migration keeping ids/status/comments/files; then `RECURRENCE_MOVED`; control removed from the ordinary form | `202611190004` (helpers), `202611190005` (switch-off, refuses while unmigrated legacy exists) | `tasks.admin` | `plan2-legacy.test.mjs` (3, incl. exact legacy-date equivalence) | Implemented + tested locally; **migration of TEST data awaits owner review** |
| РБ-028 employees & access | Supabase invite (≤24 h link), email only in Auth | e-mail on the employee (unique normalized), 72 h single-use hashed invitation via Edge `employee-access`, accept page, deactivation (counts, reassignment, ban), quality report, statuses | `202611190006`; Edge `employee-access`; `EmployeeAccess.jsx`, `InviteAcceptScreen.jsx` | existing `tasks.admin` + `employees.manage` | `plan2-employees.test.mjs` (4), `employee-access-handler.test.mjs` (3), `plan2-employees.spec.js` (5) | Implemented + tested locally; **real e-mail blocked (no SMTP)** |
| РБ-029 production | — | readiness document only | `plan2-production-readiness.md` | — | — | **NOT EXECUTED — PRODUCTION NOT AUTHORIZED** |

## 2. Previous stage (РБ-001 … РБ-014) — compatibility

Kept unchanged and covered by the existing suites (all green: unit/DB and 259+ browser tests): header/sidebar
(РБ-001–003, plus the new «Періодичні завдання» entry), unlimited nesting and parent change (РБ-004/008), create form
(РБ-006, minus recurrence), hierarchical list (РБ-007), views My/Team/Relevant/All with the U-004 chain (РБ-009),
direct-children progress and completion guard (РБ-010/У-003), notification centre and immutable activity (РБ-013),
attachments (РБ-014).

Superseded on purpose (tests updated, not deleted): ordinary-task recurrence (РБ-005 → РБ-022), the «Завершені» tab
(РБ-010 → РБ-017), the D-1/D-26 delete policy (РБ-011 → РБ-020: parents now cascade; planners who are not authors lose
delete), Activity always open (РБ-013 → РБ-016), single create type (РБ-002 → РБ-027). The older `tasks_list` contract
(without `show_closed`) still answers older clients.

## 3. Roles and permissions (P-6)

task2.md §11 and §14 mention «П-6», but the questions table ends at П-5. **P-6 was not invented.** Actual roles:
`owner, administrator, director, expert, specialist, manager, su-chef, shift-manager, sushi-master, crafter, employee`.

| Concept in task2.md | Mapped to | Plan 2 permission |
|---|---|---|
| Автор | `created_by_employee_id` of the task (deleter for the trash, task2.md: «видалені ним») | — |
| Директор | role `director` | `tasks.delete.any`, `tasks.comments.moderate` |
| Адміністратор | role `administrator` | `tasks.delete.any`, `tasks.comments.moderate` |
| Owner («Власник») | **ambiguous** — has almost the administrator permission set and is treated like one by `canManageEmployee`, but is a separate role | **not granted** (conservative). One-line decision for the owner: `INSERT INTO app_private.role_permissions VALUES ('owner','tasks.delete.any'),('owner','tasks.comments.moderate');` |

Other new rights reuse existing ones: template rights = task rights, employee access = `tasks.admin` + `employees.manage`
(as `admin_employee_save`), legacy migration = `tasks.admin`, jobs = service role. Production `role_permissions`
differ on purpose (`upgrades/production/06,10,11`) — any production rollout must re-check this table.

**Owner decision needed: P-6 wording, and whether `owner` counts as «Адміністратор».**

**Resolved 2026-11-21 (D-66):** OWNER > ADMINISTRATOR > other roles. `202611190008_owner_hierarchy`: owner holds every administrator permission plus `access.owner.manage` and `access.admin.manage`; only an owner assigns/revokes owner and administrator roles or manages those accounts; the last active owner cannot be removed.

## 4. Employee creation and sign-in — current process (before Plan 2)

1. Admin creates an employee in Адмін панель (`admin_employee_save`: name, role, active, location, department,
   production role, manager, position). No e-mail on the employee row; e-mail lives only in `auth.users`.
2. Access: «Запросити» (`invite-employee` Edge Function) → Supabase `inviteUserByEmail` (link validity = Auth OTP expiry,
   **max 24 h**, so the required 72 h is impossible with it) → `auth_invite_command` links `auth_user_id`.
3. Production roles may use the 4-digit PIN login (`pin-login`, synthetic `<uuid>@pin.<env>.invalid` accounts).
4. Sign-in: Supabase Auth e-mail + password (`LoginScreen`, e-mail trimmed); recovery: Supabase recovery link (works on UAT per operator).
5. Deactivation: the «Активний працівник» checkbox; every RPC re-checks `Employees.active` (`has_permission`), so access ends
   at once, but the Auth session/refresh token stays valid and nothing counts or reassigns the employee's work.
6. Rate limiting: Supabase Auth's built-in sign-in rate limits (dashboard setting; not verifiable from here).

Problems → fixed by РБ-028: no unique e-mail on the employee, 24 h invite, no Invited/Active/Deactivated status, no
reassignment/ban on departure, no admin audit for access. **D-56 (fixed 2026-11-20, see D-56/tests/plan2-d56.test.mjs)** — once organization-structure versions exist,
saving department/manager for a new employee fails with `ORG_USE_VERSION`; the unified form inherits this until the
owner decides (hide the fields or write into the structure version). D-57 (mentioned in the owner's screenshot) does
**not exist** in `docs/work-module-decisions.md`.

## 5. Data reports from the TEST database

Produced read-only on 2026-11-20 (summary in `plan2-execution-log.md`): 2 legacy recurring templates (both migratable
exactly, no destructive case), 12 employees (no duplicate/invalid e-mails; no manager links; 4 PIN logins; 1 inactive
with login). Personal data is not copied into the repository. Ready to run (read-only, tested): `supabase/upgrades/uat/plan2_stage0_inventory.sql`
— sections 5–6 = legacy recurrence inventory (every legacy template, linked tasks, comments, files, checklist,
subtasks, history), section 7 = existing-employee quality (missing/invalid/duplicate e-mails, missing manager, missing
role permissions, inactive with login, PIN/synthetic logins). After migrations the same reports are available in the
app (`tasks_recurring_legacy_inventory`, `tasks_employee_quality_report`). No employee or recurring record was changed.
