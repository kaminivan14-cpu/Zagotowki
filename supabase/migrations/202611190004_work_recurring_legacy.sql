-- Plan 2, Stage 3C (task2.md РБ-022, У-015): inventory, dry run and migration of legacy repeating ordinary tasks
-- (public."Recurring_task_templates" + the tasks linked through source_namespace='recurring:<id>') into recurring
-- templates. Applying this migration changes NO data: it adds read/plan functions and one admin command.
-- The data migration runs only when an administrator calls
--   tasks_command('recurring_legacy_migrate', {"execute": true, "legacy_ids": [...]}, <uuid>)
-- after the owner approved the inventory and the dry run ({"execute": false}). Each legacy row is migrated once
-- (Recurring_templates.legacy_template_id is unique); existing tasks keep their id, status, comments, files and
-- history and only gain the template link (marked «edited», so template changes never overwrite them).
-- Rollback: supabase/rollback/plan2/202611190004_rollback.sql.
BEGIN;

CREATE TABLE app_private.recurring_legacy_migrations(
 legacy_template_id bigint PRIMARY KEY,
 template_id bigint NOT NULL REFERENCES public."Recurring_templates",
 linked_task_ids bigint[] NOT NULL,
 executed_by_employee_id bigint NOT NULL REFERENCES public."Employees",
 executed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 operation_id uuid NOT NULL,
 plan jsonb NOT NULL);
REVOKE ALL ON app_private.recurring_legacy_migrations FROM PUBLIC,anon,authenticated;

-- Legacy rule → version-2 rule. The legacy engine (recurrence_next / recurring_generate) and rt_occurrences use the
-- same arithmetic (daily modulo, ISO-week anchoring, skipped impossible month dates, yearly MM-DD), so the dates are
-- identical; the only new element is the execution time, taken from the linked task's deadline (else 17:00, the
-- create-form default).
CREATE FUNCTION app_private.rt_legacy_rule(p_recurrence jsonb,p_every_days integer,p_anchor date,p_ends date,p_time text) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE r jsonb; BEGIN
 IF p_recurrence IS NOT NULL AND coalesce(p_recurrence->>'frequency','none')<>'none' THEN
  r:=jsonb_build_object('frequency',p_recurrence->>'frequency','interval',coalesce((p_recurrence->>'interval')::integer,1),'starts_on',p_anchor,'time',coalesce(p_time,'17:00'),'end_type',coalesce(p_recurrence->>'end_type','never'));
  IF p_recurrence->>'frequency'='weekly' THEN r:=r||jsonb_build_object('days_of_week',coalesce(p_recurrence->'days_of_week','[]')); END IF;
  IF p_recurrence->>'frequency'='monthly' THEN r:=r||jsonb_build_object('monthly_mode','day','day_of_month',coalesce((p_recurrence->>'day_of_month')::integer,extract(day FROM p_anchor)::integer)); END IF;
  IF p_recurrence->>'frequency'='yearly' THEN r:=r||jsonb_build_object('month',extract(month FROM p_anchor)::integer,'day_of_month',extract(day FROM p_anchor)::integer); END IF;
  IF p_recurrence->>'end_type'='until' THEN r:=r||jsonb_build_object('until',p_recurrence->>'until'); END IF;
  IF p_recurrence->>'end_type'='count' THEN r:=r||jsonb_build_object('count',(p_recurrence->>'count')::integer); END IF;
 ELSIF p_every_days IS NOT NULL THEN
  r:=jsonb_build_object('frequency','daily','interval',p_every_days,'starts_on',p_anchor,'time',coalesce(p_time,'17:00'),'end_type',CASE WHEN p_ends IS NULL THEN 'never' ELSE 'until' END)||CASE WHEN p_ends IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('until',p_ends) END;
 ELSE RETURN NULL; END IF;
 r:=app_private.rt_rule_check(r);
 -- Legacy series always started with the created task itself, even when its date is not a rule date (e.g. a Saturday
 -- anchor for Tue/Fri). That task is kept as its own instance; for a COUNT rule it used one of the occurrences, so the
 -- new series counts one less (count 1 = nothing after the anchor).
 IF r->>'end_type'='count' AND NOT EXISTS(SELECT FROM app_private.rt_occurrences(r,p_anchor) o WHERE o.d=p_anchor) THEN
  r:=CASE WHEN (r->>'count')::integer>1 THEN jsonb_set(r,'{count}',to_jsonb((r->>'count')::integer-1))
     ELSE (r-'count')||jsonb_build_object('end_type','until','until',p_anchor) END;
 END IF;
 RETURN r;
