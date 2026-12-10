-- Plan 2, Stage 3C (task2.md РБ-022): recurrence leaves ordinary tasks. After this migration the server refuses a
-- recurrence on an ordinary task (`create` with a recurrence) and the legacy admin generator (recurring_save /
-- recurring_generate): recurring work lives only in Recurring tasks. Data is not changed; legacy columns and rows stay
-- (contracting them is a separate, later decision). Apply ONLY after the owner-approved legacy migration was executed:
-- the preflight refuses while a legacy template with a rule is not migrated.
-- Rollback: supabase/rollback/plan2/202611190005_rollback.sql.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT FROM public."Recurring_task_templates" l
   WHERE app_private.rt_legacy_rule(l.recurrence,CASE WHEN l.recurrence IS NULL THEN l.every_days END,l.starts_on,l.ends_on,NULL) IS NOT NULL
     AND NOT EXISTS(SELECT FROM app_private.recurring_legacy_migrations m WHERE m.legacy_template_id=l.id)) THEN
  RAISE EXCEPTION 'LEGACY_NOT_MIGRATED: % legacy recurring template(s) are not migrated yet (tasks_recurring_legacy_inventory)',
   (SELECT count(*) FROM public."Recurring_task_templates" l WHERE NOT EXISTS(SELECT FROM app_private.recurring_legacy_migrations m WHERE m.legacy_template_id=l.id));
 END IF;
END $$;
ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261119s4;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_action IN ('recurring_save','recurring_generate') OR (p_action='create' AND coalesce(p_args->'recurrence'->>'frequency','none')<>'none') THEN
  RAISE EXCEPTION 'RECURRENCE_MOVED';
 END IF;
 PERFORM app_private.task_validate_args_20261119s4(p_action,p_args);
END $$;
REVOKE ALL ON FUNCTION app_private.task_validate_args(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
