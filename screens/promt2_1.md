# Execute Implementation Plan 2 — Work Module Upgrade (RB-015–RB-029)

You are the lead software engineer and implementation agent responsible for upgrading an existing production application. You are working in the existing repository, with an already implemented Work module and an existing Supabase test environment.

Your task is to carefully inspect the current system, understand the existing implementation, and implement the complete functionality defined in `plan2.md` and `task2.md`.

This is an actual implementation task, not a request to write another proposal or merely describe what should be done.

You are expected to work systematically, make real code changes, perform database changes only in the explicitly authorized TEST project, execute tests, verify results, and document everything.

---

## 1. Project location and source documents

The project working directory is:

`/Users/nazarii/Desktop/Zagotowki/`

First, verify that this is the correct repository root.

The following documents must be located and read completely before implementation:

1. `task2.md` — the new technical specification covering RB-015–RB-029.
2. `task.md` — the original technical specification covering previous functionality.
3. `plan.md` — the previous implementation plan and information about earlier implementation decisions.
4. `plan2.md` — the detailed implementation plan for the current development stage.

Also inspect:

- `README.md` and all relevant project documentation.
- Existing architecture and technical decisions.
- Database schema and migration history.
- Existing frontend and backend implementations.
- Existing automated tests and test instructions.
- Supabase configuration and the configured MCP connection.
- Existing deployment and background-job configuration.

Do not assume that the previous implementation plan accurately reflects the current state of the repository. Verify everything against the actual source code and database.

**Important:** `plan2.md` is your implementation roadmap. Follow every relevant section, including its security restrictions, technical requirements, migration strategy, rollback instructions, tests, and acceptance criteria. Do not implement only the high-level features while ignoring the technical details.

If any required document is missing, identify its exact path and explain the limitation. Never invent its contents.

## 2. Absolute database security restriction — TEST ONLY

This is the most important operational restriction.

The user has configured a Supabase MCP server in:

`/Users/nazarii/Desktop/Zagotowki/.mcp.json`

Its configured project reference is:

`meuzkduxttjcuiynsnaa`

This project is the authorized TEST database.

### STRICT RULES

- You are authorized to work with the TEST database only.
- You must never modify the production database.
- You must never execute production migrations.
- You must never run production SQL queries that modify data or schema.
- You must never change production authentication settings, SMTP settings, storage, functions, triggers, policies, or deployment configuration.
- Never switch the Supabase MCP connection to a production project.
- Never create another MCP connection pointing to production.
- Never use an ambiguous database connection where the target project cannot be independently verified.
- Never assume a database is a test database merely because it is called `staging`, `dev`, or `uat`.

The only permitted Supabase project reference is:

`meuzkduxttjcuiynsnaa`

Before every database-changing operation, verify the target.

If the project reference does not match exactly, STOP.

Do not edit `.mcp.json` unless there is a technical configuration issue that must be reported to the owner. Never change its target.

### Supabase MCP

Inspect the currently available MCP tools.

Verify that the configured Supabase MCP server is connected and that you can identify the correct project.

Use the MCP tools where appropriate for database inspection, schema work, migrations, and test-environment verification.

Do not assume that MCP access automatically provides a restorable database backup. Inspect the available capabilities and choose a proper backup method.

If database identity or permissions cannot be verified, stop before writing anything.

## 3. Mandatory backup and rollback before database changes

Before performing ANY schema migration or data modification:

1. Verify the TEST Supabase project.
2. Inspect the existing schema and migration history.
3. Create a complete pre-change backup.
4. Back up database data and relevant database objects.
5. Back up Supabase Storage attachments or other external file storage.
6. Create a backup manifest with timestamps, project reference, versions, coverage, row counts and checksums.
7. Verify archive integrity.
8. Verify that restoration is possible in an isolated disposable test environment or another owner-approved safe environment.
9. Prepare migration-specific rollback procedures.
10. Verify the rollback procedures on a disposable copy before applying migrations to the shared test environment.

