# Plan 2 / Task 2: final acceptance audit (2026-11-23)

**Scope and setting**
- **Environment:** TEST `meuzkduxttjcuiynsnaa` only, verified through `.mcp.json`, `get_project_url` and the CLI `linked-project.json` ("Zagotowki - UAT"). Production `ssheqxdgsmndiutthxvd` was not accessed.
- **Branch:** `feature/TASK2-claude-implementation` @ `ff354c3`. The working tree is preserved: the user's `screens/*` changes are untouched.
- **Documents read in full:** `task2.md`, `task1.md` (the predecessor; the request calls it `task.md`, which does not exist), `plan2.md`, `plan.md`, `docs/implementation/plan2-test-verification-2026-11-21.md`, `plan2-execution-log.md`, `plan2-traceability-matrix.md`, `plan2-test-acceptance.md`, `plan2-production-readiness.md`, `supabase/rollback/plan2/README.md`, `README.md`.
- **Not present:** `AGENTS.md`, `CLAUDE.md`.
- **Companion report:** `docs/implementation/final-audit-2026-11-23.md`, the independent whole-project audit of the same day. It holds the schema fingerprint, the 82-function review and the URL checks.

### Evidence classes

| Code | Meaning |
|---|---|
| **S** | Real scheduled execution on TEST. |
| **T** | Real TEST observation **today**: read-only, an HTTP probe, or a transaction forced to roll back. |
| **T\*** | Real TEST evidence from 21.11 (`plan2-test-verification-2026-11-21.md`), not repeatable today without the CLI login. |
| **L** | Local test re-run today on the real migration chain (PGlite or native PostgreSQL 18). TEST's catalog equals the TEST-shaped replay (companion report §G.3), so L exercises TEST's server code. |
| **M** | Playwright against the local build with a **mocked** API; it proves UI behaviour only. |
| **D** | Deployed frontend: **none** (the owner decided not to deploy). |

### Result vocabulary

- **PASS:** the behaviour is verified at its authoritative layer (server: L≡T / T / S; UI: M).
- **PENDING:** waiting for an event or for deployment.
- **BLOCKED:** an external dependency is missing.
- **NOT APPLICABLE:** superseded, or not authorised.

## A. Overall acceptance decision

**CONDITIONALLY ACCEPTED ON TEST.**

