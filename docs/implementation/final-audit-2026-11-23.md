# Final independent audit: Zagotowki Work module (Task 1 + Task 2)

> **Revision 2 (2026-11-23, from 21:03 UTC)** — the same audit request re-run after the acceptance session
> (`plan2-final-acceptance-2026-11-23.md`). What changed since revision 1:
> - **Working tree:** the owner has **staged** every change (17 entries, nothing committed). They include the
>   acceptance-session work: order-independent rollbacks 004–007 + README (D-83), `tests/plan2-rollback-test-order.test.mjs`,
>   `tests/work-views-scope.test.mjs`, dated updates of the Plan 2 documents. These are now part of what the developer reviews.
> - **Fixed since revision 1 (local, staged):** the rollback-order hazard (§F, §G); У-001 / У-002 test gaps. Verified:
>   `app_private` is not exposed over REST (406 `PGRST106`).
> - **New email evidence:** a real password-reset email on 22.11 14:54 UTC went through **Supabase's built-in mailer**
>   (sent → link used 9 s later → reuse refused). The owner's newly configured SMTP has not produced any logged send yet,
>   and its settings are not readable with the available tools (CLI token missing; no MCP tool for Auth settings or
>   Edge secrets). Invitation mail is still the TEST sink. The preview used on 22.11 now returns 410.
> - **Observed (not caused) at 21:04:55 UTC:** a Dashboard deletion of a linked Auth user was refused by the
>   `Employees_auth_user_id_fkey` RESTRICT rule (HTTP 500); nothing changed.
> - **Tests re-run:** `npm test` 312/312; browser 291 / 0 / 6; lint clean; `build:uat` OK; DB scripts 9 PASS / 3
>   pre-existing FAIL (unchanged). TEST: no change; advisors and migration history unchanged.
> - **Own documentation error found:** the session-12 timestamps «20:05–22:30 UTC» written into the execution log and
>   the verification record §5 are wrong (the session ended ≈ 21:00 UTC) — listed in §I.1, not edited (files are staged).
> - **Decision unchanged:** CONDITIONALLY ACCEPTED FOR CODE REVIEW.

**Audit date:** 2026-11-23. Revision 1 from 20:05 UTC; **revision 2 (this version) from 21:03 UTC** — same audit request,
re-run after the acceptance session (see «Revision 2» below).
**Branch:** `feature/TASK2-claude-implementation` @ `ff354c3`.
**Environment:** Supabase TEST `meuzkduxttjcuiynsnaa`, verified three ways: `.mcp.json`, `get_project_url`, and the CLI `linked-project.json` ("Zagotowki - UAT").
**Sources:** `task1.md`, `task2.md`, `plan.md`, `plan2.md`, all read in full. Earlier audit documents were used only as an index to locate evidence; every PASS below rests on evidence gathered or re-run today.

**Restrictions kept:**
- **No deployment or production access:** nothing was deployed, and Production was never accessed.
- **No migrations or history repair:** no migration was applied and no migration history was repaired.
- **No backup:** none created.
- **Git:** no commit, push, reset, checkout or stash.
- **No database writes**, with one exception: a read-and-verify authorization probe ran inside a transaction that was forced to roll back. Rollback was confirmed; the only lasting trace is advanced sequence counters (§G.6).
- **Email:** none sent (§E).

### Evidence legend

| Code | Meaning |
|---|---|
| **S** | A real **scheduled** execution on TEST (pg_cron → pg_net → Edge Function → database), observed in TEST history. |
| **T** | Observed **today on the real TEST** database, read-only or inside a rolled-back transaction. |
| **T\*** | TEST evidence recorded by the 21.11 sessions (execution log / verification record) and **not** re-executed today. |
| **L** | Local automated test **re-run today** on the repository migration chain: PGlite, or native PostgreSQL 18 throwaway clusters. Today's catalog fingerprint shows that the TEST function bodies, columns, indexes, policies, triggers and client grants equal the TEST-shaped local replay (§G.3). L results therefore exercise the same server code as TEST, but not TEST's data. |
| **M** | Playwright browser test **re-run today** against the local Vite build with a **mocked** Supabase API. It proves UI behaviour only, not server behaviour. |
| **D** | Verified in a **deployed** frontend: **none** (the frontend is deliberately not deployed). |

### Status rule used

- **PASS:** the requirement's authoritative layer is verified. Server rules need L≡T, T or S evidence; any UI part needs M evidence. "Deployed" verification is still listed in §J where it applies.
- **PARTIAL:** pure UI requirements verified only with M (deployment pending), or requirements with a real open gap.
- **FAIL / NOT VERIFIED / BLOCKED / OUT OF SCOPE:** as defined in the audit request. FAIL is reserved for a concrete defect or failing test.

---

## A. Executive summary

**Is the project compliant with all original requirements and approved clarifications? No, not completely.**

- **What does comply:**
  - The functional scope of Task 1 (РБ-001–РБ-014) and Task 2 (РБ-015–РБ-028) is implemented in the repository and on TEST.
  - The server-side rules are verified.
  - The automatic scheduler worked in reality.
- **What keeps it from full compliance:**
  1. **РБ-028 email:** the **invitation** email does **not** work end to end: the last invitation went to the TEST sink, and no publicly reachable TEST app origin exists for its links. **Password-reset** email **did** work once (22.11 14:54 UTC: sent, link used 9 s later, reuse refused), but through **Supabase's built-in mailer**, not the owner's SMTP. The newly configured SMTP has not sent any message the logs can show, so it is not verified.
  2. **Frontend not deployed:** UI behaviour is proven only locally (mocked API), by owner decision.
  3. **РБ-029 production:** out of scope; not authorised.
  4. **Smaller gaps** remain (§I).

