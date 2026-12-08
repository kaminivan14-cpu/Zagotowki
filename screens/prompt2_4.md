# FULL TECHNICAL AUDIT, DATABASE VERIFICATION, PLAN 2 COMPLETION AND UI/UX REPAIR

**Project:** Existing application — TEST environment  
**Supabase TEST Project:** `meuzkduxttjcuiynsnaa`  
**TEST URL:** `https://meuzkduxttjcuiynsnaa.supabase.co`

**Objective:** Perform a complete audit of the existing implementation against the approved technical specification and Plan 2 implementation plan, verify the actual TEST database state, finish all missing changes, fix the reported API errors, and correct any functional and UI/UX problems discovered during testing.

This is an implementation and verification task, not just a code review.

You are expected to investigate, implement, deploy to TEST, and verify the results.

---

# 1. CRITICAL RULES AND EXECUTION BOUNDARIES

## 1.1. TEST environment only

All database operations, migrations, API tests, Edge Function deployments and data modifications must target exclusively:

`meuzkduxttjcuiynsnaa`

Before every database write, migration, data conversion, or Edge Function deployment:

1. Independently verify the active Supabase project reference.
2. Confirm it is exactly `meuzkduxttjcuiynsnaa`.
3. Confirm the operation is intended for TEST.
4. Record the operation and its result in the execution log.

Do not rely exclusively on `.env`, environment variable names, or a previously selected project.

**PRODUCTION IS STRICTLY OUT OF SCOPE.**

Never connect to, inspect, modify, deploy to, or execute commands against production.

## 1.2. Backup and rollback protection

Before performing additional TEST database changes:

- Locate and inspect the existing full TEST backup.
- Verify that it contains the database and Storage files.
- Run the backup verification procedure.
- Confirm the backup can be restored and passes comparison checks.

If the existing backup does not provide a verified recovery point for the current partially deployed TEST state, create a fresh backup before continuing.

Do not bypass missing credentials, backup requirements, Supabase confirmation dialogs, or permission restrictions.

If Supabase MCP blocks destructive SQL because it requires an interactive confirmation, use an available properly authenticated Supabase CLI or Dashboard workflow. Do not rewrite, split, obfuscate, or otherwise manipulate SQL merely to evade the confirmation mechanism.

Never expose credentials, JWTs, passwords, or service-role keys in terminal output, logs, screenshots, Git, or documentation.

Do not use the public anon/publishable key as a replacement for privileged database access.

## 1.3. Preserve existing work

Do not discard, reset, or overwrite existing uncommitted changes.

Do not run destructive Git commands.

Do not commit or push changes unless explicitly requested.

Maintain the existing documentation, migration files, rollback scripts, tests and execution history.

---

# 2. REVIEW THE COMPLETE PROJECT SPECIFICATION

Before changing code or database objects, read the complete relevant project documentation.

Inspect:

- Original technical specification.
- Plan 2 implementation plan.
- All approved implementation decisions.
- `AGENTS.md` and repository-specific instructions.
- Database schema and migration history.
- Migration SQL and corresponding rollbacks.
- `docs/implementation/plan2-execution-log.md`.
- Backup and rollback manual.
- Audit matrix.
- Acceptance criteria.
- Production-readiness documentation.
- Decisions D-56 through D-65.
- All related frontend and backend modules.
- Existing test suites and regression tests.

Do not rely solely on the execution log or previous Claude reports. Verify the actual implementation.

## Deliverable: Requirements traceability matrix

Create or update a matrix containing:

| Requirement | Expected behavior | Frontend | Database | API/Edge Function | Tests | Status |
| ----------- | ----------------- | -------- | -------- | ----------------- | ----- | ------ |

Every requirement in the technical specification must have an explicit verification status.

Use these statuses:

- IMPLEMENTED AND VERIFIED
- IMPLEMENTED BUT NOT VERIFIED
- PARTIALLY IMPLEMENTED
- MISSING
- FAILING
- BLOCKED

Do not mark anything as completed merely because corresponding code or migration files exist.

The actual TEST environment and working application must be verified.

---

# 3. COMPLETE DATABASE AUDIT — ACTUAL TEST DATABASE

This is one of the most important parts of the task.

I need confirmation that every database change described in the technical specification and Plan 2 has actually been applied to TEST.