Required backup location:

`backups/test/plan2/<YYYYMMDD-HHMMSS-UTC>/`

Expected structure:

```text
backups/
  test/
    plan2/
      <timestamp>/
        database.dump
        storage/
        manifest.json
        restore-verification.md
```

Do not commit backup files to Git.

Do not expose credentials, personal employee information, authentication tokens, or other secrets in logs or reports.

### Rollback location

Use:

`supabase/rollback/plan2/`

Every migration must have a corresponding rollback script or an explicitly documented, tested recovery procedure.

For example:

```text
supabase/
  rollback/
    plan2/
      README.md
      <migration-id>_rollback.sql
```

The README must explain:

- The exact location of every rollback file.
- Which migration each file reverses.
- How to execute a rollback safely against TEST.
- Required prerequisites.
- How to verify that the rollback succeeded.
- How to restore the complete database and attachment storage from a backup.
- What operations cannot be reversed individually and require full restoration.

Use the actual migration system and CLI available in the project. Never invent commands.

A comment saying "restore from backup if something goes wrong" is not a sufficient rollback implementation.

If a reliable backup cannot be created and restoration cannot be verified, do not proceed with database mutations.

**Production remains completely unauthorized.**

## 4. First phase: full audit before implementation

Start with a complete investigation of the current system.

Inspect the existing implementation of RB-001–RB-014 and identify all dependencies relevant to RB-015–RB-029.

Produce a requirement-to-implementation matrix:

| Requirement | Current implementation | Required changes | Files / DB objects | Dependencies | Risks | Tests |
| ----------- | ---------------------- | ---------------- | ------------------ | ------------ | ----- | ----- |

Investigate at minimum:

- Existing Work module architecture.
- Task creation and editing.
- Task hierarchy and nested subtasks.
- Parent progress calculation.
- Checklist storage and operations.
- Comments and comment replies.
- Activity history and notifications.
- Closed/completed task handling.
- Existing filters and counters.
- Task deletion and attachment handling.
- Existing recurrence implementation.
- Background jobs and schedulers.
- Employee management.
- Authentication and authorization.
- Existing roles and permission inheritance.
- Manager and department relationships.
- Existing email and SMTP integrations.
- Supabase RLS policies and server-side authorization.
- Existing automated and integration tests.

### Important compatibility requirement

Previously accepted functionality RB-001–RB-014 must continue working unless explicitly changed in `task2.md`.

Pay special attention to the requirements that intentionally supersede previous behavior:

- RB-017 replaces the separate Completed view with the Show closed switch.
- RB-020 defines the new exact deletion, cascade, restore, and 30-day trash behavior.
- RB-016 changes Activity to collapsed by default.
- RB-022–RB-025 move recurring behavior into dedicated recurring-task templates.
- RB-027 introduces the unified creation-type selector.

Do not reintroduce superseded behavior accidentally through old API routes, components, background jobs, or filters.

### Additional audit requirements

Create:

1. An implementation audit matrix.
2. A previous-stage regression/compatibility matrix.
3. A current employee creation and authentication process audit.
4. A role and permissions matrix based on actual existing roles.
5. A recurring-task migration inventory.
6. A report of existing employees with missing or invalid data.

Do not modify existing employee records or recurring-task records during the audit.

### Role question P-6

The specification references P-6, but the supplied open-questions table contains only P-1 through P-5.

Do not invent P-6.

Identify the actual roles in the system, map the permissions, and report any unresolved role ambiguities before changing access rights.

## 5. Implement the complete functionality in plan2.md

Follow the exact implementation sequence defined in `plan2.md`.

### Stage 1 — Task details and task list improvements

Implement and verify:

- RB-015: editable checklist, adding, editing, deleting, reordering and activity history.
- RB-016: Activity collapsed by default, with event count. Comments and comment composer remain visible.
- RB-021: comment editing and deletion with the correct author/director/administrator permissions.
- RB-017: Show closed switch, including correct task hierarchy and removal of the separate Completed view.
- RB-018: multi-select status and priority filters.
- RB-019: correctly aligned task-mode counters.
- RB-026: Backlog status, including optional deadline and assignee.