| Area | Status | One-line reason |
|---|---|---|
| **Task 1** (РБ-001–014, У-001–007) | **Implemented; server rules PASS; UI PARTIAL (not deployed)** | 3 items superseded by Task 2 (РБ-005, the РБ-010 «Завершені» view, the РБ-011 policy); У-001 (process owner) and У-002 (direct reports only) are now covered by `tests/work-views-scope.test.mjs` (staged). |
| **Task 2** (РБ-015–029, У-008–020, П-1–6) | **Implemented except email delivery; РБ-029 out of scope** | РБ-024 **PASS (S)**: the real 22.11 03:00 Warsaw run created exactly one instance (#116). The РБ-028 core rules PASS (T today); its email part is BLOCKED. |
| **plan.md / plan2.md** | **Largely followed; PARTIAL** | Deliverables exist. Gaps: no performance tests, no backup recorded after 202611210001–3, Stage 4's SMTP gate is open. The rollback-order hazard is **fixed locally and tested** (staged, awaiting review; not executed on TEST). |
| **Database / backend** | **PASS with findings** | Migration history is classified 16/16 with 0 unknown entries. The schema matches the repository. All 236 SECURITY DEFINER functions have a fixed search_path; none is callable by anon. All 82 callable by `authenticated` were reviewed and are gated. |
| **Frontend** | **Verified locally only** | Lint is clean, the `build:uat` build passes, and browser tests are 291 passed / 0 failed / 6 skipped (mocked). Nothing was verified in a deployed frontend. |
| **SMTP / email** | **PARTIAL / BLOCKED** | Reset email worked on 22.11 via Supabase's **built-in** mailer. The owner's SMTP configuration is not readable with the available tools and no message sent through it appears in the logs. Invitations still use the TEST sink. No test message was sent by the audit (no named recipient; both send paths create persistent records). Links: no reachable TEST origin (the 22.11 preview now returns 410). |
| **Security** | **No critical or high finding**; 2 medium open, several low (§F) | Leaked-password protection is still off. `set_updated_at` still has a mutable search_path. Signed URLs stay valid ≤ 300 s after deletion. The rollback-order hazard is fixed locally; `app_private` is confirmed not exposed over REST. |
| **Tests** | **Mostly green; 3 failing DB scripts (pre-existing)** | Unit 312/312. Browser 291/0/6. Local DB scripts 9/12 pass, including `test:tasks:db` (172 checks). manager-email, production-release and worktime fail identically on the pre-Plan-2 commit 319f396; root cause unresolved. |
| **Code-review readiness** | **CONDITIONALLY ACCEPTED FOR CODE REVIEW** (§J) | No blocker for a code review. The conditions listed in §I must be met before deployment. |

---
## B. Requirements compliance matrix

Note on `task1.md`: every line of the file is struck through (`~~…~~`). This audit treats it as the accepted baseline, as `task2.md` §13 describes it ("already implemented and accepted"). It is not treated as withdrawn. `plan2.md` refers to `task.md`; the repository file is `task1.md` (a naming discrepancy only).

Abbreviations used in the tables:
- `TC` = `public.tasks_command`.
- `WH` = `tests/work-hierarchy.test.mjs`.
- `WF` = `tests/work-finalize.test.mjs`.
- `S1`, `TR`, `RC`, `REM`, `EMP` = `tests/plan2-stage1`, `-trash`, `-recurring`, `-remediation`, `-employees` (`.test.mjs`).
- `sh` = `tests/browser/tasks-shell.spec.js`.

### B.1 task1.md (РБ-001–РБ-014, У-001–У-007, §1, §8, §10)

| ID | Source | Original requirement | Approved clarification | Implementation | Evidence | Test result | Status | Gap | Next action |
|---|---|---|---|---|---|---|---|---|---|
| T1-§1 | task1 §1 | Update the existing module; reuse; no duplication; keep business logic; no deletion without analysis; staged | — | Existing `src/tasks/*` and RPC layer extended; Reports/Schedule code kept (`screens/ReportsScreen`, `ScheduleScreen`) | Repo structure, git history, decisions D-1…D-82 | — | PASS | — | — |
| РБ-001 | task1 §2 | One compact header: language, «Робота», user name, settings, modules, logout, bell slot, responsive | Admin panel moved into the account menu (D-80, owner 22.11) | `src/tasks/shell/WorkHeader.jsx` | M `sh`, `plan2-responsive.spec.js` (375–1440) | M PASS | PARTIAL | Not verified on a deployed frontend | Verify after TEST deployment |
| РБ-002 | task1 §2 | Hide Reports/Schedule, disable routes, Admin panel in header/settings, 4 sections, separate Create | У-006; RB-027 adds the type selector; «Періодичні» added (RB-023) | `shell/navigation.js` (`disabledScreens`, `resolveScreen`); code and tables kept | M `sh`, `tasks-admin.spec.js`; L `work-ui.test.mjs`; 6 browser specs for Reports/Schedule are `test.skip` (sections hidden) | L/M PASS | PARTIAL | Deployed check pending; route disabling is client-side by design (SPA) | Post-deploy check |
| РБ-003 | task1 §2 | Compact sidebar, icons + labels, active state, Create button, mobile | — | `shell/WorkSidebar.jsx` | M `sh`, `plan2-responsive` | M PASS | PARTIAL | Deployed check pending | Post-deploy |
| РБ-004 | task1 §3 | Unlimited subtasks, title-only quick create, ordinary defaults, `parent_task_id`, no cycles or self-parent | plan §4.3: no copying of parent fields | `TC create`, `app_private.task_tree_guard`, `task_hierarchy_command` | L `WH` «unlimited nesting, quick create defaults, self/cycle protection»; L `WF` five levels; M quick-create | L PASS | PASS | Concurrent re-parent race not separately evidenced | Optional concurrency test |
| РБ-005 | task1 §3 | Compact recurrence control on ordinary tasks; keep logic | **Changed by РБ-022**: recurrence leaves ordinary tasks; component reused in templates | `TasksRecurrenceRuleControl.jsx` used by `RecurringScreen` | L `recurring-rule.test.mjs`; M `plan2-recurring.spec.js` | PASS | OUT OF SCOPE (superseded) | — | — |
| РБ-006 | task1 §3 | Wider, compact create form; keep fields and validation | — | `TaskCreateDialog` (+ type selector, РБ-027) | M `tasks.spec.js`, `tasks-workspace.spec.js`; server validation L | M PASS | PARTIAL | Deployed check pending | Post-deploy |
| РБ-008 | task1 §3 | Editable parent; clear to root; keep children; no cycles | Drag-and-drop not required | `set_parent` path in `task_hierarchy_command`; parent picker `tasks_parent_candidates` | L `WH`, `WF` («reparenting»); M details | L PASS | PASS | Concurrency not evidenced (see РБ-004) | — |
| РБ-012 | task1 §3 | Redesigned details view and edit, ClickUp-like, subtasks / activity / attachments, no jumps | D-80 UI refinement | `TaskDetailsDialog.jsx` and sections | M `sh`, `tasks-workspace.spec.js`, layout audits | M PASS | PARTIAL | Deployed check pending | Post-deploy |
| РБ-014 | task1 §3 | Edit description; attachments (image/PDF/Word/Excel, several, metadata, open/download, delete per rights, preview, activity); type/size checks, secure storage | — | `file_register` / `file_remove` in TC; bucket `tasks-private` private, 20 MB, MIME allow-list (T); storage policies; signed URLs 60/300 s | L `WF` «Word, Excel and PDF…», «removed file unreadable through Storage»; L `REM` signed URLs; T buckets and policies today | L/T PASS | PASS | No malware scanning; signed URLs not revocable before expiry (≤ 300 s) | Document residual risk (§F) |
| РБ-007 | task1 §4 | Nested list, any depth, collapsed by default, expand/collapse all, stable rows, hierarchy-aware sort/filter | — | `TaskListScreen` / `TaskTreeTable`; tree data from `tasks_list(jsonb)` | M `sh`; L `S1`, `WH` | M/L PASS | PARTIAL | UI not deployed | Post-deploy |
| РБ-009 | task1 §4 | My / Team / Relevant / All; minimal ancestor chain; no sibling noise; open without losing context; sorting without loss or duplicates | У-001, У-002, У-004 | `tasks_list(jsonb)` (views, chain, sibling sort, root pagination) | L `WH` «My / Team / Relevant / All…», `S1`; M | L PASS | PASS | See У-001 / У-002 | — |
| РБ-010 | task1 §4 | Hide completed; «Завершені» view; progress = direct children; «—» when none; block parent completion (server, every level, no auto status) | «Завершені» view **replaced by РБ-017** (П-1) | `app_private.task_progress`, trigger `task_completion_guard` (covers every write path) | L `WH` «parent completion is refused… direct children only»; L `S1` (Backlog blocks parent) | L PASS | PASS | Race between child reopen and parent completion not evidenced | Optional concurrency test |
| РБ-011 | task1 §4 | ⋯ menu: Open, Delete (trash icon, danger style, confirm, rights, safe children policy, stable) | Policy **replaced by РБ-020** | `TaskActions.jsx`, `DeleteTaskDialog` | M `plan2-trash.spec.js`; T today: manager refused (`TASKS_DENIED`), administrator allowed | T/M PASS | PASS | — | — |
| РБ-013 | task1 §5 | Bell, unread count, tabs, mark read / all, navigate; events; relevant users only; no self-notification; immutable server-side activity; dedupe | Delivery = refresh / polling (D-docs) | `tasks_notifications`, `tasks_notifications_unread`, `task_notify`, `Task_events` + `task_append_only` | L `WH`, `work-notifications.test.mjs` (actor-only = no notification; own inbox; mark one / all; newer stay unread; direct table access denied); `test:tasks:db` denies UPDATE/DELETE on `Task_events`; M | L PASS | PASS | Real-time delivery not required | — |
| У-001 | task1 §6 | Relevant = assignee, author, participant, process owner | — | `tasks_list` relevant predicate on TEST: assignee / author / commenter / pending approver / `Process_instances.owner_employee_id` / process-step approver (T, read today) | L `WH` (assignee / author / commenter); L **`tests/work-views-scope.test.mjs`** (process-owner task relevant; ownership grants no read access) | L PASS (rev. 2) | PASS | — (test file staged, not committed) | — |
| У-002 | task1 §6 | Team = direct reports, existing rights | — | `tasks_list` team view over the organisation structure | L `WH`; L **`tests/work-views-scope.test.mjs`** (indirect report readable in «Всі», absent from «Команда»); T: predicate = `org_assignments(today)` with `manager_employee_id = actor`, not recursive | L PASS (rev. 2) | PASS | — (test file staged) | — |
| У-003 | task1 §6 | No parent completion while children are open | — | `task_completion_guard` | L `WH`, `S1` | L PASS | PASS | — | — |
| У-004 | task1 §6 | Minimal parent chain, no sibling noise | — | `tasks_list` | L `WH` «filters keep the minimal ancestor chain», `S1` | L PASS | PASS | — | — |
| У-005 | task1 §6 | «—» instead of a progress bar when there are no children | — | `task_progress` null → UI «—» | L `WH`; M | L/M PASS | PASS | — | — |
| У-006 | task1 §6 | Reports / Schedule hidden and disabled; deletion only later | — | Hidden in navigation; code and tables kept | M; code present | PASS (local) | PARTIAL | Deployed check pending | Post-deploy |
| У-007 | task1 §6 | ClickUp as sort/filter reference; reuse components | — | Shared `tk-*` components, `TaskFilters` | Code review; D-81 | — | PASS | — | — |
| T1-§7 | task1 §7 stage 5 | Regression, roles, multi-level, recurrence, files, history, responsive, no data loss | — | Test suites | Unit 309, browser 291, DB 9/12 (§H) | Mostly PASS | PARTIAL | 3 pre-existing DB-script failures; no deployed run | §I |
| T1-§8 | task1 §8 | 20 mandatory scenarios | Scenarios 9 and 18 superseded (РБ-017, РБ-022) | Covered by `WH`, `WF`, `work-notifications`, `TR`, `sh`, `tasks.spec.js` | L/M today | PASS locally | PARTIAL | Not executed on a deployed TEST frontend; scenario 20 (other modules) only via local suites | §J post-deploy list |
| T1-§10 | task1 §10 | Acceptance: all 14 done, data and rights kept, files private, screens checked, final report | — | — | This report | — | PARTIAL | Deployed screen check pending | — |

### B.2 task2.md (РБ-015–РБ-029, У-008–У-020, П-1–П-6, §1, §12, §14)

| ID | Source | Original requirement | Approved clarification | Implementation | Evidence | Test result | Status | Gap | Next action |
|---|---|---|---|---|---|---|---|---|---|
| T2-§1a | task2 §1 | Backup before schema changes | Owner, this audit: a backup is not a prerequisite now | `backups/test/plan2/20261121-131315-UTC` (dump, storage, manifest, `restore_verified: true`, 60 tables, 0 mismatches) | File inspection today | — | PARTIAL | That backup predates `202611210001`, `-0002`, `-0003` (applied 18:29–20:52 UTC on 21.11); no later verified backup | Fresh verified backup before the next TEST migration |
| T2-§1b | task2 §1 | Every migration reversible or with a rollback plan | — | `supabase/rollback/plan2/*` (12 files) + README; `202610280001_rollback.sql` | L `plan2-rollback`, `plan2-real-postgres` (full reverse sequence byte-identical), **`plan2-rollback-test-order`** (TEST's real order, catalog-exact at every step) | L PASS | PASS | The order-independent 004–007 rollbacks are staged, not yet reviewed; rollbacks are never executed on TEST | Developer review (§I.1) |
| T2-§1c | task2 §1 | All new actions logged in activity (+ notifications) | — | `task_event`, `rt_event`, `ea_event`, `task_admin_audit_as` | L `S1`, `TR`, `RC`, `EMP` | L PASS | PASS | — | — |
| T2-§1d | task2 §1 | Permission checks on the server | — | All Work RPCs SECURITY DEFINER with actor / permission checks | T today (§F.2 probe 16/16); 82/82 definer functions reviewed | T PASS | PASS | — | — |
| T2-§1e | task2 §1 | Production only after test acceptance | У-019 | Nothing deployed to production | Production not accessed | — | PASS (complied) | — | — |
| РБ-015 | §2 | Checklist add / edit (Enter, blur, Esc) / delete / reorder / toggle, logged, rights = edit | — | `task_checklist_command` | L `S1` (both checklist tests); M `plan2-stage1.spec.js`; T\* rolled-back run (session 8) | L/M PASS | PASS | — | — |
| РБ-016 | §2 | Activity collapsed by default, «Активність (N)», no jump, comments visible | У-008 | `TaskDetailsDialog` (collapsed section), count `events_total` from the server | M `plan2-stage1.spec.js`, `sh`; L `S1` count | M/L PASS | PARTIAL | UI not deployed | Post-deploy |
| РБ-021 | §2 | Comment ⋯ edit (author) / delete (author, Director, Admin), «(змінено)», confirm, tombstone keeps replies, logged, no re-notify, server rights | У-009 | `task_comment_command`, `Task_comment_states`; `tasks.comments.moderate` = owner, administrator, director (T) | L `S1` «comments: edit, delete, tombstone and rights»; M | L PASS | PASS | — | — |
| РБ-017 | §3 | «Показати закриті» near filters, off by default in every mode, muted in place, works with filters / У-004, session-scoped, off after a new login, «Завершені» removed, progress unchanged | П-1 | Server `show_closed` (rejects `tab=completed` with v2); `src/auth/listState.js` (sessionStorage per employee); cleared by `AuthGate.signOut`, by `onAuthStateChange` (sign-out / other account) and by `TasksApp` on SIGNED_OUT | L `S1`; M `auth.spec.js:308` (survives reload, ends with sign-out outside Work), `sh:311` | L/M PASS | PARTIAL | UI not deployed | Post-deploy (§J) |
| РБ-018 | §3 | Status / priority multi-select, OR within / AND across, «Статус (2)», clear one / all, Backlog listed, У-004 | — | `tasks_list` `statuses[]` / `priorities[]`; `TaskFilters` | L `S1`; M `plan2-stage1.spec.js` | L/M PASS | PASS | — | — |
| РБ-019 | §3 | Counters aligned (1–3 digits, narrow), counts match the mode (closed hidden, generated included) | — | Server `views` counters; tab CSS | M `plan2-stage1.spec.js` (1/3 digits, 375 px); L counts | M/L PASS | PARTIAL | Alignment proven only in M | Post-deploy |
| РБ-026 | §3 | Backlog first; deadline and assignee optional; never overdue, no deadline notifications; counts as open; filterable; not in templates | У-016, П-2 | `task_backlog_create` / `_command`, status catalogue | L `S1` «Backlog: optional assignee/deadline, never overdue, blocks the parent…»; L `RC` (no Backlog in templates) | L PASS | PASS | — | — |
| РБ-020 | §4 | Author / Director / Admin delete (root rights), cascade, exact count, soft delete hidden everywhere, trash (who / when / days left), visibility, restore (same operation; root if parent deleted), 30-day purge with files, logged, assignees notified, «Завдання видалено», template deletion hides future instances | У-010, У-011 | `task_trash_command`, `task_can_delete`, `task_trash_visible`, `tasks_trash`, purge RPCs + Edge `tasks-maintenance`; `tasks.delete.any` = owner, administrator, director (T) | L `TR` (7 tests), `REM` (trash access matrix incl. administrator deleting the author's task, so the author loses access), `test:tasks:db`; T today: manager refused, admin allowed; **S** run 21.11 18:45 purged operation 1 (1 task, 1 file); T: disposable #111 / #115 still in trash, #110 restored | L/T/S PASS | PASS | Trash visibility follows the **deleter** (author sees what they deleted), matching task2 wording «видалені ним»; signed URLs ≤ 300 s | — |
| РБ-022 | §5 | No recurrence on ordinary tasks; component reused; legacy recurring tasks migrated with rule / assignee; instances kept; list shown first | У-015 | 004 / 005 migrations; `tasks_recurring_legacy_inventory`; `recurring_legacy_migrate`; validator refuses `recurrence` on ordinary create (`RECURRENCE_MOVED`) | L `plan2-legacy` (dry run = execution, rerun no-op, exact dates); `test:tasks:db` contract; T\* 2 legacy rows → templates #1 / #2; T today: both legacy rows inactive | L/T PASS | PASS | — | — |
| РБ-023 | §5 | «Періодичні завдання» section; hierarchical list with columns; form = task form + recurrence; unlimited nesting / reparent; rule types; У-020; no Backlog | У-020 | 003 / 007 (`rt_*`), `RecurringScreen`, `tasks_recurring_list` / `details` | L `RC` (10 tests); M `plan2-recurring.spec.js` | L/M PASS | PASS | — | — |
| РБ-024 | §5 | Window rule; ≥ monthly → one open instance; instances as ordinary tasks (↻, parent label, copied fields, deadline = date + time); edits don't touch the template; template changes → future untouched; overdue stays; job ≥ daily + after save + after completion; idempotent; company TZ; «Створено автоматично»; no assignment notification | У-012, У-013, П-3, П-4 | `rt_generate`, unique index `tasks_recurring_occurrence (recurring_template_id, recurring_occurrence)`; pg_cron `tasks-maintenance` `*/15` → `tasks_maintenance_tick` (03:00 Warsaw, advisory lock, ≤ 3 attempts) → Edge | **S**: cron run 67152 at 2026-11-22 02:00:00 UTC; `maintenance_runs` #2 (trigger `cron`, HTTP 200, `created: 1`); Edge log POST 200 at 02:00:07; task #116 (template 3, occurrence 2026-12-22, deadline 09:00 Warsaw) created 02:00:06 with one `TASK_CREATED` event (`automatic: true`); 0 duplicate pairs; the 23.11 run created 0 (count reached). L `RC` (3 examples, edge dates, concurrency) | S/T/L PASS | **PASS** | No generation-time notification on #116 (its 2 notifications come from a later manual reparent) | — |
| РБ-025 | §5 | Active / Inactive toggle (list + card), default active; deactivation stops generation and hides future open instances, keeps completed; parent cascade, child separately; reactivation from today (no backfill); filter; history | У-014 | `rt_hide_future` / `rt_restore_future`, `inactive_reason` | L `RC`; **T real observation**: template #1 deactivated by the owner 22.11 15:48 → future instance #99 hidden (cancelled, not in trash), completed #82 kept | L/T PASS | PASS | — | — |
| РБ-027 | §6 | Create button type selector (ordinary default / recurring / process), shared fields kept, preselect by section, land on the created object | — | `TaskCreateDialog` type switch; process creation reuses the wizard | M `plan2-recurring.spec.js`, `tasks.spec.js` | M PASS | PARTIAL | UI only; not deployed | Post-deploy |
| РБ-028 | §7 | One «Додати працівника» form (name, email required and unique, position, department, manager, role); manager → team; invitation email with a one-time 72 h link; status Invited / Active / Deactivated + resend; email + password login; «Забули пароль?»; case- and space-insensitive uniqueness; hashed passwords + throttling; deactivation (no login, sessions ended, data kept, counts + reassignment offer); deactivated not assignable; existing users audited; SMTP from the customer; admin journal | У-017, У-018, П-5; owner: one canonical form in Work → Адмін панель, managers via `employees.manage` (D-72 / D-76) | `admin_employee_save` → `ea_employee_save`; `employee_access_invite` + Edge `employee-access` (SHA-256 token hash, 72 h); `actor()` requires active; Edge ban on revoke; `tasks_employee_deactivation_preview`; `tasks_employee_quality_report` | **T today (rolled back)**: manager creates a crafter in its own location; refused for director / administrator / other location / no location / no email; specialist refused; duplicate email (other case + spaces) `EMAIL_TAKEN`; invalid `INVALID_EMAIL`; legacy `auth_save_employee` `EMPLOYEE_CREATE_CANONICAL`; inactive employee refused; anon refused. L `EMP`, `REM`, `plan2-d56`, `employee-access-handler`; T\* invitation accepted via sink 21.11 | T/L PASS for rules | **PARTIAL** | **Invitation email not working end to end**; reset email worked only via Supabase's built-in mailer (§E); login throttling NOT VERIFIED (Auth config unreadable); 12/14 TEST employees have no email (owner decision); leaked-password protection off | §I.2 |
| РБ-029 | §8 | Production rollout | Owner: production NOT AUTHORISED | `docs/implementation/plan2-production-readiness.md` («NOT EXECUTED — PRODUCTION NOT AUTHORIZED») | Document present | — | OUT OF SCOPE | — | Separate authorisation |
| У-008 | §9 | Activity collapsed; comments visible | — | as РБ-016 | M | M PASS | PARTIAL | Not deployed | Post-deploy |
| У-009 | §9 | Comment edit = author; delete = author / director / admin | — | `task_comment_command` | L `S1` | L PASS | PASS | — | — |
| У-010 | §9 | Delete = author / director / admin, cascade | — | `task_can_delete` | L `TR`; T today | PASS | PASS | — | — |
| У-011 | §9 | Trash 30 days; same roles restore; automatic purge | — | as РБ-020 | L `TR`; S purge | PASS | PASS | — | — |
| У-012 | §9 | 1-month window; < month all, ≥ month one open | — | `rt_generate` / `rt_long` | L `RC`; S | PASS | PASS | — | — |
| У-013 | §9 | Template change affects only future, unedited, open instances | — | `rt_propagate` (+ 210003 no-op fix) | L `RC`, `REM`; T: #104 / #105 flagged `recurring_edited=true` after manual edits | PASS | PASS | — | — |
| У-014 | §9 | Inactive template generates nothing; future hidden; completed kept | — | as РБ-025 | L; T observation | PASS | PASS | — | — |
| У-015 | §9 | Legacy recurring tasks migrated, not deleted | — | as РБ-022 | L; T\* | PASS | PASS | — | — |
| У-016 | §9 | Backlog open; deadline and assignee optional | — | as РБ-026 | L | PASS | PASS | — | — |
| У-017 | §9 | Email + password login, password set via invitation link | — | Supabase Auth password; `employee-access` accept | L `employee-access-handler`, `password-recovery`; T\* accept 21.11 (sink) | Partial | PARTIAL | Real invitation email not delivered (SMTP / app origin) | §I.2 |
| У-018 | §9 | Deactivate, don't delete | — | `ea_command` deactivate; `actor()` active check | T today (inactive refused); L `EMP` | PASS | PASS | — | — |
| У-019 | §9 | Production only after test acceptance and a verified backup | — | Not deployed | — | — | OUT OF SCOPE | — | — |
| У-020 | §9 | ≥ 1 recurring node per tree; a parent without a rule is a group | — | `rt_tree_check` | L `RC` | PASS | PASS | — | — |
| П-1 | §10 | Remove «Завершені» | — | No view; server rejects `tab=completed` together with `show_closed` | M `sh:311`; code | PASS | PASS | — | — |
| П-2 | §10 | Backlog shown in active lists | — | `tasks_list` | L `S1` | PASS | PASS | — | — |
| П-3 | §10 | Next monthly occurrence only after completion | — | `rt_long` path | L `RC` example 2 | PASS | PASS | — | — |
| П-4 | §10 | System time zone (Warsaw) | — | `Task_module_settings.company_timezone`; tick uses it | S (03:00 Warsaw = 02:00 UTC); L DST | PASS | PASS | — | — |
| П-5 | §10 | Email + password; SMTP from the customer | — | No Google sign-in; SMTP adapter ready | T: reset email 22.11 via Supabase built-in mailer | — | PARTIAL | Owner's SMTP not yet observed sending; invitation transport still the sink | §E |
| П-6 | §11 / §14 | Not defined in task2 | Owner decision D-66 (owner > administrator) | `role_permissions` on TEST match (T) | T today | PASS | PASS | `plan2-test-acceptance.md:62` still says the owner lacks delete / moderation (stale) | Update the document |
| T2-§12a | §12 details | Checklist / activity / comment scenarios | — | — | L `S1`; M | PASS | PASS | Not on a deployed TEST | Post-deploy |
| T2-§12b | §12 list | Closed hidden; 2 + 2 filter; counters; Backlog | — | — | L `S1`; M | PASS | PARTIAL | Counters UI only in M | Post-deploy |
| T2-§12c | §12 deletion | Non-author refused; 3-level count; restore; > 30 days purged with files | — | — | L `TR`; T today; S purge | PASS | PASS | — | — |
| T2-§12d | §12 recurring | The 10 recurring scenarios + create-type | — | — | L `RC`, `plan2-legacy`; S; M create-type | PASS | PASS | Create-type UI only in M | Post-deploy |
| T2-§12e | §12 employees | Create → email → password → login; team; duplicate; recovery and expired link; deactivated | — | — | T today (rules); L tokens; T\* sink accept; **T: real reset email 22.11** (sent, link used, reuse refused) | Partial | BLOCKED | Invitation email (employee-access SMTP, TEST app origin) | §I.2 / I.4 |
| T2-§12f | §12 regression / production | Previous scenarios; other modules; production smoke | — | — | Local suites (orders 25 M + 318 DB checks, worktime 9 M, audit, PIN 70) | Mostly PASS | PARTIAL | worktime DB script fails (pre-existing); production out of scope | §I |
| T2-§14 | §14 | Acceptance (15 req., 13 decisions, П closed, data kept, no duplicates, rights, self-login, §12 on the test server, production, report) | — | — | This report | — | PARTIAL | Self-login by email (delivery), §12 on a deployed TEST UI, production | §I, §J |

### B.3 plan.md (implementation plan for Task 1). Items beyond the РБ rows above

| ID | Source | Requirement | Clarification | Implementation | Evidence | Test result | Status | Gap | Next action |
|---|---|---|---|---|---|---|---|---|---|
| P1-0.2 | §0.2 | Principles: inspect first, preserve, server authoritative, no silent data loss, no invented rules, keep recurrence, hierarchy context, incremental, evidence, unrelated modules stable | Recurrence principle superseded by task2 | Repo practice; decision log D-1…D-82 | Docs + tests | — | PASS | — | — |
| P1-0.3 | §0.3 | Out of scope: no subtree delete, no recurrence migration | **Superseded by task2** (РБ-020 cascade, РБ-022 migration) | Implemented per task2 | — | — | PASS (superseded correctly) | — | — |
| P1-Ph0 | §2.4 | `docs/work-module-audit.md`, `-requirements-matrix.md`, `-decisions.md`, `-rollout.md` | — | All 4 present | File list | — | PASS | — | — |
| P1-3 | §3 | Traceability matrix with plan status vocabulary | — | `docs/work-module-requirements-matrix.md` | Present | — | PASS | — | — |
| P1-4.2 | §4.2 | Hierarchy invariants: self / cycle rejected on every path, atomic, both objects authorised, no depth limit, concurrency-safe | — | `task_tree_guard` trigger + `task_hierarchy_command`; `task_lock` / advisory locks in TC | L `WH`, `WF` | L PASS | PARTIAL | Concurrent re-parent test not found | Add a concurrency test |
| P1-4.3 | §4.3 | Quick-create defaults = ordinary; no copying parent fields; keep title on error | — | TC `create` | L `WH` | PASS | PASS | — | — |
| P1-4.4 | §4.4 | Progress = direct children, hidden completed count, not persisted, no N+1 | — | `task_progress` (computed) | L `WH` | PASS | PASS | No N+1 measurement | — |
| P1-4.5 | §4.5 | Completion guard on every path, machine error code, race-safe | — | Trigger `task_completion_guard` (all writes) | L `WH`, `S1` | PASS | PARTIAL | Race (child reopened while parent completes) not evidenced | Concurrency test |
| P1-4.6–4.9 | §4.6–4.9 | Visibility, views, minimal chain built server-side without leaking, sibling sort, root-group pagination | Completed view superseded | `tasks_list(jsonb)` (task_can_read before chain; pages ≤ 50) | L `WH`, `S1` | PASS | PASS | Privacy test for an inaccessible ancestor not re-verified today | — |
| P1-5 | §5.1–5.15 | UI: header, navigation, sidebar mobile, form, recurrence, details, parent picker, tree a11y, filter chips, progress UI, deletion UI, attachments UI (per-file progress / retry), notifications UI, responsive / a11y | — | `src/tasks/**` | M (297 specs; layout audits 375–1440) | M PASS | PARTIAL | Only M; not deployed; per-file upload retry not separately verified | Post-deploy |
| P1-6 | §6 | API: server validation, actor from session, stable error codes, idempotency (operation id) | — | TC `p_operation`; `OPERATION_CONFLICT`; error codes | `test:tasks:db` (idempotent create, conflict); T probe | PASS | PASS | — | — |
| P1-7 | §7 | Activity separate and immutable, same transaction; recipients (author / assignee / participant / process owner), suppress self, dedupe, own-inbox read state | Delivery by polling / refresh | `Task_events` append-only trigger; `task_notify` | L `work-notifications` (3), `WF`; DB denies UPDATE/DELETE | PASS | PASS | No outbox (synchronous in the same transaction, acceptable per §7.3) | — |
| P1-8 | §8 | Attachments: allow-list, server MIME / size, safe keys, private, short-lived URLs, IDOR tests, deletion consistency | — | Private bucket, MIME / size limits (T), `file_register` validation, storage SELECT via `task_file_read` | L `WF`, `REM` (IDOR / probe); T buckets / policies | PASS | PARTIAL | No malware scanning; possible orphan uploads (INSERT policy allows unregistered objects in own folder); URLs ≤ 300 s | §F |
| P1-9 | §9 | Permission matrix, server enforced, no client trust | — | `role_permissions`, `has_permission`, `actor()` | T today: 82/82 definer functions reviewed, probe 16/16 | PASS | PASS | — | — |
| P1-10 | §10 | Additive migrations, documented rollback, no cascade without approval | Cascade approved by РБ-020 | Rollback files | L (incl. TEST order) | PASS | PASS | Fix staged, pending review | — |
| P1-12.1–12.6 | §12 | Unit / integration / UI / E2E / security tests | — | `tests/*` | §H | Mostly PASS | PARTIAL | 3 failing DB scripts; E2E against a deployed server not run | §I |
| P1-12.7 | §12.7 | Performance checks with realistic volumes / query plans | — | — | None found | — | NOT VERIFIED | No performance / load test or query-plan record | Optional before production |
| P1-15 | §15 | Observability: failures logged without secrets; metrics if supported | — | `maintenance_runs`, Edge logs (ids / counts only), `Task_admin_events` | T today | PASS | PARTIAL | No metrics dashboard (not supported by the infrastructure) | — |
| P1-16 | §16 | Final acceptance checklist | — | — | This report | — | PARTIAL | Deployed checks | §J |

### B.4 plan2.md. Items beyond the РБ rows above

| ID | Source | Requirement | Clarification | Implementation | Evidence | Test result | Status | Gap | Next action |
|---|---|---|---|---|---|---|---|---|---|
| P2-0.4 | §0.4 | TEST only; never production; verify the ref before each action | — | `.mcp.json` pinned; build guard (`scripts/lib/build-environment.mjs`); migration guard + manifest | T: ref verified 3 ways today; production build refused by the guard (correct) | PASS | PASS | The CLI labels the TEST project's environment "production" (Supabase branch label): informational | — |
| P2-1.1 | §1 | Audit matrix | — | `docs/implementation/plan2-audit-matrix.md` | Present | — | PASS | — | — |
| P2-1.2 | §1 | Previous-stage compatibility matrix | — | `plan2-traceability-matrix.md` | Present | — | PASS | — | — |
| P2-1.3 | §1 | Employee / access audit | — | `docs/employee-*-uk.md`, `access-directory.md` | Present | — | PASS | — | — |
| P2-1.4 | §1 | Role / permission matrix | — | D-58, D-66; `role_permissions` | T today | PASS | PASS | — | — |
| P2-1.5 | §1 | Recurrence migration inventory shown to the owner | — | `tasks_recurring_legacy_inventory`; execution log | T\* | PASS | PASS | — | — |
| P2-1.6 | §1 | Existing-user quality report, no changes | — | `tasks_employee_quality_report` | T today: 14 employees, 12 without email (9 active, 7 linked) | Report OK | PARTIAL | Data still non-compliant: owner decisions pending (no invented data, by rule) | Owner to supply emails / managers |
| P2-1.7 | §1–2 | Restorable backup + manifest + restore verification | — | `backups/test/plan2/20261121-131315-UTC` | Manifest `restore_verified: true` | PASS (21.11) | PARTIAL | No verified backup after 210001–210003 | Before the next migration |
| P2-1.8 | §1, 2.4 | Rollback package per migration + README + full restore | — | `supabase/rollback/plan2/` (12 files + README) | L full-sequence + TEST-order tests | L PASS | PASS | Fix staged, pending review | Review |
| P2-1.9–1.11 | §1 | Stage reports; test acceptance report; production readiness («NOT EXECUTED») | — | `plan2-execution-log.md`, `plan2-test-acceptance.md`, `plan2-final-acceptance-2026-11-21.md`, `plan2-production-readiness.md` | Present | — | PASS | One stale line (П-6) | Update |
| P2-2.4 | §2.4 | Rollback tested on a disposable copy | — | — | L `plan2-real-postgres`; **`plan2-rollback-test-order`** (TEST's order) | L PASS | PASS | — | — |
| P2-3 | §3 | Stage gates (Stage 4 requires SMTP verified in test) | — | — | — | — | BLOCKED | SMTP not proven | §E |
| P2-4.3 | §4.3 | П-6 missing: report, don't invent | — | D-58 → D-66 owner decision | Docs | PASS | PASS | — | — |
| P2-5.1 | §5.1 | Atomic reorder, blur commits once, keyboard reorder | — | `task_checklist_command reorder` | L `S1` | PASS | PASS | — | — |
| P2-6 | §6.2–6.5 | Deletion operation id, server count, centralised predicate, notify assignees, deep links, purge bounded / idempotent / failures recorded / batches, never purges active | — | `Task_deletion_operations` / `_items`, purge claim / finish with leases | L `TR` (purge retries, leases, 30-day boundary); S | PASS | PASS | — | — |
| P2-7.3 | §7.3 | Generation: locking, unique key, run log with run id, no assignment notification | — | Unique index; advisory lock; `maintenance_runs.result.run` | S / T | PASS | PASS | — | — |
| P2-7.4 | §7.4 | Edge cases incl. 5th weekday, TZ-config change, simultaneous runs | — | `rt_occurrences` | L `RC` edge dates (month end, Feb, leap, year, DST, count / until, window), concurrency | PASS | PARTIAL | 5th-weekday and TZ-configuration-change cases not named in the tests | Add tests |
| P2-7.5 | §7.5 | Activation provenance; child independent; history | — | `inactive_reason` (`manual` / cascade) | L `RC`; T | PASS | PASS | — | — |
| P2-8.3 | §8.3 | DB-level unique normalised email + race | — | Unique index on normalised email | L `EMP` (race); T `EMAIL_TAKEN` | PASS | PASS | — | — |
| P2-8.4 | §8.4 | Invitation: 72 h, hash only, single use, resend invalidates, no enumeration | — | `employee-access` + `employee_access_*` | L `EMP`, `employee-access-handler`; T\* | PASS | PASS (mechanics) | Delivery BLOCKED | §E |
| P2-8.5 | §8.5 | Login rate limiting, reset links one-time, no token logging | — | Supabase Auth (platform), recovery routing | L `password-recovery` | — | NOT VERIFIED | Auth rate-limit config unreadable; leaked-password protection off | Check the Auth settings |
| P2-8.6 | §8.6 | Deactivation: every request blocked, sessions revoked, counts / reassignment, history kept | — | `actor()` active check; Edge ban; preview RPC | T today (inactive refused); L `EMP` | PASS | PASS | — | — |
| P2-8.8 | §8.8 | SMTP: test-only config, TLS / sender verified, E2E to a controlled mailbox | — | Adapter ready (`MAIL_TRANSPORT`, `SMTP_*`) | Reset via Supabase built-in mailer (T 22.11); owner SMTP not observed | — | BLOCKED / NOT VERIFIED | §E | §I.2 / I.4 |
| P2-9.3 | §9.3 | Direct-API security tests (IDs spoofed, deactivated sessions, tokens, soft-deleted exposure, least privilege) | — | — | L `REM`, `TR`, `EMP`, `test:tasks:db`; T probe today | PASS | PASS | — | — |
| P2-10 | §10 | Production readiness document; no production action | — | `plan2-production-readiness.md` | Present | — | PASS | — | — |
| P2-12.6 | §12.6 | Structured, non-sensitive logs | — | Edge `log()` without tokens; `maintenance_runs` | Code + T | PASS | PASS | — | — |
| P2-13 | §13 | Definition of done (14 items) | — | — | Items 1–4, 6–10 met; 5 met (T\*); 11 met (21.11); 12–13 need a deployed TEST UI + email; 14 met | — | PARTIAL | Email, deployed scenarios | §I |

### B.5 Requirements not PASS (summary)

- **PARTIAL, deployment pending only (UI verified with M; server parts PASS):**
  - Task 1: РБ-001, -002, -003, -006, -007, -012; У-006.
  - Task 2: РБ-016, -017, -019, -027; У-008.
  - Grouped rows: T1-§8, T2-§12b, P1-5.
- **PARTIAL with a real gap:**
  - **Test-coverage gaps:**
    - P1-4.2 / P1-4.5: concurrency not evidenced.
    - P1-8: no malware scanning; orphan uploads possible.
    - P2-7.4: two edge cases not covered.
  - **Email and access:**
    - РБ-028 / У-017 / П-5: email delivery.
    - P2-1.6: employee data quality.
  - **Backup and rollback:**
    - T2-§1a / P2-1.7: no backup after 210001–3.
  - **Test suites, observability, acceptance and stale docs:**
    - T1-§7 / P1-12 / T2-§12f: 3 failing DB scripts.
    - P1-15: no metrics dashboard.
    - T1-§10 / T2-§14 / P1-16 / P2-13: overall acceptance not complete.
    - П-6 doc line is stale.
- **BLOCKED:**
  - T2-§12e: employee email scenarios.
  - P2-3: SMTP stage gate.
  - P2-8.8: SMTP end to end.
- **NOT VERIFIED:**
  - P1-12.7: performance.
  - P2-8.5: Auth rate limiting.
- **OUT OF SCOPE:**
  - РБ-029, У-019: production.
  - РБ-005: superseded.
- **FAIL:** none at requirement level. The failing items are the 3 pre-existing DB test scripts (§H).

---

## C. Task 1: detailed results

- **Implemented:**
  - **Shell:** compact header with an account menu (`src/tasks/shell/WorkHeader.jsx`); sidebar (`WorkSidebar.jsx`); disabled Reports / Schedule screens (`shell/navigation.js`).
  - **Hierarchy:** unlimited depth, quick create, parent change with cycle protection (`app_private.task_tree_guard`, `task_hierarchy_command`).
  - **Progress and completion:** progress from direct children (`app_private.task_progress`); completion guard as a trigger on every write path (`task_completion_guard`).
  - **List:** views, minimal ancestor chain, sorting and pagination (`public.tasks_list(jsonb)`).
  - **Details and attachments:** details workspace (`TaskDetailsDialog.jsx`); attachments in a private bucket with an allow-list and signed URLs (`TaskAttachments.jsx`, `file_register`, `task_file_read`).
  - **Activity and notifications:** append-only activity (`Task_events`, `task_append_only`); personal notifications (`task_notify`, `tasks_notifications*`).
- **Passed (re-run today):**
  - `work-hierarchy` (6 tests), `work-finalize` (6), `work-notifications` (3), `work-ui` (9).
  - `test:tasks:db` (172 checks).
  - Browser `tasks-shell` (17), `tasks` (9), `tasks-workspace` (7 incl. 6 intentional skips).
- **Partially passed:**
  - UI requirements are verified only against a mocked API; the frontend is not deployed.
  - (Revision 2: У-001 and У-002 are now tested — `tests/work-views-scope.test.mjs`, staged.)
- **Failed:** none at requirement level.
- **Unverified:**
  - Concurrency races (re-parent; parent completion vs child reopen).
  - Performance with realistic volumes.
  - Every behaviour in a deployed frontend.
- **Superseded by Task 2:**
  - РБ-005 → РБ-022.
  - РБ-010 «Завершені» → РБ-017.
  - РБ-011 policy → РБ-020.

## D. Task 2 / Plan 2: detailed results

### РБ-024: real scheduled execution: PASS (S)

The full chain was observed in TEST history, with no manual trigger:

1. `cron.job` 2 `tasks-maintenance` (`*/15 * * * *` → `app_private.tasks_maintenance_tick()`).
2. `cron.job_run_details` runid **67152** started **2026-11-22 02:00:00.021 UTC** (03:00 Europe/Warsaw) and succeeded.
3. `app_private.maintenance_runs` #2:
   - `local_date` 2026-11-22, attempt 1, trigger `cron`, request 2.
   - requested 02:00:00.024; finished 02:15:00.112 (collected by the next tick).
   - status `succeeded`, HTTP 200.
   - result `recurring.created = 1`, window 2026-11-22 → 2026-12-22, purge claimed 0.
4. Edge log (`function_edge_logs`): `POST | 200 | …/functions/v1/tasks-maintenance` at **02:00:07.197 UTC**.
5. Task **#116**:
   - created **02:00:06.030 UTC**, template 3, occurrence **2026-12-22**, deadline **2026-12-22 09:00 Warsaw**.
   - `source_type = recurring`, `recurring_edited = false`, not deleted.
   - exactly one `TASK_CREATED` event: `automatic: true`, reason `recurring_generated`.
6. Duplicate check:
   - 0 duplicate `(recurring_template_id, recurring_occurrence)` pairs, enforced by the unique index `tasks_recurring_occurrence`.
   - The 23.11 run (#3, also `cron`, 02:00 UTC) created 0 instances, because the template's count of 1 is used up. This is idempotent behaviour.
7. **Notifications on #116:**
   - The two notifications on #116 (`PROGRESS_CHANGED`, 22.11 14:11) come from the owner's manual move of task #104 under #116 and back.
   - Neither came from generation, which complies with "no assignment notification".
8. **The old verifier's verdict:**
   - `scratchpad/live/rb024-result.json` says `"verdict": "CHECK"` only because baseline task #105 had changed. That change was a manual `TASK_ASSIGNED` by employee #14 at 2026-11-21 20:38 UTC, before the run.
   - The script itself is read-only (SELECTs through the CLI login with a host check). It was **not re-run**, to keep the original result file; the same queries were re-executed through the MCP.
   - `net._http_response` row 2 is no longer retained (pg_net TTL); the response was captured in `maintenance_runs`.

### Maintenance and retention: PASS (S + L)

- **Settings:** `maintenance_settings` has enabled, `run_at` 03:00, max 3 attempts, `retry_after` 30 min, `response_wait` 15 min, request timeout 150 s.
- **Concurrency:** an advisory transaction lock prevents overlapping ticks.
- **Run history:** 3 automatic runs (21.11 18:45, 22.11 02:00, 23.11 02:00 UTC), all succeeded.
- **Purge:** run #1 purged deletion operation 1 (a 31-day-old disposable task with 1 file).
- **Data preserved:**
  - Restored #110 is still active.
  - Recently deleted #111 and #115 (with its file) are still in the trash.
- **Tests:** DST behaviour, retries and no-overlap are covered by L `plan2-maintenance-schedule` (6).

### РБ-028: employee management and permissions

- **Canonical workflow:** the only creation path is Work → Адмін панель → «Додати працівника» (`AdminScreen.jsx` → `TC admin_employee_save` → `ea_employee_save`). Direct `auth_save_employee` creation is refused (`EMPLOYEE_CREATE_CANONICAL`, T today).
- **Managers:**
  - Hold `employees.manage` (owner, administrator, manager) but **not** `tasks.admin` (owner, administrator).
  - On TEST, manager #2 created a crafter in its own location 1. Refused: an administrator (`OWNER_ONLY`), a director, a crafter in location 2, no location, no email.
  - Role and location are derived and validated on the server.
  - **Low defect:** the refusal text says «Manager zarządza tylko employee i su-chef w swoim lokalu», but the manager *can* create a crafter there. The message is misleading.
- **Email rules:** required (`EMAIL_REQUIRED`), validated (`INVALID_EMAIL`), unique after trim and lower-case (`EMAIL_TAKEN` for another case + spaces). There is a DB-level unique index plus a race test (L).
- **Deactivation:** `actor()` requires an active employee on every RPC, so an inactive linked employee is refused (T). Sessions are banned through the Edge function (L, T\*). A preview shows counts and offers reassignment (L).
- **Not changed:** no employee record was modified. 12/14 TEST employees have no email (owner decision; not backfilled).

### Employee profile editing (the D-56 local fix)

- **Status: implemented and tested locally; committed on the branch** (`d4534c6`, `934e1a5`).
- **Fix:** the edit dialog sends today's *effective* department and manager (`current_manager_id`, `withCurrentStructure`; `AdminScreen.jsx` ~l.491). The legacy columns are no longer sent, so a plain save can't revert a versioned move.
- **Tests:**
  - M `organization.spec.js:148` (375 / 768 / 1440): rename after a versioned move → payload `department_id 2`, `manager_id 1`; no revert after reload.
  - L `admin-current-structure.test.mjs`, `plan2-d56.test.mjs` (an unchanged save creates no revision).
  - Local DB `organization-database.mjs` (58 checks).
- **Not claimed:** the fix is **not deployed**; no deployed frontend contains it.

### Show Closed / logout / state reset: PASS locally (M + L); deployment pending

- **Storage:** `src/auth/listState.js` keeps the flag in sessionStorage, per employee.
- **Cleared by:**
  - `AuthGate.signOut` (sign-out from any module).
  - `onAuthStateChange`, through `endsListSession` (sign-out or a different account; not on reload or token refresh).
  - `TasksApp` on SIGNED_OUT.
- **No stale-data leak on user switch:** keys are per employee, and they are cleared on an account change.
- **Tests:** M `auth.spec.js:308`, `tasks-shell.spec.js:311`; L `plan2-stage1`.

### Trash, restore and attachment security: PASS (L + T + S)

- **Rights:**
  - Delete: author of the selected root, or `tasks.delete.any` (owner, administrator, director).
  - Trash visibility and restore: the **deleter**, or `tasks.delete.any`.
  - The author / deleter distinction is tested explicitly (L `REM`): an administrator deletes the author's task, the author loses files and activity, the deleter / director / owner keep them; after restore, the author deletes it again and regains access.
- **Files of a trashed task** are readable only through the trash rule (`task_file_read`). The storage SELECT policy uses the same function, so **no new signed URL** can be issued to others.
- **Limitation:** URLs already issued stay valid until expiry, at most 300 s (preview) or 60 s (open / download). Revocation is not immediate.
- **Purge:** removes the files (S run #1: 1 file).

### Recurring templates and the task lifecycle: PASS (L + S + T)

- **Templates:** 10 L tests (`RC`), 3 (`plan2-legacy`) and the 210003 no-op fix (L `REM`).
- **Real TEST observation:** template #1, deactivated by the owner, hid future instance #99 and kept completed #82.
- **Generated instances:** #104 / #105 are flagged as edited, so they are protected from template propagation.
- **Ordinary recurrence** is refused (`RECURRENCE_MOVED`).

## E. SMTP and email

| Item | Result |
|---|---|
| Email architecture | (1) **Invitations / resend**: custom Edge Function `employee-access` (deployed v4, 2026-11-21 20:25 UTC; source matches the repo, including 934e1a5). `mailerFromEnv`: `MAIL_TRANSPORT` = `smtp` / `sink` (default `sink`; sink refused when `APP_ENV=production`). SMTP through denomailer 1.6.0 with **implicit TLS** (`tls: true`, e.g. port 465; no STARTTLS). Variables: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `INVITATION_APP_URL` / `APP_URL`, optional `ADDITIONAL_APP_ORIGINS`, `COMPANY_TIMEZONE`. (2) **Password reset**: Supabase **Auth** mailer (`resetPasswordForEmail`, `redirectTo` = current origin + `?auth=password`), i.e. Auth SMTP + Site URL / redirect allow-list, which is a separate configuration. (3) The legacy `invite-employee` (Auth `inviteUserByEmail`) is still deployed but non-functional on TEST (its RPC `auth_invite_command` does not exist), so it can't bypass the canonical flow. No other email flow exists (task notifications are in-app only). |
| SMTP configured | **NOT VERIFIED** (owner's new SMTP). Revision 2: the CLI still has no token, so Edge secret names can't be listed; Auth settings aren't readable through the MCP. Auth's mail so far came from Supabase's **built-in** sender (22.11 log: `mail_from` is a Supabase address). Earlier note: The available tools can read neither the Auth SMTP settings nor the Edge secret names: there is no MCP tool, and the CLI token is missing (`AccessTokenRequiredError`). The last recorded state (D-75, 21.11) was `MAIL_TRANSPORT=sink`, no `SMTP_*`. |
| SMTP connection / TLS / authentication | **NOT VERIFIED** (no read access to the settings; no send performed). |
| Test message accepted | **NOT PERFORMED.** No recipient test inbox was specified unambiguously. Both send paths would also create persistent records: an Auth recovery token, or an invitation / outbox row. That is not allowed under §2.4. |
| Test message delivered | **Custom SMTP: NOT VERIFIED.** Supabase built-in mailer, 22.11 14:54 UTC: `user_recovery_requested` → `mail.send` (type recovery, info, no error) → `/verify` login 9 s later (so the message arrived) → second use 403 «Email link is invalid or has expired» (single use works). Request came from the preview `zagotowki-git-feature-auth-sbla-b.vercel.app`, which now returns **410**. |
| Application email flow | **Reset: verified once via the built-in mailer (T).** **Invitation: BLOCKED.** The last invitation (21.11 20:26 UTC) went to the TEST sink (`app_private.mail_outbox`, 1 row) and was accepted at 20:29. Since then there has been no `employee-access` call (Edge logs) and no recovery or mail event in the Auth logs (last 24 h: token refreshes only). |
| Email links | **FAIL / BLOCKED.** No publicly reachable TEST app origin exists. `zagotowki.vercel.app` → 200 but is the **production** frontend (its bundle uses `ssheqxdgsmndiutthxvd`). `…-git-main-sbla-b.vercel.app` → 302 Vercel SSO. `…-git-feature-orders-sbla-b`, `…-eylp1zta5-sbla-b` and (revision 2) `…-git-feature-auth-sbla-b` → **410**. The configured `INVITATION_APP_URL` value can't be read; it must not point to the production domain. |
| Fully compliant | **No.** |

What's needed: set `MAIL_TRANSPORT=smtp` and the `SMTP_*` secrets on the TEST `employee-access` function, plus the TEST Auth SMTP (for password reset). Then a reachable https TEST frontend, `INVITATION_APP_URL` / `APP_URL`, and Auth Site URL / redirect allow-list entries. Then one controlled run to an explicitly named owner test inbox: invite → set password → login, and reset → expired-link check.

## F. Security findings

**F.1 Privileged function review (TEST, today):**
- 236 SECURITY DEFINER functions in `public` / `app_private`; **all** have a fixed `search_path`.
- **0** are executable by `anon` or `PUBLIC`.
- **82/82** of those callable by `authenticated` were reviewed:
  - 76 call actor / permission helpers directly.
  - 6 delegate to guarded functions: `tasks_next`→`tasks_command`; `tasks_details`→`tasks_details_20261119s6` (`task_actor` + `task_can_read`); `worktime_list` / `summary` / `calendar`→`worktime_rows` (`worktime_actor`); `employee_avatar_unreferenced`→`employee_avatar_allowed`.
  - All 13 `p_requester_id` overloads call `assert_requester`, so the requester equals the session's employee.
- 3 `app_private` helpers are executable by `authenticated` (`has_permission`, `can_read_location`, `can_read_plan`, used by RLS policies).
- **Tables:**
  - 50 public tables, all with RLS.
  - `anon` has **no** table grants.
  - `authenticated` has SELECT only on 5 tables, each with a SELECT policy.
  - The 45 policy-less tables have no client grants, so they are reachable only through RPCs.

**F.2 Rolled-back authorization probe on TEST:** 16/16 outcomes as expected (§D, РБ-028 row; deletion rights; anon; inactive; production-only crafter).

| Severity | Finding | Evidence | Impact | Required action |
|---|---|---|---|---|
| Critical | None found | — | — | — |
| High | None found | — | — | — |
| Medium | Email links have no reachable TEST origin; `INVITATION_APP_URL` can't be read; the only public 200 host is the **production** frontend | §E URL checks | Invitations / resets unusable on TEST; risk of TEST tokens opening the prod app if misconfigured | Owner: deploy TEST frontend; set the URLs and the Auth redirect allow-list; verify |
| Medium | Leaked-password protection disabled (previous finding, **unresolved**) | Advisor `auth_leaked_password_protection` | Weak / compromised passwords accepted | Enable in Auth settings (TEST, then production) |
| Medium — **fixed locally (rev. 2; staged, pending review)** | Rollback package unsafe for *partial* rollback on TEST: TEST applied 202611190006 (13:15:45) and 007 (13:15:50) **before** 005 (13:16:48), so the `task_validate_args` wrapper chain has permuted names (same bodies). Rolling back 007 alone drops 005's `RECURRENCE_MOVED` guard; after 005's rollback every `tasks_command` fails (calls the missing `…_s6`) until 004 is rolled back. The full 007→004 sequence still ends correct. | §G.4 catalog diff; rollback files `202611190004/5/7_rollback.sql` | Broken Work module during or after a partial rollback | Document the TEST order in the README, or make the rollbacks order-aware; test in TEST order |
| Low | `public.set_updated_at` has a mutable search_path (previous finding, **unresolved**) | Advisor | Low (SECURITY INVOKER trigger) | `ALTER FUNCTION … SET search_path` in a reviewed migration |
| Low | Signed URLs stay valid ≤ 300 s / ≤ 60 s after deletion or permission loss | `TaskAttachments.jsx:35,80`, `Files.jsx:30` | Short exposure window | Accept and document, or shorten the preview TTL |
| Low | 5 Edge functions with `verify_jwt=false`; `employee-access`, `tasks-maintenance` and `invite-employee` authenticate internally (Bearer + `getUser` / shared secret). `pin-login` and `manage-employee-pin` (v11 / v12, deployed 29–30.09 from another developer's machine) were **not re-reviewed** | `list_edge_functions` | Unknown drift for the PIN functions | Compare deployed PIN functions with the repo |
| Low | Legacy `invite-employee` still deployed (non-functional on TEST) | RPC missing | Attack surface / confusion | Remove after review |
| Low | Storage INSERT lets users with `tasks.access` upload allowed-type files (≤ 20 MB) into their own folder without registering them; orphan cleanup not verified | Policy `tasks_file_insert` | Storage abuse / orphans | Add orphan cleanup or document |
| Low | Password rules differ: invitation ≥ 10 chars + letter + digit; reset UI ≥ 12 | `employee-access-handler.js` `passwordProblem`; `LoginScreen.jsx` | Inconsistent UX / policy | Align with the Auth minimum |
| Low | Manager refusal message names only «employee i su-chef» although a crafter is allowed | T probe | Misleading | Fix the text |
| Info | 51 «RLS enabled, no policy» advisories: safe by design (no client grants; RPC-only access) | §F.1 | — | Keep documented (D-79) |
| Info | 82 «authenticated SECURITY DEFINER» advisories: all reviewed and gated | §F.1 | — | Keep documented |
| Info — **resolved (rev. 2)** | `authenticated` has USAGE on `app_private` | Live REST call with `Content-Profile: app_private` → 406 `PGRST106` (only `public`, `graphql_public` exposed) | None | — |
| Low (new) | Auth email currently goes through Supabase's **built-in** mailer (rate-limited, for testing only) | 22.11 `mail.send` from a Supabase sender | Unreliable delivery at volume; not acceptable for production | Configure custom Auth SMTP (TEST, later production) and verify one controlled send |
| Info (new) | Deleting a linked Auth user in the Dashboard fails with HTTP 500 (`Employees_auth_user_id_fkey`, ON DELETE RESTRICT) — observed 23.11 21:04:55 UTC, nothing changed | auth log `DELETE /admin/users/<uuid>` 500 | Confusing Dashboard error; data protected by design (У-018) | Unlink / deactivate the employee first (runbook) |
| Low (new, docs) | Session-12 timestamps «20:05–22:30 UTC» in `plan2-execution-log.md` and `plan2-test-verification-2026-11-21.md` §5 are wrong (the session ended ≈ 21:00 UTC) — written by the audit agent | file text vs clock | Misleading record | Correct to «20:05–21:00 UTC» before committing |
| Info | The Supabase CLI labels the TEST project environment as "production" | CLI target line | Tooling confusion | Keep ref-based guards |
| Data | 12/14 TEST employees lack an email (9 active, 7 linked); РБ-028 requires it for login | T | Those users can't use email login | Owner supplies data; no invented values |

Email enumeration: the reset UI answers generically; `accept_check` reveals the email only for a valid token; `EMAIL_TAKEN` is visible only to authorised administrators.

## G. Database and migration results

1. **TEST project:** `meuzkduxttjcuiynsnaa` ("Zagotowki - UAT"), PostgreSQL 17.6, server TZ UTC. Production `ssheqxdgsmndiutthxvd` was not accessed. Only the public production frontend bundle was fetched, to identify its target.
2. **Migration history:**
   - 57 local files, 53 remote rows, 41 matched by version.
   - The guard's own `classify()` (`scripts/migration-push-guard.mjs`) applied to the MCP list gives: 16 classified, **0 unclassified pending, 0 unclassified remote-only, 0 stale**.
   - Plan 2 + 202610280001 + 210001–3 are recorded under apply-time versions: 12 remote-only rows, which form the interlock.
   - `202610260002` is **not** recorded (superseded); `202610070001` and `202610100001/2` are excluded.
   - The CLI guard run itself is BLOCKED (`AccessTokenRequiredError`); the guard and manifest are unchanged.
   - No push, repair or apply was run.
3. **Schema consistency** (the TEST-shaped chain replayed into a throwaway PG18, then fingerprints compared with TEST):
   - Columns 592, indexes 163, triggers 32, policies (5) and client grants: **identical**.
   - Functions: TEST has `public.rls_auto_enable()` extra (Supabase platform, not client-executable).
   - 3 `task_validate_args*` rows differ only by name order (G.4).
   - Constraints differ by PG18 NOT-NULL constraint rows (a version artefact); `service_role` grants are platform defaults.
4. **Application-order divergence:**
   - Actual TEST order: 001, 002, 003, 004, **006, 007, 005**, 008, 210001–3.
   - TEST chain: `task_validate_args` (005 wrapper) → `_s4` (007 wrapper) → `_s6` (006 wrapper) → `_s5` (004 wrapper) → `_s3`.
   - A fresh replay gives 007 → `_s6` (006) → `_s5` (005) → `_s4` (004) → `_s3`.
   - Runtime behaviour is equivalent (every wrapper runs). Rollback impact is in §F.
   - D-68 notes that "005 runs last" but not the rollback consequence.
5. **Rollback evidence:**
   - All 12 Plan 2 / remediation rollbacks plus `202610280001_rollback.sql` exist.
   - Tested **locally** (PGlite catalog-exact; PG18 full reverse sequence byte-identical; re-run today inside `npm test`).
   - **Not executed on TEST** (by design). Revision 2: the 004–007 rollbacks are order-independent and **tested in TEST's application order** (`tests/plan2-rollback-test-order.test.mjs`, catalog-exact after 007 / 006 / 005 / 004; fails on the previous files).
   - `202610280001` rollback: local only.
6. **Persistence of today's probe:** only sequence advances (e.g. `Tasks_id_seq` last value 151; no row with id 151 exists). All row counts are unchanged; the temporary functions are gone.
7. **Backup:** the last verified backup is 21.11 13:13 UTC (before Plan 2 001–008); none after 210001–3. Not a prerequisite for this audit, per the owner.

## H. Test results

| Test | Command | Environment | Passed | Failed | Skipped | Result |
|---|---|---|---:|---:|---:|---|
| Lint | `npx oxlint` | local | — | 0 | — | PASS |
| Build (production mode) | `npx vite build` | local, `.env` = TEST | — | 1 | — | **Refused by the build-safety guard (correct)**: production requires the PROD URL |
| Build (TEST) | `npm run build:uat` | local | ✓ | 0 | — | PASS (warning: `index` chunk 705 kB > 500 kB) |
| Unit / integration | `npm test` (node --test, 70 files) | local; PGlite + **real PG18** throwaway clusters | **312** | 0 | 0 | PASS (rev. 2; 126 s while the browser suite ran in parallel) |
| Browser | `playwright test --config <scratch>/audit.config.mjs` (repository specs only, port 5174) | local Vite, **mocked** Supabase | **291** | 0 | 6 | PASS (rev. 2: 2.8 min). The 6 skips are intentional `test.skip` for the hidden Reports / Schedule screens |
| Tasks DB | `node tests/tasks-database.mjs` (= `test:tasks:db`) | **docker-exec shim → native PG18** (not the Docker harness); replays **all** migrations (incl. TEST-excluded 202610070001 / 100001 / 2) | 172 checks | 0 | — | PASS |
| Access DB | `node tests/access-database.mjs` | shim / PG18 | 64 | 0 | — | PASS |
| Audit DB | `node tests/audit-postgres.mjs` | shim / PG18 | ✓ | 0 | — | PASS |
| Orders DB | `node tests/orders-database.mjs` | shim / PG18 | 318 | 0 | — | PASS |
| Organization DB | `node tests/organization-database.mjs` | shim / PG18 | 58 | 0 | — | PASS |
| PIN DB | `node tests/pin-database.mjs` | shim / PG18 | 70 | 0 | — | PASS |
| Production upgrade | `node tests/production-upgrade.mjs` | shim / PG18 | 126 | 0 | — | PASS |
| Processes DB | `node tests/tasks-processes-database.mjs` | shim / PG18 | 105 | 0 | — | PASS |
| Plan-items migration | `node tests/plan-items-migration.mjs` | PGlite | ✓ | 0 | — | PASS |
| Manager-email DB | `node tests/manager-email-database.mjs` | shim / PG18 | — | **1** | — | **FAIL**: EPIPE after psql errors (`Upgrade already prepared or unsupported schema…`). Fails identically on pre-Plan-2 commit `319f396`: pre-existing; tests the legacy production upgrade package; cause **unresolved** (possibly environment-specific without the original Docker image) |
| Production-release DB | `node tests/production-release-database.mjs` | shim / PG18 | — | **1** | — | **FAIL**: same as above; pre-existing; unresolved |
| Worktime DB | `node tests/worktime-database.mjs` | shim / PG18 | — | **1** | — | **FAIL**: `summary` misses employee 5 (`WORKTIME_DENIED` in the log). Same on `319f396`: pre-existing; cause **unresolved** (product defect vs fixture not established) |
| Schema fingerprint | `scratchpad/audit/replay-fingerprint.mjs` + MCP | local PG18 vs **real TEST** | 5/7 areas identical | — | — | PASS (differences explained, §G.3) |
| Migration guard | `node scripts/migration-push-guard.mjs --project-ref meuzkduxttjcuiynsnaa` | CLI → TEST | — | — | — | **BLOCKED** (no CLI token); offline `classify()` on the MCP list: PASS |
| Authorization probe | MCP SQL, `DO` block forced to roll back | **real TEST** | 16/16 expected | 0 | — | PASS (rollback verified) |
| RB-024 chain | MCP read-only SQL + logs | **real TEST**, scheduled | ✓ | — | — | PASS (S) |
| Type check | — | — | — | — | — | **Not configured** (JS project; `tsc` absent) |

Comparison with earlier numbers:
- Unit: 307 → 309 (process-builder tests) → **312** (revision 2: `work-views-scope` 2, `plan2-rollback-test-order` 1).
- Browser: 287/6/1-flaky → 291/6/0 (the Orders flake did not recur).
- `test:tasks:db`: 172 PASS.
- The same 3 standalone scripts still fail.

Test runs rewrote 12 tracked `tmp/*/screenshots/*.png`; all were restored from HEAD.

## I. Outstanding issues and required actions

1. **Before the developer reviews the code (recommended; nothing blocks):**
   - Review the staged order-independent 004–007 rollbacks and `supabase/rollback/plan2/README.md` (D-83).
   - Correct the session-12 timestamps in `plan2-execution-log.md` / verification record §5 («20:05–22:30» → «20:05–21:00 UTC»).
   - Fix the manager refusal message text.
   - Optionally add tests for: concurrent re-parent / completion; 5th-weekday and TZ-change recurrence cases. (У-001 / У-002 tests now exist.)
2. **Before deployment to TEST:**
   - SMTP on the TEST `employee-access` function (`MAIL_TRANSPORT=smtp`, `SMTP_*`) and TEST Auth SMTP.
   - A reachable https TEST frontend origin, with `INVITATION_APP_URL` / `APP_URL` and the Auth Site URL / redirect allow-list (not the production domain).
   - Enable leaked-password protection.
   - Fix `set_updated_at` search_path.
   - Decide on removing `invite-employee`; compare the PIN functions with the repo.
   - Triage the 3 failing DB scripts.
   - Take a fresh verified backup before any further TEST migration.
3. **After deployment to TEST:** see the checklist in §J.
4. **External dependencies / configuration:**
   - Owner: SMTP credentials and an explicitly named test inbox.
   - Vercel TEST deployment (currently SSO / 410).
   - Supabase Auth settings access.
   - A CLI login for the migration guard.
   - Emails / managers for the 12 employees without an email (owner decision).
5. **Production (out of scope until separately authorised):**
   - РБ-029 per `plan2-production-readiness.md`.
   - Decisions on `202610070001`, `202610100001/2`.
   - Production SMTP / Auth configuration.
   - Production backup and smoke test.

## J. Final acceptance decision

**CONDITIONALLY ACCEPTED FOR CODE REVIEW.**

- **Why it can go to review:**
  - The implementation covers Task 1 and Task 2 functionally.
  - Server-side rules are enforced and verified on TEST.
  - The real scheduled RB-024 run succeeded.
  - No critical or high security finding.
  - Tests are green except 3 pre-existing DB scripts.
- **Conditions:** the §I.1 items, and transparency about §I.2 (email delivery, app origin, rollback-order note) before any deployment.
- **What this is not:** this is a code-review readiness decision, not deployment approval.

**Check after the developer's review and the eventual TEST deployment:**

1. **Shell:** header, account menu (Адмін панель only there), sidebar, mobile drawer, Reports / Schedule unreachable by URL.
2. **List:** default Show Closed off; reload keeps it; sign-out (also from another module) resets it; another account starts with it off.
3. **Filters:** multi-select filters; counters aligned at 1 / 3 digits on 375 px; Backlog create / filter.
4. **Task details:** activity collapsed; checklist edit / reorder persisted; comment edit / delete / tombstone; attachments open / download / delete; preview.
5. **Trash:** delete with exact count; trash (deleter vs director view); restore; signed URL refused after deletion.
6. **Recurring:** create a template from Create (type switch keeps the title); instances appear with ↻ and the group label; deactivate / reactivate.
7. **Admin panel:** profile edit after a versioned structure move does **not** revert department / manager (D-56 fix); manager sees only the canonical form with production roles.
8. **Email:** invitation email received in the named test inbox → link opens the TEST app → password set → email login; resend invalidates the old link; expired link refused; password reset email + expired link.
9. **Deactivation:** deactivated user's open session is refused at once.
10. **Process builder:** Step 2 delete, no legacy warning for new processes, error cleared on close.
11. **Language:** Polish strings throughout.

## K. Evidence and changed files

- **Documents read in full:** `task1.md`, `task2.md`, `plan.md`, `plan2.md`.
- **Documents consulted:** `docs/work-module-decisions.md` (D-56, D-58, D-66, D-68, D-75, D-79…D-82), `docs/implementation/plan2-final-acceptance-2026-11-21.md`, `supabase/rollback/plan2/README.md`, `supabase/migration-status/meuzkduxttjcuiynsnaa.json`, `backups/test/plan2/20261121-131315-UTC/{manifest.json,restore-verification.md}`.
- **Code inspected:**
  - `src/auth/{AuthGate.jsx,LoginScreen.jsx,listState.js}`
  - `src/tasks/TasksApp.jsx`
  - `src/tasks/admin/{AdminScreen.jsx,currentStructure.js,accessApi.js}`
  - `src/tasks/components/TaskAttachments.jsx`
  - `src/tasks/components/ui/TasksSelectEnhancer.jsx`
  - `vite.config.js`, `scripts/lib/build-environment.mjs`, `scripts/migration-push-guard.mjs`
  - `supabase/functions/_shared/{employee-access-handler.js,invite-handler.js}`
  - `supabase/config.toml`, all migration file names, the rollback files 004–007
  - `tests/helpers/local-pg.mjs`, the DB test headers, and the test titles of all key suites.
- **TEST objects inspected (read-only):**
  - `cron.job`, `cron.job_run_details`, `net._http_response`
  - `app_private.{maintenance_runs,maintenance_settings,tasks_maintenance_tick,actor,task_actor,task_file_read,task_trash_visible,task_trash_readable,task_can_delete,worktime_rows,role_permissions,has_permission,role_has_permission,assert_requester,mail_outbox,employee_access_events}`
  - `public.{Tasks,Task_events,Task_notifications,Recurring_templates,Recurring_task_templates,Task_deletion_operations,Task_files,Employees,tasks_list,tasks_storage_select,tasks_details}`
  - `pg_policies`, `storage.buckets`, table / function grants, advisors (security), Edge function list + `employee-access` source, logs (`function_edge_logs`, `auth_logs`, `auth_audit_logs`).
- **TEST changes:** none persistent (one rolled-back probe; sequences advanced only).
- **External requests:** HTTP GETs to 4 public Vercel URLs and the production bundle (no user data sent).
- **Files created by this audit:**
  - `docs/implementation/final-audit-2026-11-23.md` (this report).
  - Scratchpad working files outside the repository: notes, logs, comparison scripts, the Playwright audit config. A throwaway PG18 cluster in the scratchpad was started and stopped.
- **Revision 2 (21:03 UTC):** re-checked git (all changes now **staged by the owner**, nothing committed), TEST identity, email activity (auth logs 21.–23.11, `auth.users` timestamps, outbox, access events), the 22.11 preview URL, advisors, migration list; re-ran `npm test`, browser, lint, `build:uat`, production-mode guard and all 12 DB scripts. No TEST change; no Dashboard / Auth / SMTP change; the owner's concurrent Dashboard action at 21:04:55 UTC (refused deletion) was only observed.
- **Files modified in revision 2:** only this report (now differs from the staged version). Revision 1 modified no repository file except creating this report; the acceptance session in between changed the rollback scripts, README, two new tests and the Plan 2 documents (all staged by the owner).
- **Files modified in the repository (revision 1):** none.
  - `dist/` was rebuilt by `build:uat` (git-ignored).
  - 12 screenshot PNGs rewritten by the test run were restored byte-identical from HEAD.
  - The user's pre-existing changes (`screens/prompt2_ui.md` deleted; `screens/prompt2_11ui.md`, `screens/prompt2_12.md` untracked) are untouched.
