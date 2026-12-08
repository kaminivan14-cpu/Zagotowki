# Plan 2 / Task 2 — final acceptance audit (2026-11-21, 20:47–22:30 UTC)

Scope: Work module after task1.md (РБ-001 — РБ-014, У-001 — У-007) and task2.md (РБ-015 — РБ-029, У-008 — У-020,
П-1 — П-6), plus the owner decision «Managers in canonical form». Only the TEST project `meuzkduxttjcuiynsnaa` was
read or changed; production was not accessed. Sources read: `task1.md` (the repository's «task.md»), `task2.md`,
`plan2.md` (§9.3, §13), `PROJECT_CONTEXT.md`, the execution log, traceability matrix, verification record, rollback
README, scheduler manual. `AGENTS.md` / `CLAUDE.md` / `task.md` do not exist in the repository.

## A. Decision: CONDITIONALLY ACCEPTED ON TEST

Conditions (no approved exception exists for them, so this is not a full acceptance):
1. ~~РБ-024 — PENDING~~ → **PASS (2026-11-22)**: the scheduled run of 22.11 (cron 02:00 UTC) created exactly one
   instance of template #3 (task #116, occurrence 2026-12-22); see §E.
2. **РБ-028 / У-017 e-mail delivery — BLOCKED.** No SMTP credentials and no reachable https TEST app origin. «Employee
   receives the letter» is not verified; the invitation → password → sign-in flow was verified through the TEST mail
   sink on the owner's local dev server (owner run, 21.11).
3. **task2.md §14 «all section-12 scenarios on the test server» — PARTIAL.** Database / API behaviour is verified on TEST;
   UI scenarios are verified with mocked browser tests and on the owner's local dev server against TEST — there is no
   deployed TEST frontend (owner decision).
4. **РБ-029 — NOT EXECUTED — PRODUCTION NOT AUTHORIZED** (by design).

Defects found and fixed during this audit (details in §D / §G):
- `202611210003`: a template save that changed nothing bumped the version of every future instance without a history
  entry (false `TASK_VERSION_CONFLICT`); a checklist re-sync was not recorded. Fixed, applied to TEST (fingerprint exact).
- Work admin edit dialog sent the *legacy* department / manager columns; since D-56 the server treats a difference as a
  move, so a plain profile save reverted a versioned structure move (4 TEST employees exposed: #5, #7, #10, #11). Fixed
  in the frontend (sends today's effective structure); local only (frontend not deployed).

## B. Requirement matrix

Evidence classes: **L** local automated test on the full repository migration chain (PGlite or native PostgreSQL 18),
**M** browser test against a mocked Supabase API (UI only, no real authorisation), **T** real TEST database / API / Edge,
**S** real scheduled execution on TEST. «Gap» lists what is not proven.

| ID | Requirement (short) | Implementation | Evidence | Result | Gap |
|---|---|---|---|---|---|
| РБ-001 | One compact header (language, module, user, settings, notifications, sign-out) | `src/tasks/shell/WorkHeader.jsx` | M `tasks-shell.spec.js` (header, responsive) | PASS (M) | not re-checked on a deployed TEST app |
| РБ-002 | Reports / Schedule hidden + routes off, admin in header, sections, create action | `shell/navigation.js` (`disabledScreens`, `resolveScreen`) | M `tasks-shell.spec.js`, `tasks-admin.spec.js`; L `work-ui.test.mjs`; code/data of Reports/Schedule kept (`screens/ReportsScreen`, `ScheduleScreen` present) | PASS (M/L) | — |
| РБ-003 | Sidebar with icons, active state, create button, mobile | `shell/` sections | M `tasks-shell.spec.js`, `plan2-responsive.spec.js` | PASS (M) | — |
| РБ-004 | Unlimited nesting, quick subtask by title, no cycles | `tasks_command` create/set_parent | L `work-hierarchy.test.mjs` «unlimited nesting, quick create defaults, self/cycle protection» | PASS (L) | — |
| РБ-005 | Compact recurrence control | reused in recurring templates (superseded for ordinary tasks by РБ-022) | M `plan2-recurring.spec.js` | PASS (superseded part N/A) | — |
| РБ-006 | Wider, compact create form, all fields kept | `TaskCreateDialog` | M `tasks.spec.js`, `tasks-workspace.spec.js` | PASS (M) | — |
| РБ-007 | Nested list, collapsed by default, expand/collapse all | `TaskListScreen` tree | M `tasks-shell.spec.js`; L `plan2-stage1` | PASS (M/L) | — |
| РБ-008 | Editable parent, clear to root, keep children, no cycles | `set_parent` | L `work-hierarchy.test.mjs` | PASS (L) | — |
| РБ-009 | My / Team / Relevant / All, minimal ancestor chain, sorting | `tasks_list` | L `work-hierarchy.test.mjs` «My / Team / Relevant / All…», `plan2-stage1`; T counts read on TEST (session 8) | PASS (L/T) | — |
| РБ-010 | Completed hidden, progress by direct children, parent completion refused server-side | `task_progress`, `task_completion_guard` | L `work-hierarchy.test.mjs` «parent completion is refused…» | PASS (L); «Completed» view superseded by РБ-017 (П-1) | — |
| РБ-011 | ⋯ menu: open / delete with confirmation, rights | `DeleteTaskDialog` | M `plan2-trash.spec.js`; L `plan2-trash` | PASS (superseded policy → РБ-020) | — |
| РБ-012 | Combined view/edit workspace | `TaskDetailsDialog` | M `tasks-shell.spec.js`, `tasks-workspace.spec.js` | PASS (M) | — |
| РБ-013 | Notification centre + immutable activity | `tasks_notifications`, `Task_events` (append-only) | L `work-notifications.test.mjs`, `work-hierarchy.test.mjs`; M shell | PASS (L/M) | — |
| РБ-014 | Edit description, attachments (types, sizes, rights, preview), activity | `file_register`, Storage policy | L `work-finalize`, `work-hierarchy`; T signed-URL / attachment run (verification record §2) | PASS (L/T) | — |
| РБ-015 | Checklist add / edit / delete / reorder, history | `task_checklist_command` | L `plan2-stage1`; M `plan2-stage1.spec.js`; T rolled-back run (session 8) | PASS (L/M/T) | — |
| РБ-016 | Activity collapsed by default, count, comments visible | `TaskDetailsDialog` | M `plan2-stage1.spec.js`, `tasks-shell.spec.js`; T `events_total` | PASS (M/T) | — |
| РБ-017 | Show closed, session-scoped, reset on sign-out / account change | `TaskListScreen`, `src/auth/listState.js`, `AuthGate` | L `plan2-stage1`, `employee-create-form.test.mjs`; M `auth.spec.js`, `plan2-stage1.spec.js` | PASS (L/M) | not on a deployed app |
| РБ-018 | Multi-select status / priority, OR within / AND between | `tasks_list` | L `plan2-stage1`; M `plan2-stage1.spec.js`; T rolled-back query (session 8) | PASS | — |
| РБ-019 | Aligned counters, correct numbers | list tabs | M `plan2-stage1.spec.js` (1/3-digit, 375 px); L counts | PASS (M/L) | — |
| РБ-020 | Author / Director / Administrator delete (root), cascade, trash 30 days, restore, purge with files | 002, 210001, 210002, `tasks-maintenance` | L `plan2-trash` (rights, cascade, restore isolation, purge retries/leases), `plan2-remediation` (trash access matrix); T 48/48 + signed URLs; **S** run #1 purged a 31-day deletion incl. Storage object, kept restored + recent, 60 tasks unchanged | PASS (L/T/S) | issued signed URLs valid until expiry (60 s / 300 s) — documented limitation |
| РБ-021 | Comment edit (author) / delete (author, Director, Administrator), tombstone | `task_comment_command` | L `plan2-stage1`; M; T rolled-back (session 8) | PASS | — |
| РБ-022 | No recurrence on ordinary tasks; legacy migrated without loss | 004, 005; `recurring_legacy_migrate` | L `plan2-legacy`, `tasks-database.mjs` (contract updated: `RECURRENCE_MOVED`); T both legacy rows → templates #1/#2, tasks #82/#96 kept with history, legacy rows inactive, 0 duplicates | PASS (L/T) | — |
| РБ-023 | Recurring section, hierarchy, rule types, У-020 tree rule | 003, 007; `RecurringScreen` | L `plan2-recurring` (examples, У-020); M `plan2-recurring.spec.js` | PASS (L/M) | — |
| РБ-024 | Window today…+1 month, ≥ monthly: one open instance (П-3), daily job, idempotent | 003 `rt_generate`, 210002 scheduler, 210003 | L `plan2-recurring` (3 examples, month end, Feb, leap year, year change, DST, count/until, concurrency), `plan2-maintenance-schedule` (DST, once a day, retries, no overlap); T generation verified manually (session 8); **S** run #1 window 21.11–21.12, 0 created (idempotent) | **PASS (L/T/S)** | — (S: 22.11 cron run created #116 for 22.12, no duplicate) |
| РБ-025 | Active / Inactive, cascade, reactivation without backfill, history | 003 | L `plan2-recurring` «РБ-025 / У-014…» | PASS (L) | not exercised on TEST data |
| РБ-026 | Backlog first, optional assignee / deadline, never overdue, blocks parent | 001 | L/M stage-1; T rolled-back | PASS | — |
| РБ-027 | Create selector ordinary / recurring / process, values kept, context default | `TaskCreateDialog` | M `plan2-recurring.spec.js` | PASS (M) | not on a deployed app |
| РБ-028 | One form (Work → Адмін панель), unique normalised e-mail, invitations 72 h, e-mail + password, deactivation, managers in canonical form | 006, 008, 210001; `EmployeeCreateForm`; `employee-access` | L `plan2-remediation`, `plan2-employees`, `employee-access-handler`, `organization-database`, `tasks-processes-database`; M browser; T 48/48 rolled-back + **real owner / administrator sessions** (§G) | **PARTIAL — BLOCKED for e-mail delivery** | SMTP + TEST app URL |
| РБ-029 | Production rollout | `plan2-production-readiness.md` (updated) | document review | NOT EXECUTED — PRODUCTION NOT AUTHORIZED | by design |

Decisions: У-001 / У-002 relevant & team views — PASS (L `work-hierarchy`); У-003 parent completion — PASS (L);
У-004 minimal chain — PASS (L); У-005 «—» — PASS (L/M); У-006 Reports / Schedule hidden — PASS (M/L); У-007 ClickUp
reference — N/A (design reference); У-008 — PASS (M); У-009 — PASS (L/T); У-010 / У-011 — PASS (L/T/S); У-012 — PASS (L/S); У-013 — PASS (L; defect fixed 210003); У-014 — PASS (L); У-015 — PASS (T); У-016 — PASS (L);
У-017 — PARTIAL (sign-in verified via sink + local dev, delivery BLOCKED); У-018 — PASS (L; T guards); У-019 —
NOT EXECUTED (production); У-020 — PASS (L).

Questions: П-1 «Completed» removed — PASS (M); П-2 Backlog shown — PASS (L/M); П-3 next only after completion — PASS
(L, example 2); П-4 Warsaw time zone — PASS (L, S: scheduler uses `company_timezone`); П-5 e-mail + password, SMTP from
owner — implemented, SMTP BLOCKED; П-6 OWNER ⊋ ADMINISTRATOR — resolved by `202611190008` (D-66), PASS (L/T, real
owner session §G).

## C. Frontend

Mocked browser suite (Playwright, port 5174, mocked Supabase): see §H. Real-browser evidence: owner's own runs on the
local dev server against TEST (invitation accepted, roles visible). No deployed TEST frontend exists.

## D. Database and migrations

- Project: `meuzkduxttjcuiynsnaa`; catalog fingerprint of TEST = repository chain after `202611210003` (exact).
- Applied this audit: `202611210003_recurring_propagate_version` (history 20261121205234; rollback
  `supabase/rollback/plan2/202611210003_rollback.sql`, catalog-exact test).
- Migration guard: 0 unclassified differences, 16 classified (`supabase/migration-status/meuzkduxttjcuiynsnaa.json`
  updated with 210003). `202610260002` stays unrecorded (a re-run fails and changes nothing); the 12 remote-only
  apply-time rows remain the interlock; no `db push` was run.
- `202610280001` rollback: `supabase/rollback/202610280001_rollback.sql`, catalog-exact alone and after the full Plan 2
  reverse sequence, refuses while shift-function history exists (cannot restore the append-only events — full restore
  then). Not executed on TEST (not needed for verification).
- `202611210001/2` on TEST = repository (fingerprint); rollbacks catalog-exact (`plan2-rollback`).

## E. Scheduler and recurrence

| Evidence | Result |
|---|---|
| pg_cron `tasks-maintenance` `*/15 * * * *`, user postgres, active | T |
| Run #1 2026-11-21: cron 18:45:00 UTC `succeeded`; pg_net response 200; Edge answer `purge {claimed 1, purged 1 (1 task, 1 file)}`, `recurring {window 21.11–21.12, created 0, templates 3}`; history row `succeeded` at 19:00 | S |
| D1 #109 purged (task, events, file row, Storage object); D2 #110 restored + kept; D3 #111 kept in trash; 60 baseline tasks unchanged | S |
| Retry / no-overlap / DST / once-a-day | L (`plan2-maintenance-schedule`, 6 tests) — real retries not observed on TEST (no failure occurred) |
| Automatic creation (template #3 → 2026-12-22, exactly one, no duplicate) | **PASS (S, 2026-11-22)** — cron `tasks-maintenance` 02:00:00 UTC `succeeded` (+ 02:15 collecting tick `succeeded`); pg_net request #2 → HTTP 200, not timed out; run #2 local date 2026-11-22, trigger `cron`, attempt 1, `succeeded`, `recurring {window 22.11–22.12, created 1, templates 3}`, purge claimed 0; task #116 created 02:00:06 with event `TASK_CREATED` `reason=recurring_generated, automatic=true`, occurrence 2026-12-22, deadline 22.12 09:00 Warsaw; exactly one instance; 0 duplicate (template, occurrence) pairs on TEST; no manual run on 22.11. Baseline: 59 of 60 tasks unchanged; #105 was reassigned by employee #14 at 20:38 UTC on 21.11 (`TASK_ASSIGNED`, a user edit before the run) |

## F. Security

| Area | Result |
|---|---|
| RLS on every public table | PASS (T: 0 without RLS) |
| Client table grants | only SELECT on 5 production tables (Locations, Plans, Plan_items, Products, Recipe_ingredients) with RLS — pre-existing |
| `app_private` | anon: no usage; authenticated: usage, 3 helper functions used by policies — pre-existing by design |
| SECURITY DEFINER search_path | PASS (T: 0 definer functions without a fixed search_path) |
| anon-executable public functions | PASS (T: none) |
| Trashed-task data, attachments, signed URLs | PASS (T 20 checks + Storage API run); issued URLs valid until expiry |
| Employee management | PASS (T 48/48 + real owner / administrator sessions) |
| Maintenance secret | Vault + Edge secret equal by digest; not in cron / repo / tables; T |
| Edge `employee-access` origins | allow-list; localhost only outside production; T preflight |
| Leaked-password protection | UNCHANGED — disabled (Auth setting, owner authorisation needed) |
| `public.set_updated_at` mutable search_path | UNCHANGED — low residual risk (SECURITY INVOKER trigger function, not client-callable) |
| RLS-enabled tables without policies (51) | ACCEPTED RESIDUAL RISK — RPC-only tables, no client grants |
| 82 SECURITY DEFINER functions callable by authenticated | NOT FULLY INVESTIGATED — Plan 2 / remediation functions reviewed; the rest not re-audited individually |

## G. Employees and authentication

- Canonical form only in Work → Адмін панель (`<EmployeeCreateForm` rendered only by `AdminScreen`; `admin_employee_save`
  sent only from there; «Pracownicy» edits / PIN / deactivation only) — L `employee-create-form.test.mjs`, M specs.
- **Real authenticated sessions (21.11, TEST, revoked 204):** owner #14 — profile `owner`, 44 capabilities incl.
  `access.owner.manage`; admin directory 200; owner edits an administrator 200; creation without e-mail 400
  `EMAIL_REQUIRED`; legacy creation 403 `EMPLOYEE_CREATE_CANONICAL`. Administrator #1 — edit an owner 403 `OWNER_ONLY`,
  create an owner 403 `OWNER_ONLY`. (The owner session was created server-side for the requester's own account; no
  token printed.)
- Rolled-back TEST checks 48/48 (verification record §1): owner / administrator / manager positive and negative,
  e-mail rules, legacy RPC refused, non-Work user and anon refused.
- PIN: `pin-database.mjs` 70 checks PASS (native PG); PIN login unchanged.
- Deactivation / session revocation: L `plan2-employees`, `employee-access-handler`; T guards (session 8).
- Invitations: hashed single-use 72 h tokens, resend invalidates, expiry — L; real flow via TEST sink + local dev
  (owner). Delivery by e-mail BLOCKED (SMTP). Password recovery uses Supabase Auth (custom SMTP needed for real mail).
- Defect fixed: profile edit reverted versioned structure (see §A); browser assertion corrected, API test
  `organization-database.mjs` updated to the client's real payload.

## H. Tests (this audit)

| Command | Environment | Result |
|---|---|---|
| `npm test` | local, PGlite + PostgreSQL 18 | **307 / 307** (305 before + 210003 regression + 210003 rollback) |
| `npx playwright test` (5174 config) | mocked Supabase | **287 passed, 6 skipped (pre-existing), 1 failed**: `orders.spec.js` «compact horizontal board, sets and deadlines 768» (measures the board width right after a click — timing race; Orders module untouched by this audit); re-run in isolation 9 / 9 passed (3 widths × 3) — recorded as intermittent, not as a pass |
| `npm run lint` | local | clean |
| `npm run build:uat` | local | OK |
| type checking | — | none configured (plain JavaScript) |
| `npm run test:tasks:db` | native PostgreSQL 18 via `docker exec` shim (no Docker) | **PASS 172 checks** after the contract update (legacy recurrence → `RECURRENCE_MOVED` + recurring templates) and fix 210003 |
| standalone `tests/*-database.mjs` (same shim) | native PostgreSQL 18 | PASS: access 64, audit, orders 318, PIN 70, production-upgrade 126, plan-items, organization 58 (test updated to Plan 2 columns / D-56 payload), tasks-processes 105 (e-mail + stale version fixed). FAIL (pre-existing, unchanged since 2026-10-26, independent of Plan 2): `manager-email-database`, `production-release-database` (`PRODUCTION_BASELINE_MISMATCH` in the legacy production package — possibly environment-specific without the original Docker image), `worktime-database` (fails even without Plan 2 and without 202610280001 — not root-caused) |
| Real TEST | 48 rolled-back checks, owner / administrator sessions, signed-URL run, scheduler run #1 | PASS |

The skipped 6 browser tests are pre-existing skips, not passes.

## I. Blockers and residual risks

SMTP credentials (`SMTP_HOST`, `SMTP_PORT` implicit TLS, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`); reachable https TEST
app origin (`INVITATION_APP_URL` → Vercel login 302, `APP_URL` → 410); leaked-password
protection off; three pre-existing standalone DB script failures; signed URLs valid until expiry; 82 definer functions
not individually re-audited; frontend fixes (structure payload) not deployed anywhere.

## J. Compliance

Only TEST `meuzkduxttjcuiynsnaa` was modified (migration 210003, history row, no data changes besides the audit
entries of two real-session API calls: owner no-op edit of #1). Production not accessed. No frontend deployment. No
commit, no push. No secret or token printed. Existing working-tree changes preserved. Migration interlock intact.
