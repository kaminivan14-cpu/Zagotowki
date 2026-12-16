Work Module — Stage 4 Implementation Plan (Monthly Sprints)
Scope: RB-042–RB-054; decisions U-036–U-053; questions P-18–P-25.
Primary specification: /Users/nazarii/Desktop/Zagotowki/task4.pdf
Visual references: /Users/nazarii/Desktop/Zagotowki/sprints-examples.pdf and the supplied Google Drive folder: https://drive.google.com/drive/folders/1ZAgjy0hdrIdovmBuJP2_H93We63hDd4V
Previous specifications: task1.md, task2.md, task3.pdf
Previous implementation plans: plan.md, plan2.md, plan3.md
Intended location: /Users/nazarii/Desktop/Zagotowki/plan4.md
Audience: Claude Code / OpenAI Codex, lead engineers, QA engineers, and the product owner.
Planning perspective: Lead UI/UX Designer + Lead Full-Stack Engineer + Database Migration Architect.
Language of this plan: English. Preserve the Ukrainian product terminology and UI labels from the approved specifications; implement them through the existing localization system. 0. Mission, Scope, and Non-Negotiable Environment Boundaries
0.1 Mission
Implement Stage 4 of the existing Zagotowki Work module. Add Jira-inspired monthly sprints, automatic month rollover, sprint planning, an Active Sprint list/board, week navigation, sprint-aware task/subtask behavior, overdue presentation, quick type and assignee filters, and immutable sprint history.

This is an incremental extension of the existing Work module after Stages 1–3 (RB-001–RB-041). It is not a new task-management application and must not replace the current task, recurrence, process, authorization, activity, notification, or organizational models.

The implementation must satisfy RB-042–RB-054 and U-036–U-053 while preserving every prior requirement that Stage 4 does not explicitly change. Stage 4's detailed specification is authoritative for its new behavior.
0.2 Explicit environment and release restrictions
The only permitted Supabase database target for this stage is the TEST/UAT project:

- Allowed project reference: meuzkduxttjcuiynsnaa
- Allowed project URL: https://meuzkduxttjcuiynsnaa.supabase.co
- Expected frontend environment variable: VITE_SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
  Mandatory restrictions:

1. Do not connect to, inspect for mutation, query, migrate, seed, configure, or otherwise operate on Production. Do not use any Production project reference or URL. In particular, do not target ssheqxdgsmndiutthxvd.
2. Before any database access, verify the actual Supabase project reference through the available project metadata/MCP context. The URL alone is not sufficient proof if the connected project metadata disagrees.
3. If the active Supabase connection cannot be positively verified as meuzkduxttjcuiynsnaa, stop database operations and report the mismatch. Do not guess or silently switch targets.
4. Frontend source changes and local checks are in scope. Do not deploy the frontend to Vercel or any other hosting provider.
5. Do not push to Git. Do not commit, create, switch, merge, or delete branches. The owner manages branches and pushes. Read-only inspection of Git state/diffs is allowed when useful to avoid interfering with existing work.
6. Do not deploy to Production, apply Production migrations, deploy Production Edge Functions, change Production Auth/Storage configuration, or alter Production data.
7. Any required database migrations or data transformations may target UAT only and must follow the UAT verification, dry-run, and backup/recovery safeguards in this plan.
8. Edge Function or background-worker deployment is not part of the initial implementation by default. If later implementation proves that a UAT-only function deployment is required, document the exact function, project ref, change, and tests; deploy only to the verified UAT project and never to Production.
9. Never print or store secrets, service-role keys, passwords, private tokens, invitation links, or recovery links in logs or reports. Do not include secret values in generated documentation.
   0.3 Source-of-truth hierarchy
   When sources differ, use this order:
10. The owner's explicit instructions in the current request, especially the UAT-only / no-frontend-deploy / no-Git-push restrictions.
11. task4.pdf for RB-042–RB-054 and U-036–U-053.
12. Earlier approved specifications task1.md, task2.md, and task3.pdf for behavior not explicitly changed by Stage 4.
13. Explicit owner clarifications already captured in the project documentation/conversation, including the decision that P-24 is already closed.
14. plan.md, plan2.md, and plan3.md as engineering-method references; they do not override product requirements.
15. The actual repository, UAT schema, migration history, and tests as evidence of what currently exists. Actual implementation does not silently override an approved requirement.
16. sprints-examples.pdf and the Drive folder as approximate visual references. Written acceptance criteria take precedence over a mockup where they conflict.
    If a source file is missing, report its exact path and continue only with work that can be done safely. Do not invent its contents. Do not silently reconcile contradictory requirements: record the conflict, its impact, and a safe proposed interpretation.
    0.4 Product and engineering principles carried forward
17. Repository-first. Inspect the current code, schema, job scheduler, permissions, and behavior before designing the implementation.
18. Preserve and reuse. Extend the canonical task model, status transitions, recurrence generation, process tasks, activity/history, notifications, user/employee directory, existing filters, localization, design tokens, and background-job infrastructure.
19. Server-authoritative. Sprint membership, backlog eligibility, status transitions, authorization, rollover, counters, and audit history must be protected by server/database rules. UI restrictions alone are insufficient.
20. No silent data loss. Preserve task IDs, child relationships, comments, checklist items, attachments, activity, notifications, recurrence references, process references, and deadlines.
21. No parallel systems. Do not create a second task model, scheduler, timezone source, assignee filter, activity system, or status engine if the existing implementation can be extended.
22. Idempotent operations. Sprint creation, rollover, task transfers, backfills, and history writes must be safe to retry and protected against duplicates and concurrent execution.
23. Atomic business operations. Where a move changes a task and related subtasks/history, use the transaction pattern available in the existing stack.
24. Small, verifiable increments. Implement in phases with explicit exit gates. Do not proceed past a failed critical gate.
25. Accessibility and responsiveness. Drag-and-drop must have a keyboard/touch-accessible alternative; preserve readable contrast and existing breakpoints.
26. Evidence over claims. Separate implemented, locally tested, UAT-tested, manually verified, blocked, and not verified states.
    0.5 In-scope and out-of-scope boundaries
    In scope:

- RB-042: monthly sprint entity, rolling sprint generation, and daily maintenance.
- RB-045: monthly close, rollover, retry/catch-up, transfer counters, and close snapshots.
- RB-043: Sprint Planning page, sprint sections, backlog, filters, drag-and-drop, and bulk movement.
- RB-044: Active Sprint page with list and Kanban board.
- RB-048: Work navigation order, page names, and default landing page.
- RB-046: sprint assignment, backlog rules, new-task defaults, and deadline-change behavior.
- RB-047: subtasks across sprints, context rows, and sprint-scoped progress.
- RB-049: controlled migration of existing open tasks into sprint membership.
- RB-050: overdue styling and overdue tab behavior.
- RB-051: week/month modes and cross-month week navigation.
- RB-052: regular/recurring/process quick type filters.
- RB-053: sprint membership history, close snapshots, and Sprint History UI.
- RB-054: quick assignee avatar filter.
- Required database, backend, frontend, localization, tests, UAT, and implementation documentation work.
  Out of scope unless a concrete dependency is found and the owner separately approves it:
- Rebuilding the Work module or changing the technology stack.
- Replacing the existing task, process, recurrence, auth, employee, or organization models.
- Deploying the frontend.
- Pushing/committing code or managing branches.
- Any Production access or Production change.
- Physical deletion of old schema, task data, process data, or shared services.
- Rewriting unrelated modules.
- Changing prior status/permission semantics except where explicitly required by Stage 4.
- Creating, renaming, or manually deleting sprint records through the UI (sprints are system-managed).

1. Implementation Kickoff — No Separate Audit Phase
   Stage 4 is an implementation task, not an audit task. Do not create a preliminary audit phase, pause for a comprehensive repository review, or produce standalone audit/inventory documents. Read the required specifications and inspect only the relevant parts of the existing codebase as needed to implement each feature safely.
   1.1 Read the required product documents
   From /Users/nazarii/Desktop/Zagotowki/, read the following before changing behavior:

- task4.pdf — the complete Stage 4 specification and all acceptance scenarios.
- sprints-examples.pdf — the local visual references; inspect every page that contains a relevant sprint screen or interaction.
- task1.md, task2.md, and task3.pdf — earlier requirements that remain in force unless Stage 4 explicitly changes them.
- plan.md, plan2.md, and plan3.md — implementation constraints and established project conventions.
- CLAUDE.md / AGENTS.md and the nearest applicable repository instructions.
  Use the Google Drive folder as an additional reference only when needed: https://drive.google.com/drive/folders/1ZAgjy0hdrIdovmBuJP2_H93We63hDd4V. The local sprints-examples.pdf is the available in-project reference and should be used without delaying implementation over Drive access.

Do not create a document whose purpose is to audit the existing application. Do not duplicate the specifications into a new requirements document. Keep implementation status in the phase reports and, where useful, a concise checklist in this plan or the project's existing tracking convention.
1.2 Targeted code inspection while implementing
Before changing a specific area, inspect the existing implementation directly related to that area and reuse its established patterns. This is targeted implementation work, not a separate audit gate. For example:

- Before adding sprint persistence, inspect the task schema, migration conventions, tenant/company key, RLS/grants, and task mutation path.
- Before adding monthly automation, inspect the existing maintenance/scheduler and company-timezone implementation.
- Before assigning sprints to recurring/process tasks, inspect their existing generation/creation paths.
- Before adding Planning/Board UI, inspect the existing task table/tree, filters, route/navigation, design tokens, and drag-and-drop dependencies.
- Before adding Sprint History, inspect the existing activity/history and task navigation patterns.
  Do not pause implementation to inventory unrelated modules, produce broad architecture maps, or document every existing table/function. Investigate further only when a dependency or risk makes it necessary.
  1.3 Verify UAT before database operations
  The only permitted Supabase target is:
- Project reference: meuzkduxttjcuiynsnaa
- Project URL: https://meuzkduxttjcuiynsnaa.supabase.co
- Local environment: VITE_SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
  Before the first UAT database operation, confirm the active Supabase MCP/CLI project metadata points to meuzkduxttjcuiynsnaa. Do not rely only on an environment-variable name or a developer assumption. If the active target cannot be positively verified, stop database operations, but continue safe local implementation and tests.

UAT reads, migrations, data backfills, and UAT-only maintenance configuration are in scope when required by Stage 4 and when the relevant safety checks pass. Production is never in scope.
1.4 Start implementation immediately
Begin with Phase 1 — Sprint domain and data foundation in Section 5. Do not stop after reading documents, producing notes, or describing the architecture. Continue through the remaining implementation phases in order when their dependencies and exit criteria are satisfied.

For data migration RB-049, implement a repeatable dry-run first, reconcile the expected task distribution, and verify a restorable UAT recovery point before executing the UAT backfill. Unknown status values, inconsistent relationships, or a mismatch in row reconciliation must block only the affected migration operation; do not guess or silently discard data.
1.5 Definition of implementation status
Use these statuses in phase reports or the existing project tracking convention:

- NOT_STARTED
- IN_PROGRESS
- IMPLEMENTED — code/change exists, but acceptance checks are incomplete.
- VERIFIED — the relevant automated/manual/UAT checks actually passed.
- BLOCKED — a concrete blocker is recorded.
- EXCEPTION_APPROVED — an explicit exception has been approved.
  Do not create an AUDITED status or mark any requirement verified without evidence.

2. Domain Model and Invariants
   This section describes logical behavior, not mandatory physical table/column names. Map it to the current schema and reuse existing structures wherever possible.
   2.1 Monthly Sprint entity — RB-042
   A sprint is exactly one calendar month in the company's timezone. It has:

- A stable identity derived from company/tenant (if applicable) plus calendar year/month.
- Start date: the first local calendar day of the month.
- End date: the last local calendar day of the month.
- Quarter: Q1–Q4 plus year.
- State: Future, Active, or Completed.
- Creation/update metadata and any existing tenant/company ownership fields.
  The display title is localized from the month/year (for example, Грудень 2026); the quarter label is localized/formatted as Q4 2026. Prefer storing stable date/year/month data and formatting labels through the existing localization layer rather than storing one user's translated label as the canonical name.

Constraints:

- At most one sprint per company and calendar month.
- Manual create/rename/delete is not available in the product UI or public API.
- Sprint identity and month boundaries are deterministic and timezone-aware.
- Completed sprints are retained for history.
  2.2 Rolling sprint generation horizon — U-036 / RB-042
  Maintain a rolling baseline containing:
- The current calendar month.
- The next three calendar months.
  The daily maintenance operation creates any missing baseline sprints idempotently. Additional future sprints must also be created for months containing task deadlines beyond the rolling baseline, as required by RB-046/P-25.

Specification nuance to validate: RB-042's readiness criterion says there are exactly four unfinished sprints (current plus three future), while RB-046 explicitly requires additional future-month sprints for deadlines beyond that horizon. Interpret the four as the baseline rolling horizon, with additional future sprint months as a deadline-driven exception. Record that interpretation in the decision register; do not block far-future deadline support.

Do not create historical/past sprint rows during the initial RB-049 migration. The normal month rollover creates historical records only when the system has actually operated through that month boundary.
2.3 Backlog invariant — RB-046 / U-039
Backlog is a virtual planning section, not a calendar sprint:

- A Backlog task has no sprint and no deadline.
- A task with a deadline must belong to a sprint.
- A task moved from Backlog into a sprint changes status from Backlog to To do; the deadline remains empty unless the user separately changes it.
- A task moved to Backlog becomes Backlog; if it has a deadline, show an explicit confirmation explaining that the deadline will be cleared. After confirmation, clear it and record the old deadline in history.
- When a parent task is moved to Backlog, move its subtasks that are currently in the same sprint together with it; leave subtasks in other sprints where they are. Clear deadlines on the parent and the subtasks being moved. Before confirmation, state how many same-sprint subtasks will also move and have their deadlines cleared. Apply the same restriction that a task in In progress, Review, or Paused cannot be moved to Backlog until returned to To do (U-052).
- In progress, Review, or Paused tasks cannot be moved to Backlog. The user must first return them to To do.
- A completed sprint is never a valid destination for a move.
  Keep the canonical status value and sprint membership consistent in server-side mutations. Do not rely on the client to preserve the invariant.
  2.4 Task-to-sprint membership
  Each task, including each subtask, belongs to no more than one sprint at a time. A subtask may belong to a different sprint from its parent.

The task's current sprint field (or equivalent relation) describes current membership only. Historical membership belongs in the separate sprint membership history model.

Moving between sprints must not implicitly change task status or deadline (U-043). Exceptions are the explicit Backlog transition rules above.
2.5 Assignment rules for new/generated tasks — RB-046 / U-038
Apply one canonical server-side assignment policy:

1. A task with a deadline belongs to the sprint for the deadline's calendar month.
2. A deadline in the past belongs to the active sprint, not a newly created historical sprint.
3. A deadline beyond the standard horizon creates the required future sprint before assignment.
4. A task without a deadline defaults to the sprint in whose context it is created; otherwise, the active sprint.
5. A task enters Backlog only by explicit selection of Backlog, by the Backlog status, or by being created from the Backlog section.
6. A subtask without a deadline defaults to its parent's sprint; if the parent is in Backlog, it defaults to Backlog.
7. Recurring task instances belong to the sprint for the instance execution date.
8. Process step tasks belong to the month of the step deadline, or the active sprint when the step has no deadline. Backlog is not available for process steps.
   Creation/edit forms and task detail UI must expose a Sprint field with the available system-created sprints plus Backlog where permitted. The displayed default must match the canonical server-side rule.

When a task's deadline is changed to another month, offer a confirmation to move it to the corresponding sprint. Do not silently move it automatically. If the user chooses to keep the current sprint, preserve that membership and display the deadline/sprint mismatch warning.
2.6 Cross-sprint hierarchy and progress — RB-047 / U-040 / U-051

- A task row appears in its own sprint.
- A parent may appear as a muted context row in a sprint containing one of its subtasks, with a label identifying the parent's actual sprint. Context-only rows do not count toward that sprint's task totals or progress.
- In a sprint row, parent progress counts only eligible immediate subtasks that belong to that sprint. Display the sprint-local completed/total ratio.
- If direct subtasks are distributed across multiple sprints, also display the all-sprint total, for example 0/2 · з 4; tooltip content must state per-sprint distribution.
- If all immediate subtasks are in one sprint, display only the local ratio (for example 0/4).
- The task detail card retains overall direct-subtask progress and shows each subtask's sprint.
- Preserve the existing U-003 completion restriction across all direct subtasks in every sprint. A parent cannot become Done until every eligible direct child is complete under the existing Stage 3 semantics.
- Preserve any Stage 3 rule about Cancelled children and progress denominators (including U-032 if present). Preserve the Stage 3 rule when calculating the new sprint-local and overall counts; do not silently change established semantics.
- U-051 special case: when all direct subtasks in the current sprint are Done but some remain in later sprints, display the parent in the current sprint with the green Виконано в спринті chip and sprint-local progress such as ✓ 1/1 · з 3. Do not change the parent's true status. At rollover, assign the parent to the nearest sprint that still contains its open direct subtasks; do not count this special parent move as a rollover (↪) transfer.
  2.7 Sprint rollover and immutable close snapshot — RB-045 / U-037 / U-050
  At the first local midnight of a new month:

1. The previous month's sprint becomes Completed.
2. The new month sprint becomes Active.
3. Generate/ensure the next rolling future sprint exists.
4. Process tasks in the completed sprint.
5. Preserve Done and Cancelled tasks in the completed sprint.
6. Move all other eligible tasks, including Paused tasks, into the new active sprint unless the U-051 parent special case places a parent into the nearest future sprint containing its open children.
7. Do not change task deadline or status during normal rollover.
8. Write an activity/history entry for every actual automatic membership transfer. Do not send notifications for automatic transfers.
9. Increment the task's transfer count only for actual rollover transfers. The UI shows ↪ N and a tooltip/path of prior sprints.
10. Save the completed sprint's close snapshot (planned, Done, Cancelled, moved forward, and completion percentage, with the exact denominators defined from the approved semantics).
    The operation must:

- Be idempotent under repeated invocation.
- Be safe under concurrent scheduler/worker invocations.
- Recover if the server/scheduler missed the first of the month; process overdue month boundaries in order on the next run.
- Avoid duplicate history entries, duplicate transfers, double counters, or multiple close snapshots.
- Use the company's timezone, including DST/month boundary correctness.
- Record system actor/operation metadata for automated events.
  Do not use local browser time as the authoritative company timezone.
  2.8 Sprint membership history — RB-053 / U-048
  Persist every membership transition:
