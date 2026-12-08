Implementation Plan 2 — Work Module Upgrade (RB-015–RB-029)
Target: Claude Code / OpenAI Codex
Language: English
Source of truth: task2.md (Work module upgrade, stage 2, dated 15 November 2026)
Related project documents: task.md and plan.md in the project working directory
Database access policy: TEST/STAGING Supabase project only. Production access and production mutations are strictly prohibited until the owner gives explicit, separate authorization. 0. Mission, boundaries, and non-negotiable rules
0.1 Mission
Implement all applicable requirements from task2.md:

- RB-015 through RB-029;
- decisions U-008 through U-020;
- the confirmed answers P-1 through P-5 recorded in section 10 of task2.md;
- all applicable regression obligations for previously accepted RB-001 through RB-014 and U-001 through U-007;
- the mandatory audit, migration, backup, rollback, test, and acceptance work described in task2.md.
  This is an upgrade to an existing application. Do not build a parallel Work module, duplicate existing components, replace working behavior without cause, or assume how earlier requirements were implemented. Preserve the behavior accepted under RB-001–RB-014 except where task2.md expressly changes it.
  0.2 Read the project documents before touching the implementation
  At the beginning of the task, locate and read all of the following from the project directory:

1. task2.md — the complete stage-2 technical specification and the primary source of truth for this plan.
2. task.md — the original/previous technical specification and context for the already implemented Work module.
3. plan.md — the previous implementation plan, including decisions, architecture discoveries, completed work, and any known limitations.
4. The repository's current README, architecture notes, database schema/migrations, test instructions, deployment configuration, and environment documentation.
   The user indicated that these files are available in /Users/nazarii/Desktop/Zagotowki/. When running on the user's Mac, start there and verify the actual repository root. Do not assume that the current working directory is the repository root.

If a document is missing, report the exact missing path and continue only with work that can be done safely. Never invent the contents of task.md or plan.md. Reconcile this plan with those documents and the actual code before implementation.
0.3 Requirement precedence
Use this precedence order:

1. The owner's explicit instructions in the current task, especially the TEST-ONLY database restriction.
2. New requirements and explicit overrides in task2.md (RB-015–RB-029 and U-008–U-020).
3. Previously accepted requirements in task.md (RB-001–RB-014 and U-001–U-007), except where explicitly changed by task2.md.
4. Existing code behavior and architecture, provided it does not contradict the requirements above.
   Explicit changes include, but are not limited to:

- RB-022–RB-025 replace the previous rule that repetition should remain unchanged in ordinary tasks (RB-005): recurrence is moved to dedicated recurring-task templates.
- RB-017 replaces the separate Completed view from RB-010 with a session-level “Show closed” switch.
- RB-020 replaces the earlier unspecified deletion policy from RB-011 with exact permissions, cascade, trash, restore, and 30-day retention behavior.
- RB-016 changes the Activity block from RB-013 to collapsed by default, while comments and the new-comment composer remain visible.
- RB-027 extends the create action with Ordinary task / Recurring task / Process type selection.
  Do not reintroduce superseded behavior through shared components, old routes, filters, background jobs, or API defaults.
  0.4 Absolute Supabase and production safety policy
  The user has configured an MCP server in /Users/nazarii/Desktop/Zagotowki/.mcp.json similar to:
  {
  "mcpServers": {
  "supabase": {
  "type": "http",
  "url": "https://mcp.supabase.com/mcp?project_ref=meuzkduxttjcuiynsnaa"
  }
  }
  }
  The user states that this connection is for the test database only. Treat the following project reference as the only allowed Supabase target for this task:

meuzkduxttjcuiynsnaa

Follow these rules without exception:

1. Never mutate production. Do not connect to, inspect for mutation purposes, migrate, seed, delete, update, restore, configure, or deploy to any production Supabase project or production database.
2. Do not infer that a project is test/staging solely from a branch name, environment variable name, or developer assumption. Before the first read that could expose sensitive data, inspect the available Supabase MCP project metadata and verify the project reference and its displayed project identity/environment. It must match the allowlisted reference above and the owner-designated test project.
3. Before every database-changing operation, verify the target reference again. The operation must be scoped to meuzkduxttjcuiynsnaa. If the target is missing, ambiguous, or different, stop.
4. Do not use production credentials, production connection strings, production API keys, production project references, or production deployment targets. Do not search local secrets for production credentials. Do not copy a production .env into the test environment.
5. Do not modify .mcp.json to point to another project. Do not add a production MCP server. Do not switch the MCP connection to production.
6. Do not run commands with implicit or ambiguous targets. Avoid commands that can act on whichever project happens to be linked unless the project reference has been explicitly checked and is passed/selected safely.
7. Do not use broad destructive commands such as remote database reset, project reset, unrestricted table truncation, bulk deletion, or storage-bucket deletion. Any destructive test-data operation requires explicit scope, a verified backup, and an owner-approved test procedure.
8. Supabase MCP permissions are not a reason to skip authorization checks in the application. Implement and test server-side authorization independently.
9. The user has not authorized production changes. RB-029 must therefore be implemented as a test acceptance and production-readiness deliverable, but the production execution step is a hard stop. Do not deploy production, run production migrations, change production SMTP/auth settings, or perform a production smoke test until the user gives explicit written authorization in a later instruction.
10. If any tool, CLI, environment variable, dashboard, or deployment pipeline makes it impossible to prove that the target is the test project, stop before writing. Report the uncertainty; do not guess.
    The production restriction is stricter than the production rollout language in RB-029. The user's explicit instruction controls. A production deployment plan may be prepared, but production execution remains NOT AUTHORIZED.
    0.5 Safe execution principles

- Work in small, reviewable stages in the order in section 3.
- Inspect before changing. Trace UI → API/server action → authorization → database → background jobs → notifications → audit/activity.
- Prefer extending existing models, services, components, policies, and event infrastructure over introducing duplicates.
- Do not remove or rewrite existing data until dependencies and migration effects are understood.
- Any schema/data migration must have a verified pre-change backup and an explicit rollback path.
- Do not report an item as complete unless its acceptance criteria and relevant tests have actually passed.
- Do not silently resolve ambiguity involving data loss, authorization, identity, or employee access. Stop and ask the owner.
- Do not expose credentials, invitation tokens, password-reset tokens, database URLs, or personal employee data in logs, test output, commits, or this plan.

1. Required deliverables
   Create or update the following deliverables in the repository, adapting names only when an existing project convention requires it:
1. Audit matrix covering every RB-015–RB-029 requirement:
   - requirement ID and exact requirement;
   - current implementation and evidence (routes, components, API handlers, tables, policies, jobs, tests);
   - gap / required change;
   - files and database objects likely to change;
   - dependencies and risks;
   - authorization impact;
   - test cases;
   - status and acceptance evidence.
1. Previous-stage compatibility matrix for RB-001–RB-014, identifying existing behavior that must remain unchanged and explicit superseded behavior.
1. Employee/access audit describing the current employee creation, invitation, login, password reset, role assignment, deactivation, and session-revocation flows.
1. Role/permission matrix mapping actual current roles and permission sources to the new requirements. Do not invent role names or silently merge roles.
1. Recurring-task migration inventory listing every existing repeating ordinary task that would be migrated, its recurrence definition, assignee, hierarchy, existing instances, statuses, comments, attachments, and activity history.
1. Existing-user data-quality report listing missing/invalid/duplicate normalized email addresses, missing managers, missing roles, deactivated-user inconsistencies, and records that need owner decisions. Do not modify these records during the audit.
1. Database backup of the allowed test project, plus a manifest and verification report (details in section 2).
1. Rollback package with one rollback script or procedure per migration, a full restore procedure, and a README identifying exact paths and commands (details in section 2).
1. Implementation and test reports for every stage.
1. Test acceptance report containing all mandatory scenarios from task2.md section 12 and regression coverage from the previous specification.
1. Production deployment readiness document for RB-029, explicitly marked NOT EXECUTED — PRODUCTION NOT AUTHORIZED until the owner separately approves it.
   Suggested documentation locations, unless the repository already has an established equivalent:
   <repository-root>/docs/implementation/plan2-audit-matrix.md
   <repository-root>/docs/implementation/plan2-test-acceptance.md
   <repository-root>/docs/implementation/plan2-production-readiness.md
   <repository-root>/supabase/rollback/plan2/README.md
   <repository-root>/supabase/rollback/plan2/<migration-id>\_rollback.sql
   <repository-root>/backups/test/plan2/<UTC-timestamp>/
   If the repository does not use Supabase CLI migrations, preserve its actual migration mechanism. Keep the rollback documentation at an equally obvious, version-controlled location and document the exact paths in the final report.
1. Database backup, migration safety, and rollback — mandatory gate
   No schema or data mutation may begin until this section's preconditions are satisfied.
   2.1 Verify the test target
