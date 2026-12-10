# FINAL INDEPENDENT PROJECT AUDIT — ZAGOTOWKI

## Full compliance verification against task1.md, task2.md, plan.md and plan2.md

**Project:** `/Users/nazarii/Desktop/Zagotowki`  
**Audit date:** 2026-11-23  
**Target environment:** Supabase TEST / UAT only  
**Supabase TEST project ref:** `meuzkduxttjcuiynsnaa`  
**TEST URL:** `https://meuzkduxttjcuiynsnaa.supabase.co`

---

# 1. AUDIT OBJECTIVE

Perform a comprehensive, independent, evidence-based final audit of the entire Zagotowki project.

The main question is:

**Does the current implementation — frontend, backend, database, API, permissions, business logic, integrations, automation, and tests — comply with ALL original requirements, subsequent clarifications, implementation plans, and technical specifications?**

The authoritative project documents are:

1. `/Users/nazarii/Desktop/Zagotowki/task1.md`
2. `/Users/nazarii/Desktop/Zagotowki/task2.md`
3. `/Users/nazarii/Desktop/Zagotowki/plan.md`
4. `/Users/nazarii/Desktop/Zagotowki/plan2.md`

Read all four documents completely. Do not rely on previous audit summaries, partial excerpts, assumptions, or memory of earlier implementation work.

The audit must cover the entire project, not only recently modified files or the Plan 2 module.

The purpose is to establish whether the project is actually implemented according to the original requirements and approved clarifications, identify every remaining discrepancy, and determine what is ready for another developer's Git review.

This is an AUDIT, not an implementation task.

---

# 2. CRITICAL OPERATING RESTRICTIONS

These restrictions are mandatory.

## 2.1. No deployments

Do not deploy anything.

Specifically, do not:

- Deploy frontend.
- Deploy Supabase Edge Functions.
- Deploy database migrations.
- Publish or release the application.
- Change the currently deployed application.
- Change hosting configuration.
- Push any deployment-related configuration to a remote environment.

The changes must remain available for another developer to review in Git before deployment.

You may inspect deployment configuration and identify what would be required for a future deployment, but do not execute it.

## 2.2. No database backup prerequisite

The TEST database contains development/test data at this stage.

**Do not stop or refuse the audit because a database backup is unavailable.**

A database backup is not a prerequisite for this audit.

Do not create, export, or upload database backups as part of this task.

## 2.3. TEST only

The only permitted Supabase environment is:

`meuzkduxttjcuiynsnaa`

Do not access Production.

Do not run commands against an unknown or potentially Production-linked project.

Before running any Supabase CLI command, establish which project it would target.

If the target cannot be conclusively verified as TEST, do not execute the command.

Do not change project links or switch projects as a shortcut.

## 2.4. No destructive or persistent database modifications

This is a compliance audit, not a remediation session.

Do not:

- Insert, update, or delete real employee/user/business data.
- Delete existing test records.
- Modify permissions or roles.
- Change database schema.
- Apply or revert migrations.
- Modify migration history.
- Change cron jobs or schedules.
- Change Vault secrets.
- Change Supabase Auth configuration.
- Change SMTP configuration.
- Change Edge Function secrets.
- Run manual maintenance jobs.
- Trigger production-like processes that create persistent records.

Use read-only checks wherever possible.

Existing test scripts may be executed only after reviewing what they do. If a test requires database writes, use isolated temporary test data and transaction rollback where supported. Verify that cleanup/rollback succeeds. Do not leave new persistent test records.

Do not remove existing disposable data from previous RB-024 tests until its result has been preserved and documented.

## 2.5. Migration safety

Never run:

- `supabase db push`
- `supabase db push --include-all`
- `supabase migration repair`
- Any command that modifies remote migration history.
- Any command that applies or reverts migrations remotely.

Do not weaken, bypass, or remove the existing migration-push guard/interlock.

Do not apply `202610260002`.

Preserve the existing migration history and all migration safety protections.

You may inspect local migrations, remote migration metadata, migration guards, schema state, and rollback scripts using read-only methods.

## 2.6. Git and working tree

Do not:

- Commit.
- Push.
- Create a pull request.
- Merge branches.
- Reset, clean, stash, or checkout over existing changes.
- Delete untracked files.
- Overwrite unrelated working tree changes.

Inspect the complete Git status and diff first.

Preserve all existing modifications, including unrelated files and untracked work.

## 2.7. Secrets and credentials

Never print or expose:

- SMTP passwords.
- SMTP API keys.
- Supabase service-role keys.
- `sb_secret_*` values.
- Privileged JWTs.
- Access or refresh tokens.
- Database passwords.
- Other private credentials.

You may inspect whether required configuration exists, whether variable names are correct, and whether configuration is connected to TEST.

When reporting configuration, show only variable names and statuses such as `SET`, `MISSING`, `INVALID`, or `NOT VERIFIED`.

Never include secret values in the audit report, terminal output, screenshots, or generated files.

---

# 3. ESTABLISH THE DOCUMENTATION SOURCE OF TRUTH

Read the following files completely:

- `task1.md`
- `task2.md`
- `plan.md`
- `plan2.md`

Then inspect all relevant supporting documentation in the repository:

- README files.
- Technical documentation.
- Architecture notes.
- Acceptance criteria.
- Implementation plans.
- Change descriptions.
- Database documentation.
- Existing audit reports.
- Relevant comments and TODO/FIXME notes.

Do not assume that the four primary documents contain identical or non-conflicting requirements.

Build a clear requirements hierarchy:

1. Original requirements in `task1.md` and `task2.md`.
2. Approved clarifications and changes documented in `plan.md` and `plan2.md`.
3. Later explicitly approved decisions from the project history and implementation instructions.
4. Actual implementation.

If a later plan clarifies, extends, or changes an original requirement, document that relationship explicitly.

Do not silently discard an original requirement simply because it was not implemented.

If documents conflict, identify the exact conflict and explain which interpretation appears to be the latest approved one. Do not invent approval.

---

# 4. BUILD A COMPLETE REQUIREMENTS TRACEABILITY MATRIX

Extract every individual functional and technical requirement from all four primary documents.

Do not limit the matrix to RB-001–RB-029, U-001–U-020, P-1–P-6, or any previously used identifiers. Those identifiers may be useful, but they are not a substitute for reading the complete documents.

Every numbered section, subsection, acceptance criterion, table entry, business rule, permission rule, UI requirement, integration requirement, and explicit clarification must be accounted for.

For every requirement, provide:

| Field                  | Required content                                                               |
| ---------------------- | ------------------------------------------------------------------------------ |
| Requirement ID         | Existing ID or a stable audit ID                                               |
| Source                 | Exact document and section                                                     |
| Original requirement   | What was required                                                              |
| Approved clarification | Any later approved interpretation                                              |
| Implementation         | Where and how it is implemented                                                |
| Evidence               | Exact files, functions, migrations, policies, tests, or real TEST observations |
| Test result            | What was actually tested                                                       |
| Status                 | PASS / PARTIAL / FAIL / NOT VERIFIED / BLOCKED / OUT OF SCOPE                  |
| Gap                    | What remains, if anything                                                      |
| Next action            | What is required to resolve the gap                                            |

Do not mark something PASS merely because code exists.

A PASS requires evidence that the implementation actually satisfies the requirement.

A mocked test does not prove real server behavior.

A local test does not prove that the deployed server has the same behavior.

A database transaction test does not automatically prove the frontend flow.

---

# 5. FULL PROJECT CODE AUDIT

Inspect the actual source code across the repository.

Do not inspect only recently changed files.

Check, at minimum:

- Application entry points and initialization.
- Routing and navigation.
- All relevant pages and screens.
- Components and reusable widgets.
- State management.
- API clients.
- Data models and serialization.
- Form validation.
- Error handling.
- Loading and empty states.
- Access control in the frontend.
- Backend request handling.
- RPC calls.
- Database functions.
- Triggers.
- Views.
- RLS policies.
- Storage policies.
- Supabase Edge Functions.
- Cron and scheduled jobs.
- Email and SMTP integration.
- Environment configuration.
- Localization.
- Existing integration points.
- Existing modules that may be affected by the changes.

For each important feature, trace the full flow:

`UI → validation → API/client → RPC/Edge Function → database/storage → response → UI`