Do not assume that a migration was applied because its file exists or because the local migration history says it was applied.

Inspect the actual PostgreSQL database.

## 3.1. Migration history

The previously reported TEST deployment state was:

| Migration                      | Previously reported status           |
| ------------------------------ | ------------------------------------ |
| `202610280001_shift_functions` | Applied and verified                 |
| `202611190001_work_stage1`     | Applied and verified                 |
| `202611190002_work_trash`      | Not applied                          |
| Subsequent Plan 2 migrations   | Not applied or awaiting verification |

This is a historical snapshot, not the assumed current state.

Recheck everything independently.

Identify:

- All applied migrations.
- All unapplied migrations.
- Partially applied migrations.
- Migration history inconsistencies.
- Objects created manually outside migrations.
- Objects that differ from the expected repository definitions.

Do not blindly reapply previously applied migrations.

## 3.2. Verify all database objects

Compare the actual TEST database with the expected final schema.

Inspect every relevant:

- Table.
- Column.
- Column type.
- Default value.
- NOT NULL constraint.
- Foreign key.
- Unique constraint.
- Check constraint.
- Index.
- Trigger.
- Database function.
- Function signature and argument names.
- Function body.
- Function permissions.
- RLS policy.
- Table grants.
- View.
- Materialized view, where relevant.
- Enum and custom type.
- Sequence.
- Storage bucket.
- Storage access policy.

Check that all new Plan 2 functionality has its required database objects.

Pay special attention to the existing task management system, employee access, organization versions, recurring tasks, trash/archive functionality, comments and checklists.

For database functions, compare actual definitions using PostgreSQL catalog information and `pg_get_functiondef`, rather than comparing only names.

For every expected function, verify its schema, arguments, return type, execution privileges, security mode and search path.

## 3.3. Verify existing data

Compare actual database data with the previously recorded TEST baseline.

The previously reported baseline included:

- 12 employees.
- 53 tasks.
- 17 shift rows.
- 14 shift events.
- 2 legacy recurring tasks.
- Existing organization versions.

Verify the current counts rather than assuming they are unchanged.

Check:

- No unintended deleted records.
- No duplicated records.
- No orphaned foreign keys.
- No invalid employee relationships.
- No lost task data.
- No incorrectly modified task statuses.
- No broken organization-version relationships.
- No duplicate recurring tasks.
- No missing comments or checklist items.

Do not modify existing business data simply to make tests pass.

## 3.4. Compare rollback correctness

Verify that rollback scripts correspond to actual migrations.

Check whether rolling back the Plan 2 migrations restores the expected previous state without destroying archived data.

Do not execute rollbacks against live TEST merely to test them. Use disposable databases and restore-based verification.

---

# 4. FIX THE TWO REPORTED RPC REQUEST FAILURES

These are actual production-facing application errors reproduced against the TEST Supabase project.

Both must be investigated and fixed at their root cause.

## 4.1. First failing request

```http
POST https://meuzkduxttjcuiynsnaa.supabase.co/rest/v1/rpc/tasks_employee_access
```

Response:

```json
{
  "code": "PGRST202",
  "details": "Searched for the function public.tasks_employee_access without parameters or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache.",
  "hint": "Perhaps you meant to call the function public.auth_employee_names",
  "message": "Could not find the function public.tasks_employee_access without parameters in the schema cache"
}
```

## 4.2. Second failing request

```http
POST https://meuzkduxttjcuiynsnaa.supabase.co/rest/v1/rpc/auth_email_access
```

Response:

```json
{
  "code": "PGRST202",
  "details": "Searched for the function public.auth_email_access without parameters or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache.",
  "hint": "Perhaps you meant to call the function public.audit_photo_access",
  "message": "Could not find the function public.auth_email_access without parameters in the schema cache"
}
```

Notice that the second request also showed an empty `Authorization: Bearer` header.

Investigate this separately.

## 4.3. Root-cause investigation

Do not immediately create new database functions or rename frontend calls.

First investigate the entire request path.

Search the repository for:

```text
tasks_employee_access
auth_email_access
auth_employee_names
audit_photo_access
```

Inspect:

- All frontend call sites.
- Supabase client initialization.
- The exact `.rpc()` calls.
- Function argument objects.
- Request JSON bodies.
- Function definitions in every migration.
- Functions currently present in TEST.
- Previously existing functions.
- Function grants and execution permissions.
- RLS policies.
- Authentication/session initialization.
- Any differences between local and TEST configuration.

For each RPC request, establish the following:

1. Is the function supposed to exist in the final database?
2. Is it defined in a migration?
3. Was the migration actually applied to TEST?
4. Does the function exist in `public`?
5. Does the function have exactly the expected argument names and types?
6. Does the frontend send the correct JSON argument names?
7. Is the function exposed through the configured PostgREST schema?
8. Does the calling role have permission to execute it?
9. Does the function use appropriate security settings?
10. Is the PostgREST schema cache stale?

The error message specifically indicates that PostgREST could not find a matching function signature. Do not assume it is necessarily just a cache problem.

## 4.4. Determine the correct fix

Use the findings to identify the actual root cause.

Possible causes include:

- A required migration has not yet been applied.
- The function was never implemented.
- The function name differs between frontend and database.
- The function argument names or types do not match.
- The frontend is passing the wrong request body.
- The function exists in a schema that is not exposed.
- Required execution grants are missing.
- PostgREST has an outdated schema cache.

Apply the correction that matches the approved architecture and technical specification.

If the correct function exists but the cache is stale, refresh PostgREST's schema cache using the supported Supabase procedure, for example:

```sql
NOTIFY pgrst, 'reload schema';
```

Then verify that the endpoint recognizes the function.

Do not use schema-cache refresh as a substitute for implementing a missing function.

Do not replace calls with similarly named functions simply because PostgREST suggests them.

Do not create broad `GRANT EXECUTE` permissions for all roles as a workaround.

Preserve the intended security model and give each function only the minimum required access.

If a compatibility wrapper is necessary, implement it through a proper version-controlled migration, with appropriate security and regression tests.

## 4.5. Investigate the empty Authorization header

For `auth_email_access`, the captured request showed:

```http
Apikey: sb_publishable_...
Authorization: Bearer
```

Investigate:

- Whether the application has an initialized Supabase Auth session when the request is sent.
- Whether the user session is still restoring when the RPC call executes.
- Whether the token is available at the time of the request.
- Whether a manually configured Authorization header overwrites the SDK-managed header.
- Whether the application is using the correct Supabase client instance.
- Whether authentication state changes trigger the necessary request updates.
- Whether this endpoint is intended to work for anonymous or authenticated users.

Determine the intended authentication model from the existing specification and implementation.

If the function requires authenticated access, ensure requests are issued only when a valid authenticated session is available.

If the function is intentionally available to anonymous users, preserve that design securely with appropriate grants and RLS/security rules.

Use the standard Supabase client authentication mechanisms.

Never hardcode a service-role key or user access token in the frontend.

Do not log real JWT values. Only record whether a token is present and sanitized authentication state information.

## 4.6. Required RPC tests

Both endpoints must be tested against the actual TEST API after the fix.

Test:

- Correct request payload.
- Correct argument names and types.
- Expected successful response.
- Missing authentication.
- Valid authenticated session.
- Appropriate access-denied behavior.
- Unauthorized employee access.
- Invalid inputs.
- Empty or missing parameters.
- Relevant RLS restrictions.

Verify that the application no longer receives PGRST202.

Verify that the results are correct, not merely that the HTTP status is 200.

Add regression tests so the same problem cannot silently return.

---

# 5. FINISH ALL REMAINING PLAN 2 MIGRATIONS

After the database audit and backup verification, complete all remaining migrations according to the canonical execution order documented in the original plan.

The previously reported remaining work included:

- `202611190002_work_trash`
- Subsequent stage migrations, including 003 and 004.
- Legacy recurring-task migration.
- Migration 006 — `ORG_USE_VERSION` fix.
- Migration 007.
- Migration 005.
- Migration 008 — owner to administrator.
- Any additional required changes identified in the approved plan.

Do not infer the order from this list if the original approved plan specifies a different dependency order.

Before each migration:

1. Verify the project reference.
2. Inspect the SQL.
3. Check its prerequisites.
4. Check the migration history.
5. Review the rollback.
6. Apply it through an authorized workflow.
7. Verify actual database objects and behavior afterward.

