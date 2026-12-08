# IMPLEMENTATION TASK: COMPLETE PLAN 2 / TASK 2 REMEDIATION AND TEST VERIFICATION

## 1. Objective

You are acting as the implementation engineer responsible for completing the remaining work identified during the independent audit of Plan 2 and Task 2.

This is an implementation task, not another audit-only task.

You must:

1. Review the complete `plan2.md` and `task2.md` documents.
2. Review the previous implementation, database migrations, Edge Functions, frontend changes, test reports, and audit findings.
3. Implement all outstanding fixes described in this task.
4. Apply the necessary database changes to the TEST Supabase project.
5. Configure and verify the automatic maintenance scheduler.
6. Add regression tests covering the identified problems.
7. Run the relevant automated and manual verification.
8. Update the implementation documentation and provide a clear completion report.

The objective is to bring the implementation into compliance with the approved Plan 2 and Task 2 requirements, not merely to make the current tests pass.

Do not stop after identifying problems. Implement and verify everything that can be completed under the constraints below.

---

## 2. Environment and mandatory restrictions

### 2.1. Supabase environment

The ONLY Supabase project you are authorized to modify is:

- Project reference: `meuzkduxttjcuiynsnaa`
- Environment: TEST / UAT
- Supabase URL: `https://meuzkduxttjcuiynsnaa.supabase.co`

Before every remote database operation, verify that the active Supabase project is exactly `meuzkduxttjcuiynsnaa`.

Do not rely solely on a project name, dashboard label, environment variable name, or previous CLI session. Verify the actual project reference.

If the active project reference does not match, stop the remote operation immediately.

### 2.2. Production protection

**PRODUCTION IS STRICTLY OUT OF SCOPE.**

You must not:

- Connect to the Production Supabase project.
- Apply migrations to Production.
- Modify Production database objects, data, policies, secrets, functions, or scheduled jobs.
- Deploy Edge Functions to Production.
- Change Production environment variables or secrets.
- Use Production credentials to test TEST functionality.
- Perform any operation that could affect Production.

The task is limited to TEST and local development.

### 2.3. TEST database backup prerequisite

The TEST database contains only development and test data created during the development process. It does not contain real business or production data.

**A verified backup is NOT required before making changes to the TEST database.**

Do not block implementation or request a backup before proceeding.

You are authorized to make the necessary changes directly to the TEST database, including:

- Applying new TEST migrations.
- Updating database functions.
- Updating database policies and access controls.
- Updating database schema.
- Creating or updating scheduled jobs.
- Configuring the TEST maintenance scheduler.
- Updating TEST-only Supabase configuration and secrets where the required values are available.

However:

- Verify the project reference before every remote database operation.
- Review migrations and potential side effects before applying them.
- Do not blindly apply legacy migrations.
- Do not rewrite migration history just to make it appear complete.
- Do not permanently delete existing TEST business records merely to demonstrate that cleanup works.
- Use disposable test records for destructive tests.
- Keep a precise record of every database change applied.

### 2.4. Git restrictions

Do not:

- Create Git commits.
- Push branches.
- Create or merge pull requests.
- Reset the repository.
- Discard existing modifications.
- Overwrite unrelated changes made by another developer.

Before modifying files:

1. Inspect `git status`.
2. Identify existing uncommitted modifications.
3. Identify files that are already modified by another developer.
4. Preserve all unrelated changes.

You may make the required local implementation changes, but do not commit or push them.

### 2.5. Frontend deployment restrictions

**Do not deploy the frontend.**

Do not deploy the application to:

- Vercel.
- Production hosting.
- Any external frontend hosting environment.
- Any other server.

Frontend changes must remain local in the repository so another developer can review them in Git before deployment.

You may run local builds and tests, including the UAT build, but do not publish or deploy the result.

### 2.6. Security restrictions

Never:

- Put Supabase `service_role` keys in frontend code.
- Put `sb_secret_` credentials in frontend code.
- Expose privileged JWTs.
- Print SMTP passwords, API tokens, private keys, or other secrets in logs or final reports.
- Weaken RLS policies or grant broader access merely to make a test pass.
- Introduce unauthenticated access to protected functions.
- Hardcode privileged credentials in source code or migrations.