Check whether the frontend and backend implement the same business rules.

Identify:

- Duplicated business logic.
- Inconsistent validation.
- Missing backend validation.
- Client-trusted privileged fields.
- Race conditions.
- Stale state.
- Incorrect cache or refresh behavior.
- Missing error handling.
- Incorrect permissions.
- Broken navigation.
- Dead code.
- Unused or obsolete endpoints.
- Legacy flows that bypass the canonical flow.
- Requirements implemented only visually but not enforced server-side.

Pay particular attention to functionality that was introduced or modified as part of Task 1 and Task 2.

---

# 6. TASK 1 — COMPLETE COMPLIANCE AUDIT

Use `task1.md` and `plan.md` as the primary reference for this part.

Extract every requirement and verify it against the current code.

Inspect every relevant frontend, backend, database, and integration component.

For each feature, verify:

1. The expected user flow exists.
2. The UI behaves as specified.
3. Data is stored and retrieved correctly.
4. Validation is correct on both client and server.
5. Permissions are enforced on the server.
6. Errors are handled correctly.
7. Existing functionality has not been broken.
8. The expected result is covered by tests.

Do not assume that an implementation is correct because the screen exists.

Check the actual behavior and its underlying data flow.

Provide a separate Task 1 compliance summary and a complete requirement matrix.

---

# 7. TASK 2 / PLAN 2 — COMPLETE COMPLIANCE AUDIT

Use `task2.md` and `plan2.md` as the primary reference for this part.

Audit every requirement and approved clarification.

At minimum, explicitly re-check the following previously identified areas.

## 7.1. Work module and user interface

Verify:

- All required screens exist.
- Navigation follows the approved structure.
- Screen states are correct.
- Filters work.
- Search works.
- Sorting works where required.
- Pagination or loading behavior is correct where required.
- Forms validate properly.
- Detail views display correct data.
- Empty, error, loading, and success states are implemented.
- Role-specific UI is correct.
- Frontend behavior is consistent with backend permissions.
- No old or duplicated workflow bypasses the canonical implementation.

Do not treat a mocked browser test as proof of a real TEST deployment.

## 7.2. Tasks and task lifecycle

Verify all task operations specified in the documents, including:

- Creation.
- Editing.
- Assignment.
- Reassignment.
- Status transitions.
- Priority.
- Due dates.
- Comments.
- Checklists.
- Attachments.
- Activity/history.
- Recurring tasks.
- Recurring templates.
- Closing.
- Reopening, if required.
- Moving to trash.
- Restoring.
- Permanent deletion.
- All role-specific restrictions.

Verify both normal and edge-case scenarios.

Check that state transitions are valid and that unauthorized transitions are rejected by the backend, not merely hidden in the UI.

## 7.3. Trash, restore, and attachment security

Explicitly verify:

- Who may move a task to trash.
- Which tasks a user can see in trash.
- Who can restore tasks.
- Who can permanently delete tasks.
- Whether child tasks follow the approved parent-task behavior.
- Whether activity and attachment access follows the same authorization rules.
- Whether new signed URLs can be issued after deletion.
- Whether storage objects remain protected.
- Whether old signed URLs expire as expected.

Preserve the approved behavior:

- Task authors may see tasks deleted by that author.
- Directors and Administrators may see all deleted tasks.
- Authorization for deletion is evaluated against the selected root task, with descendant behavior following the approved specification.

Do not assume the identity of the task author is the same as the identity of the user who deleted it.

Test the distinction explicitly.

If an already-issued signed URL remains valid until its expiry, document that limitation precisely. Do not describe it as immediate revocation.

Check real TEST behavior where possible, without leaving persistent changes.

## 7.4. Recurring tasks and templates

Verify:

- The template workflow.
- Template creation and editing.
- Activation and deactivation.
- Generation rules.
- Future instance generation.
- Duplicate prevention.
- Idempotency.
- Time zones.
- Due-date calculations.
- Changes to templates after instances have been generated.
- History/version behavior.
- Checklist synchronization.
- No-op saves.
- Error handling.
- Legacy recurrence behavior.

Ensure ordinary tasks cannot bypass the approved template-based recurring-task workflow.