Pay particular attention to migration 002.

Its previous execution was blocked by Supabase's interactive confirmation requirement because of a DELETE statement inside a purge function.

Do not bypass the safeguard.

Use an authorized execution method with the required confirmation.

## Recurring tasks

Perform a dry run before converting legacy recurring tasks.

The previously identified tasks were:

- ID 2 — `wefds`, monthly on the 15th.
- ID 3 — `TASK12`, every two weeks, Monday through Wednesday.

The conversion was authorized only if the dry run matches the documented results exactly.

Verify dates, recurrence rules, generated instances, and data preservation.

If the dry run differs, stop the conversion and report the discrepancy.

## Migration 008 and owner permissions

P-6, concerning the `owner` role permissions, was previously left unresolved.

Do not independently invent or modify owner permissions.

Inspect migration 008 and the approved decision documentation.

Only apply its owner-to-administrator changes if their exact behavior is explicitly authorized and does not introduce unapproved permission changes.

If P-6 conflicts with migration 008, isolate that migration and report the precise conflict rather than silently changing permissions.

---

# 6. COMPLETE FUNCTIONAL AUDIT OF THE APPLICATION

After the required migrations are completed, test the entire affected application.

Do not limit testing to whether individual API calls return successful responses.

Verify complete user workflows from the UI through frontend logic, backend/API, database and back to the UI.

Pay particular attention to:

## Tasks

- Create tasks.
- Edit tasks.
- Delete tasks.
- Restore deleted tasks.
- Permanent deletion according to the approved retention policy.
- Task details.
- Task status changes.
- Task filtering.
- Planning counts.
- Completed-today counts.
- Task access by employee.
- Task access by manager and administrator.

Verify that deleted tasks are excluded from active counts and that restoring them brings them back.

## Checklist

- Add checklist items.
- Edit checklist items.
- Delete checklist items.
- Reorder items, if supported.
- Mark items complete or incomplete.
- Persist changes after refreshing the page.
- Verify permissions.

## Comments

- Add comments.
- Edit comments.
- Delete comments.
- Verify authorization.
- Verify that changes persist and display correctly.

## Employees

- Create employees.
- Edit employees.
- Assign departments.
- Assign managers.
- Change employee details.
- Validate department and manager relationships.
- Verify organization-version behavior.

Pay particular attention to D-56.

## Organization structure

Verify:

- Existing organization versions.
- Scheduled versions.
- Same-day structural changes.
- Employee assignment changes.
- Manager relationships.
- Historical consistency.
- Correct behavior when organization versions exist.

## Trash and archive

Verify:

- Deleted records appear in the correct location.
- Restoration works.
- Permanent deletion follows the specified rules.
- The 30-day purge logic behaves correctly.
- Archived data remains available according to the approved retention policy.

## Recurring tasks

Verify:

- Recurrence creation.
- Recurrence editing.
- Recurrence dates.
- Generation of future instances.
- Weekday restrictions.
- Monthly recurrence.
- Biweekly recurrence.
- Duplicate prevention.
- Editing and deleting recurring series.

## Shifts and other existing functionality

Regression-test the existing shift system and other application features affected by shared database functions or permissions.

Do not break existing functionality while implementing Plan 2.

---

# 7. UI/UX AUDIT AND IMPROVEMENTS

Perform a visual and interaction audit of all affected application screens.

Do not assume that the application is complete because backend tests pass.

Use the existing project design system and component architecture.

Preserve the established product identity.

Do not introduce an unrelated visual redesign.

## 7.1. Layout and visual consistency

Inspect:

- Page layouts.
- Navigation.
- Sidebars.
- Headers.
- Tables.
- Forms.
- Dialogs.
- Drawers.
- Dropdowns.
- Context menus.
- Filters.
- Search.
- Action buttons.
- Status indicators.
- Empty states.
- Loading states.
- Error states.

Correct:

- Misaligned elements.
- Inconsistent spacing.
- Incorrect sizing.
- Overflow.
- Clipped content.
- Poor text hierarchy.
- Inconsistent button styles.
- Inconsistent colors.
- Unclear actions.
- Duplicated UI elements.
- Broken responsive layouts.

## 7.2. Responsive behavior

Test at:

- Large desktop.
- Standard desktop.
- Tablet.
- Mobile.

