# CONTINUE IMPLEMENTATION — SUPABASE TEST DATABASE, VERIFIED BACKUPS, ROLLBACKS AND FULL ACCEPTANCE

You must now continue the existing Work Module implementation from the current working tree and complete the remaining implementation, database integration, migrations, testing and acceptance according to the original technical specification and implementation plan.

This is an authorization to work with the TEST Supabase database.

The owner has explicitly authorized changes to the following TEST project only:

**Authorized Supabase project reference:**

`meuzkduxttjcuiynsnaa`

Production remains strictly unauthorized.

This is an execution task. Do not simply create another plan or report. Perform the actual work, including backup creation, rollback preparation, database migrations, integration, testing and documentation.

---

# 1. AUTHORITATIVE PROJECT DOCUMENTS

Project directory:

`/Users/nazarii/Desktop/Zagotowki/`

Before proceeding, read and follow all relevant project documentation:

- `task2.md` — current technical specification.
- `task.md` — original technical specification.
- `plan.md` — previous implementation plan.
- `plan2.md` — current implementation plan.
- `docs/work-module-decisions.md` — implementation decisions D-57–D-63 and all existing relevant decisions.
- `docs/implementation/plan2-audit-matrix.md`
- `docs/implementation/plan2-test-acceptance.md`
- `docs/implementation/plan2-production-readiness.md`
- `supabase/rollback/plan2/README.md`

Also inspect all relevant:

- Database migrations.
- Rollback SQL scripts.
- Database functions.
- RLS policies.
- Background jobs.
- Storage configuration.
- API endpoints.
- Frontend and backend implementation.
- Automated tests.
- Existing backup scripts.
- Existing environment configuration.

Do not rely exclusively on previous session summaries. Verify the actual current working tree, files and database state.

Follow the technical specification and implementation plan precisely.

Do not silently skip requirements or invent missing business decisions.

# 2. ABSOLUTE SUPABASE SECURITY BOUNDARY

The authorized MCP server is:

`supabase`

The ONLY authorized project is:

`meuzkduxttjcuiynsnaa`

The owner has authorized actual schema and data changes on this TEST project.

Before executing any database-changing operation:

1. Verify the active MCP connection.
2. Independently verify the actual Supabase project reference.
3. Confirm it equals `meuzkduxttjcuiynsnaa`.
4. Confirm the active database connection points to the same TEST project.
5. Record the verification in the implementation log.

Never infer the target from the MCP server name alone.

If the project reference cannot be independently verified, stop before executing database mutations.

### Production prohibition

The following operations remain strictly prohibited:

- Connecting to production for modifications.
- Running production SQL migrations.
- Modifying production database schema or data.
- Modifying production RLS policies.
- Modifying production authentication settings.
- Modifying production storage.
- Deploying application code to production.
- Executing production background jobs.
- Changing production environment variables.

Do not change `.mcp.json` to point to another project.

Do not introduce production credentials.

Do not use ambiguous connection strings.

Do not run broad SQL scripts without confirming their target.

**Production status must remain:**

`NOT EXECUTED — PRODUCTION NOT AUTHORIZED`

# 3. FIRST: INSPECT THE EXISTING IMPLEMENTATION AND PROGRESS

The previous implementation report states:

- RB-015–RB-028 have been implemented.
- Local unit/database tests: 249 passed.
- Browser tests: 265 passed, 6 skipped, 0 failed.
- Lint and build passed.
- Seven database migrations exist.
- Migration 005 depends on the legacy recurrence migration.
- Rollback scripts exist for all seven migrations.
- The TEST database has not yet been modified.

Treat these as historical reported results, not independently verified facts.

Inspect the current repository and verify each statement.

Identify:

- Which requirements are fully implemented.
- Which requirements still need local fixes.
- Which migrations are pending.
- Which migrations have dependencies.
- Which rollback scripts exist.
- Which tests have already been executed.
- Which known limitations remain.

Continue from the current implementation. Do not rebuild completed features unnecessarily.