Verify that the rules documented in the plans match actual code and database constraints.

## 7.5. RB-024 — REAL AUTOMATIC SCHEDULED EXECUTION

The scheduled run was expected on:

`2026-11-22 03:00 Europe/Warsaw`  
`2026-11-22 02:00 UTC`

This date has now passed.

Verify the actual historical scheduled execution.

Inspect:

- `pg_cron` schedule.
- `pg_cron` job run details.
- `pg_net` request/response history.
- Edge Function execution history.
- Maintenance execution history.
- Generation logs.
- Actual generated instance.
- Due date.
- Source template.
- Duplicate prevention.

Previously, the expected test was one instance generated from disposable template #3 (R1), with due date `2026-12-22`.

Confirm whether exactly one valid instance was created by the actual scheduled execution.

The evidence must prove that the job was triggered automatically by the scheduler.

Do not manually trigger maintenance to simulate a scheduled run.

Do not create an instance manually and claim the cron test passed.

Inspect `scratchpad/live/rb024-verify.mjs` and `scratchpad/live/rb024-result.json`.

Before running the verification script, inspect the script itself and confirm that it does not perform persistent database writes. It may write a local audit result file.

If the actual scheduled execution did not occur, or the evidence is incomplete, report RB-024 as FAIL, PARTIAL, or NOT VERIFIED as appropriate.

Do not manufacture evidence.

Do not delete disposable RB-024 data during this audit.

## 7.6. Maintenance and retention

Verify:

- Scheduled maintenance is configured correctly.
- The timezone and daylight-saving behavior are correct.
- Failed attempts are tracked.
- Retry limits are respected.
- Concurrent executions are prevented.
- Retention periods match the specification.
- Deleted tasks and attachments are handled consistently.
- Recently deleted data is preserved.
- Restored data is preserved.
- Storage objects and database rows remain consistent.
- Maintenance is idempotent.

Verify the actual TEST evidence for the previous automatic run.

Distinguish between configuration being present and a scheduled job actually completing successfully.

## 7.7. RB-028 — Employee management and permissions

Preserve the explicitly approved decision:

**There must be exactly one canonical employee creation workflow:**

`Work → Admin Panel → Додати працівника`

The approved rules are:

- Owner/Admin retain their authorized employee creation capabilities.
- Managers may create only production-role employees for their own location through the canonical form.
- Managers must NOT receive `tasks.admin` for employee creation.
- Use the narrow `employees.manage` scope or its approved equivalent.
- Role and location must be derived and validated server-side.
- Client-supplied privileged role/location fields must not be trusted.
- The old `Pracownicy` screen must not provide a second independent employee creation flow.
- Editing, PIN reset, and deactivation must remain available there as approved.
- Old direct employee-creation RPCs must not bypass the canonical workflow.

Check:

- Owner behavior.
- Admin behavior.
- Manager behavior.
- Unauthorized roles.
- Anonymous access.
- Cross-location creation attempts.
- Attempts to assign privileged roles.
- Attempts to modify location through manipulated requests.
- Duplicate employee creation.
- Email validation.
- Email normalization.
- Duplicate email handling.
- PIN authentication compatibility.
- Employee editing.
- Department changes.
- Manager changes.
- Deactivation.
- PIN reset.

Do not invent or backfill missing employee emails, managers, roles, or departments.

Do not change real employee records.

Check that the backend rejects unauthorized requests even when the frontend is bypassed.

## 7.8. Employee profile editing — pending local fix

A previous audit identified a local fix for an issue in employee profile editing.

The problem was that editing an employee profile could send stale department/manager values and accidentally undo an organizational structure change.

This fix was not deployed because another developer must review the Git changes first.

Verify the local source code and tests.

Check whether:

1. The form loads the current employee data correctly.
2. Editing unrelated profile fields does not overwrite department or manager with stale values.
3. The correct values are sent to the backend.
4. The backend persists the expected state.
5. Existing structure changes are preserved.
6. Tests cover the regression.

Do not deploy the fix.

Classify it accurately:

- Locally implemented and tested.
- Locally implemented but not tested.
- Missing.
- Incorrect.

Do not claim that the currently deployed frontend contains this fix.

## 7.9. Show Closed / logout / state reset