END $$;

-- One plan per legacy row: proposal, linked tasks with what must be preserved, and the issues that need a decision.
CREATE FUNCTION app_private.rt_legacy_plan(p_ids bigint[] DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE zone text; BEGIN
 SELECT company_timezone INTO zone FROM public."Task_module_settings";
 RETURN coalesce((SELECT jsonb_agg(x ORDER BY (x->>'legacy_id')::bigint) FROM (
  SELECT jsonb_build_object(
   'legacy_id',l.id,'title',l.title,'source',CASE WHEN l.scheduler_state='pending' THEN 'ordinary_task_form' ELSE 'admin_recurring_save' END,
   'legacy_active',l.active,'scheduler_state',l.scheduler_state,'starts_on',l.starts_on,'ends_on',l.ends_on,'every_days',l.every_days,'legacy_recurrence',l.recurrence,'generated_count',l.generated_count,
   'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'active',e.active AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL) FROM public."Employees" e WHERE e.id=l.assigned_to_employee_id),
   'created_by',l.created_by_employee_id,
   'proposed_rule',rule,'proposed_template',jsonb_build_object('title',l.title,'assigned_to_employee_id',l.assigned_to_employee_id,'category_id',l.category_id,'estimated_minutes',l.estimated_minutes,'active',true,'generate_from','today (no backfill)'),
   'already_migrated',(SELECT template_id FROM app_private.recurring_legacy_migrations m WHERE m.legacy_template_id=l.id),
   'linked_tasks',coalesce((SELECT jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'status',t.status,'occurrence_date',t.source_external_id,'parent_task_id',t.parent_task_id,
      'deleted',t.deleted_at IS NOT NULL,'deadline_at',t.deadline_at,
      'comments',(SELECT count(*) FROM public."Task_events" e WHERE e.task_id=t.id AND e.event_type='COMMENT_ADDED'),
      'attachments',(SELECT count(*) FROM public."Task_files" f WHERE f.task_id=t.id AND f.removed_at IS NULL),
      'checklist_items',(SELECT count(*) FROM public."Task_checklist_items" c WHERE c.task_id=t.id),
      'subtasks',(SELECT count(*) FROM public."Tasks" c WHERE c.parent_task_id=t.id),
      'events',(SELECT count(*) FROM public."Task_events" e WHERE e.task_id=t.id)) ORDER BY t.source_external_id,t.id)
     FROM public."Tasks" t WHERE t.source_namespace='recurring:'||l.id),'[]'),
   'issues',to_jsonb(array_remove(ARRAY[
     CASE WHEN rule IS NULL THEN 'NO_RULE: no recurrence and no every_days — nothing to migrate, kept as is' END,
     CASE WHEN NOT EXISTS(SELECT FROM public."Employees" e WHERE e.id=l.assigned_to_employee_id AND e.active AND e.archived_at IS NULL AND e.auth_user_id IS NOT NULL) THEN 'ASSIGNEE_INACTIVE: the template is migrated but generates nothing until reassigned' END,
     CASE WHEN EXISTS(SELECT FROM public."Tasks" t WHERE t.source_namespace='recurring:'||l.id AND t.source_external_id !~ '^\d{4}-\d{2}-\d{2}$') THEN 'UNPARSEABLE_OCCURRENCE: a linked task has no date key; it stays unlinked' END,
     CASE WHEN EXISTS(SELECT FROM public."Tasks" t WHERE t.source_namespace='recurring:'||l.id AND t.recurring_template_id IS NOT NULL) THEN 'ALREADY_LINKED: a linked task already belongs to a template' END,
     CASE WHEN rule IS NOT NULL AND NOT EXISTS(SELECT FROM app_private.rt_occurrences(rule,l.starts_on) o WHERE o.d=l.starts_on) THEN 'ANCHOR_NOT_ON_RULE: the first task''s date is not a rule date; it stays as its own instance and the series continues on rule dates' END,
     CASE WHEN l.scheduler_state='pending' AND NOT l.active THEN 'WAS_NEVER_GENERATED: legacy scheduler never ran (scheduler_state pending); the new template will start generating from the migration date' END,
     CASE WHEN rule IS NOT NULL AND rule->>'frequency' IN ('monthly','yearly') AND EXISTS(SELECT FROM public."Tasks" t WHERE t.source_namespace='recurring:'||l.id AND t.status NOT IN ('completed','cancelled') AND t.deleted_at IS NULL) THEN 'OPEN_INSTANCE: the next monthly/yearly instance waits until the open one is completed (П-3)' END
   ],NULL)))
  FROM public."Recurring_task_templates" l
  CROSS JOIN LATERAL (SELECT app_private.rt_legacy_rule(l.recurrence,CASE WHEN l.recurrence IS NULL THEN l.every_days END,l.starts_on,l.ends_on,
    (SELECT to_char(t.deadline_at AT TIME ZONE zone,'HH24:MI') FROM public."Tasks" t WHERE t.source_namespace='recurring:'||l.id AND t.deadline_at IS NOT NULL ORDER BY t.id LIMIT 1)) AS rule) rr
  WHERE p_ids IS NULL OR l.id=ANY(p_ids)) y(x)),'[]');