1. Read .mcp.json without printing credentials or other secrets.
1. Confirm that the Supabase MCP endpoint is configured for project reference meuzkduxttjcuiynsnaa.
1. Use the available MCP project-information/read-only tools to inspect project metadata. Confirm that the project corresponds to the owner's test environment.
1. Record only non-secret verification details in the backup manifest: project reference, project display name, environment designation, timestamp, and tool/version information.
1. If the metadata does not establish that this is the designated test project, stop. Do not perform database reads that are unnecessary for identifying the target and do not write anything.
   2.2 Create a pre-change test backup
   Before the first migration or data modification:
1. Determine the actual database platform, schema, migration system, available Supabase backup features, database version, and storage configuration.
1. Choose a backup method supported by the actual project and verify its completeness. Do not assume an MCP read tool is a database backup tool.
1. Produce a restorable database backup. For a Supabase-hosted PostgreSQL database, use an owner-authorized and supported backup/export path (for example, a verified provider backup or a PostgreSQL custom-format dump) after checking the current CLI/tool version and project documentation. Do not use a command with an implicit remote target.
1. Back up all data and schemas needed to restore the application, including relevant application tables, auth-related records where the platform and permissions allow, migration metadata, and database objects. Explicitly document any system-managed schema that is not included and the corresponding recovery method.
1. Back up files in Supabase Storage or the application's actual attachment store separately. A database dump alone is not sufficient if file bytes live in object storage. Preserve bucket names, object paths, metadata, and a manifest mapping database attachment records to archived files.
1. Record database migration/version state, critical table row counts, storage object count/bytes, and checksums. Do not include secrets or raw invitation/reset tokens in the manifest.
1. Ensure the archive is outside public web roots, is access-controlled, and is not committed to Git. Add the backup directory to .gitignore if necessary. The owner must be able to locate it locally.
1. Verify archive integrity and perform a restore test in an isolated disposable test environment or another owner-approved safe target. Do not validate restore by overwriting the live test project unless explicitly approved.
1. If a restorable backup cannot be created or tested, stop before migrations and report the blocker.
   2.3 Required backup location
   Use this location unless the repository already has a documented, secure backup convention:
   <repository-root>/backups/test/plan2/<YYYYMMDD-HHMMSS-UTC>/
   database.dump # or provider-supported restorable backup
   storage/ # archived attachment objects, if applicable
   manifest.json # target, timestamp, versions, coverage, checksums
   restore-verification.md # what was restored and validation results
   The exact timestamped directory used must be printed in the final handoff. The directory must remain local/secure and Git-ignored. Do not upload backup files to the repository or expose them through the app.
   2.4 Migration and rollback pairing
   For every schema or data migration:

- Give it a stable, ordered migration ID.
- Document the purpose, affected tables/columns/indexes/RLS policies/functions/triggers/jobs, data transformations, compatibility window, and expected lock/downtime impact.
- Add a matching rollback SQL/procedure under:
  <repository-root>/supabase/rollback/plan2/<migration-id>\_rollback.sql
- Add a migration-specific README section stating prerequisites, exact test-only target verification, execution procedure, post-checks, rollback procedure, and known limitations.
- Prefer additive/expand-and-contract changes. Avoid irreversible drops or lossy transformations during the implementation stages.
- For data transformations, make rollback restore original values from a preserved mapping/snapshot or prove that the transformation is reversible. A comment saying “restore from backup” is not a sufficient per-migration rollback plan.
- Make migrations safe to inspect and, where appropriate, idempotent. Do not automatically rerun a migration that may have partially committed; inspect migration state first.
- Test forward migration and rollback on a disposable copy of the test data before applying to the shared test project.
- After rollback testing, verify schema state, row counts, foreign keys, RLS policies, and critical application flows.
  If the repository's migration system is not Supabase CLI, put the matching rollback files in that system's established rollback directory and update supabase/rollback/plan2/README.md to point to the real location. Do not introduce a second competing migration mechanism.
  2.5 Full database restore procedure
  Document a separate full-restore process in supabase/rollback/plan2/README.md:

1. Confirm the project reference is exactly meuzkduxttjcuiynsnaa and the project is the designated test environment.
2. Stop application writes and pause scheduled jobs/queues that can mutate the affected data.
3. Create a fresh backup of the current test state before restoring the older snapshot.
4. Verify the selected backup timestamp and checksums.
5. Restore database objects/data using the provider-supported procedure documented for the actual project.
6. Restore attachment files and validate object paths and metadata.
7. Re-enable jobs and application writes only after database and storage validation succeeds.
8. Run smoke tests for login, task lists, task detail, comments, attachments, notifications, recurring generation, and employee access.
9. Record the restore operator, timestamp, source backup, target project reference, actions, and results.
   A full restore is destructive to the current test state and must be treated as a deliberate recovery operation, not as a routine migration rollback. Do not run it without explicit owner approval for that restore. Never adapt these instructions to production.
   2.6 Rollback usage must be obvious
   The rollback README must contain:

- the exact directory path;
- a table mapping each migration ID to its rollback file;
- what each rollback reverses and what it cannot reverse;
- exact, copyable commands for the repository's real migration tool, with the test project explicitly selected;
- preflight checks and expected output;
- post-rollback validation commands/tests;
- a separate full-backup restore procedure;
- a prominent warning that these instructions are test-only and must not be run against production.
  Do not put fabricated CLI commands in the README. Inspect the installed CLI/version and use the actual supported syntax. If the operation cannot be made safe with a generic command, document the manual provider-dashboard steps and exact project identity checks instead.

3. Implementation sequence and stage gates
   Follow the task2.md sequence, with the additional mandatory backup/security gates above.
   Stage Scope Required exit gate
   0 Repository, data, access, and feature audit Audit matrix completed; test project verified; backup and rollback foundation ready; unresolved data/permission ambiguities reported
   1 RB-015, RB-016, RB-017, RB-018, RB-019, RB-021, RB-026 All quick-improvement tests and relevant regression tests pass
   2 RB-020 deletion, trash, restore, retention Cascade, permissions, restore, and purge tests pass; file retention verified
   3A RB-023 recurring templates and hierarchy Template CRUD, recurrence rule validation, hierarchy constraints, and permissions pass
   3B RB-024 generation and RB-025 activation Idempotency, time-zone, window, deactivation, and edge-date tests pass
   3C RB-027 create-type selector and RB-022 migration/removal of ordinary recurrence New creation flow passes; legacy recurrence inventory approved; dry-run and migration preserve data
   4 RB-028 employee management and email/password access Invitation, password setup/reset, duplicate email, deactivation, and access-control tests pass; SMTP configuration supplied and verified in test
   5 Full regression and test-server acceptance All task2.md mandatory scenarios and applicable previous-stage scenarios pass on test
   6 RB-029 production readiness Prepare runbook only. Stop before production execution until explicit owner authorization.

Do not begin a later data-sensitive stage while a prerequisite from an earlier stage is unresolved. A stage is not complete merely because code compiles. 4. Stage 0 — repository and existing-system audit
4.1 Repository reconnaissance
Inspect and document:

- frontend framework, routing, state management, UI component conventions, responsive breakpoints, and current design system;
- backend framework, API/server-action structure, authorization middleware, background workers, event bus, notification service, and email service;
- database schema, foreign keys, indexes, triggers, views, stored procedures, RLS policies, and migration history;
- current Work module routes, list modes, task tree rendering, task detail, process module, create flows, and employee/admin screens;
- existing task statuses, priorities, assignee validation, parent-progress calculation, deadline notification logic, and archived/closed filtering;
- current comment/thread model, attachment lifecycle, activity log, and notification deep links;
- existing repeat/recurrence fields, generation jobs, generated task relationships, and how already-generated instances are identified;
- auth provider and identity model, email normalization, password policy, session persistence/revocation, employee roles, direct manager relationships, and SMTP configuration;
- test framework, fixtures, staging/test deployment procedure, scheduler setup, and observability.
  Use code searches and actual runtime/database metadata where safe. Do not infer schema from UI types alone. Do not modify records during the audit.
  4.2 Feature audit matrix
  For each requirement RB-015–RB-029, record:

Requirement | Existing behavior | Evidence (file/function/table/policy/job) | Gap | Proposed change | Dependencies | Risks | Tests | Status

For previous RB-001–RB-014, record which implementation is accepted and must be preserved. Mark the five explicit supersession areas listed in section 0.3.
4.3 Role audit and the missing P-6 reference
task2.md section 11 refers to a role list “P-6”, and section 14 says P-1–P-6 must be closed, but the supplied section 10 table contains only P-1 through P-5. Do not invent the missing P-6 question or its answer.

During Stage 0:

1. Extract all roles actually present in the application and database.
2. Identify role IDs/slugs, display names, permission inheritance, department/team scopes, and existing user assignments.
3. Map at minimum the specification's named concepts: task author, Director, Administrator, ordinary employee, and any actual additional roles.
4. Report whether “Director” and “Administrator” map cleanly to existing roles.
5. Identify any action whose authorization cannot be determined from task2.md and existing approved rules.
6. Keep current behavior until the owner resolves any materially ambiguous role mapping. Do not grant elevated permissions to make a test pass.
   P-1 through P-5 are answered in task2.md and must be treated as confirmed:

- P-1: remove the separate Completed view.
- P-2: Backlog tasks remain visible in active lists.
- P-3: for monthly/quarterly tasks, if the previous occurrence remains incomplete, do not create the next one; the next occurrence appears only after completion.
- P-4: use the system-configured time zone, currently Warsaw (Europe/Warsaw), rather than hard-coding Kyiv or another zone.
- P-5: sign-in is email + password only; SMTP credentials/provider details will be supplied by the owner. Do not add Google sign-in.
  If task.md or plan.md identifies another explicit approved resolution, document the discrepancy and use the precedence rule in section 0.3. Ask only when the discrepancy changes data safety, access rights, or an externally visible business rule.
  4.4 Employee and authentication audit
  Before RB-028 implementation, write a concise current-state process map covering:
- how an employee is created today;
- how an auth identity is provisioned and linked to an employee record;
- how first-time access/password setup works;
- how login and password recovery work;
- how role and manager are assigned;
- how an employee is disabled and sessions are revoked;
- how assigned tasks and recurring templates are handled after departure;
- what is missing, duplicated, insecure, or dependent on manual operations.
  Do not change any employee record during this audit. Deliver the discrepancy list for owner review before bulk data cleanup.
  4.5 Recurrence migration inventory
  Identify every existing ordinary task with recurrence configuration, including legacy configuration that may be stored outside the main task row. For each record capture:
- stable task ID and title;
- parent/child relationships and depth;
- recurrence rule, time, time zone, start/end conditions;
- assignee, creator, status, priority, description, deadline;
- generated instances and scheduled dates;
- comments, activity, checklist items, and attachments;
- whether an instance was manually edited or completed;
- mapping proposal to a new recurring template and whether the old task itself is a template or an instance.
  Export the inventory to a human-readable CSV/Markdown report and show the exact proposed migration set to the owner before data migration. No recurrence data may be discarded, normalized destructively, or silently reinterpreted.

5. Stage 1 — task detail, list UX, filters, and Backlog
   5.1 RB-015 — editable checklists
   Required behavior

- Add checklist items to an already-created task.
- Edit an item's text inline; save on Enter or blur; cancel on Escape.
- Delete checklist items.
- Reorder items by drag-and-drop or accessible up/down controls.
- Preserve completion toggling.
- Log add, edit, delete, and reorder actions in the existing RB-013 activity history.
- Use the same edit permission as task editing, enforced by the server.
- Checklist completion must not affect task progress, which continues to be based on subtasks under RB-010.
  Implementation steps

1. Reuse the existing checklist model and UI, if one exists. Do not create a second checklist implementation.
2. Inspect whether ordering is represented by a position/order field. Add one only if necessary; use deterministic ordering and stable tie-breaking.
3. Add server endpoints/actions for create, update text, delete, toggle completion (if not already available), and reorder.
4. Validate that every checklist item belongs to the requested task and that the caller can edit that task.
5. Make reorder atomic and scoped to a single task. Prevent item movement across tasks unless existing product rules explicitly support it.
6. Record structured activity events with actor, timestamp, task ID, item ID, old/new text where appropriate, and old/new order. Avoid logging sensitive attachment contents or secrets.
7. Handle optimistic UI updates safely: reconcile on server response and restore prior state on failure.
8. Support keyboard interaction and accessible labels in addition to pointer drag-and-drop.
   Tests

- Add, edit, cancel, delete, complete/uncomplete, reorder, and reload persistence.
- Enter commits; Escape restores original text; blur commits once (no duplicate activity event).
- Unauthorized users cannot mutate checklist data via API.
- Checklist changes do not alter parent progress or task completion eligibility.
  5.2 RB-016 / U-008 — Activity collapsed by default
  Required behavior
- Activity is collapsed when task detail opens.
- Header displays the event count, e.g. Activity (12), and an expand/collapse indicator.
- Expand/collapse should not cause a harsh layout jump; use a measured/animated transition appropriate to the existing UI framework.
- Comments and the new-comment composer remain visible even while Activity is collapsed.
- Activity event recording itself is unchanged.
  Implementation steps

1. Separate the activity timeline component from the comments area if they are currently coupled.
2. Keep comments and comment composer outside the collapsible activity container.
3. Calculate the count using the same visibility/access rules as the displayed activity list. Avoid counting events the viewer cannot load.
4. Default to collapsed on opening a task. Do not persist an expanded state across sessions unless an existing approved pattern requires it.
5. Preserve all historical event rendering and pagination/loading behavior.
   Tests

- Opening any task shows Activity collapsed, with the correct count.
- Comments and composer remain visible.
- One click opens and one click closes the complete history.
- No events are lost or duplicated; event count updates after new events.
  5.3 RB-021 / U-009 — edit and delete comments
  Permission rules
- Only the comment author can edit.
- The comment author, Director, or Administrator can delete.
- The server must enforce the rules, regardless of whether the UI hides a menu item.
  Required behavior
- Add a ⋯ menu to each comment with Edit and Delete actions according to permissions.
- Mark edited comments with (edited) and the modification time.
- Require confirmation before deletion.
- If a comment has replies, preserve the replies and show a Comment deleted placeholder at the original location.
- Record edits and deletions in task activity (action type, actor, time).
- Editing a comment must not send another comment notification.
- A notification that links to a deleted comment must still open the task and show a safe deleted-comment state rather than an error.
  Implementation steps

1. Inspect comment/thread relationships and existing notification payloads/deep links.
2. Implement update and delete server actions with authoritative ownership/role checks.
3. Preserve thread integrity. Prefer a tombstone/soft-delete representation for comments so replies and foreign keys remain valid. If there are no replies, physical deletion may be considered only if it is consistent with existing retention/audit policy; otherwise use the same tombstone model.
4. Store edit timestamp and editor metadata. Keep original author identity stable.
5. On delete with replies, clear or suppress the comment body and display a fixed tombstone. Do not cascade-delete replies.
6. Add confirmation UI with clear wording.
7. Suppress notification creation on comment edit. Do not replay the original notification event.
8. Make comment notification navigation resilient when the target comment is deleted but the parent task remains.
9. Record events through the existing activity mechanism, not a parallel log.
   Tests

- Author can edit and delete their own comment.
- A different ordinary user cannot edit or delete it, including direct API calls.
- Director/Administrator can delete another user's comment but cannot edit it unless they are its author.
- Replies remain visible after parent-comment deletion.
- Edited comment shows (edited) and time; no new comment notification is generated.
- Deleted-comment notification opens the task safely.
  5.4 RB-017 — “Show closed” switch; remove Completed view
  Confirmed P-1: remove the separate Completed view from navigation.

Required behavior

- Add a Show closed checkbox/toggle next to task-list filters.
- Default is OFF after each new login/session.
- When OFF, closed tasks are hidden in every list mode: My, Teams, Relevant to me, and All.
- When ON, closed tasks appear in their normal hierarchy positions, visually muted.
- The toggle works with all filters and the RB-004/U-004 minimum-parent-chain hierarchy behavior.
- Remember state only within the current user's active session. Reset it on a new login/session.
- Keep RB-010 progress rules unchanged: hidden closed subtasks still count in progress.
  Implementation steps

1. Identify the canonical definition of “closed” from the existing task status model. Do not infer that every inactive status is closed.
2. Remove the old Completed navigation entry/route affordance while preserving any required internal route compatibility only if it does not expose a separate user-facing view.
3. Apply the toggle consistently at the canonical query/service layer so all four modes behave identically.
4. Keep the toggle in session-scoped client/server state. Do not persist it as a long-term user preference or database setting.
5. Ensure filtering and hierarchy projection are composed correctly: determine eligible matching tasks, then add the minimum necessary ancestor chain under U-004 without duplicating nodes or accidentally exposing unrelated descendants.
6. Render closed rows muted without making them inaccessible or confusing their status.
7. Ensure parent progress is computed independently from list visibility.
   Tests

- Toggle defaults OFF after login and resets after a new session.
- Closed tasks are absent from all four modes when OFF.
- When ON, closed tasks appear in their correct tree positions.
- Works with search, status/priority filters, and U-004 parent-chain rules.
- No duplicated/lost tasks in flattened/tree results.
- Closed subtasks remain part of progress calculations while hidden.
  5.5 RB-018 — multi-select status and priority filters
  Required behavior
- Status and Priority filters each support multiple selected values using checkboxes.
- OR logic within one filter; AND logic between filter groups.
- Example: (status = In Progress OR Under Review) AND (priority = High OR Critical).
- Filter button shows selected count, e.g. Status (2).
- Add clear-one-filter and clear-all-filters actions.
- Backlog must be a selectable status.
- Preserve U-004 hierarchy logic and avoid duplicate/missing tasks.
  Implementation steps