Ensure server-side permission validation for all protected operations.

Do not let checklist changes incorrectly affect parent-task progress.

### Stage 2 — Task deletion, trash, restoration

Implement RB-020 completely:

- Author, Director and Administrator permissions.
- Recursive deletion of all subtasks.
- Soft deletion with data preservation.
- Trash interface.
- Correct visibility rules for deleted tasks.
- Restoration of entire deleted hierarchies.
- Correct handling of deleted parents.
- 30-day automatic permanent deletion.
- Attachment cleanup.
- Activity and notification integration.

Test actual API permissions, not only UI visibility.

### Stage 3 — Recurring tasks

This is a particularly important part of the implementation.

Implement RB-023, RB-024, RB-025, RB-027 and RB-022 in the order specified in `plan2.md`.

Use recurring-task templates as a separate concept from ordinary generated task instances.

Implement:

- Recurring templates and hierarchical template structures.
- Unlimited template nesting.
- Recurrence rules compatible with the specification.
- Daily recurrence.
- Monday–Friday recurrence.
- Selected weekdays.
- Monthly recurrence by date.
- Monthly recurrence by Nth weekday.
- Quarterly recurrence.
- Annual recurrence.
- Custom intervals.
- Execution times.
- Start and end conditions.
- Active/inactive state.
- Correct parent/child recurrence behavior.

Pay particular attention to U-020:

At least one node in every recurring template tree must have a recurrence rule.

A parent without its own recurrence may act as a grouping node. Its recurring children must generate their own independent instances and display the appropriate parent link.

### Generation rules

Implement RB-024 and U-012 exactly:

- Sub-monthly recurrence: generate all occurrences within the rolling one-calendar-month window.
- Monthly and longer recurrence: at most one incomplete instance at a time per recurring node.
- A subsequent monthly/quarterly occurrence must not be created until the previous occurrence has been completed (confirmed P-3).
- Overdue incomplete tasks remain visible.
- Tasks more than one month away remain in the recurring templates section until their visibility window.
- Generate instances through server-side background processing.
- Guarantee idempotency.
- Prevent duplicates under retries and concurrent execution.
- Generate instances after template changes and completion, in addition to the scheduled job.

Use the configured company/system timezone:

`Europe/Warsaw`

Do not hard-code UTC, Kyiv, or the developer's local browser time.

Test:

- End-of-month behavior.
- February and leap years.
- Year transitions.
- Daylight-saving transitions.
- Weekly and biweekly scheduling.
- First weekday-of-month rules.
- Concurrent generation.
- Repeated job execution.
- Template modification.
- Manually edited instances.
- Completed instances.
- Incomplete monthly and quarterly instances.

### Template activation

Implement U-014:

Deactivating a template stops future generation and removes future incomplete instances from ordinary task lists, while preserving completed instances and history.

Deactivation of a parent must cascade to its children.

Reactivation generates future instances from the current date, not missed historical occurrences.

### Legacy recurrence migration

RB-022 must be performed only after the new recurring-task system is working.

Before migration:

- Inventory all existing repeating ordinary tasks.
- Preserve all existing instances, statuses, hierarchy, assignments, comments, attachments and activity.
- Prepare a complete migration mapping.
- Execute a dry run.
- Present the migration inventory and dry-run results to the owner for review.

Never silently discard existing recurrence data.

Remove recurrence controls from ordinary task creation/editing only when the replacement mechanism is complete and verified.

### Unified creation flow

Implement RB-027:

- Ordinary task.
- Recurring task.
- Process.

Ordinary task must be selected by default.

Switching types must preserve shared input fields.

If creation starts from the Recurring tasks or Processes section, select the correct type automatically.

After saving, redirect to the newly created object in the appropriate section.

