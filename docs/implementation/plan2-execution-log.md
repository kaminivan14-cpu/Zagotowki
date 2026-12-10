# Plan 2 — execution log

Facts only, newest at the bottom. Production (`ssheqxdgsmndiutthxvd`): **NOT EXECUTED — PRODUCTION NOT AUTHORIZED** —
never contacted. No Git state-changing command was run (the owner manages Git).

## 2026-11-19 / 20 — local implementation (sessions 1–2)

- РБ-015 … РБ-028 implemented in the working tree; migrations `202611190001 … 007`, one rollback each, Edge Functions
  `tasks-maintenance`, `employee-access`. Details: `plan2-audit-matrix.md`, decisions D-57 … D-63.
- Supabase MCP was not authenticated → nothing on TEST.

## 2026-11-20 — session 3 (owner authorized TEST changes)

### Target verification (read-only)
- MCP `get_project_url` → `https://meuzkduxttjcuiynsnaa.supabase.co`. `SELECT current_database(), version` → `postgres`,
  PostgreSQL 17.6, `Task_module_settings.company_timezone = Europe/Warsaw`, 9 Auth users, 30 MB database.
- MCP `list_migrations`: history ends at `202610150001` (D-54: later migrations applied by hand).
- Schema markers: **absent** `202610070001_manager_email_auth`, `202610100001_order_ingest`,
  `202610100002_order_location_routing`; **present** everything else up to `202611140001`; **no** Plan 2 object.
- md5 of `pg_get_functiondef` for 32 functions Plan 2 replaces or calls: **identical** to the local replay of the
  TEST-shaped chain → no newer TEST definition would be overwritten; rollbacks restore TEST's exact bodies.
- Storage: `audit-photos` 7 objects / 1 165 324 B, `employee-avatars` 0, `tasks-private` 2 objects / 2 342 480 B.

### Stage 0 inventory on TEST (read-only)
- Legacy recurrence (РБ-022): 2 templates, both from the ordinary task form, never generated (`scheduler_state=pending`):
  - #2 «wefds» — monthly, day 15 (anchor 2026-11-15), linked task #82 completed (1 comment, 4 events, no files).
  - #3 «TASK12» — every 2 weeks Mon/Tue/Wed, anchor Sunday 2026-11-22 (`ANCHOR_NOT_ON_RULE`, no count → no effect on
    dates), linked task #96 completed (4 events).
  - Both convert exactly (D-61), 17:00 Warsaw from the linked task deadlines; no destructive or ambiguous case.
    After migration #2 would generate 15.12; #3 would generate 30.11, 1.12, 2.12, 14.12–16.12 (window to 20.12).
- Employees (12): no duplicate or invalid e-mails; no direct-manager link for any active employee (reporting lines 0,
  organisation assignments without managers); 4 PIN/synthetic logins; #4 inactive with login; 1 `owner` (#10).
  Organisation versions: 1 active, 1 scheduled, 4 archived → D-56 applies on TEST.
- No record was changed.

### Backup gate — BLOCKED
- A complete backup needs `pg_dump` with the TEST database password and the TEST `service_role` key for Storage
  bytes. Neither is available (MCP offers SQL only; `get_publishable_keys` is not a service key; no Supabase CLI).
  Per the owner's rule, **no TEST mutation was made**.
- Tool improved and verified locally instead (`scripts/plan2-test-backup.mjs`): `database.dump`,
  `database-schema.sql`, Storage via API, manifest (extensions, history, row counts, catalog), `checksums.txt`,
  isolated restore with catalog/row comparison, `--verify`. Real PostgreSQL 18 self-test: PASSED; tampering detected.

### Rollback verification (disposable databases only)
- PGlite, per migration, full chain and TEST-shaped chain: catalog-exact.
- Real PostgreSQL 18, TEST-shaped chain, all seven forward + complete reverse: schema dump byte-identical (archive
  tables aside); the chain itself applies on real PostgreSQL (incl. pgcrypto) in ~1 s.

### Local fixes
- D-56 fixed (in `202611190006`): employee create/edit with department/manager under organisation versions via a
  same-day structure revision; scheduled future versions receive new employees; `organization.manage` required.
  Tests: `tests/plan2-d56.test.mjs` (3).
- D-1 fixed (in `202611190002`): «виконано сьогодні» and planning days/counts ignore trashed tasks; restore brings them
  back. Test in `tests/plan2-trash.test.mjs`. Historical reports unchanged (hidden, У-006).

### Security-advisor baseline on TEST (read-only, before any Plan 2 change)
- `rls_enabled_no_policy` INFO × 46 — by design (tables reachable only through SECURITY DEFINER RPCs, no client grants).
- `authenticated_security_definer_function_executable` WARN × 73 — by design (the RPC API surface).
- `function_search_path_mutable` WARN × 1 — `public.set_updated_at` (pre-existing, not touched by Plan 2).
- `auth_leaked_password_protection` WARN — Auth setting, owner's decision; not changed.
- After the migrations are applied, compare: expected new findings are only INFO for the new Plan 2 tables and WARN for
  new public RPCs (`tasks_trash`, `tasks_recurring_*`, `tasks_employee_access`, …); no new search-path finding.

### Local verification after this session's changes
- Unit/DB 255/255; TEST-shaped Plan 2 suites 53/53; browser 265 passed, 6 skipped (pre-existing), 0 failed; lint clean;
  build OK; no screenshot file changed; Git index/branch unchanged.

## 2026-11-20 — session 4 (owner authorized deployment to TEST)