1. Standardize the filter model as sets/arrays of stable status and priority IDs, not display strings.
2. Apply filter logic in the shared task query layer so counts and results use the same predicates.
3. Compose the filters as OR within status, OR within priority, AND across filter types and all other active filters.
4. Apply closed-task visibility separately but consistently with the Show closed switch.
5. Build the minimum ancestor chain after applying base eligibility rules, preserving stable task identity and tree relationships.
6. Include Backlog in the ordinary-task status options. Exclude it from recurring templates.
7. Add efficient indexes only after examining query plans and actual table size.
   Tests

- Two statuses plus two priorities return exactly matching tasks.
- Empty selection means no restriction for that filter.
- Clear-one and clear-all reset the correct values.
- Button counts reflect selected values.
- Backlog can be selected.
- Parent chains are correct and each task appears once.
- Results and counters agree across all modes.
  5.6 RB-019 — align mode counters
  Required behavior
- Counters for My tasks, Relevant to me, and All tasks stay aligned in selected and unselected tab states.
- Switching modes must not change tab widths or shift neighboring controls.
- Test one-, two-, and three-digit values and narrow screens.
- Values must match the actual mode's task count while applying closed visibility and including generated recurring instances as defined by RB-024.
  Implementation steps

1. Inspect current tab markup, font metrics, spacing, and responsive layout.
2. Reserve a stable counter area/minimum width or use a consistent grid/flex layout; do not solve by hardcoding a width that breaks localization or narrow screens.
3. Use identical alignment rules for selected and unselected tabs.
4. Define whether counters include all matching tasks or only visible rows and make the count match the product's list semantics consistently. Respect active filters and Show closed state.
5. Reuse the canonical task query/count service rather than calculating a different client-side count.
   Tests

- One-, two-, and three-digit counters remain aligned.
- Selected/unselected states have identical geometry.
- No horizontal shift on switching modes.
- Narrow-screen layout remains usable.
- Counter value matches rows returned, including generated recurring tasks and excluding closed tasks when Show closed is OFF.
  5.7 RB-026 / U-016 — Backlog status
  Required behavior
- Add Backlog as the first status for ordinary tasks, before New or its existing equivalent.
- Due date and assignee are optional in Backlog.
- Backlog tasks are not overdue and do not generate deadline notifications.
- Backlog is an unfinished status: it counts as incomplete in parent progress and blocks parent completion under U-003.
- Backlog appears in active task lists and filters (confirmed P-2).
- Backlog is unavailable for recurring templates and generated recurring-task states.
  Implementation steps

1. Add Backlog to the canonical status catalogue/enum and status ordering.
2. Update create/edit validation so Backlog can be saved without assignee or due date. Do not weaken those requirements for other statuses.
3. Update task detail, list, filters, status selectors, analytics/counters, and any status-transition logic to support it.
4. Update overdue and deadline-notification services to exclude Backlog, including queued jobs created before a status transition.
5. Update parent completion checks so Backlog is treated as incomplete. Keep the existing recursive progress model intact.
6. Explicitly prohibit Backlog in recurring-template creation/edit APIs and server-side validation.
7. Define valid transitions from Backlog to ordinary active statuses; preserve audit history for status changes.
   Tests

- Create and save a Backlog task without assignee or due date.
- Backlog appears in active lists and status filters.
- Backlog does not appear overdue and does not produce deadline reminders.
- Backlog subtask prevents its parent from being closed.
- A Backlog recurring template is rejected by both UI and API.

6. Stage 2 — task deletion, trash, restore, and retention (RB-020)
   6.1 Authorization (U-010, U-011)
   A task may be deleted only by:

- its author/creator;
- a user with the Director role;
- a user with the Administrator role.
  The permission is evaluated against the root task selected for deletion. Descendants created by other authors are still included in the cascade once deletion of the root is authorized. Other users must not see the delete action, and direct API requests must be denied.

Trash visibility and restore permissions:

- task author sees tasks deleted by that author;
- Director and Administrator see all deleted tasks;
- restore is allowed to the same authorized categories, with server-side checks.
  Do not infer that a manager, assignee, or parent-task author has delete rights unless the existing approved role rules explicitly grant them.
  6.2 Soft-delete model and cascade
  Required behavior
- Deleting a task soft-deletes it and every descendant at every depth.
- Confirmation displays the exact descendant count, for example: This will delete the task and 7 subtasks. They can be restored within 30 days.
- Soft-deleted tasks disappear from task lists, search, counters, notifications, and parent progress.
- Preserve task rows and associated comments, checklist items, attachments, and activity while the task is in trash.
- Save who deleted the root and when. Retention deadline is 30 days.
- Notify assignees of deleted tasks.
- Notifications linking to deleted tasks show a safe Task deleted message instead of an error.
- Deleting a recurring template removes its future incomplete generated instances from task lists, while completed instances remain.
  Implementation steps

1. Inspect task self-referencing hierarchy and current foreign-key deletion behavior. Eliminate any accidental physical cascade that would destroy child data.
2. Use a deletion-operation/batch identifier so every task in one cascade can be restored as a unit. Record root task, actor, timestamp, and retention deadline.
3. Store soft-delete metadata on each affected task or in a dedicated deletion-operation table, as best fits the existing model.
4. Compute descendants using a safe recursive query/CTE or existing hierarchy service, with cycle protection and depth-independent behavior.
5. Count descendants server-side inside the same consistent snapshot/transaction used for deletion. Never trust a client-provided count.
6. Perform cascade metadata updates transactionally. Record a single root operation and appropriate per-task audit details without creating misleading duplicate user-facing events.
7. Exclude deleted rows consistently from every query, list mode, search endpoint, count, notification target, recurring generator, and parent-progress calculation. Centralize the predicate where possible.
8. Preserve attachments while in trash. Do not delete object bytes during soft delete.
9. Notify relevant assignees in accordance with the existing notification service. Avoid duplicate notifications on retries.
10. Make notification deep links resilient to deleted tasks.
11. For a recurring template, separately mark its future incomplete generated instances as cancelled/hidden with a reason tied to the template deletion operation. Do not delete completed instances or their history.
    6.3 Trash UI
    Add a Deleted tasks / Trash page in Settings or the admin area, consistent with existing navigation and role rules.

Show at least:

- task title;
- deleting user;
- deletion date/time;
- remaining days until permanent deletion;
- hierarchy/context where useful;
- Restore action where the viewer has permission.
  Apply the visibility rules from section 6.1 on the server. Client-side filtering is not an authorization boundary.
  6.4 Restore semantics
  Required behavior
- Restore the deleted root and all descendants included in the same deletion operation.
- Restore the original hierarchy and parent positions where the original parent is available.
- If the original parent is still deleted or no longer exists, restore the task as a root task.
- Restore comments, checklist items, attachments, and activity without losing identifiers or references.
- Never restore records deleted by a different deletion operation merely because they share a parent ID.
  Implementation steps

1. Validate restore permission server-side.
2. Validate that the deletion operation is still within its 30-day recovery window.
3. Restore by deletion-operation ID, not by an unrestricted parent/descendant query.
4. Restore the original parent link only if the parent is active and structurally valid; otherwise set the restored root's parent to null and preserve descendant relationships beneath it.
5. Handle name/position conflicts deterministically without silently overwriting another active task.
6. Record actor, timestamp, and number of restored subtasks in activity/admin history.
7. Recalculate parent progress and relevant counters after restore.
8. Re-evaluate scheduled notifications and recurring state only according to the current valid business rules; do not replay obsolete notifications.
   6.5 Permanent deletion after 30 days
   Create a server-side scheduled cleanup job that:

- selects deletion operations whose retention period has expired;
- rechecks that the records are still soft-deleted and belong to that operation;
- permanently deletes task-related files/objects and then dependent data in a safe order;
- preserves any legally/product-required audit record of the deletion operation without retaining content that policy says must be erased;
- is idempotent and safe to retry;
- processes bounded batches and records failures for retry;
- does not remove completed recurring instances retained under RB-020;
- never deletes active/restored tasks.
  Do not run a one-off purge against live test data merely to demonstrate the job. Use isolated fixtures or explicitly dated test records.
  6.6 RB-020 tests
- Unauthorized employee neither sees Delete nor succeeds through the API.
- Author, Director, and Administrator can delete within their defined scope.
- Deleting a root with three hierarchy levels shows the exact descendant count and soft-deletes all descendants.
- The tree disappears from all lists, search, counters, notifications, and progress.
- Restore returns the complete tree, comments, checklist, history, and attachments.
- Restore with a still-deleted/missing parent produces a root task.
- A record older than 30 days is permanently purged with its files by the scheduled job.
- A record within 30 days remains recoverable.
- Re-running deletion, restore, or purge jobs does not duplicate events or corrupt data.
- Deleting a recurring template hides future incomplete instances but retains completed instances and their history.

