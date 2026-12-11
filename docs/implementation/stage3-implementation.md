# Stage 3 — Work module (РБ-030 … РБ-041): implementation record

Owner task: `screens/prompt3_1.md` (2026-12-10). Scope: UAT database `meuzkduxttjcuiynsnaa` only; frontend local,
not deployed; nothing committed or pushed. Phase 0 audit: `docs/implementation/stage3-audit.md`. Decisions:
D-90 … D-102 in `docs/work-module-decisions.md`.

## 1. Data model and server architecture

| Migration | Content | UAT history row |
|---|---|---|
| `202612100001_stage3_status_model` | status codes, `paused_from_status`, transition rules + trigger, `status` / `timer_*` commands, П-9 cancel rule, notifications, anchor patches of the readers of the old codes, `tasks_one_running` dropped | `20261210184005` |
| `202612100002_stage3_task_department` | `task_department_id` (Tasks, Recurring_templates), `set_department`, create / recurring support, instance inheritance from the template | `20261210184025` |
| `202612100003_stage3_lists` | `tasks_list` (multi-select filters, closed-chain stop, `parent_ref`, `process_root`, `can_status` / `can_cancel`, departments), `tasks_details` (status / cancel rights, department, timer, process root), `tasks_recurring_list` (views + filters) | `20261210184039` |
| `202612100004_stage3_process_roots` | `Process_instances.root_task_id`, root creation on launch, read rule for roots, regroup dry run / execute functions | `20261210184052` |
| `202612100005_stage3_process_regroup` | data step: active runs regrouped (dry run reviewed first) | `20261210184116` |
| `202612100006_stage3_process_followup` | template / run department copied to new launches; process steps keep template order on equal sort keys in the list | `20261210200642` |
| `202612100007_stage3_compat_rules` | Stage 1–2 rules under the new model (D-103): process result check on Done, approval requests in Backlog, steps-only run list on the Processes page, `todo` readers (queue / balancer / planning), current task = open timer session | `20261210205511` |
| `202612100008_stage3_recurring_counts` | recurring status-tab counters follow the chosen view, search and filters (D-105) | `20261211055152` |
| `202612100009_stage3_subtask_status` | subtask rows of `tasks_details` carry the status-selector fields; the task card changes a subtask's status in place (D-106) | `20261211184848` |
| `202612100010_stage3_recurring_views` | recurring views (Мої / Команди / Релевантні мені) match a template through itself or any of its subtasks; participants count for «Релевантні мені» (D-107) | `20261211192722` |

Command routing: `public.tasks_command` → `app_private.task_validate_args` → `app_private.task_dispatch`. Stage 3 owns
**one** dispatcher layer (D-98): `status`, `timer_start`, `timer_stop`, `set_department`, `create` / `recurring_create` /
`recurring_update` with a department, the П-9 check of the old `cancel`, and the `process_launch` hook (root task +
departments). Everything else goes straight to the previous chain (`task_dispatch_20261128`); RB-021 replies keep their
own layer.

## 2. Status model (РБ-032, У-021 … У-024)

* Codes / labels: `backlog` Беклог, `todo` До виконання, `in_progress` В роботі, `review` На перевірці, `completed`
  Виконано; special `on_hold` Призупинено, `cancelled` Скасовано.
* Rules (`app_private.task_status_transition`, mirrored by `src/tasks/statusModel.js`; a unit test compares both for all
  392 combinations): forward one step, backward to any earlier primary status (Done → Review clears `completed_at`),
  On hold only from To do / In progress / Review and resumed only into `paused_from_status`, Cancelled from anything
  but Done, reopened only into To do, generated (recurring / process) tasks never into Backlog.
* Rights: status = edit right or assignee; cancel = author, director, administrator, owner; reason (optional, ≤ 2000)
  only for On hold / Cancelled.
* Server checks on `status`: version, rights, transition, assignee required to leave Backlog, dependencies before In
  progress / Done, direct subtasks before Done (U-003 / U-031 — On hold children block, Cancelled do not). The checklist
  never blocks (П-7); the response carries `checklist_open`.
* Activity `TASK_STATUS_CHANGED {from, to, reason, paused_from}`; notifications use the existing kinds (completed,
  cancelled, reopened, paused, resumed) or `TASK_STATUS_CHANGED`; no self-notification.
* Timer: `timer_start` / `timer_stop` (assignee only; one open session per person). Status changes never touch it.

### Status migration (UAT, 2026-12-10)

| Old value | New value | Tasks |
|---|---|---|
| `planned` | `todo` | 88 |
| `unplanned` | `todo` | 36 |
| `backlog`, `completed`, `cancelled` | unchanged | 2 / 13 / 10 |

Every changed task's original value is stored in `app_private.migration_202612100001_status` (rollback restores the
exact value). No unknown value existed (the migration refuses with `STATUS_UNKNOWN_VALUES` otherwise). After: `todo`
124 (+3 process roots = 127), no obsolete value.

## 3. Department (РБ-034)

