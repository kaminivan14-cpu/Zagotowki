Claude Code — First Implementation Prompt for Stage 4 (Monthly Sprints)
You are implementing Stage 4 of the existing Zagotowki Work module. This is an implementation task, not an audit task. Start coding.

The project is located at:

/Users/nazarii/Desktop/Zagotowki/

The implementation plan is:

/Users/nazarii/Desktop/Zagotowki/plan4.md

The primary Stage 4 specification is:

/Users/nazarii/Desktop/Zagotowki/task4.pdf

The local sprint UI references are:

/Users/nazarii/Desktop/Zagotowki/sprints-examples.pdf

Earlier specifications and plans are also in the project directory:

- task1.md
- task2.md
- task3.pdf
- plan.md
- plan2.md
- plan3.md
  Read the applicable repository instructions (CLAUDE.md, AGENTS.md, etc.). Read the product specifications and plans sufficiently to preserve earlier requirements. Inspect relevant mockup pages and use them together with the written acceptance criteria.

1. Explicit instruction: do not perform a separate audit
   Do not:

- Create or execute a standalone audit phase.
- Stop after inspecting the repository or writing an analysis report.
- Create stage-4-audit.md, architecture inventories, a visual audit report, or other audit-only documents.
- Produce a comprehensive inventory of unrelated modules, tables, functions, or files.
- Ask the owner to approve starting implementation; Stage 4 implementation is authorized within the environment boundaries below.
  You may inspect the exact code, schema, APIs, scheduler, and tests touched by the current implementation slice. This is normal targeted engineering work and must happen just before changing that area. Keep moving forward rather than turning this into a separate discovery project.

Do not duplicate task4.pdf into another specification or requirements document. Report actual progress after implementation slices, with exact files, migrations, and checks. 2. Goal and full scope
Implement all Stage 4 requirements:

- RB-042 — monthly sprint entity and automatic generation.
- RB-043 — Planning Tasks page grouped by sprints and Backlog.
- RB-044 — Active Sprint page with List and Board views.
- RB-045 — automatic monthly close, rollover, transfer history/counters, and immutable snapshots.
- RB-046 — sprint assignment, Backlog rules, creation defaults, deadline-change prompt, and manual/bulk movement.
- RB-047 — cross-sprint subtasks, context rows, and sprint-local/overall progress.
- RB-048 — navigation changes and Active Sprint as the default landing page.
- RB-049 — initial migration/backfill of existing open tasks into sprints using the specified rules.
- RB-050 — overdue presentation without changing the task's real status.
- RB-051 — Month/Week modes and week navigation, including cross-month weeks and no-deadline groups/swimlanes.
- RB-052 — Regular / Recurring / Process type filters.
- RB-053 — completed Sprint History, immutable close-time summary, and full membership path.
- RB-054 — quick people/assignee avatar filter.
  Implement decisions U-036–U-053 and the defaults for P-18–P-25 exactly as specified in task4.pdf. P-24 is already closed; do not reopen it. Preserve all earlier requirements RB-001–RB-041 except where Stage 4 explicitly changes them. In particular, preserve server-side permissions, RB-013 activity/notifications, RB-020 Trash/retention, RB-033 filters, process behavior, recurring generation, task hierarchy, and U-003 completion rules.

plan4.md is the implementation blueprint. Follow its domain invariants, phase order, tests, safety rules, and acceptance criteria. The written specification takes precedence over approximate mockups where they conflict. 3. Strict environment boundaries
Allowed UAT Supabase target only

- Project reference: meuzkduxttjcuiynsnaa
- URL: https://meuzkduxttjcuiynsnaa.supabase.co
- Required local environment: VITE_SUPABASE_URL=https://meuzkduxttjcuiynsnaa.supabase.co
  Before the first database operation, verify the active Supabase MCP/CLI project metadata identifies exactly meuzkduxttjcuiynsnaa. Do not rely on the variable name alone. If the active connection points anywhere else or cannot be verified, do not access that database. Continue local implementation and local tests that do not access another environment.
  Absolute prohibitions

