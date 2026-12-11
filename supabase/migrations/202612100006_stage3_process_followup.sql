-- Stage 3 — РБ-034 / У-025 for process templates: the department chosen in the template («Відділ» of a step in the
-- process wizard) or at launch (run-level «Відділ») also becomes the user-visible task department (task_department_id)
-- of the launched steps; the root gets the run-level department. Only for NEW launches (the dispatcher's
-- process_launch hook): steps of runs launched or regrouped earlier are never changed. Archived departments are not
-- applied (the field stays empty; the template keeps its reference). The internal Tasks.department_id (approval
-- routing) keeps its existing launch behaviour.
-- The Stage 3 dispatcher is replaced in place again (202612100004 body kept in app_private.migration_202612100006_prior).
-- Also (РБ-039 «порядок кроків»): in the task list, process steps with the same sort key keep their template order
-- (id ascending) instead of the general newest-first tie-break; one anchored edit of public.tasks_list (prior kept).
-- Rollback: supabase/rollback/stage3/202612100006_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612100004_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612100004'; END IF;
 IF to_regclass('app_private.migration_202612100006_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100006 already applied'; END IF;
END $$;

CREATE FUNCTION app_private.process_launch_departments(p_instance bigint) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i public."Process_instances"; n integer; BEGIN
 SELECT * INTO i FROM public."Process_instances" WHERE id=p_instance;
 IF NOT FOUND THEN RETURN 0; END IF;
 UPDATE public."Tasks" s SET task_department_id=d.id FROM public."Departments" d
  WHERE s.source_namespace='process:'||i.id AND s.task_department_id IS NULL AND d.active
   AND d.id=coalesce(CASE WHEN s.source_metadata->'step'->>'department_id' ~ '^[0-9]{1,18}$' THEN (s.source_metadata->'step'->>'department_id')::bigint END,i.department_id);
 GET DIAGNOSTICS n=ROW_COUNT;
 UPDATE public."Tasks" r SET task_department_id=i.department_id
  WHERE r.id=i.root_task_id AND r.task_department_id IS NULL AND EXISTS(SELECT FROM public."Departments" d WHERE d.id=i.department_id AND d.active);
 RETURN n;
END $$;

CREATE TABLE app_private.migration_202612100006_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612100006_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_dispatch(text,jsonb,uuid)'::regprocedure); BEGIN
 IF position('process_root_create' IN d)=0 OR position('process_launch_departments' IN d)>0 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: task_dispatch is not the 202612100004 dispatcher'; END IF;
 INSERT INTO app_private.migration_202612100006_prior VALUES('app_private.task_dispatch(text,jsonb,uuid)',d);
END $$;
-- list tie-break for process steps (exact anchor, applied once)
DO $$ DECLARE d text:=pg_get_functiondef('public.tasks_list(jsonb)'::regprocedure);
 a text:=$a$CASE WHEN dir='desc' THEN n.key_text END DESC NULLS LAST,n.id DESC) AS sibling_rank$a$;
 b text:=$b$CASE WHEN dir='desc' THEN n.key_text END DESC NULLS LAST,CASE WHEN n.source_namespace LIKE 'process:%' THEN n.id END ASC NULLS LAST,n.id DESC) AS sibling_rank$b$; BEGIN
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: tasks_list tie-break anchor'; END IF;
 INSERT INTO app_private.migration_202612100006_prior VALUES('public.tasks_list(jsonb)',d);
 EXECUTE replace(d,a,b);
END $$;
CREATE OR REPLACE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; r jsonb; dep bigint; root bigint; BEGIN
 -- 202612100001: status model (РБ-032)
 IF p_action='status' THEN RETURN app_private.task_status_command(p_args,p_op); END IF;
 IF p_action IN ('timer_start','timer_stop') THEN RETURN app_private.task_timer_command(p_action,p_args,p_op); END IF;
 IF p_action='cancel' THEN -- П-9 for the older cancel action as well
  PERFORM app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint;
  IF FOUND AND NOT app_private.task_can_cancel(t) THEN RAISE EXCEPTION 'STATUS_CANCEL_DENIED' USING ERRCODE='42501'; END IF;
 END IF;
 -- 202612100002: task department (РБ-034)
 IF p_action='set_department' THEN RETURN app_private.task_department_command(p_args,p_op); END IF;
 IF p_action='create' AND p_args ? 'task_department_id' THEN
  dep:=(p_args->>'task_department_id')::bigint; PERFORM app_private.task_department_check(dep);
  r:=app_private.task_dispatch_20261128(p_action,p_args-'task_department_id',p_op);
  IF dep IS NOT NULL AND r ? 'id' THEN
   UPDATE public."Tasks" SET task_department_id=dep WHERE id=(r->>'id')::bigint;
   r:=r||jsonb_build_object('task_department_id',dep);
  END IF;
  RETURN r;
 END IF;
 IF p_action='recurring_create' AND p_args->'template' ? 'task_department_id' THEN
  dep:=(p_args->'template'->>'task_department_id')::bigint; PERFORM app_private.task_department_check(dep);
  r:=app_private.task_dispatch_20261128(p_action,jsonb_set(p_args,'{template}',(p_args->'template')-'task_department_id'),p_op);
  IF dep IS NOT NULL THEN PERFORM app_private.rt_department_set((r->>'id')::bigint,dep,p_op); r:=r||jsonb_build_object('task_department_id',dep); END IF;
  RETURN r;
 END IF;
 IF p_action='recurring_update' AND p_args ? 'task_department_id' THEN
  dep:=(p_args->>'task_department_id')::bigint;
  r:=app_private.task_dispatch_20261128(p_action,p_args-'task_department_id',p_op);
  PERFORM app_private.rt_department_set((r->>'id')::bigint,dep,p_op);
  RETURN r||jsonb_build_object('task_department_id',dep);
 END IF;
 -- 202612100004: a launched run gets its root task (РБ-039); 202612100006: and the departments of the template
 IF p_action='process_launch' THEN
  r:=app_private.task_dispatch_20261128(p_action,p_args,p_op);
  IF r ? 'instance_id' THEN
   root:=app_private.process_root_create((r->>'instance_id')::bigint,(app_private.task_actor()).id,app_private.task_today());
   PERFORM app_private.process_launch_departments((r->>'instance_id')::bigint);
   PERFORM app_private.task_event(root,'TASK_CREATED',p_op,NULL,jsonb_build_object('reason','process_launch','process_instance_id',(r->>'instance_id')::bigint));
   r:=r||jsonb_build_object('root_task_id',root);
  END IF;
  RETURN r;
 END IF;
 -- РБ-021 reply routing keeps its own layer; every other action goes straight to the previous dispatcher chain
 IF p_action='comment' AND p_args ? 'reply_to' THEN RETURN app_private.task_dispatch_20261210(p_action,p_args,p_op); END IF;
 RETURN app_private.task_dispatch_20261128(p_action,p_args,p_op);
END $$;
REVOKE ALL ON FUNCTION app_private.task_dispatch(text,jsonb,uuid),app_private.process_launch_departments(bigint) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