Use Supabase secrets or another appropriate secure configuration mechanism for privileged server-side credentials.

---

## 3. Mandatory initial investigation

Before implementing anything, inspect the complete project state.

Read:

- `plan2.md`
- `task2.md`
- All relevant implementation documentation.
- Previous audit reports.
- Existing migration files.
- Current Supabase migration history.
- Relevant SQL functions and policies.
- Relevant Edge Functions.
- Frontend employee management screens.
- Task details, attachments, activity, trash, and restore logic.
- Authentication and logout handling.
- Existing automated tests.

Locate the actual files in the repository if their paths differ from the expected names.

Do not assume that the previous implementation report is fully accurate. Verify the current repository and TEST database state.

Pay particular attention to existing changes from other developers. Do not overwrite or revert their work.

### 3.1. Existing verification baseline

The previous audit reported:

- Database/unit tests: 279 passed out of 279.
- Browser tests: 282 passed, 0 failed.
- Six pre-existing skipped browser tests related to Schedule/Reports workspace tests.
- Lint: clean.
- `build:uat`: successful.

Use these results as the previous baseline.

Run the relevant test suites again after the changes. New tests are expected, so the total test count may increase.

Do not remove or weaken existing tests to obtain a successful result.

Document any differences from the previous baseline and explain any remaining failures or skips.

---

# 4. Fix security issue: access to trashed task data

## 4.1. Problem

The audit identified a security issue involving tasks moved to the trash.

After a task is moved to trash, users who previously had access to the task may still be able to:

- Access task attachments.
- Read the full task activity history.
- Retrieve attachment metadata or signed URLs through paths that should no longer be accessible.

The `tasks_details` behavior is already correct: it returns only the appropriate deleted-task message.

However, the following paths require investigation and correction:

- `task_file_read`
- `tasks_storage_select`
- `tasks_events`

The security rule must be enforced on the server/database/storage authorization layer, not just in the frontend.

## 4.2. Required implementation

Inspect all relevant database functions, policies, storage policies, views, and related authorization logic.

Enforce the following behavior:

1. A user must not be able to retrieve attachments belonging to a trashed task unless the approved requirements explicitly grant that user access to the trash.
2. A user must not be able to read the full activity history of a trashed task through `tasks_events` unless explicitly authorized by the approved trash-access rules.
3. A user must not be able to obtain a new signed URL for an attachment belonging to a trashed task through an unauthorized path.
4. Hiding attachments or activity in the UI is not sufficient.
5. Existing authorization rules for active tasks must remain intact.
6. Restoring a task must restore the appropriate access according to the original permissions.
7. Permanent deletion must prevent further access to associated files and activity.

Use the existing authorization model and organization boundaries. Do not introduce broader permissions.

If the system has a specific approved role or permission for viewing trashed tasks, preserve that behavior. Do not invent a new permission model.

## 4.3. Required regression tests

Add tests covering at least:

- Authorized user accessing an active task attachment.
- Unauthorized user accessing an active task attachment.
- User attempting to access an attachment after the task is moved to trash.
- User attempting to retrieve attachment metadata after trashing.
- User attempting to obtain a signed URL for a trashed task attachment.
- User attempting to read activity history after trashing.
- User with explicitly approved trash access, if such access is supported by the requirements.
- Access after restoring the task.
- Access after permanent deletion.
- Cross-organization access attempts.
- Anonymous access attempts.

Tests must verify actual server/database authorization behavior, not merely frontend visibility.

## 4.4. Acceptance criteria

This issue is complete only when:

- Unauthorized attachment access is denied server-side for trashed tasks.
- Unauthorized activity access is denied server-side for trashed tasks.
- Signed URLs cannot be obtained through unauthorized paths.
- Active task access still works as expected.
- Restore behavior works correctly.
- Permanent deletion behavior works correctly.
- Regression tests cover the above cases.

---

# 5. Implement and configure the automatic maintenance scheduler

## 5.1. Problem

The `tasks-maintenance` Edge Function exists, but the audit found no corresponding scheduled job that automatically invokes it.

The only identified `pg_cron` job was related to organization structure.

Consequently, the following functionality is not reliably automated:

- Daily generation of recurring task instances.
- Automatic permanent deletion of tasks that have remained in trash for 30 days.

Manual invocation of the Edge Function is not sufficient.

## 5.2. Required investigation

Inspect:

- The existing `tasks-maintenance` Edge Function.
- Its authentication mechanism.
- Existing environment variables and secrets.
- Existing `pg_cron` configuration.
- Available `pg_net` functionality.
- Supabase Vault or the existing secure secret-storage mechanism.
- Existing scheduler patterns elsewhere in the project.
- Existing maintenance execution logging.
- Existing recurring task generation logic.
- Existing trash cleanup logic.

Follow the architecture already used by the project wherever appropriate.

Do not create a second competing maintenance implementation if the existing Edge Function is designed to handle both operations.

## 5.3. Required scheduler implementation

Configure a scheduled job in the TEST database that automatically invokes `tasks-maintenance`.

The job must:

1. Run automatically every day.
2. Invoke the correct TEST Edge Function URL.
3. Authenticate securely.
4. Never expose the maintenance secret to the frontend.
5. Never place privileged credentials in publicly accessible database objects.
6. Prevent unauthorized invocation.
7. Record execution attempts and results.
8. Handle failed executions and retries safely.
9. Prevent overlapping execution from causing duplicate task generation or inconsistent cleanup.
10. Be idempotent.

### Timezone requirements

The intended schedule must follow `Europe/Warsaw` local time.

Inspect the actual `pg_cron` timezone configuration and available capabilities before implementing the schedule.

Account for daylight-saving-time changes.

Do not silently assume that a fixed UTC cron expression always corresponds to the same Warsaw local time.

If the existing scheduler does not support a reliable local-time schedule, implement an appropriate approach that guarantees the maintenance operation runs once per Warsaw calendar day.

Document the actual schedule and how timezone changes are handled.

### Security requirements

Use the existing secure Edge Function authorization architecture.

The maintenance endpoint must reject:

- Missing secrets.
- Invalid secrets.
- Invalid authentication.
- Unauthorized external invocations.

Use a secure TEST-only secret.

Do not print the secret in logs or in the final report.

Do not weaken existing Edge Function authentication to make scheduling easier.

## 5.4. Recurring task generation

Verify that daily maintenance correctly generates recurring task instances according to the approved Plan 2 and Task 2 requirements.

Check:

- Recurrence rules.
- Correct date calculations.
- Timezone handling.
- Duplicate prevention.
- Generation boundaries.
- Task ownership and organization boundaries.
- Handling of inactive or archived templates.
- Handling of deleted or disabled recurring definitions.
- Idempotency when the same maintenance operation runs more than once.
- Concurrency behavior.

Do not generate duplicate instances if the scheduler executes repeatedly or a previous execution is retried.

Preserve the behavior required by the original plan and technical specification.

## 5.5. Automatic trash cleanup

Implement and verify automatic permanent deletion for tasks that have remained in trash for 30 days.

Requirements:

1. A task must be eligible for permanent deletion only after the approved 30-day retention period.
2. Use the correct deletion timestamp, not an unrelated task creation or update timestamp.
3. Do not delete tasks that have been restored.
4. Do not delete tasks that are still active.
5. Do not delete records outside the approved organization's scope.
6. Clean up related attachments and storage objects correctly.
7. Clean up dependent records in a safe order.
8. Preserve the integrity of related data.
9. Make cleanup retry-safe.
10. Avoid duplicate or conflicting cleanup operations.
11. Record the result of cleanup operations.

Pay particular attention to partial failures when deleting storage objects and related database records.

If storage deletion fails, the next maintenance execution must be able to retry safely without leaving the application in an inconsistent state.

Do not permanently delete real existing TEST business records to demonstrate this behavior.

Use isolated disposable test records with controlled timestamps or an equivalent safe test setup.

## 5.6. Execution history and observability

There must be a way to verify whether the scheduled maintenance job actually ran.

Implement or reuse execution history that provides enough information to establish:

- When execution started.
- When execution finished.
- Whether execution succeeded or failed.
- Which maintenance operations ran.
- Whether recurring tasks were generated.
- Whether trash cleanup processed any records.
- Whether errors occurred.