### Stage 4 — Employees and authentication

Implement RB-028 completely.

Create a unified employee form containing:

- Full name.
- Email.
- Position.
- Department.
- Direct manager.
- Access role.

Email is required, normalized, and unique regardless of capitalization or surrounding whitespace.

Implement:

- Employee invitation.
- Single-use invitation tokens.
- 72-hour invitation expiration.
- Initial password setup.
- Email/password login.
- Password recovery by email.
- Protection against excessive unsuccessful login attempts.
- Correct employee status handling.
- Session revocation when an employee is deactivated.
- Preservation of historical tasks, comments and activity.
- Reassignment options for active tasks and recurring templates when deactivating employees.
- Administrator audit history.

Do not implement Google authentication. The approved decision P-5 is email and password only.

SMTP credentials and provider settings must come from the owner.

If they are not available, implement the integration using a safe test mail sink and clearly report that actual email delivery remains blocked.

Do not invent SMTP credentials.

## 6. Existing architecture and code quality

Use the existing application architecture.

Before creating a new:

- Component.
- Service.
- Controller.
- Database table.
- API endpoint.
- Permission system.
- Background job.
- Notification mechanism.

Check whether the repository already contains an equivalent implementation that can be extended.

Avoid unnecessary duplication.

Keep domain logic out of presentation components where the application architecture already separates these responsibilities.

All important authorization must be enforced server-side.

Preserve existing RLS protections and test access using different actual user roles.

Use database transactions for multi-step operations that need atomicity.

Ensure:

- Proper error handling.
- Concurrency safety.
- Database constraints.
- Idempotent background jobs.
- No accidental N+1 queries.
- No loss of attachment relationships.
- No accidental changes to unrelated modules.

All new events must be connected to the existing activity and notification infrastructure.

Do not send notifications where the specification explicitly prohibits them.

## 7. Development and testing process

Work stage by stage.

For each stage:

1. Inspect the existing implementation.
2. Identify exact files and dependencies.
3. Implement the changes.
4. Update or add automated tests.
5. Run relevant tests.
6. Run type checks and linting.
7. Verify database migrations and rollback procedures when applicable.
8. Verify frontend behavior and responsive layouts.
9. Review the actual Git diff.
10. Update the implementation documentation.

Do not remove existing tests to make the build pass.

Do not weaken validation, security, or authorization to make tests pass.

Use actual test data and isolated test fixtures. Never use production data or production credentials.

### Mandatory scenario coverage

Follow every test in section 12 of `task2.md`.

Additionally test:

- Direct API attempts to edit other users' comments.
- Unauthorized task deletion.
- Unauthorized restoration.
- RLS behavior for different roles.
- Recursive hierarchy edge cases.
- Concurrent recurring generation.
- Invitation token reuse.
- Invitation expiration.
- Duplicate normalized emails.
- Employee deactivation with active sessions.
- Background-job retries.
- Storage cleanup consistency.

A feature is not complete just because its code compiles.

## 8. Existing screenshot and historical decisions

The owner has also supplied a screenshot from a previous Claude Code session mentioning:

- `admin_employee_save`.
- A position argument.
- A database migration.
- A D-57 decision in `docs/work-module-decisions.md`.
- Previous local testing against a copy of UAT.
- Missing invitation-related migrations.

Treat this screenshot as historical context, not proof of the current repository or database state.

Inspect the actual `docs/work-module-decisions.md` and verify whether D-57 exists and whether it affects RB-028.

Inspect the real migration files, migration history, stored function definitions and current database state.

Do not assume that a migration has been applied merely because the screenshot says it is safe.

Do not overwrite newer database function definitions.

Do not execute an old migration without independently checking its dependencies and target environment.

9. Git and Repository Safety — Owner-Controlled Git Operations

The owner is fully responsible for all Git branch management and Git workflow operations.

You must NEVER perform Git operations that change Git repository state.

Strictly prohibited Git operations

Never execute:

git checkout

git switch

