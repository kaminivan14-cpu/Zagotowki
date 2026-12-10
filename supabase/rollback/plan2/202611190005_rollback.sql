-- ROLLBACK of supabase/migrations/202611190005_work_recurring_legacy_off.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Re-enables the legacy recurrence paths (ordinary-task recurrence, recurring_save /
-- recurring_generate). No data is changed by this migration or by its rollback.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('app_private.task_validate_args_20261119s4(text,jsonb)') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611190005 is not applied'; END IF;
 IF to_regclass('app_private.employee_access_events') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202611190006 first'; END IF;
END $$;
-- Validator chain, order-independent (final acceptance audit 2026-11-23): TEST applied 202611190006 and 007 before
-- 005, so its task_validate_args wrappers are nested in another order than a file-order replay. Remove the wrapper
-- this migration added (the only one that calls task_validate_args_20261119s4) wherever it sits in the chain and give
-- its name to task_validate_args_20261119s4. In file order this equals the former two statements
-- «DROP task_validate_args; RENAME task_validate_args_20261119s4 TO task_validate_args».
DO $$ DECLARE w text; n integer; BEGIN
 SELECT count(*), min(p.proname) INTO n, w FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace
  WHERE s.nspname='app_private' AND (p.proname='task_validate_args' OR p.proname LIKE 'task\_validate\_args\_%')
   AND strpos(p.prosrc,'task_validate_args_20261119s4(')>0;
 IF n<>1 THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: validator chain unexpected (% wrappers call task_validate_args_20261119s4)', n; END IF;
 EXECUTE format('DROP FUNCTION app_private.%I(text,jsonb)', w);
 EXECUTE format('ALTER FUNCTION app_private.task_validate_args_20261119s4(text,jsonb) RENAME TO %I', w);
END $$;
COMMIT;