1. Never access or modify Production. Do not use the Production project ssheqxdgsmndiutthxvd or any other Production project.
2. All database migrations, schema changes, seed/backfill operations, scheduled-job configuration, and data changes for this task must target UAT only.
3. Do not deploy the frontend to Vercel or any other hosting provider.
4. Do not push to Git. Do not commit, create/switch/merge/delete branches, or otherwise manage branches. The owner will handle Git and pushes. Read-only status/diff inspection is optional only when needed to avoid overwriting existing work.
5. Do not change Production Auth, Storage, Edge Functions, cron, hosting, or configuration.
6. Never print secrets, service-role keys, passwords, access tokens, invitation links, or recovery links. Redact environment values except the explicitly allowed UAT URL.
7. Do not overwrite or discard pre-existing user changes. Limit modifications to Stage 4 and required supporting files.
   Frontend source changes and local build/test verification are allowed. A UAT-only Edge Function or scheduler change is allowed only if required by the existing architecture and must be deployed/configured exclusively against the verified UAT project.
8. Implementation workflow — begin immediately
9. Confirm the repository root and read the required source specifications/plans and repository instructions.
10. Check only the relevant existing implementation before each change. Do not produce a broad audit report.
11. Begin with Phase 1 in plan4.md: Sprint domain and data foundation. Implement the necessary additive schema changes, sprint domain operations, unique company/month identity, localization-ready fields, and foundational sprint membership/history model.
12. Add focused automated tests as each domain rule is implemented.
13. Once Phase 1 passes its exit criteria, continue with Phase 2, then Phase 3 and the remaining phases in plan4.md. Do not stop after Phase 1 merely to provide a plan; continue as far as can be safely completed in this run.
14. Keep implementation slices small. After each slice run the relevant tests and report what actually passed. Fix failures before proceeding when they indicate a critical regression.
15. Maintain a concise status against RB-042–RB-054 in the final progress report or existing project tracking convention. Do not create audit-only files.
    If a specific requirement has a genuine blocker, record the exact blocker and continue with independent requirements. Do not turn an optional access issue (for example, Google Drive availability when the local mockup PDF exists) into a reason to stop.
16. Required domain behavior
    Implement the detailed rules in task4.pdf and plan4.md. The following are non-negotiable invariants:
    Monthly sprint lifecycle — RB-042 / RB-045

- One system-managed sprint per company/calendar month; no manual create, rename, or delete UI.
- Store stable month/year/date data and localize month and quarter labels in the existing localization layer.
- Keep the rolling baseline of the current month plus the next three months.
- Also create additional future sprints for months containing task deadlines beyond that baseline (P-25).
- Daily generation must be idempotent and safe under concurrent invocation.
- On the first local day of a month, close the previous sprint, activate the current one, and maintain the future horizon.
- Recover missed executions by processing every missed month boundary chronologically. Do not skip historical snapshots.
- Move unfinished work, including Paused tasks, according to U-037; keep Done/Cancelled in the completed sprint.
- Do not change task status or deadline during normal rollover.
- Write activity/history and increment the ↪ N transfer count for real automatic transfers; do not send notifications for automatic transfers.
- Save immutable close-time totals and groups. Repeated runs must not duplicate events, transfers, counters, or snapshots.
  Backlog and sprint membership — RB-046 / U-038 / U-039 / U-043 / U-052