- Entering a sprint.
- Leaving a sprint.
- Moving from one sprint to another manually.
- Moving into Backlog.
- Moving out of Backlog into a sprint.
- Automatic rollover.
- Migration/bootstrap assignment, clearly distinguished from normal user activity.
  Each event should capture the task, previous membership, new membership, actor/system actor, timestamp, and operation reason/type using the existing activity conventions. Do not rewrite prior activity events merely to display the new sprint path.

A sprint close snapshot is immutable after closure. Later task status/membership changes must not rewrite its counts or groups. A task restore/delete may affect whether its row remains navigable/visible according to the agreed retention behavior, but must not silently recalculate the historical snapshot.
2.9 Deadline and overdue semantics — RB-050 / U-045
Overdue is not a task status and must not create an additional status chip.

A task is overdue when its deadline is earlier than the current moment under the existing company-timezone/date semantics, except that Done, Cancelled, and Paused tasks are not treated as overdue as specified.

Show overdue only by:

- A sufficiently contrasting red deadline value (at least 4.5:1 against the relevant sprint background), optionally accompanied by a clock icon.
- Inclusion in the Overdue tab on the applicable pages.
  Keep the real task status unchanged. Preserve existing deadline/date-only conventions; preserve the existing interpretation of a date-only deadline; do not change its semantics.
  2.10 Task type and assignee quick filters — RB-052 / RB-054
  Type filter categories:
- Regular tasks.
- Recurring task instances (including the existing recurring marker).
- Process root tasks and their steps.
  At least one type chip must remain enabled. Counts must reflect the other active filters. Type visibility must affect the visible rows/cards and the corresponding sprint/tab counts and sprint progress exactly as specified.

Assignee quick filter:

- Я (current user) appears first.
- Show up to eight most-used assignee avatars for the currently visible result context, then +N with a searchable list.
- Multiple assignees are combined with OR; the assignee filter combines with other filters using AND.
- It is the same logical filter as the existing Виконавець filter from RB-033, not a separate filter implementation.
- It must not expand data access. Only people whose tasks the current user is already allowed to see may appear.
- Selection is kept across List/Board and Month/Week changes within the session. Follow the Stage 4 requirement for session persistence; do not silently convert it into permanent account settings.

3. Data Migration Strategy — RB-049
   RB-049 is a controlled data migration, not an ordinary UI feature. Design and verify it independently from schema creation and normal sprint rollover.
   3.1 Required initial sprint set
   For the migration date in the company's timezone:

- Create the current month sprint and the next three monthly sprints.
- Also create future sprint months required by existing task deadlines, even if they are beyond the normal three-month horizon.
- Do not create past sprint months.
- Do not create duplicates for an already existing company/month identity.
  3.2 Exact task mapping rules
  For open tasks:
- Deadline up to and including the last day of the current month, including overdue deadlines: assign to the active sprint.
- Deadline in a future month after the current month: assign to the sprint for the deadline month.
- No deadline + Backlog status: leave in Backlog (no sprint).
- No deadline + any other active status: assign to the active sprint.
- Backlog status + a deadline: assign to the deadline month sprint and change status to To do. Do not clear the deadline during migration.
  For closed tasks:
- Done and Cancelled tasks remain without sprint membership.
- When closed tasks are shown, group them under a historical/context section such as До спринтів as specified.
  3.3 Dry-run and safety requirements
  Before the UAT migration:

1. Run a read-only dry-run on a sanitized/copy dataset where practical, or use a deterministic dry-run query/report that does not mutate live UAT data.
2. Report counts for every target sprint, Backlog, closed/no-sprint, and extra future month.
3. List the open Backlog-status tasks that have deadlines and would change to To do; include only minimal identifiers and current/proposed values.
4. Report unknown statuses, invalid dates, inconsistent sprint/deadline combinations, orphaned hierarchy relations, and other skipped anomalies.
5. Reconcile pre/post task totals and define invariants that prove no task is lost or duplicated.
6. Provide a transaction/retry strategy and recovery plan.
7. Verify a restorable UAT backup/snapshot or isolated database copy before the actual bulk backfill. Do not assume a backup exists; verify it.
8. Present the dry-run outcome and migration impact to the owner before applying the backfill.
   Do not automatically move tasks on Production. Stage 4 has no Production release scope in this plan.
   3.4 Migration idempotency
   A second migration run must not change already-correct memberships, create duplicate sprints, duplicate history, or increment transfer counters. Use a migration marker/version or deterministic predicate as appropriate to the existing system. Distinguish initial bootstrap history from manual/automatic movement after launch.
9. Detailed Product and UI Requirements
   4.1 RB-043 — Planning Tasks page
   Rename the existing Tasks page to Планування завдань (localized). Display:
10. Active sprint at the top.
11. Future sprints in chronological order.
12. Backlog at the bottom.
13. Completed sprints hidden by default; Показати завершені спринти shows the latest three collapsed, with a link to the full Sprint History page.
14. Closed tasks without sprint membership in the specified До спринтів section when the relevant closed-task filter is enabled.
    Sprint header contents:

- Localized month/year title.
- Quarter label/year.
- State label for the active sprint.
- Local date range.
- Task count.
- Completed/total count and progress bar.
- Sticky header behavior within the sprint's scroll area.
  Layout/behavior:
- Sprints stack vertically, each with a subtle alternating background from four light tones and a colored left accent stripe. Text, status chips, and task rows must remain as readable as before.
- Backlog uses a neutral light-gray background.
- Quarter boundaries have a subtle divider and quarter label.
- Each sprint collapses/expands; remember the user's state. By default, Active Sprint and Backlog are expanded.
- Retain the current task-table columns, hierarchy, status controls, and ⋯ menu.
- Drag-and-drop tasks between sprints and Backlog. Highlight the drop target. A parent task drag moves its direct/descendant subtasks only when those subtasks are currently in the same sprint; subtasks assigned to other sprints remain there.
- Provide equivalent accessible menu action Перемістити в спринт… and a bulk action for selected tasks.
- Search, filters, My/Teams/Relevant/All modes, sorting, view modes, and Show Closed apply across all sprint groups and Backlog. Sorting happens independently inside each group.
- Preserve Active/Overdue tabs. Overdue covers eligible overdue tasks from all sprints.
- A deadline outside the sprint's calendar month remains unchanged and receives a warning icon/tooltip.
- A completed sprint cannot receive a manual move.
  Do not show context-only parents in sprint totals/progress. Do not count hidden tasks or context rows in counts.
  4.2 RB-044 — Active Sprint page
  Add a page showing the active sprint. Header:
- Active sprint month/year and date range.
- Remaining days.
- Done/total count and progress bar.
- List/Board selector; remember the user's choice.
- Month/Week selector from RB-051.
- Active/Overdue tabs.
  Default viewing mode: Релевантні мені; default period mode: Місяць.

List: reuse the same authoritative task table/row implementation as Planning Tasks, scoped to the current sprint in Month mode.

Board:

- Columns: До виконання, В роботі, На перевірці, Виконано.
- Призупинено is a separate rightmost column only when it contains tasks.
- Cancelled tasks are not shown on the board.
- Backlog is not a board column; sprint tasks must not have Backlog status.
- Card fields: task number, title, assignee, priority, deadline, subtask progress, and parent label for subtasks.
- Dragging a card forward permits only the next adjacent status; dragging backward permits any earlier status. Disallowed targets are visibly inactive.
- Preserve U-003 parent-completion restrictions and the existing checklist warning/confirmation behavior.
- Apply server-side status validation regardless of the client drag operation.
  My/Teams/Relevant/All modes and filters must work identically in List and Board.
  4.3 RB-048 — Navigation and default page
  The Work navigation order is:

1. Створити завдання action.
2. Активний спринт.
3. Планування завдань (renamed from Tasks).
4. Періодичні завдання.
5. Процеси.
6. Кошик at the bottom.
   The module landing page is Active Sprint with Релевантні мені + Місяць selected. Old Tasks URLs must redirect to Planning Tasks, not break saved/deep links unexpectedly.
   4.4 RB-051 — Week mode
   Add Month/Week selection beside List/Board on Active Sprint.

Week mode:

- Shows tasks with deadlines Monday–Sunday for the selected week.
- Defaults to the current company-local week.
- Provides previous/next week controls and Цей тиждень.
- Allows navigation forward through future sprints up to the last created sprint and backward only to the beginning of the active sprint. Past completed sprints are explored through Sprint History.
- Shows future-sprint tasks for their relevant week, with sprint context labels.
- Current-week overdue tasks from earlier weeks in the active sprint are included only in the current week; historical/future weeks show only tasks whose deadlines fall within that week.
- Sprint tasks without a deadline appear in a separate Без дедлайну · спринт <month> · N block for every selected week. This block does not contribute to weekly progress. On the board, render it as a swimlane with the same status columns.
- A week crossing a month boundary displays one group per intersecting sprint, in date order, with the correct sprint title/background. The no-deadline blocks include each relevant sprint.
- Month mode always shows the current active sprint.
- Persist Month/Week preference per user. Whenever Week mode is reopened, initialize it at the current week rather than restoring an old selected week.
  Week progress must exclude no-deadline swimlane items and must be computed from the actual week groups after applying filters.
  4.5 RB-050 — Overdue presentation
  Apply the overdue rule consistently in:
- Planning task rows.
- Active Sprint List.
- Active Sprint Board cards.
- Task detail deadline field.
- Active/Overdue tabs on Planning and Active Sprint.
  Do not add an Overdue status, label, badge, or chip. Preserve the canonical status. Show a clearly readable red deadline (contrast >= 4.5:1 against each sprint background) and optionally a clock icon. Paused, Done, and Cancelled tasks follow the explicit exclusion rules.
  4.6 RB-052 — Task type chips
  On Planning Tasks and Active Sprint, next to Show Closed, add chips:
- Звичайні
- Періодичні
- Процеси
  All are enabled by default. Each chip shows its count after other active filters. Disabling a chip hides that type's relevant entries; Process filtering hides process roots and their steps together. At least one chip must remain enabled.

The filtered set must drive:

- Visible rows/cards.
- Sprint counts.
- Tab counts.
- Sprint/weekly progress.
- Type chip counts (each count is evaluated with the other filters but without excluding its own category).
  Persist each page's chip selection separately per user, using the existing user-preference persistence convention in the relevant page/service code.
  4.7 RB-054 — Quick people/assignee filter
  Add to Active Sprint, Planning Tasks, Recurring Tasks, and Sprint History:
- Я as the first quick-filter control.
- Round assignee avatars for people assigned within the current result context, sorted by task count descending.
- Up to eight people; when more exist, show +N that opens a searchable list.
- Clicking an avatar toggles that person. Multiple selected people combine with OR.
- When active, selected avatars have a visible outline and unselected avatars appear muted.
- Tooltip shows the person's name and relevant task count.
- Show Скинути when at least one person is selected.
- The quick filter is the same logical state as the existing Виконавець filter from RB-033. Changes from either control are reflected in the other.
- Combine assignee filter with other filters using AND.
- Respect the active My/Teams/Relevant/All mode and all authorization rules. Do not expose people or tasks outside the user's visible scope.
- Preserve selection across List/Board and Month/Week switches within the session.
  Do not create a second independent assignee-filter implementation.
  4.8 RB-053 — Sprint History page
  Add a Історія спринтів view showing completed sprints newest first and grouped by quarter.

For each completed sprint, show:

- Close snapshot: planned, completed, cancelled, moved forward, and completion percentage.
- Виконано в цьому спринті: task name, assignee, completion date.
- Перенесено далі: task name, assignee, status at close, destination sprint, current status/current sprint, and transfer count.
- Скасовано: task name, who cancelled it, and when.
- Collapsed Знято зі спринту вручну: task name, destination (another sprint or Backlog), timestamp, and actor.
  Additional behavior:
- Tasks open in context, retaining the hierarchy display rules from RB-047.
- My/Teams/Relevant/All and the applicable filters, including RB-052 and RB-054, work in Sprint History.
- Task activity shows the chronological sprint path (for example, December 2026 -> January 2027 -> February 2027).
- The close snapshot and historical grouping do not change when the task later moves or changes status.
- History starts when the sprint feature is initialized; do not reconstruct prior calendar months as historical sprints during RB-049.
- Preserve access checks and avoid leaking task details through summary counts or historical context rows.

5. Recommended Implementation Sequence and Exit Gates
   The sequence below is the implementation order. Begin with Phase 1 immediately. Adjust the order only when the code reveals a concrete dependency; record the reason in the phase report and preserve all invariants. Section 1 is a lightweight implementation kickoff, not an audit phase or a reason to delay coding.
   Phase 1 — Sprint domain and data foundation (RB-042, RB-053 foundation, RB-049 dry-run)
