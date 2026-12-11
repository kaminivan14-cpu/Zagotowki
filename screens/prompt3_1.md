# TASK: Implement Stage 3 of the Work Module (RB-030–RB-041) — Full Implementation on UAT, No Frontend Deployment, No GitHub Push

## 1. Mission

You are working in the existing Zagotowki project and its existing Work module.

Your task is to implement the complete Stage 3 scope, covering:

- RB-030 through RB-041.
- Functional decisions U-021 through U-035.
- All applicable default decisions for questions P-7 through P-16.
- Required changes to previously implemented Stage 1 and Stage 2 functionality where Stage 3 explicitly modifies or extends it.

This is a continuation of the existing implementation, not a new application or a rewrite.

The implementation must follow the approved technical specifications and implementation plans:

### Technical specifications

- `/Users/nazarii/Desktop/Zagotowki/task1.md`
- `/Users/nazarii/Desktop/Zagotowki/task2.md`
- `/Users/nazarii/Desktop/Zagotowki/task3.pdf`

### Implementation plans

- `/Users/nazarii/Desktop/Zagotowki/plan.md`
- `/Users/nazarii/Desktop/Zagotowki/plan2.md`
- `/Users/nazarii/Desktop/Zagotowki/plan3.md`

The latest Stage 3 specification and `plan3.md` define the new work. The previous specifications define the existing behavior that must be preserved unless Stage 3 explicitly changes it.

**The final objective is to have Stage 3 implemented in the local repository, the required database changes applied and verified on UAT, and all relevant tests completed, without deploying the frontend or pushing anything to GitHub.**

---

## 2. Environment and authorization boundaries

### 2.1 Local project

Project directory:

`/Users/nazarii/Desktop/Zagotowki/`

All implementation work must be performed in this existing repository.

### 2.2 Authorized Supabase environment — TEST/UAT

All remote database changes for this task must target this exact Supabase project:

- Project reference: `meuzkduxttjcuiynsnaa`
- Project URL: `https://meuzkduxttjcuiynsnaa.supabase.co`
- Dashboard project label: `Zagotowki - UAT`

**UAT database writes and migrations are explicitly authorized.**

You may:

- Inspect UAT database schemas and data.
- Create new migration files.
- Apply approved Stage 3 migrations to UAT.
- Update UAT database functions, RPCs, triggers, policies, grants and constraints.
- Perform required UAT data conversions.
- Update UAT scheduling and other database-backed functionality if required by the specification.
- Run database/API integration tests against UAT.
- Create clearly identified temporary UAT test fixtures and clean them up after verification.
- Deploy required database-only changes to UAT.

### 2.3 Strictly prohibited actions

The following operations are NOT authorized:

**Production**

- Do not connect to Production.
- Do not read, inspect or modify the Production database.
- Do not apply migrations to Production.
- Do not deploy backend or Edge Functions to Production.
- Do not modify Production authentication, SMTP, storage or configuration.

**Frontend deployment**

- Do not deploy the frontend to UAT.
- Do not deploy the frontend to Production.
- Do not deploy to Vercel or another frontend hosting provider.
- Do not change frontend hosting configuration.
- Do not trigger a frontend deployment through Git or CI/CD.

**GitHub and Git**

- Do not push to GitHub.
- Do not create a Pull Request.
- Do not merge any branch.
- Do not commit changes.
- Do not switch branches or manipulate branch history.
- Do not discard, reset, overwrite or restore unrelated working-tree changes.

Local frontend source-code changes are authorized. Build and test them locally only.

**Important distinction:** Database changes to UAT are authorized. Frontend deployment is not.

### 2.4 Verify the environment before every remote write

Before running any operation that changes a remote resource:

1. Verify the Supabase CLI's linked project.
2. Verify the target project reference.
3. Where available, cross-check through Supabase MCP.
4. Confirm that the target is exactly `meuzkduxttjcuiynsnaa`.
5. Print the resolved target environment before execution.

If any command resolves to another project, stop immediately.

Never rely only on a dashboard label or the current CLI link.

---

## 3. Source-of-truth rules

Read every source document before implementation.

Use the following priority:

1. `task3.pdf` — latest Stage 3 functional requirements and visual references.
2. Explicit product-owner clarifications in this task.
3. `task2.md` — Stage 2 requirements RB-015–RB-029 and U-008–U-020.
4. `task1.md` — Stage 1 requirements RB-001–RB-014 and U-001–U-007.
5. `plan3.md` — detailed Stage 3 implementation sequence.
6. `plan2.md` and `plan.md` — established engineering, migration, security, testing and reporting methodology.
7. Actual repository implementation — evidence of current behavior, not a replacement for approved requirements.

A newer requirement marked `Changes RB-...` deliberately supersedes the older behavior.

Do not retain obsolete behavior merely to avoid changing existing code.

Do not silently change a business rule because it appears inconvenient to implement.

If two requirements genuinely conflict, record the conflict, explain its impact, and follow the newer explicit rule where the specification clearly resolves it. Ask only when an irreversible or security-sensitive decision remains genuinely undefined.

## 4. Mandatory initial audit

Before implementing Stage 3, inspect:

