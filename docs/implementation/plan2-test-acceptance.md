# Plan 2 — test acceptance report (task2.md §12)

Date: 2026-11-19. **Local** = the real migration SQL on a disposable PGlite copy of the whole chain (`npm test`) and/or
the real UI with every Supabase call mocked (Playwright, port 5174). **TEST** = the Supabase project
`meuzkduxttjcuiynsnaa`. Nothing was executed on TEST (MCP not authenticated, no credentials, no verified backup — see
`plan2-audit-matrix.md` §0), so no requirement was «Passed on TEST» before 2026-11-21. Since then `202611190001` is on TEST and stage 1 (РБ-015/016/017/018/019/021/026) is verified there at database/API level — see `plan2-traceability-matrix.md`; UI on TEST is not yet verified. «Passed locally» is not test acceptance.

Commands: `npm test` (Node unit + DB), `npx playwright test` (from a scratch config on port 5174), `npx oxlint`,
`npx vite build --mode uat`. Final numbers: see §4.

## 1. Mandatory scenarios

| # | Scenario (task2.md §12) | Evidence (test) | Local | TEST |
|---|---|---|---|---|
| 1 | Add, rename, delete, reorder a checklist item; reload; changes persist and appear in Activity | `plan2-stage1.test.mjs` «РБ-015 checklist …», `plan2-stage1.spec.js` «РБ-015 checklist: inline rename …» | Passed | Blocked |
| 2 | Open a task: Activity collapsed, comments visible | `plan2-stage1.spec.js` «РБ-016 + РБ-021», `tasks-shell.spec.js` «task workspace …» | Passed | Blocked |
| 3 | Author edits own comment → «(змінено)»; another user cannot edit/delete (API too); director deletes | `plan2-stage1.test.mjs` «РБ-016 … РБ-021 …» (direct `tasks_command` attempts), spec «РБ-016 + РБ-021» | Passed | Blocked |
| 4 | Closed tasks hidden by default in every mode; «Показати закриті» shows them in place | `plan2-stage1.test.mjs` «РБ-017/РБ-018/РБ-019», spec «РБ-017/РБ-018» | Passed | Blocked |
| 5 | 2 statuses + 2 priorities → exactly the matching set with the U-004 chain | same DB test (exact rows, match flags, chain, no duplicates) | Passed | Blocked |
| 6 | My / Relevant / All counters aligned, 1- and 3-digit, narrow screen | spec «РБ-019 counters … 375 / 1440»; DB: counter = matching rows | Passed | Blocked |
| 7 | Backlog task without deadline and assignee; Backlog subtask blocks the parent | `plan2-stage1.test.mjs` «РБ-026 Backlog», spec «РБ-026» | Passed | Blocked |
| 8 | Not author/director/admin: no Delete, API refuses | `plan2-trash.test.mjs` «РБ-020 rights», spec «delete is offered only …» | Passed | Blocked |
| 9 | Delete a task with 3 levels: exact count; all gone from lists and counters | `plan2-trash.test.mjs` «РБ-020 cascade», spec «delete: confirmation shows the exact server count» | Passed | Blocked |
| 10 | Restore from trash: hierarchy, comments, attachments, history intact | `plan2-trash.test.mjs` «trash and restore», «restore: still-deleted parent …» | Passed | Blocked |
| 11 | A task deleted >30 days ago (set manually) is purged with its files by the job | `plan2-trash.test.mjs` «purge after 30 days», `maintenance-handler.test.mjs` (Storage outage + retry) | Passed | Blocked (needs deployed `tasks-maintenance` + schedule) |
| 12 | Ordinary form has no recurrence; all legacy repeating tasks appear in Recurring tasks with the same rules | `tasks.spec.js` «simplified task defaults …», `plan2-legacy.test.mjs` (inventory, dry run = execution, exact dates) | Passed | Blocked (owner review of the inventory first) |
| 13 | «Daily із керівником» Mon–Fri 11:00 → every weekday for a month, no weekends | `plan2-recurring.test.mjs` example 1 (23 instances, 10:00Z = 11:00 CET) | Passed | Blocked |
| 14 | «Місячна перевірка» first Monday → one open instance; next after completion | example 2 (П-3, early completion → next only in window) | Passed | Blocked |
| 15 | Quarterly one-to-one 2 months away absent, 3 weeks away present | example 3 | Passed | Blocked |
| 16 | Grouping parent + two children → only children, linked «↑ group» | example 3, spec «instances carry ↻ and ↑ group» | Passed | Blocked |
| 17 | Saving a tree without any rule is refused with an explanation | «У-020 and Backlog» (`RECURRING_TREE_WITHOUT_RULE`, Ukrainian message in `client.js`) | Passed | Blocked |
| 18 | Deactivate → future instances disappear, completed stay; activate → from today | «РБ-025 / У-014» (all list modes, no backfill, manual child stays off) | Passed | Blocked |
| 19 | Change template assignee → only future unedited instances change | «У-013 …» (completed and hand-edited instances untouched, no notifications) | Passed | Blocked |
| 20 | Repeated generation creates no duplicates | example 1, «РБ-024 idempotency» (unique index, two runs in one transaction, retried operation id) | Passed | Blocked |
| 21 | Create button: Ordinary by default; switch to Recurring / Process keeps the title | spec «РБ-027 …» (2 tests) | Passed | Blocked |
| 22 | Create employee → e-mail → set password → login by e-mail; employee in the manager's team | `employee-access-handler.test.mjs` (full flow, team task), spec «invitation link …» | Passed (mail = capture sink) | **Blocked: SMTP not supplied** |
| 23 | Second employee with the same e-mail (other case) refused | `plan2-employees.test.mjs` «e-mail …» (form + DB race) | Passed | Blocked |
| 24 | Password recovery works; expired link refused | existing Supabase recovery flow (`password-recovery.test.mjs`, `auth.spec.js`); invitation expiry: handler + DB tests | Passed (recovery is Supabase-hosted) | Blocked (needs SMTP for e-mail) |
| 25 | Deactivated employee cannot log in; tasks and history kept | `plan2-employees.test.mjs` «У-018 …» (old session refused at once), handler «deactivation bans the login» | Passed | Blocked |
| 26 | All previous-specification scenarios pass except superseded ones | full unit + browser suites (§4); superseded assertions rewritten, not removed | Passed | Blocked |
| 27 | Other modules still work | full browser suite (Orders, Production, Audit, Worktime, Access, Organization, Auth) | Passed | Blocked |
| 28 | Test-server smoke test | — | Not run | Blocked |
| 29 | Production checklist prepared, not executed | `plan2-production-readiness.md` | Prepared | NOT EXECUTED |

