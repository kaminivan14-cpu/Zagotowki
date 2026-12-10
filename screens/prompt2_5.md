# CRITICAL FIX: SUPABASE RPC 404 ERRORS, FRONTEND DEPLOYMENT AND API SECURITY

**Target:** TEST only  
**Supabase project:** `meuzkduxttjcuiynsnaa`  
**URL:** `https://meuzkduxttjcuiynsnaa.supabase.co`

The two RPC requests below continue returning HTTP 404 in the browser.

I am providing the latest execution report and browser screenshot. You must use them as the starting point, but independently verify every claim against the current repository, deployed frontend and actual TEST database.

This is not another analysis-only task. Investigate, implement the necessary fixes, deploy the corrected frontend to TEST when safe, and verify the actual browser requests.

## 1. Strict safety requirements

- TEST project only: `meuzkduxttjcuiynsnaa`.
- Production is not authorized.
- Never expose `service_role` or secret keys in frontend code.
- Never use a privileged key as a replacement for the publishable key in the browser.
- Do not weaken RLS or permissions to make requests succeed.
- Preserve all existing uncommitted changes.
- Do not commit or push Git changes without authorization.
- Never bypass the mandatory verified-backup requirement for TEST database modifications.
- Do not apply migrations out of order.
- Do not apply legacy migrations without verifying their side effects.

Before every database modification and deployment, independently verify the target project.

## 2. IMPORTANT: Supabase publishable API key

The browser currently sends:

```http
Apikey: sb_publishable_...
```

This is the expected Supabase publishable key.

It is designed to be exposed in browser applications and sent with Supabase client requests.

**Do not try to hide it by:**

- Moving it into a frontend secret.
- Replacing it with a service-role key.
- Hardcoding a privileged JWT in the frontend.
- Removing the API key header while still calling Supabase REST directly.
- Using an insecure proxy with unrestricted access.

Inspect the current Supabase client initialization and verify that it uses the correct TEST publishable key.

Verify that:

- No service-role key is present in frontend bundles.
- No `sb_secret_...` key is present in frontend bundles.
- No privileged JWT is present in frontend environment variables.
- All browser-accessible database operations are protected by appropriate RLS and function permissions.
- Authenticated requests use the appropriate user session through the official Supabase client.

If there is a genuine requirement to avoid direct browser-to-Supabase calls, evaluate a proper authenticated backend architecture separately. Do not introduce it merely to conceal a publishable key.

The objective is to secure the application, not to conceal information that Supabase intentionally makes public.

## 3. Fix `tasks_employee_access`

Current failing request:

```http
POST /rest/v1/rpc/tasks_employee_access
```

Current result:

```text
404 Not Found
PGRST202
Could not find the function public.tasks_employee_access
```

The previous investigation concluded that this function belongs to migration 006, which has not yet been applied to TEST.

Verify this conclusion independently.

### Required work

1. Locate every reference to `tasks_employee_access` in the repository.
2. Inspect all frontend call sites.
3. Inspect its expected database function definition.
4. Inspect migration 006 and all dependencies preceding it.
5. Compare the expected signature with the actual TEST database.
6. Confirm the expected arguments, return type, grants, security mode and search path.
7. Determine exactly which application features depend on the function.

Do not simply remove the function call or silently return empty employee access data.

The employee access functionality must continue working correctly.

If migration 006 is required:

- Complete the mandatory backup first.
- Verify all migration prerequisites.
- Apply the migrations in the approved order.
- Confirm the project reference before each migration.
- Verify the function exists in TEST.
- Verify its actual signature against the frontend RPC call.
- Verify execution permissions and RLS behavior.
- Test with owner, administrator and regular employees.

If the backup is unavailable, do not modify TEST. Continue with safe local implementation and provide an exact deployment blocker.

If the function is not actually required by the approved architecture, identify the correct replacement and implement it properly.

## 4. Fix `auth_email_access`

Current failing request:

```http
POST /rest/v1/rpc/auth_email_access
```

Current result:

```text
404 Not Found
PGRST202
Could not find the function public.auth_email_access
```

The previous investigation concluded that this function belongs to legacy migration `202610070001`, which is deliberately not applied to TEST because it can disable PIN sign-in for the active manager.

**Do not blindly apply this legacy migration.**

### Required work

1. Find every reference to `auth_email_access`.
2. Identify the exact frontend components that invoke it.
3. Inspect the employee invitation flow.
4. Determine why the legacy function is still being requested.
5. Identify the currently approved invitation and email-access architecture.
6. Determine whether the legacy RPC is still required or should be completely removed from the current TEST application flow.

Implement the correct solution.

If the current architecture no longer requires `auth_email_access`, eliminate the obsolete RPC call and use the approved existing invitation mechanism.

If equivalent functionality is required, implement it using the current approved architecture with correct authentication, authorization and database behavior.

Do not substitute `auth_employee_names`, `audit_photo_access`, or another similarly named function without verifying that its behavior and security contract are appropriate.

The employee invitation functionality must continue working.

Test:

- Owner.
- Administrator.
- Regular employee.
- Unauthenticated user.
- Valid invitation.
- Invalid email.
- Duplicate email.
- Unauthorized invitation attempt.

The TEST application must not repeatedly call a database function that is intentionally absent from TEST.

## 5. Fix authentication/session handling

The previous Network inspection also showed an empty-looking Authorization header:

```http
Authorization: Bearer
```

Investigate the actual browser request.

Inspect:

- Supabase client initialization.
- Auth session restoration.
- Auth state changes.
- User session availability.
- Multiple Supabase client instances.
- Manually configured Authorization headers.
- RPC calls made before authentication initialization.
- Any custom fetch wrappers.