- Repository instructions (`AGENTS.md`, `CLAUDE.md`, README and nested instructions).
- Current Git state and all uncommitted changes.
- Existing frontend/backend architecture.
- Routes and layouts.
- Task data model and hierarchy.
- Existing status model and status-related functions.
- Recurrence templates and generated instances.
- Process templates and active process runs.
- Comments, replies, checklist, attachments and activity history.
- Notifications.
- Trash and retention logic.
- Employee and department data models.
- User roles and permissions.
- Task authorization and RLS.
- Supabase migrations and migration history.
- Existing database functions, triggers, policies, indexes and grants.
- Scheduled jobs and maintenance logic.
- Tests and test fixtures.
- Localization and translations.
- Design system and reusable UI components.

Do not assume the previous implementation is fully correct simply because earlier tests passed.

### 4.1 Inspect all pages and images in task3.pdf

Open:

`/Users/nazarii/Desktop/Zagotowki/task3.pdf`

Read the complete PDF and visually inspect every page, screenshot, diagram and example.

Do not rely only on extracted text.

Create a visual-reference inventory containing:

| PDF page | Related requirement | Visual behavior/layout | Implementation implication |
| -------- | ------------------- | ---------------------- | -------------------------- |

Use the screenshots as additional UX guidance while preserving the written acceptance criteria.

If a screenshot is unclear or appears to contradict the written specification, record the discrepancy rather than inventing a requirement.

### 4.2 Create the requirement traceability matrix

Create or update a Stage 3 audit document in the repository.

For each requirement RB-030–RB-041, record:

| Requirement | Existing implementation | Gap | Proposed change | Files/components | Database objects | Tests | Risks |
| ----------- | ----------------------- | --- | --------------- | ---------------- | ---------------- | ----- | ----- |

Also record whether each requirement is:

- Already implemented correctly.
- Partially implemented.
- Missing.
- Implemented but defective.
- Requires a data migration.
- Requires a server/API change.
- Requires only a frontend change.

Do not duplicate functionality that already works.

### 4.3 Required data inventories

Before implementing the relevant data migrations, inspect the actual UAT data.

**Task status inventory — RB-032**

Retrieve all distinct stored task statuses and their counts.

Do not assume the database contains only the status values mentioned in the specification.

Produce the exact mapping from current values to the new canonical values.

Any unknown value must be reported and resolved before applying the migration.

**Active process inventory — RB-039**

List all currently active process runs, their root/template IDs, linked step tasks, nesting, dependencies, status, assignees and history references.

Completed process runs must be clearly separated and excluded from conversion.

**Closed-parent anomalies — RB-035**

Identify completed or cancelled parent tasks that still have active subtasks.

Prepare an inventory of these records. Do not automatically reopen, close, cancel or reassign them.

**Department inventory — RB-034**

Inspect the actual employee department directory, including archived/deactivated departments and existing relationships.

Reuse the canonical directory. Do not create a second department model.

**Navigation dependencies — RB-040/RB-041**

Identify all frontend and backend dependencies between Work, Planning and other modules.

Include shared tables, functions, routes, components, settings, employee data, departments, authentication and notifications.

### 4.4 Audit exit gate

Do not start broad implementation or data-changing migrations until:

- The source documents have been inspected.
- The current implementation is mapped.
- The status inventory is available.
- Active process runs are inventoried.
- Department references are understood.
- Work/Planning dependencies are documented.
- Migration risks have been identified.

Safe preparatory work may continue while an individual low-risk question is being resolved, but do not perform irreversible operations based on assumptions.

---

## 5. Implementation sequence

Follow the sequence in `plan3.md` and Stage 3 specification unless an actual technical dependency requires a documented adjustment.

Implement the following phases.

# PHASE 1 — Task completion, closed-task filtering, Trash and process-task editing

Requirements:

- RB-031.
- RB-035.
- RB-036.
- RB-038.

### 5.1 RB-031 — Task completion and checklist warnings

Change the current completion behavior as specified.

Rules:

1. An incomplete checklist must no longer block task completion.
2. If checklist items remain incomplete, display a confirmation warning:
   `У чек-листі N невиконаних пунктів. Все одно завершити?`
3. Provide the actions `Завершити` and `Скасувати`.
4. The user must be able to complete the task after the confirmation.
5. Do not require the old mandatory checkbox `Підтверджую, що завдання виконано`.
6. The warning `Додатковий час не буде записано` must appear only as one line in the confirmation when the timer was not started.
7. Preserve rule U-003: incomplete immediate subtasks still block parent completion.
8. The rule must be validated on the server.

Error handling:

- Business-rule errors must appear only once.
- Display the error near the relevant action in the task card.
- Explain what must be done.
- Provide a link to the relevant section, for example `Перейти до підзавдань`.
- Do not show a meaningless `Повторити дію` button for business-rule violations.
- Retry is appropriate only for transient technical errors.
- Do not duplicate the same error below the modal or in another page-level region.

Test completion through:

- Task details.
- Task list status actions.
- Process-generated tasks.
- Recurring tasks.

### 5.2 RB-035 — Fully hide closed tasks by default

Implement U-027.

When `Показати закриті` is disabled:

- Tasks with status `Done` / `Виконано` must not appear.
- Tasks with status `Cancelled` / `Скасовано` must not appear.
- Closed tasks must not appear as ancestor/context rows.
- An active subtask whose parent is closed must be shown at the top level with a parent reference, for example:
  `↑ #89 sdfsf (виконано)`.
- Do not expose unrelated siblings.
- Counters for `Активні`, `Прострочені` and `Показано рядки...` must exclude hidden tasks.
- Apply the behavior consistently in every list view and every filtering mode.

When `Показати закриті` is enabled:

- Closed tasks remain in their normal hierarchy positions.
- Existing hierarchy and context behavior must be preserved.

Important:

- The visible task tree and the matching task set must remain separate concepts.
- An active task must not be hidden just because its parent is closed.
- Do not leak data from tasks the current user is not allowed to see.
- Preserve pagination, stable sorting and hierarchy semantics.

### 5.3 RB-036 — Trash navigation

Add or preserve a visible `Кошик` entry at the bottom of the left sidebar, with a trash icon.

The entry must be visible to all authenticated users, but the contents must follow U-011 permissions.

Preserve:

- Author sees their own deleted tasks.
- Directors and Administrators see all deleted tasks according to existing rules.
- Existing 30-day retention and purge behavior.
- Existing restore rules.
- Existing privacy restrictions on deleted-task attachments and activity history.

Trash columns:

- Task name.
- Number of subtasks.
- Who deleted the task.
- Deletion date.
- Remaining days.
- Restore action.

Additional behavior:

- Search by task name.
- Sort by deletion date.
- After deletion, show:
  `Завдання переміщено в кошик`
- Actions:
  - `Скасувати` — immediately restore the task.
  - `Відкрити кошик` — open Trash.

Do not introduce a second Trash implementation if the existing one can be reused.

If a Trash entry already exists in the sidebar, make sure it remains in the required bottom position instead of creating a duplicate.

### 5.4 RB-038 — Editing tasks belonging to active processes

Use the same edit authorization rules as ordinary tasks, according to U-028.

Do not disable editing merely because a task belongs to a process.

A user authorized to edit the task must be able to change:

- Assignee, including assigning the task to themselves.
- Priority.
- Due date.
- Category.
- Department.
- Status.

Rules:

- Changes apply to the generated task only.
- Editing a running process task must never change its process template.
- Assignee changes must be recorded in task activity.
- The new assignee must receive a notification according to RB-013.
- Existing task/process dependencies must remain valid.
- If an individual field cannot be edited because of a genuine process dependency, explain the reason in a tooltip or helper message.

Verify the case in which a Director or Administrator opens an active process task and assigns themselves as its assignee.

Do not grant extra permissions to make this work.

### Phase 1 exit gate

- Completion logic works as required.
- Checklist warnings work.
- U-003 remains enforced server-side.
- Closed-task filtering and counters are correct.
- Trash is accessible and secure.
- Authorized users can edit process-generated tasks.
- Activity and notification behavior is verified.
- Existing Stage 1–2 task workflows still pass regression tests.

---

# PHASE 2 — Navigation changes and standalone Work entry point

Requirements:

- RB-041.
- RB-040.
- U-033.
- U-034.
- U-035.

Implement RB-041 before RB-040, as specified.

### 5.5 RB-041 — New Work navigation

The left sidebar must contain:

1. `Створити завдання`
2. `Завдання`
3. `Періодичні завдання`
4. `Процеси`
5. `Кошик` at the bottom.

Remove the old navigation entries:

- `Робота` page.
- `Планування` page.

Do not remove the Work module identity/title from the application header.

Disable the old `Робота` and `Планування` page routes.

Direct navigation to those old page URLs must redirect to `Завдання`.

Do not physically delete:

- Old page source code.
- Database tables.
- Database functions.
- Existing data.
- Shared services.
- Planning-related data that may be used by tasks or timers.

Create a dependency report before considering any physical deletion.

Preserve the current language selector, user profile, settings, notification center, admin panel and logout.

### 5.6 RB-040 — Standalone Work application entry point

Work must be accessible through a dedicated URL, without navigation to unrelated application modules.

The exact URL strategy must be selected after inspecting the current hosting and routing architecture.

Evaluate:

- A separate subdomain.
- A dedicated path under the existing domain.

Document the recommendation, routing implications and configuration changes.

Do not make DNS or frontend-hosting changes as part of this task.

The dedicated Work entry point must:

- Display only the Work application.
- Use the existing user accounts.
- Use the existing email/password authentication.
- Redirect authenticated users to `Завдання` after login.
- Provide profile, language, notifications and settings within Work.
- Provide the admin panel with employees, departments and roles.
- Remove all navigation links to unrelated modules.
- Redirect direct access to an unrelated module route to `Завдання`.
- Preserve shared user, department and role data.
- Ensure invitation, password-reset and task-notification links use the new Work URL when that entry point is active.

The old application URL must continue to work as before, with the existing multi-module application available until other modules are separately retired.

Do not create a separate authentication system or duplicate employee/department data.

### Phase 2 exit gate

Verify both navigation contexts:

**New Work entry point**

- Login works.
- Landing page is `Завдання`.
- No link to unrelated modules is visible.
- Direct access to unrelated routes redirects correctly.
- Profile, language, notifications and admin functions are available.

**Old application entry point**

- Existing modules continue to be accessible.
- Existing authentication remains functional.
- Shared data remains unchanged.

Frontend changes are local only. Do not deploy them.

---

# PHASE 3 — New task statuses and compact task header

Requirements:

- RB-032.
- U-021–U-024.
- U-031.
- U-032.
- RB-030.
- RB-031 integration.

Implement RB-032 and its migration first. Implement RB-030 after the new status model is available.

### 5.7 RB-032 — Canonical task status model

The five primary statuses, in this exact order, are:

| Internal status | Ukrainian label |
| --------------- | --------------- |
| `Backlog`       | Беклог          |
| `To do`         | До виконання    |
| `In progress`   | В роботі        |
| `Review`        | На перевірці    |
| `Done`          | Виконано        |

Use stable internal values or identifiers and localized display labels.

