# Plan 2 remediation — real TEST verification record (2026-11-21)

Project **TEST `meuzkduxttjcuiynsnaa`** only (CLI-login host `db.meuzkduxttjcuiynsnaa.supabase.co` checked before every run). Production: not accessed.

## 1. Server rules — 48 checks in ONE transaction ending with ROLLBACK

Script: `scratchpad/live/remediation-check2.mjs` (session 11). Actors are set as JWT claims inside the transaction (`request.jwt.claims` + `SET LOCAL ROLE authenticated`): no sign-in link, no session, no e-mail. The owner (#10) is included because this verification asks for owner checks; it is a database-level identity inside a rolled-back transaction, not an owner login. One registered file uses a Storage **row** inserted inside the same transaction (no object was uploaded).

| #   | Actor / role             | Scenario                                                                                    | Expected                        | Actual                                                         | Result |
| --- | ------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------- | ------ |
| 1   | administrator            | administrator registers a file on a task assigned to the manager                            | `ok`                            | `ok:<file id>`                                                 | PASS   |
| 2   | manager (loc 1)          | active.assignee task: file metadata (tasks_file)                                            | `ok`                            | `ok:check.txt`                                                 | PASS   |
| 3   | manager (loc 1)          | active.assignee task: Storage read rule (tasks_storage_select)                              | `ok:true`                       | `ok:true`                                                      | PASS   |
| 4   | manager (loc 1)          | active.assignee task: object visible to the Storage policy (needed to issue a signed URL)   | `ok:1`                          | `ok:1`                                                         | PASS   |
| 5   | manager (loc 1)          | active.assignee task: activity (tasks_events)                                               | `ok`                            | `ok:2`                                                         | PASS   |
| 6   | manager (loc 1)          | trashed.assignee task: file metadata (tasks_file)                                           | `err:TASKS_DENIED`              | `err:TASKS_DENIED`                                             | PASS   |
| 7   | manager (loc 1)          | trashed.assignee task: Storage read rule (tasks_storage_select)                             | `ok:false`                      | `ok:false`                                                     | PASS   |
| 8   | manager (loc 1)          | trashed.assignee task: object visible to the Storage policy (needed to issue a signed URL)  | `ok:0`                          | `ok:0`                                                         | PASS   |
| 9   | manager (loc 1)          | trashed.assignee task: activity (tasks_events)                                              | `err:TASKS_DENIED`              | `err:TASKS_DENIED`                                             | PASS   |
| 10  | administrator            | trashed.deleter task: file metadata (tasks_file)                                            | `ok`                            | `ok:check.txt`                                                 | PASS   |
| 11  | administrator            | trashed.deleter task: Storage read rule (tasks_storage_select)                              | `ok:true`                       | `ok:true`                                                      | PASS   |
| 12  | administrator            | trashed.deleter task: object visible to the Storage policy (needed to issue a signed URL)   | `ok:1`                          | `ok:1`                                                         | PASS   |
| 13  | administrator            | trashed.deleter task: activity (tasks_events)                                               | `ok`                            | `ok:3`                                                         | PASS   |
| 14  | anon                     | anonymous: file metadata                                                                    | `err:permission denied`         | `err:permission denied for function tasks_file`                | PASS   |
| 15  | anon                     | anonymous: activity                                                                         | `err:permission denied`         | `err:permission denied for function tasks_events`              | PASS   |
| 16  | administrator            | administrator restores the task                                                             | `ok`                            | `ok:114`                                                       | PASS   |
| 17  | manager (loc 1)          | restored.assignee task: file metadata (tasks_file)                                          | `ok`                            | `ok:check.txt`                                                 | PASS   |
| 18  | manager (loc 1)          | restored.assignee task: Storage read rule (tasks_storage_select)                            | `ok:true`                       | `ok:true`                                                      | PASS   |
| 19  | manager (loc 1)          | restored.assignee task: object visible to the Storage policy (needed to issue a signed URL) | `ok:1`                          | `ok:1`                                                         | PASS   |
| 20  | manager (loc 1)          | restored.assignee task: activity (tasks_events)                                             | `ok`                            | `ok:4`                                                         | PASS   |
| 21  | owner                    | owner creates an administrator                                                              | `ok`                            | `ok:22`                                                        | PASS   |
| 22  | owner                    | owner creates an owner                                                                      | `ok`                            | `ok:23`                                                        | PASS   |
| 23  | owner                    | owner creates a crafter (location 1)                                                        | `ok`                            | `ok:24`                                                        | PASS   |
| 24  | owner                    | owner creates without e-mail                                                                | `err:EMAIL_REQUIRED`            | `err:EMAIL_REQUIRED`                                           | PASS   |
| 25  | owner                    | owner calls auth_save_employee(NULL,…) directly                                             | `err:EMPLOYEE_CREATE_CANONICAL` | `err:EMPLOYEE_CREATE_CANONICAL`                                | PASS   |
| 26  | administrator            | administrator: no e-mail                                                                    | `err:EMAIL_REQUIRED`            | `err:EMAIL_REQUIRED`                                           | PASS   |
| 27  | administrator            | administrator: e-mail of spaces                                                             | `err:EMAIL_REQUIRED`            | `err:EMAIL_REQUIRED`                                           | PASS   |
| 28  | administrator            | administrator: malformed e-mail                                                             | `err:INVALID_EMAIL`             | `err:INVALID_EMAIL`                                            | PASS   |
| 29  | administrator            | administrator: another employee’s address (upper case, leading space)                       | `err:EMAIL_TAKEN`               | `err:EMAIL_TAKEN`                                              | PASS   |
| 30  | administrator            | administrator calls auth_save_employee(NULL,…) directly                                     | `err:EMPLOYEE_CREATE_CANONICAL` | `err:EMPLOYEE_CREATE_CANONICAL`                                | PASS   |
| 31  | administrator            | administrator creates a specialist (valid e-mail, spaces trimmed)                           | `ok`                            | `ok:25`                                                        | PASS   |
| 32  | administrator            | administrator creates a crafter (location 1)                                                | `ok`                            | `ok:26`                                                        | PASS   |
| 33  | administrator            | administrator creates an administrator                                                      | `err:OWNER_ONLY`                | `err:OWNER_ONLY`                                               | PASS   |
| 34  | administrator            | administrator creates an owner                                                              | `err:OWNER_ONLY`                | `err:OWNER_ONLY`                                               | PASS   |
| 35  | administrator            | administrator edits linked employee #3 without stored e-mail (email:null)                   | `ok`                            | `ok:3`                                                         | PASS   |
| 36  | manager (loc 1)          | manager creates a crafter in own location                                                   | `ok`                            | `ok:27`                                                        | PASS   |
| 37  | manager (loc 1)          | manager creates a sushi-master in own location                                              | `ok`                            | `ok:28`                                                        | PASS   |
| 38  | manager (loc 1)          | manager: no e-mail                                                                          | `err:EMAIL_REQUIRED`            | `err:EMAIL_REQUIRED`                                           | PASS   |
| 39  | manager (loc 1)          | manager: crafter in location 2                                                              | `err:Manager zarządza`          | `err:Manager zarządza tylko employee i su-chef w swoim lokalu` | PASS   |
| 40  | manager (loc 1)          | manager: specialist                                                                         | `err:Manager zarządza`          | `err:Manager zarządza tylko employee i su-chef w swoim lokalu` | PASS   |
| 41  | manager (loc 1)          | manager: administrator                                                                      | `err:`                          | `err:OWNER_ONLY`                                               | PASS   |
| 42  | manager (loc 1)          | manager: with department_id                                                                 | `err:`                          | `err:ORG_USE_VERSION`                                          | PASS   |
| 43  | manager (loc 1)          | manager: edit through the canonical command (id given)                                      | `err:TASKS_DENIED`              | `err:TASKS_DENIED`                                             | PASS   |
| 44  | manager (loc 1)          | manager calls auth_save_employee(NULL,…) directly                                           | `err:EMPLOYEE_CREATE_CANONICAL` | `err:EMPLOYEE_CREATE_CANONICAL`                                | PASS   |
| 45  | manager (loc 1)          | manager edits #3 (su-chef, own location) in «Pracownicy» (auth_save_employee with id)       | `ok`                            | `ok:3`                                                         | PASS   |
| 46  | su-chef (no Work access) | su-chef (no employees.manage, no Work access)                                               | `err:TASKS_DENIED`              | `err:TASKS_DENIED`                                             | PASS   |
| 47  | anon                     | anonymous: tasks_command                                                                    | `err:permission denied`         | `err:permission denied for function tasks_command`             | PASS   |
| 48  | anon                     | anonymous: auth_save_employee                                                               | `err:permission denied`         | `err:permission denied for function auth_save_employee`        | PASS   |

**48 / 48 PASS.** Rollback confirmation — counts before → after the transaction: employees 14 → 14, tasks 62 → 62, Storage objects 9 → 9, last admin-audit id 59 → 59 (identical). Ids used inside the transaction (sequence values) are consumed; no row remains.

Notes: `err:` alone = any refusal accepted. Manager + `department_id` gives `ORG_USE_VERSION` on TEST because organisation versions exist (without versions the same request gives `TASKS_DENIED`); nothing is created either way. `auth_save_employee` is the only database function that inserts into `Employees` (catalog search on TEST); no Edge Function inserts employees (source review: `invite-employee` only links accounts through `auth_invite_command`, which is not installed on TEST).

## 2. Signed URLs around a deletion — real Storage API

Script: `scratchpad/live/signed-url-check.mjs`. Disposable task D4 #115 «[DISPOSABLE 2026-11-21 signed-URL check] D4»
assigned to the manager #2 with one real object (administrator's folder); sessions for #1 and #2 from one-time
server-side links (no e-mail), both revoked afterwards (HTTP 204). Never the owner.

| Step                                                 | Expected                            | Actual                  | Result        |
| ---------------------------------------------------- | ----------------------------------- | ----------------------- | ------------- |
| Manager signs a URL before deletion                  | 200                                 | 200 (download 200)      | PASS          |
| Administrator deletes the task                       | —                                   | op in trash             | —             |
| Manager signs a URL after deletion                   | refused                             | 400 `not_found`, no URL | PASS          |
| Deleting administrator signs after deletion          | 200                                 | 200                     | PASS          |
| URL issued before deletion, within its 60 s lifetime | still valid (documented limitation) | 200                     | as documented |
| Same URL after 60 s                                  | expired                             | 400                     | PASS          |

Limitation (not a fix): signed URLs are stateless; one issued before the deletion stays valid until it expires — 60 s
for downloads (`TaskAttachments`, `admin/Files`), 300 s for previews. No **new** URL is issued to an unauthorised user
after the deletion. D4 stays in the trash (disposable; purged automatically after 30 days with its object).

## 3. What a `supabase db push` would do on TEST (local PostgreSQL 18 replay of the exact TEST chain)

Script: `scratchpad/push-hazard.mjs`. CLI 3.2.0 lists 16 local migrations without a matching remote version and
11 remote-only rows (Plan 2 steps recorded under apply-time versions). Today a push refuses
(`DbPushMissingLocalError`, dry run 2026-11-21). If the remote-only rows were "repaired as reverted" (the CLI's own
suggestion), a push would apply, in order:

| Migration                                      | Alone on the TEST state                                                       | In the push sequence   |
| ---------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------- |
| 202610070001                                   | applies — **ends manager PIN login** (owner decision D-68: keep off)          | APPLIED                |
| 202610100001                                   | applies — production-only order ingest                                        | APPLIED                |
| 202610100002                                   | fails (needs 100001), rolled back                                             | APPLIED (after 100001) |
| 202610260002                                   | fails: `function "tasks_list" already exists`, rolled back, catalog unchanged | push stops here        |
| 202610280001, 202611190001…008, 202611210001/2 | each fails on an existing object, rolled back, catalog unchanged              | not reached            |

So 202610260002 cannot silently overwrite anything; the risk is the three migrations before it. Resolution: keep the
11 remote-only rows as the interlock, never `migration repair --status reverted` them, never `db push --include-all`;
`supabase/migration-status/meuzkduxttjcuiynsnaa.json` classifies every difference and `scripts/migration-push-guard.mjs`
fails on any unclassified one (live run 2026-11-21: 15 classified, 0 unclassified).

## 4. Final acceptance audit additions (22:00–22:30 UTC)

- **Real authenticated sessions** (server-side one-time links, no e-mail, no token printed, both revoked 204):
  owner #14 — profile `owner`, 44 capabilities incl. `access.owner.manage` and `tasks.admin`; admin directory 200;
  employee access 200; no-op edit of administrator #1 → 200; create without e-mail → 400 `EMAIL_REQUIRED`;
  `auth_save_employee(NULL,…)` → 403 `EMPLOYEE_CREATE_CANONICAL`. Administrator #1 — no-op edit of owner #14 → 403
  `OWNER_ONLY`; create an owner → 403 `OWNER_ONLY`. Employee #1 unchanged afterwards; employees 14.
- **Defect 1 (fixed, TEST):** `202611210003_recurring_propagate_version` — a no-op template save had bumped every future
  instance's version without a history entry (5 of 5 instances in the reproduction); now unchanged, checklist re-syncs
  recorded. Applied via the fingerprint-gated runner (before «after 210002», after «after 210003» exact), history
  20261121205234; manifest updated; guard 0 unclassified.
- **Defect 2 (fixed, frontend, local):** the Work admin edit dialog sent legacy department / manager; with organisation
  versions the server treated it as a move and reverted versioned moves. TEST employees exposed: #5, #7, #10, #11 (current
  department only in the versioned structure). Dialog now sends today's effective structure.