Do not log secrets, tokens, or sensitive data.

## 5.7. Scheduler acceptance criteria

This item is complete only when:

- The scheduled job exists in the TEST database.
- The schedule is configured for the intended Warsaw local-time behavior.
- The scheduler invokes the correct TEST Edge Function.
- Authentication works without exposing secrets.
- The Edge Function accepts valid scheduler requests.
- Invalid or missing credentials are rejected.
- Recurring tasks are generated automatically.
- Duplicate generation is prevented.
- Tasks in trash for at least 30 days are eligible for cleanup.
- Restored and active tasks are preserved.
- Storage cleanup works correctly.
- Execution history confirms successful operation.

Do not report the scheduler as complete merely because the cron job was created. Verify an actual successful execution.

---

# 6. Fix employee creation and email validation

## 6.1. Problem: duplicate employee creation forms

The audit identified multiple employee creation entry points:

- The new Plan 2 employee creation form.
- An older employee creation form in the existing employees screen.

This violates the single-form requirement described in РБ-028.

## 6.2. Required frontend implementation

Inspect all employee creation screens, dialogs, routes, buttons, menus, and other entry points.

There must be one canonical employee creation workflow.

Requirements:

1. Preserve the approved Plan 2 employee creation form.
2. Remove or redirect obsolete employee creation entry points.
3. Prevent users from creating employees through the old form.
4. Preserve legitimate employee editing functionality.
5. Preserve employee management functionality.
6. Preserve existing permissions and role restrictions.
7. Avoid breaking unrelated employee workflows.
8. Do not remove fields or business logic that remain required by Plan 2 or Task 2.

Do not merely hide a duplicate button while leaving another accessible creation route.

Verify that every route and action that can create an employee uses the canonical workflow.

Frontend changes must remain local. Do not deploy the frontend.

## 6.3. Problem: email is required only in the UI

The audit found that `ea_employee_save` can accept an employee without an email address.

This means the requirement is enforced only at the frontend level and can be bypassed through direct RPC/database calls.

## 6.4. Required server-side implementation

Make email mandatory in the database/server-side employee creation and update paths.

At minimum:

- `ea_employee_save`
- Any other function or endpoint capable of creating or updating employees.

Requirements:

1. Reject missing email values.
2. Reject empty or whitespace-only values.
3. Normalize email input consistently.
4. Trim leading and trailing whitespace.
5. Apply the project's established email normalization rules.
6. Validate the email format using the project's existing conventions.
7. Enforce the required uniqueness rules.
8. Return an appropriate, understandable error.
9. Do not rely exclusively on frontend validation.
10. Preserve the existing employee authorization model.
11. Do not weaken RLS or grant additional permissions.

Before enforcing uniqueness, inspect the existing uniqueness behavior and data model. Do not introduce a constraint that incorrectly prevents legitimate users or organizations from having the same email where the requirements permit it.

### Existing employee records

The previous audit identified that many active TEST employees have no email address.

Do not invent email addresses.

Do not automatically populate missing emails with fake values.

Do not modify existing employee records merely to make the new validation pass.

Implement validation for new creation and relevant updates while preserving existing records. If an existing record without an email is edited, follow the approved requirements and document the behavior.

Preserve existing PIN sign-in and other authentication behavior where applicable. Do not break active manager access or existing login flows.

## 6.5. Required regression tests

Add tests for:

- Employee creation with a valid email.
- Employee creation with no email.
- Employee creation with an empty email.
- Employee creation with whitespace-only email.
- Invalid email format.
- Email normalization.
- Duplicate email according to the approved uniqueness scope.
- Unauthorized employee creation.
- Employee editing.
- Existing employees without emails.
- Existing PIN sign-in behavior.
- Attempts to bypass frontend validation through direct RPC calls.

## 6.6. Acceptance criteria

- Only one employee creation workflow remains accessible.
- Employee editing and legitimate management functionality continue to work.
- Every server-side employee creation path enforces mandatory email validation.
- Direct RPC calls cannot bypass the requirement.
- Existing authentication behavior remains intact.
- Regression tests pass.

---

# 7. Fix the Show Closed state after logout and account changes

## 7.1. Problem