Do not store localized labels as the canonical status identifier.

#### Main transition rules

Forward transitions:

- Only to the next status.
- No skipping steps.
- To complete a task, it must pass through `In progress` and `Review`.

Backward transitions:

- Any earlier primary status is allowed.
- Example: `Review` → `In progress`.

The server must validate every transition. UI restrictions alone are insufficient.

Forbidden transitions must return a stable, understandable error explaining the next permitted action.

#### Special statuses

`On hold` — `Призупинено`

- Can be set from `To do`, `In progress` and `Review`.
- Can be set by any user with permission to edit the task.
- Store the previous status.
- Resuming restores the exact status from which the task was paused.
- It remains an active task.
- It is visible in active lists.
- It is not marked overdue while paused.
- It blocks parent completion under U-031.

`Cancelled` — `Скасовано`

- Can be set from any status except `Done`.
- Only the task author, Director or Administrator may cancel it, according to P-9.
- It is a closed status.
- It is hidden by default, like `Done`.
- It does not block parent completion.
- It is excluded from parent progress.
- Reopening a cancelled task returns it to `To do`.

Keep these statuses visually distinct from the five primary statuses.

#### Status selector

The selector must display:

1. The five primary statuses in order.
2. A divider.
3. `Призупинено`.
4. `Скасовано`.

Only permitted transitions should be active.

Forbidden options should be disabled with a tooltip explaining why.

#### Optional reason comments

When setting `Призупинено` or `Скасовано`, offer an optional comment explaining the reason.

Do not require the comment.

If provided:

- Save it through the existing comment/activity mechanism as appropriate.
- Preserve the original user and timestamp.
- Display the action in task activity.

#### Status changes must not start a timer

Changing a status must never start or stop the time-tracking timer implicitly.

Timer controls remain separate explicit actions.

#### Task list status changes

In the task list:

- Clicking the status in a row opens the allowed status choices.
- The user can change the status without opening the task details.
- No intermediate `Розпочати завдання` or `Запланувати` action is required.

#### Task card status changes

In task details:

- Provide a next-status action, for example `→ На перевірку`.
- Provide a dropdown on the status chip.
- Allow any permitted earlier transition.
- Do not start a timer.

#### Notifications and activity

Every status change must:

- Create a server-side activity event.
- Record old and new status.
- Record actor and timestamp.
- Send notifications according to RB-013.
- Avoid duplicate notifications and self-notifications under the existing rules.

#### Generated tasks

Tasks generated from recurring templates and processes must start as `To do`.

`Backlog` must not be available as the initial status for these generated tasks.

#### Status data migration

Use the actual UAT status inventory from Phase 0.

The specification's explicit mapping is:

| Old value        | New value     |
| ---------------- | ------------- |
| `Backlog`        | `Backlog`     |
| `Не заплановано` | `To do`       |
| `Заплановано`    | `To do`       |
| `В роботі`       | `In progress` |
| `Розпочато`      | `In progress` |
| `На перевірці`   | `Review`      |
| `Виконано`       | `Done`        |
| `Скасовано`      | `Cancelled`   |

Map only values that actually exist and match the approved mapping.

Any unknown value must be reviewed before migration.

Preserve:

- Task IDs.
- Hierarchy.
- Assignees.
- Deadlines.
- Comments and replies.
- Checklist data.
- Attachments.
- Activity history.
- Process and recurrence links.
- Notifications.

Do not rewrite historical activity in a way that changes what happened.

Create a safe, testable migration strategy and a rollback procedure that preserves each task's original status value. Since multiple old statuses can map to one new status, a simple reverse mapping is insufficient.

The migration must be tested on a sanitized or isolated data copy before it is applied to UAT.

Apply the approved migration to UAT and verify that no obsolete active status values remain.

#### Status transition test coverage

Test every permitted and forbidden transition.

Include:

- Forward next-step transitions.
- Forward skipped-step rejection.
- Backward transitions to any earlier status.
- Pause and restoration of the previous status.
- Cancellation authorization.
- Reopening a cancelled task.
- Attempts to modify Done tasks.
- Generated process/recurring task defaults.
- Timer remains unchanged.
- Concurrent or stale status updates where relevant.

### 5.8 RB-030 — Compact task detail header

Redesign the existing task header.

First row:

- Task number and title.
- Actions on the right, in the same row.

Second row:

- Status chip.
- Priority chip.
- Category chip.
- Warning about incomplete immediate subtasks, where applicable.

The confirmation dialog must not change the header's dimensions or push content down.

Use a popover or modal overlay.

Business-rule explanations must be short and placed near the relevant action.

Keep the right-hand properties column unchanged except for the department field required by RB-034.

Reduce unnecessary vertical whitespace.

Empty states should be compact and should share a line with their respective action:

- Description not added — Add description.
- No subtasks — Add subtask.
- No attachments — Add attachment.

At 1920×1080, a task without a description must show the description area, subtasks and the beginning of the checklist immediately below the compact header.

Do not make the header layout dependent on whether a confirmation or error is currently displayed.

### Phase 3 exit gate

- All stored UAT task statuses have been migrated correctly.
- Transition rules are enforced server-side.
- Timer behavior is unchanged by status updates.
- Status history and notifications are correct.
- RB-030 layout passes desktop and responsive checks.
- RB-031 completion behavior works with the new status model.

---

# PHASE 4 — Departments, multi-select filters and recurring-task views

Requirements:

- RB-034.
- RB-033.
- RB-037.
- U-025.
- U-026.
- U-030.