**Accepted:**
- All requirements РБ-001–РБ-027 and the server rules of РБ-028 are verified, with no FAIL.
- **РБ-024 PASS (S):** the real 22.11 03:00 Warsaw cron run created exactly one R1 instance (#116, 2026-12-22) with no duplicate.

**Not yet accepted:**
1. **РБ-028 / У-017 / П-5, real invitation and reset email: BLOCKED.**
   - No proof that SMTP is active: the last invitation went to the TEST sink, and no mail event has occurred since.
   - No reachable https TEST app origin.
2. **Deployed-frontend verification: PENDING.** UI behaviour is verified on a real browser against a mocked API only (owner decision: no frontend deployment).
3. **РБ-029 production: NOT APPLICABLE.** Not authorised; the readiness document is in place.

**One real defect found and fixed locally:**
- **Problem:** the rollback package was not valid in TEST's real migration order. TEST applied 006 and 007 before 005, so rolling back 007 and 006 silently dropped 005's `RECURRENCE_MOVED` guard, and rolling back 005 broke every task command until 004 was rolled back as well.
- **Fix:** `supabase/rollback/plan2/202611190004…007_rollback.sql` are now order-independent.
- **Test:** `tests/plan2-rollback-test-order.test.mjs` fails before the fix and passes after it.
- Nothing was executed on TEST.

**Evidence added:** `tests/work-views-scope.test.mjs` covers У-001 (process-owner relevance) and У-002 (direct reports only), which had no tests before.

## B. Complete requirement matrix

Abbreviations:
- `TC` = `public.tasks_command`; `TL` = `public.tasks_list(jsonb)`.
- `WH` = `tests/work-hierarchy.test.mjs`; `WF` = `tests/work-finalize.test.mjs`; `WN` = `tests/work-notifications.test.mjs`; `VS` = `tests/work-views-scope.test.mjs` (new).
- `S1` / `TR` / `RC` / `REM` / `EMP` = `tests/plan2-{stage1,trash,recurring,remediation,employees}.test.mjs`.
- `sh` = `tests/browser/tasks-shell.spec.js`.
- "Not deployed" means verified only on the local build (M).

### B.1 Task 1: РБ-001–РБ-014 (regression of accepted behaviour)

| ID | Approved requirement | Implementation | Server enforcement | Frontend behaviour | Automated tests | TEST verification | Result | Evidence | Remaining gap |
|---|---|---|---|---|---|---|---|---|---|
| РБ-001 | Compact header: language, module, user, settings, modules, logout, bell | `shell/WorkHeader.jsx` (account menu holds Адмін панель, D-80) | n/a (UI) | One header; account menu; bell with unread count | M `sh`, `plan2-responsive.spec.js` | Not deployed | PASS | M 2026-11-23 | Deployed check pending |
| РБ-002 | Hide Reports / Schedule, disable routes; admin in menu; 4 sections; separate Create | `shell/navigation.js` (`disabledScreens`, `resolveScreen`) | Admin RPCs need `tasks.admin` / `employees.manage` (T) | Reports / Schedule unreachable; code and tables kept | M `sh`, `tasks-admin.spec.js`; L `work-ui.test.mjs`; 6 Reports/Schedule specs are `test.skip` | Admin RPCs refused for anon / specialist (T) | PASS | L/M/T | Deployed check pending |
| РБ-003 | Sidebar with icons, active state, Create, mobile | `shell/WorkSidebar.jsx` | n/a | Drawer on mobile | M `sh`, `plan2-responsive` | Not deployed | PASS | M | Deployed check pending |
| РБ-004 | Unlimited subtasks, title-only quick create, defaults, no self / cycle | `TC create`, `task_tree_guard`, `task_hierarchy_command` | `SELF_PARENT`, `PARENT_CYCLE`, `TASKS_DENIED` | Quick-create row | L `WH` t1, `WF` five levels; M | Catalog = repository (T) | PASS | L≡T | Concurrent re-parent not separately tested |
| РБ-005 | Compact recurrence on ordinary tasks | **Superseded by РБ-022**; control reused in templates | — | Not offered on ordinary tasks | L `recurring-rule`; M `plan2-recurring.spec.js` | — | NOT APPLICABLE | task2 §1 table | — |
| РБ-006 | Wide compact create form, fields and validation kept | `TaskCreateDialog` | Unchanged validation in TC | Type selector on top (РБ-027) | M `tasks.spec.js`, `tasks-workspace.spec.js` | Not deployed | PASS | M + L | Deployed check pending |
| РБ-007 | Nested list, any depth, collapsed by default, expand / collapse all | `TaskListScreen`, `TaskTreeTable` | Tree rows from TL | Expand-all / collapse-all | M `sh`; L `S1` | TL on TEST (T\*) | PASS | M/L | Deployed check pending |
| РБ-008 | Editable parent, clear to root, keep children, no cycles | `set_parent`; `tasks_parent_candidates` | Server cycle / self / access check | Parent picker | L `WH`, `WF` | — | PASS | L≡T | — |
| РБ-009 | My / Team / Relevant / All; minimal ancestor chain; sorting | TL (views, chain, sibling sort, pages ≤ 50) | `task_can_read` before view and chain | Tabs with counters | L `WH`, `S1`, **`VS` (new)** | Team predicate read on TEST (T) | PASS | L≡T, T | — |
| РБ-010 | Progress from direct children; «—»; parent completion refused (server, every level) | `task_progress`; trigger `task_completion_guard` | The trigger covers every write path | Progress bar / «—»; completed subtasks toggle | L `WH`, `S1` (Backlog blocks parent) | — | PASS | L≡T | «Завершені» view superseded by РБ-017; completion race not separately tested |
| РБ-011 | ⋯ menu: open / delete with confirm, rights | `TaskActions`, `DeleteTaskDialog` | Policy **superseded by РБ-020** | Danger item + confirmation | M `plan2-trash.spec.js` | Manager refused, administrator allowed (T, rolled back) | PASS | T/M | — |
| РБ-012 | Combined view / edit workspace | `TaskDetailsDialog` | Field rules in TC | One dialog; sections | M `sh`, `tasks-workspace` | Not deployed | PASS | M | Deployed check pending |
| РБ-013 | Notification centre + immutable activity; relevant recipients; no self-notification; no duplicates | `task_notify`, `tasks_notifications*`, `Task_events` + `task_append_only` | Append-only trigger; own inbox only | Bell, tabs, mark one / all | L `WN` (3), `WH`; `test:tasks:db` (UPDATE / DELETE on events denied) | #116: no notification at generation (T) | PASS | L≡T, T | — |
| РБ-014 | Edit description; attachments with rights / preview / activity; type / size checks | `file_register` / `file_remove`, `TaskAttachments` | Private bucket, MIME allow-list, 20 MB (T); `task_file_read` | Upload, preview (300 s URL), open / download (60 s) | L `WF`, `REM`; M | Buckets and policies (T); signed URLs (T\*) | PASS | L/T/T\* | No malware scan; issued URLs live ≤ 300 s |

### B.2 Task 2: РБ-015–РБ-029

| ID | Approved requirement | Implementation | Server enforcement | Frontend behaviour | Automated tests | TEST verification | Result | Evidence | Remaining gap |
|---|---|---|---|---|---|---|---|---|---|
| РБ-015 | Checklist add / edit (Enter / blur / Esc) / delete / reorder / toggle; activity; rights = edit | `task_checklist_command` | `task_can_edit`; atomic reorder | `ChecklistSection` inline edit, arrows | L `S1` (2); M `plan2-stage1.spec.js` | Rolled-back run: 6 `CHECKLIST_*` events (T\*) | PASS | L/T\*/M | Deployed check pending |
| РБ-016 | Activity collapsed by default, «Активність (N)», comments visible | `TaskDetailsDialog`; `tasks_details.events_total` | Count from the server | Collapsed section | M `plan2-stage1.spec.js`, `sh`; L `S1` | `events_total` (T\*) | PASS | M/L | Deployed check pending |
| РБ-021 | Comment edit (author), delete (author / Director / Admin), «(змінено)», tombstone, no re-notify | `task_comment_command`, `Task_comment_states` | `tasks.comments.moderate` = owner, administrator, director (T) | ⋯ menu, confirmation | L `S1`; M | Administrator edit → `TASKS_DENIED`; author delete → tombstone (T\*) | PASS | L/T/T\* | — |
| РБ-017 | Show closed: off by default in all modes; in place; session-scoped; reset on sign-out / account change; «Завершені» removed | TL `show_closed`; `src/auth/listState.js`; `AuthGate`; `TasksApp` | TL rejects `tab=completed` with v2 | Kept on navigation / reload / language change; cleared on sign-out from any module and on account change | L `S1`, `employee-create-form`; M `auth.spec.js:308`, `sh:311` | TL counts (T\*) | PASS | L/M | Deployed check pending |
| РБ-018 | Multi-select status / priority, OR within / AND across, counts, clear, Backlog | TL `statuses[]` / `priorities[]`; `TaskFilters` | Same predicates for rows and counters | «Статус (2)», clear one / all | L `S1`; M | `statuses=[backlog]` (T\*) | PASS | L/T\*/M | — |
| РБ-019 | Counters aligned, correct numbers | TL `views`; tab CSS | Counts from the server | Stable widths | M (1 / 3 digits, 375 px); L | Views read (T\*) | PASS | M/L | Deployed check pending |
| РБ-026 | Backlog first; optional deadline / assignee; never overdue; blocks parent; not in templates | `task_backlog_*` | Status rules in TC; `rt_*` refuses Backlog | `BacklogControl` | L `S1`, `RC` | Created; `BACKLOG_STATE` (T\*) | PASS | L/T\* | — |
| РБ-020 | Author / Director / Admin delete (root rights), cascade, exact count, soft delete, trash, restore, 30-day purge with files, notifications, template deletion | `task_trash_command`, `task_can_delete`, `task_trash_visible`, `tasks_trash`, purge RPCs + Edge `tasks-maintenance` | Root-based rights; deleter-based trash visibility (task2 «видалені ним»); `tasks.delete.any` = owner, administrator, director | `DeleteTaskDialog` (server count), `TrashScreen` | L `TR` (7), `REM` (author ≠ deleter case), `test:tasks:db`; M `plan2-trash.spec.js` | Manager refused / admin allowed (T); **S** purge of op 1 (task + file); #110 restored kept, #111 / #115 still trashed (T) | PASS | L/T/S | Issued signed URLs valid ≤ 60 / 300 s |
| РБ-022 | No recurrence on ordinary tasks; legacy migrated with rule / assignee; instances kept | 004, 005; `recurring_legacy_migrate`; validator `RECURRENCE_MOVED` | Refused on `create` / `recurring_*` | No recurrence field in the ordinary form | L `plan2-legacy` (3), `test:tasks:db` (line 135 contract) | Legacy #2 → template #1, #3 → #2; tasks #82 / #96 kept; legacy rows inactive (T\*; inactive re-read T) | PASS | L/T | — |
| РБ-023 | «Періодичні завдання»: hierarchical list, columns, form = task form + rule, rule types, У-020, no Backlog | 003 / 007 `rt_*`; `RecurringScreen`, `RecurringTemplateDialog` | `rt_tree_check`, `rt_rule_check`, `rt_can_*` | List, filter, toggle | L `RC` (10); M `plan2-recurring.spec.js` | Templates on TEST (T) | PASS | L/M/T | Deployed check pending |
| РБ-024 | Window today…+1 month; ≥ monthly one open (П-3); instance fields / deadline; template changes → future untouched; daily job + after save / completion; idempotent; Warsaw; «створено автоматично»; no assignment notification | `rt_generate`; unique index `tasks_recurring_occurrence`; pg_cron → tick → pg_net → Edge | Unique (template, date); advisory lock | ↻ icon, «↑ group» | L `RC` (examples, month end, Feb, leap year, year change, DST, count / until, concurrency), `plan2-maintenance-schedule` (6) | **S**: cron 67152 at 2026-11-22 02:00:00 UTC → run #2 `cron` HTTP 200 `created 1` → Edge POST 200 at 02:00:07 → task #116 (template 3, 2026-12-22, 09:00 Warsaw, `automatic: true`); 0 duplicates; 23.11 run created 0 | **PASS** | S/T/L | 5th weekday / TZ-config-change cases not named in the tests |
| РБ-025 | Active / Inactive (list + card), default active; deactivation hides future open, keeps completed; parent cascade; child separately; reactivation from today without backfill; filter; history | `rt_hide_future` / `rt_restore_future`, `inactive_reason` | Server cascade + provenance | Toggle, filter | L `RC` (incl. child stays off, idempotent) | Template #1 deactivated by the owner 22.11: future #99 hidden, completed #82 kept (T) | PASS | L/T | — |
| РБ-027 | Create type selector: ordinary default / recurring / process; shared fields kept; preselect by section; navigate to the result | `TaskCreateDialog` | Each type has its own server command | Title survives switching; process hands over to the wizard | M `plan2-recurring.spec.js` (2 tests) | Not deployed | PASS | M | Deployed check pending |
| РБ-028 | One «Додати працівника» form; email mandatory / unique / normalised; managers in canonical form (owner decision); invitation 72 h single use + resend; email login + reset; deactivation (no login, sessions ended, data kept, counts / reassignment); quality report; SMTP; admin journal | `AdminScreen` + `EmployeeCreateForm` (only in Work → Адмін панель); `ea_employee_save`; Edge `employee-access`; `actor()` | Canonical command only (`EMPLOYEE_CREATE_CANONICAL`); manager: production roles, own location; `EMAIL_REQUIRED` / `INVALID_EMAIL` / `EMAIL_TAKEN`; inactive refused on every RPC | «Pracownicy»: edit / PIN / deactivate only (M `employees.spec.js:142`) | L `EMP` (4), `REM` (7), `plan2-d56`, `employee-access-handler`, `invite-handler`, `password-recovery` | Rolled-back probe 16/16 (T); 48/48 + real owner / admin sessions (T\*); sink invitation accepted 21.11 (T\*) | **BLOCKED** | T/T\*/L | Real email delivery (SMTP not proven, no TEST app origin); login rate limits not readable; 12/14 employees without email (owner data) |
| РБ-029 | Production rollout | `plan2-production-readiness.md` | — | — | — | — | NOT APPLICABLE | «NOT EXECUTED — PRODUCTION NOT AUTHORIZED» present | Separate authorisation |

### B.3 Decisions У-001–У-020, П-1–П-5, П-6

| ID | Decision | Implementation / enforcement | Tests | TEST | Result | Gap |
|---|---|---|---|---|---|---|
| У-001 | Relevant = assignee, author, participant, process owner | TL `relevant` (assignee / author / commenter / pending approver / `Process_instances.owner_employee_id` / step approver); only over readable tasks | L `WH`; **`VS`**: process-owner task is relevant; ownership grants no access | Predicate read on TEST (T) | PASS | — |
| У-002 | Team = direct reports per structure and rights | TL `reports` = `org_assignments(today)` with `manager_employee_id = actor` (not recursive) | **`VS`**: indirect report readable in «Всі», absent from «Команда»; a specialist without rights gets no team | Predicate read (T) | PASS | — |
| У-003 | No parent completion with open children | Trigger `task_completion_guard` | L `WH`, `S1` | — | PASS | — |
| У-004 | Minimal parent chain | TL | L `WH`, `S1` | — | PASS | — |
| У-005 | «—» without children | `task_progress` null | L `WH`; M | — | PASS | — |
| У-006 | Reports / Schedule hidden, not deleted | navigation; code / tables kept | M; 6 skipped specs | — | PASS | Deployed check pending |
| У-007 | ClickUp reference, reuse components | shared `tk-*` | review | — | PASS | — |
| У-008 | Activity collapsed, comments visible | as РБ-016 | M | — | PASS | Deployed check pending |
| У-009 | Comment edit = author; delete = author / director / admin | `task_comment_command` | L `S1` | T\* | PASS | — |
| У-010 | Delete = author / director / admin, cascade | `task_can_delete` | L `TR` | T | PASS | — |
| У-011 | Trash 30 days, same roles restore, automatic purge | as РБ-020 | L `TR` | S | PASS | — |
| У-012 | 1-month window; < month all; ≥ month one open | `rt_generate`, `rt_long` | L `RC` | S | PASS | — |
| У-013 | Template change → future, unedited, open only | `rt_propagate` (+ 210003) | L `RC`, `REM` | #104 / #105 flagged edited (T) | PASS | — |
| У-014 | Inactive: no generation; future hidden; completed kept | as РБ-025 | L `RC` | T | PASS | — |
| У-015 | Legacy recurring migrated, not deleted | as РБ-022 | L | T\* | PASS | — |
| У-016 | Backlog open; optional deadline / assignee | as РБ-026 | L | T\* | PASS | — |
| У-017 | Email + password login, password via invitation | Supabase Auth + `employee-access` accept | L | Real email not delivered | BLOCKED | SMTP / app origin |
| У-018 | Deactivate, never delete | `ea_command`; `actor()` active check | L `EMP` | Inactive refused (T) | PASS | — |
| У-019 | Production after TEST acceptance + verified backup | not executed | — | — | NOT APPLICABLE | — |
| У-020 | ≥ 1 recurring node; parent without rule = group | `rt_tree_check` | L `RC` | — | PASS | — |
| П-1 | Remove «Завершені» | no view; server refuses `tab=completed` + `show_closed` | M `sh:311` | — | PASS | — |
| П-2 | Backlog in active lists | TL | L `S1` | — | PASS | — |
| П-3 | Next monthly / quarterly only after completion | `rt_long` | L `RC` example 2 | — | PASS | — |
| П-4 | System time zone (Warsaw) | `Task_module_settings.company_timezone` | L DST tests | 03:00 Warsaw runs (S) | PASS | — |
| П-5 | Email + password only; SMTP from the owner | no Google sign-in; SMTP adapter ready | L | not proven | BLOCKED | SMTP credentials / configuration |
| П-6 | Not defined in task2 (§11 / §14 refer to it) | Discrepancy reported, not invented; owner decision D-66 «OWNER > ADMINISTRATOR» | L `plan2-owner-hierarchy` (7) | `role_permissions` match (T) | PASS (resolved by owner decision) | — |

## C. Frontend acceptance

- **Browser suite** (Playwright; local Vite build on port 5174; Supabase API mocked; repository specs only): **291 passed, 0 failed, 6 skipped** (2.2 min, re-run 2026-11-23 after this audit's changes).
  - Covers shell / navigation, hierarchy / tree, views / filters / multi-select / counters, details / checklist / comments / activity / attachments, Show closed (incl. sign-out from another module), trash, recurring section and the Create selector, admin panel / employees / «Pracownicy», organization (D-56 edit fix), process builder, auth / PIN.
  - Layout audits run at 375 / 768 / 1024 / 1440 px.
  - The 6 skips are intentional `test.skip` for the hidden Reports / Schedule screens (У-006).
- **Manual browser check against TEST:** not possible today, because no TEST session is available without the CLI login.
  - Earlier: sessions ≤ 8 opened the UI on the owner's local dev server against TEST (T\*, see the traceability matrix).
- **Deployed frontend:** none (owner decision). **Every UI result is PASS locally; deployed verification is PENDING** (§I).
- **RB-017 Show closed:**
  - Stored in sessionStorage, keyed per employee.
  - Survives navigation, reload and language change.
  - Cleared on sign-out from any module (`AuthGate.signOut`), on SIGNED_OUT (`TasksApp`), and when a different account signs in (`endsListSession`). No leak to the next account, and no effect on other modules.
- **RB-027 Create selector:**
  - Ordinary is the default; Recurring / Process switching keeps the title; type-specific fields are sent only to their own command.
  - From Recurring tasks it preselects Recurring; from Processes it preselects Process and hands over to the wizard.
  - Saving a recurring template opens it.

## D. Database and migration acceptance

- **TEST project:**
  - `meuzkduxttjcuiynsnaa`, PostgreSQL 17.6.
  - No open transactions, advisory locks or pending pg_net / maintenance requests at the start of the audit (T).
- **Migration status** (MCP list + the guard's own `classify()` and the manifest):
  - 57 local / 53 remote / 41 matched.
  - 16 classified: 3 excluded (`202610070001`, `202610100001/2`), 1 superseded and not recorded (`202610260002`), 12 applied under apply-time versions.
  - **0 unclassified pending, 0 unclassified remote-only, 0 stale.**
  - Remote-only rows are now **12** (the request said 11; `202611210003`, added on 21.11, is the 12th). They are the interlock.
- **Guard run itself:**
  - `node scripts/migration-push-guard.mjs --project-ref meuzkduxttjcuiynsnaa` is **BLOCKED today**: the CLI has no access token (`AccessTokenRequiredError`).
  - The guard script and manifest are unchanged; no `db push`, `--include-all` or `migration repair` was run.
- **`202610260002`:**
  - Unrecorded and unapplied.
  - A push stays refused as long as the 12 remote-only rows exist (21.11 push-hazard replay, T\*).
  - Documented in D-74 / D-77 and in the manifest rules.
- **Schema vs repository** (companion report §G.3):
  - Identical: columns, indexes, triggers, policies and client grants.
  - Differences: functions identical except the platform `rls_auto_enable()` and the permuted `task_validate_args` wrapper names (TEST order).
- **`202611210001` / `202611210002` vs TEST:**
  - Function bodies are in the fingerprint match.
  - The `202611210001` rollback replays the 5 definitions saved on TEST in `app_private.migration_202611210001_prior` (T).
  - The `202611210002` rollback unschedules the job and drops tick / settings / runs; Vault secrets and pg_net are left for the operator.
- **`202610280001` rollback:**
  - Runs after every Plan 2 rollback; refuses when shift-function history exists (append-only), and archives otherwise.
  - L `rollback-202610280001.test.mjs` (3, incl. "TEST order … = pre-Plan-2 state without it").
  - Not executed on TEST.
- **Changed objects in this audit:**
  - **TEST:** none.
  - **Repository:** `supabase/rollback/plan2/202611190004…007_rollback.sql` (order-independent validator step) and `supabase/rollback/plan2/README.md`.
- **Rollback evidence (all L, re-run today):**
  - `plan2-rollback` (14: each migration catalog-exact).
  - `plan2-real-postgres` (full reverse sequence byte-identical).
  - **`plan2-rollback-test-order` (new):** TEST order, catalog-exact at 007 / 006 / 005 / 004 versus fresh TEST-order replays; validator OK at every step.
  - `rollback-202610280001`.
- **Known discrepancies:**
  - The TEST application order of 005 / 006 / 007 (now handled).
  - `202610260002` unrecorded (by design).
  - The CLI labels the TEST project's environment as "production" (Supabase branch label).

## E. Scheduler and recurrence acceptance

| Item | Evidence | Result |
|---|---|---|
| Job definition | `cron.job` 2 `tasks-maintenance` `*/15 * * * *` → `SELECT app_private.tasks_maintenance_tick()` (T) | PASS |
| Once per Warsaw day from 03:00, DST | Tick uses `Task_module_settings.company_timezone` (Europe/Warsaw); `run_at` 03:00; L `plan2-maintenance-schedule` (both DST changes) | PASS |
| Vault / endpoint / secret | 2 Vault entries; URL = `https://meuzkduxttjcuiynsnaa.supabase.co/functions/v1/tasks-maintenance`; secret ≥ 32 chars (booleans only, T); the tick refuses non-matching URLs and short secrets | PASS |
| Authentication | Live: GET → 405, POST without / with a wrong secret → **401** (T); 3 runs answered 200, so the Edge secret matches Vault | PASS |
| Client isolation | Clients can't read `maintenance_runs` or execute the tick / purge / generate functions (T); `app_private` not exposed over REST (406 `PGRST106`, T) | PASS |
| Retry / attempts / overlap | `max_attempts` 3, `retry_after` 30 min, `response_wait` 15 min, advisory xact lock; L tests (NO_RESPONSE, retries, no overlap) | PASS |
| **Cron execution** | `cron.job_run_details` runid 67152, 2026-11-22 02:00:00.021 UTC, `succeeded` (S) | PASS |
| **HTTP** | `maintenance_runs` #2 trigger `cron`, request 2, HTTP **200**, `succeeded`, finished 02:15 (S); pg_net row 2 expired (TTL), the result is kept in the run history | PASS |
| **Edge Function** | `function_edge_logs` `POST | 200 | …/tasks-maintenance` at 02:00:07.197 UTC (S) | PASS |
| **Recurrence instance** | Task #116: template 3, occurrence 2026-12-22, deadline 09:00 Warsaw, created 02:00:06, one `TASK_CREATED` (`automatic: true`, `recurring_generated`), no generation-time notification (S/T) | PASS |
| **Duplicates** | Unique index `tasks_recurring_occurrence`; 0 duplicate pairs; the 23.11 run (cron 02:00 UTC) created 0 (count of 1 reached) | PASS |
| **Trash cleanup** | Run #1 (21.11 18:45, cron) purged D1 op 1 (1 task + 1 Storage object); D2 #110 restored, active; D3 #111 and D4 #115 (with file) in trash; no other operation purged (T) | PASS |
| **60 pre-existing tasks** | 53 unchanged; 7 changed (#84, #89, #90, #95, #99, #104, #105), all by **owner #14's manual actions** (planning, edit, complete, cancel, delete, template deactivation, reparent, reassign); none by the scheduler or a system actor (T) | PASS (no maintenance side effect) |
| `rb024-verify.mjs` | Source reviewed: read-only SELECTs through the CLI temp login with a host check. Re-run today: **fails at connect** (no CLI token), writes nothing; the 22.11 result is preserved (`rb024-result.2026-11-22.json` copy). Its 22.11 verdict `CHECK` = only #105 changed (owner reassignment before the run). All its queries were re-run through the MCP. | Script BLOCKED; evidence PASS |
| Recurrence edge cases | L `RC`: 3 task2 examples, month end, February, leap year, year change, DST, count / until, window boundary, concurrent runs / retries, P-3, deactivation / reactivation / no backfill, parent / child provenance | PASS (L); 5th weekday + TZ-config change not named |
| Active / inactive on real data | Template #1 deactivated by the owner: future #99 hidden (not in trash), completed #82 kept (T) | PASS |
| RB-022 legacy data | Legacy rows #2 / #3 inactive; templates #1 / #2 carry their rules; tasks #82 / #96 kept with history; 0 ordinary tasks with legacy recurrence (T\* + T) | PASS |

## F. Security acceptance

| Area | Result | Evidence |
|---|---|---|
| RLS on public tables | PASS | 50/50 have RLS; 45 without policy have **no client grants** (inaccessible); 5 have SELECT policies (T) |
| Client grants | PASS | anon: none; authenticated: SELECT on 5 production tables only; live REST anon on Tasks / Employees → 401 (T) |
| `app_private` exposure | PASS | Live REST with `Content-Profile: app_private` → 406 PGRST106 «only public, graphql_public» (T) |
| SECURITY DEFINER | PASS | 236 functions; all with a fixed search_path; 0 callable by anon / PUBLIC; **82/82** callable by authenticated reviewed and gated (76 direct helpers, 6 guarded delegates; 13 `p_requester_id` overloads bound by `assert_requester`) (T) |
| Storage | PASS | 3 private buckets with size / MIME limits; task files readable only via `task_file_read` (trash rule); no client UPDATE / DELETE (T) |
| Signed URLs | PASS (documented limitation) | No new URL after deletion for unauthorised users (T\* real Storage API, 21.11); issued URLs valid until expiry ≤ 60 s (open / download) / ≤ 300 s (preview); no revocation claimed |
| Task / attachment IDOR, activity | PASS | L `REM` matrix (assignee / uploader / author vs deleter / director / owner / anon / process-step reference); T\* 20 rolled-back checks |
| Author vs deleter | PASS | Delete rights = root author or `tasks.delete.any`; trash / restore = **deleter** or `tasks.delete.any`; tested with an administrator deleting the author's task (L `REM`) |
| Notifications | PASS | Own inbox only, mark-all scoped, direct table access denied (L `WN`) |
| Edge authorization | PASS | maintenance 401 without / with a wrong secret; employee-access 401 `SESSION_REQUIRED`, 403 `ORIGIN` (T live); legacy `invite-employee` inert (RPC absent) |
| Employee management | PASS | Probe 16/16 (T) + 48/48 (T\*) |
| Cross-organisation | NOT APPLICABLE | Single-organisation system; location boundaries enforced for managers (T) |
| Advisor: leaked-password protection disabled | **UNCHANGED** | Auth setting; not changed without owner authorisation |
| Advisor: `set_updated_at` mutable search_path | **UNCHANGED** (low risk) | Pre-existing; not in Plan 2 scope |
| Advisor: 51 RLS-without-policy | **ACCEPTED RESIDUAL RISK** (by design) | No client grants; RPC-only |
| Advisor: 82 definer functions callable by authenticated | **ACCEPTED RESIDUAL RISK**, now fully reviewed | 82/82 gated (previously only a subset) |
| PIN functions (`pin-login`, `manage-employee-pin`, deployed 29–30.09 from another machine) | NOT FULLY INVESTIGATED | Deployed source not compared with the repo; L `pin-database` 70 + `pin-auth` / `pin-proxy` tests pass |

## G. Employee and authentication acceptance

- **Canonical form:** only Work → Адмін панель → «Додати працівника» (`EmployeeCreateForm` in `AdminScreen`, full and manager mode). «Pracownicy» offers no creation (M `employees.spec.js:142`, administrator and manager); the legacy direct creation RPC is refused (`EMPLOYEE_CREATE_CANONICAL`, T).
- **Owner / Admin / Manager:**
  - Owner creates administrators / owners / crafters (T\* 21.11).
  - Administrator creates specialists / crafters; administrators and owners → `OWNER_ONLY` (T\* + T).
  - Manager (`employees.manage`, **not** `tasks.admin`, T): production roles in the own location only. Refused: director, administrator, other location, no location, no email (T today).
- **Real authenticated owner:**
  - **21.11 (T\*):** owner #14 through a real session from a server-side one-time link (revoked afterwards). 44 capabilities; admin directory / access 200; `EMAIL_REQUIRED`; `EMPLOYEE_CREATE_CANONICAL`; administrator vs owner `OWNER_ONLY`.
  - **Today:** not repeatable (CLI login missing; no credentials requested) → explicit limitation.
- **Email:**
  - Mandatory, validated, unique after trim + lower-case (T: `EMAIL_TAKEN` for another case + spaces; `INVALID_EMAIL`).
  - Existing employees without an email stay editable (T\* #35).
  - 12/14 TEST employees have no email; not invented (owner data).
- **PIN:**
  - PIN login / reset unchanged (L `pin-database` 70, `pin-auth` 14).
  - «Pracownicy» keeps PIN reset (M).
  - Email / password is separate (Supabase Auth).
- **Deactivation:**
  - Every RPC requires an active employee (`actor()`), so an old session is refused at once (T: inactive linked employee refused).
  - Edge `revoke` bans the Auth user (L; T\*).
  - Counts / reassignment preview (L).
  - Data preserved.
- **Invitations:**
  - 72 h single-use links; only the SHA-256 hash is stored; resend invalidates; expiry / reuse / deactivation refused (L `EMP`, `employee-access-handler`).
  - Real flow via the **sink**: invitation 21.11 20:26 → accepted 20:29 (T\*).
  - **Real email delivery: BLOCKED.**
- **Reset:**
  - Supabase Auth `resetPasswordForEmail`; generic answer against enumeration; recovery routing tested (L `password-recovery`).
  - Delivery needs Auth SMTP: BLOCKED / NOT VERIFIED.
- **Rate limiting:** Supabase Auth defaults; settings not readable (NOT VERIFIED).

## H. Test results

| Test | Command | Environment | Passed | Failed | Skipped | Result |
|---|---|---|---:|---:|---:|---|
| Unit / DB / Edge-handler / rollback / scheduler / recurrence / employee | `npm test` | local: PGlite + **native PG18** throwaway clusters | **312** | 0 | 0 | PASS (45 s) |
| Browser | `playwright test --config <scratch>/audit.config.mjs` | local build, **mocked** API | **291** | 0 | 6 | PASS (6 = intentional Reports / Schedule skips) |
| Tasks DB | `npm run test:tasks:db` | docker-exec **shim → native PG18** (Docker not installed) | 172 checks | 0 | — | PASS |
| Other standalone DB scripts | `node tests/<name>.mjs` | shim → PG18 | 8 scripts PASS (access 64, audit, orders 318, organization 58, PIN 70, production-upgrade 126, tasks-processes 105, plan-items) | 3 | — | manager-email, production-release, worktime FAIL; same on pre-Plan-2 commit 319f396 (pre-existing, unresolved) |
| Lint | `npx oxlint` | local | — | 0 | — | PASS |
| Type check | — | — | — | — | — | not configured (JavaScript project) |
| Build | `npm run build:uat` | local | ✓ | 0 | — | PASS (chunk > 500 kB warning) |
| Real TEST probes | MCP SQL (read-only / rolled back) + HTTP | **real TEST** | 16/16 auth probe; 9/9 live HTTP refusals | 0 | — | PASS |
| Scheduled execution | TEST history | **real TEST, cron** | 3 runs | 0 | — | PASS |
| Migration guard | `node scripts/migration-push-guard.mjs --project-ref meuzkduxttjcuiynsnaa` | CLI | — | — | — | BLOCKED (no CLI token); offline classify 0 unclassified |

**How the earlier numbers developed:**

| Date | Unit | Browser | `test:tasks:db` |
|---|---|---|---|
| 21.11 | 304/304 | 286 passed / 6 skipped | FAIL at line 135 |
| 21.11 22:30 | 307 | 287 / 6 / 1 intermittent | PASS 172 |
| 23.11 | 309, now 312 (+2 view-scope, +1 TEST-order rollback) | see above | PASS 172 |

**The `test:tasks:db` line-135 failure:**
- The old line expected legacy ordinary-task recurrence, which contradicts the approved contract.
- It was updated on 21.11 to assert `RECURRENCE_MOVED` for `recurring_save` / `recurring_generate` / `create` with a rule (and that nothing is created), followed by the same work as a recurring template (instances, idempotent generation).
- No assertion was weakened; `plan2-legacy` and `RC` cover templates separately.

PGlite / shim runs are **not** the original Docker harness; native PostgreSQL 18 is used wherever a real server matters.

## I. External blockers and residual risks

1. **SMTP:**
   - No evidence that `MAIL_TRANSPORT=smtp` and `SMTP_*` are set for the TEST `employee-access` function, or that Auth SMTP is set. The tools available today can read neither.
   - Last invitation went to the sink; no mail event in the last 24 h.
   - Needed: `SMTP_HOST`, `SMTP_PORT` (implicit TLS, e.g. 465), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `MAIL_TRANSPORT=smtp` on TEST, plus Auth custom SMTP, plus one controlled run to a named owner test inbox.
2. **TEST app URL:**
   - No reachable https TEST origin: `zagotowki.vercel.app` is the **production** frontend; the git-main preview → 302 SSO; other previews → 410.
   - Needed: a reachable TEST deployment (owner decision) + `INVITATION_APP_URL` / `APP_URL` + the Auth redirect allow-list.
3. **Deployed-frontend verification:** pending (owner decision not to deploy).
4. **Security advisors:** leaked-password protection off; `set_updated_at` search_path (both unchanged, owner authorisation needed).
5. **Test limitations:**
   - 3 pre-existing standalone DB-script failures (unresolved).
   - No CLI token today (guard / verifier blocked).
   - No real-session repeat today.
   - No performance tests.
   - PIN Edge functions not compared with the repo.
6. **Operational:**
   - Signed URLs valid ≤ 300 s after deletion.
   - 12/14 TEST employees without email.
   - The TEST frontend build differs from the deployed production app.
   - Disposable records #110, #111, #115, #116 and template #3 are preserved; the owner may remove them now (no further dependent check).

## J. Final compliance statement

- **TEST:** only TEST `meuzkduxttjcuiynsnaa` was accessed. **No change was made to TEST data or schema in this audit.** The only trace is sequence values consumed by one transaction forced to roll back (row counts identical before and after).
- **Production:** `ssheqxdgsmndiutthxvd` was **not** accessed or modified. Only the public production web bundle was fetched (GET) to identify its target.
- **Deployment:** no frontend or Edge deployment occurred.
- **Git:** no commit, no push, no staging, no reset / checkout / stash.
- **Secrets:** none exposed. Vault values were compared as booleans only; the publishable key was passed through an environment variable and never printed; no token was created.
- **Existing changes:** preserved (`screens/prompt2_ui.md` deleted, `screens/prompt2_11ui.md` and `screens/prompt2_12.md` untracked). The 12 screenshot PNGs rewritten by browser runs were restored byte-identical from HEAD.
- **Migration interlock:** intact (12 remote-only rows; manifest and guard unchanged; no push / repair / apply).
- **Repository files changed in this audit (uncommitted):**
  - `supabase/rollback/plan2/202611190004_rollback.sql`, `…0005…`, `…0006…`, `…0007…`
  - `supabase/rollback/plan2/README.md`
  - `tests/work-views-scope.test.mjs` (new)
  - `tests/plan2-rollback-test-order.test.mjs` (new)
  - This report, `docs/implementation/final-audit-2026-11-23.md`, and the updated Plan 2 documents (verification record §5, traceability matrix, execution log, test acceptance, production readiness, decisions D-83).