Ensure that important functionality remains available and usable at every supported breakpoint.

Tables, filters, forms, dialogs and navigation must not become unusable on smaller screens.

## 7.3. Interaction and usability

Review whether users can clearly understand:

- What action they are performing.
- Which record they are editing.
- Whether changes have been saved.
- Whether an operation succeeded.
- Why an operation failed.
- Whether an action is reversible.
- Whether they have sufficient permissions.

Implement appropriate:

- Loading indicators.
- Success feedback.
- Error messages.
- Confirmation dialogs for destructive operations.
- Disabled states.
- Form validation.
- Empty states.
- Retry behavior.

Do not show success notifications before the underlying operation has actually succeeded.

Do not silently ignore errors.

## 7.4. Consistency

Ensure all screens use consistent behavior for:

- Create/edit operations.
- Delete/restore operations.
- Confirmation dialogs.
- Validation messages.
- Permissions.
- Loading and error states.
- Pagination and filters.
- Date and time presentation.

Use the project's existing localization and formatting conventions.

---

# 8. AUTHORIZATION AND SECURITY AUDIT

Verify security at both database and application levels.

Inspect:

- RLS policies.
- Function execution permissions.
- SECURITY DEFINER functions.
- Function search paths.
- Storage policies.
- Employee access restrictions.
- Manager access restrictions.
- Administrator access.
- Owner access.
- Authentication requirements.
- Edge Function authentication.
- Exposed endpoints.
- Secrets configuration.

Test users with different permission levels.

Ensure a regular employee cannot access information belonging to another employee unless explicitly allowed by the specification.

Ensure users cannot bypass frontend permissions through direct API requests.

Do not weaken RLS to make an endpoint work.

Do not expose database secrets or privileged operations through the frontend.

Compare the current security advisor results with the previously recorded baseline.

Report new warnings separately from pre-existing warnings.

Preserve the previously existing security settings unless a specific approved change is necessary.

Keep SMTP on the TEST sink configuration until real SMTP settings are explicitly provided.

---

# 9. EDGE FUNCTIONS AND INTEGRATIONS

Inspect both Edge Functions required by Plan 2.

Verify:

- Correct implementation.
- Correct authentication.
- Correct authorization.
- Correct input validation.
- Error handling.
- Database access.
- Secret handling.
- Deployment configuration.
- Compatibility with the updated database schema.

Deploy to TEST only.

Generate any required maintenance secret securely using an approved method.

Do not print secrets or commit them.

Verify actual deployed function behavior using real TEST requests.

If an application URL is required for invitation links and is missing, identify the specific missing setting and request it rather than inventing a value.

---

# 10. AUTOMATED TESTING AND REGRESSION

Run the relevant existing test suites and add tests where coverage is missing.

Previously reported results included:

- 257/257 unit and database tests passing.
- 53/53 Plan 2 tests passing in TEST configuration.
- 265 browser tests passing, with 6 previously skipped.
- Lint passing.

These are historical results only.

Run tests against the final implementation.

Required checks:

- Unit tests.
- Database tests.
- Migration tests.
- Rollback tests on disposable databases.
- RPC integration tests.
- Authentication and authorization tests.
- Edge Function tests.
- Browser/E2E tests.
- Responsive UI checks.
- Regression tests for existing functionality.
- Lint.
- Build.

Do not silently increase the number of skipped tests.

Investigate existing skips and determine whether any are relevant to the changed functionality.

Do not claim success if tests were skipped or could not be executed without documenting that fact.

---

# 11. PERFORMANCE AND CODE QUALITY

During the audit, also identify and correct:

- Duplicate database requests.
- Unnecessary API calls.
- N+1 query problems.
- Excessive re-rendering.
- Missing loading/cancellation handling.
- Race conditions.
- Stale frontend state.
- Inefficient filtering.
- Missing pagination where needed.
- Unnecessary database function calls.
- Poor error handling.
- Unhandled asynchronous operations.

Preserve the existing architecture unless there is a documented reason to change it.

Do not introduce unnecessary new dependencies.

Avoid implementing temporary workarounds for issues that should be fixed at the source.

---

# 12. EXECUTION STRATEGY

Work through the following stages:

**Stage A — Audit**

