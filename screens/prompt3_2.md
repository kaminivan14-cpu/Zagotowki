# TASK: Complete UAT → PRODUCTION Implementation, Audit and Verification

## 1. Objective

You are working with the existing Zagotowki application and its TEST/UAT and PRODUCTION Supabase environments.

Your task is to transfer, implement and verify on PRODUCTION all changes that were previously developed, implemented and tested in the TEST/UAT environment.

The main objective is to ensure that PRODUCTION fully complies with the requirements, implementation plan and acceptance criteria documented in:

- Implementation plan: `/Users/nazarii/Desktop/Zagotowki/plan3.md`
- Technical specification: `/Users/nazarii/Desktop/Zagotowki/task3.pdf`

The TEST/UAT environment contains previously implemented changes. You must investigate its current state, compare it with PRODUCTION, identify missing or incomplete changes, and implement everything necessary on PRODUCTION.

**This is an implementation and verification task, not just an audit.**

Do not stop after identifying differences. Implement all changes that can be safely implemented and verified.

## 2. Working environment

The application is already running locally:

`http://localhost:5173/robota/`

Use this environment for frontend testing and functional verification.

Important restrictions:

- Do NOT inspect Git status, branches, commits, history or Pull Requests.
- Do NOT check whether the frontend has been deployed.
- Do NOT perform frontend deployment.
- Do NOT attempt to deploy the application to Vercel or any other hosting provider.
- Do NOT modify Git branches or perform Git operations.
- Do NOT treat frontend deployment as a task requirement or blocker.

Your scope is the existing application code, TEST/UAT database, PRODUCTION database, database migrations, Edge Functions, configuration and application functionality.

## 3. Mandatory preliminary investigation

Before making any changes:

1. Read the entire `plan3.md`.
2. Read the entire `task3.pdf`, including all requirements, tables, notes, decisions and acceptance criteria.
3. Identify all requirements РБ-001 — РБ-041.
4. Identify all decisions У-021 — У-035.
5. Identify all outstanding questions П-7 — П-16 and their default resolutions.
6. Identify dependencies between requirements.
7. Inspect the current implementation in the application.
8. Inspect the TEST/UAT database and its actual structure.
9. Inspect the PRODUCTION database and its actual structure.
10. Compare the two environments.

Prepare a concise comparison matrix:

| Requirement | TEST/UAT | PRODUCTION | Required action | Risk |
| ----------- | -------- | ---------- | --------------- | ---- |
| РБ-030      | Status   | Status     | Action          | Risk |
| ...         | ...      | ...        | ...             | ...  |
| РБ-041      | Status   | Status     | Action          | Risk |

Do not assume that TEST/UAT and PRODUCTION have identical database schemas or migration histories.

Verify actual database state rather than relying exclusively on migration history.

## 4. Transfer all UAT changes to PRODUCTION

Identify every change implemented in TEST/UAT that is required by `plan3.md` and `task3.pdf`.

This includes, where applicable:

- Database schema changes.
- Database migrations.
- New and modified tables.
- Columns, indexes and constraints.
- Functions and RPCs.
- Triggers.
- RLS policies.
- Permissions and grants.
- Database roles and access restrictions.
- Edge Functions.
- Scheduled jobs and cron tasks.
- Recurring task generation.
- Task maintenance and automatic cleanup.
- Process and workflow logic.
- Task statuses and status transitions.
- Employee and department permissions.
- Invitations and authentication flows.
- Storage policies and attachment access.
- Frontend functionality and UI changes.
- Localization and translations.
- Other changes required by the specification.

Do not blindly copy the entire TEST/UAT database into PRODUCTION.

Transfer changes selectively, respecting the existing PRODUCTION data and architecture.

Do not overwrite production data with test data.

Do not copy test employees, tasks, invitations, passwords, tokens or other test records into PRODUCTION.

Preserve all existing production users, employees, tasks, history, comments, attachments, recurring tasks, processes and relationships.

## 5. Production safety requirements

PRODUCTION is a live environment.

Before any production database modification:

1. Identify the exact target project.
2. Explicitly verify that the connection points to PRODUCTION, not TEST/UAT.
3. Verify the current schema and migration state.
4. Create and verify a restorable production backup.
5. Document the backup location and verification result.
6. Prepare the migration and rollback procedure.
7. Check whether the migration can affect existing data or permissions.

Never assume the target environment based on project labels alone.

Never execute a TEST/UAT migration against PRODUCTION without reviewing its contents and consequences.

Never perform destructive operations without explicit approval.

If a change can cause:

- Data loss.
- Irreversible data transformation.
- Permission escalation or restriction.
- Loss of access for existing users.
- Changes to authentication or security boundaries.
- Deletion of production records.

STOP and request approval before proceeding.

For non-destructive and reversible changes, proceed after completing the safety checks.