### Credentials check (values never displayed)
- Session environment: `TEST_DB_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`,
  `PGPASSWORD`, `DATABASE_URL` — **not set**. No Supabase CLI, no `~/.supabase`, no `~/.pgpass`. `.env` holds only
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (public, not a substitute). MCP: SQL/management only.
- → Backup gate still **BLOCKED**; no migration, legacy conversion or Edge Function deployment was executed.

### Read-only re-verification of TEST
- `get_project_url` → `https://meuzkduxttjcuiynsnaa.supabase.co`; PostgreSQL 17.6; history still ends `202610150001`;
  no Plan 2 object; legacy templates #2 «wefds», #3 «TASK12» both `pending`; 12 employees, 53 tasks; organisation
  versions active 1 / scheduled 1 / archived 4 → identical to the session-3 inventory.

### Local change
- Backup tool now verifies the service key belongs to TEST (JWT `ref`/`role`; publishable keys refused; live
  service-only Auth admin call on the TEST URL) before anything is written; recorded as `manifest.service_key_check`.
  Tests: `plan2-backup-guard` (+2), real-PostgreSQL self-test updated. Unit/DB 257/257; lint clean.

### Waiting for the owner
1. TEST database password (session pooler string) and TEST service-role key in the shell environment for one backup
   run → then migrations 001–004, 006, 007, legacy migration, 005, Edge Functions.
2. P-6 / `owner` role decision. 3. D-61 confirmation. 4. SMTP settings (sink works meanwhile).

## 2026-11-21 — session 5 (owner: full audit, UAT deployment, authentication, P-6)

### Target and credentials
- MCP server = hosted Supabase MCP pinned to `project_ref=meuzkduxttjcuiynsnaa`; `get_project_url` → TEST URL.
- No `TEST_DB_URL`, service-role key, access token, Supabase CLI, `~/.supabase`, `~/.pgpass` or keychain entry.
- Attempted route: a temporary, read-only, expiring backup login created through the MCP `postgres` role (password
  generated locally, only its SCRAM verifier sent). **Refused by the session's safety classifier — not retried, not
  worked around.** No role was created. → Backup gate still closed; **no TEST mutation in this session.**

### Read-only audit of TEST (current counts: 12 employees, 53 tasks, 9 Auth users, 9 Storage objects)
- Catalog fingerprint vs local real-PostgreSQL replays: indexes and triggers identical; TEST = repository chain minus
  `202610070001`, `202610100001/2`, `202610280001_shift_functions`; extra platform event trigger `ensure_rls` →
  `public.rls_auto_enable()` (enables RLS on new public tables; kept). `202610260001` fully present.
- Employee form payload: reproduced on the TEST-shaped replay — succeeds without organisation versions, fails
  `ORG_USE_VERSION` with them (TEST has them) → fixed by `202611190006` (D-56).
- `role_permissions`: administrator ⊄ owner (owner lacks 5 worktime permissions) → P-6 (D-66). Administrator could
  manage owner accounts in `auth_save_employee` / `auth_employee_lifecycle` / Plan 2 paths. Six production-plan
  functions denied the owner outside a location. No function or client grant writes `role_permissions`.
- Test accounts: both exist, e-mail provider, confirmed, not banned, not PIN, unlinked; no employee «Test1»/«Test2»;
  location 1 «UAT Lokal A» active. `employee` is stored as `crafter` by trigger (D-67).
- PIN: 4 PIN employees with technical `@pin.uat.invalid` logins, incl. the only active manager → `202610070001`
  must not be applied on TEST (D-68).
- Edge Functions on TEST: `invite-employee` v3 (calls `auth_invite_command`, absent on TEST → legacy invite broken),
  `pin-login` v8, `manage-employee-pin` v9 (match the repository PIN commit); `tasks-maintenance`, `employee-access`
  not deployed.