# 4. MANDATORY BACKUP BEFORE ANY DATABASE MODIFICATION

This is a mandatory safety gate.

Before running ANY migration, modifying ANY database object, modifying employee records, migrating recurring tasks, or executing data-changing SQL, create a complete and verifiable backup of the authorized TEST project.

## 4.1 Backup destination

Use:

`backups/test/plan2/<YYYYMMDD-HHMMSS-UTC>/`

Expected structure:

```text
backups/
  test/
    plan2/
      <timestamp>/
        database.dump
        database-schema.sql
        storage/
        manifest.json
        checksums.txt
        restore-verification.md
```

The exact structure may be extended if required by the actual backup tooling.

## 4.2 Backup contents

The backup must cover:

- All application database tables.
- All existing data.
- Database schema.
- Views.
- Functions.
- Triggers.
- Constraints.
- Indexes.
- Sequences.
- RLS policies.
- Relevant database extensions and their versions.
- Migration history.
- Storage buckets.
- Storage object contents and metadata.
- Relevant database configuration that can safely be exported.

Also record:

- Project reference.
- UTC timestamp.
- PostgreSQL version.
- Supabase migration state.
- Backup tool and version.
- Table row counts.
- Storage object counts.
- Backup checksums.
- Any limitations or excluded objects.

Never include service-role keys, passwords, access tokens or other secrets in the manifest or documentation.

## 4.3 Backup implementation

First inspect the existing script:

`scripts/plan2-test-backup.mjs`

Verify that it:

- Accepts only `meuzkduxttjcuiynsnaa`.
- Rejects all other project references.
- Refuses production references.
- Uses the required backup destination.
- Includes the necessary database and storage data.
- Validates the backup.
- Verifies restore capability.

Reuse and improve this script instead of creating a duplicate backup implementation.

Use the available Supabase MCP capabilities and appropriate Supabase CLI/PostgreSQL backup utilities.

If MCP does not support a complete backup, investigate whether the existing authorized TEST connection provides the required backup access.

Do not claim a backup is complete if only the schema or selected tables were exported.

Do not replace a complete database backup with a collection of manually copied SQL queries.

If full backup requires credentials or permissions unavailable in the environment, report the exact missing capability and stop database mutations until it is resolved.

## 4.4 Verify restoration

A successful file export is not enough.

Restore the backup into a disposable isolated PostgreSQL environment or an equivalent isolated TEST clone.

Verify:

- Database restoration succeeds.
- Database schema matches.
- Table counts match.
- Important relationships remain intact.
- Functions and triggers exist.
- RLS policies are present.
- Storage objects are accounted for.
- Checksums are valid.

Document actual verification results.

Only after a complete and restorable backup has been confirmed may you proceed with shared TEST database modifications.

# 5. ROLLBACK SYSTEM — IMPLEMENT, TEST AND DOCUMENT

The repository already contains:

`supabase/rollback/plan2/`

Inspect all seven rollback scripts.

Migrations:

```text
supabase/migrations/
  202611190001
  202611190002
  202611190003
  202611190004
  202611190005
  202611190006
  202611190007
```

Verify the actual full filenames and migration ordering before execution.

Each migration must have a corresponding rollback procedure.

## 5.1 Rollback requirements

For every migration:

- Verify its corresponding rollback script.
- Check that it reverses the intended schema changes.
- Check whether it affects existing user data.
- Check foreign key dependencies.
- Check functions and triggers.
- Check indexes and constraints.
- Check RLS policies.
- Check storage-related effects.
- Check whether data must be archived before rollback.
- Check whether rollback can safely run more than once.
- Check whether rollback requires a specific execution order.

Preserve all data that would otherwise be lost.

Rollback scripts must refuse unsafe operations rather than silently discard data.

## 5.2 Rollback testing

Test all rollback scripts against a disposable database restored from the TEST backup.

For each migration:

1. Apply the migration to the disposable database.
2. Verify its resulting schema.
3. Execute its rollback.
4. Compare the resulting schema with the original schema.
5. Verify that preserved data is available in archive tables.
6. Record the results.