## 6. Migration requirements

Pay particular attention to:

### РБ-032 — Task status migration

- Verify the current PRODUCTION task statuses.
- Prepare a mapping from old statuses to new statuses.
- Test the migration against a copy of production data.
- Verify that task relationships, history, comments and other related data remain intact.
- Ensure no tasks remain with obsolete statuses after migration.
- Prepare a rollback procedure.

### РБ-039 — Process migration

- Identify all active processes in PRODUCTION.
- Verify the existing process structure.
- Test grouping and migration against a copy of production data.
- Preserve process steps, statuses, comments, assignments and relationships.
- Ensure already-running processes are represented correctly.
- Prepare a rollback procedure.

Do not execute either migration directly on live data until the test results have been verified.

## 7. Specific requirement: РБ-036 — Trash access

**IMPORTANT: РБ-036 must remain exactly where it is currently located.**

The current location of access to the Trash is intentional and must be preserved.

- Do not move the Trash entry to another menu position.
- Do not relocate its access point.
- Do not redesign its navigation.
- Do not introduce an alternative location.
- Do not change the existing access behavior unless explicitly required by the specification.

Verify that the current implementation works correctly and complies with the intended functionality.

Preserving the current location takes priority over any interpretation that would relocate it.

## 8. Required functional verification

After implementing the changes, run the application at:

`http://localhost:5173/robota/`

Test the actual application functionality, not just database structure or source code.

Use real test scenarios with appropriate test accounts and data.

### 8.1. Task card

- Open task #226: no empty space in the header; description and subtasks are visible without scrolling; action confirmation does not shift content.
- A task with all subtasks completed and an incomplete checklist can be completed after displaying a warning.
- A task with an incomplete subtask cannot be completed; only one error message appears, without "Retry action".
- An administrator opens a task belonging to an active process and assigns themselves as its executor; the change appears in history, and the process template remains unchanged.

### 8.2. Statuses

- Change a task in the list through:
  Backlog → To Do → In Progress → Under Review → Done.
- No "Start" or "Schedule" actions should be required.
- The timer must not start automatically.
- Skipping a status step (To Do → Done) must be impossible in the UI and rejected by the API.
- Returning from Under Review to In Progress must work.
- After migration, all tasks must have the new statuses according to the mapping table.
- No tasks with obsolete statuses may remain.
- Status names must be translated when changing the interface language.

### 8.3. Task list

- Filter by two executors, one category and one department; only matching tasks must be displayed.
- Create a task without a department, then assign a department from the employees' department list.
- With "Show closed" disabled, tasks #89 and #90 must not be visible.
- Their active subtasks, if any, must remain visible with the parent task label.
- Closed tasks must not be included in active counters.
- Delete a task: a notification with "Undo" and "Open Trash" must appear.
- Verify that the task is present in Trash and can be restored.

### 8.4. Recurring tasks and processes

- The Recurring Tasks page opens in "My" mode.
- All four viewing modes work correctly.
- Start a five-step process.
- The task list must show one row with the process name and progress 0/5.
- Process steps must be represented as subtasks.
- An executor assigned to a step must see only their own step in "My Tasks", with the correct parent context.
- After migration, previously started active processes must be grouped correctly.
- Process step statuses and comments must be preserved.
- Regression tests from implementation stages 1–2 must pass, except for explicitly changed behavior.

### 8.5. Special statuses

- Pause an In Progress task → Paused.
- Resume it → In Progress.
- A paused task must not be marked overdue.
- A parent task with a paused subtask cannot be completed.
- Cancel a subtask:
  - It disappears from the list when "Show closed" is disabled.
  - It no longer blocks parent completion.
  - Parent progress is recalculated without the cancelled subtask.
- Reopen a cancelled task → To Do.

### 8.6. Module and navigation

- Open the application using the new URL.
- Verify login.
- Verify that the default landing page is Tasks.
- There must be no "‹ Modules" navigation or transitions to other modules.
- Direct access to another module URL must redirect to Tasks.
- The administration panel (employees, departments, roles) must remain accessible using the new URL.
- Invitation emails must lead to the new URL.
- Verify that the old URL continues to provide access to all existing modules as before.
- Verify the menu:
  - Tasks.
  - Recurring Tasks.
  - Processes.
  - Trash — at its existing location.
- The Work and Planning pages must not be accessible from the menu or directly by URL.

### 8.7. Security and permissions

Additionally verify:

- OWNER, ADMINISTRATOR and WORKER permissions.
- All server-side authorization checks.
- RLS policies.
- RPC access restrictions.
- Direct API calls bypassing the frontend.
- Access to other employees' tasks.
- Access to attachments.
- Access to deleted tasks.
- Process and template editing permissions.
- Employee and department administration.
- Invitation and authentication flows.