### Local implementation (tested)
- `202611190008_owner_hierarchy` + rollback; UI `canAssignRole` (EmployeesScreen, Work admin); error texts.
- `supabase/upgrades/uat/link_email_accounts.sql` (operator-only Test1/Test2 creation + linking).
- Results: unit/DB 270/270 (incl. 7 P-6, 3 UI, 2 linking; trash test now requires the owner's delete right);
  real PostgreSQL forward + full reverse incl. 008 byte-identical; reconciliation replay (TEST state + 280001 +
  Plan 2 order) = repository catalog; browser 265 passed / 6 skipped / 0 failed; lint clean; `build:uat` OK.

### TEST deployment order (ready, waiting for the backup)
1. backup + `--verify` + row counts vs live; 2. `202610280001`; 3. `202611190001…004`, `006`, `007`; 4. legacy dry
run (must equal §Stage 0) → convert #2, #3; 5. `005`; 6. `008`; 7. `link_email_accounts.sql` (Test1, Test2);
8. Edge Functions `tasks-maintenance` (generated secret) and `employee-access` (`MAIL_TRANSPORT=sink`); 9. acceptance
+ advisors vs baseline. Project ref verified before each step.

## 2026-11-21 — session 6 (owner waived the backup for this UAT deployment)

The owner explicitly authorized deploying to TEST without a backup. Pre-deployment row counts of all 59 tables in
`public` / `app_private` were recorded (read-only) as the no-loss reference (e.g. Employees 12, Tasks 53, Task_events
215, Orders 19, role_permissions 166). Expected catalog fingerprints per step were generated from a local
real-PostgreSQL replay in the TEST order.

| # | Project ref (verified via `get_project_url` before the write) | Operation | Result | Remote verification |
|---|---|---|---|---|
| 1 | meuzkduxttjcuiynsnaa | `apply_migration 202610280001_shift_functions` | applied (history `20261121013106`) | 5 objects = repository md5; Work_shifts 17 / events 14 unchanged |
| 2 | meuzkduxttjcuiynsnaa | `apply_migration 202611190001_work_stage1` | applied (history `20261121013325`) | columns, constraints, 195 function bodies, indexes, triggers, permissions = expected «after 001» fingerprint exactly; smoke (owner, rolled back): tasks_list v1 counts 53/45/36/8, v2 views 45, details OK |
| 3 | meuzkduxttjcuiynsnaa | `apply_migration 202611190002_work_trash` | **declined** twice by the Supabase MCP confirmation (dialog does not reach the owner in this editor) | nothing applied (no trash table, 53 tasks) |
| 3b | meuzkduxttjcuiynsnaa | same SQL through `execute_sql` (owner approved this route) | **declined** by the same MCP confirmation | nothing applied |

Stopped here: the Supabase MCP server requires an interactive confirmation for SQL it classifies as destructive (002
contains `DELETE` statements inside the purge function bodies, never executed by the migration); this client
auto-declines it. Splitting or rewording the SQL to avoid the check was not attempted. Not applied: 002, 003, 004,
legacy conversion, 006, 007, 005, 008, Test1/Test2, Edge Functions. TEST is consistent: 001 is backward compatible.

## 2026-11-21 — session 7 (full audit; owner reinstated the backup gate)

### Prerequisites
- Project verified (`get_project_url` → TEST) before every remote call. No `backups/` directory exists; no DB
  password, service key, Supabase CLI or CLI login → **no backup possible → no TEST database change in this session**
  (owner rule: verified recovery point first; do not bypass MCP confirmations).

### TEST state (read-only)
- Catalog fingerprint = the expected «after 202611190001» state exactly (columns 481, constraints 300, functions 195,
  indexes 134, triggers 27, permissions 168). No partially applied object; nothing created outside migrations.
- Data: see `plan2-traceability-matrix.md` §Data integrity. +3 Task_events since the baseline = normal app use.
- Stage 1 behaviour run on TEST as the real owner / administrator / production accounts inside one transaction that
  was **rolled back**: 12/12 steps as specified; afterwards 53 tasks, 218 events, 4 checklist items, 0 smoke rows.
- Security advisors: only +1 INFO (`Task_comment_states`, by design); no new WARN.

### RPC PGRST202 reports — root causes
- `tasks_employee_access`: defined by `202611190006`, which is not on TEST → PostgREST correctly reports it missing.
  The admin panel re-probed it on every tab switch and refresh.
- `auth_email_access`: defined by `202610070001`, intentionally not on UAT (D-68). The legacy `EmailInvite` queried it
  **once per employee card** (N requests per screen) on both employee screens whenever the Plan 2 function was absent.
- Empty `Authorization: Bearer`: supabase-js 2.116 sends the user JWT, or the key when there is no session, and never
  an empty bearer for REST — the captured value is a redacted copy or a request without a session. Both functions are
  `authenticated`-only by design (anon revoked); the lookup now runs only with a session.
- Fix (frontend, working tree): `src/auth/accessSource.js` — one lookup per screen load, Plan 2 → legacy → none; a
  function reported missing is not requested again until reload; concurrent loads share one request; legacy probed only
  for owner / administrator viewers; other errors keep the invitation form (backend stays the gate). `EmailInvite`
  receives its row; `AdminScreen` / `EmployeesScreen` use the loader. No database change, no grant change.

### UI/UX
- New DOM layout audit (`tests/browser/layout-audit.js`, no screenshots) at 375 / 768 / 1280 / 1920: task list,
  task details, trash, recurring list, admin employees table + edit dialog.
- Found and fixed: the trash table pushed the whole page sideways at every width ≤ 1280 (page 1219 px wide at 375,
  1467 px at 1280) → wrapped in the standard `.tk-table-wrap` scroll region like the task tree and recurring list.

### Tests (local)
- Unit / DB 276/276 (+6 access-source); browser 282 passed, 6 skipped (pre-existing `tasks-workspace` Schedule /
  Reports), 0 failed (+17: 12 responsive + 4 admin responsive + 1 access-not-installed); lint clean; `build:uat` OK;
  no screenshot file changed.

### Still blocked (unchanged): 002 → 003 → 004 → legacy dry run / conversion → 006 → 007 → 005 → 008 → Test1/Test2 →
Edge Functions. Needs a verified TEST backup (DB password + service key, or a Supabase CLI login) and a client that can
answer the Supabase MCP confirmation (or the CLI / Dashboard SQL editor).

## 2026-11-21 — session 8 (RPC 404s, backup via the owner's Supabase CLI login, full TEST deployment)

### Why the browser still showed both 404s
- The TEST app the owner uses is the local Vite dev server (127.0.0.1:5173, `.env` → TEST); the branch was never pushed,
  so no Vercel build contains this work. The dev server already served the session-7 fix, but that fix still probed
  each function once per page load: `tasks_employee_access` (missing until 006) → `auth_email_access` (never on UAT).
- Fix: `legacyInvitationsPossible()` in `src/auth/accessSource.js` — on the TEST project `auth_email_access` is never
  requested (D-68/D-70); the admin lookup depends only on that boolean (one request per load); an explicit notice is
  shown when no access backend is installed. `tasks_employee_access` is the required Plan 2 function → fixed by
  applying 006. No schema-cache reload was needed (TEST's `pgrst_ddl_watch` event trigger reloads PostgREST).
- `Authorization: Bearer` (empty): supabase-js 2.116 never sends an empty bearer to REST (user JWT, else the key); with
  no session the app sends no Supabase request at all (verified in a fresh browser). Live runs below: every request
  carried the user JWT.

### Backup (owner ran `npx supabase login`)
- Credentials from the CLI only, in memory: temporary `cli_login_postgres` login (the CLI's `db dump` mechanism,
  `SET ROLE postgres`) + the TEST service key (`projects api-keys --project-ref meuzkduxttjcuiynsnaa`).
- Backup tool extended: `PLAN2_BACKUP_DB_ROLE`, password via PGPASSWORD (never argv), scrubbed errors, catalog
  comparison independent of PG version (NOT NULL constraints) and collation. **Incident:** the first attempt failed and
  the old error path echoed the psql command line incl. the temporary login-role password into the agent transcript;
  the CLI re-initialised the role (new password) on every following call, so the exposed one is void. Fixed + tested.
- **Verified recovery point:** `backups/test/plan2/20261121-131315-UTC` — `--verify` OK (13 files), restore into a
  disposable PostgreSQL 18 cluster: 60 tables, no row-count or catalog mismatch; dump 2.6 MB / 1 648 entries;
  Storage 9 objects / 3 507 804 B with SHA-256; service key checked (ref TEST, accepted by the TEST API). Earlier
  attempts renamed `*.INCOMPLETE` / `*.FAILED-RESTORE-CHECK`.

### Migrations (CLI login → psql, SET ROLE postgres; exact catalog fingerprint gate before and after each)
| Step | Project | Before | After | History |
|---|---|---|---|---|
| 202611190002_work_trash | meuzkduxttjcuiynsnaa | «after 001» ✓ | = repository ✓ | 20261121131518 |
| 202611190003_work_recurring | same | ✓ | ✓ | 20261121131530 |
| 202611190004_work_recurring_legacy | same | ✓ | ✓ | 20261121131535 |
| 202611190006_employee_access | same | ✓ | ✓ | 20261121131545 |
| 202611190007_work_recurring_files | same | ✓ | ✓ | 20261121131550 |
| legacy conversion #2, #3 (owner, `recurring_legacy_migrate`) | same | dry run = Stage-0 inventory exactly | templates 1, 2; #82/#96 kept + linked; instances #2 15.12; #3 30.11, 1.12, 2.12, 14–16.12 (17:00); no duplicates; re-run skipped both | — |
| 202611190005_work_recurring_legacy_off | same | «after 007» ✓ | ✓ | 20261121131648 |
| 202611190008_owner_hierarchy | same | ✓ | ✓ | 20261121131652 |

### Verification on TEST (rolled-back transactions unless stated)
- REST: `tasks_employee_access` anonymous → 401/42501 (found, refused); `auth_email_access` → 404 by design.
- Owner/administrator get `tasks_employee_access` rows; production worker `TASKS_DENIED`; no session refused.
- Owner ⊇ administrator (nothing missing), owner-only `access.admin.manage`, `access.owner.manage`; administrator
  demote/deactivate owner → `OWNER_ONLY`, self-promotion refused. D-56: the exact form payload saves, department
  effective today.
- Test1 (#17) / Test2 (#18) created + linked (operator script, committed): `crafter`, location 1, profile/actor/
  capabilities as specified; invitations: `INVALID_EMAIL`, `EMAIL_TAKEN`, worker `TASKS_DENIED`, administrator valid.
- Edge Functions (owner approved 4 CLI writes): secrets `TASKS_MAINTENANCE_SECRET` (random, not stored locally any
  more), `MAIL_TRANSPORT=sink`; `tasks-maintenance` + `employee-access` deployed (`--use-api`, JWT verification off as
  in config.toml). HTTPS: maintenance 405 / 401 / 401 / 200 (purge 0, recurring created 0, 2 templates);
  employee-access accept_check invalid, invite without / with fake session 401, foreign origin 403.
- Real browser on the owner's dev server (fresh context): no session → 0 Supabase requests; Test1 → modules
  «Заготівки», «Аудит», all 200, no access RPC; administrator (owner-approved, read-only, session revoked) → Work
  admin: `tasks_employee_access` 200 ×1, 11 access cells; production «Працівники»: 14 cards, 11 status labels,
  `tasks_employee_access` 200 ×1; `auth_email_access` 0; only host `meuzkduxttjcuiynsnaa.supabase.co`.
- Advisors: INFO 47 → 51 (4 new RPC-only tables), definer-executable 73 → 82 (the 9 Plan 2 RPCs), no new
  search-path warning.
- Data: employees 14, tasks 60, events 229, shifts 17, orders 19, Storage 9, org versions unchanged.

### Tests (local): unit/DB 279/279; browser 282 passed, 6 skipped (pre-existing), 0 failed; lint; build:uat.
### Open: pg_cron schedule for `tasks-maintenance` (generation window now ends 21.12); invitations can be sent only
from the https origin in `INVITATION_APP_URL` (not from localhost); SMTP; frontend not deployed to Vercel (owner uses
the dev server); PRODUCTION NOT ACCESSED.

## 2026-11-21 — session 9 (audit only; no TEST change, no deployment)

### Migration order audit (read-only)
- `supabase_migrations.schema_migrations` on TEST, in order: 20261121013106 `202610280001_shift_functions`,
  20261121013325 `202611190001_work_stage1` (both MCP `apply_migration`), 20261121131518 `…0002_work_trash`,
  …131530 `…0003_work_recurring`, …131535 `…0004_work_recurring_legacy`, …131545 `…0006_employee_access`,
  …131550 `…0007_work_recurring_files`, …131648 `…0005_work_recurring_legacy_off`, …131652 `…0008_owner_hierarchy`
  (CLI login, psql). Versions are apply timestamps, names are the repository files; nothing applied twice;
  `202610260001` not re-run; `202610070001`, `202610100001/2` absent by decision.
- Why 005 came after 006/007: its preflight refuses while any legacy template is unconverted
  (`LEGACY_NOT_MIGRATED`); the conversion needs 003 + 004 and was planned after 007 (template file triggers in place);
  008 requires 006's functions (`SCHEMA_DRIFT … missing` otherwise).
- Equivalence: real-PostgreSQL replay of the TEST order vs the strict filename order — columns, constraints, indexes,
  triggers, policies, grants, permissions identical; only the nesting of three pass-through argument validators differs
  (`task_validate_args`, `_20261119s4`, `_20261119s5`). Every step on TEST matched the TEST-order replay exactly.

### Exposed temporary password (session 8) — closed
- The leaked value (read from the local transcript by a script, never displayed) is rejected by TEST:
  «password authentication failed for user cli_login_postgres». The role's `VALID UNTIL` expired at 13:21:50 UTC, so no
  password can log in until the CLI re-initialises it. No copy in 1 119 scanned files (backups, docs, scripts, tests,
  src, scratchpad). Redaction tests 6/6. Remaining exposure: only the local session transcript (value void).

### Frontend deployment — blocked by owner decision
- TEST's configured web origins: `INVITATION_APP_URL` → `https://zagotowki-git-codex-shift-functions-cutter-sbla-b.vercel.app`
  (Vercel SSO protected), `APP_URL` → `https://zagotowki-git-feature-auth-sbla-b.vercel.app` (410 Gone); this branch's
  alias → 404 (never deployed). No Vercel login / project link on this machine.
- Owner chose: no deployment, no SSO bypass. Frontend at HEAD `a74da64` (= working tree) is verified only locally and
  on the dev server (session 8 real-browser runs). Any deployed TEST app needs `INVITATION_APP_URL` / `APP_URL` updated
  to its origin for invitations and PIN sign-in (secret change — excluded for now).

### Tests: unit/DB 279/279 (local databases only); browser 282 passed / 6 skipped (pre-existing) / 0 failed; lint; build:uat.

## Session 11 — 2026-11-21 — remediation of the session-10 audit (TEST `meuzkduxttjcuiynsnaa` only)

Owner instruction: implement all audit findings on TEST, no backup required for TEST changes, disposable records for
destructive checks, no production, no frontend deployment, no commits. Owner decision (question in this session):
**«Managers in canonical form»** — managers create production-role employees in their own location through the canonical
command. Every remote step checked the target first (CLI login host `db.meuzkduxttjcuiynsnaa.supabase.co`; MCP URL
`https://meuzkduxttjcuiynsnaa.supabase.co`). Production: not accessed.

### Database changes on TEST (exact list)
| UTC | Change | Evidence |
|---|---|---|
| 18:29 | migration `202611210001_plan2_remediation` (history version 20261121182913) | before = repository «after 008», after = repository «after 210001» (catalog fingerprint) |
| 18:29 | migration `202611210002_tasks_maintenance_schedule` (history 20261121182925) | fingerprint = repository «after 210002» |
| 18:31 | Vault secrets `tasks_maintenance_url`, `tasks_maintenance_secret` (new random value); Edge secret `TASKS_MAINTENANCE_SECRET` set to the same value | `scripts/tasks-maintenance-secret.mjs`: vault and edge digests = generated digest; value never printed |
| 18:32–18:33 | disposable records as «UAT Administrator» (#1, impersonated inside SQL transactions, no session): tasks D1 #109 (file in Storage, deletion op 1), D2 #110 (deleted + restored, op 2), D3 #111 (deleted, op 3), recurring template R1 #3 (daily from 22.12, count 1, 0 instances); ops 1 and 2 backdated by 31 days (task2.md §12 operator procedure, only these rows) | `maint-disposable` output; baseline of the 60 existing tasks saved |
| 18:32 | one disposable Storage object of a first attempt (rolled back by a script bug — missing `;` before `COMMIT`) removed through the Storage API | object count 0 |
| 18:34 | pg_net 0.20.4 installed, pg_cron job #2 `tasks-maintenance` `*/15 * * * *` → `SELECT app_private.tasks_maintenance_tick()` (runs as `postgres`); pg_net re-created in schema `extensions` before the first tick (no member object was in `public`) | `cron.job`, `pg_extension` |
| 18:46 | migration history: `202610260001`, `202611110001`, `202611120001`, `202611120002`, `202611140001` recorded (version = file prefix) | leave-one-out evidence below; `202610260002` not recorded |
| 18:49 | remediation checks in ONE transaction ending with `ROLLBACK` (task, file row, Storage row, employees — all rolled back) | after rollback: 0 check tasks / employees / objects, 14 employees |

### Trashed-task data (D-71) — verified on TEST (rolled back)
Task assigned to the manager (#2) with a registered file, deleted by the administrator (#1):
active → assignee reads metadata ✓, Storage select ✓, signed-URL visibility (RLS policy) 1, activity ✓; trashed →
assignee `TASKS_DENIED` / false / 0 / `TASKS_DENIED`, deleter ✓ ✓ 1 ✓; anon: permission denied (`tasks_file`,
`tasks_events`); restored → assignee ✓ ✓ 1 ✓. Purge → see scheduler (task, file row and Storage object gone).

### Employees (D-72) — verified on TEST (rolled back)
Administrator: no e-mail → `EMAIL_REQUIRED`; `'   '` → `EMAIL_REQUIRED`; `not-an-email` → `INVALID_EMAIL`; another
employee's address in upper case with a leading space → `EMAIL_TAKEN`; `auth_save_employee(NULL,…)` →
`EMPLOYEE_CREATE_CANONICAL`; valid address → created; edit of linked employee #3 without stored e-mail (`email:null`) →
saved (previously `EMAIL_LINKED_LOGIN`). Manager #2: crafter in location 1 → created; location 2 and office role →
«Manager zarządza…»; with `department_id` → `ORG_USE_VERSION` (TEST has organisation versions; without them the same
request gives `TASKS_DENIED` — refused either way, nothing created); `auth_save_employee(NULL,…)` →
`EMPLOYEE_CREATE_CANONICAL`. Su-chef #3 (no Work access) → `TASKS_DENIED`. No e-mail was invented for any existing
employee (9 of 11 active still without one — quality report, owner decision).

### Scheduler (D-73) — first automatic run on TEST
- 18:45:00 UTC (19:45 Warsaw, after 03:00, no run yet for 21.11): pg_cron tick → run #1 `requested` (cron, attempt 1);
  `cron.job_run_details` `succeeded`; pg_net request queue empty afterwards (header with the secret no longer stored).
- Edge answer (pg_net `_http_response` #1): HTTP 200, `purge {claimed 1, purged [{id 1, tasks 1, files 1}], failed []}`,
  `recurring {window 2026-11-21 … 2026-12-21, created 0, templates 3, skipped []}` — generation idempotent.
- 19:00:00 UTC next tick collected it: run #1 `succeeded`, HTTP 200, finished 19:00:00; the 18:45–19:00 ticks started
  nothing else (no overlap); cron log 2× `succeeded`.
- Data after the run: D1 #109 — task, events, file row and Storage object gone, op 1 `purged` (`{tasks 1, files 1}`);
  D2 #110 active, op 2 still `restored` although older than 30 days; D3 #111 still in the trash, op 3 `deleted`;
  R1 0 instances (starts 22.12); all 60 pre-existing tasks unchanged (id, version, updated_at, deleted_at compared with
  the baseline); totals 62 tasks, 2 files, 2 objects in `tasks-private` (= before the check).
- Pending (automatic, not yet observable): the 22.11 run at 03:00 Warsaw (02:00 UTC) must create exactly one instance
  of R1 (22.12). Check: `SELECT local_date,status,result->'recurring' FROM app_private.maintenance_runs ORDER BY id;`
  and `SELECT recurring_occurrence FROM public."Tasks" WHERE recurring_template_id=3;`

### Migration history (D-74)
Leave-one-out replays of the exact TEST chain (PostgreSQL 18, `scratchpad/history-loo.mjs`): without `202610260001`,
`202611120002` or `202611140001` the final catalog differs from TEST; without `202611110001` the chain fails at
`202611120001` (`task_notify` missing), without `202611120001` at `202611120002` (`SCHEMA_DRIFT`); without
`202610260002` the catalog is identical → not provable, not recorded. TEST checks: `Task_notifications` RLS on, no
client grants; `task_completion_guard`, three indexes, `task_notify` present; `task_result_command` carries the
`202611120001` / `202611120002` blocks; bucket `tasks-private` accepts `.doc` / `.xls`; `tasks_storage_select` executable
by `authenticated` only and used by the Storage policy `tasks_file_select`.

### SMTP (D-75) — blocked
No SMTP credentials (local or TEST secrets); `INVITATION_APP_URL` host → 302 to Vercel login, `APP_URL` host → 410.
Nothing configured; mail stays in the TEST sink.

### Tests
- `npm test`: **299/299** (279 before + 20 new: `plan2-remediation` 6, `plan2-maintenance-schedule` 6,
  `employee-create-form` 6, rollback tests for 210001/210002 2). TEST-shaped chain
  (`ZAG_SKIP_MIGRATIONS=202610070001,202610100001,202610100002`) Plan 2 suites 46/46.
- Regression confirmation: the 6 remediation tests fail without `202611210001` (all 6).
- Browser (mocked Supabase, port 5174): **286 passed / 6 skipped (pre-existing) / 0 failed**; new: production
  «Pracownicy» create flow (administrator, manager, refusal), show-closed reset on sign-out from the production module.
  Mocked browser tests prove UI flows and payloads only — not database authorisation or e-mail delivery.
- `npm run lint` clean; `npm run build:uat` OK. `npm run test:tasks:db` not run (needs Docker, not installed); its one
  legacy creation call was switched to the canonical command.
- Updated existing tests (no assertion weakened): employee creations now carry an e-mail; the manager admin-form check
  asserts the new rule; P-6 rollback test rolls back later migrations first; prod inventory blocks regenerated.
- Advisors (security) after the changes: INFO 51, definer-executable 82, search-path 1, leaked-password 1 — unchanged.

### Session 11 follow-up — remaining verification points (2026-11-21, 19:05–19:40 UTC)
- **RB-024 automatic generation: PENDING.** The 22.11 run (03:00 Warsaw = 02:00 UTC) has not happened yet. Expected:
  run for local date 2026-11-22 `trigger=cron`, HTTP 200, `recurring.created ≥ 1`, exactly one instance of template #3
  dated 2026-12-22, no duplicate (template, occurrence) anywhere, the 60 baseline tasks unchanged. Read-only check:
  `node scratchpad/live/rb024-verify.mjs` (writes `rb024-result.json`; started in the background to run at 02:20 UTC).
- **RB-028 single entry point:** the shared form had been rendered in two screens → corrected (D-76). 48/48 real TEST
  checks, rolled back (`docs/implementation/plan2-test-verification-2026-11-21.md` §1).
- **Signed URLs:** real Storage API run (§2 there): no new URL after deletion for the assignee (400), deleter 200; a URL
  issued before deletion stays valid until its 60 s expiry (200, then 400). Disposable task D4 #115 left in the trash.
- **Migration history:** CLI 3.2.0 list + push dry run + replay (§3 there, D-77): 202610260002 not recorded, harmless
  alone; interlock kept; manifest + guard added. 202610280001 rollback gap closed by a tested rollback file (D-78).
- **`npm run test:tasks:db`:** no Docker; run unmodified against a throwaway local PostgreSQL 18 through a
  `docker exec … psql` shim (scratchpad, English server messages). Result: **FAIL** at line 135 — `recurring_save` →
  `RECURRENCE_MOVED`, raised by `202611190005` (Plan 2 legacy-recurrence switch-off, earlier session); the script was
  last changed before Plan 2 and still exercises the removed path. Everything before that point passed, including the
  canonical employee creation this session switched it to. Not modified further (rewriting its assertions would weaken it).
- **Security advisors:** D-79.
- **Tests after the follow-up:** `npm test` 304/304; browser 286 passed / 6 skipped / 0 failed; lint clean; build:uat OK.

### 2026-11-21 20:03 UTC — Test2 unlinked from its Auth account (owner decision «Unlink Test2 once»)
- Symptom: Supabase Dashboard «Delete user» for the TEST Auth account of Test2 → «Database error deleting user».
- Cause: `public."Employees".auth_user_id` references `auth.users` with ON DELETE RESTRICT (by design — employees are
  deactivated, not deleted, У-018); employee #18 «Test2» was still linked. No PIN account, no Storage object referenced it.
- Change (TEST only, one transaction, guarded): `Employees.auth_user_id` of #18 set to NULL; access event
  `AUTH_UNLINKED` recorded (system actor). Schema unchanged; employee row, e-mail and history kept; #18 stays active
  but cannot sign in until re-invited. Remaining references to the Auth account: 0 → the Dashboard delete is unblocked.
- The Auth user itself was NOT deleted by the agent (owner's action in the Dashboard).

### 2026-11-21 ~20:20 UTC — address of the deleted Test2 login removed; e-mail errors shown at the field
- Owner request: «delete t1mmeblaze@gmail.com from all». The Auth user was already deleted by the owner. Read-only scan of
  every text / json column (public, app_private, auth, storage, net, cron, migrations): 5 rows. Removed in one guarded
  transaction (TEST only): `Employees.email` of #18 «Test2» set to NULL (employee kept — employees are never hard-deleted),
  consumed invitation token #2 deleted, the `email` key removed from operation `8ecd0049…` args; access event
  `EMAIL_REMOVED` recorded (no address in it). The address is free for a new employee.
- **Not removed:** append-only admin audit entry `Task_admin_events` #52 (`email_changed`, 2026-11-21 13:24) still contains
  the address. Redacting it requires switching off the append-only trigger; that step was refused by the agent's safety
  policy (protection of audit logs) and was not attempted another way. Owner decision needed (e.g. run the redaction
  manually in the SQL editor).
- Frontend: `EMAIL_TAKEN` / `INVALID_EMAIL` / `EMAIL_REQUIRED` / `EMAIL_LINKED_LOGIN` were shown only in the dialog's top
  alert (out of view while saving at the bottom). Now shown under the e-mail field (focused, `aria-invalid`), in the
  create form (administrator and manager) and the edit dialog; cleared when the address is edited. Browser test
  `organization.spec.js` «EMAIL_TAKEN is shown under the e-mail field» (administrator, manager; mocked server).
- Tests: `npm test` 304/304; browser 288 passed / 6 skipped / 0 failed; lint clean; build:uat OK. Not deployed.

### 2026-11-21 ~20:45 UTC — employee-access callable from the owner's local dev server (CORS)
- Symptom: `POST /functions/v1/employee-access` from `http://localhost:5173` blocked by CORS — the function allowed only
  the single origin of `INVITATION_APP_URL` (the SSO-protected Vercel preview).
- Change: `supabase/functions/_shared/employee-access-handler.js` — optional `ADDITIONAL_APP_ORIGINS` (comma-separated):
  the browser gets its own origin back only when listed; https anywhere, plain http only for localhost / 127.0.0.1 and
  never when `APP_ENV=production`; malformed entries ignored; without `INVITATION_APP_URL` the function stays closed;
  an invitation sent from an additional origin carries a link to that origin. Test
  «employee-access origins» (4/4 in the file).
- TEST: secret `ADDITIONAL_APP_ORIGINS=http://localhost:5173,http://127.0.0.1:5173` set (APP_ENV on TEST = `uat`, checked
  by digest); `employee-access` deployed. Live preflight: localhost:5173 / 127.0.0.1:5173 / Vercel origin → 204 with
  their own origin; localhost:3000, other sites → 403.
- Mail is still the TEST sink (no SMTP): the invitation link is stored in `app_private.mail_outbox`, not e-mailed.

### 2026-11-21 ~21:00 UTC — roles (TEST, on request)
- #9 «UAT Unlinked» (invited `t1mmeblaze@gmail.com`, invitation accepted → linked): already the minimum role `crafter`
  (production worker, location 1; 4 permissions: audit.access, production.access, production.work.today, worktime.self).
  Not changed.
- #14 «Назар» (the requester, matched by the linked e-mail): `administrator → owner` by operator UPDATE in a guarded
  transaction (the app path requires an existing owner as actor; #10 was not used as actor). Audit: `Task_admin_events`
  `role_changed` with actor #14. Owners now #10 and #14; #14 has 44 permissions incl. `access.owner.manage`, `tasks.admin`.

### 2026-11-21 20:47–22:30 UTC — final acceptance audit
- Decision: **CONDITIONALLY ACCEPTED ON TEST** — `docs/implementation/plan2-final-acceptance-2026-11-21.md`.
- TEST changes: migration `202611210003_recurring_propagate_version` (history 20261121205234, fingerprint exact);
  real-session API calls by owner #14 and administrator #1 (one no-op edit of #1 by the owner, audited). Nothing else.
- Local: `src/tasks/admin/AdminScreen.jsx` (edit dialog sends effective structure), `tests/tasks-database.mjs`
  (legacy recurrence contract → `RECURRENCE_MOVED` + recurring templates), `tests/organization-database.mjs`,
  `tests/tasks-processes-database.mjs`, `tests/browser/organization.spec.js`, `tests/plan2-remediation.test.mjs`,
  `tests/migration-push-guard.test.mjs`, manifest, production readiness document, generated prod inventory.
- Tests: `npm test` 307/307; browser 287 passed / 6 skipped / 1 intermittent (orders board width race, 9/9 isolated);
  lint clean; build:uat OK; `test:tasks:db` PASS 172; standalone DB scripts 8 PASS / 3 pre-existing FAIL.
- RB-024 automatic creation still PENDING (watcher `rb024-verify.mjs` scheduled for 02:20 UTC).

### 2026-11-22 12:08 UTC — RB-024 automatic creation verified (read-only)
- The overnight watcher had stopped at its first query (connection error after waiting; no result written); the same
  read-only check was re-run at 12:07 UTC.
- cron `tasks-maintenance` 02:00:00 UTC `succeeded` (+ 02:15 tick `succeeded`); pg_net request #2 → 200; run #2
  (local date 2026-11-22, trigger cron, attempt 1) `succeeded`: recurring window 22.11–22.12, created 1, templates 3,
  purge claimed 0. Task #116 = template #3, occurrence 2026-12-22, created 02:00:06 (`TASK_CREATED`,
  `reason=recurring_generated`, `automatic=true`); 0 duplicate occurrences on TEST; no manual run.
- Baseline: 59/60 unchanged; #105 reassigned by #14 at 20:38 UTC on 21.11 (user edit before the run).
- RB-024: PASS. Disposable records (#110, #111, #115, #116, template #3) are no longer needed for verification.

### 2026-11-23 20:05–22:30 UTC — independent audit + final acceptance audit (session 12)
- Target: TEST `meuzkduxttjcuiynsnaa` (MCP); CLI login expired → CLI scripts blocked; production not accessed.
- TEST changes: **none** (read-only queries, live HTTP refusals, one authorization probe in a transaction forced to roll
  back — counts identical, sequence values consumed only).
- Evidence: RB-024 automatic run re-verified (cron → HTTP 200 → Edge 200 → #116, no duplicate); scheduler config and
  isolation; 60-task baseline (53 unchanged, 7 owner edits); schema fingerprint = repository except the permuted
  validator wrapper names (TEST order 006 / 007 / 005) and the platform `rls_auto_enable`; 82/82 definer functions reviewed.
- Local changes (uncommitted): order-independent validator step in `supabase/rollback/plan2/202611190004…007_rollback.sql`
  + README (D-83); new tests `tests/plan2-rollback-test-order.test.mjs`, `tests/work-views-scope.test.mjs`; reports
  `docs/implementation/final-audit-2026-11-23.md`, `plan2-final-acceptance-2026-11-23.md`; dated updates of this log,
  the verification record, traceability matrix, test acceptance and production readiness.
- Tests: `npm test` 312/312; browser 291 passed / 6 skipped / 0 failed; `test:tasks:db` 172 PASS; standalone DB scripts
  8 PASS / 3 pre-existing FAIL (also failing on 319f396); lint clean; `build:uat` OK.
- Decision: **CONDITIONALLY ACCEPTED ON TEST** (open: real e-mail BLOCKED — SMTP, TEST app origin; deployed-frontend
  check PENDING; production NOT AUTHORIZED).

### 2026-11-23 ~22:20 UTC — invitation e-mail headers fixed; `employee-access` v11 deployed to TEST (owner request)
- Symptom: first real SMTP invitation (22:05 UTC, owner's mailbox, `transport: "smtp"`) arrived broken — cut subject,
  MIME source shown as the body. Cause: denomailer 1.6.0 encodes a non-ASCII subject with its body quoted-printable
  encoder (raw spaces, `=\r\n` soft breaks inside the header → header block ended early).
- Fix (`supabase/functions/_shared/employee-access-handler.js`): `encodeMailSubject` sends the subject as RFC 2047 base64
  encoded-words (whole characters, ≤ 72 chars per word, leading space so denomailer does not re-encode); `formatMailFrom`
  sets the sender name **«Zagotowki»** (owner decision; optional `SMTP_FROM_NAME` override). New test
  `tests/employee-access-mail.test.mjs` (4); `npm test` 316/316; lint clean.
- TEST: `employee-access` deployed (version 11, `verify_jwt=false` unchanged; target `meuzkduxttjcuiynsnaa` checked).
  Live smoke: localhost:5173 preflight 204, foreign origin 403, no session 401, malformed token 400. No secret,
  database or other function changed. Real delivery check: next «Надіслати повторно» from the admin panel.