## 2. Additional security checks (plan2 §9.3)

Direct calls as unauthorized users are refused for: checklist edit (`TASKS_DENIED`), comment edit/delete, delete /
restore / trash listing / delete preview, template create/edit/delete/activate, legacy inventory/migration, employee
access/deactivation/quality report, purge and generation RPCs (`permission denied` for `authenticated`). Forged keys
(`deleted_by_employee_id`, `task_author`, foreign `item_id`/`comment_id`) are refused. NULL-assignee hardening:
unassigned Backlog tasks cannot be read, toggled, attached to or edited by outsiders (found and fixed during Stage 1).
Soft-deleted tasks: hidden from lists, search, counters, notifications, parent progress and commands; details show only
«Завдання видалено» to non-trash viewers; files stay until purge. Invitation tokens are stored only as SHA-256 hashes,
single use, 72 h, revoked by resend/deactivation. Jobs use the service role only and are concurrency-safe
(SKIP LOCKED leases, unique occurrence index, advisory locks). RLS stays enabled with no client grants on every new
table. Not verified: real Supabase RLS/grants on TEST, Auth ban behaviour, SMTP/TLS, Storage API deletion.

## 3. Known limitations (verified)

- Template attachments (D-63, migration 202611190007) are offered to instances read-only by reference, not copied.
- Login brute-force protection relies on Supabase Auth rate limits (dashboard setting, not verifiable here).
- ~~Owner role (P-6) has no task-deletion / comment-moderation right until the owner decides.~~ Superseded: owner
  decision D-66 (OWNER > ADMINISTRATOR); on TEST `tasks.delete.any` and `tasks.comments.moderate` = owner,
  administrator, director (verified 2026-11-23).

## 4. Test runs (final, local)

2026-11-20, on the final working tree:

| Check | Command | Result |
|---|---|---|
| Unit + database (PGlite, whole migration chain incl. 202611190001…007 and every rollback) | `node --test --test-timeout=300000 tests/*.test.mjs` | 249 / 249 passed |
| Browser (all modules, mocked Supabase, port 5174) | `npx playwright test` (scratch config) | 265 passed, 6 skipped (Reports/Schedule, У-006, pre-existing), 0 failed |
| Lint | `npx oxlint` | 0 warnings |
| Build | `npx vite build --mode uat` | OK |
| TEST project acceptance | — | **Not run** (blocked, see `plan2-audit-matrix.md` §0) |

## 5. Status on TEST — final acceptance audit 2026-11-23

Full matrix and evidence: `docs/implementation/plan2-final-acceptance-2026-11-23.md`. The «TEST» column of §1 above is
historical (2026-11-19). Current state per scenario: 1–21, 23, 25 — **Passed** (server rules on TEST: rolled-back
command runs 21.11 and 23.11, real scheduled runs 21.–23.11; UI on the local build with a mocked API — the frontend is
not deployed, owner decision); 11 — **Passed on TEST by the automatic job** (run 21.11 18:45 UTC purged the 31-day
disposable deletion with its Storage object); 20 — **Passed** (real cron run 22.11 created exactly one instance, #116;
the 23.11 run created none; 0 duplicate pairs); 22 and 24 — **Blocked** (real e-mail: SMTP not proven, no reachable
TEST app origin; invitation flow verified through the TEST sink 21.11); 26–27 — **Passed locally** (unit 312/312,
browser 291 passed / 6 skipped / 0 failed, `test:tasks:db` 172; 3 pre-existing standalone DB-script failures, see the
report §H); 28 — **Pending** (needs a deployed TEST frontend); 29 — prepared, **NOT EXECUTED**.

Test runs 2026-11-23: `npm test` 312/312 (PGlite + native PostgreSQL 18); browser 291 / 0 / 6 (mocked);
`npm run test:tasks:db` 172 checks PASS (docker-exec shim → native PostgreSQL 18, not the Docker harness);
`npx oxlint` clean; `npm run build:uat` OK.