- **RB-022 on TEST:** legacy #2 → template #1, #3 → template #2 (21.11 13:16 UTC), tasks #82 / #96 kept (status, 4 events
  each), legacy rows inactive, 0 ordinary tasks with legacy recurrence, 0 duplicate occurrences.
- **Security posture:** 0 public tables without RLS; 0 definer functions without a fixed search_path; 0 anon-executable
  public functions; client table grants only SELECT on 5 production tables; buckets private.


## 5. Final acceptance re-verification (2026-11-23, 20:05–22:30 UTC)

TEST `meuzkduxttjcuiynsnaa` only (MCP pinned; CLI link and `.env` checked). The CLI login used on 21.11 has expired
(`AccessTokenRequiredError`), so the CLI scripts (`migration-push-guard`, `live/rb024-verify.mjs`, real-session runs) could
not run; every database check went through the MCP. No TEST change; production not accessed.

- **RB-024 (S):** cron run 67152 2026-11-22 02:00:00 UTC → maintenance run #2 (`cron`, HTTP 200, created 1) → Edge
  `POST 200` 02:00:07 → task #116 (template 3, 2026-12-22, 09:00 Warsaw, `automatic: true`); 0 duplicates; 23.11 run
  created 0. `rb024-verify.mjs` re-run: fails at connect (no CLI token), wrote nothing; 22.11 result preserved.