Where practical, also test the full reverse sequence for the complete migration batch.

Never test destructive rollback against the shared TEST database just to prove the script works.

Do not automatically roll back successful migrations on the shared TEST database.

If an actual TEST migration fails, assess the failure and recovery strategy before taking further action.

Use the verified backup and documented rollback procedures as recovery mechanisms.

## 5.3 Rollback documentation

The following file must remain the authoritative migration rollback guide:

`supabase/rollback/plan2/README.md`

Update it with the actual migration IDs, execution order, prerequisites, commands and verification results.

# 6. CREATE A SEPARATE BACKUP AND ROLLBACK OPERATIONS MANUAL

In addition to the migration README, create a separate comprehensive operations document:

`docs/operations/TEST_DATABASE_BACKUP_AND_ROLLBACK.md`

This document is mandatory.

It must be written in English and be understandable by another developer or AI agent who has never worked on this project.

It must include the following sections:

1. Purpose and scope.
2. TEST versus PRODUCTION restrictions.
3. Authorized Supabase project reference.
4. Backup architecture.
5. Backup directory structure.
6. How to create a complete TEST backup.
7. How to verify a backup.
8. How to inspect backup manifests and checksums.
9. How to restore a complete backup into an isolated environment.
10. How to restore TEST from a backup when recovery is necessary.
11. How to execute individual migration rollbacks.
12. How to execute the complete rollback sequence.
13. Migration-to-rollback mapping.
14. Data preservation and archive tables.
15. Storage backup and restoration.
16. Post-restore verification.
17. Recovery troubleshooting.
18. Known limitations.
19. Pre-migration checklist.
20. Post-migration checklist.
21. Backup retention and cleanup rules.
22. Security precautions.

Include actual verified commands and actual paths.

Never invent CLI arguments or assume that a command works without testing it.

### Mandatory TODO comments

The document must contain explicit future-maintenance comments using the following format:

`// TODO: ...`

Include TODOs for:

- Scheduling automated TEST backups.
- Defining backup retention periods.
- Automating backup verification.
- Automating isolated restore testing.
- Monitoring backup failures.
- Documenting future migration rollback procedures.
- Reviewing TEST/PRODUCTION separation before eventual production authorization.
- Confirming any remaining owner-dependent recovery procedures.

TODO comments must clearly distinguish future work from functionality that is already implemented.

Do not mark a TODO as completed.

Also add a short reference to this manual in the project's main relevant documentation.

# 7. REVIEW EXISTING DECISIONS AND KNOWN LIMITATIONS

Review all decisions D-57–D-63 in:

`docs/work-module-decisions.md`

Pay special attention to:

### D-56 — Organization structure versions

The previous report identified a failure when saving department or direct manager for a new employee if organization-structure versions exist.

Investigate and fix this issue.

Add regression tests.

Verify both:

- Employee creation.
- Employee editing.

Verify correct behavior with historical organization-structure versions.

### D-1 — Deleted tasks in counters

The previous report identified that completed-today and planning totals may still count tasks that were completed and subsequently deleted.

Investigate the actual counting functions.

Fix the issue if the current specification and previous accepted behavior require excluding deleted tasks.

Add regression tests.

Do not break historical reporting behavior without documenting the exact decision.

### P-6 and owner role

P-6 is not present in the supplied open-questions table.

The previous implementation assigned new delete and comment-moderation permissions to `administrator` and `director`.

Do not silently add or remove permissions for `owner`.

Inspect the existing role model and permission inheritance.

If the correct treatment of `owner` cannot be determined from existing authoritative decisions, report it as an explicit owner decision.

Continue unrelated work without blocking unnecessarily.

### D-61 — Recurrence date behavior

Verify the documented rule for dates that do not exist in a month.

Test:

- 29 February.
- 31st day of the month.
- Fifth weekday of a month.
- DST transitions.
- Europe/Warsaw timezone.
- Month and year transitions.

Do not silently change the previously implemented recurrence behavior.

If the existing documented decision is ambiguous, identify the exact issue and request confirmation.