Ensure that:

- An empty manually supplied Bearer token is never sent.
- The application uses the official Supabase client session management.
- Authenticated operations wait for session restoration when required.
- Unauthenticated users receive appropriate behavior.
- The application does not confuse a missing user session with a missing database function.
- Real JWT values are never logged.

Do not assume that every request must have a user JWT. Determine the intended access model for each operation.

## 6. Review the previous frontend workaround

The previous report described a new file:

```text
src/auth/accessSource.js
```

It also reported:

- Plan 2 access first.
- Legacy invitation checks second.
- Missing functions are not retried until reload.
- One lookup per screen.
- Six new unit tests.

Review this implementation in detail.

Determine why the browser still generates the two failing requests.

Check whether:

- The changed source files are actually included in the TEST frontend build.
- The access lookup is called from additional components.
- A different Supabase client is used on certain screens.
- An outdated bundle or cached JavaScript is being loaded.
- There are multiple call paths.
- The previous fallback still triggers `auth_email_access`.
- The missing-function detection is incorrectly implemented.
- An old service worker or CDN cache serves an outdated application.

A missing-function guard must prevent repeated invalid calls, but must not silently break required business functionality.

## 7. TEST frontend deployment is required

The previous report explicitly stated:

> The frontend changes exist only in your working tree. The TEST web app keeps showing the old behaviour until that frontend is deployed.

This is a critical unresolved issue.

Inspect the project's existing deployment configuration and documentation.

Identify the actual hosting platform and the established TEST deployment procedure.

After correcting the frontend:

1. Run lint.
2. Run relevant unit tests.
3. Run the browser tests.
4. Run the TEST build.
5. Confirm the build uses the TEST Supabase URL and publishable key.
6. Verify no privileged secrets are included.
7. Confirm the target is the TEST web application.
8. Deploy the corrected frontend to TEST using the approved deployment mechanism.
9. Verify the deployed version, bundle and deployment result.
10. Do not deploy to production.

A successful local build is not proof of deployment.

Do not report the deployment as complete until the new frontend is actually served by the TEST application.

After deployment, test using a fresh browser session and perform a hard refresh. Account for CDN and service worker caching.

## 8. Verify the actual browser Network requests

This is mandatory.

Open the deployed TEST application and reproduce the affected workflows.

Inspect the real Network requests for:

```text
/rest/v1/rpc/tasks_employee_access
/rest/v1/rpc/auth_email_access
```

For each request, establish:

- Whether it is still sent.
- Which component initiated it.
- The exact request payload.
- The response status.
- The response body.
- Whether the required application behavior works.

Acceptance criteria:

**`tasks_employee_access`**

- If required, the RPC exists and returns correct authorized data.
- It does not return 404.
- Unauthorized requests are correctly rejected.
- No employee receives access to unauthorized records.

**`auth_email_access`**

- The obsolete RPC is not called when it is not part of the current TEST architecture.
- The approved invitation workflow works.
- No repeated 404 requests occur.
- Invitation permissions remain correct.

There must be no workaround that only hides errors in the browser console while the application silently loses functionality.

If a function is intentionally unavailable, the application must not continue sending requests to it.

## 9. Security verification

Review the complete browser-accessible Supabase security model.

Verify:

- Publishable key usage.
- RLS status and policies.
- RPC execution privileges.
- Security-definer functions.
- Storage policies.
- Authentication requirements.
- User and employee data isolation.
- Edge Function authentication.
- TEST secrets.

Do not introduce broad anonymous access or unrestricted execution grants.

A publishable key being visible in browser Network is not a security vulnerability by itself.

The security boundary must be enforced by the database and backend.

## 10. Regression testing

Run and update tests covering:

- Both RPC call paths.
- Missing-function behavior.
- Session initialization.
- Owner access.
- Administrator access.
- Employee access restrictions.
- Employee invitation workflow.
- Database permissions.
- Existing task and employee workflows.
- Browser behavior after deployment.
- No unnecessary repeated RPC calls.

Run:

- Unit tests.
- Integration tests.
- Browser/E2E tests.
- Lint.
- TEST build.

Do not silently increase skipped tests.

Preserve the existing previously passing test coverage.

## 11. Final acceptance criteria

This task is complete only when:

1. Both RPC errors have been fixed at their actual root causes.
2. The correct employee-access functionality works.
3. The correct invitation functionality works.
4. No obsolete RPC is called by the TEST frontend.
5. No repeated missing-function requests occur.
6. Supabase authentication behaves correctly.
7. The publishable key is used correctly.
8. No service-role or secret key is exposed in the frontend.
9. RLS and permissions remain secure.
10. The corrected frontend has actually been deployed to TEST.
11. Real browser Network requests have been verified.
12. Relevant application workflows have been tested.
13. Existing functionality has not regressed.
14. The execution log and traceability matrix are updated.

## 12. Final report

Provide:

- Root cause of each 404.
- Exact files changed.
- Database functions involved.
- Whether any migrations were applied.
- Whether a schema cache refresh was necessary.
- Explanation of the Authorization header behavior.
- Confirmation of publishable key handling.
- Security audit results.
- Frontend deployment URL and deployment confirmation.
- Actual Network request status for both endpoints.
- Unit, integration and browser test results.
- Remaining blockers.

Explicitly distinguish:

- Fixed locally.
- Applied to TEST.
- Deployed to TEST.
- Verified in the actual browser.

Never claim these states are interchangeable.

Production must remain untouched.

**Final objective: The TEST application must function correctly without the two recurring 404 errors, with proper Supabase authentication, secure API access and the expected employee-access and invitation functionality.**