Verify the previously identified issue concerning the Show Closed state.

Check:

- Whether the selected state is reset at the correct time.
- Whether logout from other modules produces the expected state.
- Whether navigating between modules preserves or clears state according to the specification.
- Whether user switching can expose stale data or stale filters.
- Whether this behavior is covered by regression tests.

---

# 8. SMTP AND EMAIL — NEW CONFIGURATION ADDED FOR TESTING

I have now configured SMTP using my own email account for testing.

This configuration must be included in the audit.

Do not assume that SMTP works simply because credentials were entered or a configuration page shows that it is enabled.

## 8.1. Identify the actual email architecture

Determine exactly which email mechanisms the application uses:

- Supabase Auth SMTP.
- Custom Edge Function SMTP.
- Application/backend transactional email.
- Any separate provider or notification service.

Identify which flows use which mechanism.

Do not confuse Supabase Auth SMTP with custom application email delivery. They are not automatically interchangeable.

## 8.2. Verify TEST configuration

Confirm that email settings are associated only with the authorized TEST environment.

Check:

- SMTP host.
- Port.
- TLS/SSL mode.
- Authentication configuration.
- Sender address.
- Sender verification requirements.
- Required environment variable names.
- Whether the necessary credentials are present.
- Whether the application actually uses these settings.
- Whether the sender address is compatible with the SMTP account/provider.
- Whether the configured delivery route is reachable.

Never print secret values.

If credentials are configured in Supabase Dashboard or another external service, verify only what can be checked safely.

Do not modify SMTP settings, rotate credentials, or replace the existing account.

## 8.3. Actual email delivery test

Where safe and possible, perform one controlled end-to-end test email using the configured TEST configuration.

Recipient rules:

- Send only to the explicitly configured personal test inbox.
- Do not guess an email address.
- Do not send to customers, employees, or unrelated recipients.
- If the intended test recipient cannot be established unambiguously, do not send anything. Report the missing information.

Check:

1. SMTP connection.
2. TLS negotiation.
3. Authentication.
4. Message submission.
5. SMTP/provider acceptance.
6. Actual delivery status, where provider telemetry makes it available.
7. Message content.
8. Sender information.
9. Links included in the email.
10. Error handling and retry behavior.

An SMTP `250 Accepted` response alone does not prove inbox delivery. Distinguish accepted, delivered, bounced, deferred, and unknown states.

## 8.4. Test all application email flows

Extract all email-related requirements from the four primary documents and identify every flow.

For example, where applicable:

- Account confirmation.
- Password reset.
- Employee invitation.
- Employee-related notifications.
- Task notifications.
- Other transactional messages.

Verify that each required flow uses the correct sending mechanism and produces the correct content and links.

Do not trigger emails to real employees.

Use only the personal test inbox for controlled delivery testing.

## 8.5. Email links and application URL

Inspect the URL used in generated emails.

The previous audit identified an inaccessible/removed preview deployment returning HTTP 410.

Verify that the current TEST configuration does not still generate links to a removed or invalid deployment.

Check whether the URLs:

- Point to the correct environment.
- Use the expected routes.
- Are reachable where required.
- Have valid Supabase redirect URL configuration where applicable.
- Do not point to Production unintentionally.
- Do not expose credentials or tokens.

Do not deploy or change the application URL.

If delivery works but the linked application is not reachable, mark email delivery and end-to-end email flow separately.

## 8.6. SMTP final conclusion

Report separately:

- SMTP configured.
- SMTP connection verified.
- Test message accepted.
- Test message delivered.
- Application email flow verified.
- Email links verified.
- Email functionality fully compliant.

Never mark the entire email feature PASS based only on the presence of SMTP credentials.

---

# 9. DATABASE, RPC, EDGE FUNCTIONS, RLS AND SECURITY AUDIT

Perform a broad security and correctness review of the current implementation.

Inspect:

- All tables used by the application.
- RLS enabled/disabled status.
- Policies.
- Grants.
- Views.
- RPC functions.
- Triggers.
- `SECURITY DEFINER` functions.
- `search_path`.
- Storage buckets.
- Storage object policies.
- Edge Function authentication.
- Service-role usage.
- Publicly accessible endpoints.
- User/role/location authorization.
- Cross-tenant or cross-location access risks.
- Secrets and credential handling.
- SQL injection risks.
- Input validation.
- Error-message information leaks.
- Email enumeration risks.
- Unauthorized object access.