- Backlog means no sprint and no deadline.
- A task with a deadline belongs to the sprint for that deadline month; overdue/past deadlines are assigned to the active sprint on creation/migration as specified.
- A no-deadline task defaults to the sprint in whose context it is created, otherwise the active sprint. Backlog requires explicit choice/status/origin.
- A subtask without a deadline defaults to its parent's sprint; if the parent is Backlog, it defaults to Backlog.
- Recurring instances use the month of the execution date. Process steps use the deadline month or active sprint and cannot use Backlog.
- Changing a deadline to a different month prompts the user to move or stay; do not move silently.
- Moving between sprints preserves task status and deadline.
- Moving to Backlog requires To do status; In progress, Review, and Paused are rejected with an explanation.
- If a Backlog move has a deadline, ask for confirmation and clear it only after confirmation, recording the old deadline.
- Moving a parent to Backlog also moves its same-sprint subtasks, but not children in other sprints; clear the affected deadlines and show the number of affected subtasks before confirmation.
- Never move a task into a completed sprint.
- All manual/bulk moves must use the canonical server-side permission and mutation path and create membership history.
  Cross-sprint hierarchy and partial completion — RB-047 / U-040 / U-051
- Each task/subtask belongs to at most one sprint; parent and child may be in different sprints.
- Show a muted parent context row in a sprint containing its child when the parent belongs elsewhere. Context rows are excluded from counts.
- Sprint-row progress counts only direct subtasks in that sprint. Also show the all-sprint total when children span sprints; task details show overall direct-subtask progress.
- Preserve the existing Stage 3 completion guard across all direct subtasks and the existing Cancelled-child semantics.
- When all direct children in one sprint are Done but other direct children remain in later sprints, show the green Виконано в спринті state and ✓ 1/1 · з 3-style progress without changing the parent's true status.
- At rollover, move this special parent to the nearest sprint containing its open direct subtasks without counting it as a normal rollover transfer (↪).
  Planning Tasks and Active Sprint — RB-043 / RB-044 / RB-048
- Rename Tasks to Planning Tasks; old task URLs redirect compatibly.
- Planning displays Active sprint first, then future sprints chronologically, then Backlog. Use subtle alternating sprint backgrounds, quarter separators, sticky/collapsible headers, progress, counts, and the existing task hierarchy/table.
- Support drag-and-drop, menu-based moves, and bulk moves. Provide keyboard/touch-accessible alternatives.
- Show only the latest three completed sprints collapsed on Planning; full completed history is available in Sprint History.
- Active Sprint shows only the current sprint and supports List/Board; remember the user's view preference.
- Board columns: To do, In progress, Review, Done; Paused appears at the far right only when non-empty; Cancelled and Backlog are not shown.
- Board drag/drop must enforce the existing status transition graph server-side (forward only to adjacent column; backwards to any allowed prior state), U-003 parent completion, and checklist confirmation rules.
- Navigation order: Create Task, Active Sprint, Planning Tasks, Recurring Tasks, Processes, Trash. Active Sprint is the default landing page in Relevant to Me + Month mode.
  Week, overdue, and filters — RB-050 / RB-051 / RB-052 / RB-054
- Overdue is not a status. Preserve the real status; show overdue only with red deadline styling (accessible contrast, optional clock icon) and the Overdue tab. Paused is not overdue; Done/Cancelled are not overdue.
- Month/Week is remembered per user. Week mode defaults to the current week and supports bounded previous/next navigation.
- A cross-month week displays both sprint groups, in date order, with their corresponding sprint backgrounds.
- Previous-week overdue work appears only in the current week.
- No-deadline tasks in a sprint appear in a separate collapsible group/swimlane and do not affect weekly progress.
- Type chips: Regular, Recurring, Process. All on by default, at least one must remain on, counts reflect other filters, and process roots/steps toggle together.
- Quick assignee row includes Я, the top eight assignees by visible task count, +N searchable overflow, multi-select, tooltip counts, reset, and synchronization with the existing RB-033 assignee filter.
- The quick people filter must never expand task/person visibility beyond the current view mode and permissions. Preserve selected people across List/Board and Month/Week changes in the session.
  Sprint History — RB-053 / U-048