The audit identified that the Show Closed state is not reliably reset after logout from other application modules.

This can result in stale UI state being retained when the user signs out or another account signs in.

## 7.2. Required investigation

Inspect:

- The state owner for Show Closed.
- How the state is stored.
- Whether the value is persisted.
- Authentication state listeners.
- Logout flows.
- Account switching.
- New sign-in initialization.
- Module navigation and workspace lifecycle.

Identify why the state survives the relevant authentication transitions.

## 7.3. Required implementation

The Show Closed state must be reset at the correct authentication lifecycle boundaries.

Requirements:

1. Reset the state on successful logout.
2. Reset the state when the authenticated account changes.
3. Ensure a newly authenticated user does not inherit the previous user's state.
4. Handle logout initiated from other modules, not only from the current task module.
5. Preserve normal navigation behavior.
6. Do not reset the state merely because the user navigates between screens or modules.
7. Avoid unnecessary resets during ordinary widget rebuilds.
8. Avoid regressions in existing Phoenix restart and language-change behavior.

Use the existing application architecture and state management approach.

Do not introduce Provider or Riverpod if the project explicitly avoids them.

Do not introduce unnecessary application restarts.

## 7.4. Required regression tests

Test:

- Show Closed enabled, followed by logout.
- Show Closed disabled, followed by logout.
- Logout initiated from another module.
- Login with a different account.
- Account switching.
- Normal navigation between screens.
- Normal navigation between modules.
- Application rebuild.
- Existing language-change/Phoenix restart behavior.

## 7.5. Acceptance criteria

- Logout resets the state.
- A different account does not inherit the previous account's state.
- Normal navigation does not reset the state unexpectedly.
- Existing restart and language-change behavior remains intact.

---

# 8. Configure TEST SMTP and verify invitation email delivery

## 8.1. Existing problems

The previous audit identified:

- `MAIL_TRANSPORT=sink`.
- No real email delivery.
- `INVITATION_APP_URL` pointing to an SSO-protected Preview environment.
- `APP_URL` pointing to a URL that returns HTTP 410.
- No TEST inbox messages.

As a result, the invitation flow has not been verified end to end.

## 8.2. Required investigation

Inspect:

- Current Edge Function email implementation.
- Current mail transport configuration.
- Supabase secrets.
- Invitation generation.
- Invitation token validation.
- Invitation expiration.
- `INVITATION_APP_URL`.
- `APP_URL`.
- Redirect URL validation.
- Existing TEST frontend URLs.
- Existing email templates.
- Existing email delivery logs.

Determine which configuration values are currently available and which are missing.

Do not assume that an existing Preview URL is usable.

Do not use a Production URL for TEST invitation links.

## 8.3. SMTP implementation and configuration

Configure the TEST environment to use real SMTP delivery instead of `sink`, provided the required credentials and configuration are available.

Use only TEST-approved SMTP credentials.

Store credentials securely as Supabase secrets or through the existing secure configuration mechanism.

Never:

- Hardcode SMTP credentials.
- Print SMTP passwords.
- Put SMTP credentials into frontend configuration.
- Commit credentials to Git.
- Reuse Production credentials without explicit authorization.

Use the existing email implementation and configuration conventions wherever possible.

Do not create a separate email delivery mechanism if the existing architecture already supports SMTP.

## 8.4. Missing SMTP credentials

If SMTP credentials are not available in the existing secure environment, do not invent them.

Do not use fake credentials.

Do not claim that SMTP is configured.

Report exactly which values are required from the user, without exposing any existing secret values.

The required information may include:

- SMTP host.
- SMTP port.
- SMTP username.
- SMTP password.
- Sender email address.
- Sender display name.
- TLS/SSL requirements, if applicable.

Do not ask for credentials that are already available through the existing secure configuration.

If credentials are missing, continue all other work and leave the SMTP configuration clearly documented as an external prerequisite.

## 8.5. TEST application URL

A usable TEST application URL is required for a real invitation flow.

Inspect whether an existing deployed TEST or Preview URL is available and usable without deploying the frontend.

Do not deploy the frontend to create a URL.

Do not use the existing URL if it returns HTTP 410 or requires an inaccessible SSO flow that prevents the intended invitation journey.