Do not inspect only functions that were modified by Plan 2.

Previously, the project had a finding involving 82 `SECURITY DEFINER` functions that had not all been fully re-audited.

Revisit the current state and establish whether each relevant privileged function has safe authorization and execution behavior.

If not all functions can be reviewed, provide the exact count reviewed and remaining.

Previously identified findings must be explicitly revisited:

1. Leaked-password protection was disabled.
2. `set_updated_at` had a mutable `search_path`.
3. There were tables with RLS enabled but no policies.
4. Some privileged functions had broad authenticated-user execution grants.
5. Storage access and task deletion behavior required special verification.

Do not automatically classify these as safe because they existed in an earlier report.

Re-evaluate each finding using current evidence.

Do not change security settings or database policies during this audit.

A finding is not resolved merely because it is described as low risk.

For tables with RLS but no policies, determine whether they are safely inaccessible through public/client roles or whether another access path exists.

For `SECURITY DEFINER` functions, verify authorization checks, grants, and the effective execution context.

Report critical, high, medium, and low risks separately.

---

# 10. DATABASE MIGRATIONS AND SCHEMA CONSISTENCY

Audit the migration chain and current TEST schema.

Verify:

- Local migration files.
- Remote migration history.
- Applied schema state.
- Migration guard.
- Migration manifest.
- Missing local/remote history entries.
- Remote-only migrations.
- Duplicate or conflicting migrations.
- Migration dependencies.
- Rollback scripts.
- Rollback test results.
- Whether current schema matches the intended migration chain.

Preserve the existing interlock.

Previously identified points to revisit:

- `202610260002` must remain unapplied/unrecorded unless separately authorized.
- The remote/local migration history mismatch must remain protected.
- The migration-push guard must remain active.
- `202610280001` rollback was previously tested locally only.
- `202611210001`, `202611210002`, and `202611210003` had TEST-related remediation/history.

Confirm current facts rather than copying previous reports.

Never modify migration history or apply migrations remotely.

Clearly distinguish:

- Migration file exists.
- Migration applied to TEST.
- Schema matches.
- Migration history matches.
- Rollback tested locally.
- Rollback tested on TEST.
- Rollback not verified.

---

# 11. FULL TESTING AUDIT

Inspect `package.json`, test scripts, test configuration, CI configuration, and all available test suites.

Identify and run all safe, relevant tests.

Include, where applicable:

- Unit tests.
- Integration tests.
- Database tests.
- RPC tests.
- Edge Function tests.
- Browser/UI tests.
- Role/permission tests.
- Regression tests.
- Build.
- Lint.
- Type checking.
- Migration validation.
- Security checks.

Do not execute tests blindly. Inspect potentially destructive tests first.

For each test command, record:

- Exact command.
- Environment.
- Whether it uses mocks or a real backend.
- Number passed.
- Number failed.
- Number skipped.
- Runtime errors.
- Relevant output.
- Whether the test modifies persistent TEST data.

Do not hide intermittent or flaky failures.

Previously identified test state must be rechecked:

- Unit tests: previously 307/307.
- Browser tests: previously 287 passed, 6 skipped, 1 intermittent failure in Orders; isolated rerun passed 9/9.
- `test:tasks:db`: previously 172 checks passed using a native Postgres 18 shim, not the original Docker harness.
- Three standalone database scripts had previously failed: `manager-email`, `production-release`, and `worktime`.
- Type checking was previously not configured.

These are historical observations, not current PASS results.

Run the relevant tests again and report the exact current outcome.

Do not present a shim-based test as equivalent to a native Docker harness.

Do not claim that the entire suite is green while any failure remains.

For every failure, determine whether it is:

- A current product defect.
- A pre-existing defect.
- An environment/tooling issue.
- A test harness limitation.
- An intermittent failure.
- Not yet understood.

If the cause cannot be established, mark it unresolved.

---

# 12. REGRESSION AUDIT — THE REST OF THE APPLICATION