All critical authorization rules must be enforced server-side, not only in the UI.

## 9. Automated tests and regression

Run all available relevant tests:

- Unit tests.
- Integration tests.
- API tests.
- Database tests.
- Migration tests.
- RLS and permissions tests.
- Edge Function tests.
- Frontend tests.
- TypeScript checks.
- Lint checks.
- Build checks.
- Regression tests.

Do not limit verification to the new requirements.

Check that previously implemented functionality РБ-001 — РБ-029 still works.

Run the complete mandatory scenarios from section 11 of the specification.

If an automated test is missing, perform a manual test where possible and clearly document the limitation.

Never mark a requirement as PASS based only on code inspection.

## 10. Implementation sequence

Work in the following order:

**Stage 1 — Documentation and audit**

- Read both documents completely.
- Inspect TEST/UAT and PRODUCTION.
- Build the requirements comparison matrix.
- Identify dependencies and risks.

**Stage 2 — Migration preparation**

- Verify production backup.
- Prepare migrations.
- Test migrations on a copy of production data.
- Verify rollback procedures.
- Present potentially destructive changes for approval.

**Stage 3 — PRODUCTION implementation**

- Apply approved database migrations.
- Implement missing database functions, policies and permissions.
- Deploy required Edge Functions to the correct PRODUCTION project.
- Configure required scheduled jobs.
- Transfer and verify other required configuration.
- Preserve all existing production data.

**Stage 4 — Functional verification**

- Run the local frontend.
- Execute every mandatory scenario.
- Verify API and database behavior.
- Verify all roles and permissions.
- Run regression tests.

**Stage 5 — Final audit**

- Compare the final PRODUCTION state against `plan3.md` and `task3.pdf`.
- Verify all РБ-001 — РБ-041 requirements.
- Verify decisions У-021 — У-035.
- Verify questions П-7 — П-16.
- Prepare the final report.

After each stage, provide a short progress report containing:

- Completed work.
- Changed files or database objects.
- Tests performed.
- Remaining blockers.

## 11. Acceptance criteria

The task is complete only when:

1. All required UAT changes have been transferred and implemented on PRODUCTION.
2. All requirements РБ-001 — РБ-041 are implemented or have an explicitly approved exception.
3. Decisions У-021 — У-035 are incorporated.
4. Questions П-7 — П-16 are resolved according to their approved answers or default behavior.
5. Status migration is completed and verified.
6. Process migration is completed and verified.
7. Existing production data is preserved.
8. Existing permissions and security boundaries are preserved.
9. All mandatory section 11 test scenarios pass.
10. All relevant regression tests pass.
11. РБ-036 remains at its current location.
12. No unverified requirement is reported as completed.

## 12. Reporting requirements — PDF ONLY

Reports must be concise, factual and informative.

Do not produce long explanations, unnecessary descriptions, duplicated information or verbose progress logs.

Save the reports in:

`/Users/nazarii/Desktop/Zagotowki/reports/`

Produce the following PDF files:

### 1. `production_audit.pdf`

Short initial comparison report:

- TEST/UAT vs PRODUCTION.
- Requirements already implemented.
- Missing or incomplete requirements.
- Risks and blockers.
- Planned implementation.

### 2. `production_implementation.pdf`

Short implementation report:

- Changes applied to PRODUCTION.
- Database migrations.
- Functions, policies and permissions changed.
- Edge Functions and scheduled jobs.
- Backup verification.
- Any exceptions or outstanding items.

### 3. `production_test_report.pdf`

Short testing report:

- Mandatory scenarios and results.
- Automated tests and results.
- Regression results.
- Failed tests and reasons.
- Unverified scenarios and limitations.

### 4. `production_final_report.pdf`

Final summary containing:

- Overall result.
- Requirements compliance.
- Implementation status.
- Test results.
- Outstanding issues.
- Confirmation that РБ-036 remains in its existing location.

Use concise tables and PASS / FAIL / BLOCKED / NOT VERIFIED statuses.

Do not generate reports that claim success when the corresponding checks have not actually been completed.

## 13. Final instructions

- Do not stop after the audit. Implement the required changes.
- Do not assume that UAT and PRODUCTION are identical.
- Do not blindly apply migrations.
- Do not overwrite or delete production data.
- Do not weaken existing security.
- Do not modify unrelated modules.
- Do not move РБ-036.
- Do not inspect Git or deployment status.
- Do not deploy the frontend.
- Use `http://localhost:5173/robota/` for frontend testing.
- Do not mark requirements as completed without actual verification.
- Ask for approval before any potentially destructive or security-sensitive operation.
- Keep all reports short and informative, in PDF format.

**Final objective: PRODUCTION must fully comply with `plan3.md` and `task3.pdf`, with all required UAT changes implemented, all mandatory tests executed, and a concise PDF report documenting the verified results.**
