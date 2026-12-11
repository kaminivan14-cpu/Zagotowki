# Work module — Stage 3 (РБ-030 … РБ-041): Phase 0 audit

Date: 2026-12-10. Target: TEST/UAT `meuzkduxttjcuiynsnaa` (read-only during the audit). Production: not accessed.
Sources read: `task3.pdf` (17 pages, rendered page by page; text + the three embedded screenshots), `plan3.md`
(§0–§14), `task2.md`, `task1.md`, `plan2.md` / `plan.md` (methodology: migration guard, fingerprint gates, rollback
files, decision log), `screens/prompt3_1.md`. Repository: branch `feature/TASK2-claude-implementation` at `14531fa`
(clean tree apart from the three new Stage 3 inputs). No `AGENTS.md` / `CLAUDE.md` in the repository.

## 1. Visual reference inventory (`task3.pdf`)

| PDF page | Requirement | What the image shows | Implementation implication |
|---|---|---|---|
| 3 | РБ-030 / РБ-031 | Task #226 card (`zagotowki-f6a94.web.app/?task=226`): title on the left, «Позначити виконаним» + «Розпочати завдання» on the right, an inline confirmation block («Завершити задачу без запуску таймера? … Чек-лист і залежності мають бути виконані», checkbox «Підтверджую…», «Скасувати» / «Підтвердити виконання») stretches the header; chips row under it; sidebar: Створити завдання, Робота, Планування, Процеси, Завдання, Періодичні завдання; header «‹ Модулі» | Compact two-row header; confirmation as a popover over content; remove the mandatory checkbox; sidebar order and the «‹ Модулі» link change (РБ-040/041) |
| 4 | РБ-031 | Same card after confirming: yellow banner «Спочатку виконайте всі пункти переліку» with «Повторити дію» at the top of the card and again on the page under the modal; subtasks 2/2 done, checklist 0/2 | Checklist must not block; business errors once, near the action, without «Повторити дію» |
| 9 | РБ-035 | «Релевантні мені», «Показати закриті» off: #89 «Виконано» and #90 «Скасовано» are shown as `контекст` rows above active children | Closed tasks never appear as context when «Показати закриті» is off; promote active children with «↑ #89 … (виконано)» |

The screenshots come from a Firebase Hosting deployment (`zagotowki-f6a94.web.app`, `firebase.json` rewrites `**` →
`/index.html`), next to Vercel (`zagotowki.vercel.app`, no `vercel.json`). Relevant for РБ-040.

## 2. Requirement traceability matrix