If no usable TEST application URL exists, document this as an external blocker.

Do not claim that invitation delivery and acceptance work end to end without verifying the real flow.

## 8.6. Required email verification

Where credentials and a usable TEST URL are available:

1. Configure the TEST SMTP transport.
2. Trigger a real TEST invitation.
3. Verify successful SMTP delivery.
4. Verify that the email contains the correct TEST invitation link.
5. Verify the link opens the intended TEST application.
6. Verify invitation token validation.
7. Verify expiration handling.
8. Verify successful invitation acceptance.
9. Verify invalid and reused tokens are rejected.
10. Confirm no Production URL or credentials are used.

A successful SMTP API response alone is not sufficient to claim that the email was received.

Verify actual delivery or receipt wherever access to the test mailbox is available.

If mailbox access is unavailable, clearly distinguish successful SMTP submission from confirmed mailbox receipt.

---

# 9. Database migrations and migration history

## 9.1. Migration principles

Implement database changes through new forward migrations wherever possible.

Requirements:

- Do not modify historical migrations that have already been applied.
- Do not rewrite historical migration files to hide discrepancies.
- Do not blindly reapply legacy migrations.
- Do not apply migrations out of order without a documented technical reason.
- Do not change Production migration history.
- Keep TEST schema and repository migration files consistent.

Each new migration must have an appropriate unique timestamp and descriptive name.

## 9.2. Migration history discrepancy

The previous audit identified six migrations that appear to have their schema changes present in TEST but are absent from the migration history:

- `202610260001`
- `202610260002`
- `202611110001`
- `202611120001`
- `202611120002`
- `202611140001`

Do not simply insert rows into `supabase_migrations.schema_migrations` to make these migrations appear applied.

For each migration:

1. Inspect the complete migration SQL.
2. Inspect the current TEST schema.
3. Determine whether all intended changes are already present.
4. Determine whether the changes were applied manually or through another mechanism.
5. Compare the actual database objects with the intended migration state.
6. Identify any partial application or differences.
7. Determine whether any correction is necessary.

Only reconcile migration history when there is sufficient evidence that the exact corresponding migration effects are already present.

If reconciliation is not safe or cannot be proven, document the discrepancy and leave the history unchanged.

## 9.3. Rollback and recovery

For new migrations, provide an appropriate rollback or recovery script where technically possible.

Document any changes that cannot be safely reversed automatically.

Do not perform destructive rollback operations against existing TEST business data.

For functions, policies, scheduler configuration, and schema changes, provide a clear rollback strategy.

---

# 10. Security review

During implementation, preserve the existing security model and review all affected authorization paths.

At minimum, verify:

- RLS remains enabled on relevant exposed tables.
- Unauthorized users cannot access private application tables.
- `app_private` remains inaccessible to ordinary clients.
- Sensitive functions remain protected.
- `SECURITY DEFINER` functions retain appropriate fixed `search_path` settings.
- Functions do not expose data across organizations.
- Storage policies enforce task and organization permissions.
- Edge Functions retain their authentication guards.
- The maintenance secret is not publicly accessible.
- Frontend bundles contain no privileged credentials.
- Employee email validation cannot be bypassed through RPC.
- Trashed task data cannot be accessed through alternative paths.

The previous audit examined 26 `SECURITY DEFINER` functions in detail out of 270 total functions.

Do not claim that all functions have been audited unless they have actually been reviewed.

For affected functions, inspect their definitions and permissions. If a broader security issue is discovered, document its impact and address it where it is within the approved scope.

Do not make unrelated security changes that could break authentication or existing business workflows without a clear technical reason.

---

# 11. Required automated and manual tests

Add regression tests for all implemented fixes.

At minimum, the verification must cover the following areas.

## 11.1. Database tests

- Active task access.
- Trashed task attachment access.
- Trashed task activity access.
- Signed URL authorization.
- Restored task behavior.
- Permanent deletion behavior.
- Employee email validation.
- Employee uniqueness behavior.
- Employee authorization.
- Direct RPC bypass attempts.
- Recurring task generation.
- Recurring task idempotency.
- Maintenance concurrency.
- 30-day trash retention.
- Storage cleanup.
- Cleanup retry behavior.

