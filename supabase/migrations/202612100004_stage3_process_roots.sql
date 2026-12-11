-- Stage 3 — РБ-039 / У-029: a launched process is one root task with the steps as its subtasks.
--  * Process_instances.root_task_id (unique): one root per run (also the guard against duplicate roots).
--  * Launch (every launch goes through app_private.task_dispatch, the only caller of process_command): after the steps
--    are created, the root task
--    «<run name> — dd.mm.yyyy» (launch date) is created — assignee = the run owner, i.e. the responsible person of the
--    template when configured, otherwise the launcher (П-12 text of РБ-039); deadline = the run deadline (end of day);
--    status «До виконання»; source_type 'process', source_metadata {process_root, process_instance_id,
--    process_version_id}; no source_namespace (namespace-based step logic — rating, finish detection, Processes view —
--    keeps counting the steps only). The top-level steps become its children in template order (= creation order);
--    templates group steps in stages, never inside each other, so the stage stays in the step metadata.
--  * Progress of the root = its direct steps (РБ-010, cancelled excluded); it can be completed after all steps (U-003).
--  * A process root is readable by everyone who can read at least one of its steps (minimal context, У-004); the
--    steps of other people stay unreadable (children_hidden in the card, not listed).
--  * Existing active runs: app_private.process_regroup_plan() (dry run, read only) and
--    app_private.process_regroup_execute(expected_runs, expected_steps) — data step 202612100005.
-- Rollback: supabase/rollback/stage3/202612100004_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('public.tasks_list(jsonb)') IS NULL OR to_regclass('app_private.migration_202612100003_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612100003'; END IF;
 IF EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='Process_instances' AND column_name='root_task_id') THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612100004 already applied'; END IF;
END $$;
ALTER TABLE public."Process_instances" ADD COLUMN root_task_id bigint UNIQUE REFERENCES public."Tasks"(id);
CREATE TABLE app_private.process_regroup_map(
 run_id bigint NOT NULL REFERENCES public."Process_instances",
 task_id bigint NOT NULL REFERENCES public."Tasks" ON DELETE CASCADE,
 root_task_id bigint NOT NULL,
 previous_parent_task_id bigint,
 executed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(run_id,task_id));
REVOKE ALL ON app_private.process_regroup_map FROM PUBLIC,anon,authenticated,service_role;

-- creates (idempotently) the root of one run and attaches its top-level steps; no event (the caller writes it)
CREATE FUNCTION app_private.process_root_create(p_instance bigint,p_creator bigint,p_title_date date) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i public."Process_instances"; def jsonb; zone text; root bigint; BEGIN
 SELECT * INTO i FROM public."Process_instances" WHERE id=p_instance FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PROCESS_NOT_FOUND'; END IF;
 IF i.root_task_id IS NOT NULL THEN RETURN i.root_task_id; END IF;
 def:=coalesce(i.execution_snapshot,'{}')||jsonb_strip_nulls(jsonb_build_object('name',coalesce(i.execution_snapshot->>'name',(SELECT definition->>'name' FROM public."Process_versions" WHERE id=i.version_id))));
 SELECT company_timezone INTO zone FROM public."Task_module_settings";
 INSERT INTO public."Tasks"(title,description,created_by_employee_id,assigned_to_employee_id,status,priority,urgency,category_id,deadline_at,source_type,source_metadata,location_id)
 VALUES(left(coalesce(nullif(trim(i.name),''),def->>'name','Процес')||' — '||to_char(p_title_date,'DD.MM.YYYY'),300),
  concat_ws(E'\n\n',nullif(def->>'goal',''),nullif(def->>'description','')),
  p_creator,i.owner_employee_id,'todo','medium','normal',
  (SELECT c.id FROM public."Task_categories" c WHERE c.id=(def->>'category_id')::bigint AND c.active),
  CASE WHEN i.deadline IS NOT NULL THEN ((i.deadline+1)::timestamp AT TIME ZONE zone)-interval '1 minute' END,
  'process',jsonb_build_object('process_root',true,'process_instance_id',i.id,'process_version_id',i.version_id),i.location_id)
 RETURNING id INTO root;
 UPDATE public."Process_instances" SET root_task_id=root WHERE id=i.id;
 INSERT INTO app_private.process_regroup_map(run_id,task_id,root_task_id,previous_parent_task_id)
  SELECT i.id,t.id,root,t.parent_task_id FROM public."Tasks" t WHERE t.source_namespace='process:'||i.id AND t.parent_task_id IS NULL;
 UPDATE public."Tasks" t SET parent_task_id=root FROM app_private.process_regroup_map m WHERE m.run_id=i.id AND m.task_id=t.id AND t.parent_task_id IS NULL;
 RETURN root;