| Req. | Existing implementation | Gap | Change | Files / components | DB objects | Tests | Risks | Class |
|---|---|---|---|---|---|---|---|---|
| РБ-030 | `TaskDetailsDialog` header: title left, `TaskActions` (start / mark completed) right, inline confirm form under the buttons; chips row | header grows with the confirm block; empty states are separate paragraphs | two-row header (number + title + actions / status, priority, category chips + «Незавершених підзавдань: N»); confirmations in a popover; compact one-line empty states | `TaskDetailsDialog.jsx`, `TaskActions.jsx` (replaced), `task-workspace.css` | — | browser layout (1920×1080 + responsive), no layout shift when the popover opens | layout regressions | frontend only |
| РБ-031 | `mark_completed` refuses `CHECKLIST_INCOMPLETE`, requires `confirmed:true` (checkbox); error shown in the card **and** page-level `<p role=alert>` with «Повторити дію» | checklist blocks; duplicate error; retry for business errors | completion = status move to Done (server: only U-003 + dependency gate, checklist never blocks); client warning «У чек-листі N невиконаних пунктів. Все одно завершити?» + «Додатковий час не буде записано» line when no timer session; business errors once, in the card, with a link to the section; «Повторити дію» only for technical errors | `TasksApp.jsx` (error routing), `client.js`, card | status command (new) | DB: checklist does not block, subtasks block; browser: one message, no retry | duplicated errors elsewhere | server + frontend |
| РБ-032 | statuses `backlog/unplanned/planned/in_progress/paused/completed/cancelled` (+ unused `draft/pending_approval/blocked`); changes only through `start_task` / `mark_completed` / `complete` / `plan` / `set_backlog` / `cancel` (timer-coupled) | no canonical 5+2 model, no transition graph, no in-place change | canonical codes `backlog, todo, in_progress, review, completed (=Done), on_hold, cancelled`; one `status` command + DB trigger enforcing the graph for every writer; `paused_from_status`; activity `TASK_STATUS_CHANGED` + notifications; list and card status controls; data migration `planned/unplanned → todo` with a prior-value table | new migration, `TaskTreeTable`, `TaskDetailsDialog`, `labels.uk.js`, filters | `Tasks` (constraint, column, trigger), `task_notify`, `tasks_list`, `task_progress` | every allowed / forbidden transition through the RPC; timer untouched; migration on a copy | legacy writers write old codes → normalisation in the trigger | data migration + server + frontend |
| РБ-033 | multi-select only for status / priority (`statuses`, `priorities`); assignee / category single | assignee / category / department multi-select, «Не вказано», search, inactive via search, counts | `tasks_list` accepts `assignees`, `categories`, `departments` arrays (+ `none`); same on `tasks_recurring_list`; multi-select UI with search and counts | `TaskFilters.jsx`, `taskFilters.js`, `RecurringScreen.jsx` | `tasks_list`, `tasks_recurring_list` | OR within / AND between; counters = rows | hierarchy context leaks | server + frontend |
| РБ-034 | `Tasks.department_id` exists but is an **automatic snapshot of the assignee's department** (set by create/assign/recurring/process; used by approval routing); not shown in the UI | no user-chosen optional department | new nullable `Tasks.task_department_id` → `Departments(id)` (same directory as РБ-028), `Recurring_templates.task_department_id`, `department_id` of a process step (definition); field in create / card / templates; list column (Вид) + filter; activity on change; archived (`active=false`) shown «(архів)», not selectable | create dialog, card, recurring dialog, process wizard, list | `Tasks`, `Recurring_templates`, `rt_*`, process launch | create without, set later, filter, archived label, no inheritance | confusing two department columns → documented | data model + server + frontend |
| РБ-035 | `tasks_list` adds every readable ancestor of a matching task as context, including closed ones | closed tasks appear as context | with «Показати закриті» off the ancestor chain stops at closed tasks; a promoted row carries `parent_ref` («↑ #89 … (виконано)») only when the parent is readable; counters from the visible set; overdue excludes `on_hold` | `TaskListScreen`, `TaskTreeTable` | `tasks_list` | #89/#90 not shown; promoted children; counts | — | server + frontend |
| РБ-036 | `TrashScreen` exists (opened from the account menu); `tasks_trash()` returns title, subtasks, deleted_by, deleted_at, days_left, restore | not in the sidebar; no toast with undo; no search / sort | sidebar entry at the bottom (account-menu entry kept, see §6.3); search + sort (title, date) in the screen; toast «Завдання переміщено в кошик» with «Скасувати» (restore the operation) and «Відкрити кошик» | `WorkSidebar`, `navigation.js`, `TrashScreen`, delete flows | `tasks_trash` reused | delete → toast → undo; trash permissions | — | frontend |
| РБ-037 | `tasks_recurring_list(jsonb)` without view modes | modes Мої / Команди / Релевантні / Всі, default Мої, session persistence, counters, filters | `view` parameter + counts; filters from РБ-033 | `RecurringScreen.jsx` | `tasks_recurring_list` | four modes, default | template tree context | server + frontend |
| РБ-038 | process steps open in the ordinary card; server permissions `task_can_edit` apply (verified on UAT: #117 → administrator #1 and owners #10/#14 `edit:true`); the card has no process-specific lock (#117 is read-only today only because it is `cancelled`) | department and status fields missing; no helper when a dependency blocks a status | covered by РБ-032/034 + dependency tooltip | card | — | admin assigns self to an active step (ROLLBACK on UAT) | — | already correct (U-028); finishing touches |
| РБ-039 | `process_launch` creates one top-level task per step (`source_namespace='process:<run>'`), no root | steps clutter the list | `Process_instances.root_task_id` (unique); launch creates the root (title «<name> — dd.mm.yyyy», assignee = run owner = template responsible else launcher) and the steps as its children in template order; root readable by step participants (context only); migration of active runs | process launch, `tasks_list`, `ProcessView`, `TaskTreeTable` | `Process_instances`, `Tasks`, `task_can_read`, launch | new launch 1 root + N steps; migration dry run; completed runs untouched | high: structural data migration | data migration + server + frontend |
| РБ-040 | single SPA; modules chosen in state (`ModuleShell`); no URL routes except `?task=` | no Work-only entry | `/robota/` second static HTML entry (works on Firebase and Vercel without hosting changes) → Work-only shell: no «‹ Модулі», no module selector, landing «Завдання»; `?view=` routing inside Work, unknown/other-module views → tasks; invitation / reset links follow the entry | `main.jsx`, `vite.config.js`, `index`/`robota/index.html`, `AuthGate`, `ModuleShell`, `TasksApp`, `employee-access` (entry path) | Edge `employee-access` (UAT) | both entries | Auth redirect allow-list must include `/robota/` (dashboard, not readable here) | frontend + Edge |
| РБ-041 | sidebar: Робота, Планування, Процеси, Завдання, Періодичні; default screen `work` | wrong order, pages still reachable | sections: Завдання, Періодичні, Процеси (+ Кошик at the bottom); `work` / `planning` resolve to `tasks`; code and data kept | `navigation.js`, `WorkSidebar.jsx`, `TasksApp.jsx` | none | menu order; redirects | approvals inbox lives on the Planning page (§5) | frontend only |

## 3. Data inventories (UAT, 2026-12-10)

### 3.1 Task statuses (РБ-032 / П-10)

| Stored value | Tasks | in trash | → new |
|---|---|---|---|
| `planned` | 88 | 0 | `todo` |
| `unplanned` | 36 | 0 | `todo` |
| `completed` | 13 | 0 | `completed` (Done, code kept) |
| `cancelled` | 10 | 6 | `cancelled` |
| `backlog` | 2 | 0 | `backlog` |
| total | 149 | 6 | |

No unknown values. `in_progress`, `paused`, `draft`, `pending_approval`, `blocked` are allowed by `Tasks_status_check`
but used by no row. Predicted after migration: `todo` 124, `completed` 13, `cancelled` 10, `backlog` 2.

### 3.2 Process runs (РБ-039 / П-10)

| Run | Finished | Launched | Owner (root assignee) | Template version | Steps | Shape | Dependencies | Events | Comments | Checklist |
|---|---|---|---|---|---|---|---|---|---|---|
| 4 | no (active) | 2026-10-07 | #1 | 1 | 32 | all top-level, 0 nested, 0 parent outside the run | 54 | 151 | 0 | 0 |
| 7 | no (active) | 2026-11-22 | #14 | 1 | 32 | same | 54 | 166 | 1 | 3 |
| 8 | no (active) | 2026-12-07 | #10 | 1 | 32 | same | 54 | 150 | 0 | 0 |

Completed runs: none. Template steps are grouped in `stages` and never nested inside other steps (all 16 versions
checked), so «вкладеність кроків» = stage grouping only: steps become direct children of the root in template order
(stage order, then step order = task id order), the stage stays in `source_metadata.stage`. This keeps the РБ-039
acceptance «5 кроків → 0/5».

### 3.3 Closed parents with active children (РБ-035)

| Parent | Status | Source | Active children |
|---|---|---|---|
| #90 | cancelled | manual | #91 (unplanned), #94 (unplanned) |

Cause: cancelling never required finished children (U-003 constrains completion only); not a U-003 violation. Not
changed; listed for the owner. (#89 has no active child any more.)

### 3.4 Departments (РБ-034)

`public."Departments"(id, code, name, active)`: 7 rows, all active (marketing, finance, it, quality, hr, operations,
production). Archival = `active=false` (no deletes). `Tasks.department_id` is filled on 76 tasks (department 6) as the
assignee's department snapshot; it stays as it is.

### 3.5 Other

Approval requests: 0 ever created; timer sessions: 9 (0 open); tasks with a planned date: 96; recurring templates: 4;
trash operations: 5.

## 4. Dependency report — Work / Planning pages and other modules (РБ-040 / РБ-041 / У-034)

| Piece | Used by | After Stage 3 |
|---|---|---|
| `WorkScreen` (execution page) | Work section «Робота» only; RPC `tasks_details`, commands `start_task`, `complete`, `end_of_day`, `checklist_toggle` | route disabled → «Завдання»; file kept |
| `PlanningScreen` | Work section «Планування» only; `tasks_planning`, `tasks_assignable_people`, `tasks_recommendations`, `tasks_approvals`, `balance`, `recommendation_resolve` | route disabled; file kept. **The approvals inbox (`tasks_approvals`) is only reachable from this page** — 0 approval requests on UAT, and no UI creates requests (`request_creation` is API-only) |
| `tasks_execution_state` | `TasksApp` (critical-task dialog, locations) | kept |
| `Task_work_sessions`, `Task_work_contexts` (timer) | execution commands, reports (disabled screens), worktime | kept; status changes never touch them (У-023); timer start/stop commands added for the card |
| `Tasks.planned_date / planned_start_at / planned_order` | planning, load balancer, recurring and process launch (dates) | kept; no UI to edit in Stage 3 |
| Other modules | Orders, Production («Заготівки», own `src/components/PlanningScreen.jsx`), Audit, Worktime share `Employees`, `Departments`, `Locations`, `auth_capabilities`, `ModuleShell`, Supabase Auth | untouched; the old entry keeps them |
| Work → other modules | `ModuleShell` (module switch), `WorkHeader` «‹ Модулі», Worktime provider/panel | hidden in the Work-only entry |

Physical deletion of Work/Planning code, tables or RPCs is **not** part of Stage 3 (needs a separate approval).

## 5. Specification issues and decisions taken (to be confirmed by the owner)

1. **П numbering.** The question table has П-7…П-14; the body also cites П-15 (= cancelled excluded from progress, same
   as table П-13) and П-16 (= old link keeps all modules, same as П-14); РБ-039 cites П-11/П-12 for regrouping and
   root assignee, but the table's П-11 is «Review → Done» and П-12 the URL. Handling: the explicit body rules of
   РБ-039 apply (active runs regrouped; root assignee = responsible else launcher); the table defaults apply to
   Review → Done (anyone with edit right), URL, cancelled progress and the old link. IDs are not renumbered.
2. **РБ-036 «залишаємо там де є».** Kept the existing account-menu entry and added the sidebar entry at the bottom
   (РБ-041 lists it in the menu order).
3. **РБ-038 «швидше за все не валідно».** Reproduced: the server already applies the ordinary rule (administrator /
   owner `edit:true` on process step #117); no process-specific lock in the card. Marked «already correct»; the
   remaining items (department, status, dependency hint) come with РБ-032/034.
4. **РБ-040 / П-12 URL.** Recommendation: path `/robota/` on the existing domain (same origin → shared Supabase session
   and storage, no DNS, works on Firebase and Vercel as a static second entry). Subdomain needs DNS, hosting domains,
   Auth redirect allow-list entries and gives a separate session. The Supabase Auth redirect allow-list must contain
   the `/robota/` URL (not readable with the available tools; check before go-live).
5. **All children cancelled.** Progress has no eligible child → shown as «—» like a task without children (U-005).
6. **Reopening Done.** П-8 «назад — на будь-який попередній» is applied to Done as well (Done → Review / In progress /
   …) for users with the status right; completion time is cleared.
7. **Archived departments.** Existing references are kept and shown «(архів)»; archived departments cannot be newly
   selected.
8. **Who may change status.** Users with the task edit right **and the assignee** (the assignee's existing right to
   start / complete their own task is preserved); cancel only author, director, administrator (owner ⊇ administrator).
9. **Approvals inbox** (§4) loses its page with Planning; flagged for the owner, no data affected (0 requests).