Implement RB-034 before RB-033, because the department field and data model are prerequisites for department filtering.

### 5.9 RB-034 — Optional task department

Add an optional `Department` field to tasks.

Use the same canonical department directory already used by employee creation under RB-028.

Do not create a duplicate department table or list.

The field must be:

- Optional.
- Empty by default.
- Available in task creation.
- Available in task details.
- Available in recurring task templates.
- Available in process templates.
- Available in the task list as an optional column controlled by `Вид`.
- Available in task filters.

Subtasks must not inherit the parent's department automatically.

Changing the field must create an activity event.

If a department is archived or deleted:

- Preserve existing task references.
- Display its original name with `(архів)`.
- Do not silently clear the reference.
- Follow the directory's existing archival semantics.

Test:

- Creating a task with no department.
- Assigning a department later.
- Changing a department.
- Filtering by department.
- Archived department display.
- Department values in recurring and process templates.
- No automatic inheritance to subtasks.

### 5.10 RB-033 — Extended multi-select task filters

Add multi-select to:

- Assignee.
- Category.
- Department.

Preserve the existing multi-select behavior for status and priority.

Filtering semantics under U-026:

- OR within one filter.
- AND between different filters.

Example:
Two selected assignees + one category + one department must return tasks satisfying:

`(Assignee A OR Assignee B) AND Category X AND Department Y`.

Assignee and Department filters must include:

- Search by name.
- `Не вказано` for tasks without an assignee or department.

Assignee filter behavior:

- Inactive employees are excluded by default.
- They remain discoverable through search.
- Do not lose historical assignee references.

Filter UI:

- Show the number of selected values near each filter name.
- `Скинути фільтри` clears all old and new filters.
- Avoid duplicate results.
- Preserve hierarchy/context semantics from U-004 and U-027.
- Do not leak inaccessible tasks through ancestor rows.

Apply the same filters to the Recurring Tasks page.

### 5.11 RB-037 — Recurring Tasks view modes

Add the following view modes to Recurring Tasks:

- `Мої`.
- `Команди`.
- `Релевантні мені`.
- `Всі`.

Default mode: `Мої`.

Definitions:

**My**
A recurring template is relevant when the current user is assigned to the template or to at least one of its subtasks.

**Team**
The template or one of its subtasks is assigned to a direct subordinate of the current user, using the existing organizational relationship.

**Relevant to Me**
The current user is an assignee, author or participant in the template or one of its subtasks.

**All**
All recurring templates accessible to the current user under existing permissions.

Apply U-004:

- Show only matching templates and the minimum necessary parent chain.
- Do not display unrelated sibling templates.
- Do not expose inaccessible templates.

Other requirements:

- Counters next to view names must align with RB-019.
- Preserve the selected mode within the current session.
- Default to `Мої` when opening a new session.
- Use the extended multi-select filters from RB-033.

Verify that the default view shows only templates where the user is an assignee, directly or through a qualifying subtask.

### Phase 4 exit gate

- Department field works end-to-end.
- Archived department references remain intact.
- All multi-select filter combinations behave correctly.
- Task list counters match visible results.
- Recurring views implement all four permission-aware modes.
- Recurring filters match the task filters.
- Existing recurrence generation and scheduling logic remains intact.

---

# PHASE 5 — Process runs as parent tasks

Requirement:

- RB-039.
- U-029.
- Related process editing under RB-038.

This phase includes a significant data migration. Treat it as high risk.

### 5.12 New process execution model

Launching a process must create one root task named after the process.

All steps must be created as subtasks of that root task.

Preserve nested step structure from the process template.

Example:

Process: `Введення новинки`

Root task:
`Введення новинки — 08.12.2026`

Subtasks:

- Step 1.
- Step 2.
- Step 3.
- Additional nested steps as defined by the template.

The date suffix may be used when appropriate, following the specification.

Requirements:

- One root task per process run.
- Steps are not independent root-level list rows.
- Original step ordering is preserved.
- Nested structure is preserved.
- Dependencies between steps continue to work.
- The `Результат процесу` block continues to work.
- The process template is never modified by changing a running task.

### 5.13 Root task assignee

Use the following priority:

1. The process responsible person, if one is configured on the template.
2. Otherwise, the user who launched the process.

Preserve existing process permissions and authorization.

### 5.14 Root progress and completion

Calculate progress using immediate steps only, in accordance with RB-010 and the Stage 3 status rules.

- Cancelled steps are excluded from progress.
- On-hold steps remain active and block parent completion.
- Done steps count as completed.
- The root task cannot be completed while an eligible immediate step is incomplete.
- Preserve U-003 and all related status rules.

### 5.15 Task list display

In task lists:

- Show the root process task as one row.
- Mark it with a process icon.
- Collapse its steps by default.
- Display root progress, for example `0/5`.

In `Мої`:

- A step assignee sees their own assigned step.
- The process root may be shown as the minimum required context.
- The assignee must not see unrelated step tasks belonging to other users.

On the Processes page:

- Opening a running process must open its root task.
- All steps must be visible in the `Підзавдання` block.

### 5.16 Migrate already running process runs

Only active process runs are eligible for migration.

Completed process runs must remain untouched.

For every active process:

1. Create or identify its root task.
2. Link the root task to the existing process run and template.
3. Set the correct root assignee.
4. Re-parent existing step tasks beneath the root.
5. Preserve each step's relative order.
6. Preserve nested step relationships.
7. Preserve existing status values according to the new status model.
8. Preserve assignees and deadlines.
9. Preserve comments and replies.
10. Preserve checklists.
11. Preserve attachments and storage references.
12. Preserve activity history.
13. Preserve notifications and their references.
14. Preserve dependencies and result data.
15. Preserve task IDs wherever possible.

Do not delete and recreate existing step tasks.

Do not copy comments or history into duplicate records.

Do not change completed process runs.

The conversion must be:

- Tested on a copy of the data.
- Idempotent.
- Transaction-safe.
- Protected against duplicate root creation.
- Verifiable after execution.
- Reversible or recoverable through a documented migration-specific rollback.

Use a dry-run report before applying the actual conversion to UAT.

The dry run must include:

- Number of active runs.
- Number of affected step tasks.
- Proposed root task per run.
- Current and proposed parent relationships.
- Any invalid or exceptional records.
- Expected changes.
- Expected unchanged records.

Do not apply the conversion if any record cannot be mapped safely.

After the approved dry run:

- Apply the migration to UAT.
- Verify every converted run.
- Verify completed runs remained unchanged.
- Verify all comments, replies, activity and attachments remain accessible.
- Verify no orphaned steps or duplicate roots exist.

### Phase 5 exit gate

- New process launches create one root task.
- Steps appear as subtasks.
- Nested structure and ordering are preserved.
- Existing active runs are converted correctly.
- Completed runs are unchanged.
- Dependencies and result blocks work.
- Progress and visibility are correct.
- Process task editing does not modify templates.

---

# PHASE 6 — Full regression, UAT verification and acceptance

Run the complete Stage 3 test suite and the relevant regression tests from Stages 1 and 2.

Do not limit verification to the new unit tests.

### 5.17 Mandatory scenarios

#### Task card and completion

- Open task `#226`.
- Verify that the compact header has no unnecessary empty space.
- Verify that description, subtasks and checklist appear immediately below it.
- Open a confirmation popover and verify that surrounding content does not move.
- Complete a task with all subtasks complete but an incomplete checklist: one warning, then successful completion.
- Attempt to complete a task with an incomplete immediate subtask: blocked with one explanatory error.
- Verify that there is no duplicate page-level error.
- Verify that retry appears only for technical errors.
- Verify timer behavior.

#### Process task editing

- Open a task belonging to an active process.
- As an authorized Director or Administrator, assign the task to themselves.
- Change priority, deadline, category, department and status where permitted.
- Verify activity history and notification.
- Confirm the process template remains unchanged.

#### Statuses

- Move a task through:
  `Backlog → To do → In progress → Review → Done`.
- Change status from the task list in-place.
- Change status from task details.
- Verify timer is not started.
- Attempt to skip a forward status and verify rejection both in UI and API.
- Move backwards from Review to In progress.
- Pause an In progress task and restore it to In progress.
- Verify paused tasks are not marked overdue.
- Verify paused subtasks block parent completion.
- Cancel a task with an authorized account.
- Attempt cancellation with an unauthorized account.
- Verify cancelled tasks are hidden by default.
- Verify cancelled subtasks do not block parent completion or count toward progress.
- Reopen a cancelled task into `To do`.

#### Filters and departments

- Select two assignees and one category.
- Add a department filter.
- Verify OR within a filter and AND between filters.
- Search for an inactive employee.
- Filter by `Не вказано`.
- Create a task without a department, then assign one.
- Verify archived departments remain visible with `(архів)`.
- Verify subtasks do not inherit department automatically.
- Verify filter reset clears everything.

#### Closed tasks and Trash

- Verify that Done and Cancelled tasks never appear by default, even as context.
- Verify active subtasks of closed parents appear at top level with parent links.
- Verify counters exclude hidden tasks.
- Delete a task and verify the Trash notification.
- Restore with `Скасувати`.
- Restore through Trash.
- Verify 30-day retention and permissions without deleting real test data unnecessarily.

#### Recurring Tasks

- Open Recurring Tasks and confirm default view is `Мої`.
- Verify My, Team, Relevant to Me and All.
- Verify the correct permissions and parent context.
- Verify all extended filters.
- Verify selected view persists within the session.

#### Processes

- Launch a process with five steps.
- Verify one root row with progress `0/5`.
- Expand the root and inspect the five steps.
- Verify nesting and order.
- Verify individual assignees see only their own steps plus necessary root context.
- Verify active runs migrated correctly.
- Verify completed runs were not changed.
- Verify result block and dependencies.

#### Navigation and standalone Work entry

- Open the new Work URL.
- Log in using the existing account.
- Confirm the landing page is `Завдання`.
- Confirm the header has no route to unrelated modules.
- Attempt direct navigation to another module and verify redirect.
- Confirm admin panel, profile, language and notifications remain available.
- Open the old application URL and verify all other modules continue to work.
- Verify menu order:
  Create Task → Tasks → Recurring Tasks → Processes → Trash.
- Verify old Work and Planning page routes redirect to Tasks.
- Verify no data or shared services were physically deleted.

### 5.18 Security and authorization verification

Verify on the server and database layer:

- Task access.
- Task editing.
- Status changes.
- Cancellation permissions.
- Pause permissions.
- Parent completion.
- Process task editing.
- Department assignment.
- Trash visibility and restore.
- Process-run access.
- Recurring template visibility.
- Notification access.
- Activity history access.
- Attachment access.
- Cross-task and cross-organization isolation where applicable.

Preserve the existing RB-021 reply permission requirement:

**Any authenticated user with access to a task may reply to any comment in that task, regardless of comment ownership or comment-management permissions.**

Do not regress:

- Replies to other users' comments.
- Replies to replies within the same thread.
- Preservation of replies when deleting a parent comment.
- Exact deleted-comment placeholder `Коментар видалено`.

Do not grant broader permissions merely to make UI scenarios pass.

### 5.19 Performance and accessibility

Check:

- Large task hierarchies.
- Deeply nested subtasks.
- Large recurring template lists.
- Process runs with many steps.
- Combined multi-select filters.
- Pagination.
- Stable sorting.
- Re-render behavior.
- Query counts and indexes.
- Keyboard navigation.
- Focus management in popovers/dialogs.
- Tooltips.
- Screen-reader labels.
- Responsive layout.
- Localization.

Do not add speculative indexes without examining real query patterns or plans.

---

## 6. Database migration and UAT deployment procedure

All new Stage 3 database changes must be represented by new migration files.

Never modify a migration that has already been applied to UAT.

### 6.1 Before each migration

For each migration:

1. Review the SQL.
2. Review dependencies.
3. Check current UAT migration history.
4. Check whether equivalent objects already exist.
5. Check RLS and grants.
6. Check data impact.
7. Check whether the migration can be safely repeated or is correctly guarded.
8. Prepare and test rollback/recovery.
9. Verify the target project reference.

### 6.2 Migration safety

Preserve the existing migration safety guard and manifest workflow.

Do not:

- Disable the guard.
- Delete migration history rows.
- Fabricate migration history.
- Change timestamps of existing migrations.
- Reapply migrations already present in UAT.
- Run `supabase db push` blindly.
- Use `--include-all`.
- Run an opaque batch of unrelated pending migrations.
- Bypass a blocked migration without understanding why.

Use the repository-pinned Supabase CLI version.

If the guard has a CLI version issue, inspect its existing supported workaround. Do not rewrite or weaken the guard merely to make the migration pass.

### 6.3 Migration-specific requirements

Pay special attention to:

**Status migration**

- Preserve original status values for rollback.
- Handle unknown status values explicitly.
- Preserve history semantics.

**Department migration**

- Use the existing department directory.
- Preserve archived references.
- Avoid accidental inheritance.

**Process migration**

- Preserve existing task IDs and links.
- Preserve all events, comments, replies, attachments and dependencies.
- Convert only active process runs.
- Do not touch completed process runs.
- Prevent duplicate roots and orphaned steps.

**Navigation**

- Route changes are frontend code changes.
- Do not remove backend tables/functions simply because a page becomes unavailable.
- Preserve all shared data and services.

### 6.4 Apply to UAT

Apply only Stage 3 migrations and backend database changes required by this release.

Apply migrations in the planned dependency order.

After each migration:

- Verify success.
- Verify object definitions.
- Verify data integrity.
- Verify policies and grants.
- Verify migration history.
- Run the relevant tests.

Use UAT test accounts and clearly identified UAT fixtures.

Clean up temporary fixtures after successful verification, unless they are part of the intended persistent test dataset.

Do not modify unrelated UAT data.

### 6.5 Backend and Edge Functions

If the Stage 3 implementation requires database-backed Edge Functions or other backend-only components:

- Inspect whether existing functions need changes.
- Reuse the current architecture.
- Deploy only the required backend-only components to UAT.
- Use UAT-specific configuration and secrets.
- Never copy Production secrets.
- Never deploy any backend component to Production.
- Do not deploy or host the frontend.

---

## 7. Local frontend implementation and testing

Frontend implementation is part of Stage 3 and must be completed in the local repository.

However:

**The frontend must not be deployed to any remote environment.**

Use the existing local development and build workflow.

Where practical:

- Run the local Vite application.
- Connect the local frontend to the authorized UAT backend.
- Verify real UAT data and permissions through the local UI.
- Use mocked APIs only when a specific scenario cannot safely be exercised on UAT.
- Clearly distinguish mocked browser tests from real UAT integration tests.

Do not confuse a successful local frontend test with a deployed frontend test.

Run:

- Unit tests.
- Component tests.
- Browser tests.
- API tests.
- Database tests.
- Lint.
- Type checks if configured.
- Production/UAT build validation.

Do not deploy the resulting build.

---

## 8. Documentation and implementation records

Keep the implementation plan and project documentation synchronized.

Update or create documentation for:

- Stage 3 architecture and data model.
- Status transition rules.
- Status migration mapping.
- Department field and archive behavior.
- Filter semantics.
- Recurring view modes.
- Process root-task architecture.
- Active process-run migration results.
- Trash navigation and permission behavior.
- Work standalone URL and route mapping.
- Work/Planning/other-module dependency inventory.
- Migration and rollback procedures.
- Known limitations and deferred work.

Record significant technical decisions in the existing decision/ADR system.

Do not silently change prior decisions.

If new decisions are needed, document the reason and impact.

---

## 9. Handling open questions and specification inconsistencies

The Stage 3 specification contains questions P-7 through P-16 and references to decisions/defaults.

Use the specified defaults where the document provides them.

In particular:

- P-7: Incomplete checklist is a warning, not a completion blocker.
- P-8: Backward status transition to any earlier status is allowed.
- P-9: Cancellation is restricted to author, Director or Administrator; pause is available to users with task edit permission.
- P-10: Migrate active process runs; do not modify completed runs.
- P-11: Any user with task edit permission may move Review to Done, subject to all other completion rules.
- P-12: Root process assignee is the configured responsible person or the launcher if none is configured.
- P-13: Cancelled subtasks are excluded from parent progress.
- P-14: Recommend a separate subdomain or path only after the hosting/routing audit.

