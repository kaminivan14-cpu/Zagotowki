# Continue Plan 2 Implementation — Deploy to TEST Supabase

Continue the work from the exact current repository state, following the original project instructions, approved technical specification, Plan 2 implementation plan, existing decisions, and all previously established safety requirements.

**Do not restart the implementation or repeat work that has already been completed and tested. Your task is to finish the remaining deployment and verification work.**

## 1. Deployment target and authorization

The user explicitly authorizes the planned changes to the TEST Supabase project only.

```bash
VITE_SUPABASE_URL="https://meuzkduxttjcuiynsnaa.supabase.co"
```

Target project reference:

```text
meuzkduxttjcuiynsnaa
```

Target environment:

- Supabase TEST project only.
- PostgreSQL 17.6.
- Europe/Warsaw timezone.

**PRODUCTION IS NOT AUTHORIZED.**

Never connect to, modify, migrate, deploy to, or otherwise interact with the production project. Do not infer production credentials or targets from any configuration files.

Before every database migration and every Edge Function deployment, independently verify that the active project reference is exactly `meuzkduxttjcuiynsnaa`.

If the target cannot be positively verified, stop before executing the operation.

## 2. Check available credentials first

The TEST project URL is already provided above. Make it available in the current shell environment:

```bash
export VITE_SUPABASE_URL="https://meuzkduxttjcuiynsnaa.supabase.co"
```

Before requesting anything from the user, inspect the existing authenticated tools, Supabase CLI session, MCP connections, and shell environment to determine whether the required TEST credentials are already available.

The original backup procedure requires:

```text
TEST_DB_URL
SUPABASE_SERVICE_ROLE_KEY
```

Requirements:

- `TEST_DB_URL` must be the TEST session-pooler connection string using user `postgres.meuzkduxttjcuiynsnaa`.
- `SUPABASE_SERVICE_ROLE_KEY` must belong exclusively to the TEST project.
- Use shell environment variables or an existing secure secrets mechanism.
- Do not put credentials in `.env`, source files, scripts, configuration files, Git, documentation, or execution logs.
- Never print credential values or expose them in command output.
- It is acceptable to check whether a variable is present without displaying its value.

The `VITE_SUPABASE_URL` and `sb_publishable` / anon key are not substitutes for database credentials or the service-role key.

Do not attempt to bypass Supabase security, RLS, or permission checks. Do not create insecure RPC functions or expose privileged operations through the public anon key merely to avoid obtaining the required credentials.

If an already-authorized Supabase management or database connection can perform a particular operation safely, verify its permissions and target before using it. However, do not claim that it replaces the required full backup.

**If the required credentials are unavailable, do not make any TEST database changes.** Continue any remaining work that can safely be completed locally, then report precisely which credentials are missing and which operations remain blocked.

## 3. Mandatory backup — first operation

Once the required credentials are available:

1. Verify that `TEST_DB_URL` targets `meuzkduxttjcuiynsnaa`.
2. Verify that the service-role key belongs to the same TEST project.
3. Run:

```bash
node scripts/plan2-test-backup.mjs
```

4. Verify that the backup contains the required database data and stored files, including photos and attachments.
5. Verify checksums.
6. Verify that the test restore succeeds.
7. Verify that the restored database matches the source according to the backup tool's comparison checks.

**Do not proceed unless the backup and restore verification both pass.**

A successful SQL connection, a successful query, or a local backup-tool self-test is not a substitute for a verified backup of the actual TEST project.

## 4. Apply database migrations

After the verified backup, follow the original execution plan in exactly this order.

First apply:

```text
001
002
003
004
006
007
```

For EACH migration:

- Confirm the active project reference.
- Confirm the migration has not already been applied.
- Review the migration SQL and its rollback.
- Apply it to TEST only.
- Verify the resulting schema and expected behavior.
- Record the execution result in the execution log.

Do not blindly rerun migrations or assume they are safe to apply twice.

## 5. Legacy recurring-task migration