END $$;

-- РБ-022 inventory for the owner (administrators only). Read-only.
CREATE FUNCTION public.tasks_recurring_legacy_inventory() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p jsonb; BEGIN
 PERFORM app_private.task_actor();
 IF NOT app_private.has_permission('tasks.admin') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 p:=app_private.rt_legacy_plan(NULL);
 RETURN jsonb_build_object('items',p,'summary',jsonb_build_object('legacy_templates',jsonb_array_length(p),
  'migratable',(SELECT count(*) FROM jsonb_array_elements(p) x WHERE x->'proposed_rule'<>'null' AND x->>'already_migrated' IS NULL),
  'already_migrated',(SELECT count(*) FROM jsonb_array_elements(p) x WHERE x->>'already_migrated' IS NOT NULL),
  'linked_tasks',(SELECT coalesce(sum(jsonb_array_length(x->'linked_tasks')),0) FROM jsonb_array_elements(p) x),
  'with_issues',(SELECT count(*) FROM jsonb_array_elements(p) x WHERE jsonb_array_length(x->'issues')>0)));
END $$;

-- Dry run (execute=false) returns exactly what execute=true does, without writing. Re-running is a no-op per row.
CREATE FUNCTION app_private.rt_legacy_command(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; plan jsonb; item jsonb; tid bigint; linked bigint[]; done jsonb:='[]'; skipped jsonb:='[]'; ids bigint[]; BEGIN
 a:=app_private.task_actor();
 IF NOT app_private.has_permission('tasks.admin') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_args-ARRAY['execute','legacy_ids']<>'{}' OR jsonb_typeof(p_args->'execute') IS DISTINCT FROM 'boolean' OR jsonb_typeof(p_args->'legacy_ids') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 SELECT array_agg((v#>>'{}')::bigint) INTO ids FROM jsonb_array_elements(p_args->'legacy_ids') v;
 IF ids IS NULL THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
 PERFORM pg_advisory_xact_lock(20261119,4);
 plan:=app_private.rt_legacy_plan(ids);
 IF jsonb_array_length(plan)<>cardinality(ids) THEN RAISE EXCEPTION 'INVALID_LEGACY_TEMPLATE'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(plan) LOOP
  IF item->>'already_migrated' IS NOT NULL THEN skipped:=skipped||jsonb_build_array(jsonb_build_object('legacy_id',item->'legacy_id','reason','ALREADY_MIGRATED','template_id',item->'already_migrated')); CONTINUE; END IF;
  IF item->'proposed_rule'='null'::jsonb THEN skipped:=skipped||jsonb_build_array(jsonb_build_object('legacy_id',item->'legacy_id','reason','NO_RULE')); CONTINUE; END IF;
  SELECT array_agg((x->>'id')::bigint ORDER BY (x->>'id')::bigint) INTO linked FROM jsonb_array_elements(item->'linked_tasks') x WHERE x->>'occurrence_date' ~ '^\d{4}-\d{2}-\d{2}$';
  IF (p_args->>'execute')::boolean THEN
   INSERT INTO public."Recurring_templates"(title,description,priority,category_id,assigned_to_employee_id,estimated_minutes,recurrence,generate_from,created_by_employee_id,legacy_template_id)
   SELECT l.title,l.description,'medium',l.category_id,l.assigned_to_employee_id,l.estimated_minutes,item->'proposed_rule',app_private.task_today(),l.created_by_employee_id,l.id
   FROM public."Recurring_task_templates" l WHERE l.id=(item->>'legacy_id')::bigint RETURNING id INTO tid;
   UPDATE public."Tasks" SET recurring_template_id=tid,recurring_occurrence=source_external_id::date,recurring_edited=true,
    source_metadata=source_metadata||jsonb_build_object('recurring',coalesce(source_metadata->'recurring','{}')||jsonb_build_object('template_id',tid,'occurrence_date',source_external_id,'migrated_from_legacy',(item->>'legacy_id')::bigint))
   WHERE id=ANY(coalesce(linked,'{}')) AND recurring_template_id IS NULL;
   INSERT INTO app_private.recurring_legacy_migrations(legacy_template_id,template_id,linked_task_ids,executed_by_employee_id,operation_id,plan)
   VALUES((item->>'legacy_id')::bigint,tid,coalesce(linked,'{}'),a.id,p_op,item);
   PERFORM app_private.rt_event(tid,'TEMPLATE_MIGRATED',p_op,jsonb_build_object('legacy_template_id',(item->>'legacy_id')::bigint,'linked_tasks',coalesce(linked,'{}')),a.id);
   PERFORM app_private.rt_generate(tid);
  END IF;
  done:=done||jsonb_build_array(jsonb_build_object('legacy_id',item->'legacy_id','title',item->'title','rule',item->'proposed_rule','linked_tasks',to_jsonb(coalesce(linked,'{}')),'issues',item->'issues','template_id',tid));
  tid:=NULL;
 END LOOP;
 RETURN jsonb_build_object('execute',(p_args->>'execute')::boolean,'migrated',done,'skipped',skipped);
END $$;

ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261119s3;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN IF p_action='recurring_legacy_migrate' THEN RETURN; END IF; PERFORM app_private.task_validate_args_20261119s3(p_action,p_args); END $$;
ALTER FUNCTION app_private.task_dispatch(text,jsonb,uuid) RENAME TO task_dispatch_20261119s3;
CREATE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF p_action='recurring_legacy_migrate' THEN RETURN app_private.rt_legacy_command(p_args,p_op); END IF; RETURN app_private.task_dispatch_20261119s3(p_action,p_args,p_op); END $$;

DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure sig,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE (n.nspname='app_private' AND p.proname IN ('rt_legacy_rule','rt_legacy_plan','rt_legacy_command','task_dispatch','task_validate_args')) OR (n.nspname='public' AND p.proname='tasks_recurring_legacy_inventory')
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.sig);
  IF f.proname='tasks_recurring_legacy_inventory' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.sig); END IF;
 END LOOP;
END $$;
COMMIT;