7. Stage 3 — recurring-task templates, generation, activation, and creation flow
   7.1 Domain model and terminology
   Recurrence is no longer configured on ordinary tasks. Implement two distinct concepts:

- Recurring template: a managed template in the dedicated Recurring tasks section, containing recurrence rules and template hierarchy.
- Generated instance: a normal task created from a template for one scheduled date. It appears in ordinary task lists and can be edited/completed independently.
  A generated instance must retain a stable reference to its source template and its scheduled occurrence date/time. A generated task is not itself a recurring template.

Do not duplicate task form fields, checklist controls, assignee pickers, attachment components, or hierarchy components. Reuse the existing ordinary-task form and shared components where appropriate.
7.2 RB-023 — Recurring tasks section and template editor
Required behavior

- Add Recurring tasks to the sidebar alongside Processes and Tasks.
- Display templates in a hierarchical expand/collapse list, supporting unlimited nesting and parent changes, consistent with ordinary task hierarchy behavior (RB-004/RB-008).
- Columns: title, concise recurrence description, assignee, next occurrence, Active/Inactive status.
- Template form reuses ordinary task fields and adds a Recurrence field.
- Support recurrence rules at least as capable as the following Google Calendar patterns:
  - daily;
  - weekdays Monday–Friday;
  - weekly on selected weekdays;
  - monthly on a selected date;
  - monthly on the Nth weekday (e.g. first Monday);
  - quarterly (every three months);
  - yearly;
  - arbitrary interval;
  - execution time;
  - start date;
  - end condition: never, end date, or number of occurrences.
- A recurrence must exist on at least one node in each template tree. A tree with no recurrence anywhere cannot be saved (U-020).
- A non-repeating parent can act as a grouping node and may have no deadline; it must not generate its own instance.
- A child with its own recurrence generates independently.
- A non-repeating child under a repeating parent is copied into each generated parent instance as an ordinary subtask.
- Backlog is not a valid template status.
  Implementation steps

1. Design the smallest schema extension that represents template trees, recurrence rules, active state, and generated-instance mapping without conflating templates with ordinary tasks.
2. Use stable IDs and foreign keys. Preserve source-template/occurrence identity on instances.
3. Store recurrence rule data in a validated, versioned representation. Prefer an established recurrence library or standards-compatible rule format if the stack supports it; do not hand-roll fragile date arithmetic without a strong reason.
4. Separate recurrence rule parsing, next-occurrence calculation, template validation, generation, and UI formatting into reusable domain services.
5. Implement the supported recurrence patterns and reject unsupported/invalid combinations with specific validation messages.
6. Validate hierarchy rules on the server:
   - at least one node in the full tree has a recurrence;
   - a parent with no recurrence is a grouping node and does not generate an instance;
   - independently recurring children generate independently;
   - non-recurring children beneath a recurring parent are copied into that parent's instances;
   - Backlog is forbidden at every template node.
7. Support unlimited depth in the same way as ordinary task trees, with cycle prevention and server-side parent-change validation.
8. In the list, show each template's next scheduled occurrence based on its rule, system time zone, active state, and end condition.
9. Format the rule into a concise human-readable label, e.g. Every weekday at 11:00 or First Monday of each month.
10. Ensure permissions for template create/edit/reparent/deactivate align with the existing task/process permission architecture. Do not invent broader rights.
    Important example from task2.md

Template tree:

- Conduct one-to-one meetings with employees — no recurrence, no deadline (grouping node).
  - Conduct one-to-one with Arthur — quarterly, own date.
  - Conduct one-to-one with Maria — quarterly, a different date.
    Only the two child instances should appear in ordinary task lists, each with a link/label to the grouping template such as ↑ Conduct one-to-one meetings with employees. The grouping parent itself must not create an ordinary task instance.
    7.3 RB-024 / U-012 / P-3 — automatic instance generation
    Time zone

Use the system-configured time zone. The current setting is Warsaw: Europe/Warsaw. Do not hard-code Kyiv, UTC, the developer workstation time zone, or a browser-local time zone. Store timestamps in the project's canonical format (normally UTC) while evaluating recurrence dates in the configured company/system time zone.

Generation window

- For recurrence periods shorter than one calendar month (daily, weekdays, weekly, every two weeks, and other sub-month frequencies), generate every occurrence whose local scheduled date is within the rolling interval from today through one calendar month ahead.
- For frequencies of one month or longer (monthly, quarterly, yearly), keep no more than one incomplete generated instance per recurring template node at a time. Generate an instance when it falls within the one-calendar-month visibility window.
- Confirmed P-3: for monthly/quarterly tasks, if the prior occurrence is still incomplete, do not create the next occurrence. The next occurrence is created only after the prior occurrence is completed, and only when the next date is within the generation window.
- If the next occurrence is more than one calendar month away, it remains visible only in the Recurring tasks section, not in ordinary task lists.
- An overdue incomplete instance remains in ordinary lists and is not automatically deleted.
  Generated task behavior
- Generated instances are ordinary tasks and follow normal list modes: My, Teams, Relevant to me, All.
- Mark with a recurrence icon (↻).
- If generated from a child template, show a link/label to the grouping parent template where applicable.
- Copy title, description, assignee, priority, checklist, and attachments as required by the specification. Use a safe, well-defined snapshot/copy strategy; do not make all instances share mutable checklist/attachment records accidentally.
- Set the deadline from the scheduled occurrence date plus the time specified by the recurrence rule.
- Instances can be edited and completed like ordinary tasks. Editing an instance must never modify its source template.
- Changes to template fields/rule apply only to future, incomplete instances that have not been manually edited. Completed and manually edited instances remain unchanged (U-013).
- The server generates instances at least daily, immediately after template create/update, and immediately after an instance is completed.
- Generation must be idempotent: (template-node ID, scheduled occurrence) is unique.
- Write an instance activity event equivalent to Automatically created from recurring task.
- Do not send an assignment notification for each automatically generated instance.
  Implementation steps

1. Create a domain service that calculates intended occurrence dates for a template node using the configured time zone.
2. Use calendar arithmetic, not fixed 30-day durations, for the one-calendar-month window.
3. Define inclusive/exclusive boundaries explicitly and use them consistently in queries and tests.
4. Add a unique database constraint/index for the template-node and scheduled-occurrence identity. Store a normalized occurrence key in the system time zone or a canonical UTC instant paired with the zone/rule version so DST changes cannot create duplicate logical occurrences.
5. Run generation inside a transaction with locking (e.g. row/advisory lock appropriate to the database) to prevent concurrent workers from producing duplicates.
6. On each run, check template active state, end condition, deleted state, prior incomplete occurrence, and existing instance mapping before insert.
7. For sub-month frequencies, materialize all occurrences in the one-month window. For monthly-or-longer frequencies, enforce the single-incomplete-instance rule.
8. For a grouping-only template node, do not create a standalone task. Recurring descendants are processed independently.
9. Copy non-recurring descendants under a repeating node into the generated instance tree while preserving their internal parent-child structure.
10. Copy checklist/attachment data according to the required instance snapshot semantics. Avoid shared mutable rows between a template and generated instances.
11. Set source-template and occurrence fields before commit; ensure normal task services can distinguish generated instances from unrelated ordinary tasks.
12. Update template edits so only future, incomplete, not-manually-edited instances are refreshed. Track whether an instance was manually edited; do not rely only on comparing field values.
13. On completion, trigger generation again so the next monthly/quarterly/yearly instance can be created when eligible.
14. Keep late incomplete instances visible and overdue under ordinary task rules, except where a generated task's source template has been deactivated/deleted under RB-025/RB-020.
15. Suppress the per-instance assignment notification but retain the required activity event and any non-spam system audit.
16. Make job retries safe and observable. Log run ID, templates processed, instances created/skipped, duplicate conflicts, and errors without exposing secrets.
    Recurrence examples that must work exactly
    Template Rule Expected ordinary task list behavior
    Daily with manager Monday–Friday at 11:00 One task per weekday, roughly 22 occurrences over the next calendar month; no weekend instances; deadline at the occurrence date and 11:00
    Monthly sales report check First Monday of each month One incomplete task at a time; after it is completed, create the next only when it is within one calendar month
    Employee one-to-one Every quarter Not in ordinary lists when occurrence is two or three months away; becomes visible one month before due date

7.4 Recurrence date and time edge cases
Unit and integration tests must cover:

- daylight-saving spring-forward gaps and autumn repeated times in Europe/Warsaw;
- leap day and non-leap years;
- February and month-end rules (29th, 30th, 31st);
- Nth weekday patterns (including a fifth weekday that does not occur in every month);
- year transitions;
- start date in the past/future;
- end date and occurrence-count termination;
- arbitrary intervals;
- a due date exactly on the generation-window boundary;
- one calendar month across months with different lengths;
- system time-zone configuration changes, with documented behavior for already-created occurrences;
- late, incomplete monthly/quarterly occurrences under P-3;
- simultaneous generation requests and retry after partial failure.
  For edge cases where calendar conventions are not specified by task2.md (e.g. a monthly rule on the 31st in a shorter month), use the recurrence library's documented standard behavior if compatible with the existing product and record that behavior in tests. If the behavior could materially change task dates, flag it for owner confirmation rather than silently choosing a destructive interpretation.
  7.5 RB-025 / U-014 — Active / Inactive templates
  Required behavior