## 11.2. Edge Function tests

- Valid maintenance authorization.
- Missing maintenance secret.
- Invalid maintenance secret.
- Unauthorized requests.
- Invalid request payloads.
- Maintenance execution.
- Recurring generation.
- Trash cleanup.
- Execution logging.
- Error handling.

## 11.3. Frontend tests

- One employee creation form.
- Obsolete employee creation entry points removed or redirected.
- Employee editing preserved.
- Mandatory email validation.
- Show Closed reset on logout.
- Show Closed reset on account switching.
- Show Closed retained during normal navigation.
- No regressions in authentication.
- No regressions in Phoenix restart or language-change behavior.

## 11.4. Browser tests

Run relevant browser tests against the local application.

Clearly distinguish:

- Tests using mocked backend responses.
- Tests using the real TEST Supabase backend.

Do not claim that mocked browser tests verify real database authorization or real SMTP delivery.

## 11.5. Build and lint

Run:

- Relevant unit tests.
- Database tests.
- Edge Function tests.
- Browser tests.
- Lint.
- Type checking, where available.
- UAT build.

Resolve regressions introduced by your changes.

Do not weaken existing test assertions or skip tests merely to obtain a passing result.

---

# 12. Real TEST environment verification

After implementation and successful local tests, verify the actual TEST Supabase environment.

Use the explicit TEST project reference:

`meuzkduxttjcuiynsnaa`

Verify the following:

### Database

- Required new migrations are applied.
- Expected functions exist.
- Expected policies exist.
- Employee email validation works through real TEST RPC calls.
- Trashed task attachment access is denied where required.
- Trashed task activity access is denied where required.
- Restored task access works.
- Existing legitimate active task access still works.

### Scheduler

- The maintenance cron job exists.
- The job points to the correct TEST maintenance endpoint.
- Its authorization is configured securely.
- Its schedule follows the documented Warsaw timezone behavior.
- A real scheduled or safely triggered maintenance execution succeeds.
- Execution history confirms the result.
- Recurring task generation works.
- Trash cleanup works with disposable test records.

Do not use permanent deletion of real TEST business records as the verification method.

### Edge Functions

- The required TEST Edge Functions exist.
- Their deployment status is correct.
- Authentication works.
- Invalid and unauthorized requests are rejected.
- No privileged secrets are exposed.

### SMTP

- Verify real SMTP submission and receipt only if credentials and mailbox access are available.
- Otherwise, explicitly document the remaining external prerequisites.

### Frontend

The frontend is not to be deployed.

Verify local code, build, and tests only.

---

# 13. Documentation and traceability

Update the relevant implementation documentation and create a clear mapping between the approved requirements and the implemented changes.

For each relevant Plan 2 and Task 2 requirement, record:

- Requirement identifier.
- Original requirement.
- Implementation location.
- Database migration, where applicable.
- Frontend files, where applicable.
- Tests added.
- Verification performed.
- Result: PASS / FAIL / BLOCKED.
- Any remaining limitation.

Pay particular attention to:

- РБ-020 — 30-day trash cleanup.
- РБ-024 — recurring task generation.
- РБ-028 — single employee creation form.
- Plan 2 §9.3 — trashed task data access.
- Plan 2 §13 — final acceptance requirements.
- Task 2 §14 — acceptance criteria.

Do not mark a requirement as complete merely because its code exists.

A requirement is complete only when its expected behavior has been tested and the verification evidence supports the result.

---

# 14. Final acceptance criteria

The task can be considered successfully completed only when all applicable criteria below are satisfied.

## Security

- Trashed task attachments are protected server-side.
- Trashed task activity is protected server-side.
- Unauthorized signed URL access is prevented.
- Active task permissions remain correct.
- Restored task permissions work correctly.
- RLS and existing access restrictions remain intact.

## Scheduler

- A daily TEST maintenance schedule exists.
- Warsaw local-time behavior is implemented and documented.
- The scheduler securely invokes `tasks-maintenance`.
- Recurring task generation runs automatically.
- Duplicate generation is prevented.
- 30-day trash cleanup runs automatically.
- Restored tasks are preserved.
- Related storage objects are cleaned up safely.
- Execution history confirms successful operation.