The implementation must not break functionality outside Task 1 and Task 2.

Inspect the complete set of modules affected directly or indirectly by shared code.

Check:

- Authentication.
- Logout.
- User switching.
- Navigation.
- Shared layout.
- Shared state.
- Employee management.
- Notifications.
- Other business modules.
- Existing API integrations.
- Localization.
- Shared database functions.
- Shared components.
- Existing role behavior.

Look for unintended side effects from:

- Database changes.
- RLS or permission changes.
- RPC modifications.
- Shared models.
- Navigation changes.
- Global state changes.
- Authentication changes.
- Common UI components.

Do not assume regression coverage exists because the modified module's tests pass.

Report which modules were actually tested and which were inspected only.

---

# 13. FRONTEND VERIFICATION WITHOUT DEPLOYMENT

The frontend must not be deployed during this task.

Perform all possible local verification:

- Static code review.
- Build.
- Lint.
- Browser tests.
- Component tests.
- Mocked user flows.
- Local runtime checks.
- Backend integration tests against TEST where safe.

Clearly distinguish three states:

1. **Verified locally.**
2. **Verified against real TEST backend/API.**
3. **Verified in the currently deployed frontend.**

Do not claim state 3 if no new frontend deployment has occurred.

For each screen or user flow, identify whether the verification is mocked or real.

The absence of deployment is not itself a defect in this audit; it is an intentional restriction. However, any behavior requiring deployed frontend verification must remain explicitly marked as pending.

---

# 14. CHECK THE ACTUAL IMPLEMENTATION AGAINST USER CLARIFICATIONS

In addition to the four documents, check all known approved decisions and constraints from the project history.

Do not reopen decisions that have already been explicitly approved.

In particular, retain these decisions:

1. RB-028 uses one canonical employee creation form in Work → Admin Panel.
2. Managers use narrow employee-management permission and must not receive `tasks.admin`.
3. Managers create only production-role employees for their own location.
4. Old employee creation pathways must not bypass the canonical workflow.
5. No deployment until another developer reviews Git changes.
6. TEST environment only.
7. No Production access.
8. No migration push or migration-history repair.
9. Existing unrelated Git changes must be preserved.
10. No invented or fabricated employee information.

If the implementation conflicts with any of these decisions, document it as a discrepancy.

---

# 15. CODE QUALITY AND MAINTAINABILITY

Review the code for:

- Unnecessary duplication.
- Complex or fragile logic.
- Dead code.
- Unused imports and dependencies.
- Missing error handling.
- Inconsistent naming.
- Incorrect types.
- Unsafe casts.
- Missing null handling.
- State synchronization problems.
- Race conditions.
- Poor separation of responsibilities.
- Inconsistent frontend/backend contracts.
- Insecure assumptions.
- Missing tests for important business rules.
- Overly broad permissions.
- Hardcoded environment-specific URLs.
- Accidental exposure of sensitive configuration.

Check whether implementation quality is appropriate for future maintenance by another developer.

Do not refactor unrelated code during this audit.

Do not change architecture merely for stylistic preferences.

Separate actual defects from optional improvement suggestions.

---

# 16. CLASSIFICATION RULES

Use these statuses consistently.

| Status       | Meaning                                                              |
| ------------ | -------------------------------------------------------------------- |
| PASS         | Requirement is implemented and supported by adequate evidence        |
| PARTIAL      | Implemented only in part, or verified only in a limited environment  |
| FAIL         | Concrete discrepancy, incorrect behavior, or test failure            |
| NOT VERIFIED | No sufficient evidence to establish correctness                      |
| BLOCKED      | Verification depends on unavailable external access or configuration |
| OUT OF SCOPE | Intentionally excluded from this audit, such as deployment           |

Do not use PASS when:

- Only the UI exists.
- Only frontend validation exists.
- Only mocked tests pass.
- Only local code was checked but the requirement is about deployed behavior.
- A scheduled job is configured but no real scheduled run is verified.
- SMTP credentials exist but no actual sending is verified.
- A test was skipped.
- A security function was not reviewed.
- A previous report says it passed but current evidence is unavailable.

Be strict and honest.

---

# 17. FINAL REPORT — REQUIRED FORMAT

