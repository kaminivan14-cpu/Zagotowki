-- ROLLBACK of supabase/migrations/202611190003_work_recurring.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. See supabase/rollback/plan2/README.md for target verification and the procedure.
--
-- Reverses: Recurring_templates / Recurring_template_events, Tasks.recurring_* columns and the unique occurrence
-- index, all rt_* functions, the recurring RPCs and job entry point, and restores task_dispatch / task_validate_args.
-- Generated instances are ordinary tasks and are KEPT (they lose only their template link). Before anything is dropped
-- the rollback archives every template, template event and instance link in app_private.rollback_202611190003_*.
-- Instances hidden by deactivation / deletion / a rule change stay soft-deleted (deleted_at, no trash operation);
-- their previous status is kept in the archive. Refuses while 202611190004 (legacy migration helpers) is applied.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public."Recurring_templates"') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611190003 is not applied'; END IF;
 IF EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app_private' AND p.proname='rt_legacy_command') THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202611190004 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202611190003_templates AS SELECT *,clock_timestamp() AS archived_at FROM public."Recurring_templates";
CREATE TABLE app_private.rollback_202611190003_template_events AS SELECT * FROM public."Recurring_template_events";
CREATE TABLE app_private.rollback_202611190003_instances AS SELECT id AS task_id,recurring_template_id,recurring_occurrence,recurring_edited,source_metadata->'recurring' AS recurring FROM public."Tasks" WHERE recurring_template_id IS NOT NULL;
REVOKE ALL ON app_private.rollback_202611190003_templates,app_private.rollback_202611190003_template_events,app_private.rollback_202611190003_instances FROM PUBLIC,anon,authenticated;

DROP FUNCTION app_private.task_dispatch(text,jsonb,uuid);
ALTER FUNCTION app_private.task_dispatch_20261119s2(text,jsonb,uuid) RENAME TO task_dispatch;
DROP FUNCTION app_private.task_validate_args(text,jsonb);
ALTER FUNCTION app_private.task_validate_args_20261119s2(text,jsonb) RENAME TO task_validate_args;
DROP FUNCTION public.tasks_maintenance_recurring_generate(integer);
DROP FUNCTION public.tasks_recurring_details(bigint);
DROP FUNCTION public.tasks_recurring_list(jsonb);
DROP FUNCTION app_private.rt_command(text,jsonb,uuid);
DROP FUNCTION app_private.rt_insert_node(jsonb,bigint,uuid,integer);
DROP FUNCTION app_private.rt_rule_ancestor_rule(bigint);
DROP FUNCTION app_private.rt_propagate(bigint,uuid,boolean);
DROP FUNCTION app_private.rt_restore_future(bigint[],bigint,uuid);
DROP FUNCTION app_private.rt_hide_future(bigint[],text,bigint,uuid,date[]);
DROP FUNCTION app_private.rt_next(bigint);
DROP FUNCTION app_private.rt_generate(bigint,integer);
DROP FUNCTION app_private.rt_create_instance(bigint,date,bigint,jsonb);
DROP FUNCTION app_private.rt_group_label(bigint);
DROP FUNCTION app_private.rt_event(bigint,text,uuid,jsonb,bigint);
DROP FUNCTION app_private.rt_can_delete(public."Recurring_templates");
DROP FUNCTION app_private.rt_can_edit(public."Recurring_templates");
DROP FUNCTION app_private.rt_can_read(public."Recurring_templates");
DROP FUNCTION app_private.rt_tree_check(bigint);
DROP FUNCTION app_private.rt_recurring_ancestor(bigint);
DROP FUNCTION app_private.rt_effective(bigint);
DROP FUNCTION app_private.rt_subtree(bigint);
DROP FUNCTION app_private.rt_root(bigint);
DROP TRIGGER recurring_template_category ON public."Recurring_templates";
DROP TRIGGER recurring_template_parent_guard ON public."Recurring_templates";
DROP FUNCTION app_private.rt_tree_guard();
DROP FUNCTION app_private.rt_horizon();
DROP FUNCTION app_private.rt_long(jsonb);
DROP FUNCTION app_private.rt_occurrences(jsonb,date);
DROP FUNCTION app_private.rt_rule_check(jsonb);
DROP INDEX public.tasks_recurring_occurrence;
ALTER TABLE public."Tasks" DROP CONSTRAINT tasks_recurring_pair;
ALTER TABLE public."Tasks" DROP COLUMN recurring_edited;
ALTER TABLE public."Tasks" DROP COLUMN recurring_occurrence;
ALTER TABLE public."Tasks" DROP COLUMN recurring_template_id;
DROP TABLE public."Recurring_template_events";
DROP TABLE public."Recurring_templates";
COMMIT;