Optional `task_department_id` → `Departments` (employee directory, archival = `active=false`); empty by default; set
in creation, the card, recurring templates (copied to future unedited «До виконання» instances) and process templates
(step «Відділ» or the run «Відділ» → new launches); never inherited by subtasks; list column (switch in «Вид») and
filter. Archived departments stay on existing records, shown «(архів)», cannot be newly chosen. The older
`Tasks.department_id` (assignee snapshot for approval routing) is unchanged.

## 4. Lists and filters (РБ-033, РБ-035, РБ-037)

* `assignees` / `categories` / `departments` arrays (ids + `"none"`), OR inside, AND between; same on Recurring Tasks.
  Inactive employees hidden in the picker unless searched or selected; counts shown next to each filter name; «Скинути
  фільтри» clears everything.
* «Показати закриті» off: closed tasks never appear, not even as context; an active child of a closed parent is a
  top-level row «↑ #89 Назва (виконано)»; counters exclude hidden tasks.
* Recurring Tasks: views Мої / Команди / Релевантні мені / Всі (default Мої, session memory), chosen from the page
  title exactly like «Завдання» (dropdown with description and counter), matching templates plus the minimum parent chain.
* Filter dropdowns stay inside the viewport on every width (D-104).

## 5. Process runs as root tasks (РБ-039)