Also inspect the complete PDF for the exact definitions of P-15 and P-16.

The text may refer to P-15 and P-16 without showing their full question definitions in the extracted question table. Do not invent missing decisions.

If the full PDF does not define them:

- Record the missing definitions.
- Identify the behavior already explicitly stated in the requirements.
- Implement only what is unambiguously specified.
- Ask for clarification only for a genuinely unresolved decision.

Do not block unrelated work because of a minor documentation numbering inconsistency.

### Other issues to examine

- RB-036 title says the Trash stays where it is, while the body requires a sidebar entry at the bottom. Interpret this as preserving existing Trash functionality and adding/maintaining its required bottom-sidebar placement; verify against the PDF illustration.
- RB-038 is marked as potentially invalid. Nevertheless, its written requirement and U-028 are explicit: process-generated tasks use the same edit permissions as regular tasks. Implement this unless the code audit identifies a genuine security or domain conflict; document any conflict.
- RB-040 and RB-041 overlap in navigation behavior. Keep the module identity/header separate from the old `Робота` page route so that the Work application remains identifiable while the old page route is disabled.
- Preserve the old multi-module application entry point while creating the standalone Work entry point.

---

## 10. Phase reporting

At the end of every phase, provide a report in this format:

```text
Phase: <phase name>
Status: COMPLETE / PARTIAL / BLOCKED

Requirements addressed:
- <RB IDs and U IDs>

Implementation summary:
- <what changed>

Files changed:
- <file> — <purpose>

Database changes:
- <migration ID or none>
- <UAT application result>

Backend/API changes:
- <details>

Tests/checks:
- <command or scenario> — PASS / FAIL / NOT RUN

UAT verification:
- <evidence>

Local frontend verification:
- <evidence>

Risks or deviations:
- <details or none>

Open questions:
- <details or none>

Next phase:
- <specific next step>
```

Distinguish these states accurately:

- Implemented in code.
- Locally tested.
- Applied to UAT.
- Verified against UAT database/API.
- Verified through local frontend connected to UAT.
- Mocked browser-tested.
- Not verified.

Never mark a requirement as complete merely because code has been written.

---

## 11. Final acceptance criteria

Stage 3 may be reported as complete only when:

1. Every requirement RB-030–RB-041 is implemented or has a documented, explicitly approved exception.
2. U-021–U-035 have been implemented.
3. All available defaults for P-7–P-16 are respected.
4. Status migration has been applied and verified on UAT.
5. Status transition rules are validated server-side.
6. Task completion and checklist warnings work.
7. Closed tasks are fully hidden by default, including context rows.
8. Trash is visible and usable with correct permissions.
9. Process-generated tasks can be edited according to U-028.
10. Department field and filters work.
11. Recurring view modes work.
12. Process launches create one root task with nested steps.
13. Existing active process runs are migrated without losing data.
14. Completed process runs remain unchanged.
15. Work standalone routing and the old multi-module entry point both behave correctly in local testing.
16. All required UAT database migrations have been applied and verified.
17. Relevant server/API and regression tests pass.
18. No unapproved data loss or permission broadening occurred.
19. Documentation and migration records are updated.
20. All remaining limitations are explicitly reported.

### Final delivery report

Provide a comprehensive final report in Ukrainian.

Include:

- Summary of RB-030–RB-041 implementation.
- Status of each requirement.
- UAT migration IDs and application results.
- Status migration results and actual counts.
- Process migration results and affected IDs/counts.
- Department implementation results.
- Filter and recurring view verification.
- Trash and closed-task verification.
- Work route/navigation verification.
- Exact files and database objects changed.
- Unit, integration, browser, API and database test results.
- Any tests that were not executed.
- Known risks, open questions and limitations.
- Confirmation that Production was not accessed or modified.
- Confirmation that the frontend was not deployed.
- Confirmation that nothing was committed or pushed to GitHub.

---

## 12. Absolute execution rules

1. Work only in `/Users/nazarii/Desktop/Zagotowki/`.
2. Read all six source specification/plan files.
3. Inspect every page and visual reference in `task3.pdf`.
4. Implement the existing Work module; do not rebuild it.
5. Preserve Stage 1–2 functionality except where Stage 3 explicitly changes it.
6. UAT project `meuzkduxttjcuiynsnaa` is the only authorized remote database target.
7. UAT database migrations and writes are authorized.
8. Production is strictly out of scope.
9. Frontend deployment is strictly prohibited.
10. GitHub push, PR, merge and commit are prohibited.
11. Do not manipulate branches.
12. Do not discard or overwrite unrelated local changes.
13. Do not expose secrets, credentials, JWTs, service-role keys or user personal data.
14. Do not weaken RLS or server-side authorization.
15. Do not delete existing data or history without an explicit requirement and a verified migration plan.
16. Do not blindly run `supabase db push` or `--include-all`.
17. Do not bypass migration guards.
18. Do not claim tests passed without actual execution evidence.
19. Do not claim UAT verification based on mocked browser tests.
20. Do not stop after producing an audit or another plan. The task is to implement Stage 3, apply the required database changes to UAT and verify them.

**Start with Phase 0, complete its audit deliverables, then proceed through the implementation phases in order. The goal is a fully implemented and UAT-verified Stage 3, with the frontend remaining local and undeployed.**