- Store every sprint membership entry/exit with actor, timestamp, source/reason, and previous/new membership.
- Completed sprints and close snapshots remain immutable, except the specified visibility/navigation effects of task restore/deletion.
- Sprint History is newest first, grouped by quarter, and shows the snapshot plus Done, moved forward, Cancelled, and manually removed groups.
- For moved tasks show status at close, destination sprint, current state, transfer count, and complete membership path.
- Task activity shows the chronological sprint path. Preserve hierarchy and task navigation context.
- History uses current view modes and filters, including type and assignee filters.

6. Migration and UAT data safety
   RB-049 is a data migration and must not be improvised.
1. Implement a deterministic dry-run using the exact rules in task4.pdf.
1. Before applying the backfill, verify a restorable UAT backup/snapshot or an approved recovery method.
1. Report the predicted count by sprint, Backlog, closed/no-sprint, far-future deadline months, and anomalies.
1. Reconcile total eligible tasks before and after the migration; preserve IDs, parents, subtasks, comments, files, activity, notifications, recurrence references, and process references.
1. Backlog-status tasks with deadlines must be moved to their deadline month and changed to To do as specified; list the affected task IDs in the report using minimal identifiers.
1. Closed Done/Cancelled tasks remain without sprint membership. Do not create historical sprints for months before sprint initialization.
1. Execute only against the verified UAT project. Make the migration idempotent and resumable.
1. If unknown statuses, conflicting relationships, or reconciliation mismatches are discovered, do not guess. Skip/block only affected records and report exact counts/reasons.
1. Testing and regression requirements
   Use the Section 8 scenarios in task4.pdf as the acceptance checklist. Add focused tests for every new domain rule and UI interaction.

At minimum cover:

- Duplicate-free monthly sprint generation and deadline-driven future sprint creation.
- January rollover, missed rollover catch-up, company timezone, DST, 31 Dec 23:59 / 1 Jan 00:00, leap and non-leap February.
- Backlog ↔ sprint movement, confirmation/deadline clearing, forbidden active states, parent-plus-same-sprint-subtask behavior.
- New task, subtask, recurring instance, and process-step sprint defaults.
- All three cross-sprint progress examples and U-051 parent behavior.
- Planning grouping, drag/drop, bulk move, old route redirects, and counts.
- Board transition constraints, Paused column, checklist confirmation, and parent completion guard.
- Month/Week navigation, cross-month week, no-deadline group/swimlane, overdue behavior.
- Type chip counts and at-least-one rule.
- Assignee avatar filters, Я, overflow, OR/AND behavior, synchronization with RB-033, and no permission expansion.
- Sprint History snapshots, manual transfers, automatic transfers, destination/current state, and immutable history.
- Regressions for RB-013 activity/notifications, RB-020 Trash, RB-033 filters, recurrence, processes, task permissions, and U-003.
  Run the relevant existing test suite, type check, lint, and local frontend build. Test the application locally against UAT only. Do not treat local-only checks as UAT proof.

8. Required completion report
   After each implementation phase, report:

- Status: completed / partially completed / blocked.
- RB/U requirements addressed.
- Actual behaviors implemented.
- Files created/modified.
- Exact UAT migration IDs and what was applied.
- Scheduler/job/function changes, schedule, timezone, and UAT target.
- Server-side authorization/RLS checks and roles tested.
- Commands/tests run and actual results.
- Data counts/reconciliation for any backfill.
- Known blockers and what remains.
- Explicit confirmation: no Production access/change, no frontend deployment, no Git push/commit/branch operation.
  Never mark a requirement VERIFIED without evidence. Do not hide failed tests or modify unrelated files to make checks pass.

9. Start now
   Begin Phase 1 implementation now. Do not return an audit report or ask for approval to begin. Inspect only the code needed for the sprint data foundation, implement the first working slice, add tests, and then proceed to dependent phases in plan4.md as far as safely possible in this run. If a data-risk blocker occurs, stop that specific migration/write operation, continue independent local implementation, and clearly report the blocker.