Launch → steps (unchanged engine) → root «<run name> — dd.mm.yyyy», assignee = run owner (template responsible person
when configured, else the launcher), status To do, deadline = end of the run's deadline day, `source_type='process'`,
`source_metadata.process_root`. Steps become direct children in template order (templates group steps in stages and
never nest steps). Root progress = direct steps (Cancelled excluded); the root cannot be Done while a step is open.
Readers of any step read the root (context only; other people's steps stay hidden). Processes page: a running run
opens its root; the run's step list and progress exclude the root (007).

### Regroup of active runs (UAT)

Dry run reviewed on UAT immediately before the data step: runs 4 / 7 / 8, 32 top-level steps each, no conflicts, no
nested / deleted steps, root assignees #1 / #14 / #10 active, 0 completed runs.

| Run | Root | Title | Assignee | Children | Progress |
|---|---|---|---|---|---|
| 4 | #269 | Введення нового меню — 07.10.2026 | #1 | 32 | 1 / 32 |
| 7 | #270 | Введення нового меню — 22.11.2026 | #14 | 32 | 0 / 30 (2 cancelled) |
| 8 | #271 | Введення нового меню — 08.12.2026 | #10 | 32 | 0 / 32 |

Unchanged (before = after): step fingerprint (status, assignee, deadline, version of every step)
`c2e6f987c1583835117587c1d17adc31`, events 467, comments 1, checklist 3, dependencies 162, notifications 1; no
duplicate roots; no completed run touched; 96 rows in `app_private.process_regroup_map` (previous parents).

## 6. Navigation, Trash, standalone Work entry (РБ-036, РБ-040, РБ-041)

* Sidebar: «Створити завдання», «Завдання», «Періодичні завдання», «Процеси». Landing = «Завдання».
  `?view=<section>` keeps the open section; `?view=work`, `?view=planning` or unknown values open «Завдання».
  WorkScreen / PlanningScreen, their RPCs and tables are kept (dependency report: stage3-audit §4).
* Trash: stays where it was — the account menu, labelled «Кошик» (owner review 2026-12-10: not in the sidebar); search
  by name, sort by deletion date, subtask column; toast «Завдання переміщено в кошик» with «Скасувати» (immediate
  restore) and «Відкрити кошик». Rights unchanged (У-011).
* Work entry `/robota/` (same origin): `robota/index.html` + `src/workEntry.js`. Work only — no module selector, no
  «Модулі», no Worktime panel; `/robota/<anything>` → `/robota/`; landing «Завдання»; same accounts, profile, language,
  notifications and admin panel. Password-reset links return to the page they were requested from; invitations sent
  from `/robota/` link to `/robota/` (`employee-access`, UAT v14). The old address is unchanged.
* Hosting: Firebase serves `robota/index.html` as a static file (and rewrites any other path to `index.html`, which
  also switches to Work mode on `/robota/…`); Vercel serves the static file. **Before go-live** the Supabase Auth
  redirect allow-list must include `<origin>/robota/` (not readable with the available tools).

## 7. Task card (РБ-030, РБ-031, РБ-038)

Header row 1: crumbs (if any), `#id`, title, actions (next status «→ …», timer, «⋯»). Row 2: status chip with the
selector, priority, category, urgency, process marker, «Незавершених підзавдань: N» (link to the section). The status
panel and errors float, so the header keeps its size. Empty description / subtasks / attachments are one line with
their action. Process steps follow the ordinary edit rules; only a running timer blocks reassignment.

## 8. Verification

* UAT server / API (real accounts, one transaction, rolled back): 56 / 56 checks (`scratchpad/live/s3/uat-s3-verify.sql`)
  — status chain, skip refusal, backward, pause / resume, not overdue while paused, timer untouched, П-9, notifications
  and no self-notification, reopen, Done rules, stale version, parent completion with paused / cancelled children,
  checklist warning only, department set / archived / not inherited, filters OR / AND / «Не вказано», process root
  context for a step assignee, administrator editing a process step (template unchanged), recurring views, trash
  rights. RB-021 reply checks re-run after Stage 3: all PASS.
* UAT after 007 (rolled back): 6 / 6 compatibility checks (two tasks In progress, critical start, process result rule,
  steps-only run list, queue) + approval flow not applicable on UAT data (no approver in the current organisation
  structure; covered by `tests/stage3-status.test.mjs`); the 56 checks re-run after 007: 56 / 56.
* Local frontend against UAT (no sign-in; Vite on port 5176 with the UAT URL / publishable key as process variables):
  both entries render the login; `/robota/orders?view=planning` → `/robota/?view=planning` (title «Робота»); a sign-in
  with a non-existent `@example.invalid` address reaches UAT Auth only and is refused (400). No other host contacted.
* Local: `npm test` (PGlite + real PostgreSQL helpers), `tests/stage3-*.test.mjs`, the real-PostgreSQL scripts
  (`tasks-database`, `tasks-processes-database`, `organization-database`, `access-database`, `audit-postgres`,
  `production-upgrade`), lint, `build:uat`, mocked browser suite — results in the final report.

### Defects found by the real-PostgreSQL scripts and fixed before release (D-103, 202612100007)

| Defect (after 001–006 on UAT) | Effect | Fix |
|---|---|---|
| `tasks_work_state` picked «the» In progress task with a scalar subquery | the module failed to load (refresh error) for anyone with two tasks In progress — newly possible in Stage 3 | current task = the task with the open timer session |
| critical start chose an arbitrary In progress task | wrong task paused, then «one open session» violation | same rule (open session) |
| `status → completed` skipped `task_result_check` | a process step needing a result could be completed without it | check added to the `status` command |
| `request_creation` wrote `pending_approval` | approval requests refused (`STATUS_RETIRED`) | request waits in «Беклог» with the approver |
| `tasks_processes` matched the root by run id | root shown as a step; run progress < 100 % | steps only |
| queue / balancer / planning calendar read old codes | `next` empty, balancer and calendar idle | read `todo` |

UAT had no person with two tasks In progress and no approval requests between the first apply (18:40 UTC) and 007
(20:55 UTC); a read-only check after 007 confirmed the module state loads for every such person (none at that time).

## 9. Known limitations / open items

1. Local frontend was not exercised while signed in to UAT (no UAT credentials available to the agent); UI evidence is
   the mocked browser suite plus the UAT server checks above.
2. Supabase Auth redirect allow-list for `/robota/` to be checked by the owner before go-live.
3. The approvals inbox lived only on the retired Planning page (0 requests on UAT) — D-102.
4. #90 is cancelled with active children #91 / #94 (pre-existing data; shown as top-level rows «↑ #90 … (скасовано)»).
5. Production is untouched: Stage 3 migrations, the Edge Function change and the frontend still need a separate
   release decision.

## 10. Requirement status (2026-12-10)

Legend: **Code** implemented · **Local** tested locally (unit / PGlite / real PostgreSQL / mocked browser) · **UAT DB**
applied and verified on UAT through the database / API as real accounts · **UAT UI** verified through the local
frontend signed in to UAT (not done: no UAT credentials; only the unauthenticated smoke of §8).

| Req. | Code | Local | UAT DB | UAT UI | Notes |
|---|---|---|---|---|---|
| РБ-030 compact header | ✓ | ✓ browser (header size unchanged with the confirmation open) | n/a (UI) | — | |
| РБ-031 completion / checklist warning / errors | ✓ | ✓ | ✓ (checklist does not block, U-003 / U-031 block) | — | business errors once, near the action; retry only for technical failures |
| РБ-032 status model + migration | ✓ | ✓ (392 transition combinations = server) | ✓ 124 → todo; 56 checks | — | |
| РБ-033 multi-select filters | ✓ | ✓ | ✓ OR / AND / «Не вказано» | — | |
| РБ-034 department | ✓ | ✓ | ✓ set / archived / not inherited | — | process templates: new launches only |
| РБ-035 closed tasks hidden | ✓ | ✓ | ✓ cancelled hidden by default | — | |
| РБ-036 Trash (account menu), toast, search / sort | ✓ | ✓ | ✓ rights (another user cannot restore) | — | owner: not in the sidebar |
| РБ-037 recurring views (title dropdown like «Завдання») | ✓ | ✓ | ✓ counters | — | |
| РБ-038 process task editing | ✓ (already allowed; timer is the only reassignment block) | ✓ | ✓ administrator self-assigns a step, template unchanged | — | |
| РБ-039 process roots + regroup | ✓ | ✓ | ✓ runs 4 / 7 / 8 regrouped, data unchanged | — | |
| РБ-040 `/robota/` | ✓ | ✓ browser (mocked) + unauthenticated smoke against UAT | Edge Function v14 on UAT | — | Auth redirect allow-list to check before go-live |
| РБ-041 navigation | ✓ | ✓ | n/a (UI) | — | Робота / Планування routes → Завдання |
