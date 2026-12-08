# NEXT STEP: COMPLETE TEST FRONTEND DEPLOYMENT AND VERIFY ALL REMAINING ITEMS

The reported Plan 2 implementation and database changes are acknowledged.

The task is NOT complete yet.

The two RPC problems have reportedly been resolved in the TEST database and the local frontend, but the corrected frontend has NOT been deployed to the actual TEST web application.

## 1. Strict restrictions

- TEST only: Supabase project `meuzkduxttjcuiynsnaa`.
- Production must remain completely untouched.
- Do not run additional database migrations.
- Do not modify database data or permissions.
- Do not configure pg_cron yet.
- Do not change SMTP settings or secrets.
- Do not commit or push Git changes without my authorization.
- Preserve all existing uncommitted changes.
- Do not expose passwords, tokens, JWTs, or other credentials.

## 2. Investigate migration execution history

Before proceeding, independently document:

- Exact filenames of migrations 002–008.
- Their actual migration version identifiers.
- The dependency order.
- Actual application order.
- Entries in `supabase_migrations.schema_migrations`.
- Confirmation that no migration was applied out of order.
- Confirmation that TEST matches the intended repository schema.

The reported sequence was:

002 → 003 → 004 → 006 → 007 → 005 → 008.

Explain why this sequence was valid, or identify any inconsistency.

Do not apply or reverse anything. This is an audit only.

## 3. Resolve the exposed temporary database password incident

Treat the previously exposed temporary database credential as compromised until independently proven invalid.

Verify that:

- The original credential has been revoked or invalidated.
- It cannot authenticate to TEST.
- No active database credential remains exposed.
- Backup logs and error messages do not contain passwords.
- The backup tool's redaction tests pass.

If credential invalidation cannot be verified, report the exact required TEST-only remediation. Do not perform an additional credential rotation without first establishing the affected credential and its replacement procedure.

Never display the original or replacement password.

## 4. Complete TEST frontend deployment

Inspect:

- Vercel project configuration.
- Existing TEST deployment configuration.
- Git branch and working tree.
- Existing environment variable configuration.
- Deployment aliases and domains.
- The exact TEST Supabase project mapping.

Do not assume that an UAT build is automatically the correct TEST deployment.

Determine whether deployment can be performed directly from the existing working tree without committing or pushing Git changes.

If a direct deployment is supported:

1. Confirm the Vercel project and TEST deployment target.
2. Ensure the deployment uses only TEST environment variables.
3. Build the frontend.
4. Verify the generated bundle contains only the TEST publishable key and TEST Supabase URL.
5. Verify that no privileged credentials are included.
6. Deploy to the verified TEST target.
7. Confirm the resulting deployment URL and deployment identity.
8. Verify that the actual TEST URL serves the new build.

If deployment requires committing or pushing, STOP and request my explicit authorization. Do not make a commit or push.

Never use a production deployment command or production alias.

## 5. Actual browser verification after deployment

Use a fresh browser session and hard refresh the deployed TEST application.

Verify the real deployed application, not localhost.

Inspect Network requests for:

`/rest/v1/rpc/tasks_employee_access`

`/rest/v1/rpc/auth_email_access`

For each endpoint document:

- Whether the browser sends the request.
- Initiating component.
- HTTP method.
- Redacted request payload.
- HTTP status.
- Redacted response body.
- Actual TEST project URL.
- Whether the corresponding business functionality works.

Acceptance:

- `tasks_employee_access` returns 200 for authorized roles.
- Unauthorized access is rejected.
- Employee data isolation remains intact.
- `auth_email_access` is never requested by the TEST frontend.
- No repeated missing-function requests occur.

Verify that the employee invitation workflow uses the approved current implementation and does not silently lose functionality.

## 6. Role-based browser verification

Use the existing TEST accounts only.

Verify:

- Owner access, only if already independently authorized and necessary.
- Administrator access.
- Regular employee access.
- Unauthenticated behavior.
- Employee access restrictions.
- Invitation authorization rules.

Do not use an Owner account if Administrator permissions are sufficient.

Do not create additional users or change existing permissions.

If a screen requires Owner access, report the limitation instead of obtaining Owner credentials.

## 7. Invitation delivery limitation

`MAIL_TRANSPORT=sink` is currently configured.

Document separately:

- Whether invitation creation succeeds.
- Whether authorization succeeds.
- Whether the Edge Function responds correctly.
- Whether real email delivery remains unverified.

Do not send real emails or change SMTP configuration.

## 8. Regression verification

Run the relevant existing tests again after the final frontend changes:

- Lint.
- Unit tests.
- Database tests, without persistent modifications.
- Browser tests.
- TEST build.

Preserve all previous passing tests and the existing six skipped tests. Do not increase the skipped-test count.

## 9. Final report

Provide a clear status matrix:

| Item                             | Status                                  |
| -------------------------------- | --------------------------------------- |
| Plan 2 migrations                | Applied to TEST                         |
| Database backup                  | Verified                                |
| Migration order                  | Independently audited                   |
| tasks_employee_access            | Verified                                |
| auth_email_access                | Verified absent from TEST frontend flow |
| Authentication                   | Verified                                |
| Publishable key                  | Verified                                |
| Secret exposure incident         | Resolved or explicitly blocked          |
| Local frontend                   | Fixed                                   |
| TEST frontend deployment         | Deployed or blocked                     |
| Actual deployed browser requests | Verified                                |
| Invitation business logic        | Verified                                |
| Real email delivery              | Not configured / verified               |
| pg_cron                          | Not configured                          |
| Production                       | Not accessed                            |

Clearly distinguish local implementation, TEST database modifications, deployed TEST frontend, and actual browser verification.

Do not declare the project complete until the actual TEST frontend deployment and its browser requests are verified.