Perform the dry run first.

The previously verified TEST data contains exactly two legacy recurring tasks:

- ID 2 — `wefds`: repeats monthly on the 15th.
- ID 3 — `TASK12`: repeats every two weeks, Monday through Wednesday.

The original analysis found that both tasks can be converted without data loss.

I authorize the conversion of these two tasks on TEST, provided the fresh dry run confirms exactly the documented results.

Verify that:

- Both tasks are included.
- Their recurrence rules are preserved.
- Their generated dates are correct.
- No additional or unexpected tasks are affected.
- No task data is lost.

If the dry run differs from the documented results, stop and report the discrepancy before executing the conversion.

If it matches, execute the migration and verify the resulting records.

## 6. Apply migration 005

After the recurring-task migration has completed successfully, apply migration `005`.

Verify the target project before execution and validate its resulting schema and data afterward.

## 7. Deploy Edge Functions

Deploy the two Edge Functions specified in the existing Plan 2 implementation plan.

Before each deployment:

- Confirm the project reference is `meuzkduxttjcuiynsnaa`.
- Review the local function implementation.
- Confirm that required configuration and secrets are available for TEST.
- Never deploy to production.

Verify that both functions are deployed and respond correctly in TEST.

## 8. TEST acceptance checks

Run the complete TEST acceptance checks from the original plan.

Include checks for:

- D-56 — creating and editing employees with departments and managers when organization versions exist.
- D-1 — completed-today counts and planning counts exclude deleted tasks; restoring tasks brings them back.
- Recurring-task conversion and generated dates.
- Permissions and access control.
- Database functions and triggers.
- Storage and attachments.
- Edge Functions.
- Existing functionality that could be affected by the migrations.
- Security advisor baseline and any new warnings.

Compare results with the recorded pre-deployment baseline.

Do not silently dismiss new security warnings or modify unrelated security settings.

## 9. Decisions that must remain unchanged

**P-6 — owner permissions**

Do not invent or change the `owner` role permissions. Preserve the existing configuration until a separate permission decision is provided.

**SMTP**

Do not invent SMTP configuration or attempt to send real emails without approved server settings. Keep the existing TEST inbox behavior.

**D-61**

The two recurring-task conversions are authorized only under the exact-match dry-run condition described above.

## 10. Preserve all completed work

The following work has already been completed locally and tested. Do not overwrite or discard it:

- D-56 implementation and regression tests.
- D-1 fix and regression test.
- TEST backup tool.
- Migration rollback implementations.
- Updated backup and rollback documentation.
- Execution log.
- Audit matrix.
- Acceptance and production-readiness documentation.
- Decisions D-56 through D-65.
- Rollback README.

Previously reported test results:

- 255/255 unit and database tests passed.
- 53/53 Plan 2 tests passed in TEST configuration.
- 265 browser tests passed, 0 failures, 6 previously skipped.
- Lint and build passed.

Re-run appropriate tests after any changes. Do not treat old test results as proof that the new deployment succeeded.

Do not discard uncommitted local changes. Do not reset, clean, or overwrite the repository.

Do not commit or push Git changes unless separately requested. The authorization here is to deploy the approved changes to the TEST Supabase environment.

## 11. Final reporting

Maintain the existing execution log throughout the work.

At completion, provide a clear report containing:

1. Verified TEST project reference.
2. Backup location and verification results.
3. Restore verification results.
4. Each migration applied and its verification result.
5. Recurring-task dry-run and conversion results.
6. Edge Function deployment results.
7. TEST acceptance test results.
8. Any new security warnings.
9. Any remaining blockers or unresolved decisions.
10. Confirmation that production was never accessed.

**Execution rule:** Continue through every authorized step that has satisfied its prerequisites. Do not stop merely because an operation requires investigation or verification. However, never bypass the mandatory backup gate, missing permissions, target verification, or the explicit production restriction.

The objective is to complete and verify the Plan 2 deployment on TEST, not merely to prepare another implementation report.