- New templates are Active by default.
- Active/Inactive switch appears in the template list and editor.
- Deactivation stops generation and removes already-generated future incomplete instances from all ordinary task lists.
- Completed instances and their history remain.
- Deactivating a parent template deactivates all descendants. A child can also be deactivated independently.
- Reactivation generates from the current date forward; occurrences missed while inactive are not backfilled.
- Add filter: Active / Inactive / All.
- Record activation-state changes in template history.
  Implementation steps

1. Represent active state and deactivation provenance so parent-level cascade can be distinguished from a child manually deactivated on its own.
2. Make parent deactivation cascade to descendants transactionally and stop all descendant generation.
3. Hide/cancel future incomplete generated instances for all affected template nodes. Do not physically delete their history. Keep completed instances untouched.
4. Ensure inactive generated tasks are excluded from lists, counters, notifications, and progress calculations if the specification requires them to disappear from all task lists.
5. On reactivation, calculate eligible occurrences starting from the current local date; do not generate missed dates from the inactive interval.
6. Preserve independently inactive children when reactivating a parent, unless the existing data model/product rule explicitly requires otherwise. Track why a child is inactive so an ancestor reactivation does not unintentionally override an independent employee-specific deactivation.
7. Make state transitions idempotent and auditable.
8. Add the Active/Inactive/All template filter.
9. Record actor, timestamp, prior state, new state, and cascade scope.
   7.6 RB-022 — remove recurrence from ordinary tasks; migrate legacy recurring tasks last
   Required behavior

- Remove the recurrence field/action from ordinary task create/edit forms.
- Do not delete the reusable recurrence UI component from RB-005; reuse it in recurring-template forms.
- Migrate existing repeating ordinary tasks into recurring templates with the same recurrence rule, assignee, and relevant fields (U-015).
- Preserve existing generated instances, their statuses, comments, activity history, attachments, and identity.
- Prepare the migration list and show it to the owner before migration.
  Implementation order

The new recurring template and generator system must be implemented and accepted before removing the legacy mechanism or migrating existing data. Perform RB-022 cleanup/migration last within Stage 3, as requested by task2.md.

Migration steps

1. Complete and get owner review of the inventory from Stage 0.
2. Map old recurrence rule formats to the new rule model. Produce an explicit conversion report for rules that are not exactly representable.
3. Write a dry-run migration that reports inserts/updates/links and all records that would be skipped or require manual decisions.
4. Test migration against a restored copy of the test database, not the live shared test data first.
5. Validate counts and relations before/after: number of legacy repeating tasks, number of templates created, number of existing instances mapped, and preservation of comments/checklists/attachments/activity.
6. Preserve existing instance IDs wherever feasible. Do not delete or recreate historical instances merely to fit the new model.
7. Create stable mapping rows between legacy recurrence sources, new template nodes, and pre-existing instances.
8. Keep completed and manually modified instances unchanged. Do not rewrite their status, title, assignee, comments, or audit history.
9. Resolve ambiguous legacy rows before applying the migration. Never guess whether an existing repeating task is a template or an instance if that choice could create duplicate work.
10. Present the final dry-run report to the owner and obtain approval before executing the data migration on the shared test project.
11. Execute transactionally or in restartable, checkpointed batches with a complete audit log and rollback procedure.
12. Verify new generation does not create duplicates for any pre-existing occurrence.
13. Only after migration validation, remove recurrence controls and legacy generation paths from ordinary-task creation/editing. Preserve any data columns until it is safe to contract/drop them in a separately reversible migration.
    Tests

- Ordinary task form no longer offers recurrence.
- Recurring form still offers the full recurrence control.
- Legacy repeating task migration retains recurrence, assignee, existing instances, statuses, comments, attachments, and history.
- Dry run matches actual migration outcome.
- Re-running the migration does not create duplicate templates/instances.
  7.7 RB-027 — unified Create type selector
  Required behavior
- The Create task action opens one form with a top-level type selector:
  - Ordinary task (default);
  - Recurring task;
  - Process.
- Switching type changes the form accordingly.
- Shared fields already entered (title, description, assignee) must not be lost during type switching.
- When Create is initiated from Recurring tasks, Recurring task is preselected.
- When initiated from Processes, Process is preselected.
- After save, navigate to the created object in its corresponding section.
  Implementation steps

1. Identify current create modal/routes and existing process form. Reuse them rather than rebuilding process creation.
2. Introduce a type state and map it to the current existing form components.
3. Keep a shared draft state for title, description, assignee, and other genuinely shared fields. Switching type must not clear those values.
4. Preserve type-specific fields only while appropriate; do not accidentally submit fields from one type into another entity.
5. Set initial type based on origin section; ordinary task is the global default.
6. Validate each entity type with its own server endpoint/domain rules.
7. After successful creation, route to the created object's detail or editor within the matching section.
8. Handle cancel/reopen and validation errors without losing user-entered shared data.
   Tests

- Default opens Ordinary task.
- Switch to Recurring task and Process works.
- Enter title, switch types, and verify title remains.
- Starting from Recurring tasks or Processes selects the right type.
- Save navigates to the correct object/section.
- Existing process creation behavior remains intact.

8. Stage 4 — employee management and email/password access (RB-028)
   8.1 Security and architecture discovery
   Before coding, determine whether the application already uses Supabase Auth or another identity provider. Extend the existing identity system; do not introduce a second independent password store or parallel login system.

Email/password is the only requested sign-in method (confirmed P-5). Do not add Google sign-in unless the owner explicitly changes the requirement later.

The application database must remain the source of truth for employee business fields and role/manager relations. Authentication provider metadata must not become the only authorization source.
8.2 Unified “Add employee” form
Provide one admin-panel form with:

- full name;
- email (required, unique after normalization);
- job title/position;
- department;
- direct manager;
- access role.
  The direct manager establishes the organizational structure used by Team tasks (U-002). Validate the manager relationship on the server and prevent invalid self-management/cycles where the existing organization model requires it.
  8.3 Email normalization and uniqueness
  Normalize email consistently on both client and server:
- trim leading/trailing whitespace;
- compare case-insensitively;
- store a canonical normalized form for uniqueness/lookups while preserving a display form if needed.
  Enforce uniqueness at the database level with a unique constraint/index on the normalized value, not merely a UI precheck. Handle concurrent duplicate creation safely. Do not silently merge two existing employee records with the same normalized email; report them for owner review.
  8.4 Invitation and first-time password setup
  Required behavior
- After employee creation, send an invitation email with a one-time password-setup link.
- Link validity: 72 hours.
- Admin status: Invited / Active / Deactivated.
- Admin can resend an invitation.
- Employee sets their own password and then signs in using email + password.
  Implementation steps

1. Reuse the current auth provider's secure invitation/password setup feature if it satisfies one-time use and 72-hour expiry. Otherwise implement an equivalent secure token flow without storing raw tokens.
2. Generate high-entropy, cryptographically secure, single-use tokens. Store only a hash or provider-managed secure token reference.
3. Bind the invitation to one employee and normalized email. Invalidate it after successful use, expiry, resend, or deactivation.
4. Enforce expiry on the server; a client-side countdown is not security.
5. Use an atomic consume operation to prevent replay/race conditions.
6. Resending must invalidate the previous invitation and create a new expiry window.
7. Do not expose whether an arbitrary email exists in public unauthenticated flows beyond the existing safe account-enumeration policy.
8. Keep invitation status transitions consistent with auth identity status and employee status.
9. Add audit events for employee creation, invitation creation/resend, activation, role changes, and deactivation.
10. Use the configured SMTP provider after the owner supplies credentials. Never hard-code credentials or commit them.
    8.5 Login, password reset, and brute-force protection
    Required behavior

- Login by email + password.
- Forgot password? sends a password-reset email.
- Expired, invalid, or already-used links must fail safely.
- Passwords are stored only as secure hashes by the authentication provider / approved password hashing implementation. Never store plaintext or reversible passwords.
- Limit failed login attempts.
  Implementation steps

1. Use the existing provider's supported password authentication and reset flow where possible.
2. Normalize email before login lookup.
3. Apply rate limiting and progressive abuse protection at the server/auth boundary. Avoid permanent account lockout that allows trivial denial of service; document thresholds and recovery behavior.
4. Use secure password hashing supplied by the identity provider or a modern password-hashing algorithm appropriate to the stack. Do not implement custom cryptography.
5. Ensure password-reset links are one-time, expiring, and bound to the correct account.
6. Never log passwords, token query parameters, reset URLs, or full authentication responses.
7. Return safe, generic errors where appropriate to reduce account enumeration.
8. Verify session rotation after password setup/reset where supported.
   8.6 Employee deactivation instead of deletion (U-018)
   Required behavior