Produce a detailed final audit report with the following sections.

## A. Executive summary

Provide:

- Overall conclusion.
- Task 1 status.
- Task 2 status.
- Plan status.
- Database/backend status.
- Frontend status.
- SMTP/email status.
- Security status.
- Test status.
- Code review readiness.

Answer directly:

**Is the current project compliant with all original requirements and approved clarifications?**

Do not answer simply YES unless every applicable requirement has adequate evidence.

## B. Requirements compliance matrix

Provide the complete traceability matrix covering every requirement extracted from:

- `task1.md`
- `task2.md`
- `plan.md`
- `plan2.md`

List every requirement that is not PASS.

Do not omit requirements just because they are difficult to verify.

## C. Task 1 detailed results

List:

- What is implemented.
- What passed.
- What partially passed.
- What failed.
- What remains unverified.

Include file and function references.

## D. Task 2 / Plan 2 detailed results

Use the same structure.

Explicitly include RB-024, RB-028, employee profile editing, recurring templates, task lifecycle, trash, restore, attachments, maintenance, and all other identified requirements.

## E. SMTP and email results

Provide the actual configuration and test results without revealing secrets.

Distinguish SMTP configuration, connection, acceptance, delivery, application flows, and link validity.

## F. Security findings

Provide a risk table:

| Severity | Finding | Evidence | Impact | Required action |
| -------- | ------- | -------- | ------ | --------------- |

Include unresolved previous findings and new findings.

## G. Database and migration results

Provide:

- TEST project verification.
- Schema consistency.
- Migration history status.
- Migration guard status.
- Remote/local differences.
- Rollback evidence.
- Any remaining migration risks.

## H. Test results

Provide a complete test matrix:

| Test | Command | Environment | Passed | Failed | Skipped | Result |
| ---- | ------- | ----------- | -----: | -----: | ------: | ------ |

Explain failures and distinguish mock/local/real TEST coverage.

## I. Outstanding issues and required actions

Split issues into:

1. Must fix before another developer reviews the code.
2. Must resolve before deployment to TEST.
3. Must verify after deployment to TEST.
4. External dependencies or configuration.
5. Production-release checks, which must remain out of scope until separately authorized.

Do not put deployment work into the current execution.

## J. Final acceptance decision

Choose one:

- **ACCEPTED FOR CODE REVIEW** — requirements are sufficiently implemented and verified for another developer to review, with only clearly documented post-deployment checks outstanding.
- **CONDITIONALLY ACCEPTED FOR CODE REVIEW** — the majority is implemented, but specific defects or verification gaps remain.
- **NOT READY FOR CODE REVIEW** — significant requirements are missing, implementation is incorrect, or serious risks remain.

This is a code-review readiness decision, not deployment approval.

Also provide a separate concise list of what must be checked after the developer's review and eventual TEST deployment.

## K. Evidence and changed files

List:

- Exact files inspected.
- Important functions and migrations inspected.
- Commands executed.
- TEST observations.
- Test reports and logs.
- Any local report files created.

List every file modified during this audit.

Ideally, do not modify source files at all.

---

# 18. FINAL EXECUTION RULES

1. Start by reading all four primary documents completely.
2. Inspect the Git working tree before doing anything else.
3. Establish the TEST project identity before any database inspection.
4. Perform a full audit, not just a review of prior reports.
5. Re-run safe tests and verify historical claims against current evidence.
6. Include the newly configured SMTP in the audit.
7. Verify the actual RB-024 scheduled execution from 22 November 2026.
8. Preserve all existing data and local changes.
9. Do not deploy.
10. Do not create backups.
11. Do not touch Production.
12. Do not execute database migrations or alter migration history.
13. Do not commit or push.
14. Do not fix issues during the audit.
15. Do not claim success without evidence.
16. Do not omit unresolved issues.
17. Do not stop at a superficial review if some parts of the repository have not yet been inspected. Clearly identify any genuine tooling or access limitation.

The final result must be an independent, technically grounded assessment of whether the entire project matches the original tasks, implementation plans, approved clarifications, and current code.

**The objective is not to produce a positive report. The objective is to establish the actual state of the project, identify every gap, and determine whether the code is ready for an independent developer review.**
