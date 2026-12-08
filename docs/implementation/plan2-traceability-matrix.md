# Plan 2 — requirements traceability (task2.md РБ-015 … РБ-029)

State of **TEST `meuzkduxttjcuiynsnaa` on 2026-11-21 after session 11** (remediation of the session-10 audit), verified
against the live database (catalog fingerprint = repository after every step, incl. `202611210001/2`), the live REST /
Edge Function endpoints, the first automatic pg_cron run and — for sessions ≤ 8 — a real browser on the owner's dev
server (127.0.0.1:5173 → TEST). Production: not accessed.

On TEST: the repository chain without `202610070001` (kept off, D-68) and `202610100001/2` (production-only), plus
`202610280001`, `202611190001 … 008`, `202611210001` (remediation), `202611210002` (scheduler) + pg_cron job
`tasks-maintenance`, the legacy recurring conversion (#2, #3), Test1 / Test2, Edge Functions `tasks-maintenance` and
`employee-access` (mail: sink). Migration history: 5 of the 6 unrecorded pre-Plan-2 migrations recorded by evidence (D-74). Verified recovery point: `backups/test/plan2/20261121-131315-UTC`.
**Frontend:** not deployed to any TEST web app (owner decision, session 9) — «UI» rows below were verified on the owner's
local dev server against TEST, not on a Vercel deployment.

## Final acceptance audit (2026-11-23) — decision: CONDITIONALLY ACCEPTED ON TEST (current)

Full matrix with server / frontend / tests / TEST columns: `docs/implementation/plan2-final-acceptance-2026-11-23.md`.
РБ-001…027 PASS (UI on the local build — frontend not deployed, deployed check PENDING); РБ-024 PASS (S); РБ-028 server
rules PASS, real e-mail **BLOCKED**; РБ-029 NOT APPLICABLE (production not authorised). У-001 / У-002 now covered by
`tests/work-views-scope.test.mjs`. Fixed locally: Plan 2 rollbacks 004–007 order-independent for TEST's real application
order (`tests/plan2-rollback-test-order.test.mjs`). Tests: `npm test` 312/312, browser 291 / 0 / 6, `test:tasks:db` 172
PASS (the «FAIL (pre-existing)» row below is historical), lint clean, `build:uat` OK.

## Final acceptance audit (2026-11-21, 22:30 UTC) — decision: CONDITIONALLY ACCEPTED ON TEST

Full matrix РБ-001 — РБ-029, У-001 — У-020, П-1 — П-6: `docs/implementation/plan2-final-acceptance-2026-11-21.md`.
РБ-024 automatic creation **PASS** (22.11 02:00 UTC cron run created task #116 for 22.12, no duplicate). Open: РБ-028 e-mail delivery **BLOCKED** (SMTP, TEST app
URL); РБ-029 **NOT EXECUTED — PRODUCTION NOT AUTHORIZED**. Fixed in this audit: `202611210003` (template save bumped
instance versions without history — applied to TEST, fingerprint exact) and the Work admin edit dialog reverting
versioned structure moves (frontend, local). Real owner / administrator sessions verified owner-only rights on TEST.
`npm run test:tasks:db` now PASS (172 checks, native PostgreSQL 18 via shim).

## Remediation of the session-10 audit — verification status (2026-11-21, 19:40 UTC)

| Item | Result | Evidence |
|---|---|---|
| §4 Trashed-task files, metadata, signed URLs, activity (D-71) | **PASS** | 20 real TEST checks rolled back (verification record §1 #1–20); real Storage API: no new signed URL after deletion (§2) |
| §4 Already-issued signed URLs | **PASS (documented limitation)** | valid until expiry, 60 s downloads / 300 s previews; no revocation claimed (§2) |
| §5 Scheduler: automatic run, purge, history, no overlap, secret | **PASS** | run #1 21.11 18:45 UTC by cron, HTTP 200, `succeeded`; D1 purged incl. Storage, D2/D3 kept, 60 tasks unchanged |
| §5 / RB-024 Automatic creation of a new recurring instance | **PASS** | 22.11 cron run #2 (02:00 UTC, HTTP 200, `succeeded`) created exactly one instance of template #3 (task #116, 2026-12-22); 0 duplicates |
| §6 / RB-028 One creation entry point (Work → Адмін панель), managers via `employees.manage` (D-76) | **PASS** (DB on TEST) / UI mocked | 48/48 checks incl. owner, administrator, manager positive + negative, legacy RPC refused (§1); browser specs (mocked) |
| §6 Mandatory e-mail server-side, no invented e-mails, PIN untouched | **PASS** | §1 #21–48; 9 of 11 active employees still without e-mail (data, owner action) |
| §7 Show closed reset on logout / account change | **PASS (local, mocked browser)** | unit + `auth.spec.js`; frontend not deployed |
| §8 SMTP and invitation URL (D-75) | **BLOCKED** | no SMTP credentials; TEST app origins 302 (Vercel login) / 410 |
| §9 Six unrecorded migrations (D-74) | **PASS** for 5 recorded by evidence; 202610260002 **not recorded** (unprovable, harmless alone, D-77) | leave-one-out replays; push-hazard replay (§3); guard live: 0 unclassified |
| §9 Rollback for every new migration | **PASS** | 210001 / 210002 catalog-exact tests |
| Rollback gap 202610280001 (D-78) | **PASS** (file + tests; not executed on TEST) | `tests/rollback-202610280001.test.mjs` 3/3 |
| `npm run test:tasks:db` | **FAIL (pre-existing)** | run via local PostgreSQL shim: stops at legacy `recurring_save` → `RECURRENCE_MOVED` (202611190005, earlier session) |
| `npm test` / browser / lint / build:uat | **PASS** | 304/304; 286 passed, 6 skipped (pre-existing), 0 failed; clean; OK |
| Security advisors (D-79) | unchanged: leaked-password protection **open (not authorised)**, `set_updated_at` search_path **open (low risk)**, RLS-no-policy / definer-executable **accepted by design** | advisors 21.11 18:46 UTC |
| Production | **NOT EXECUTED — NOT AUTHORISED** | — |

Status vocabulary: IMPLEMENTED AND VERIFIED · IMPLEMENTED BUT NOT VERIFIED · PARTIALLY IMPLEMENTED · MISSING ·
FAILING · BLOCKED. «Verified» = on TEST. «DB/API» = database commands and RPCs run as real TEST accounts (rolled back
where they would have changed data). «UI» = real browser against TEST.

| Requirement | Expected behaviour | Frontend | Database | API / Edge | Tests | Status on TEST |
|---|---|---|---|---|---|---|
| РБ-015 Checklist editing | add / inline edit / delete / reorder, events in Activity, persists | `ChecklistSection` | 001: `task_checklist_command`, `task_can_edit` | `tasks_command` checklist_* | `plan2-stage1.test.mjs`, `plan2-stage1.spec.js`; **TEST rolled-back run**: add×3, edit, reorder, delete → exact order + 6 CHECKLIST_* events | IMPLEMENTED BUT NOT VERIFIED — DB/API verified on TEST; UI not opened on TEST |
| РБ-016 Activity collapsed | Activity collapsed by default, count shown | `TaskDetailsDialog` | 001: `tasks_details.events_total` | `tasks_details` | stage-1 spec; TEST: `events_total` returned | IMPLEMENTED BUT NOT VERIFIED — API verified on TEST; UI not opened on TEST |
| РБ-017 Show closed | closed hidden by default, toggle shows them in place; kept on navigation / reload / language change, reset on sign-out from any module and on account change | `TaskListScreen`, `TaskFilters`, `src/auth/listState.js`, `AuthGate` | 001: `tasks_list` (`show_closed`) | `tasks_list` | stage-1 tests; `employee-create-form.test.mjs` (reset rule); `auth.spec.js` (sign-out from the production module, reload keeps); TEST: v1 counts 53/45/36/8, v2 views 45, closed 7+1 | IMPLEMENTED BUT NOT VERIFIED — API verified on TEST; reset rule tested locally (mocked browser), frontend not deployed |
| РБ-018 Multi-select filters | statuses / priorities arrays, U-004 chain | `TaskFilters` | 001: `tasks_list` | `tasks_list` | stage-1 tests; TEST: `statuses=[backlog]` → exactly the new task | IMPLEMENTED BUT NOT VERIFIED — API verified on TEST |
| РБ-019 Aligned counters | My / Relevant / All = matching rows | `TaskListScreen` | 001: `tasks_list.views` | `tasks_list` | stage-1 tests; TEST views read | IMPLEMENTED BUT NOT VERIFIED — API verified on TEST |
| РБ-021 Comment edit / delete | author edits; author / Director / Administrator delete; tombstone | `CommentsSection` | 001: `Task_comment_states`, `task_comment_command` | `tasks_command` comment_* | stage-1 tests; TEST: author edit ✓, administrator edit → `TASKS_DENIED`, author delete → tombstone | IMPLEMENTED BUT NOT VERIFIED — DB/API verified on TEST |
| РБ-026 Backlog | first status; no assignee/deadline; never overdue; cannot start | `BacklogControl`, create dialog | 001: status check, `task_backlog_*` | `tasks_command` | stage-1 tests; TEST: create, `BACKLOG_ASSIGNEE_REQUIRED`, `BACKLOG_STATE`, leave with assignee+deadline → unplanned, overdue=false | IMPLEMENTED BUT NOT VERIFIED — DB/API verified on TEST |
| РБ-020 Delete, cascade, 30-day trash | author / Director / Administrator; exact count; restore; purge after 30 days incl. files | `DeleteTaskDialog`, `TrashScreen` | 002, 210002 (schedule) | `tasks_command` delete / trash_restore, `tasks-maintenance` | `plan2-trash.test.mjs`, `plan2-maintenance-schedule.test.mjs`, `maintenance-handler.test.mjs`, `plan2-trash.spec.js` | IMPLEMENTED AND VERIFIED — TEST, disposable records: delete / restore via the real command; first **automatic** pg_cron run purged the 31-day deletion with its Storage object, kept the restored and the recent deletion and every other task |
| D-71 Trashed-task files and activity | attachments, metadata, signed URLs and activity only for trash-authorised users; restore returns, purge removes | — | 210001 (`task_trash_readable`, `task_file_read`, `tasks_events`) | `tasks_file`, `tasks_storage_read`, `tasks_storage_select` → Storage policy, `tasks_events` | `plan2-remediation.test.mjs` (matrix incl. anon, unrelated user, process-step reference) | IMPLEMENTED AND VERIFIED — TEST, rolled-back transaction: assignee refused after delete, deleter allowed, restored → allowed, anon denied |
| D-1 Counters ignore trash | «виконано сьогодні», planning days exclude deleted | — | 002 (`tasks_execution_state`, `tasks_planning`) | — | `plan2-trash.test.mjs` D-1 test | IMPLEMENTED BUT NOT VERIFIED — 002 on TEST; behaviour tested locally |
| РБ-022 No recurrence in ordinary tasks + legacy migration | legacy rules moved exactly, dry run first | `TaskCreateDialog` | 004, 005 | `recurring_legacy_migrate` | `plan2-legacy.test.mjs`; TEST inventory: #2, #3 pending, unchanged | IMPLEMENTED AND VERIFIED — dry run = Stage-0 inventory, #2/#3 converted, tasks #82/#96 kept, re-run skipped, 005 applied |
| РБ-023 Recurring section | hierarchical templates, rule, assignee, next run | `RecurringScreen`, `RecurringTemplateDialog` | 003, 007 | `tasks_recurring_*` | `plan2-recurring.test.mjs`, `plan2-recurring.spec.js`, responsive audit | IMPLEMENTED BUT NOT VERIFIED — DB on TEST; UI not opened on TEST |
| РБ-024 Instance generation | window today … +1 month, idempotent, no duplicates, daily | — | 003 (`rt_generate`), 210002 (daily tick) | `tasks_maintenance_recurring_generate` via pg_cron → pg_net → `tasks-maintenance` | recurring tests; `plan2-maintenance-schedule.test.mjs` (DST, once a day, retries, no overlap) | IMPLEMENTED AND VERIFIED — run 21.11: 0 created (idempotent); run 22.11 (cron 02:00 UTC): created 1 — task #116 for template #3 on 22.12, no duplicate |
| РБ-025 Active / Inactive | deactivation removes future instances | `RecurringScreen` | 003 | — | recurring tests | IMPLEMENTED BUT NOT VERIFIED — DB on TEST |
| РБ-027 Create type selector | ordinary / recurring / process | `TaskCreateDialog` | 003 (recurring save) | — | `plan2-recurring.spec.js` | IMPLEMENTED BUT NOT VERIFIED — DB on TEST; UI not opened on TEST |
| РБ-028 Employees, e-mail sign-in | one creation form, e-mail mandatory + unique, 72 h invitations, deactivation, D-56 | `EmployeeCreateForm` only in Work → Адмін панель (full panel / manager mode, D-76); «Pracownicy» edits only; `AdminScreen`, `EmployeeAccess`, `InviteAcceptScreen` | 006 (+ 008 guard), 210001 (canonical creation, mandatory e-mail, managers) | `tasks_command` admin_employee_save, `employee-access` Edge Function | `plan2-remediation.test.mjs`, `plan2-employees.test.mjs`, `plan2-d56.test.mjs`, `employee-create-form.test.mjs`, `employees.spec.js`, `organization.spec.js` | PARTIALLY IMPLEMENTED — creation rules PASS on TEST (48/48 rolled-back checks: owner / administrator / manager positive and negative, legacy creation refused); invitations by real e-mail BLOCKED: no SMTP credentials and no reachable https TEST app origin (D-75) |
| D-56 Employee save with org versions | department / manager saved via same-day revision | admin form | 006 | `tasks_command` admin_employee_save | `plan2-d56.test.mjs`; reproduced on the TEST-shaped replay (`ORG_USE_VERSION`) | IMPLEMENTED AND VERIFIED — the exact form payload saves on TEST, department effective today |
| P-6 / D-66 OWNER > ADMINISTRATOR | owner ⊋ administrator; owner-only account authority; last owner kept | `session.js` `canAssignRole` | 008 | all account RPCs | `plan2-owner-hierarchy.test.mjs`, `owner-hierarchy-ui.test.mjs` | IMPLEMENTED AND VERIFIED — permission sets compared on TEST; administrator demote/deactivate owner → OWNER_ONLY |
| D-67 Test1 / Test2 | created via admin_employee_save, linked via audited invitation | — | operator script | — | `uat-link-email-accounts.test.mjs` | IMPLEMENTED AND VERIFIED — #17/#18 linked; real-browser sign-in as Test1 shows «Заготівки», «Аудит» |
| RPC `tasks_employee_access` (PGRST202) | Plan 2 access status for the admin panel | `accessSource.js`, `AdminScreen`, `EmployeesScreen` | 006 | PostgREST | `access-source.test.mjs` (6), `tasks-admin.spec.js` | IMPLEMENTED AND VERIFIED — function on TEST; real browser as administrator: 200 ×1 per screen; anonymous 401, worker denied |
| RPC `auth_email_access` (PGRST202) | legacy invitation status, only where the legacy backend exists | `accessSource.js`, `EmailInvite` | `202610070001` — intentionally not on UAT (D-68) | PostgREST | `access-source.test.mjs`, `tasks-admin.spec.js` (missing / transient cases) | IMPLEMENTED AND VERIFIED — never requested on TEST (real browser: 0 requests as no session, Test1, administrator); absent by design (D-68) |
| Edge `tasks-maintenance` | purge + recurring generation, secret header, daily schedule | — | 002, 003, 210002 | Edge Function, pg_cron job `tasks-maintenance`, Vault secrets | `maintenance-handler.test.mjs`, `plan2-maintenance-schedule.test.mjs` | IMPLEMENTED AND VERIFIED — secret rotated (Vault = Edge by digest), pg_cron `*/15` tick, first automatic run 21.11 18:45 UTC → HTTP 200, history row `succeeded` |
| Migration history (§9) | history matches the applied chain where provable | — | `supabase_migrations.schema_migrations` | — | leave-one-out replays (PostgreSQL 18) | IMPLEMENTED AND VERIFIED — 5 rows recorded by evidence; `202610260002` documented as unprovable (superseded), not recorded (D-74) |
| Edge `employee-access` | invitations, accept, revoke / restore | `accessApi.js` | 006 | Edge Function | `employee-access-handler.test.mjs` | IMPLEMENTED AND VERIFIED — deployed; public check, session and origin guards verified over HTTPS |
| РБ-029 Production | after TEST acceptance, with backup | — | — | — | `plan2-production-readiness.md` | BLOCKED — production not authorised |
| Shift functions (`202610280001`) | shift function choice audited | existing UI | 280001 | `worktime_command`, `orders_command` | prod/inventory tests; TEST md5 = repository | IMPLEMENTED BUT NOT VERIFIED — database verified on TEST |

## Data and security on TEST after session 11
Tasks 60 + 2 disposable (D2 active, D3 in the trash; D1 purged), templates 2 + 1 disposable (R1, from 22.12), employees
14 (unchanged — the employee checks ran in rolled-back transactions). Advisors unchanged: INFO 51, definer-executable 82,
search-path 1 and leaked-password 1 (pre-existing); new objects live in `app_private` and are not client-executable;
pg_net in schema `extensions`.

## Data and security on TEST after session 8
Employees 14 (+Test1, Test2), tasks 60 (+7 recurring instances), events 229, shifts 17, orders 19, Storage 9,
organisation versions unchanged (1 active / 1 scheduled / 4 archived). anon may execute no public function; RLS on every
public table; buckets private. Advisors: INFO 47 → 51 (4 RPC-only Plan 2 tables), definer-executable 73 → 82 (the 9
Plan 2 RPCs, each permission-checked), search-path and leaked-password warnings pre-existing. Frontend bundle: TEST
publishable key only, no secret / service-role key.