## Employees

- Only one employee creation workflow remains accessible.
- Employee editing continues to work.
- Server-side email validation is mandatory.
- Direct RPC calls cannot bypass email validation.
- Existing PIN authentication remains functional.

## Application state

- Show Closed resets on logout.
- Show Closed resets on account changes.
- Normal navigation does not unexpectedly reset the state.
- Existing restart and language-change behavior is preserved.

## SMTP

- TEST SMTP is configured using valid TEST credentials, if provided.
- Real delivery is verified where possible.
- Invitation links point to a usable TEST application URL.
- If credentials or a usable URL are unavailable, the exact blocker is documented without pretending the flow is complete.

## Quality

- Regression tests are added.
- Existing tests continue to pass.
- Lint and UAT build succeed.
- No unauthorized Production changes occurred.
- No frontend deployment occurred.
- No Git commit or push occurred.

---

# 15. Required final report

At the end, provide a detailed but clear implementation report.

Use the following structure:

## A. Summary

State whether Plan 2 and Task 2 remediation is complete, partially complete, or blocked.

Do not use vague wording such as "mostly done" without explaining exactly what remains.

## B. Implemented changes

List each issue and describe:

- What was wrong.
- What you changed.
- Which files or database objects were changed.
- Which migration was created or applied.

## C. TEST database changes

Explicitly confirm:

- The TEST project reference used.
- Which migrations were applied.
- Which functions or policies were changed.
- Whether the scheduler was created.
- Whether the actual TEST behavior was verified.

Do not include secrets or sensitive credentials.

## D. Scheduler verification

Provide:

- Actual schedule.
- Timezone behavior.
- Edge Function endpoint identification (without secrets).
- Last verified execution time.
- Execution result.
- Evidence of recurring generation.
- Evidence of safe trash cleanup using disposable records.

Do not claim successful automatic execution if only manual invocation was tested.

## E. Security verification

Provide the test results for:

- Trashed task attachments.
- Trashed task activity.
- Signed URL access.
- Active and restored task access.
- Cross-organization access.
- Employee server-side validation.
- Edge Function authorization.

## F. Frontend changes

List:

- Employee creation forms consolidated.
- Old entry points removed or redirected.
- Employee editing preserved.
- Show Closed logout/account-switch behavior fixed.
- Local build and browser test results.

Confirm that the frontend was NOT deployed.

## G. SMTP and invitations

State precisely:

- Whether TEST SMTP was configured.
- Whether real SMTP delivery was verified.
- Whether email receipt was confirmed.
- Whether the invitation link opens a usable TEST application.
- Whether invitation acceptance was verified.

List any missing credentials or URL prerequisites.

Do not expose secret values.

## H. Test results

Provide the actual results for:

- Database/unit tests.
- Edge Function tests.
- Browser tests.
- Lint.
- Type checking.
- UAT build.

Compare them with the previous baseline and explain any differences.

## I. Remaining issues

List every unresolved issue.

For each one, state:

- Why it remains unresolved.
- Whether it is a code issue, TEST configuration issue, missing credential, or external dependency.
- What exact action is needed to resolve it.

Do not conceal incomplete work.

## J. Final compliance confirmation

Explicitly confirm:

- Only TEST project `meuzkduxttjcuiynsnaa` was modified.
- Production was not accessed or modified.
- No frontend deployment was performed.
- No Git commit was created.
- No Git push was performed.
- No privileged credentials were exposed.
- Existing unrelated developer changes were preserved.

---

# 16. Execution instructions

Proceed with the implementation now.

Do not stop after producing another audit report or implementation plan.

Do not ask for confirmation for ordinary code changes or TEST database changes that are within the scope and restrictions of this task.

The TEST database is authorized for the necessary implementation changes without a backup prerequisite.

If a specific external prerequisite is genuinely unavailable, such as missing SMTP credentials or the absence of a usable TEST application URL, continue with every other part of the task and clearly document that blocker.

Do not deploy the frontend.

Do not commit or push Git changes.

Do not access or modify Production.

**The expected result is a fully implemented and tested Plan 2 / Task 2 remediation in the local codebase and TEST Supabase environment, with clear evidence of what has actually been verified.**