# 8. APPLY DATABASE MIGRATIONS TO TEST

Once the complete backup has been created and restoration verified, proceed with TEST database integration.

First run a read-only inspection of the current TEST database.

Confirm:

- Project reference.
- Current schema.
- Current migration history.
- Existing functions and their definitions.
- Existing tables.
- Existing constraints.
- Existing RLS policies.
- Existing storage buckets.
- Existing recurring-task data.
- Existing employee data.

Compare the actual database state with all seven migration files.

Never assume all migrations are pending.

Never blindly execute all SQL files.

Use the repository's actual migration mechanism and verify migration history after each migration.

### Migration order

The previous implementation report indicates that:

- Migrations 001–004 are independent of the legacy recurrence migration.
- Migration 005 depends on successful legacy recurrence migration.
- Migrations 006–007 are separate.

Verify these dependencies from the actual migration SQL.

Do not apply migration 005 before its prerequisites.

Apply the appropriate migrations in a dependency-safe order.

After each migration:

1. Verify the target project again.
2. Execute the migration.
3. Inspect the resulting schema.
4. Verify functions and triggers.
5. Verify RLS policies.
6. Run the relevant database tests.
7. Record the result.
8. Verify that the migration is recorded correctly.

Do not continue if a migration fails or produces unexpected changes.

Do not overwrite newer database functions with older migration definitions.

# 9. LEGACY RECURRING TASK MIGRATION

This stage requires particular care because it affects existing TEST data.

Use the existing SQL:

`supabase/upgrades/uat/plan2_stage0_inventory.sql`

Inspect the exact file before execution.

Generate:

- Existing recurring-task inventory.
- Migration dry-run report.
- Employee data-quality report.

The previous report states that migration 005 refuses to apply until the legacy recurrence migration has completed.

Follow the actual dependencies.

Before migrating legacy recurring tasks:

1. Verify the backup exists and is restorable.
2. Run the inventory.
3. Review all affected records.
4. Run the dry run.
5. Identify records that cannot be migrated automatically.
6. Verify parent/child hierarchy preservation.
7. Verify historical instances.
8. Verify assignments.
9. Verify comments.
10. Verify attachments.
11. Verify activity history.
12. Verify recurrence rules and timezones.

Never silently delete or lose existing recurring-task data.

If the dry run identifies ambiguous or destructive transformations that are not covered by an approved decision, stop that specific data migration and report the affected records.

Do not block unrelated, safe migrations unnecessarily.

After approval of any genuinely unresolved data transformation, execute the migration and verify the resulting templates and generated instances.

Only switch off the legacy recurrence behavior after the new system is verified.

# 10. EMPLOYEE DATA AND AUTHENTICATION

Review the employee data-quality report before applying relevant data transformations.

Verify:

- Duplicate emails.
- Case-insensitive email uniqueness.
- Whitespace normalization.
- Missing required employee fields.
- Department references.
- Direct manager references.
- Existing roles.
- Organization-structure versions.
- Invitation records.
- Employee status.

Do not arbitrarily merge employees or invent missing employee information.

Fix D-56 before accepting employee creation and editing on TEST.

Apply the required migrations and test employee invitation and authentication behavior.

### SMTP

Inspect the actual email integration.

If SMTP credentials are unavailable:

- Keep the test outbox functionality.
- Verify that it works in TEST.
- Do not invent credentials.
- Do not attempt production email delivery.
- Document the exact SMTP settings required to enable real delivery.

# 11. COMPLETE THE REMAINING IMPLEMENTATION

Follow `plan2.md` and `task2.md` until all requirements are implemented and verified.

The previous report states that RB-015–RB-028 have been implemented locally.

Independently verify every requirement.

Pay special attention to:

- RB-015: editable checklists.
- RB-016: Activity collapsed by default.
- RB-017: Show closed switch.
- RB-018: multi-select filters.
- RB-019: counters.
- RB-020: deletion, trash and restoration.
- RB-021: comment editing and deletion.
- RB-022: legacy recurrence migration.
- RB-023: recurring templates.
- RB-024: instance generation.
- RB-025: recurring hierarchy.
- RB-026: Backlog.
- RB-027: unified creation-type selector.
- RB-028: employee management and authentication.
- RB-029: production readiness documentation only.