1. Design logical sprint entity and unique company/month identity.
1. Design current task membership representation and sprint membership history.
1. Design immutable close-snapshot representation.
1. Define RLS/grants and server-side authorization for reading sprint/history records.
1. Add only the minimum required additive schema migrations.
1. Add domain services for sprint lookup/creation and localized metadata formatting.
1. Implement the idempotent rolling horizon generator (current + three future months) and deadline-driven future month creation.
1. Add scheduler integration through the existing maintenance mechanism; avoid a parallel scheduler.
1. Add unit/integration tests for month calculation, timezone, leap-year February, duplicate prevention, tenant isolation, concurrent execution, and distant deadlines.
1. Produce and review the RB-049 dry-run report; do not run its bulk backfill until its separate gate is met.
   Exit gate: schema and generator are verified on local/test fixtures; UAT migrations are applied only to the verified UAT project; current/future sprint set is correct; repeated generator calls create no duplicates; no task membership backfill has run without dry-run approval and recovery readiness.
   Phase 2 — Membership rules, backlog, hierarchy, and rollover (RB-045, RB-046, RB-047)
1. Centralize default sprint assignment for all task creation paths.
1. Integrate task form/detail Sprint selection with allowed sprints and Backlog.
1. Enforce Backlog invariant and confirmations server-side.
1. Implement manual sprint move and bulk move domain operations, preserving status/deadline except the explicit Backlog rules.
1. Implement deadline-month change prompt; ensure the server validates selected membership.
1. Implement cross-sprint parent context and per-sprint direct-child progress.
1. Implement U-051 partial parent presentation and next-open-subtask sprint placement on rollover.
1. Implement month rollover, task transfer, history events, transfer counters, and immutable close snapshots.
1. Implement catch-up for missed month boundaries and multiple-month downtime.
1. Implement task movement audit without automatic notifications.
1. Implement and verify the RB-049 migration only after the dry-run and backup/recovery gates.
   Exit gate: all sprint/backlog invariants pass server-side tests; rollover is idempotent and catch-up-safe; task totals reconcile; no deadlines/statuses/IDs/history are lost; U-051 behavior is verified.
   Phase 3 — Planning Tasks and Active Sprint List (RB-043, RB-044 List, RB-048)
1. Rename Tasks page to Planning Tasks and preserve old route redirects.
1. Render Active/Future sprint sections and Backlog in the required order.
1. Add sprint headers, progress, alternating subtle backgrounds, quarter separators, sticky/collapse behavior.
1. Reuse existing task rows and hierarchy components.
1. Add context-only parent rows and correct counts.
1. Add drag-and-drop with permission-aware server mutation and accessible menu alternative.
1. Add task bulk selection and bulk move.
1. Add deadline/sprint mismatch warning.
1. Add completed sprint reveal (latest three) and Sprint History link.
1. Add Active Sprint page List mode and header.
1. Update sidebar/menu order and default landing behavior.
   Exit gate: layout and interaction acceptance checks pass; old routes remain compatible; drag/drop cannot bypass domain authorization or status rules; accessible alternatives work.
   Phase 4 — Active Sprint Board, overdue, and week mode (RB-044 Board, RB-050, RB-051)
1. Build Kanban board using existing status model and status transition service.
1. Implement forward-adjacent/backward-anywhere transition affordances and disabled drop targets.
1. Implement Paused column only when non-empty and omit Cancelled.
1. Preserve parent completion/checklist confirmation rules.
1. Add overdue deadline styling and Overdue tab using one shared overdue predicate.
1. Add Month/Week selector and user preference persistence.
1. Add company-local week ranges, current week default, and previous/next navigation limits.
1. Add future sprint week visibility, cross-month grouping, and no-deadline swimlane/group.
1. Validate weekly counts/progress after all active filters.
   Exit gate: List/Board status rules and Week/Month behavior pass automated and manual checks across month boundaries and responsive layouts.
   Phase 5 — Type and people filters (RB-052, RB-054)
1. Add Regular/Recurring/Process filter chips to Planning Tasks and Active Sprint.
1. Define counts after all other filters, excluding a chip's own filter from its own count.
1. Ensure process roots and steps toggle together.
1. Enforce the at-least-one-type rule.
1. Add quick assignee row to Planning, Active Sprint, Recurring Tasks, and Sprint History.
1. Connect avatar selections to the existing assignee filter.
1. Add Я, top-eight sorting, overflow searchable list, selection outline/muted states, tooltip counts, and reset.
1. Keep selection across view switches in the current session without widening visibility.
   Exit gate: filter parity, counts, OR/AND behavior, session persistence, and permission scoping all pass.
   Phase 6 — Sprint History UI and regression (RB-053)
1. Build quarter-grouped completed sprint history.
1. Display immutable snapshot totals and the four task groups.
1. Show task current state and full transfer path.
1. Preserve hierarchy and task navigation context.
1. Apply view modes, type filters, and assignee filters.
1. Verify snapshot immutability after subsequent task changes.
   Exit gate: sprint close snapshots, manual removal records, auto-transfer history, and current-state projection match the requirements.
   Phase 7 — Full regression and UAT acceptance
1. Run all Stage 4 Section 8 scenarios.
1. Run affected Stage 1–3 regression coverage (especially statuses, U-003 hierarchy completion, RB-033 filters, RB-013 activity/notifications, recurring generation, process task creation, RB-020 Trash, and RB-029 boundaries).
1. Run database/RLS/RPC authorization tests with available roles.
1. Run timezone/month-boundary tests and missed-scheduler recovery tests.
1. Verify the app locally against the UAT project only; do not deploy frontend.
1. Test desktop/tablet/mobile layouts, keyboard navigation, drag/drop alternatives, and color contrast.
1. Review changed files/diffs for unrelated changes and leaked secrets.
1. Produce final requirements matrix and implementation/UAT report.
   Exit gate: every requirement is VERIFIED, EXCEPTION_APPROVED, or BLOCKED with evidence and explanation. No Production change or frontend deployment is performed.
1. Required Automated and Manual Test Coverage
   6.1 Sprint generation and rollover — RB-042 / RB-045