- Read all project documentation.
- Inspect the complete repository.
- Determine actual TEST database state.
- Create the requirements traceability matrix.
- Identify missing and incorrect functionality.
- Investigate both RPC errors.

**Stage B — Database verification**

- Verify backup and recovery point.
- Compare migrations and actual schema.
- Identify missing tables, columns, functions, triggers, policies and permissions.
- Check data integrity.
- Determine the exact root cause of each missing RPC.

**Stage C — Repairs**

- Fix frontend/backend RPC integration.
- Correct missing or incorrect database functions.
- Correct authentication/session handling.
- Complete all authorized migrations in the approved order.
- Perform the recurring-task conversion.
- Deploy required Edge Functions.

**Stage D — Functional verification**

- Test all affected modules.
- Verify actual database behavior.
- Test authorization and data isolation.
- Run API integration tests.
- Test complete user workflows.

**Stage E — UI/UX**

- Audit all affected screens.
- Correct visual and interaction problems.
- Verify responsive behavior.
- Improve loading, error and success states.

**Stage F — Final acceptance**

- Run the complete test suite.
- Verify all database changes.
- Compare actual TEST state with the technical specification.
- Update documentation and execution logs.
- Produce a final acceptance report.

Do not stop after Stage A and return only a list of problems.

Implement all safe, authorized corrections and continue through the stages.

If a genuine blocker occurs, explain the exact blocker and continue with independent work that does not depend on it. Never bypass security or backup prerequisites.

---

# 13. FINAL ACCEPTANCE CRITERIA

The task is not complete until all of the following are verified:

1. All requirements in the technical specification are accounted for.
2. All authorized Plan 2 migrations are applied to TEST.
3. The actual TEST database schema matches the approved expected schema.
4. All expected database functions, tables, columns, constraints, triggers, indexes and policies exist and work correctly.
5. Existing data has been preserved.
6. Both reported RPC errors are fixed at their root cause.
7. `tasks_employee_access` works correctly through the actual application API.
8. `auth_email_access` works correctly through the actual application API.
9. Authentication and authorization behave as specified.
10. Recurring tasks have been converted and verified without data loss.
11. Both Edge Functions are deployed and verified.
12. All affected application workflows work correctly.
13. UI/UX problems discovered during testing are corrected.
14. Responsive behavior is verified.
15. Existing functionality continues to work.
16. Security checks pass without unapproved weakening of permissions.
17. Automated tests, lint and build results are documented.
18. Documentation, decision records and execution logs reflect the actual final state.
19. A verified rollback/recovery path exists.
20. Production remains completely untouched.

# 14. FINAL REPORT

At the end, provide a detailed report with:

### A. Overall status

- Completed.
- Partially completed.
- Blocked.

### B. Technical specification compliance

List every requirement and its actual verification result.

### C. Database

Provide a table with:

| Object / Migration | Expected state | Actual TEST state | Verification | Status |
| ------------------ | -------------- | ----------------- | ------------ | ------ |

Include all relevant tables, columns, functions, policies, triggers, indexes and constraints.

### D. RPC errors

For both failing requests, document:

- Root cause.
- Files changed.
- Database changes.
- Authentication changes, if any.
- Tests performed.
- Actual successful response verification.

### E. Functional corrections

List what was fixed and which user workflows were tested.

### F. UI/UX corrections

List modified screens, components, responsive improvements and interaction fixes.

### G. Security

Report permissions, RLS, function grants, security advisor differences and unresolved issues.

### H. Testing

Provide actual test counts, passed tests, failed tests and skipped tests.

### I. Remaining blockers

List only genuine unresolved issues, with exact reasons and the steps needed to resolve them.

### J. Production safety

Explicitly confirm:

`PRODUCTION NOT ACCESSED — NO PRODUCTION CHANGES MADE.`

---

**FINAL INSTRUCTION**

I need a fully functioning application backed by a correctly updated TEST database, not just code that compiles or migrations that appear successful.

Verify the actual database, actual API responses and actual application behavior.

Fix the root causes, not just the visible symptoms.

Do not mark any feature as complete without evidence.

Do not stop after reporting findings. Implement all authorized fixes, deploy them to TEST, and complete the acceptance checks.

The final result must match the approved technical specification and Plan 2 requirements end to end.