- **Scheduler:** Vault URL = TEST endpoint, secret ≥ 32 (booleans); live POST without / with wrong secret → 401;
  clients cannot read runs or execute maintenance functions; 53 of the 60 baseline tasks unchanged, 7 changed by the
  owner's manual actions only.
- **Authorization probe** (one transaction forced to roll back; counts identical before / after): manager creates a
  crafter in its own location; refused for director, administrator, other / no location, no e-mail; specialist refused;
  `EMAIL_TAKEN` (case + spaces), `INVALID_EMAIL`, `EMPLOYEE_CREATE_CANONICAL`; inactive employee refused on every RPC;
  production-only crafter `TASKS_DENIED`; anon `permission denied`; manager cannot delete a foreign task, administrator
  can — **16/16**.
- **Live HTTP refusals (9/9):** employee-access 401 `SESSION_REQUIRED` / 403 `ORIGIN`; REST `app_private` → 406
  `PGRST106` (schema not exposed); anon REST on `tasks_command`, `Tasks`, `Employees` → 401.
- **Views:** У-002 (`reports` = direct reports from `org_assignments(today)`, not recursive) and У-001 (process owner,
  only over readable tasks) read on TEST and covered by the new `tests/work-views-scope.test.mjs`.
- **Defect fixed (local, not executed on TEST):** TEST's application order (006, 007 before 005) made the 004–007
  rollbacks unsafe step by step (005's guard silently lost after 007 / 006; validator calling a missing function after
  005). Rollbacks are now order-independent; `tests/plan2-rollback-test-order.test.mjs` (fails before, passes after).
- Decision: **CONDITIONALLY ACCEPTED ON TEST** — `plan2-final-acceptance-2026-11-23.md`.