Preserve all previously accepted functionality RB-001–RB-014 except for behavior explicitly superseded by the new specification.

Verify actual integration between:

- Frontend.
- Backend.
- Database.
- Authentication.
- RLS.
- Storage.
- Notifications.
- Background jobs.

A local implementation is not considered complete until the relevant TEST integration and acceptance scenarios have been executed successfully.

# 12. FULL TESTING AND ACCEPTANCE

Perform testing at three levels.

## A. Local automated tests

Run:

- Unit tests.
- Database tests.
- Integration tests.
- Browser tests.
- Type checks.
- Lint.
- Production build.

Compare results with the previous reported baseline:

- Unit/database: 249 passed.
- Browser: 265 passed, 6 skipped, 0 failed.

Do not assume these numbers remain valid.

Report actual current results.

Do not delete or weaken tests to achieve a passing result.

## B. TEST database integration tests

Run tests against the authorized TEST database.

Verify:

- All required migrations.
- All relevant database functions.
- RLS behavior.
- Role-specific permissions.
- Employee creation and editing.
- Invitation lifecycle.
- Task creation and editing.
- Task deletion and restoration.
- Checklist operations.
- Comment moderation.
- Activity history.
- Recurring templates.
- Recurring instance generation.
- Idempotency.
- Concurrent generation.
- Attachment behavior.
- Background jobs.
- Counters and filters.

Use controlled test fixtures.

Avoid modifying unrelated existing TEST data.

Clean up test fixtures only through safe, explicitly scoped operations.

## C. End-to-end acceptance

Follow every applicable acceptance scenario in:

`docs/implementation/plan2-test-acceptance.md`

Verify the complete user workflows, not only individual API responses.

Record:

- Scenario.
- Preconditions.
- Actions.
- Expected result.
- Actual result.
- Pass/fail.
- Evidence or relevant logs.

Do not claim TEST acceptance if a required scenario was not executed.

# 13. DOCUMENTATION AND PROGRESS TRACKING

Update these files throughout the implementation:

- `docs/implementation/plan2-audit-matrix.md`
- `docs/implementation/plan2-test-acceptance.md`
- `docs/implementation/plan2-production-readiness.md`
- `docs/work-module-decisions.md`
- `supabase/rollback/plan2/README.md`

Create and maintain:

`docs/operations/TEST_DATABASE_BACKUP_AND_ROLLBACK.md`

Also maintain a clear progress log, for example:

`docs/implementation/plan2-execution-log.md`

Record:

- Completed requirements.
- Database changes.
- Migration IDs.
- Backup locations.
- Backup verification.
- Rollback testing.
- Test results.
- Known issues.
- Owner decisions.
- Remaining work.

Documentation must reflect actual results, not intended results.

# 14. GIT RESTRICTIONS — OWNER CONTROLS ALL GIT OPERATIONS

The owner manages Git entirely.

You must never:

- Create branches.
- Switch branches.
- Rename branches.
- Merge branches.
- Rebase.
- Commit.
- Push.
- Pull.
- Fetch.
- Stage changes.
- Stash changes.
- Reset.
- Clean.
- Modify Git references.
- Modify Git configuration.
- Modify `.git` metadata.

Permitted read-only commands include:

- `git status`
- `git diff`
- `git diff --stat`
- `git log`
- `git show`
- `git branch --show-current`
- `git rev-parse`
- `git ls-files`

You may edit source code, migrations, tests and documentation in the current working tree.

Preserve all existing user changes.

Never use Git to discard, restore or overwrite user modifications.

If a Git operation is necessary, ask the owner to perform it manually.

# 15. EXECUTION ORDER

Follow this sequence:

**Phase 0 — Repository and progress audit**

