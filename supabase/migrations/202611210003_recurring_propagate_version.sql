-- Final acceptance audit 2026-11-21 (task2.md РБ-024 / У-013, РБ-013 history principle). Rollback:
-- supabase/rollback/plan2/202611210003_rollback.sql
-- Defect: saving a recurring template propagated to its future unedited instances by always incrementing
-- Tasks.version, but wrote the TASK_UPDATED history event only when a task field changed. A save that changed nothing
-- (or only the checklist) left instances with a version that has no history entry — clients holding the previous
-- version then got a false TASK_VERSION_CONFLICT, and a checklist re-sync was not recorded at all.
-- Fix: an instance that did not change keeps its version and timestamp; a checklist re-sync is a recorded change.
BEGIN;
CREATE TABLE app_private.migration_202611210003_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202611210003_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202611210003_prior
 VALUES('app_private.rt_propagate(bigint,uuid,boolean)',pg_get_functiondef('app_private.rt_propagate(bigint,uuid,boolean)'::regprocedure));
DO $$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='app_private.rt_propagate(bigint,uuid,boolean)'::regprocedure)<>'308b02f2125d8457abc909734158af1b'
  THEN RAISE EXCEPTION 'SCHEMA_DRIFT app_private.rt_propagate'; END IF;
END $$;

CREATE OR REPLACE FUNCTION app_private.rt_propagate(p_node bigint,p_op uuid,p_rule_changed boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n public."Recurring_templates"; x public."Tasks"; b jsonb; k integer:=0; zone text; keep date[]; a public."Employees"; cl boolean; BEGIN
 a:=app_private.task_actor();
 SELECT * INTO n FROM public."Recurring_templates" WHERE id=p_node; SELECT company_timezone INTO zone FROM public."Task_module_settings";
 IF p_rule_changed AND n.recurrence IS NOT NULL THEN
  SELECT array_agg(d) INTO keep FROM app_private.rt_occurrences(n.recurrence,(app_private.rt_horizon()+interval '5 years')::date);
  PERFORM app_private.rt_hide_future(ARRAY[n.id],'rule_changed',a.id,p_op,coalesce(keep,'{}'::date[]));
 END IF;
 FOR x IN SELECT * FROM public."Tasks" WHERE recurring_template_id=n.id AND deleted_at IS NULL AND status='unplanned' AND NOT recurring_edited AND recurring_occurrence>=app_private.task_today() FOR UPDATE LOOP
  b:=to_jsonb(x); cl:=false;
  UPDATE public."Tasks" SET title=n.title,description=n.description,priority=n.priority,category_id=n.category_id,estimated_minutes=n.estimated_minutes,
   assigned_to_employee_id=n.assigned_to_employee_id,
   department_id=CASE WHEN n.assigned_to_employee_id IS DISTINCT FROM x.assigned_to_employee_id THEN (SELECT department_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=n.assigned_to_employee_id) ELSE department_id END,
   deadline_at=CASE WHEN coalesce(n.recurrence,app_private.rt_rule_ancestor_rule(n.id)) IS NOT NULL THEN ((x.recurring_occurrence+(coalesce(n.recurrence,app_private.rt_rule_ancestor_rule(n.id))->>'time')::time) AT TIME ZONE zone) ELSE deadline_at END,
   source_metadata=jsonb_set(source_metadata,'{recurring,rule_version}',to_jsonb(n.rule_version)),
   version=version+1,updated_at=clock_timestamp()
  WHERE id=x.id RETURNING * INTO x;
  -- checklist follows the template only while no item of this instance was completed
  IF NOT EXISTS(SELECT FROM public."Task_checklist_items" WHERE task_id=x.id AND completed) AND (SELECT coalesce(jsonb_agg(text ORDER BY sort_order,id),'[]') FROM public."Task_checklist_items" WHERE task_id=x.id)<>n.checklist THEN
   DELETE FROM public."Task_checklist_items" WHERE task_id=x.id;
   INSERT INTO public."Task_checklist_items"(task_id,text,sort_order) SELECT x.id,v,o-1 FROM jsonb_array_elements_text(n.checklist) WITH ORDINALITY y(v,o);
   cl:=true;
  END IF;
  IF to_jsonb(x)-ARRAY['version','updated_at','source_metadata']<>b-ARRAY['version','updated_at','source_metadata'] OR p_rule_changed OR cl THEN
   -- the TASK_UPDATED event carries `recurrence`, so task_notify sends no notification for this automatic change
   PERFORM app_private.task_event(x.id,'TASK_UPDATED',p_op,b,jsonb_build_object('recurrence',n.recurrence,'automatic',true,'reason','recurring_template_changed','recurring_template_id',n.id,'checklist_synced',cl));
   k:=k+1;
  ELSE
   -- nothing changed: the instance keeps its version and timestamp (no version without a history entry)
   UPDATE public."Tasks" SET version=(b->>'version')::integer,updated_at=(b->>'updated_at')::timestamptz,source_metadata=b->'source_metadata' WHERE id=x.id;
  END IF;
 END LOOP;
 RETURN k;
END $$;
COMMIT;
