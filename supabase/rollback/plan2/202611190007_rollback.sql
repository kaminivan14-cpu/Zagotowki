-- ROLLBACK of supabase/migrations/202611190007_work_recurring_files.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Removes template attachments: template file rows are archived in
-- app_private.rollback_202611190007_files and deleted (their Storage objects stay; remove them with the Storage API if
-- wanted). Instances keep source_metadata.attachments, which the previous task_file_read still honours for reading.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app_private' AND p.proname='rt_file_command') THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611190007 is not applied'; END IF;
END $$;
CREATE TABLE app_private.rollback_202611190007_files AS SELECT *,clock_timestamp() AS archived_at FROM public."Task_files" WHERE template_id IS NOT NULL;
REVOKE ALL ON app_private.rollback_202611190007_files FROM PUBLIC,anon,authenticated;
-- Validator chain, order-independent (final acceptance audit 2026-11-23): TEST applied 202611190006 and 007 before
-- 005, so its task_validate_args wrappers are nested in another order than a file-order replay. Remove the wrapper
-- this migration added (the only one that calls task_validate_args_20261119s6) wherever it sits in the chain and give
-- its name to task_validate_args_20261119s6. In file order this equals the former two statements
-- «DROP task_validate_args; RENAME task_validate_args_20261119s6 TO task_validate_args».
DO $$ DECLARE w text; n integer; BEGIN
 SELECT count(*), min(p.proname) INTO n, w FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace
  WHERE s.nspname='app_private' AND (p.proname='task_validate_args' OR p.proname LIKE 'task\_validate\_args\_%')
   AND strpos(p.prosrc,'task_validate_args_20261119s6(')>0;
 IF n<>1 THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: validator chain unexpected (% wrappers call task_validate_args_20261119s6)', n; END IF;
 EXECUTE format('DROP FUNCTION app_private.%I(text,jsonb)', w);
 EXECUTE format('ALTER FUNCTION app_private.task_validate_args_20261119s6(text,jsonb) RENAME TO %I', w);
END $$;
DROP FUNCTION app_private.task_dispatch(text,jsonb,uuid);
ALTER FUNCTION app_private.task_dispatch_20261119s6(text,jsonb,uuid) RENAME TO task_dispatch;
DROP FUNCTION public.tasks_details(bigint);
ALTER FUNCTION app_private.tasks_details_20261119s6(bigint) SET SCHEMA public;
ALTER FUNCTION public.tasks_details_20261119s6(bigint) RENAME TO tasks_details;
GRANT EXECUTE ON FUNCTION public.tasks_details(bigint) TO authenticated;
DROP FUNCTION public.tasks_recurring_files(bigint);
DROP FUNCTION app_private.rt_file_command(text,jsonb,uuid);
DROP TRIGGER tasks_recurring_files ON public."Tasks";
DROP FUNCTION app_private.rt_instance_files();
DROP FUNCTION app_private.rt_sync_files(bigint);
DROP FUNCTION app_private.rt_template_files(bigint);
-- app_private.task_file_read(p_id uuid) as defined before 202611190007
CREATE OR REPLACE FUNCTION app_private.task_file_read(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a public."Employees";f public."Task_files";BEGIN a:=app_private.task_actor();SELECT * INTO f FROM public."Task_files" WHERE id=p_id;
 RETURN FOUND AND f.removed_at IS NULL AND (f.uploaded_by=a.id OR (f.version_id IS NOT NULL AND app_private.has_permission('processes.read')) OR EXISTS(SELECT FROM public."Tasks"t WHERE (t.id=f.task_id OR t.source_metadata->'attachments' ? p_id::text) AND (app_private.task_can_read(t) OR t.source_metadata->'step'->>'approver_id'=a.id::text)));END $function$
;
DELETE FROM public."Task_files" WHERE template_id IS NOT NULL;
DROP INDEX public.task_files_template;
ALTER TABLE public."Task_files" DROP CONSTRAINT "Task_files_check";
ALTER TABLE public."Task_files" ADD CONSTRAINT "Task_files_check" CHECK ((task_id IS NULL)<>(version_id IS NULL));
ALTER TABLE public."Task_files" DROP COLUMN template_id;
COMMIT;