git branch when creating, deleting, renaming or modifying branches

git stash

git add

git commit

git merge

git rebase

git cherry-pick

git reset

git clean

git push

git pull

git fetch

git tag when creating, deleting or modifying tags

git worktree when creating or removing worktrees

Any command that modifies Git references, the Git index, repository history or branch state.

Do not create branches, switch branches, rename branches, merge branches, commit changes, push changes or create pull requests.

## 10. Progress reporting and autonomous execution

Work autonomously through clearly defined implementation tasks.

Do not stop after creating the audit matrix or another plan. Continue with actual implementation when all required safety gates are satisfied.

Do not ask the owner to approve every harmless code edit.

However, stop and report when an action requires owner input because it involves:

- Unverified database identity.
- Missing or unverified backup.
- Potential irreversible data loss.
- Ambiguous user permissions or role mapping.
- Conflicting employee identities.
- The legacy recurrence migration inventory awaiting owner review.
- Missing SMTP credentials for real email delivery.
- The missing P-6 question if it affects permissions or acceptance.
- Any action that could modify production.

After each completed stage, report:

1. Requirements implemented.
2. Files created or modified.
3. Database changes.
4. Backup and rollback information.
5. Tests executed.
6. Actual test results.
7. Remaining issues.
8. Next stage.

Keep documentation updated so that work can be resumed safely after a context reset or compaction.

Do not report an incomplete stage as complete.

## 11. Production deployment is strictly prohibited

RB-029 describes eventual production rollout.

However, the owner has explicitly stated that production modifications are not authorized yet.

You may:

- Prepare the production deployment checklist.
- Document migrations.
- Prepare environment-variable requirements.
- Prepare the rollback runbook.
- Prepare smoke-test scenarios.
- Document required downtime and deployment dependencies.

You must NOT:

- Connect to the production Supabase project for modifications.
- Run production migrations.
- Change production settings.
- Deploy the new application version to production.
- Run production storage operations.
- Perform production smoke tests that could modify data.

The final production status must always be:

`NOT EXECUTED — PRODUCTION NOT AUTHORIZED`

Only a separate, explicit instruction from the owner may change this restriction.

## 12. Final definition of done

The work is ready for test acceptance only when:

- All applicable RB-015–RB-029 requirements are implemented.
- All U-008–U-020 decisions are addressed.
- P-1 through P-5 are implemented correctly.
- P-6 is explicitly investigated and resolved where necessary.
- Previously accepted RB-001–RB-014 functionality remains intact except for expressly superseded behavior.
- Existing recurring tasks are migrated safely.
- Recurring instances are generated correctly without duplicates.
- All new permission checks are enforced server-side.
- All required tests pass.
- Test database migrations have working rollback procedures.
- A verified restorable test backup exists.
- The exact backup and rollback locations are documented.
- The test environment passes the full acceptance scenarios.
- No unrelated module has been broken.

Provide a final report with:

1. Implemented requirements.
2. Files modified.
3. Database schema and migration changes.
4. Backup location and verification.
5. Rollback location and usage instructions.
6. Tests executed and actual results.
7. Data migration results.
8. Security and authorization verification.
9. Outstanding dependencies and limitations.
10. Test acceptance status.
11. Production status.

Be precise. Distinguish between implemented, tested, accepted and not yet implemented functionality.

---

## START NOW

Begin by verifying the repository root and the Git working tree.

Read `task2.md`, `task.md`, `plan.md` and `plan2.md` completely.

Inspect the project architecture and actual implementation.

Verify the configured Supabase MCP connection and the single authorized TEST project.

Then execute Stage 0 of `plan2.md`.

After the audit and safety gates are complete, continue with implementation in the prescribed stage order. Do not silently skip any requirement.

Your objective is to deliver a fully implemented and thoroughly tested Work module upgrade on the TEST environment, with complete backup and rollback documentation, while preserving all previously accepted functionality and absolutely avoiding production changes.

Begin now.