- Deactivation blocks future login.
- Revoke/terminate active sessions.
- Preserve employee, task, comment, and activity data.
- Before deactivation, show the administrator counts of active assigned tasks and recurring templates and offer reassignment.
- Deactivated employees no longer appear in assignee options.
- Their names remain visible in historical activity and audit records.
  Implementation steps

1. Implement employee deactivation as a status transition, not a row deletion.
2. Enforce active status at the server/auth boundary for every protected request, not just at login time.
3. Revoke refresh tokens/sessions using the auth provider's supported mechanism and invalidate application sessions/cookies as appropriate.
4. Calculate and display active assigned task count and active recurring-template count before confirmation.
5. Offer reassignment through existing assignee/owner services. Do not silently reassign tasks or templates.
6. If the admin proceeds without reassignment, preserve ownership references and ensure deactivated employees are excluded from new assignee options while history remains readable.
7. On deactivation, stop generation or assignment flows that would create new work for that employee according to the recurring-template rules; do not delete their historical work.
8. Audit the deactivation actor, timestamp, previous status, task/template counts, and any explicit reassignments.
9. Prevent a deactivated employee from using an already-open session after deactivation.
   8.7 Existing user quality checks
   Audit all existing users before changing them:

- every user has a valid, normalized, unique email;
- every user has the expected direct manager relationship;
- every user has a valid role;
- employee and auth identity records are correctly linked;
- deactivated accounts cannot retain active sessions;
- duplicate or orphan identities are listed.
  Show the discrepancy list to the owner before applying corrections. Do not auto-assign roles/managers or merge identities based on guesses.
  8.8 SMTP dependency
  SMTP credentials and provider details are owner-supplied prerequisites. Until provided:
- implement and test mail templates and the provider adapter using a safe local/test mail sink;
- do not send invitations or password-reset emails to real employees from an unconfigured service;
- do not invent SMTP host, username, password, sender address, or port;
- document required environment variable names and secret-storage method;
- ensure test SMTP configuration is separate from any production SMTP configuration.
  After the owner supplies credentials, configure them only in the test environment, verify TLS and sender identity, and run end-to-end invitation/reset tests using controlled test mailboxes.

Tests

- Create employee → invitation email received → password set → email/password login succeeds.
- Employee is included in the direct manager's team hierarchy.
- Duplicate email with different casing/whitespace is rejected, including a concurrent race test.
- Invitation expires after 72 hours and cannot be reused.
- Resend invalidates the previous invite.
- Forgot-password flow works; expired/used link is rejected.
- Login rate limiting behaves as designed.
- Deactivated employee cannot log in or continue using an old session.
- Deactivation preserves assigned tasks, comments, activity, and history.
- Deactivated employee is absent from new assignee options but remains visible in historical records.

9. Stage 5 — regression, security, and test-server acceptance
   9.1 Test strategy
   Use the project's existing test stack and conventions. Add tests at the appropriate layers:

- unit tests for status rules, recurrence calculations, permission decisions, retention windows, and email normalization;
- database/migration tests for constraints, backfills, RLS, triggers, and rollback;
- API/server integration tests for every permission-sensitive operation;
- UI/component tests for forms, toggles, filters, hierarchy, and responsive layout;
- end-to-end tests for business flows;
- scheduled-job tests for recurring generation and trash cleanup;
- regression tests for all previously accepted functionality not superseded by task2.md.
  Tests must use isolated fixtures and a known test environment. Do not point test suites at production.
  9.2 Mandatory scenario checklist from task2.md section 12
  Task detail
- [ ] Add, rename, delete, and reorder a checklist item in an existing task.
- [ ] Reload the page and verify checklist changes persist and appear in Activity.
- [ ] Open a task and verify Activity is collapsed while comments are visible.
- [ ] Author edits a comment and (edited) appears.
- [ ] Another user cannot edit or delete the comment, including direct API attempts.
- [ ] Director deletes another user's comment.
      Task list
- [ ] Closed tasks are hidden by default in every mode.
- [ ] Show closed displays them in the correct hierarchy locations.
- [ ] Select two statuses and two priorities; result is exactly the matching set with minimum ancestor chain under U-004.
- [ ] My / Relevant / All counters align with one- and three-digit values, including narrow screens.
- [ ] Create a Backlog task without due date or assignee.
- [ ] Backlog subtask prevents parent completion.
      Deletion
- [ ] A user who is not author, Director, or Administrator cannot see Delete and receives an API denial.
- [ ] Delete a task with three levels of subtasks; confirmation count is exact.
- [ ] All affected tasks disappear from lists and counters.
- [ ] Restore from Trash; hierarchy, comments, attachments, and activity are intact.
- [ ] A test task older than 30 days is permanently deleted with its files by the background job.
      Recurring tasks
- [ ] Ordinary task form has no recurrence controls.
- [ ] All legacy repeating tasks appear in Recurring tasks with the same recurrence rules.
- [ ] Weekday 11:00 rule generates each weekday occurrence for the next calendar month, excluding weekends.
- [ ] First-Monday monthly rule shows one incomplete instance; completing it triggers the next only when eligible.
- [ ] Quarterly occurrence two months away is not in ordinary lists; one three weeks away is visible.
- [ ] Non-repeating grouping parent with two independently recurring children produces only child instances, each linked to the grouping template.
- [ ] Saving a recurrence tree with no recurrence on any node is rejected with a clear explanation.
- [ ] Deactivating a template removes future incomplete instances but retains completed instances.
- [ ] Reactivating generates from the current date and does not backfill missed occurrences.
- [ ] Changing template assignee updates only future, incomplete, unmodified instances.
- [ ] Running generation repeatedly creates no duplicates.
- [ ] Create button defaults to Ordinary task; switching to Recurring task or Process works and preserves entered title.
      Employees
- [ ] Create employee → invitation received → password set → login by email succeeds.
- [ ] Employee appears under their direct manager in team tasks.
- [ ] Creating another employee with the same normalized email is rejected.
- [ ] Password recovery works; expired link is rejected.
- [ ] Deactivated employee cannot log in; tasks and history remain.
      Regression and deployment readiness
- [ ] All previous-TZ scenarios pass, excluding only behavior explicitly superseded by task2.md (legacy recurrence on ordinary tasks and separate Completed view).
- [ ] All other modules still work.
- [ ] Test server smoke test passes.
- [ ] Production deployment checklist is prepared but not executed without the owner's explicit approval.
      9.3 Additional security tests
- [ ] Call every protected endpoint directly as an unauthorized user; verify server rejection.
- [ ] Check RLS policies and backend authorization for task delete/restore, comment edit/delete, checklist edit, recurring template mutations, and employee administration.
- [ ] Verify that changing a client-supplied user ID, task author ID, role ID, parent ID, deletion-operation ID, or template ID cannot bypass authorization.
- [ ] Verify deactivated users cannot use existing sessions or API tokens.
- [ ] Verify invitation/reset tokens are one-time, hashed/stored safely, expire, and cannot be replayed.
- [ ] Verify soft-deleted data is not accidentally exposed through search, direct detail routes, counts, notifications, or file URLs.
- [ ] Verify scheduled jobs have least-privilege credentials and are safe under concurrent execution.
      9.4 Test-server acceptance report
      For each requirement, report:
- requirement ID;
- implementation summary;
- files/tables/policies/jobs changed;
- migration ID and rollback file;
- test names and exact results;
- manual verification steps and evidence;
- unresolved issues and known limitations;
- status: Passed / Failed / Blocked / Not applicable.
  Only mark Passed when the acceptance criteria are verified. Do not claim all requirements pass based only on type checking/build success.

10. Stage 6 — RB-029 production readiness (execution prohibited for now)
    RB-029 specifies the production rollout scope and sequence, but the user has expressly limited the connected Supabase MCP to the test database and has not authorized production modifications.
    10.1 Work permitted now
    Prepare a production-readiness document that contains:

- all migration IDs and order;
- required new environment variables (SMTP, recurring generation jobs, trash cleanup jobs, and any other discovered setting);
- secret provisioning requirements without actual secret values;
- scheduler/worker rollout plan;
- expected downtime and compatibility notes;
- full database and attachment backup plan;
- backup restore verification procedure;
- per-migration rollback references;
- application deployment and health-check sequence;
- smoke-test checklist from RB-029;
- monitoring and failure criteria;
- contact/escalation and stop conditions.
  The technical specification lists production smoke tests for login, task list, task creation, recurring instances, notifications, file upload, and other modules. Include these in the readiness document, but do not execute them against production now.
  10.2 Hard stop — no production execution
  Do not:
- connect to production Supabase;
- run production migrations or SQL;
- change production database schema/data/RLS/functions/triggers;
- change production auth, SMTP, environment variables, storage, or scheduler settings;
- deploy application code to production;
- run production smoke tests;
- copy test data into production;
- claim RB-029 production rollout is complete.
  The production section must remain marked:

