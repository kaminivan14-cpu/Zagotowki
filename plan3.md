# Work Module — Stage 3 Implementation Plan

**Scope:** RB-030–RB-041  
**Source specification:** `/Users/nazarii/Desktop/Zagotowki/task3.pdf`  
**Previous specifications:** `task1.md`, `task2.md`  
**Previous implementation plans:** `plan.md`, `plan2.md`  
**Intended location:** `/Users/nazarii/Desktop/Zagotowki/plan3.md`  
**Audience:** Claude Code, OpenAI Codex, lead engineers, QA engineers, and the product owner  
**Planning perspective:** Lead UI/UX Designer + Lead Full-Stack Engineer + Database Migration Architect  
**Language of this plan:** English. Preserve the Ukrainian product terminology and labels from the specifications in the implementation.

---

## 0. Mission and Operating Principles

### 0.1 Mission

Implement Stage 3 of the existing Work module, covering RB-030 through RB-041 and decisions U-021 through U-035. The system already has the Stage 1 and Stage 2 implementation scope (RB-001–RB-029). This is an incremental upgrade of the existing application, not a new application or a replacement architecture.

The result must provide:

- A compact, stable task detail header and clearer completion/error interactions.
- A new canonical task-status model and server-enforced transition rules.
- Consistent status changes from both task rows and task details, without implicitly starting a timer.
- Expanded multi-select filtering, including departments.
- Optional task-level department assignment integrated with the existing employee department directory.
- Complete exclusion of closed tasks from default result sets, including ancestor/context rows.
- A discoverable task Trash entry while preserving its existing retention and authorization rules.
- Personal/team/relevant/all views on the Recurring Tasks page.
- Process runs represented as a single root task with their steps as subtasks.
- A standalone Work application entry point and the revised Work navigation, without deleting shared data or unrelated modules.

### 0.2 Product principles carried forward from Stages 1 and 2

1. **Repository-first, not assumption-first.** Inspect the actual code, database, migrations, UI, tests, and deployed behavior before deciding how to implement a requirement.
2. **Preserve and reuse.** Reuse the current task model, status storage, hierarchy, recurrence engine, process engine, notification/activity infrastructure, departments, authentication, employee model, route system, components, localization, and design tokens where they are sound.
3. **Server is authoritative.** Permissions, status transitions, completion gates, trash privacy, filtering visibility, process ownership, and all data mutations must be validated on the server/database layer. UI restrictions are not authorization.
4. **No silent data loss.** Do not delete, overwrite, orphan, or cascade data outside an explicit approved rule. Preserve task IDs and task-linked history wherever the specification requires it.
5. **No parallel implementations.** Do not create a second status engine, department directory, activity system, trash model, process model, or employee workflow if an existing authoritative implementation can be extended.
6. **Small, reviewable increments.** Implement in independently testable slices. Each phase has an exit gate and an evidence-based report.
7. **Backward compatibility where practical.** Do not break working Stage 1–2 features that are not explicitly changed by Stage 3. Where Stage 3 intentionally changes behavior, update all affected surfaces consistently.
8. **Accessibility and responsiveness.** Support keyboard, pointer, touch, screen readers, localization, and the screen sizes supported by the existing application.
9. **Observability.** Every material task change introduced or modified by Stage 3 must use the existing server-side activity/history mechanism. Notifications must follow the existing RB-013 recipient, deduplication, and actor-exclusion rules.
10. **Evidence over claims.** Distinguish implemented, locally tested, UAT-tested, manually verified, and not verified. Do not mark a requirement complete because code exists.

### 0.3 Source-of-truth hierarchy

Use this priority when sources differ:

1. The latest approved Stage 3 specification, `task3.pdf`, for RB-030–RB-041 and U-021–U-035.
2. Explicit product-owner clarifications in the current conversation, where applicable.
3. Stage 2 specification, `task2.md`, for RB-015–RB-029 and U-008–U-020, except where Stage 3 explicitly changes or extends them.
4. Stage 1 specification, `task1.md`, for RB-001–RB-014 and U-001–U-007, except where later specifications explicitly change them.
5. `plan.md` and `plan2.md` as implementation-method references. They guide engineering process, audit, testing, migration safety, and reporting; they do not override the approved product requirements.
6. The actual repository and deployed environments determine the current implementation state. They do not silently override the specification.

If a later requirement explicitly says `Changes RB-...`, implement the newer behavior for that area and update tests and documentation. Do not preserve an older behavior that the new requirement intentionally replaces.

### 0.4 In-scope and out-of-scope boundaries

**In scope:** RB-030–RB-041; U-021–U-035; the explicit Stage 3 changes to prior requirements; necessary database, backend, frontend, route, localization, test, and documentation work.

**Out of scope unless the audit proves a necessary dependency and the owner approves it:**

- Rebuilding the Work module or changing the technology stack.
- Replacing the existing authentication provider or employee directory.
- Physically deleting the old Work/Planning data, tables, APIs, or components.
- Physically deleting other application modules or shared services.
- Rewriting the recurrence calculation engine outside what is needed to support the new status/department/process behavior.
- Redesigning unrelated modules.
- Changing unrelated role definitions or granting broader permissions.
- Deploying to Production without following RB-029 and obtaining the required release authorization.

---

## 1. Mandatory Preflight and Repository Audit — Phase 0

Do not begin broad implementation until the audit and its exit gate are complete. Safe, isolated investigation and test preparation may continue, but do not perform data-changing migrations while the baseline is unknown.

### 1.1 Inspect all source documents and visual references

Read the following files from the repository root:

- `task3.pdf` — full Stage 3 specification, including every page and every embedded screenshot/illustration.
- `task2.md` — Stage 2 requirements and approved decisions.
- `task1.md` — Stage 1 requirements and approved decisions.
- `plan2.md` — Stage 2 implementation method, safety, testing, migration, and reporting patterns.
- `plan.md` — Stage 1 implementation method and shared architecture principles.
- Existing decisions/ADR files, implementation audits, test reports, migrations, deployment runbooks, and repository instructions such as `AGENTS.md`, `CLAUDE.md`, and `README`.