- Read all authoritative documents.
- Inspect the current implementation.
- Inspect all migrations and rollback scripts.
- Inspect existing backup tooling.
- Identify unfinished work.

**Phase 1 — Supabase verification**

- Verify MCP connection.
- Verify exact TEST project reference.
- Inspect current database state.

**Phase 2 — Complete backup**

- Create full database backup.
- Back up storage.
- Generate manifest and checksums.
- Restore into isolated environment.
- Verify restoration.

**Phase 3 — Rollback verification**

- Review all seven rollback scripts.
- Test them against a disposable restored database.
- Verify schema restoration and data preservation.
- Update rollback documentation.

**Phase 4 — Remaining local fixes**

- Fix D-56.
- Investigate D-1.
- Review D-57–D-63.
- Run regression tests.

**Phase 5 — TEST inventory**

- Execute Stage 0 inventory.
- Generate recurrence dry run.
- Generate employee data-quality report.
- Identify unresolved records.

**Phase 6 — TEST migrations**

- Apply migrations in dependency-safe order.
- Verify each migration.
- Execute legacy recurrence migration at the correct stage.
- Apply migration 005 only after its prerequisites are satisfied.

**Phase 7 — TEST integration**

- Verify all implemented functionality against TEST.
- Fix integration issues.
- Verify authorization and RLS.

**Phase 8 — Full acceptance**

- Run all relevant automated and end-to-end tests.
- Update acceptance documentation.
- Verify backup and rollback documentation.

**Phase 9 — Final report**

- Report actual implementation and test results.
- Identify unresolved decisions and limitations.
- Confirm TEST acceptance status.
- Confirm production remains untouched.

# 16. OWNER APPROVAL BOUNDARIES

The owner has authorized schema and data modifications on the exact TEST project.

Do not request repeated authorization for ordinary, reversible, planned TEST migrations after all safety gates are satisfied.

However, stop and request owner input when:

- The TEST project cannot be verified.
- A complete restorable backup cannot be produced.
- An operation would irreversibly destroy existing data.
- The recurrence dry run reveals an unapproved destructive transformation.
- Employee records require ambiguous merging or identity decisions.
- P-6 or the `owner` role requires a business-rule decision.
- D-61 is not sufficiently defined in authoritative project decisions.
- SMTP credentials are required for actual email delivery.
- An operation could affect production.

Continue all independent safe tasks while waiting for owner decisions.

Never turn an unresolved decision into an invented assumption.

# 17. FINAL DEFINITION OF DONE

The task is complete only when:

- All applicable RB-015–RB-028 functionality is implemented.
- RB-029 production readiness documentation is complete.
- Previously accepted functionality remains intact.
- All required migrations have been applied to the authorized TEST project.
- The legacy recurrence migration has been completed safely.
- All relevant TEST integration scenarios pass.
- Local tests pass.
- A complete TEST backup exists.
- The backup has been successfully restored in an isolated environment.
- Every migration has a documented rollback procedure.
- Rollback scripts have been tested on a disposable database.
- `docs/operations/TEST_DATABASE_BACKUP_AND_ROLLBACK.md` exists and is complete.
- All mandatory `// TODO:` maintenance items are documented.
- The implementation and acceptance matrices are updated.
- All unresolved business decisions are explicitly documented.
- No production modifications or deployments have occurred.
- No Git state-changing operations have been performed.

Final production status:

`NOT EXECUTED — PRODUCTION NOT AUTHORIZED`

# START EXECUTION NOW

Start with Phase 0 and continue through the phases in order.

Do not stop after generating reports or reviewing the code.

Use the connected Supabase MCP and the explicitly authorized TEST project.

Create and verify the backup before making any database changes.

Prepare and verify all rollback procedures.

Then apply the required TEST migrations, complete integration, fix outstanding implementation issues, execute the full test suite and document the results.

Work autonomously wherever the specification and safety rules provide sufficient authority.

Report only genuine blockers that require owner input.

The objective is a fully implemented, migrated, tested and documented Work module on TEST — with a verified backup and tested rollback procedures — and absolutely no production changes.

BEGIN.