END $$;

-- The Stage 3 dispatcher (202612100002 version, kept in app_private.migration_202612100004_prior for the rollback) is
-- replaced in place with the launch hook added: no extra wrapper frame on the launch path, which already runs close to
-- the stack limit of the PGlite tests.
CREATE TABLE app_private.migration_202612100004_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612100004_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE d text:=pg_get_functiondef('app_private.task_dispatch(text,jsonb,uuid)'::regprocedure); BEGIN
 IF position('app_private.task_department_command(p_args,p_op)' IN d)=0 OR position('process_root_create' IN d)>0 THEN RAISE EXCEPTION 'SCHEMA_DRIFT: task_dispatch is not the 202612100002 dispatcher'; END IF;
 INSERT INTO app_private.migration_202612100004_prior VALUES('app_private.task_dispatch(text,jsonb,uuid)',d);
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
 -- 202612100004: a launched run gets its root task (РБ-039)
 IF p_action='process_launch' THEN
  r:=app_private.task_dispatch_20261128(p_action,p_args,p_op);
  IF r ? 'instance_id' THEN
   root:=app_private.process_root_create((r->>'instance_id')::bigint,(app_private.task_actor()).id,app_private.task_today());
   PERFORM app_private.task_event(root,'TASK_CREATED',p_op,NULL,jsonb_build_object('reason','process_launch','process_instance_id',(r->>'instance_id')::bigint));
   r:=r||jsonb_build_object('root_task_id',root);
  END IF;
  RETURN r;
 END IF;
 -- РБ-021 reply routing keeps its own layer; every other action goes straight to the previous dispatcher chain
 IF p_action='comment' AND p_args ? 'reply_to' THEN RETURN app_private.task_dispatch_20261210(p_action,p_args,p_op); END IF;
 RETURN app_private.task_dispatch_20261128(p_action,p_args,p_op);
END $$;

-- read rule: a process root is minimal context for everyone who can read one of its steps
ALTER FUNCTION app_private.task_can_read(public."Tasks") RENAME TO task_can_read_20261210;
CREATE FUNCTION app_private.task_can_read(p_task public."Tasks") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF app_private.task_can_read_20261210(p_task) THEN RETURN true; END IF;
 RETURN coalesce(p_task.source_metadata->>'process_root'='true' AND p_task.deleted_at IS NULL AND EXISTS(
  SELECT FROM public."Tasks" s WHERE s.source_namespace='process:'||(p_task.source_metadata->>'process_instance_id') AND s.deleted_at IS NULL AND app_private.task_can_read_20261210(s)),false);
END $$;