**Visual reference requirement:** The PDF is a functional source, not merely a text container. Render every page of `task3.pdf` to images using an available PDF renderer (for example, Preview export, `pdftoppm`, or the repository's existing PDF tooling). Visually inspect each rendered page. Do not rely only on text extraction when pages contain screenshots, diagrams, or UI examples.

Create a visual-reference inventory with:

| PDF page / figure | Related requirement | What is visibly demonstrated | Layout/interaction implications | Open interpretation, if any |
|---|---|---|---|---|

Do not invent details that are not visible. Do not assume a screenshot is normative for elements not described in the text. If an illustration appears to conflict with the written acceptance criteria, record the discrepancy and request clarification before making an irreversible product decision.

### 1.2 Repository and runtime inventory

Inspect:

- Repository root, package/workspace boundaries, and source layout.
- Frontend/backend languages, frameworks, versions, package manager, build process, and runtime.
- Application entry points, Work module boundary, app shell, layouts, and route configuration.
- Current component library/design system: spacing, typography, colors, buttons, chips, menus, popovers, dialogs, tables, filters, tooltips, empty states, and navigation.
- Localization setup, supported locales, translation file conventions, pluralization, date/number formatting, and status-label translations.
- Authentication/session handling and current-user resolution.
- Authorization model, role resolution, employee/departments relations, direct-manager relation, process permissions, tenant/org boundaries if present.
- API/RPC/server-action architecture and validation/error conventions.
- Task, task-event, comment/reply, checklist, attachment, recurring template/instance, process template/run/step, notification, trash, department, employee, and role data models.
- Existing database migrations, schema snapshots, indexes, constraints, triggers, RLS/policies, grants, functions/RPCs, cron jobs, Edge Functions/workers, generated production SQL, and migration guards where present.
- Existing tests, fixtures, test helpers, browser test setup, CI scripts, lint/type-check/build commands, and deployment process.

Do not assume the framework or rename conventions before inspecting the repository. The Supabase/PostgreSQL and React/Vite-related paths known from earlier project work may be present, but confirm the current repository state before using them.

### 1.3 Establish the current Stage 1–2 baseline

For each prior requirement RB-001–RB-029, determine whether it is:

- Implemented and verified.
- Implemented but defective.
- Partially implemented.
- Not implemented.
- Unknown / needs investigation.

Focus on prior functionality affected by Stage 3:

- Task detail layout, fields, comments, checklist, subtasks, activity, attachments.
- Status values and any status transitions or timer coupling.
- Completion guard U-003.
- Progress calculation and active/closed filtering.
- Task list view modes, hierarchy filtering, counts, pagination, sorting.
- Trash/soft delete/restore/30-day cleanup and authorization U-010/U-011.
- Recurring task templates, instances, generation window, template editing, active/inactive behavior, timezone, filters, permissions, and status defaults.
- Process templates, active runs, steps, dependencies, result block, responsibility/assignee rules, task links, and activity history.
- Employee creation, department directory, role hierarchy, direct reports, user invitations, authentication, and admin panel.
- Header, sidebar, module navigation, and old route entry points.
- The existing comment-reply rule: any authenticated user who can access a task may reply to any comment in that task, regardless of comment ownership or comment-management permissions. Preserve this previously clarified RB-021 behavior.

Do not repeat or rebuild features already working. Identify the exact gap that each new requirement addresses.

### 1.4 Required Stage 0 deliverables

Create or update a Stage 3 audit document (prefer the repository's existing documentation convention, for example `docs/stage-3-audit.md`) containing:

1. Confirmed stack and architecture.
2. Current module route map and component map.
3. Relevant database tables/columns/constraints/functions/triggers/policies.
4. Existing role/permission matrix.
5. Existing task status inventory and counts.
6. Active process run inventory for migration.
7. Closed-parent / active-child anomaly inventory.
8. Department directory and current references inventory.
9. Current Trash entry point and authorization/retention flow.
10. Work/Planning page and other-module dependency map.
11. Visual-reference inventory from `task3.pdf`.
12. Requirement traceability matrix for RB-030–RB-041.
13. Migration candidates, risk register, test plan, and proposed adjusted sequence if dependencies require it.
14. Open specification inconsistencies and recommended resolutions.

### 1.5 Mandatory data inventories

#### A. Actual current task statuses — RB-032 / P-10

Before designing or applying the status migration, query the actual TEST/UAT and Production schemas/data in read-only mode (or the approved current development database). Produce:

| Existing stored status | Display label | Count | Example IDs (minimal) | Proposed new status | Mapping confidence |
|---|---|---:|---|---|---|

Use the exact stored values and counts from the database. Do not guess from UI labels or migration files.

The specification's explicit mapping is:

| Current value | New canonical status |
|---|---|
| `Backlog` | `Backlog` |
| `Не заплановано` | `To do` |
| `Заплановано` | `To do` |
| `В роботі` / `Розпочато` | `In progress` |
| `На перевірці` | `Review` |
| `Виконано` | `Done` |
| `Скасовано` | `Cancelled` |

Any actual value not covered by this mapping must be listed separately and approved before migration. Never silently map unknown statuses to `To do`, `Backlog`, or another status.

Check whether historical activity payloads also contain old status values. Preserve historical meaning; do not rewrite old activity into misleading current values.

#### B. Active process runs — RB-039

Create a migration inventory of every active/in-progress process run and its linked step tasks:

- Process template ID/name/version.
- Process run ID and current state.
- Launch date/time and timezone.
- Responsible person and launcher.
- Step task IDs, parent relationships, order, nesting, assignees, statuses.
- Dependencies and their current state.
- Result block values/state.
- Comments, replies, checklist, attachments, events, notifications, and external references.
- Whether a root task already exists.
- Whether any step is soft-deleted or otherwise exceptional.

Completed process runs must be listed separately and excluded from the conversion. Do not infer completion state from task status alone; inspect the canonical process-run state.

#### C. Closed parents with active children — RB-035

Find all cases where a parent is `Done`/`Виконано` or `Cancelled`/`Скасовано` while one or more descendants/children remain active. Produce a list with IDs, statuses, depth, created/updated dates, and a concise explanation if discoverable.

Do not automatically reopen, close, cancel, or re-parent these records. The query behavior must obey RB-035 regardless of the cause of the data anomaly. The anomaly list is for owner review and future cleanup decisions.

#### D. Department references — RB-034

Inventory:

- The canonical department/department-like directory used by employee creation (RB-028).
- Active and archived/deleted departments.
- Existing employee-to-department references.
- Whether the directory uses soft deletion, archive flags, active flags, or another pattern.
- Existing task, process, and recurring-template fields that may already represent a department.

Do not create a second department directory.

#### E. Dependency map — RB-040/RB-041

Map dependencies of Work and Planning pages and the Work module itself on other modules:

- Shared tables, views, functions/RPCs, policies, and foreign keys.
- Shared frontend components, layouts, route guards, navigation services, and state stores.
- Shared employee, department, role, profile, localization, notification, email, and settings services.
- Task timer/time-tracking dependencies on Planning.
- Other modules that consume Work/task data or vice versa.
- Notification links, invitation links, password reset links, email templates, and auth callback routes.

The objective is to disable specific UI pages/routes and create an isolated Work entry point without breaking shared services or the old multi-module application entry point.

### 1.6 Phase 0 exit gate

Proceed to implementation only when:

- All source docs and the PDF visual references have been inspected.
- Every RB-030–RB-041 requirement has a baseline status and an implementation/dependency map.
- Actual status values/counts are known; unknown mappings are isolated.
- Active process migration inventory is complete.
- Closed-parent/active-child anomaly list exists.
- Department directory is identified.
- Route and cross-module dependencies are mapped.
- High-risk data/permission ambiguities are documented with options and a recommendation.
- The proposed migration sequence and rollback strategy have been reviewed.

Continue safe, independent work if one narrow ambiguity remains, but do not implement the ambiguous part or perform its migration until clarified.

---

## 2. Requirement Traceability Matrix

Keep a live matrix in the audit document and update it after each phase. Suggested columns:

`Requirement | Source clause | Current behavior | Gap | UI changes | Backend/API changes | DB changes | Dependencies | Tests | Risks | Status | Evidence`

Minimum requirement map:

| Requirement | Primary outcome | Main dependencies | Required evidence |
|---|---|---|---|
| RB-030 | Compact, stable task header; compact empty states; action confirmations overlay instead of shifting content | RB-032 status UI; existing RB-012 detail layout | 1920x1080 and responsive screenshots; no layout shift on errors/popovers |
| RB-031 | Checklist only warns; direct incomplete subtasks remain the only completion blocker; one clear business-rule error | U-003, U-024, status transition service, all completion entry points | Card/list/process/recurring completion tests; one-warning assertion; API rejection for incomplete direct children |
| RB-032 | Five ordered statuses plus On hold and Cancelled; server transition graph; timer independent; status migration | Current status model; U-003; RB-031; RB-035; RB-039 | Full transition matrix on UI and API; migration preview/count reconciliation; no legacy values remain except approved exceptions |
| RB-033 | Multi-select executor/category/department filters, search, Unassigned, counts, reset; same filter behavior for recurring templates | RB-034, RB-037, RB-018 filter conventions | AND/OR combination matrix, inactive employee search, template/subtask matching tests |
| RB-034 | Optional task department, same employee directory, task/template support, archived label, activity event | RB-028 directory; RB-033; RB-039; recurring templates | Create/edit/list/filter/history tests; no inheritance; archived references preserved |
| RB-035 | Done/Cancelled are completely absent from default results, including context; active children of closed parents appear at top level with parent link | RB-032, RB-009/U-004, all task query modes/counts | All four modes; counts; context; pagination/search/filter tests; anomaly inventory |
| RB-036 | Trash is discoverable in sidebar; authorized list, search/sort/restore, delete undo/open actions | RB-020/U-010/U-011; existing soft-delete/restore/cleanup logic | Role matrix; 30-day countdown; restore hierarchy; notification/deletion regression |
| RB-037 | My/Teams/Relevant/All modes on Recurring Tasks, default My, session-persisted view | RB-023/024/025; RB-033; U-001/U-002/U-030 | Template and nested-template role matrix; ancestor chain; counters; session persistence |
| RB-038 | Process-task edit permissions match ordinary tasks; editable fields do not mutate process template | U-028, process step/task linkage, activity/notifications | Director/Admin self-assignment scenario; other roles; template immutability; field-level permissions |
| RB-039 | Process run is one root task; steps are subtasks; active runs regrouped without losing step data | Task hierarchy; process-run model; U-003; progress; status; RB-034; U-004 | Five-step launch scenario; My view; migration dry-run/copy test; IDs/history/comments preserved |
| RB-040 | Separate Work-only URL; no navigation to other modules; same account/data/admin/settings; old link preserved | RB-041; hosting; auth redirects; emails; shared module shell | New/old entrypoint route matrix; direct URL redirects; auth callback/email link tests |
| RB-041 | Sidebar contains Create Task, Tasks, Recurring Tasks, Processes, Trash; hide/disable Work and Planning pages/routes without deleting data/code | RB-036, RB-040; old route map; dependency audit | Menu order; legacy route redirects; no destructive changes; old multi-module entry point remains functional |

Do not collapse status labels and status behavior into one requirement. Keep separate evidence for UI label/localization, database status, allowed transitions, permission checks, and timer behavior.

---

## 3. Stage 3 Domain Invariants and Business Rules

These rules must be documented in code-level domain contracts and tested at the authoritative server/database layer.

### 3.1 Task hierarchy and completion invariant

Carry forward U-003 and apply the new status behavior:

- Only immediate/direct subtasks determine whether a parent can be completed.
- If any direct subtask is incomplete, block parent completion.
- `Done` is complete.
- `Cancelled` is a closed status that does not block the parent and is excluded from the progress denominator (U-032 plus the explicit P-15/P-13 text).
- `On hold` is active, remains visible, and blocks parent completion (U-031).
- `Backlog`, `To do`, `In progress`, and `Review` are incomplete/active for completion-gate purposes.
- Do not automatically change child statuses when the parent changes.
- Do not let a UI-only check be the final enforcement layer. Use the existing canonical server command/RPC/transaction path.
- Protect against concurrent status updates and child changes. The completion decision and state transition should be transactionally consistent.

### 3.2 Parent progress after Cancelled is introduced

Use the direct-child rule from RB-010 and the Stage 3 cancellation rule:

- Exclude `Cancelled` direct children from both completed count and denominator.
- Include `Done` direct children in the completed numerator and denominator.
- Include `On hold`, `Backlog`, `To do`, `In progress`, and `Review` direct children in the denominator, but not numerator.
- Example: 4 direct children, 1 Cancelled, 2 Done, 1 active => progress is `2/3 = 67%`.
- If all direct children are Cancelled, do not divide by zero. Define and test the no-eligible-child presentation consistently with the existing no-child state; propose the exact UI behavior in Phase 0 if no existing convention exists.
- A parent with no direct children displays `—`, per U-005.
- Preserve deeper-child independence: grandchildren do not inflate the parent's progress denominator.

### 3.3 Canonical task status model — U-021/U-022

The primary sequence is exactly:

1. `Backlog` — Беклог
2. `To do` — До виконання
3. `In progress` — В роботі
4. `Review` — На перевірці
5. `Done` — Виконано

Special states:

- `On hold` — Призупинено.
- `Cancelled` — Скасовано.

Prefer stable machine values (or existing stable status IDs) and localized labels. Do not store localized strings as the canonical status identifier if the current architecture allows stable codes. Reuse current storage if it is already robust; do not migrate to a new model solely for stylistic reasons.

The dropdown must show the five main states first, then a visual separator, then `On hold` and `Cancelled`. The order and labels must remain correct in every supported locale.

### 3.4 Allowed status transitions

Implement a single reusable transition policy on the server and expose the allowed choices/reasons to the UI where practical.

**Main sequence:**

- Moving forward: only one step at a time (`Backlog -> To do -> In progress -> Review -> Done`). No skipping.
- Moving backward: any earlier primary status is allowed (for example `Review -> In progress`), subject to the applicable permission rule.
- The `Review -> Done` transition follows the default answer in the formal question table: any user who has permission to edit the task may perform it. The specification's cross-reference for this question is inconsistent; document this as a numbering correction, not a new product rule.
- A transition from a task generated by a recurring template or process begins at `To do`; `Backlog` is unavailable for those generated tasks.

**On hold:**

- Allowed only from `To do`, `In progress`, and `Review`.
- Any user with permission to edit the task may pause it.
- Store the previous primary status reliably (for example `paused_from_status`) so resuming returns to the exact previous status.
- It remains an active task and appears in active lists.
- It is not marked overdue while On hold.
- It blocks parent completion.
- It is not a primary sequence step and must not corrupt forward/backward ordering.

**Cancelled:**

- Allowed from any status except `Done`.
- Permission: task author, Director, or Administrator, according to P-9/U-010-style role semantics only where explicitly specified. Do not widen this permission.
- It is a closed state and is hidden by default under RB-035.
- It does not block parent completion and is excluded from parent progress.
- Reopening a Cancelled task returns it to `To do`.
- Do not allow direct `Cancelled -> Done` without reopening into `To do` and following the required main sequence.

**Optional reason:**

- When moving to `On hold` or `Cancelled`, offer an optional reason/comment. Do not make it mandatory.
- If entered, record it through the existing activity mechanism with actor and timestamp. Do not silently create a regular user comment unless that is the established product behavior; inspect and document the intended event shape.

**Timer independence — U-023:**

- Changing status must never start, stop, or implicitly resume the time-tracking timer.
- The timer remains a separate explicit action.
- Test all status changes with timer stopped and running; status transitions must not mutate timer state unless an existing timer rule explicitly requires it and the specification permits it. The default Stage 3 rule is no timer side effect.

### 3.5 Server-enforced transition errors

- Invalid transitions must be rejected through the API/server command, even if a caller bypasses the UI.
- Return stable domain error codes and a safe explanatory message.
- Do not reveal hidden tasks or role details in rejection messages.
- The UI should disable unavailable choices and show a useful tooltip, e.g. `First move the task to In progress` when trying to select `Done` from `To do`.
- The server remains authoritative if status options became stale due to concurrent updates.

### 3.6 Checklist and completion behavior — RB-031/U-024

- Incomplete checklist items do not block completion.
- When transitioning to `Done`, calculate the number of unchecked checklist items and show a warning such as: `There are 2 unchecked checklist items. Complete the task anyway?`
- Provide `Complete` and `Cancel` actions.
- One user confirmation must be sufficient. Do not add a required `I confirm the task is completed` checkbox.
- If the timer was not started, display `Additional time will not be recorded` as one concise line inside the confirmation dialog.
- The direct-subtask completion gate remains unchanged and is the only checklist/task-completion blocker specified here.
- If direct subtasks are incomplete, reject completion and show one business-rule message near the relevant action with a link/anchor such as `Go to subtasks`.
- Do not show the same business error in both the detail card and the underlying page/modal.
- Do not show `Retry` for business-rule errors. Retry is for transient technical errors only (network/server unavailable/timeouts), with safe idempotency.

### 3.7 Task visibility for closed states — RB-035/U-027/U-032

When `Show closed` is off:

- `Done` and `Cancelled` tasks must not appear anywhere in the result: not as ordinary rows, not as context ancestors, and not in counts or `Rows shown`.
- This rule applies to every task view mode, search, filters, sorting, pagination, expanded/collapsed tree behavior, and relevant recurring/process-derived task views where task lists are involved.
- If a visible active task has a closed parent, promote the active task to the top level of the visible result and show a concise clickable parent reference, e.g. `↑ #89 Task title (Done)`.
- Do not display hidden siblings or reveal inaccessible parent information. The link must still pass authorization; if the actor cannot open the parent, use the product's safe inaccessible-parent behavior rather than exposing its title.
- Counts, active/overdue tab counts, and row totals must be calculated from the actually visible matching result set after closed-task exclusion.

When `Show closed` is on:

- Closed tasks appear in their correct hierarchy positions, subject to normal task access permissions and the other filters.
- Preserve the original hierarchy and stable row ordering.

### 3.8 Department domain rule — U-025

- Use the exact same department directory used by employee creation in RB-028.
- Department assignment on a task is optional and is `NULL`/unselected by default.
- Do not automatically copy/inherit the parent's department to subtasks.
- Add the field to ordinary task creation and detail editing, recurring task templates, and process templates.
- A task/child may have a department different from its parent.
- If a department is archived/deleted from the active directory, existing task/template links remain valid and display the stored department name with `(archived)` / localized equivalent.
- Do not physically delete departments that still have references. Reuse the existing archive/soft-delete behavior or extend it additively.
- Record department changes in task activity with old and new values.
- Determine whether archived departments may be newly selected; do not guess. The safe default is to preserve existing archived references and prevent new assignments to archived departments, unless current RB-028 semantics specify otherwise.

### 3.9 Multi-select filter semantics — U-026

- Within one filter, selected values use OR.
- Across different filters, conditions use AND.
- `Reset filters` clears all old and new filters.
- Show a count of selected values next to each filter name.
- Executor filter: searchable by employee name; includes `Unassigned`; inactive/deactivated employees are hidden by default but can be found through search when the user is authorized to see them.
- Department filter: searchable by department name; includes `Unassigned`.
- Category filter supports multi-select.
- Apply the same filters to the Recurring Tasks page (template-level and relevant nested-template values according to the final audited data model).
- Ensure deterministic set semantics, task ID deduplication, hierarchy-safe pagination, and consistent counts.

### 3.10 Recurring template views — U-030

The Recurring Tasks page receives the same four modes as the task page, defaulting to `My`:

- **My:** the current user is the assignee of the recurring template or at least one of its subtasks.
- **Team:** the template or at least one subtask is assigned to one of the user's direct reports, using the existing manager/organizational hierarchy (U-002). Do not expand to indirect reports unless the existing approved organizational rule explicitly does so.
- **Relevant to Me:** the user is assignee, author, or participant of the template or any of its subtasks.
- **All:** all recurring templates the user may access under existing permissions.

Additional rules:

- Use U-004 minimal parent-chain context for the template tree.
- Selected view persists for the current session, not indefinitely across unrelated sessions unless the existing convention explicitly defines session persistence that way.
- Counters align with RB-019.
- The default opened view is `My`.
- Multi-select filters from RB-033 are available here.
- Do not confuse recurring templates with generated task instances. Apply view semantics to the correct entity level and test how instances appear in the task list separately.

### 3.11 Process run root-task model — U-029

A process launch produces:

- One root task whose name is the process/template name, optionally with a run date (the exact display convention should follow existing naming/localization conventions; the example is `Process name — 08.12.2026`).
- Every process step becomes a subtask under that root, preserving the nested step hierarchy from the process template.
- Step order follows the template order.
- Dependencies between steps continue to work.
- The `Process Result` block continues to work and remains connected to the correct process run/root task.
- Root assignee: the process responsible person when configured; otherwise the user who launched the process. This rule is stated explicitly in RB-039. Its P-12 reference is inconsistent with the question table; do not drop the behavior because of the bad reference.
- Root progress uses direct child steps only, with the cancelled-child exclusion described above.
- Root completion follows U-003 and the Stage 3 special-status rules.
- In the task list, mark the root with a process icon and collapse its steps by default.
- In `My`, a step assignee sees their own step plus the minimal root context; they do not see other people's steps as sibling rows.
- On the Processes page, opening a launched process opens the root task and its steps in the Subtasks section.

**Migration of existing runs:**

- Re-group active/in-progress process runs only.
- Create a root task per eligible active run and attach existing step tasks underneath it.
- Preserve existing step task IDs, status, assignee, deadline, category, department where already available, comments/replies, checklist items, attachment records/storage keys, activity history, notifications, dependencies, and process result state.
- Do not convert completed process runs.
- Do not duplicate step tasks or notifications.
- If a task is shared/linked to another domain or already has a parent incompatible with the new structure, stop that specific run and report the conflict; do not force reparenting.
- Migration must be idempotent and safely restartable.

### 3.12 Work module as a standalone application surface — U-033

- The standalone Work URL must expose only the Work module interface.
- No UI control, breadcrumb, settings link, module switcher, notification link, or header action may provide navigation to another module from the standalone Work entry point.
- Direct navigation to another module's route while inside the standalone Work entry point redirects to `Tasks`.
- Authentication uses the same user account and existing email/password flow as the rest of the system.
- After sign-in, land on `Tasks`.
- Profile, language, notifications, and authorized admin capabilities for employees, departments, and roles must remain reachable inside Work.
- Invite, password-reset, and task-notification links generated for the standalone experience must target the Work entry point.
- The existing old multi-module URL must continue to work as it does today, with other active modules still available (U-033 and the old-link default in the question list).
- User, department, and role data remain shared. Only presentation/navigation entry point is isolated.

### 3.13 Work/Planning pages and final menu — U-034/U-035

The Work module's sidebar order is:

1. `Create Task` button.
2. `Tasks`.
3. `Recurring Tasks`.
4. `Processes`.
5. `Trash` at the bottom.

- The `Work` and `Planning` pages are removed from the Work sidebar and their old page routes are disabled/redirected to `Tasks`.
- The Work module identity/title in the header remains. Do not remove the Work application itself.
- Start page is `Tasks`.
- Existing Work/Planning code, database tables, data, and shared APIs must not be physically deleted as part of this phase.
- Old links to the Work/Planning pages redirect to `Tasks`, while the legacy multi-module application entry point continues to expose other active modules as specified.
- The dependency audit must determine whether task time tracking or other Work functions read/write Planning data before any future deletion. Physical deletion requires a separate approved task.

---

## 4. UI/UX Implementation Specification

### 4.1 General design system approach

Use the project's current component library, layout primitives, typography, colors, tokens, responsive breakpoints, localization, and interaction patterns. Do not introduce a second visual design system.

Use ClickUp/Jira references from the previous plans as interaction inspiration, not pixel-perfect copying. Use screenshots embedded in `task3.pdf` as requirement-specific references after inspection.

All new UI must:

- Maintain stable dimensions while loading, showing validation messages, opening confirmations, or saving.
- Avoid duplicate labels and error messages.
- Provide clear disabled states and tooltips for unavailable actions.
- Use semantic buttons/links and visible keyboard focus.
- Work across locales and long translated labels.
- Avoid using color alone to communicate status.
- Respect reduced motion.

### 4.2 RB-030 — Compact task detail header

**Structure:**

- First line: task number and task title.
- Action controls aligned on the same row to the right: next-status action (per RB-032) and `⋯` menu.
- Second line: compact chips for status, priority, category, and the warning `Incomplete subtasks: N` when applicable.
- Do not create a large blank right-side area or a separate vertically expanding confirmation block in the header.
- Keep the right-hand properties column unchanged except for the required department field and any directly necessary status/field integration.

**Interaction:**

- Confirmations appear in a popover or modal layered above content, never as an inline block that pushes content down.
- Business-rule errors appear once, near the relevant action, with a specific explanation and an anchor link to the relevant section (for example, `Go to subtasks`).
- Technical errors may expose `Retry` only when retry is meaningful and safe.
- Tooltip/one-line guidance replaces long paragraphs to explain why an action is disabled.
- Reduce top spacing. The gap between header and first content block must be approximately 16–24 CSS pixels, matching the specification.
- Empty sections use a single compact line with the relevant action: `No description — Add description`, `No subtasks — Add subtask`, `No attachments — Add attachment` (localized). Do not show tall empty-state cards for these simple cases.

**Viewport acceptance:**

At 1920x1080, a task without a description must show the compact header followed immediately by the description area, subtasks, and the beginning of the checklist without excessive blank space. Confirmations/errors must not shift the underlying task content.

Also test tablet and mobile widths; do not optimize only for 1920x1080.

### 4.3 RB-031 — Completion confirmation and error presentation

Implement the same completion command across:

- Task detail header/card.
- Task list row/status menu (RB-032).
- Tasks generated from recurring templates.
- Process root tasks and process steps.

Before completing:

1. Server-authoritative check: all immediate subtasks must be completed or Cancelled.
2. Checklist check: count unchecked checklist entries. This is warning-only.
3. Timer state check: determine whether the timer was started, solely to decide whether to display the one-line warning.
4. Present one confirmation dialog if unchecked checklist items exist. Include timer warning in the same dialog if needed.
5. Submit one status-transition request after confirmation.

If immediate subtasks block completion:

- Show one business-rule error in the task card/row near the action.
- Include an explanation and a link to subtasks.
- No duplicate global/page-level copy.
- No retry action.

For technical errors:

- Show one error with appropriate retry behavior.
- Preserve form/status state.
- Use idempotency/version handling to prevent duplicate status changes on retry.

Remove any mandatory completion checkbox. Do not modify the underlying checklist items when completing a task.

### 4.4 RB-032 — Status control UI

**Task list:** clicking the status in a row opens the allowed status menu. The user must not have to press `Start Task` or `Schedule` first.

**Task detail:**

- Provide a next-status button (e.g. `→ Review` from `In progress`) when a valid forward transition exists.
- Clicking the status chip opens the full status dropdown.
- Use the exact sequence and separator described in U-021/U-022.
- Disabled choices include a tooltip/reason.
- `On hold` and `Cancelled` chips use distinct colors not easily confused with the primary states.
- Optional reason input is offered when setting On hold or Cancelled.

Do not couple a status update to timer start/stop.

### 4.5 RB-033 — Multi-select filters

Add to the task filters:

- Executor.
- Category.
- Department.

Use existing multi-select conventions from RB-018 for status and priority. Requirements:

- OR within the same filter.
- AND between different filters.
- Search within executor and department option lists.
- `Unassigned` option for executor and department.
- Inactive employees hidden by default, but discoverable by search.
- Selected option count next to each filter label.
- `Reset filters` clears all filters.
- Apply identical semantics to the Recurring Tasks page.

UX details:

- Preserve selected chips/tokens and visible selected count.
- Keep search query separate from committed selections.
- Do not lose selected values when typing in the option search.
- Provide an empty result state and a clear way to remove an individual selection.
- Ensure `Unassigned` combines with named values using OR within the executor/department filter.
- Avoid loading all employees/departments into the browser when the directory is large; use the existing search/query pattern with stable IDs.

### 4.6 RB-034 — Department property

Add optional `Department` field to:

- Standard task create form.
- Task detail properties column.
- Task list as an optional/hideable column.
- Task filter (RB-033).
- Recurring task templates.
- Process templates.

Behavior:

- Default empty.
- Reuse the employee department directory.
- No inheritance from parent task to subtask.
- Store stable department reference, not a mutable display name, if the existing directory model supports it.
- Preserve reference if department is archived/deleted; show archived label.
- Record value changes in activity.
- Define behavior for existing task rows during migration: likely `NULL` unless an already-authoritative field exists; do not bulk infer task department from assignee department without approval.

### 4.7 RB-035 — Closed task filtering

Implement at the data/query layer, not by hiding rows after the whole tree is loaded.

When Show Closed is false:

- Remove Done and Cancelled from the matching set before ancestor-context construction.
- Build visible results from authorized active matching tasks plus required safe references to a closed parent.
- Promote active descendants with a closed parent to the top of the visible tree; include a link label for the immediate parent.
- Do not show any closed task row anywhere, including as context.
- Recompute tab counts and shown-row counts from the final visible result.

When Show Closed is true:

- Include closed tasks at the correct hierarchy positions.
- Continue to apply all existing access rules and non-closed filters.

Avoid leaks through search result previews, counts, notification payloads, and cached tree data.

### 4.8 RB-036 — Trash navigation and UI

**Navigation:** add `Trash` with a trash icon at the bottom of the sidebar and make the entry visible to all users. Visibility of the entry does not imply access to every deleted task.

The title includes the note `leave it where it is`, while the detailed task and acceptance criterion explicitly require a sidebar item. Safest interpretation: preserve the existing Trash entry/location and add the requested sidebar shortcut, unless the audit reveals a different explicit current behavior. Do not remove an existing entry without approval.

**Content and permissions:**

- Task author sees their own deleted tasks.
- Directors and Administrators see all deleted tasks, as U-011.
- Apply the existing exact RB-020 rules for restore and final deletion.
- The wording in RB-020/RB-036 does not clearly distinguish the task's original author from the user who performed the delete operation. Audit the existing RB-020 implementation and U-011 behavior. Preserve the established interpretation if it is unambiguous; otherwise obtain owner clarification before changing visibility or restore permissions. Do not silently substitute the deleting actor for the task author, or vice versa.

**Columns:**

- Task name.
- Number of subtasks.
- Deleted by.
- Deleted at.
- Days remaining until permanent deletion.
- Restore action.

**Actions:**

- Search by title.
- Sort by title and deletion date.
- Restore task with its deleted subtree from the same deletion operation.
- Preserve previous hierarchy when possible; if original parent is still deleted/unavailable, apply the existing RB-020 rule (restored task becomes root when the parent is deleted).
- After deleting a task, display a toast/banner: `Task moved to Trash` with `Undo` and `Open Trash` actions.
- `Undo` restores immediately through the same safe restore operation; it must not create a separate destructive path.

Keep the 30-day retention and permanent cleanup job from RB-020/U-011. Do not replace or duplicate it.

### 4.9 RB-037 — Recurring Tasks modes

Add a view selector styled and aligned like the Tasks page/RB-019:

- My.
- Teams.
- Relevant to Me.
- All.

Default: My. Persist the selected mode in the current session.

Apply the exact template-level membership rules in section 3.10. Use minimum ancestor chain rules and hide unrelated siblings. Integrate the RB-033 filters. Ensure counts are consistent with the final visible template result rather than raw pre-filter records.

### 4.10 RB-038 — Editing tasks belonging to active processes

This requirement is marked `(likely invalid)` in the specification. Do not silently discard it. During Phase 0:

- Reproduce the reported issue on an active process task.
- Determine whether the fields are read-only solely because the task belongs to a process.
- Compare behavior against ordinary task editing and U-028.
- Verify exact permission checks.

If the defect exists, implement:

- Same edit permissions as an ordinary task.
- Authorized user can edit assignee (including self-assignment), priority, due date, category, department, and status.
- Editing an active process task must never mutate the reusable process template.
- Record assignee and other material changes in activity.
- Notify the new assignee according to RB-013 without duplicates or self-notification when existing rules suppress it.
- If a field is genuinely constrained by process dependency rules, keep that field disabled with a tooltip explaining why; do not make all process-task fields read-only merely because of process linkage.

If the audit proves the reported behavior is not present or is not valid, document evidence and ask for approval before marking RB-038 not applicable. Do not expand permissions beyond U-028.

### 4.11 RB-039 — Process root task UI

**Task list:**

- One root row per active process run.
- Process icon on the root.
- Steps collapsed by default.
- Root progress based on immediate steps only, excluding Cancelled steps.
- Expand reveals the nested steps in template order.

**My mode:**

- Step assignee sees their assigned step and the minimum root context.
- Other assignees' steps are not displayed as sibling rows.
- Context root must not bypass access rules or reveal inaccessible information.

**Processes page:**

- Opening an active process opens the corresponding root task.
- All steps appear inside its Subtasks block.
- Process dependencies and Result block remain visible/functional.

### 4.12 RB-040/RB-041 — Navigation and standalone Work shell

Build route behavior around two distinct entry contexts:

1. **Legacy multi-module entry point:** continues to behave as today and allows all still-active modules, including Work, to remain reachable.
2. **New Work-only entry point:** exposes only Work and has no path to unrelated modules.

Do not accidentally apply Work-only route guards globally. A route redirect intended for the standalone entry point must not break the legacy multi-module application.

**New Work-only entry point:**

- Propose a subdomain or path after inspecting hosting, routing, DNS, auth callback, cookies/session, CORS, and deployment setup.
- The product owner must approve the URL shape before DNS/hosting or auth redirect configuration changes.
- Hide module switcher/`‹ Modules`, cross-module links, module breadcrumbs, and any settings navigation leading to unrelated modules.
- Direct routes for other modules redirect to Tasks.
- The Work identity remains in the header.
- Initial route after sign-in is Tasks.
- Profile, language, notifications, authorized Admin Panel (employees/departments/roles), Tasks, Recurring Tasks, Processes, and Trash remain available.
- Use the same user identity and authentication account. No duplicate employees/users or parallel authentication.
- Keep old multi-module entry point working.
- Update invitation, password reset, and relevant task notification links to the new Work URL where appropriate, without invalidating legitimate legacy links unexpectedly.
- Preserve both old and new auth callback/redirect allowlists during transition as needed.

**RB-041 sidebar and disabled pages:**

- New order: Create Task; Tasks; Recurring Tasks; Processes; Trash at the bottom.
- Remove Work and Planning *pages* from the Work sidebar and disable their old page routes with redirect to Tasks.
- Do not remove the Work module application identity or standalone Work route.
- Do not physically delete Work/Planning data, tables, APIs, or code.
- Prepare dependency inventory for any future physical deletion, which is not part of Stage 3.

---

## 5. Backend, API, and Data Contracts

### 5.1 General rules

- Follow the project's current API style.
- Reuse the existing canonical task mutation path.
- Every critical operation must perform server-side authorization.
- Avoid duplicating policy logic between endpoints; centralize transition and role checks in the domain/service layer or existing database function pattern.
- Use stable domain error codes.
- Apply task mutation, activity event, and necessary notification/outbox records in one transaction where feasible.
- Make retries idempotent.
- Do not expose hidden task or employee data through error details.
- Avoid trusting client-supplied actor IDs, role names, department ownership, process ownership, or task parent IDs without server validation.

### 5.2 Suggested logical operations (map to existing contracts)

| Operation | Required behavior |
|---|---|
| Change task status | Authenticate, authorize edit, load current state, validate transition graph/permission, enforce completion guard, mutate status, update paused-from state if required, write activity, schedule notification |
| Pause task | Require edit permission and allowed source state; persist previous state and optional reason; do not start timer; write activity |
| Cancel task | Require task author/Director/Administrator; reject Done; persist optional reason; write activity and notification only per existing policy |
| Reopen Cancelled | Return to To do; validate authority using existing reopen rules; write activity |
| Complete task | Enforce direct-child gate transactionally; checklist warning handled as confirmation UX, not a server blocker; status path must still be valid |
| Assign/change department | Validate directory reference; preserve archive behavior; write old/new values in activity |
| List tasks | Apply closed-state exclusion before ancestor context; calculate counts and visible rows consistently; preserve pagination/tree integrity |
| List recurring templates | Apply view membership, filters, allowed access, and minimal ancestor chain |
| List Trash | Return only authorized deleted roots/records according to RB-020/U-011; include subtree count and remaining retention |
| Restore Trash item | Restore the correct deletion operation and subtree; preserve hierarchy/data; write activity and required notifications according to existing rules |
| Launch process | Create a run root task and step descendants atomically/idempotently; keep process template unchanged |
| Update process step task | Apply normal task edit permission rules; mutate run task only, never template |
| Route resolution | Resolve old multi-module versus new Work-only entry context; redirect only within the correct context |

### 5.3 Status transition endpoint contract

The server contract should return or support:

- Current status.
- Requested target status.
- Whether the transition is allowed.
- Domain reason/error code when rejected.
- Whether confirmation is required because the checklist is incomplete.
- Number of unchecked checklist items, when the caller can see the task.
- Whether the direct-subtask completion gate blocks completion.

Do not allow the frontend to send a boolean such as `force_complete=true` to bypass the server gate. The checklist warning is a UX confirmation, not permission to bypass U-003.

### 5.4 Activity and notification event requirements

Use the existing RB-013 architecture. Add or extend event types only where missing:

- Status changed (old/new canonical status, actor, time).
- Task paused/resumed, including previous and restored status.
- Task cancelled/reopened.
- Optional pause/cancel reason.
- Department changed (old/new department IDs and safe display snapshot if needed).
- Assignee changed for process tasks.
- Process root created/launched.
- Existing process run regrouped (system/migration actor with migration correlation ID).
- Trash opened/restored/deleted only if existing product convention requires an event; do not invent noisy events for simple navigation.

Notifications must:

- Reuse current recipient selection and RB-013 deduplication.
- Exclude actor by default.
- Avoid notifications to unrelated employees.
- Preserve task visibility; a notification must not reveal a hidden task.
- Avoid duplicate notification creation on transaction retry or migration replay.

### 5.5 Security and authorization matrix

Audit and update the real role matrix. At minimum test roles that exist in the application: Owner, Administrator, Director, Manager, and production-role employees such as Sushi Master and Sous Chef. Do not assume role names beyond what the database/repository contains.

| Action | Required policy |
|---|---|
| View task | Existing task visibility rules |
| Change ordinary task fields | Existing ordinary task edit permission |
| Change process task fields | Same rules as ordinary task under U-028 |
| Change status forward/backward | Task edit permission plus transition graph |
| Set On hold | Any user with task edit permission, from allowed states |
| Set Cancelled | Task author, Director, or Administrator |
| Review to Done | Default: any user with task edit permission, subject to formal question mapping correction |
| Reply to a comment | Authenticated user with access to the task; no comment ownership/admin requirement |
| View Trash | Task author sees own deleted tasks; Director/Administrator see all, per RB-020/U-011 |
| Restore Trash item | Existing RB-020/U-011 authorization; do not broaden |
| View archived department label | Only through an authorized task/template record |
| Directly open another module from Work-only URL | Redirect to Tasks; do not reveal module contents |

Security testing must include direct API/RPC attempts, not just hidden buttons.

---

## 6. Database and Migration Strategy

### 6.1 General migration principles

1. Inspect actual schema and migration history first.
2. Never assume a migration file is pending because it exists locally.
3. Never blindly replay migrations already applied to the target.
4. Prefer additive, forward-compatible changes.
5. Do not rename/drop legacy columns in the same release unless every code consumer is known and the migration is demonstrably safe.
6. Use explicit constraints, indexes, and foreign keys based on actual query patterns.
7. Keep migrations transaction-safe where the platform supports it.
8. Make data conversions idempotent and observable.
9. Test against a copy/sanitized dataset that preserves production-like relationships and edge cases.
10. Provide a dry-run report and before/after reconciliation for every data migration.
11. Write rollback/recovery instructions; a nominal down migration must not destroy data written after the migration.
12. Do not modify Production during local/UAT implementation. Production release remains governed by RB-029 and explicit authorization.

### 6.2 Status migration — RB-032/P-10

**Pre-migration:**

- Query exact current status distribution and identify unknown values.
- Check whether status is stored as enum, lookup table, text, event payload, or a combination.
- Inspect every consumer: frontend labels, filters, API validators, database constraints, scheduled jobs, recurrence generation, process tasks, exports, notifications, reports, analytics, saved views, and integrations.
- Check whether any status transition is implemented in multiple locations.

**Design:**

- Use stable canonical codes/IDs for seven statuses.
- Keep locale display labels in the translation system.
- Enforce only valid values at DB/API boundary.
- Keep old-value compatibility aliases only for an explicitly documented transition window; do not allow old values to persist after successful migration.
- Store `paused_from_status` (or equivalent) for On hold.
- Define how a concurrent pause/resume is resolved.

**Mapping:**

Apply the specification's exact mapping. Before applying, produce counts per old status and predicted counts per new status. Unknown old values block migration until approved.

**Execution:**

- Run on a sanitized copy first.
- Use one controlled migration/backfill with an audit report.
- Reconcile total rows before and after.
- Verify every task has exactly one valid canonical status.
- Verify no child/task links, comments, events, or notifications were changed unexpectedly.
- Verify legacy values no longer exist in current task rows.
- Preserve historical event payload meaning.

**Rollback:**

- Preserve a mapping/audit table or deterministic mapping evidence sufficient to restore the previous labels if rollback is approved.
- Do not automatically roll back status changes after users have begun working with new statuses unless the recovery plan accounts for new states and transitions.

### 6.3 Department migration — RB-034

- Prefer adding a nullable department reference to the existing task table and relevant template records, only if the schema has no equivalent.
- Reuse the employee directory department table and its ID.
- Do not add a separate `task_departments` directory.
- Existing task rows default to no department unless there is already an authoritative source field.
- Do not backfill from assignee department automatically.
- Use a foreign key or equivalent reference that supports archival semantics.
- Archive/soft-delete a directory record rather than hard-delete while referenced.
- Add indexes only after checking actual task-list filter query plans.
- Add department to process templates and recurring templates if those models are distinct.
- Do not automatically inherit department into child tasks or generated tasks unless their own template explicitly sets a department.

### 6.4 Process root migration — RB-039

This is a high-risk structural data migration.

**Dry-run requirements:**

For every active process run, preview:

- Current process/run/step IDs.
- Proposed new root task fields.
- Proposed step-to-root and nested parent links.
- Proposed root assignee.
- Number of steps and existing hierarchy.
- Dependencies/result references affected.
- Existing comments/events/attachments/notifications and proof they remain linked to the same step IDs.
- Conflicts and skip reasons.

**Migration rules:**

- Process one run atomically where possible.
- Create exactly one root task per eligible active run.
- Use a stable unique relation from process run to root task to prevent duplicates.
- Re-parent existing step task IDs; do not clone/recreate step tasks.
- Preserve internal nested step hierarchy.
- Preserve statuses, dates, assignees, checklist, comments/replies, attachments, activity, notifications, dependencies, and result data.
- Preserve ordering using the existing template step order or the canonical order field.
- Completed process runs are not migrated.
- Existing runs with conflicts are skipped and reported, not force-converted.
- Rerunning the migration/dry-run must not create duplicate roots or repeatedly change parent links.

**Validation:**

For each converted run, assert:

- One root exists and is linked to exactly one process run.
- All expected step tasks exist exactly once.
- Every step has its intended parent; nested template hierarchy is preserved.
- All original step task IDs remain unchanged.
- Status distribution is unchanged for the step tasks.
- Event/comment/attachment/notification counts and references are unchanged.
- Process dependencies and Result block resolve correctly.
- No completed process run was changed.

**Recovery:**

Keep a durable conversion mapping from process run to root and each old/new parent link. Recovery must be able to restore parent links without dropping task data. Do not use a destructive rollback that deletes root records containing new post-migration activity. Define how a root with new activity is handled before production migration.

### 6.5 Trash navigation and query changes — RB-036

Prefer reusing existing soft-delete fields, deletion operation IDs, 30-day retention metadata, restore function, and cleanup job. Do not create a new Trash table if existing RB-020 records are sufficient.

Verify:

- The item in Trash represents the root deletion operation rather than duplicating every descendant as a separate user-visible entry, if that is how RB-020 currently works.
- Subtask count matches the whole deleted subtree.
- Days remaining use the same time zone/date rule as the existing retention mechanism.
- Restoring the root restores the deleted subtree from that operation.
- If the original parent is still deleted, use the existing RB-020 rule that the restored item becomes a root.
- Search/sort are permission-filtered server-side.
- The cleanup job still permanently deletes only records older than the approved 30-day retention period and their eligible files.

### 6.6 Migration artifacts and release inventory

After creating migrations:

- Update schema snapshots/types/generated database definitions using existing project commands.
- Update the project's migration manifest/production SQL inventory if the repository has this workflow.
- Review generated SQL diff; do not assume generation alone proves it is safe.
- Verify local migration ordering against existing UAT migration history.
- Ensure no duplicate timestamps/IDs and no hidden skipped migration.
- Record exact migration IDs, dependencies, test result, and rollback/recovery notes.

---

## 7. Detailed Implementation Phases and Exit Gates

Follow the Stage 3 recommended sequence unless Phase 0 discovers a concrete dependency requiring an explicitly documented adjustment. A sequencing adjustment must preserve the logic below: quick fixes first, then navigation, then status model/card, department/filter, process structure, final regression.

### Phase 0 — Audit and Design (all RB-030–RB-041)

**Deliverables:** `docs/stage-3-audit.md`, traceability matrix, actual status report, process-run migration inventory, closed-parent anomaly list, department directory map, dependency map, visual reference inventory, issue/decision register, migration plan.

Tasks:

1. Complete repository and source-document audit.
2. Inspect every visual reference in `task3.pdf`.
3. Reproduce the reported task #226 completion/checklist error and the process-task read-only behavior for RB-038, if the records still exist in a safe test environment.
4. Inspect Trash's current location and role visibility.
5. Inventory status values/counts and all code consumers.
6. Inventory active/completed process runs and data relationships.
7. Inventory closed parents with active children.
8. Inventory department directory and archive behavior.
9. Map Work and Planning route/data/component dependencies.
10. Identify hosting/auth constraints for separate Work URL.
11. Produce migration dry-run strategy and test fixture plan.
12. Resolve or escalate ambiguity register items before the dependent code/data changes.

**Exit gate:** all inventories exist, high-risk unknowns are isolated, and each requirement has file/object/test ownership.

### Phase 1 — Fast Fixes: RB-031, RB-035, RB-036, RB-038

#### Phase 1A — RB-031 completion flow

1. Trace every completion trigger and ensure all use the canonical server transition path.
2. Separate checklist warning logic from direct-subtask blocking logic.
3. Implement a single confirmation dialog for unchecked checklist items.
4. Remove the mandatory completion checkbox.
5. Add the one-line timer-not-started warning where relevant.
6. Implement one business-rule error surface and remove duplicate page-level messages.
7. Show `Retry` only for transient technical errors.
8. Add link/anchor to incomplete subtasks.
9. Add consistent behavior for task card, list, process, and recurring instances.
10. Preserve U-003 on the server and under concurrent updates.

**Tests:**
- Parent with all subtasks Done and 2 unchecked checklist items: one confirmation, then Done succeeds.
- Parent with an active direct child: completion denied; one error; no retry.
- Parent with a Cancelled child: once RB-032 semantics exist, cancelled child does not block.
- Parent with an On hold child: blocks completion.
- Timer not started: warning appears once.
- Timer started: warning absent; timer is not changed by status transition.
- Technical failure: retry appears and is idempotent.

#### Phase 1B — RB-035 closed-task visibility

1. Locate all task query endpoints and the shared tree/visibility pipeline.
2. Use one status-classification helper that recognizes both the current legacy values (`Виконано`, `Скасовано`, and their actual stored equivalents) and the canonical Stage 3 values. This lets RB-035 be delivered before the status migration without divergent query logic.
3. Apply Done/Cancelled exclusion before ancestor context generation when Show Closed is off.
4. Promote active children of closed parents to visible top-level entries with parent-link label.
5. Recalculate active/overdue counts and displayed row count from final filtered results.
6. When Show Closed is on, preserve true hierarchy placement.
7. Apply consistently to My, Teams, Relevant, All, search, combined filters, sorting, pagination, and expand/collapse.
8. Verify no hidden closed sibling appears as context.
9. Produce the requested anomaly list; do not mutate anomalous data as part of this requirement.

**Tests:**
- Closed parent does not appear as context.
- Active direct child appears at top level and links to parent.
- Multiple closed ancestors do not create duplicate rows or leak sibling data.
- All task modes behave identically.
- Counts and rows shown exclude hidden parents.
- Show Closed on restores hierarchy.
- Search/filter/sort/pagination preserve closed exclusion.

#### Phase 1C — RB-036 Trash access and entry

1. Audit existing Trash entry and retain existing access behavior.
2. Add sidebar Trash shortcut at the bottom while preserving existing entry if one exists, pending the title/bullet discrepancy resolution.
3. Ensure entry is visible to all users but results are filtered by RB-020/U-011.
4. Implement requested columns, search, sort, remaining-days display, and restore.
5. Add post-delete `Undo` and `Open Trash` actions.
6. Reuse existing soft-delete/restore/cascade operation IDs and 30-day cleanup.
7. Confirm direct API calls cannot see or restore unauthorized items.

**Tests:**
- Ordinary author sees only their own deleted task entries.
- Director and Administrator see all.
- Other users see no unauthorized deleted task data.
- Restore preserves subtree and old parent relation when still available.
- Deleted parent fallback follows RB-020.
- Undo restores once and does not duplicate activity/notifications.
- Search/sort do not bypass permissions.
- Retention countdown matches cleanup timestamp rules.

#### Phase 1D — RB-038 process-task edit parity

1. Reproduce the issue using a process task.
2. Compare `canEdit`/server permission decisions with ordinary tasks for the same actor.
3. Remove any special blanket read-only condition based solely on process linkage, if present.
4. Permit edits to assignee, priority, due date, category, department (once introduced), and status under ordinary task rules.
5. Ensure process template records are never updated by editing a launched process task.
6. Preserve dependency-based restrictions and explain them in tooltips.
7. Record events and notify the new assignee according to RB-013.

**Tests:**
- Director/Administrator with edit permission can assign self to an active process task.
- Manager/employee access follows existing ordinary task permission matrix.
- Unauthorized users cannot edit.
- Template data is unchanged after process task edits.
- Activity and assignee notification are correct and deduplicated.

**Phase 1 exit gate:** RB-031/035/036 implemented and verified; RB-038 implemented if actual issue exists or formally documented as not applicable with approval; Stage 1–2 task/list/trash regressions pass.

### Phase 2 — Navigation: RB-041, then RB-040

#### Phase 2A — RB-041 menu and page route cleanup

1. Map current Work/Planning pages, routes, menu config, nested layouts, module registry, and shared functionality.
2. Remove Work and Planning page items from the Work sidebar.
3. Set new sidebar order exactly: Create Task, Tasks, Recurring Tasks, Processes, Trash at bottom.
4. Set Tasks as the default/start page.
5. Disable old Work/Planning page routes and redirect to Tasks.
6. Preserve code/data/tables/APIs and any shared components.
7. Keep Work module identity/title in header.
8. Keep admin/profile/language/notifications accessible.
9. Test direct URLs, internal links, browser refresh, back/forward history, and notification deep links.

#### Phase 2B — RB-040 standalone Work URL

1. Inspect hosting/deployment topology, domains, reverse proxy, path routing, TLS, cookies, auth callback URLs, CORS, CSP, and environment configuration.
2. Prepare a comparison of subdomain versus path-based URL:
   - Operational complexity and DNS requirements.
   - Existing hosting compatibility.
   - Auth/session cookie and redirect behavior.
   - Deep link support.
   - Email invitation/reset/notification routing.
   - Future independence from other modules.
3. Recommend one approach and obtain approval for the URL shape before DNS/hosting/auth configuration changes.
4. Implement a distinct route/application context for Work-only access.
5. Add route guard so other-module direct URLs redirect to Tasks only within this context.
6. Remove all links/switchers/breadcrumbs that lead outside Work in this context.
7. Preserve the legacy multi-module entry point and its existing module navigation.
8. Ensure same auth account, same database identities, same departments/roles, same notifications.
9. Ensure post-login landing is Tasks.
10. Update Work-specific invite/password-reset/task notification URLs and callback allowlists.
11. Keep old email links working where they legitimately point to the legacy application; do not globally rewrite all unrelated module emails.
12. Produce a route matrix and a dependency map for future module removal.

**Navigation tests:**
- New Work URL: login, refresh, Tasks, Recurring Tasks, Processes, Trash, profile, language, notifications, admin panel.
- No module switcher or external-module link.
- Direct route to another module redirects to Tasks.
- Direct route to Work/Planning pages redirects to Tasks.
- Old URL retains other active modules and Work access.
- Legacy links do not accidentally enter the isolated Work-only route unless the email is intentionally Work-specific.
- Invite/password-reset/deep links target the approved Work URL and complete auth successfully.

**Phase 2 exit gate:** exact menu order and route behavior pass; no data/API deletion; old entry point is unchanged; standalone entry point uses shared identity/services and has no navigation escape.

### Phase 3 — Statuses and Task Card: RB-032 first, then RB-030

#### Phase 3A — RB-032 status model and server transition graph

1. Complete status inventory and mapping approval.
2. Add/extend canonical status values and localized labels.
3. Centralize status transition logic on the server.
4. Implement forward-one-step, backward-any-previous, On hold, Cancelled, reopen-to-To-do, and generated-task initial state rules.
5. Implement permission rules: On hold any task editor; Cancelled task author/Director/Administrator; Review-to-Done default any task editor per formal P-11 answer, while recording the incorrect cross-reference in the decision log.
6. Ensure On hold stores previous status and does not become overdue.
7. Ensure Cancelled is a closed state, excluded from parent progress and does not block parent completion.
8. Ensure status changes never start the timer.
9. Update status dropdowns/chips/filters and all server validators.
10. Update task creation, recurring generation, process launch, reopening, imports, and any other code path that sets a status.
11. Create migration dry run, run it on a copy, reconcile counts, then apply to authorized test/UAT according to the project's release workflow.
12. Confirm no unknown status values remain unhandled.

**Transition matrix tests:**

- Backlog -> To do (allowed).
- To do -> In progress (allowed).
- In progress -> Review (allowed).
- Review -> Done (allowed for any task editor by default).
- To do -> Done (rejected).
- Backlog -> In progress (rejected).
- In progress -> Done (rejected).
- Review -> In progress (allowed).
- Review -> Backlog (allowed, as any previous main status).
- In progress -> To do (allowed).
- To do -> On hold (allowed).
- In progress -> On hold (allowed).
- Review -> On hold (allowed).
- Backlog -> On hold (rejected).
- Done -> On hold (rejected).
- Cancelled -> On hold (rejected).
- Cancelled -> To do (reopen; subject to existing reopen permission).
- Done -> Cancelled (rejected).
- Backlog/To do/In progress/Review -> Cancelled (only task author/Director/Administrator).
- unauthorized actor -> transition rejected at API/database.
- recurring/process-generated task starts To do; Backlog unavailable.

#### Phase 3B — Status migration

1. Use approved exact mapping.
2. Preserve historical event meanings.
3. Reconcile counts and references.
4. Verify all list filters/status chips and task queries use canonical values.
5. Verify old status values cannot be written through the API.
6. Verify translation switch updates labels without mutating stored codes.
7. Keep rollback mapping and recovery instructions.

#### Phase 3C — RB-030 compact header built around new statuses

1. Implement title/number first line and same-row actions.
2. Add second-line chips for status, priority, category, incomplete subtasks count.
3. Use status next action and dropdown per RB-032.
4. Convert confirmations to popover/modal overlay.
5. Convert business-rule errors to one compact, anchored message.
6. Add tooltip/one-line explanation for disabled controls.
7. Tighten top spacing and maintain 16–24px gap to first block.
8. Convert no-description/no-subtasks/no-attachments sections into one-line action rows.
9. Keep right properties column stable except Department integration.
10. Verify no cumulative layout shift when errors, loading, confirmations, or save states appear.

**Phase 3 exit gate:** status data and transition policy are correct at server/API level; no old values remain in current tasks; timer remains independent; UI is responsive and stable; RB-030 screenshot criteria pass.

### Phase 4 — Department and Filters: RB-034, RB-033, RB-037

#### Phase 4A — RB-034 Department model and UI

1. Reuse canonical employee department directory.
2. Add nullable department ID to tasks and relevant templates if missing.
3. Add field to task create/detail, recurring template, process template.
4. Add optional hideable list column.
5. Add activity event for department changes.
6. Preserve archived directory references and display archived marker.
7. Do not inherit parent department to children.
8. Update validators, server commands, API types, generated DB types, and fixtures.

#### Phase 4B — RB-033 task list and recurring filters

1. Extend existing multi-select component and query semantics.
2. Add executor/category/department multi-select.
3. Add employee and department search.
4. Add Unassigned for executor and department.
5. Hide inactive employees by default but return them for explicit search.
6. Add selected value counts.
7. Update Reset filters.
8. Add same filters to Recurring Tasks.
9. Ensure AND/OR semantics and stable set deduplication.
10. Verify compatibility with status/priority filters and RB-035 closed filtering.

#### Phase 4C — RB-037 Recurring Tasks modes

1. Implement My/Teams/Relevant/All mode selector.
2. Default to My.
3. Implement exact template/subtask membership semantics.
4. Use direct reports only for Teams.
5. Apply U-004 minimal ancestor chain.
6. Align counters with RB-019.
7. Persist selected mode only within current session.
8. Integrate new filters.
9. Separate template-tree filtering from generated-task listing behavior.

**Phase 4 exit gate:** department CRUD/archive behavior preserved; task and recurring filters match exact selection semantics; four recurring views and counters pass role-based tests.

### Phase 5 — Processes: RB-039

#### Phase 5A — Process launch model

1. Implement process launch so it creates one root task.
2. Create step tasks as root subtasks in template order.
3. Preserve nested step hierarchy.
4. Set root assignee to process responsible person if configured, otherwise the launcher.
5. Preserve dependencies and Result block.
6. Root starts with the correct initial status and progress 0/N.
7. Ensure no child/step is duplicated or orphaned.
8. Make launch operation transactional/idempotent so retries do not create duplicate roots or steps.

#### Phase 5B — Existing active process regroup migration

1. Produce dry-run report for every active process run.
2. Validate conflicts.
3. Test conversion against a copy/sanitized database.
4. Apply only to active runs.
5. Leave completed runs unchanged.
6. Preserve step task IDs and all associated data.
7. Keep per-run mapping/recovery information.
8. Reconcile before/after process counts and step counts.

#### Phase 5C — Process views and editing integration

1. Process page opens root task with steps under Subtasks.
2. Task list collapses process children by default.
3. My mode shows a step assignee only their own step plus root context.
4. Process icon/title/progress are correct.
5. Process task editing follows U-028.
6. RB-034 department is available in process template and launched step tasks only according to explicit template values; no implicit department inheritance.

**Phase 5 exit gate:** new and migrated active processes have one root each; steps are preserved; completed runs untouched; permissions, dependencies, progress, and views pass.

### Phase 6 — Cross-Feature Regression and Hardening

Run the full regression scope for Stages 1–3, with particular focus on explicitly changed behavior:

- RB-001–RB-029 regression, except documented superseded behavior.
- RB-030–RB-041 full acceptance.
- U-021–U-035.
- RB-021 comment reply permission (any authorized task reader can reply to any comment).
- RB-020 Trash retention, subtree restore, cleanup.
- RB-024 recurring task generation and scheduling.
- RB-028 employee creation and access behavior.
- RB-013 activity/notifications.
- Existing other modules and legacy entry point.

Run:

- Unit/domain tests.
- Database migration/integration tests.
- RPC/API tests.
- RLS/permission tests.
- Frontend component tests.
- Browser/E2E scenarios.
- Visual regression/manual responsive tests.
- Accessibility checks.
- Performance/query-plan tests.
- Localization tests.

Do not claim Production acceptance from local/UAT-only evidence.

### Phase 7 — UAT Acceptance, Release Runbook, and Production Readiness

1. Apply migrations to UAT only according to the authorized workflow.
2. Run migration verification and actual UAT role-based API/browser scenarios.
3. Validate status distribution and process conversion on UAT.
4. Validate invitation/auth links in the new Work URL context.
5. Validate no regression in existing Work or other modules.
6. Prepare Production migration order, backup/restore runbook, rollout steps, rollback/recovery, expected downtime, and smoke tests under RB-029.
7. Do not modify Production until the owner explicitly authorizes the release step and the RB-029 backup/acceptance conditions are met.
8. Keep frontend deployment a separate, explicitly authorized operation; do not bundle it into a database migration unless the release authorization explicitly includes it.

**Phase 7 exit gate:** UAT acceptance has evidence for all requirements; migration and rollback plans are reviewed; remaining risks and any not-run scenarios are listed.

---

## 8. Test Strategy and Mandatory Acceptance Scenarios

### 8.1 Test layers

Use the lowest authoritative layer for each invariant and add UI tests for user-facing behavior.

1. **Unit/domain tests:** transition graph, progress, filtering predicate composition, view membership, process-root mapping, remaining-trash-days calculation.
2. **Database/integration tests:** constraints, status migration, process regrouping, task relations, idempotency, concurrent completion/status updates.
3. **API/RPC tests:** authentication, authorization, error codes, task access, status transitions, department assignment, Trash reads/restores, process edit parity.
4. **Frontend/component tests:** menus, chips, counters, popovers, confirmation dialogs, filter selection/search/reset, empty states, status labels.
5. **Browser/E2E:** full user journeys across role accounts and route contexts.
6. **Visual tests:** PDF reference comparisons and the required task #226 layout at 1920x1080 and supported responsive sizes.
7. **Accessibility:** keyboard-only operation, focus order, tooltip alternatives, dialog focus trapping/restoration, accessible names, color contrast, reduced motion.
8. **Performance:** large task trees, multi-filter queries, recurring templates, Trash list, process-run details, and count queries.

### 8.2 Role matrix

Use actual roles discovered in the repository/database. At minimum test:

- Owner.
- Administrator.
- Director.
- Manager.
- A production-role employee (e.g. Sushi Master).
- A production-role employee (e.g. Sous Chef).
- A user who can read a task but cannot edit it.
- A user who cannot read the task.
- Anonymous caller.

Do not invent a role or grant a permission merely to satisfy a test. Test user relationships and task access explicitly.

### 8.3 Mandatory task-card and completion scenarios

- Open task #226 (if still present in the test dataset, otherwise create a sanitized equivalent): compact header, no blank region, title/actions aligned, second-line chips.
- For a task without description, subtasks, or attachments, empty states each use a compact one-line action.
- Open/close completion confirmation; underlying content does not move.
- Task with all direct subtasks complete and two unchecked checklist entries: one warning, then successful completion after one confirmation.
- Task with one incomplete direct subtask: completion rejected; a single message; link to subtasks; no Retry.
- Same completion behavior from card, list, process and recurring tasks.
- Timer-not-started warning appears one time; status transition never starts/stops timer.

### 8.4 Mandatory status scenarios

- Status transitions from list row in one click/menu without Start/Schedule.
- Primary sequence: Backlog -> To do -> In progress -> Review -> Done.
- Jumping forward more than one step is disabled in UI and rejected through API.
- Return from Review to In progress works.
- Return to any earlier primary state works.
- On hold from To do/In progress/Review works for task editor.
- On hold cannot be set from Backlog/Done/Cancelled.
- On hold restores previous status and is not overdue; still visible; blocks parent completion.
- Cancelled can be set from any state except Done by task author/Director/Admin only.
- Unauthorized user cannot cancel through API.
- Cancelled is hidden by default, does not block parent completion, and is excluded from progress.
- Reopen Cancelled returns to To do.
- Status change does not start timer.
- Process/recurring generated tasks start To do; Backlog unavailable.
- Status display changes when language is changed; stored code remains stable.
- Migration reconciles every status count; no unapproved legacy statuses remain.

### 8.5 Mandatory filter and department scenarios

- Two executors + one category + one department return only records matching `(executor A OR executor B) AND category X AND department Y`.
- Unassigned executor works alone and alongside named executors using OR.
- Unassigned department works alone and alongside named departments using OR.
- Search finds active employee and inactive employee when explicitly searched.
- Inactive employees are not shown in the default unsearched option list.
- Selected count is correct.
- Reset clears old and new filters.
- Task list and Recurring Tasks page have identical semantics.
- Create task with no department, then assign one.
- Subtask does not inherit parent department.
- Archive a department with existing references; references remain and display `(archived)`.
- Department changes create activity events.

### 8.6 Mandatory closed-task and Trash scenarios

- With Show Closed off, no Done/Cancelled row is visible in any mode, including context.
- Active child of closed parent appears at top level with safe clickable parent label.
- Counts and Rows Shown exclude hidden closed rows.
- With Show Closed on, closed tasks appear at correct hierarchy positions.
- Trash shortcut visible to every user, list data filtered by permission.
- The existing RB-020/U-011 author-versus-deleting-actor interpretation is preserved or clarified; Director/Admin see all.
- Delete action still soft-deletes task subtree and preserves data during retention.
- Toast provides Undo and Open Trash.
- Undo restores immediately without duplicates.
- Restore from Trash returns descendants to original position where parent is available; if parent is also deleted, RB-020 fallback applies.
- Search/sorting respect authorization.
- 30-day remaining count matches cleanup schedule.
- Existing cleanup/retention job remains idempotent and safe.

### 8.7 Mandatory Recurring Tasks scenarios

- Page opens in My mode.
- My includes template assigned to current user OR template with at least one subtask assigned to current user.
- Teams includes templates/steps assigned to direct reports only.
- Relevant includes current user's assignee/author/participant relationship on template or any subtask.
- All includes all templates accessible by user.
- Minimal ancestor chain shown; nonmatching siblings hidden.
- Counters align with RB-019 and visible matching results.
- Selected mode persists for the session.
- RB-033 filters work on templates and nested template structure.
- Existing recurrence generation/instance windows and U-012–U-014 behavior remain unchanged.

### 8.8 Mandatory process scenarios

- Launch a process with five steps: one root appears in All with progress 0/5; steps are collapsed by default.
- Expand root: five ordered steps appear under Subtasks.
- Nested step hierarchy from template is preserved.
- Process dependencies still block/allow steps as before.
- Process Result block remains functional.
- Root assignee is configured responsible person or launcher if none is configured.
- Step assignee in My sees own step plus root context, not other steps.
- Process page opens the root.
- Director/Administrator with ordinary task edit permission can assign self to a process task; event appears; template does not change.
- Existing active process migration preserves task IDs, statuses, comments/replies, checklist, attachments, events, notifications, dependencies, and result data.
- Completed process runs are unchanged.
- Rerunning conversion does not create duplicate roots or steps.

### 8.9 Mandatory navigation scenarios

- Work-only URL loads Tasks after sign-in.
- Existing email/password account works; no duplicate identity.
- Work header contains Work identity but no module switcher/`‹ Modules` or external module links.
- Direct URL to another module redirects to Tasks within Work-only context.
- Work and Planning page routes redirect to Tasks.
- Menu order is exact: Create Task, Tasks, Recurring Tasks, Processes; Trash at bottom.
- Profile, language, notifications, admin panel (employees/departments/roles) work within Work.
- Invitation, password reset and relevant notifications route to the approved Work URL.
- Old multi-module URL continues to expose all still-active modules, including Work.
- Shared user/department/role data remain the same.
- No old page/table/data is physically deleted.

### 8.10 Stage 1–2 regression

Re-run relevant Stage 1–2 test suites and scenarios, including:

- Arbitrary task nesting and cycle rejection.
- Parent reassignment and subtree preservation.
- Existing recurrence template/instance behavior, generator and timezone.
- Employee create/edit/deactivate/PIN reset/auth as affected by department additions.
- Comment edit/delete permissions and the corrected reply access rule.
- Checklist editing.
- Activity collapse/expand, event immutability, notification read state.
- Attachment access, Trash privacy, restore/30-day cleanup.
- Process existing behavior and task editing.
- Browser compatibility and responsive behavior.

Any failure must be classified as new regression, known pre-existing failure, test-environment issue, or not reproducible, with evidence. Do not relabel an application failure as an environment issue without reproducing it.

---

## 9. Performance, Accessibility, and Reliability Requirements

### 9.1 Query and tree performance

- Apply filters and status visibility on the server before building context rows.
- Avoid loading full task trees and hiding rows only in the browser.
- Use stable IDs and stable sorting tie-breakers.
- Do not paginate arbitrary flattened rows if that separates children from parents. Paginate at safe root/group boundaries or use a server-defined tree cursor.
- When a matching descendant is on a later page, include its minimum required context in that page response.
- Reuse current indexes; add indexes only after query-plan analysis.
- Avoid N+1 queries for counts, department labels, process roots, and status transitions.
- Cache invalidation must update old/new parent chains, root progress, filter counts, process root counts, and view counters after mutations.

### 9.2 Accessibility

- Status dropdown must be keyboard accessible and announce disabled-transition reasons.
- Popovers/dialogs must have correct focus management; Escape closes where safe; focus returns to trigger.
- Do not rely only on color for On hold/Cancelled.
- Tooltips cannot be the only way to discover essential instructions.
- Filter selection, search results, selection counts, and reset must be announced to assistive technology.
- Tree rows must expose expanded/collapsed state and keyboard operation where applicable.
- Status labels must be translated and have accessible names.
- The Trash item icon must have a label.

### 9.3 Reliability and observability

Record safe structured diagnostics for:

- Invalid status transitions.
- Failed completion due to direct children.
- Process root creation/conversion failures.
- Migration conflicts/skipped runs.
- Department reference validation failures.
- Task query/count mismatch where detectable.
- Permission denials for critical operations.
- Failed notifications and retries.

Do not log secrets, file contents, full descriptions, or unnecessary personal data. Include correlation IDs for process migration and status commands when supported.

---

## 10. Risk Register and Mitigations

| Risk | Severity | Mitigation / required evidence |
|---|---|---|
| Status migration maps unknown values incorrectly | Critical | Exact inventory/counts; unknown-value approval gate; dry run; before/after reconciliation |
| Status logic differs between UI/API/database paths | Critical | One canonical server transition function; direct API tests for every transition |
| Completion guard and cancelled/on-hold semantics conflict | High | Centralize status classification and direct-child gate; test all child states |
| Status change starts timer accidentally | High | Separate status and timer commands; regression tests with timer active/inactive |
| Closed tasks leak through ancestor context or counts | High | Filter matching set before context construction; all-view/count/pagination tests |
| Active child becomes orphaned in visible tree | High | Promote to visible root with safe parent link; tests for nested closed ancestors |
| Trash shortcut exposes unauthorized deleted tasks | Critical | Entry visibility separate from result authorization; RLS/API role matrix |
| Department deletion breaks existing task/template links | High | Stable FK/archive; no physical delete of referenced departments |
| Department is inferred from employee and changes business meaning | High | No automatic backfill/inheritance without approval |
| Recurring view uses instance criteria instead of template criteria | High | Explicit template/subtask membership tests and separate query contracts |
| Process root migration loses step history or IDs | Critical | Copy-based rehearsal; step IDs retained; per-run transaction; full reference reconciliation |
| Process conversion duplicates root/tasks on retry | Critical | Unique run-to-root mapping; idempotency; migration replay test |
| Process root changes U-003/progress behavior unexpectedly | High | Direct-child progress/gate test; cancelled/On hold classification |
| Process task editing mutates reusable template | Critical | Separate run-task/template IDs; test template fingerprint before/after edit |
| Standalone URL route guard breaks legacy multi-module app | Critical | Separate application context; route matrix for both entry points; old-link regression |
| Auth callbacks fail on new host/path | High | Audit allowlist/cookie/CORS/redirect behavior; safe test accounts and email-link tests |
| Work module becomes isolated but loses shared admin services | High | Keep shared identity/API/data; route/component dependency matrix |
| RB-036 title/body location conflict is interpreted incorrectly | Medium | Preserve current entry and add sidebar shortcut as non-destructive default; log decision |
| P-11–P-16 reference IDs are inconsistent | High | Explicit decision register; do not silently renumber; confirm disputed cross-references |
| RB-038 is marked “likely invalid” but actual defect exists | Medium/High | Reproduce and compare ordinary task permissions; evidence-based applicability decision |
| Visual layout matches text but misses embedded reference screenshot | Medium | Render and inspect every page of task3.pdf; reference inventory; screenshot QA |

---

## 11. Open Specification Issues and Decision Register

Do not silently edit the specification or invent a resolution. The following inconsistencies were identified from the supplied Stage 3 text and must be recorded in the audit.

### 11.1 P-7 through P-16 numbering and cross-reference mismatch

The opening says that open questions are P-7–P-16, but the explicit question table contains only P-7–P-14. The body also references P-15 and P-16 without separate question rows.

The question table's stated defaults are:

| ID in the question table | Question | Default stated in the specification |
|---|---|---|
| P-7 | Does an unchecked checklist block completion? | No; warning only |
| P-8 | Backward status transition: any earlier or one step? | Any earlier primary status |
| P-9 | Who can set Cancelled and On hold? | Cancelled: author/Director/Administrator; On hold: anyone with task edit permission |
| P-10 | Which actual existing statuses must be migrated? | Inspect DB and provide exact list/counts; approve values not covered by mapping |
| P-11 | Who may move Review to Done? | Anyone with permission to edit the task |
| P-12 | Separate Work URL: subdomain or path? | Developer recommends after hosting audit; approval required for URL shape |
| P-13 | Exclude Cancelled children from parent progress? | Yes, exclude them |
| P-14 | Keep Work accessible from the old URL too? | Yes, until other modules are removed |

Body references that do not align with the table:

- RB-039 process-run regrouping refers to P-11, but table P-11 is Review-to-Done permission.
- RB-039 root assignee selection refers to P-12, but table P-12 is subdomain/path.
- RB-032 Review-to-Done permission refers to P-13, but table P-13 is cancelled-child progress.
- The intro refers to P-15/P-16, and the body uses P-15 for cancelled-progress exclusion and P-16 for keeping the old URL, duplicating table P-13/P-14.

**Required handling:**

- Keep the explicit business rules in RB-039: active process runs are regrouped; root assignee is the configured responsible person or the launcher.
- Use the formal question table's defaults for Review-to-Done permission, URL choice, cancelled progress, and legacy URL unless the owner corrects them.
- Record the cross-reference defects and request a correction for documentation/decision IDs.
- Do not renumber or rewrite U/P identifiers in the code or reports without owner approval.

### 11.2 RB-020/U-011 author versus deleting-actor wording

The Stage 2/Stage 3 wording refers to an `author` seeing their own deleted tasks, but it can be read as either the original task author or the user who performed the delete operation. Inspect current RB-020 implementation, U-011 decision evidence, and existing tests. If the current behavior is not authoritative or is inconsistent, ask the owner to clarify before changing Trash visibility or restore permissions. Do not broaden visibility.

### 11.3 RB-036 Trash location wording

The RB-036 heading says `(leave it where it is)`, while the detailed requirements and acceptance criteria say to add a Trash entry at the bottom of the left sidebar.

Safest non-destructive interpretation: retain the existing Trash entry/location and add the requested bottom-of-sidebar shortcut. Confirm this interpretation during Phase 0. Do not remove the existing entry until approved.

### 11.4 RB-038 “likely invalid” note

The requirement title includes `(likely invalid)`, but the body has an explicit scenario, behavior, and acceptance criterion. Treat it as provisional, not automatically void. Reproduce the problem and compare process-task editing with ordinary task permission U-028. If no defect exists, document proof and ask the owner to approve marking it not applicable.

### 11.5 RB-040/P-12 URL decision

The specification asks the developer to propose subdomain versus path after a hosting audit. Prepare the option comparison and recommendation; do not change DNS, hosting, auth redirects, or production routing before the URL shape is approved.

### 11.6 Status `On hold` and all-Cancelled parent progress

The specification says On hold is active, not overdue, and blocks parent completion. It says Cancelled is excluded from progress. If every immediate child is Cancelled, the denominator becomes zero. Propose a clear UI output consistent with the existing no-children `—` rule, and document the decision before final UI acceptance if the current product does not already define it.

### 11.7 Reopening Done tasks

The specification explicitly states that reopening a Cancelled task returns it to To do. It does not separately spell out the exact role/transition behavior for reopening Done. Preserve existing approved reopening permissions and behavior unless U-021/P-8 explicitly determines otherwise. If the current implementation has multiple reopen paths, consolidate and document them; do not silently expand permissions.

### 11.8 Archived department selection

The specification requires retaining links and showing an archived label when a department is deleted from the directory, but does not state whether archived departments may be newly selected. Preserve existing assignments and default to disallowing new selection of archived departments unless RB-028's current rules say otherwise. Record the choice.

---

## 12. Deployment, UAT, Production, and Rollback

### 12.1 Environment discipline

- Local development and isolated migration copies are for implementation and migration rehearsal.
- TEST/UAT is the acceptance environment and may receive changes only under the project's established authorization and migration process.
- Production is governed by RB-029 and the owner's explicit release authorization.
- Do not assume a previous Production authorization covers all Stage 3 migrations or this entire Stage 3 release.
- Never run migration/data conversion against Production merely because UAT passed.

### 12.2 Pre-UAT migration checklist

- [ ] Every migration is reviewed.
- [ ] Status mapping inventory is approved; no unknown values.
- [ ] Process migration dry run has been reviewed.
- [ ] Process conversion tested on a copy.
- [ ] Department reference behavior tested.
- [ ] Trash retention/restore behavior tested.
- [ ] Route/auth redirect changes tested in a safe environment.
- [ ] Required generated SQL/schema types/manifests updated.
- [ ] Migration ordering verified.
- [ ] Rollback/recovery plan documented.

### 12.3 Production release under RB-029

Before Production:

1. Obtain explicit owner authorization for the release.
2. Verify a full Production database backup and attachment/file backup as required by Stage 2 U-019/RB-029.
3. Verify that restoration is possible, not merely that a backup job ran.
4. Prepare exact migration ordering and expected data effects.
5. Identify expected downtime/locking and the maintenance window if needed.
6. Deploy only the accepted migration/backend/frontend components within the specific authorization.
7. Run smoke checks without damaging real user data.
8. Verify data counts, permissions, cron/scheduler state, storage access, and other modules.
9. Document rollback and post-release monitoring.

Do not deploy the frontend as a side effect of database migration. If frontend release is separate, keep the deployment boundary explicit.

### 12.4 Rollback and recovery

- Prefer additive schema changes and backward-compatible windows.
- For status migration, restore only with the approved mapping and only if new statuses/data have not made reverse mapping ambiguous.
- For process migration, restore parent links through the saved mapping; do not delete roots with new activity or drop step data.
- For department additions, preserve new department references; avoid destructive rollback.
- For navigation, restore route/menu configuration without touching shared data.
- For application failure, revert code/frontend version as permitted; do not drop migrated data automatically.
- If a rollback may destroy real activity or newly created records, stop and request approval; choose forward repair or controlled recovery instead.

---

## 13. Documentation and Deliverables

The implementation must update the repository's documentation as appropriate. Expected deliverables (adapt filenames to current conventions):

1. `docs/stage-3-audit.md` — baseline, status distribution, process inventory, anomaly list, dependency/visual reference inventory.
2. `docs/stage-3-requirement-matrix.md` or the existing consolidated matrix — current state, files, tests, risk, evidence for RB-030–RB-041.
3. `docs/stage-3-migrations.md` — schema changes, migration IDs, dry-run output summary, before/after counts, recovery strategy.
4. `docs/stage-3-process-conversion.md` — active process run conversion mapping and reconciliation.
5. `docs/stage-3-navigation.md` — old/new URL architecture, route matrix, dependency map, approved URL choice.
6. `docs/stage-3-test-report.md` — test commands, role matrix, results, skipped/not-run scenarios, failures.
7. Update decisions/ADR documentation for U-021–U-035 and any corrected P-question cross-references only with owner approval.
8. Update localization files for new statuses, fields, errors, empty states, confirmation dialogs, tooltips, Trash, and navigation.
9. Update generated database types/schema artifacts and production SQL inventory using current project scripts.
10. Provide a final Stage 3 report with exact changed files, migrations, test evidence, remaining risks, and rollout status.

### 13.1 Phase completion report template

At the end of every phase, report:

```text
Phase: <name>
Status: COMPLETE / PARTIAL / BLOCKED
Requirements: <RB/U IDs>
Implemented behavior:
- <specific behavior>
Files changed:
- <path> — <purpose>
Database changes:
- <migration/object or none>
Data impact:
- <before/after or none>
Tests/checks:
- <command/scenario> — PASS/FAIL/SKIPPED/NOT RUN
Manual/UI verification:
- <viewport/role/scenario> — PASS/FAIL/NOT RUN
Security/permission evidence:
- <roles and direct API checks>
Risks/deviations:
- <details or none>
Open questions:
- <question or none>
Next safe step:
- <specific next increment>
```

Never report an item as complete without acceptance evidence. Distinguish implementation, local tests, UAT tests, browser/manual verification, and Production verification.

---

## 14. Final Acceptance Checklist

Each item must be marked `PASS`, `FAIL`, `BLOCKED`, `NOT RUN`, or `NOT APPLICABLE WITH OWNER APPROVAL`, with evidence.

### RB-030

- [ ] Task number and title appear in the first compact line.
- [ ] Actions are aligned to the right on the title row.
- [ ] Status, priority, category, and incomplete-subtask chips appear on the second line.
- [ ] Confirmation uses overlay/popover/modal and does not shift content.
- [ ] Business-rule error appears once and links to the relevant block.
- [ ] Empty description/subtask/attachment states use one-line actions.
- [ ] Right properties column remains intact apart from department integration.
- [ ] At 1920x1080, the first content sections are visible without excessive blank space.
- [ ] Responsive and keyboard behavior is verified.

### RB-031

- [ ] Unchecked checklist does not block completion.
- [ ] Checklist warning includes exact count and Complete/Cancel actions.
- [ ] One confirmation is enough.
- [ ] Mandatory completion checkbox is removed.
- [ ] Timer-not-started warning is one concise line and appears only when relevant.
- [ ] Incomplete direct subtask blocks completion on server.
- [ ] Business error appears once, with useful explanation and anchor.
- [ ] Retry appears only for technical/transient failures.
- [ ] Card/list/process/recurring completion paths behave consistently.

### RB-032

- [ ] Canonical statuses are Backlog, To do, In progress, Review, Done, On hold, Cancelled.
- [ ] Main dropdown order and separator are correct.
- [ ] Localized labels update when UI language changes.
- [ ] Forward transition is one step only.
- [ ] Backward transition to any earlier primary status works.
- [ ] On hold is allowed only from To do/In progress/Review and returns to prior status.
- [ ] On hold is active, not overdue, and blocks parent completion.
- [ ] Cancelled is allowed from any status except Done only for authorized roles.
- [ ] Cancelled is closed, hidden by default, excluded from progress, and does not block parent completion.
- [ ] Reopening Cancelled returns to To do.
- [ ] Generated process/recurring tasks start To do; Backlog unavailable.
- [ ] Status transitions are server-enforced and invalid API transitions are rejected.
- [ ] Status changes do not start or stop timer.
- [ ] Migration counts reconcile and no unapproved legacy status remains.

### RB-033

- [ ] Executor, category, department filters support multi-select.
- [ ] OR within each filter; AND between filters.
- [ ] Search works for executor and department.
- [ ] Unassigned exists for executor and department.
- [ ] Inactive employees hidden by default but searchable.
- [ ] Selected-value counts are correct.
- [ ] Reset filters clears all new and old filters.
- [ ] Same filters work on Recurring Tasks.
- [ ] Combined filters preserve hierarchy and do not duplicate results.

### RB-034

- [ ] Task department is optional and initially empty.
- [ ] Uses the same department directory as employee creation.
- [ ] Available in task creation and detail.
- [ ] Available in recurring and process templates.
- [ ] Available as an optional/hideable task-list column and filter.
- [ ] Subtask does not automatically inherit parent department.
- [ ] Archived departments remain linked and show archived marker.
- [ ] Department changes appear in activity.

### RB-035

- [ ] Done and Cancelled are fully absent by default, including context.
- [ ] Active child of closed parent appears at visible top level with parent link label.
- [ ] Active/overdue counts and Rows Shown exclude hidden closed tasks.
- [ ] All view modes obey the rule.
- [ ] Show Closed restores correct hierarchy.
- [ ] Search/filter/sort/pagination remain correct.
- [ ] Closed-parent/active-child anomaly list is delivered; no unapproved data edits were made.

### RB-036

- [ ] Trash shortcut is visible at bottom of sidebar.
- [ ] Existing Trash location/entry is not destructively removed without approval.
- [ ] Entry visibility is separate from row/data access.
- [ ] Authors see own deleted tasks; Director/Administrator see all.
- [ ] Required columns are shown.
- [ ] Search/sort by title and deletion date work.
- [ ] Restore preserves subtree and original position when possible.
- [ ] Delete toast has Undo and Open Trash.
- [ ] Undo restores immediately.
- [ ] 30-day retention and automatic cleanup remain correct.

### RB-037

- [ ] My/Teams/Relevant to Me/All modes exist.
- [ ] Default mode is My.
- [ ] Definitions include template and its subtasks exactly as specified.
- [ ] Teams means direct reports only.
- [ ] Minimum ancestor chain is shown; unrelated siblings hidden.
- [ ] Counters align with RB-019.
- [ ] Selected mode persists within current session.
- [ ] RB-033 filters work on Recurring Tasks.

### RB-038

- [ ] Requirement was reproduced/audited.
- [ ] Process task editing follows ordinary task permissions U-028.
- [ ] Authorized Director/Administrator can assign self when allowed.
- [ ] Assignee, priority, deadline, category, department, and status are editable as allowed.
- [ ] Process template remains unchanged.
- [ ] Field-specific dependency restrictions explain why a control is disabled.
- [ ] Activity and new-assignee notification work.
- [ ] If marked N/A, owner approval and evidence are recorded.

### RB-039

- [ ] New process launch creates one root task.
- [ ] Steps become ordered subtasks; nested template hierarchy preserved.
- [ ] Dependencies and Process Result block work.
- [ ] Root assignee uses responsible person or launcher fallback.
- [ ] Root progress uses immediate child steps and excludes Cancelled.
- [ ] Root completion uses U-003 and special-status rules.
- [ ] Root appears as one collapsed row with process icon.
- [ ] My mode shows a step assignee only their step plus root context.
- [ ] Processes page opens root task.
- [ ] Active runs are migrated; completed runs untouched.
- [ ] Existing step IDs/status/comments/history/checklist/attachments/notifications/dependencies/results preserved.
- [ ] Dry-run and copy rehearsal passed.
- [ ] Migration is idempotent and conflicts are safely reported.

### RB-040

- [ ] New Work-only URL selected after hosting audit and approved.
- [ ] Work-only context contains no path to other modules.
- [ ] Other-module direct URLs redirect to Tasks only within Work-only context.
- [ ] Same account/auth/data is used.
- [ ] Login landing page is Tasks.
- [ ] Profile/language/notifications/Admin Panel remain available inside Work.
- [ ] Invitation/password-reset/task-notification links use intended Work URL.
- [ ] Old multi-module entry point still works as before.
- [ ] Dependencies are documented; no shared code/data was deleted.

### RB-041

- [ ] Sidebar order is Create Task, Tasks, Recurring Tasks, Processes, Trash at bottom.
- [ ] Work and Planning pages absent from sidebar.
- [ ] Their old page routes redirect to Tasks.
- [ ] Work module header identity remains.
- [ ] Start page is Tasks.
- [ ] No underlying table/data/code was physically deleted.
- [ ] Old application entry point remains compatible with active modules.

### Cross-stage and quality gates

- [ ] RB-001–RB-029 regression passes, except explicit superseded behavior.
- [ ] RB-021 reply permission remains open to every authenticated user with task access, regardless of comment ownership or edit/delete permissions.
- [ ] RB-020 Trash and 30-day retention remain correct.
- [ ] RB-013 activity and notification rules remain correct and idempotent.
- [ ] RLS/server authorization and tenant boundaries are not weakened.
- [ ] No task, event, comment, attachment, notification, department, employee, or process data is unintentionally lost.
- [ ] Local test suite results are documented.
- [ ] UAT acceptance results are documented separately.
- [ ] Production release is not claimed unless performed and verified under RB-029.
- [ ] Known limitations and unresolved specification issues are reported.
- [ ] Final report and migration/recovery runbooks are delivered.

---

## 15. Final Execution Instructions for Claude Code

You are working in an existing application. Stages 1 and 2 (RB-001–RB-029) form the baseline. Your task is to implement Stage 3 (RB-030–RB-041) and decisions U-021–U-035 in accordance with `task3.pdf`, while preserving all previous requirements that Stage 3 does not explicitly change.

Start with Phase 0. Inspect the repository, `task1.md`, `task2.md`, `task3.pdf`, `plan.md`, and `plan2.md`. Render and visually inspect every page of `task3.pdf`, including embedded screenshots and diagrams. Do not begin broad implementation until the audit, requirement matrix, data inventories, visual-reference inventory, and risk/decision register are complete.

Use the recommended sequence:

1. Audit.
2. Quick fixes: RB-031, RB-035, RB-036, RB-038.
3. Navigation: RB-041, then RB-040.
4. Statuses: RB-032 and status data migration, then RB-030.
5. Department and filters: RB-034, RB-033, RB-037.
6. Processes: RB-039 and active-run regrouping migration.
7. Full regression, UAT acceptance, and RB-029 release preparation.

The order may be adjusted only for a documented technical dependency. Do not omit a requirement because it is marked uncertain; investigate it and record evidence.

When a requirement could cause data loss, broaden permissions, change existing user access, alter process relationships, break authentication/hosting, or make rollback ambiguous, stop the affected operation and request owner approval. Continue unrelated safe work where possible.

For each implementation slice:

- Add or update tests at the authoritative layer.
- Run targeted tests, lint/type checks, and build checks.
- Inspect the diff for unrelated modifications and secrets.
- Verify the relevant UI at the required sizes and in supported browsers.
- Verify API/database authorization directly.
- Update the traceability matrix with evidence.
- Report files, migrations, tests, data impact, risks, and next step.

Do not:

- Rebuild the module from scratch.
- Duplicate existing functionality or directories.
- Assume current schema/roles/routes without inspection.
- Weaken RLS, task visibility, or server-side permission checks.
- Physically delete Work/Planning data, other modules, departments, process templates, or task records.
- Automatically change statuses or re-parent tasks to hide data anomalies.
- Convert completed process runs.
- Lose comments, replies, activity, checklist items, files, notifications, task IDs, or process dependency data during migration.
- Use UI-only permission checks.
- Mark a requirement PASS without evidence.
- Apply Production migrations outside RB-029 and the explicit release authorization.

The completed Stage 3 implementation must behave as one coherent Work module: consistent statuses, hierarchy, progress, completion, filtering, Trash, recurring views, process-root tasks, and navigation across frontend, backend, and database layers.