- Initial generation creates current + three next sprints.
- A deadline beyond the baseline horizon creates its target future month sprint.
- Repeated generation creates no duplicate month/company rows.
- Two concurrent generator/rollover invocations remain safe.
- Month/year and quarter labels are correct and localized.
- Company timezone is authoritative around 31st 23:59 and 1st 00:00.
- February length is correct in leap and non-leap years.
- Rollover marks previous Completed and new Active; extends the rolling horizon.
- Done and Cancelled stay in the completed sprint.
- To do, In progress, Review, and Paused open tasks transfer according to the approved rules.
- Deadlines and statuses do not change during normal transfer.
- No notification is sent for automatic transfer.
- History and ↪ counts increment once only.
- Missed scheduler day/month is caught up on next run, including more than one missed boundary.
- U-051 parent moves to the nearest sprint with open direct subtasks without a transfer marker/counter.
- Close snapshot is immutable after later changes.
  6.2 Planning and Backlog — RB-043 / RB-046
- Active sprint, three standard future sprints, any deadline-driven future months, and Backlog display in correct order.
- Sprint backgrounds alternate subtly; Backlog is neutral gray; quarter separators and sticky headers work.
- Collapse/expand state is retained; Active Sprint and Backlog start expanded by default.
- Dragging Backlog task to a sprint changes status Backlog -> To do.
- Dragging eligible To do task to Backlog clears deadline only after confirmation and changes status to Backlog.
- Moving a parent to Backlog also moves its same-sprint subtasks, leaves subtasks in other sprints untouched, shows the subtask count in the confirmation, and clears deadlines on all records being moved.
- Moving In progress/Review/Paused to Backlog is rejected with the required explanation.
- Moving between sprints preserves status/deadline and writes history.
- Move into Completed sprint is rejected.
- Parent drag moves only children that currently share its source sprint; children elsewhere remain.
- Menu move and bulk move match drag/drop behavior.
- New task with January deadline goes to January; without deadline goes to creation/active sprint; explicit Backlog goes to Backlog.
- New subtask defaults to parent's sprint/Backlog.
- Deadline change to another month prompts for move; choosing Leave preserves current sprint.
- Recurring instances use execution date; process tasks use step deadline or Active Sprint; Backlog unavailable for process steps.
- Filters/modes/search/sorting/Show Closed operate across all sprint groups and Backlog.
  6.3 Cross-sprint hierarchy/progress — RB-047
  Reproduce every example in the specification, including:
- All direct subtasks in one sprint.
- Direct subtasks distributed across two sprints.
- All subtasks in later sprint(s), with the current sprint's subtasks completed.
- Parent context row when parent lives elsewhere.
- Context rows excluded from counts/progress.
- Overall progress in task detail.
- Parent completion blocked until all required direct subtasks across all sprints are complete.
- U-051 chip/progress and no transfer counter during rollover.
  6.4 Active Sprint / Board / Week — RB-044 / RB-050 / RB-051
- Month mode shows current active sprint.
- List/Board preference is saved.
- Board columns and optional Paused column are correct; Cancelled/Backlog absent.
- Forward drag only to adjacent next status; backward drag to any earlier status.
- Invalid targets are inactive and the server rejects bypass attempts.
- Parent cannot be completed while required direct subtasks remain incomplete.
- Checklist warning behaves as before.
- Overdue task retains its real status; only deadline is red and it appears in Overdue tab.
- Paused/Done/Cancelled exclusions follow the approved specification.
- Current week defaults correctly; week buttons navigate within limits.
- Current-week overdue tasks from previous weeks appear only in current week.
- No-deadline tasks appear in an independent group/swimlane and do not affect weekly progress.
- Cross-month week shows both sprint groups with correct dates/backgrounds.
- Future sprint tasks are visible in their week; past completed sprints are opened via History.
- Reopening Week mode starts at current week.
  6.5 Type and people filters — RB-052 / RB-054
- Type chips default on; at least one chip always remains on.
- Regular, recurring, process roots, and process steps are correctly classified.
- Turning off Processes hides roots and steps; turning off Recurring hides all recurring instances.
- Counts, sprint totals, tab counts, and progress update consistently.
- Chip selections persist separately for Planning and Active Sprint.
- Я filters to current user assignments.
- Multiple people combine with OR; other filters combine with AND.
- Avatar row sorts by visible task count, shows top eight +N, and searchable overflow.
- Avatar controls and existing assignee filter stay synchronized.
- Unavailable/inaccessible employees never appear in the quick filter.
- Selection remains through List/Board and Month/Week switches and resets on session end according to the specified lifecycle.
  6.6 Sprint history — RB-053
- Completed sprints display newest-first and grouped by quarter.
- Snapshot totals and completion percentage remain stable after task status or membership changes.
- Done, transferred, Cancelled, and manually removed groups are correctly classified.
- Transfer destination, close-time status, current status/current sprint, and transfer count are correct.
- Manual removal group remains collapsed by default.
- Task opens with correct parent/context relationship.
- Sprint path appears in task activity.
- My/Teams/Relevant/All, type, and assignee filters work without privacy leaks.
- Initial migration does not fabricate history for months before sprint activation.
  6.7 Regression and security
- Existing status transition graph and U-003 server completion gate remain intact.
- Recurring templates and generation continue to work; generated instances are assigned to the correct sprint.
- Process launch/steps/dependencies/result data remain intact; process-step sprint assignment is correct.
- RB-013 activity/notification deduplication remains intact; automatic rollover does not send notifications.
- RB-020 Trash/restore/retention and permissions remain intact.
- RB-033 view/filter semantics remain intact; RB-054 is the same assignee filter.
- RLS, grants, RPC security, tenant isolation, and role visibility are not weakened.
- No file, comment, activity, notification, process, or recurring relation is lost during migration.

7. Data, API, Security, and Reliability Requirements
   7.1 Database migration design

- Inspect current UAT schema/migration history before writing a migration.
- Never replay migrations already applied to UAT.
- Use additive/forward-compatible changes wherever practical.
- Add uniqueness and indexes only after checking actual tenancy/query patterns.
- Preserve foreign-key semantics and soft-delete behavior.
- Protect sprint and history rows with appropriate RLS/grants, or expose them through existing secured server paths.
- Do not rely on frontend role checks.
- Provide explicit rollback/recovery notes. A down migration must not destroy task memberships/history created after release.
  7.2 Server-side operations
  Map these logical operations to existing service/RPC conventions rather than creating duplicate endpoints unnecessarily:
- Ensure sprint for a calendar month.
- Generate rolling sprint horizon.
- Assign sprint to a new task.
- Change sprint membership.
- Move task/subtree to Backlog with confirmation preconditions.
- Move selected tasks in bulk.
- Rollover/close a sprint.
- Catch up missed rollovers.
- Calculate/list sprint-scoped progress and context rows.
- Read sprint history and close snapshots.
  Every mutation must authenticate and authorize the actor, validate the target sprint/state, preserve task visibility, and record the appropriate activity/history atomically where possible.
  7.3 Scheduler and idempotency
- Reuse the current maintenance/scheduled-job infrastructure if suitable.
- Avoid multiple independent cron jobs implementing overlapping rollover behavior.
- Use deterministic month identity and a concurrency guard/lock supported by the current database/runtime.
- Make retries safe after partial failures.
- Keep an operation key/idempotency marker for each company + month rollover.
- On catch-up, process all missing month transitions chronologically and ensure each snapshot is created once.
- Log outcomes and counts without exposing task details or secrets.
  7.4 Authorization and privacy
- A user may move tasks only if they already have edit rights for those tasks.
- A task's parent/context row must not leak inaccessible parent details.
- Sprint summaries/counts must be calculated from tasks the user is authorized to see, unless existing policy explicitly permits aggregate disclosure.
- People in RB-054 must be filtered by the same visibility scope as tasks.
- Board drag/drop must call the canonical status transition API; no client-only state mutation may become persistent.
- Direct API/RPC calls must enforce all constraints independently of the UI.
  7.5 Observability and error handling
- Keep task activity history and sprint membership history semantically clear; link them through stable task/operation identifiers rather than duplicating inconsistent narratives.
- Use system actor attribution for automatic jobs.
- Automatic transfers do not notify users.
- Distinguish business-rule validation errors from transient technical failures.
- Provide retry only for transient failures; do not offer retry as a workaround for denied transitions.
- Expose enough logs/metrics to identify duplicate, delayed, or skipped rollovers without exposing sensitive data.

8. Specification Nuances and Decision Register
   The implementation must honor the defaults already stated in task4.pdf and not reopen resolved questions unnecessarily.
   Question / nuance Default or interpretation to apply Handling
   P-18: move Paused tasks at rollover? Yes Include Paused in rollover; preserve status/deadline.
   P-19: separate Paused board column? Yes Rightmost, only when non-empty.
   P-20: how many completed sprints on Planning? Latest 3 Show collapsed; full list in Sprint History.
   P-21: deadline changed to another month? Offer move Show confirmation; do not auto-move.
   P-22: allow In progress/Review/Paused to Backlog? No Require return to To do first.
   P-23: add overdue tasks from previous weeks to current week? Yes Current week only.
   P-24 Already closed in the spec Do not reopen; week navigation is resolved by U-046.
   P-25: deadline beyond 3 months? Create that month sprint in advance Ensure future sprint on demand.
   Four baseline sprints vs distant due-date sprints Baseline current + 3 future, plus deadline-driven extra months Record the apparent wording tension; implement both explicit behaviors.
   Date-only deadline interpretation Inherit existing Stage 1–3/company-timezone rule Preserve the existing Stage 1–3/company-timezone rule; do not reinterpret it.
   Parent whose children are split across months Follow RB-047/U-051 exactly Test the three specification examples and rollover.
   Snapshot immutability vs later task deletion/restoration Snapshot totals/groups must not be recalculated Preserve snapshot; define row visibility behavior using existing Trash/restore semantics and record it.
   Delayed rollover across more than one month Catch up in chronological order Verify design/test; do not merely roll every old task directly into the current month if that would lose historical snapshots.

Questions with defaults are not blockers by themselves. If the repository or prior specifications reveal a material conflict affecting data, privacy, permissions, or irreversible history, document it and stop only the affected operation until it is resolved. 9. Reporting Requirements
After each phase, provide a structured report with:

- Status: completed / partially completed / blocked.
- Requirements: exact RB/U IDs addressed.
- Behavior: what actually changed.
- Files: created/modified and why.
- Database: exact UAT migration IDs, schema changes, indexes, RLS/grants, and whether a backfill was executed.
- Background jobs: exact job/function changed, target project reference, schedule, timezone, and idempotency tests.
- Security: authorization checks performed and roles tested.
- Tests: exact command/scenario and result.
- UAT evidence: what was run against meuzkduxttjcuiynsnaa; clearly distinguish this from local tests.
- Data impact: before/after counts and reconciliation evidence.
- Risks/limitations: unresolved issues and blocked acceptance checks.
- Release boundary: explicitly state that frontend deployment and Production changes were not performed.
- Next phase: only what is safe and ready to begin.
  Never mark a requirement VERIFIED because code exists. Never claim UAT verification without a test against the verified UAT target. Do not claim a frontend deployment.

10. Final Acceptance Criteria
    Stage 4 is accepted only when:
1. All RB-042–RB-054 requirements are implemented or have an explicitly approved exception.
1. U-036–U-053 are reflected in server-side behavior, UI, and tests.
1. P-18–P-25 use the agreed defaults/closed decisions.
1. Monthly sprints are generated idempotently with the baseline horizon and any required deadline-driven future months.
1. Rollover handles all eligible tasks, Paused tasks, partial-parent special cases, missed scheduler runs, and immutable snapshots.
1. The Planning Tasks page correctly groups sprints and Backlog, supports movement/bulk actions, and preserves task/hierarchy behavior.
1. Active Sprint works in List and Board modes; status transition rules remain server-enforced.
1. Week/Month navigation, cross-month groups, no-deadline swimlane, and weekly overdue rules work.
1. Cross-sprint subtask progress and parent context match RB-047's examples.
1. Overdue tasks keep their real status and are indicated only through deadline styling and Overdue tabs.
1. Type and people filters work consistently across the specified pages and do not bypass visibility rules.
1. Sprint History preserves close-time summaries, membership paths, and manual/automatic transfer classifications.
1. RB-049 migration has a reconciled dry-run and a safe, repeatable UAT execution record.
1. Affected Stage 1–3 regression checks pass, especially RB-013, RB-020, RB-033, status transitions, process/recurrence generation, and U-003.
1. No Production data/schema/function/configuration has been changed.
1. No frontend deployment or Git push has been performed.
1. The final report distinguishes local tests from UAT tests and includes all blockers/limitations.