-- dry run (read only): what the regroup would do for every active run without a root
CREATE FUNCTION app_private.process_regroup_plan() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
  'runs',coalesce(jsonb_agg(jsonb_build_object(
   'run_id',i.id,'name',coalesce(nullif(trim(i.name),''),i.execution_snapshot->>'name',(SELECT v.definition->>'name' FROM public."Process_versions" v WHERE v.id=i.version_id)),'version_id',i.version_id,'launched',(i.created_at AT TIME ZONE (SELECT company_timezone FROM public."Task_module_settings"))::date,
   'root_title',left(coalesce(nullif(trim(i.name),''),i.execution_snapshot->>'name',(SELECT v.definition->>'name' FROM public."Process_versions" v WHERE v.id=i.version_id),'Процес')||' — '||to_char((i.created_at AT TIME ZONE (SELECT company_timezone FROM public."Task_module_settings"))::date,'DD.MM.YYYY'),300),
   'root_assignee',i.owner_employee_id,'root_assignee_active',EXISTS(SELECT FROM public."Employees" e WHERE e.id=i.owner_employee_id AND e.active AND e.archived_at IS NULL),
   'steps',(SELECT count(*) FROM public."Tasks" t WHERE t.source_namespace='process:'||i.id),
   'steps_to_attach',(SELECT jsonb_agg(t.id ORDER BY t.id) FROM public."Tasks" t WHERE t.source_namespace='process:'||i.id AND t.parent_task_id IS NULL),
   'nested_steps_kept',(SELECT count(*) FROM public."Tasks" t WHERE t.source_namespace='process:'||i.id AND t.parent_task_id IS NOT NULL),
   'deleted_steps',(SELECT count(*) FROM public."Tasks" t WHERE t.source_namespace='process:'||i.id AND t.deleted_at IS NOT NULL),
   'statuses',(SELECT jsonb_object_agg(s.status,s.n) FROM (SELECT status,count(*) n FROM public."Tasks" t WHERE t.source_namespace='process:'||i.id GROUP BY status) s),
   'conflicts',(SELECT coalesce(jsonb_agg(c),'[]') FROM (
     SELECT 'parent_outside_run:'||t.id AS c FROM public."Tasks" t WHERE t.source_namespace='process:'||i.id AND t.parent_task_id IS NOT NULL
       AND NOT EXISTS(SELECT FROM public."Tasks" p WHERE p.id=t.parent_task_id AND p.source_namespace='process:'||i.id)
     UNION ALL SELECT 'no_steps' WHERE NOT EXISTS(SELECT FROM public."Tasks" t WHERE t.source_namespace='process:'||i.id)
     UNION ALL SELECT 'owner_missing' WHERE NOT EXISTS(SELECT FROM public."Employees" e WHERE e.id=i.owner_employee_id)) c)
  ) ORDER BY i.id),'[]'),
  'completed_runs_untouched',(SELECT count(*) FROM public."Process_instances" WHERE finished_at IS NOT NULL),
  'runs_with_root',(SELECT count(*) FROM public."Process_instances" WHERE root_task_id IS NOT NULL))
 FROM public."Process_instances" i WHERE i.finished_at IS NULL AND i.root_task_id IS NULL $$;

-- execution (data step): refuses on any conflict or when the plan does not match the reviewed dry run
CREATE FUNCTION app_private.process_regroup_execute(p_expected_runs integer,p_expected_steps integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE plan jsonb:=app_private.process_regroup_plan(); r jsonb; root bigint; done jsonb:='[]'; t public."Tasks"; zone text; BEGIN
 IF jsonb_array_length(plan->'runs')<>p_expected_runs OR (SELECT coalesce(sum(jsonb_array_length(x->'steps_to_attach')),0) FROM jsonb_array_elements(plan->'runs') x)<>p_expected_steps THEN
  RAISE EXCEPTION 'REGROUP_PLAN_CHANGED: %', plan; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(plan->'runs') x WHERE jsonb_array_length(x->'conflicts')>0) THEN RAISE EXCEPTION 'REGROUP_CONFLICTS: %', plan; END IF;
 SELECT company_timezone INTO zone FROM public."Task_module_settings";
 FOR r IN SELECT value FROM jsonb_array_elements(plan->'runs') LOOP
  root:=app_private.process_root_create((r->>'run_id')::bigint,(SELECT owner_employee_id FROM public."Process_instances" WHERE id=(r->>'run_id')::bigint),(r->>'launched')::date);
  SELECT * INTO t FROM public."Tasks" WHERE id=root;
  -- the creation of the root is recorded (system migration; actor = the run owner, who becomes its assignee); steps keep their history
  INSERT INTO public."Task_events"(task_id,event_type,actor_employee_id,task_version,operation_id,metadata)
  VALUES(root,'TASK_CREATED',t.created_by_employee_id,t.version,gen_random_uuid(),jsonb_build_object('schema_version',1,'before',NULL,'after',to_jsonb(t),'reason','process_regroup','migration','202612100005','process_instance_id',(r->>'run_id')::bigint));
  done:=done||jsonb_build_object('run_id',(r->>'run_id')::bigint,'root_task_id',root,'attached',(SELECT count(*) FROM app_private.process_regroup_map m WHERE m.run_id=(r->>'run_id')::bigint));
 END LOOP;
 RETURN jsonb_build_object('regrouped',done);
END $$;
REVOKE ALL ON FUNCTION app_private.process_root_create(bigint,bigint,date),app_private.task_dispatch(text,jsonb,uuid),app_private.task_can_read(public."Tasks"),
 app_private.process_regroup_plan(),app_private.process_regroup_execute(integer,integer) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
