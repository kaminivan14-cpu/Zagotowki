-- ROLLBACK of supabase/migrations/202611190004_work_recurring_legacy.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Removes the legacy-migration helpers and the admin command.
-- If the legacy migration was EXECUTED, its effect is data, not schema: the created templates, their instances and the
-- task links stay (they belong to 202611190003) and the migration log is archived in
-- app_private.rollback_202611190004_migrations. To undo an executed data migration itself, use the per-row procedure
-- in supabase/rollback/plan2/README.md («Undo an executed legacy migration») or the full restore.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.recurring_legacy_migrations') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611190004 is not applied'; END IF;
 IF to_regprocedure('app_private.task_validate_args_20261119s4(text,jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202611190005 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202611190004_migrations AS SELECT *,clock_timestamp() AS archived_at FROM app_private.recurring_legacy_migrations;
REVOKE ALL ON app_private.rollback_202611190004_migrations FROM PUBLIC,anon,authenticated;
DROP FUNCTION app_private.task_dispatch(text,jsonb,uuid);
ALTER FUNCTION app_private.task_dispatch_20261119s3(text,jsonb,uuid) RENAME TO task_dispatch;
-- Validator chain, order-independent (final acceptance audit 2026-11-23): TEST applied 202611190006 and 007 before
-- 005, so its task_validate_args wrappers are nested in another order than a file-order replay. Remove the wrapper
-- this migration added (the only one that calls task_validate_args_20261119s3) wherever it sits in the chain and give
-- its name to task_validate_args_20261119s3. In file order this equals the former two statements
-- «DROP task_validate_args; RENAME task_validate_args_20261119s3 TO task_validate_args».
DO $$ DECLARE w text; n integer; BEGIN
 SELECT count(*), min(p.proname) INTO n, w FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace
  WHERE s.nspname='app_private' AND (p.proname='task_validate_args' OR p.proname LIKE 'task\_validate\_args\_%')
   AND strpos(p.prosrc,'task_validate_args_20261119s3(')>0;
 IF n<>1 THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: validator chain unexpected (% wrappers call task_validate_args_20261119s3)', n; END IF;
 EXECUTE format('DROP FUNCTION app_private.%I(text,jsonb)', w);
 EXECUTE format('ALTER FUNCTION app_private.task_validate_args_20261119s3(text,jsonb) RENAME TO %I', w);
END $$;
DROP FUNCTION public.tasks_recurring_legacy_inventory();
DROP FUNCTION app_private.rt_legacy_command(jsonb,uuid);
DROP FUNCTION app_private.rt_legacy_plan(bigint[]);
DROP FUNCTION app_private.rt_legacy_rule(jsonb,integer,date,date,text);
DROP TABLE app_private.recurring_legacy_migrations;
COMMIT;