NOT EXECUTED — WAITING FOR EXPLICIT OWNER AUTHORIZATION.

Resume production rollout only after the owner provides explicit authorization that clearly identifies the production project/environment and approved execution window. That future authorization must be handled as a separate task with its own verified production backup and rollback approval. The current plan's Supabase allowlist remains test-only and must not be widened automatically. 11. Open questions, dependencies, and stop conditions
11.1 Confirmed decisions — do not reopen unnecessarily
Use the answers already recorded in task2.md:
Item Confirmed answer Implementation consequence
P-1 Remove separate Completed view Use Show closed switch only
P-2 Backlog appears in active lists Backlog is not hidden like closed tasks
P-3 Next monthly/quarterly occurrence only after prior completion Never create the next long-period occurrence while previous one is incomplete
P-4 System-configured time zone (currently Warsaw) Use configured zone; currently Europe/Warsaw
P-5 Email + password only; SMTP details supplied by owner No Google sign-in; email delivery requires owner-provided SMTP settings

11.2 Missing P-6 reference
The technical document mentions P-6 in Stage 0 and acceptance criteria but does not include a P-6 row in the supplied open-question table. Record this as a specification discrepancy. Do not invent its content. Prepare the role inventory and ask the owner to identify the missing P-6 wording if it affects role mapping or acceptance.
11.3 External prerequisites

- SMTP host/provider credentials, sender address, and any required DNS/TLS details must be supplied by the owner for test email delivery.
- Test project identity must be independently verified against the Supabase allowlist.
- If the existing test project lacks a safe restore target, an isolated disposable environment or another owner-approved backup validation route is required.
- The owner must review the legacy recurring-task migration inventory before the live test-data migration.
- Existing user discrepancies and ambiguous role mappings must be reviewed before mass user-data changes.
  11.4 Mandatory stop conditions
  Stop before the affected action and report the issue when:
- the Supabase project reference is not exactly meuzkduxttjcuiynsnaa or its test identity cannot be verified;
- a backup is incomplete, corrupt, inaccessible, or not restorable;
- a migration is destructive and no verified rollback exists;
- the recurrence migration would lose or ambiguously reinterpret an existing task/instance;
- user identities, email duplicates, or role mapping cannot be safely reconciled;
- an access-control change would grant new rights without an approved rule;
- an unanswered ambiguity can cause data loss or an unintended change in permissions;
- the code/tooling attempts to target production;
- any production action is requested without explicit owner authorization.

12. Engineering quality requirements
    12.1 Authorization and data boundaries

- All sensitive permissions are checked server-side. Hiding UI controls is supplementary only.
- Reuse the existing authorization layer, but add explicit policies for new operations.
- Where Supabase RLS is used, keep RLS enabled and test policies as authenticated users with different roles, not only as service-role/admin.
- Never trust client-supplied creator, role, assignee, manager, deletion actor, or audit actor fields.
- Background jobs use least-privilege credentials and validate active/deleted state on every run.
  12.2 Activity and notification consistency
  All new actions must use the existing activity system (RB-013) and, where relevant, notification infrastructure. At minimum, review activity events for:
- checklist add/edit/delete/reorder;
- comment edit/delete;
- task delete/restore;
- recurring template create/edit/reparent/activation changes;
- automatic instance creation;
- employee create/role change/deactivation and invitation lifecycle.
  Do not create notifications where the specification forbids them (notably comment edits and automatic assignment notifications for generated instances). Ensure retries do not duplicate activity or notifications.
  12.3 Transactions and concurrency
  Use database transactions or equivalent atomic server operations for:
- checklist reorder;
- cascading task deletion and restore;
- template hierarchy changes and validation;
- recurring instance generation and unique occurrence registration;
- parent/child activation cascades;
- invitation token consumption/resend;
- normalized email uniqueness and employee creation.
  Consider retries, race conditions, duplicate requests, and partial job failures explicitly.
  12.4 Performance and scale
- Avoid N+1 queries for task trees, activity counts, and generated instances.
- Use pagination/virtualization patterns already adopted by the project.
- Add indexes only after reviewing actual query plans and data volume.
- Ensure recursive hierarchy traversal has cycle protection and does not impose an arbitrary shallow depth if the specification requires unlimited nesting.
- Keep background jobs bounded, resumable, observable, and safe to retry.
  12.5 Accessibility and responsive behavior
- All new controls must be keyboard accessible and have labels/accessible names.
- Checklist reordering must have a keyboard alternative if drag-and-drop is used.
- Filter dropdowns must support keyboard navigation and multi-select semantics.
- Modal confirmations must be accessible and prevent accidental destructive action.
- Test narrow layouts and longer localized strings; do not assume English-only text widths.
  12.6 Observability
  Add structured, non-sensitive logs/metrics for:
- recurrence generation runs and skipped/created occurrences;
- trash cleanup runs and failures;
- invitation/reset delivery outcomes;
- authorization denials for privileged actions;
- migration completion and validation counts.
  Never log credentials, tokens, passwords, connection strings, or full private comment content.

13. Definition of done and final handoff
    The stage-2 implementation is ready for test acceptance only when:
1. All 15 requirements RB-015–RB-029 are implemented or have an explicitly owner-approved exception.
1. All 13 decisions U-008–U-020 are reflected in the behavior.
1. Confirmed answers P-1–P-5 are implemented; the missing P-6 reference is explicitly reported and resolved if it affects permissions/acceptance.
1. Previously accepted RB-001–RB-014 behavior still works except for the precise superseded areas.
1. The legacy recurring-task inventory and dry-run results were shown to the owner before migration.
1. Legacy repeating tasks and existing instances have been migrated without loss of statuses, comments, attachments, or history.
1. Recurring generation follows RB-024/U-012 and creates no duplicates under repeated or concurrent runs.
1. Backlog, multi-select filters, closed-task visibility, trash, restore, retention, and employee access behave as specified.
1. Every permission-sensitive operation is protected server-side and tested through direct API/database paths.
1. All required migrations have matching tested rollback procedures.
1. A restorable test backup exists at the reported path, with manifest and restore-verification report.
1. Mandatory task2.md section 12 scenarios and applicable regression scenarios pass on the test environment.
1. A final test-server smoke test passes and no unrelated module is broken.
1. A production-readiness document exists, but production changes remain unexecuted until separately authorized by the owner.
   Final report format
   At the end, provide a concise but complete report with these sections:
1. Implemented requirements: IDs and verified behavior.
1. Files changed: grouped by frontend, backend, database/migrations, jobs, tests, and docs.
1. Database changes: migration IDs, affected objects, and test-project reference.
1. Backup location: exact timestamped path and backup verification result.
1. Rollback location: exact directory and a migration-to-rollback-file table; explain how to run a specific migration rollback and how to perform a full test restore.
1. Tests: exact commands, counts, pass/fail results, and manual scenarios executed.
1. Data migrations: dry-run report, approved migration set, migrated/skipped counts, preservation checks.
1. Security: server-side permission/RLS checks performed and results.
1. Outstanding questions/dependencies: including any P-6 discrepancy or SMTP dependency.
1. Known limitations: only verified limitations; do not conceal failed or skipped work.
1. Production status: NOT EXECUTED — PRODUCTION NOT AUTHORIZED.
   Do not state that the full specification is complete if production rollout remains pending. Distinguish clearly between “implemented and accepted on test” and “production deployment not authorized/not executed”.
1. Instructions to the coding agent
   Work autonomously through safe, well-defined implementation steps, but never cross the safety gates in this plan.
1. Read task2.md, task.md, and plan.md in full.
1. Inspect the repository and current test environment; do not assume implementation details.
1. Verify the Supabase project identity and enforce the single allowed test reference meuzkduxttjcuiynsnaa before database operations.
1. Produce the audit matrix, employee/access audit, role inventory, recurrence migration inventory, and user-quality report before changing schema/data.
1. Create and verify the test backup. Add rollback artifacts before applying migrations.
1. Implement in the stage order in section 3. Add/update tests in every stage.
1. Prefer the existing architecture and components. Do not duplicate already accepted RB-001–RB-014 functionality.
1. Treat every server-side permission check as mandatory, even when the UI hides an action.
1. Make recurring generation idempotent and test the three task2.md examples plus edge dates and concurrent executions.
1. Do the RB-022 legacy recurrence migration only after the new template/generation system works, and only after the owner has reviewed the dry-run inventory.
1. Do not mass-correct employee records, merge identities, or guess roles/managers without owner review.
1. If SMTP details are unavailable, finish the integration with a safe test mail sink and clearly mark real email delivery as blocked pending credentials.
1. After each stage, report: requirements completed, files changed, migrations and rollback paths, tests run, results, and remaining blockers.
1. Never claim completion without evidence.
1. Do not deploy or make any change to production. Production execution is explicitly unauthorized in this task, even though RB-029 describes the eventual production rollout.
   End of implementation plan.
