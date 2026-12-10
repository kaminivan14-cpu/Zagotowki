-- Plan 2, Stage 1 (task2.md РБ-015, РБ-016, РБ-017, РБ-018, РБ-019, РБ-021, РБ-026; У-008, У-009, У-016).
-- Additive: new status value, one nullable column constraint, one new table, new private functions, wrappers around
-- the previous dispatcher/validator (renamed *_20261111) and CREATE OR REPLACE of four read RPCs whose previous bodies
-- are restored verbatim by supabase/rollback/plan2/202611190001_rollback.sql.
-- No existing row is modified.
BEGIN;

-- ---------------------------------------------------------------------------------------------------------------
-- РБ-026 / У-016: Backlog. First status of ordinary tasks; assignee and deadline optional only while in Backlog.
-- ---------------------------------------------------------------------------------------------------------------
ALTER TABLE public."Tasks" DROP CONSTRAINT "Tasks_status_check";
ALTER TABLE public."Tasks" ADD CONSTRAINT "Tasks_status_check" CHECK (status IN ('backlog','draft','pending_approval','unplanned','planned','in_progress','paused','completed','cancelled','blocked'));
ALTER TABLE public."Tasks" ALTER COLUMN assigned_to_employee_id DROP NOT NULL;
-- An unassigned task can exist only in Backlog (or after it was cancelled/deleted from Backlog).
ALTER TABLE public."Tasks" ADD CONSTRAINT tasks_assignee_outside_backlog CHECK (assigned_to_employee_id IS NOT NULL OR status IN ('backlog','cancelled'));

-- Unassigned Backlog tasks: read rights are evaluated against the author (otherwise only the author could see them).
CREATE OR REPLACE FUNCTION app_private.task_can_read(p_task public."Tasks") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 -- coalesce: with a NULL assignee `assigned_to_employee_id=a.id` is NULL and `IF NOT NULL` would not deny.
 RETURN coalesce(EXISTS(SELECT FROM public."Task_approval_requests" r WHERE r.task_id=p_task.id AND r.status='pending' AND r.approver_employee_id=a.id AND app_private.has_permission('tasks.approve'))
  OR p_task.assigned_to_employee_id=a.id OR p_task.created_by_employee_id=a.id
  OR app_private.task_scope('tasks.read.scope',p_task.assigned_to_employee_id)
  OR (p_task.assigned_to_employee_id IS NULL AND app_private.task_scope('tasks.read.scope',p_task.created_by_employee_id)),false);
END $$;

-- Edit right shared by task editing, checklist editing (РБ-015) and Backlog transitions.
CREATE FUNCTION app_private.task_can_edit(p_task public."Tasks") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN coalesce(p_task.deleted_at IS NULL AND (p_task.created_by_employee_id=a.id OR app_private.task_scope('tasks.plan.scope',p_task.assigned_to_employee_id)
  OR (p_task.assigned_to_employee_id IS NULL AND app_private.task_scope('tasks.plan.scope',p_task.created_by_employee_id))),false);
END $$;

-- Loads, authorizes, locks and version-checks a task for a mutating command.
CREATE FUNCTION app_private.task_for_update(p_args jsonb) RETURNS public."Tasks" LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; BEGIN
 SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint;
 IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM app_private.task_lock(t.assigned_to_employee_id);
 SELECT * INTO t FROM public."Tasks" WHERE id=t.id FOR UPDATE;
 IF (p_args->>'version')::integer IS DISTINCT FROM t.version THEN RAISE EXCEPTION 'TASK_VERSION_CONFLICT'; END IF;
 RETURN t;
END $$;

-- Assignee validation shared by Backlog creation / assignment / leaving Backlog.
CREATE FUNCTION app_private.task_assignee_check(p_dest bigint) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF (p_dest=a.id AND NOT app_private.has_permission('tasks.create.self')) OR (p_dest<>a.id AND NOT app_private.task_scope('tasks.assign',p_dest)) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT FROM public."Employees" WHERE id=p_dest AND active AND archived_at IS NULL AND auth_user_id IS NOT NULL) THEN RAISE EXCEPTION 'INVALID_ASSIGNEE'; END IF;
END $$;

CREATE FUNCTION app_private.task_backlog_create(p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; d public."Tasks"; dest bigint; BEGIN
 a:=app_private.task_actor();
 dest:=(p_args->>'assigned_to_employee_id')::bigint;
 IF dest IS NULL THEN
  IF NOT app_private.has_permission('tasks.create.self') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 ELSE PERFORM app_private.task_assignee_check(dest); PERFORM app_private.task_lock(dest); END IF;
 IF coalesce(p_args->>'urgency','normal')<>'normal' THEN RAISE EXCEPTION 'BACKLOG_URGENCY'; END IF;
 IF p_args->>'parent_task_id' IS NOT NULL THEN
  SELECT * INTO d FROM public."Tasks" WHERE id=(p_args->>'parent_task_id')::bigint;
  IF NOT FOUND OR d.deleted_at IS NOT NULL OR NOT app_private.task_can_read(d) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  IF d.status IN ('completed','cancelled') THEN RAISE EXCEPTION 'PARENT_FINAL'; END IF;
 END IF;
 INSERT INTO public."Tasks"(title,description,category_id,priority,urgency,status,created_by_employee_id,assigned_to_employee_id,department_id,source_type,estimated_minutes,deadline_at,deadline_is_hard,parent_task_id,can_auto_reschedule,requires_reschedule_approval)
 VALUES(p_args->>'title',coalesce(p_args->>'description',''),(p_args->>'category_id')::bigint,coalesce(p_args->>'priority','medium'),'normal','backlog',a.id,dest,
  CASE WHEN dest IS NOT NULL THEN (SELECT department_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=dest) END,
  CASE WHEN dest IS NULL OR dest=a.id THEN 'manual' WHEN a.role IN ('owner','administrator','director','manager') THEN 'manager' ELSE 'cross_department' END,
  coalesce((p_args->>'estimated_minutes')::integer,30),(p_args->>'deadline_at')::timestamptz,coalesce((p_args->>'deadline_is_hard')::boolean,false),(p_args->>'parent_task_id')::bigint,dest IS NULL OR dest=a.id,dest IS NOT NULL AND dest<>a.id)
 RETURNING * INTO t;
 PERFORM app_private.task_event(t.id,'TASK_CREATED',p_op);
 RETURN to_jsonb(t);
END $$;

-- set_backlog {backlog:true} moves an unplanned/planned task into Backlog; {backlog:false} moves it to «Не заплановано»
-- and requires an assignee and a deadline (existing or supplied). 'assign' on a Backlog task keeps the Backlog status.
CREATE FUNCTION app_private.task_backlog_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; b jsonb; dest bigint; dl timestamptz; kind text; BEGIN
 t:=app_private.task_for_update(p_args); b:=to_jsonb(t);
 IF NOT app_private.task_can_edit(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF p_action='assign' THEN
  dest:=(p_args->>'assigned_to_employee_id')::bigint;
  IF dest IS NULL THEN RAISE EXCEPTION 'INVALID_ASSIGNEE'; END IF;
  IF dest IS NOT DISTINCT FROM t.assigned_to_employee_id THEN RETURN to_jsonb(t); END IF;
  PERFORM app_private.task_assignee_check(dest); PERFORM app_private.task_lock(dest);
  UPDATE public."Tasks" SET assigned_to_employee_id=dest,department_id=(SELECT department_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=dest) WHERE id=t.id;
  kind:='TASK_ASSIGNED';
 ELSIF jsonb_typeof(p_args->'backlog') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS';
 ELSIF (p_args->>'backlog')::boolean THEN
  IF p_args ?| ARRAY['assigned_to_employee_id','deadline_at'] THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  IF t.status='backlog' THEN RETURN to_jsonb(t); END IF;
  IF t.status NOT IN ('unplanned','planned') OR t.urgency<>'normal' THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT'; END IF;
  UPDATE public."Tasks" SET status='backlog',planned_date=NULL,planned_start_at=NULL,planned_order=NULL WHERE id=t.id;
  kind:='TASK_UPDATED';
 ELSE
  IF t.status<>'backlog' THEN RETURN to_jsonb(t); END IF;
  dest:=CASE WHEN p_args ? 'assigned_to_employee_id' THEN (p_args->>'assigned_to_employee_id')::bigint ELSE t.assigned_to_employee_id END;
  dl:=CASE WHEN p_args ? 'deadline_at' THEN (p_args->>'deadline_at')::timestamptz ELSE t.deadline_at END;
  IF dest IS NULL THEN RAISE EXCEPTION 'BACKLOG_ASSIGNEE_REQUIRED'; END IF;
  IF dl IS NULL THEN RAISE EXCEPTION 'BACKLOG_DEADLINE_REQUIRED'; END IF;
  IF dest IS DISTINCT FROM t.assigned_to_employee_id THEN PERFORM app_private.task_assignee_check(dest); PERFORM app_private.task_lock(dest); END IF;
  UPDATE public."Tasks" SET status='unplanned',assigned_to_employee_id=dest,deadline_at=dl,estimated_minutes=coalesce(estimated_minutes,30),
   department_id=CASE WHEN dest IS DISTINCT FROM t.assigned_to_employee_id THEN (SELECT department_id FROM app_private.org_assignments(app_private.task_today()) WHERE employee_id=dest) ELSE department_id END WHERE id=t.id;
  kind:='TASK_UPDATED';
 END IF;
 UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
 PERFORM app_private.task_event(t.id,kind,p_op,b,jsonb_build_object('change',p_args-ARRAY['task_id','version']));
 RETURN to_jsonb(t);
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- РБ-015: checklist add / edit / delete / reorder with activity events. Completion toggling keeps its existing path.
-- ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.task_checklist_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; b jsonb; i public."Task_checklist_items"; txt text; ids bigint[]; old_ids bigint[]; kind text; extra jsonb; BEGIN
 t:=app_private.task_for_update(p_args); b:=to_jsonb(t);
 IF NOT app_private.task_can_edit(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 IF t.status IN ('completed','cancelled') THEN RAISE EXCEPTION 'TASK_FINAL'; END IF;
 IF p_action IN ('checklist_add','checklist_edit') THEN
  txt:=trim(coalesce(p_args->>'text',''));
  IF length(txt) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'INVALID_CHECKLIST'; END IF;
 END IF;
 IF p_action IN ('checklist_edit','checklist_delete') THEN
  SELECT * INTO i FROM public."Task_checklist_items" WHERE id=(p_args->>'item_id')::bigint AND task_id=t.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_CHECKLIST'; END IF;
 END IF;
 IF p_action='checklist_add' THEN
  -- Always appended after the current last item (sort_order from older clients is accepted and ignored).
  INSERT INTO public."Task_checklist_items"(task_id,text,sort_order) VALUES(t.id,txt,coalesce((SELECT max(sort_order)+1 FROM public."Task_checklist_items" WHERE task_id=t.id),0)) RETURNING * INTO i;
  kind:='CHECKLIST_ITEM_ADDED'; extra:=jsonb_build_object('item',jsonb_build_object('id',i.id,'text',i.text));
 ELSIF p_action='checklist_edit' THEN
  IF txt=i.text THEN RETURN to_jsonb(t); END IF; -- Enter + blur or a repeated save never writes a second event
  UPDATE public."Task_checklist_items" SET text=txt WHERE id=i.id;
  kind:='CHECKLIST_ITEM_EDITED'; extra:=jsonb_build_object('item',jsonb_build_object('id',i.id,'text',txt),'old_text',i.text,'new_text',txt);
 ELSIF p_action='checklist_delete' THEN
  DELETE FROM public."Task_checklist_items" WHERE id=i.id;
  kind:='CHECKLIST_ITEM_DELETED'; extra:=jsonb_build_object('item',jsonb_build_object('id',i.id,'text',i.text,'completed',i.completed));
 ELSIF p_action='checklist_reorder' THEN
  IF jsonb_typeof(p_args->'item_ids') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_CHECKLIST'; END IF;
  SELECT array_agg(v::bigint ORDER BY o) INTO ids FROM jsonb_array_elements_text(p_args->'item_ids') WITH ORDINALITY x(v,o);
  SELECT array_agg(id ORDER BY sort_order,id) INTO old_ids FROM public."Task_checklist_items" WHERE task_id=t.id;
  -- The new order must be a permutation of exactly this task's items: no foreign, missing or duplicated ids.
  IF ids IS NULL OR old_ids IS NULL OR cardinality(ids)<>cardinality(old_ids) OR (SELECT count(DISTINCT x) FROM unnest(ids) x)<>cardinality(ids)
   OR EXISTS(SELECT FROM unnest(ids) x WHERE x<>ALL(old_ids)) THEN RAISE EXCEPTION 'INVALID_CHECKLIST'; END IF;
  IF ids=old_ids THEN RETURN to_jsonb(t); END IF;
  UPDATE public."Task_checklist_items" c SET sort_order=x.o-1 FROM unnest(ids) WITH ORDINALITY x(id,o) WHERE c.id=x.id AND c.task_id=t.id;
  kind:='CHECKLIST_REORDERED'; extra:=jsonb_build_object('old_order',to_jsonb(old_ids),'new_order',to_jsonb(ids));
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
 PERFORM app_private.task_event(t.id,kind,p_op,b,extra);
 RETURN to_jsonb(t);
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- РБ-021 / У-009: comment edit (author only) and delete (author, Director, Administrator). Comments stay immutable
-- COMMENT_ADDED events; the current text / tombstone lives in this overlay table.
-- ---------------------------------------------------------------------------------------------------------------
CREATE TABLE public."Task_comment_states"(
 event_id bigint PRIMARY KEY REFERENCES public."Task_events",
 task_id bigint NOT NULL REFERENCES public."Tasks",
 body text CHECK(body IS NULL OR length(trim(body)) BETWEEN 1 AND 10000),
 edited_at timestamptz,
 edited_by_employee_id bigint REFERENCES public."Employees",
 deleted_at timestamptz,
 deleted_by_employee_id bigint REFERENCES public."Employees",
 CHECK((deleted_at IS NULL)=(deleted_by_employee_id IS NULL)),
 CHECK((edited_at IS NULL)=(edited_by_employee_id IS NULL)),
 CHECK(deleted_at IS NULL OR body IS NULL));
CREATE INDEX task_comment_states_task ON public."Task_comment_states"(task_id);
ALTER TABLE public."Task_comment_states" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Task_comment_states" FROM PUBLIC,anon,authenticated;

INSERT INTO app_private.role_permissions(role,permission) VALUES
 ('administrator','tasks.comments.moderate'),('director','tasks.comments.moderate')
ON CONFLICT DO NOTHING;

CREATE FUNCTION app_private.task_comment_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; b jsonb; e public."Task_events"; s public."Task_comment_states"; txt text; BEGIN
 a:=app_private.task_actor();
 t:=app_private.task_for_update(p_args); b:=to_jsonb(t);
 SELECT * INTO e FROM public."Task_events" WHERE id=(p_args->>'comment_id')::bigint AND task_id=t.id AND event_type='COMMENT_ADDED';
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_COMMENT'; END IF;
 SELECT * INTO s FROM public."Task_comment_states" WHERE event_id=e.id FOR UPDATE;
 IF s.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'COMMENT_DELETED'; END IF;
 IF p_action='comment_edit' THEN
  IF e.actor_employee_id<>a.id THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  txt:=trim(coalesce(p_args->>'text',''));
  IF length(txt) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'INVALID_COMMENT'; END IF;
  IF txt=coalesce(s.body,e.metadata->>'text') THEN RETURN to_jsonb(t); END IF;
  INSERT INTO public."Task_comment_states"(event_id,task_id,body,edited_at,edited_by_employee_id) VALUES(e.id,t.id,txt,clock_timestamp(),a.id)
  ON CONFLICT(event_id) DO UPDATE SET body=EXCLUDED.body,edited_at=EXCLUDED.edited_at,edited_by_employee_id=EXCLUDED.edited_by_employee_id;
 ELSIF p_action='comment_delete' THEN
  IF e.actor_employee_id<>a.id AND NOT app_private.has_permission('tasks.comments.moderate') THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  INSERT INTO public."Task_comment_states"(event_id,task_id,body,deleted_at,deleted_by_employee_id) VALUES(e.id,t.id,NULL,clock_timestamp(),a.id)
  ON CONFLICT(event_id) DO UPDATE SET body=NULL,deleted_at=EXCLUDED.deleted_at,deleted_by_employee_id=EXCLUDED.deleted_by_employee_id;
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 UPDATE public."Tasks" SET version=version+1,updated_at=clock_timestamp() WHERE id=t.id RETURNING * INTO t;
 -- COMMENT_EDITED / COMMENT_DELETED are not notification kinds (task_notify ignores them): no repeated notification.
 PERFORM app_private.task_event(t.id,CASE p_action WHEN 'comment_edit' THEN 'COMMENT_EDITED' ELSE 'COMMENT_DELETED' END,p_op,b,
  jsonb_build_object('comment_id',e.id,'comment_author_id',e.actor_employee_id));
 RETURN to_jsonb(t);
END $$;

-- One rendering of an activity event for the viewer: actor, comment overlay (current text / tombstone) and rights.
CREATE FUNCTION app_private.task_event_json(e public."Task_events",p_task public."Tasks") RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; s public."Task_comment_states"; r jsonb; BEGIN
 a:=app_private.task_actor();
 r:=to_jsonb(e)||jsonb_build_object('actor',(SELECT jsonb_build_object('id',p.id,'name',p.name,'avatar_path',p.avatar_path) FROM public."Employees" p WHERE p.id=e.actor_employee_id));
 IF e.event_type<>'COMMENT_ADDED' THEN RETURN r; END IF;
 SELECT * INTO s FROM public."Task_comment_states" WHERE event_id=e.id;
 RETURN jsonb_set(r,'{metadata}',CASE WHEN s.deleted_at IS NOT NULL THEN (e.metadata-'text')||jsonb_build_object('deleted',true) WHEN s.body IS NOT NULL THEN e.metadata||jsonb_build_object('text',s.body) ELSE e.metadata END)
  ||jsonb_build_object('comment',jsonb_build_object(
   'edited_at',s.edited_at,'deleted_at',s.deleted_at,
   'deleted_by',(SELECT jsonb_build_object('id',p.id,'name',p.name) FROM public."Employees" p WHERE p.id=s.deleted_by_employee_id),
   'can_edit',p_task.deleted_at IS NULL AND s.deleted_at IS NULL AND e.actor_employee_id=a.id,
   'can_delete',p_task.deleted_at IS NULL AND s.deleted_at IS NULL AND (e.actor_employee_id=a.id OR app_private.has_permission('tasks.comments.moderate'))));
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Command routing and argument validation (previous versions kept under *_20261111 and called unchanged).
-- ---------------------------------------------------------------------------------------------------------------
ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261111;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE keys text[]; BEGIN
 keys:=CASE p_action
  WHEN 'checklist_edit' THEN ARRAY['task_id','version','item_id','text']
  WHEN 'checklist_delete' THEN ARRAY['task_id','version','item_id']
  WHEN 'checklist_reorder' THEN ARRAY['task_id','version','item_ids']
  WHEN 'comment_edit' THEN ARRAY['task_id','version','comment_id','text']
  WHEN 'comment_delete' THEN ARRAY['task_id','version','comment_id']
  WHEN 'set_backlog' THEN ARRAY['task_id','version','backlog','assigned_to_employee_id','deadline_at'] END;
 IF keys IS NOT NULL THEN
  IF p_args-keys<>'{}' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  IF p_args->>'deadline_at' IS NOT NULL AND (p_args->>'deadline_at') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' THEN RAISE EXCEPTION 'INVALID_ABSOLUTE_TIME'; END IF;
  RETURN;
 END IF;
 IF p_action='create' AND p_args ? 'status' THEN
  IF p_args->>'status' IS DISTINCT FROM 'backlog' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  IF p_args->>'planned_date' IS NOT NULL OR p_args->>'planned_start_at' IS NOT NULL THEN RAISE EXCEPTION 'BACKLOG_NOT_PLANNABLE'; END IF;
  IF coalesce(p_args->'recurrence'->>'frequency','none')<>'none' THEN RAISE EXCEPTION 'BACKLOG_RECURRENCE'; END IF;
  PERFORM app_private.task_validate_args_20261111(p_action,p_args-'status'); RETURN;
 END IF;
 PERFORM app_private.task_validate_args_20261111(p_action,p_args);
END $$;

ALTER FUNCTION app_private.task_dispatch(text,jsonb,uuid) RENAME TO task_dispatch_20261111;
CREATE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; BEGIN
 IF p_action IN ('checklist_add','checklist_edit','checklist_delete','checklist_reorder') THEN RETURN app_private.task_checklist_command(p_action,p_args,p_op); END IF;
 IF p_action IN ('comment_edit','comment_delete') THEN RETURN app_private.task_comment_command(p_action,p_args,p_op); END IF;
 IF p_action='set_backlog' THEN RETURN app_private.task_backlog_command(p_action,p_args,p_op); END IF;
 IF p_action='create' AND p_args->>'status'='backlog' THEN RETURN app_private.task_backlog_create(p_args-ARRAY['status','recurrence','planned_date','planned_start_at'],p_op); END IF;
 IF p_args ? 'task_id' THEN
  SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint;
  IF FOUND AND t.status='backlog' AND app_private.task_can_read(t) AND p_action IN ('assign','plan','start_task','mark_completed','complete','critical_start','result_save','result_approve') THEN
   IF p_action='assign' THEN RETURN app_private.task_backlog_command('assign',p_args,p_op); END IF;
   RAISE EXCEPTION 'BACKLOG_STATE';
  END IF;
  -- Older commands compare assigned_to_employee_id with the actor; with a NULL assignee that comparison is NULL and
  -- would not deny. For unassigned tasks the edit right (author / planner over the author) decides instead.
  IF FOUND AND t.assigned_to_employee_id IS NULL AND p_action IN ('checklist_toggle','file_register','result_save','result_approve') AND NOT app_private.task_can_edit(t) THEN
   RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN app_private.task_dispatch_20261111(p_action,p_args,p_op);
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Read RPCs: comment overlay, event count (РБ-016), multi-select filters / Show closed / aligned counters
-- (РБ-017–РБ-019), Backlog never overdue (РБ-026).
-- ---------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tasks_details(p_task bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; can_edit boolean; BEGIN
 a:=app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=p_task;
 IF NOT FOUND OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 can_edit:=app_private.task_can_edit(t);
 RETURN jsonb_build_object('task',to_jsonb(t),
  'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=t.assigned_to_employee_id),
  'creator',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=t.created_by_employee_id),
  'parent',(SELECT jsonb_build_object('id',p.id,'title',p.title,'status',p.status) FROM public."Tasks" p WHERE p.id=t.parent_task_id AND p.deleted_at IS NULL AND app_private.task_can_read(p)),
  'ancestors',(WITH RECURSIVE up AS (SELECT p.id,p.parent_task_id,p.title,p.status,1 AS level FROM public."Tasks" p WHERE p.id=t.parent_task_id AND p.deleted_at IS NULL AND app_private.task_can_read(p)
   UNION ALL SELECT p.id,p.parent_task_id,p.title,p.status,up.level+1 FROM up JOIN public."Tasks" p ON p.id=up.parent_task_id WHERE p.deleted_at IS NULL AND app_private.task_can_read(p) AND up.level<100)
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'status',status) ORDER BY level DESC),'[]') FROM up),
  'children',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'status',c.status,'priority',c.priority,'deadline_at',c.deadline_at,'version',c.version,'parent_task_id',c.parent_task_id,'assigned_to_employee_id',c.assigned_to_employee_id,'created_by_employee_id',c.created_by_employee_id,
    'assignee',(SELECT jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) FROM public."Employees" e WHERE e.id=c.assigned_to_employee_id),'progress',app_private.task_progress(c.id)) ORDER BY c.id),'[]')
   FROM public."Tasks" c WHERE c.parent_task_id=t.id AND c.deleted_at IS NULL AND app_private.task_can_read(c)),
  'children_hidden',(SELECT count(*) FROM public."Tasks" c WHERE c.parent_task_id=t.id AND c.deleted_at IS NULL AND NOT app_private.task_can_read(c)),
  'incomplete_children',(SELECT count(*) FROM public."Tasks" c WHERE c.parent_task_id=t.id AND c.deleted_at IS NULL AND c.status NOT IN ('completed','cancelled')),
  'progress',app_private.task_progress(t.id),
  'checklist',(SELECT coalesce(jsonb_agg(c ORDER BY sort_order,id),'[]') FROM public."Task_checklist_items" c WHERE task_id=t.id),
  'attachments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'mime',f.mime,'size_bytes',f.size_bytes,'created_at',f.created_at,'uploaded_by',jsonb_build_object('id',e.id,'name',e.name),'can_remove',t.deleted_at IS NULL AND (f.uploaded_by=a.id OR can_edit)) ORDER BY f.created_at DESC),'[]') FROM public."Task_files" f JOIN public."Employees" e ON e.id=f.uploaded_by WHERE f.task_id=t.id AND f.removed_at IS NULL),
  'dependencies',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',d.id,'title',d.title,'status',d.status) ORDER BY d.id),'[]') FROM public."Task_dependencies" dep JOIN public."Tasks" d ON d.id=dep.depends_on_task_id WHERE dep.task_id=t.id AND app_private.task_can_read(d)),
  'permissions',jsonb_build_object('edit',can_edit,'assign',can_edit AND app_private.has_permission('tasks.assign'),'delete',can_edit,'attach',coalesce(t.deleted_at IS NULL AND (can_edit OR t.assigned_to_employee_id=a.id),false),'work',coalesce(t.deleted_at IS NULL AND t.assigned_to_employee_id=a.id,false),
   'checklist',can_edit AND t.status NOT IN ('completed','cancelled'),'checklist_toggle',coalesce(t.deleted_at IS NULL AND (t.assigned_to_employee_id=a.id OR app_private.task_scope('tasks.plan.scope',t.assigned_to_employee_id) OR (t.assigned_to_employee_id IS NULL AND can_edit)),false)),
  'events_total',(SELECT count(*) FROM public."Task_events" e WHERE e.task_id=t.id),
  'events',(SELECT coalesce(jsonb_agg(app_private.task_event_json(x,t) ORDER BY x.id),'[]') FROM (SELECT e.* FROM public."Task_events" e WHERE e.task_id=t.id ORDER BY e.id DESC LIMIT 100) x));
END $$;

CREATE OR REPLACE FUNCTION public.tasks_events(p_task bigint,p_before bigint DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; result jsonb; BEGIN
 PERFORM app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=p_task; IF NOT FOUND OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('events',coalesce(jsonb_agg(app_private.task_event_json(x,t) ORDER BY x.id),'[]'),'next_cursor',CASE WHEN count(*)=100 THEN min(x.id) END) INTO result
 FROM (SELECT e.* FROM public."Task_events" e WHERE e.task_id=p_task AND (p_before IS NULL OR e.id<p_before) ORDER BY e.id DESC LIMIT 100) x;
 RETURN result;
END $$;

-- A notification about a later edited comment shows the current text; a deleted comment shows no text.
CREATE OR REPLACE FUNCTION public.tasks_notifications(p_filter text DEFAULT 'all',p_before bigint DEFAULT NULL,p_limit integer DEFAULT 30) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF coalesce(p_filter,'all') NOT IN ('all','unread','read') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 RETURN jsonb_build_object(
  'items',(SELECT coalesce(jsonb_agg(x ORDER BY x.id DESC),'[]') FROM (
   SELECT n.id,n.kind,n.read_at,n.created_at,n.task_id,e.event_type,
    CASE WHEN NOT r.readable THEN '{}'::jsonb
     WHEN s.deleted_at IS NOT NULL THEN (e.metadata-ARRAY['before','after','text'])||jsonb_build_object('comment_deleted',true)
     WHEN s.body IS NOT NULL THEN (e.metadata-ARRAY['before','after'])||jsonb_build_object('text',s.body,'comment_edited',true)
     ELSE e.metadata-ARRAY['before','after'] END AS metadata,
    (SELECT jsonb_build_object('id',p.id,'name',p.name,'avatar_path',p.avatar_path) FROM public."Employees" p WHERE p.id=e.actor_employee_id) AS actor,
    CASE WHEN r.readable THEN jsonb_build_object('id',t.id,'title',t.title,'status',t.status,'deleted',t.deleted_at IS NOT NULL) END AS task
   FROM public."Task_notifications" n JOIN public."Task_events" e ON e.id=n.event_id JOIN public."Tasks" t ON t.id=n.task_id
   LEFT JOIN public."Task_comment_states" s ON s.event_id=e.id
   CROSS JOIN LATERAL (SELECT app_private.task_can_read(t) AS readable) r
   WHERE n.recipient_employee_id=a.id AND (p_before IS NULL OR n.id<p_before) AND CASE coalesce(p_filter,'all') WHEN 'unread' THEN n.read_at IS NULL WHEN 'read' THEN n.read_at IS NOT NULL ELSE true END
   ORDER BY n.id DESC LIMIT greatest(1,least(coalesce(p_limit,30),100))) x),
  'unread',(SELECT count(*) FROM public."Task_notifications" WHERE recipient_employee_id=a.id AND read_at IS NULL),
  'latest_id',(SELECT max(id) FROM public."Task_notifications" WHERE recipient_employee_id=a.id));
END $$;

-- tasks_list: new keys `statuses` / `priorities` (arrays, OR inside, AND between) and `show_closed` (boolean).
-- With `show_closed` present the list uses the stage-2 semantics: closed (completed/cancelled) rows are hidden unless
-- show_closed=true, tab is 'active' or 'overdue' ('completed' is the removed separate view, П-1), and the per-view
-- counters count matching tasks under the same filters and closed visibility as the rows. Without `show_closed` the
-- 202611110001 contract (tabs, counters) is unchanged for older clients. Backlog is never overdue.
CREATE OR REPLACE FUNCTION public.tasks_list(p_query jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; result jsonb; zone text; today date;
 page integer:=greatest(1,least(coalesce((p_query->>'page')::integer,1),1000000));
 size integer:=greatest(1,least(coalesce((p_query->>'page_size')::integer,10),50));
 view text:=coalesce(nullif(p_query->>'view',''),'all'); tab text:=coalesce(nullif(p_query->>'tab',''),'all');
 sort text:=coalesce(nullif(p_query->>'sort',''),'deadline'); dir text;
 v2 boolean:=p_query ? 'show_closed'; show_closed boolean; st text[]; pr text[];
BEGIN
 a:=app_private.task_actor(); SELECT company_timezone INTO zone FROM public."Task_module_settings"; today:=app_private.task_today();
 IF jsonb_typeof(p_query) IS DISTINCT FROM 'object' OR p_query-ARRAY['page','page_size','search','tab','view','status','priority','statuses','priorities','show_closed','assignee','category','deadline_from','deadline_to','sort','dir']<>'{}' THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 IF view NOT IN ('my','team','relevant','all') OR tab NOT IN ('active','completed','overdue','all') OR sort NOT IN ('deadline','priority','created','updated','status','title') OR coalesce(p_query->>'dir','') NOT IN ('','asc','desc') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 IF v2 AND (jsonb_typeof(p_query->'show_closed')<>'boolean' OR tab='completed') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 show_closed:=coalesce((p_query->>'show_closed')::boolean,false);
 IF p_query ? 'statuses' THEN
  IF jsonb_typeof(p_query->'statuses')<>'array' THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
  SELECT array_agg(DISTINCT v) INTO st FROM jsonb_array_elements_text(p_query->'statuses') v;
 ELSIF coalesce(p_query->>'status','')<>'' THEN st:=ARRAY[p_query->>'status']; END IF;
 IF p_query ? 'priorities' THEN
  IF jsonb_typeof(p_query->'priorities')<>'array' THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
  SELECT array_agg(DISTINCT v) INTO pr FROM jsonb_array_elements_text(p_query->'priorities') v;
 ELSIF coalesce(p_query->>'priority','')<>'' THEN pr:=ARRAY[p_query->>'priority']; END IF;
 IF EXISTS(SELECT FROM unnest(st) x WHERE x NOT IN ('backlog','draft','pending_approval','unplanned','planned','in_progress','paused','completed','cancelled','blocked'))
  OR EXISTS(SELECT FROM unnest(pr) x WHERE x NOT IN ('low','medium','high','critical')) THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 dir:=coalesce(nullif(p_query->>'dir',''),CASE WHEN sort IN ('priority','created','updated') THEN 'desc' ELSE 'asc' END);
 WITH RECURSIVE reports AS MATERIALIZED (SELECT employee_id FROM app_private.org_assignments(today) WHERE manager_employee_id=a.id),
 visible AS MATERIALIZED (
  SELECT t.*,t.status NOT IN ('completed','cancelled','backlog') AND t.deadline_at<now() AS overdue,
   t.status IN ('completed','cancelled') AS closed,
   t.assigned_to_employee_id IN (SELECT employee_id FROM reports) AS team,
   t.assigned_to_employee_id=a.id OR t.created_by_employee_id=a.id
    OR EXISTS(SELECT FROM public."Task_events" e WHERE e.task_id=t.id AND e.event_type='COMMENT_ADDED' AND e.actor_employee_id=a.id)
    OR EXISTS(SELECT FROM public."Task_approval_requests" r WHERE r.task_id=t.id AND r.status='pending' AND r.approver_employee_id=a.id)
    OR (t.source_type='process' AND (t.source_metadata->'step'->>'approver_id'=a.id::text OR EXISTS(SELECT FROM public."Process_instances" i WHERE i.id=(t.source_metadata->>'process_instance_id')::bigint AND i.owner_employee_id=a.id))) AS relevant
  FROM public."Tasks" t WHERE t.deleted_at IS NULL AND app_private.task_can_read(t)
 ), base AS MATERIALIZED (
  -- every filter except the view: shared by the rows and by the per-view counters
  SELECT t.* FROM visible t WHERE
   (coalesce(p_query->>'search','')='' OR strpos(lower(t.title),lower(p_query->>'search'))>0 OR t.id::text=trim(leading '#' from p_query->>'search'))
   AND (st IS NULL OR cardinality(st)=0 OR t.status=ANY(st))
   AND (pr IS NULL OR cardinality(pr)=0 OR t.priority=ANY(pr))
   AND (coalesce(p_query->>'assignee','')='' OR t.assigned_to_employee_id=(p_query->>'assignee')::bigint)
   AND (coalesce(p_query->>'category','')='' OR t.category_id=(p_query->>'category')::bigint)
   AND (coalesce(p_query->>'deadline_from','')='' OR (t.deadline_at AT TIME ZONE zone)::date>=nullif(p_query->>'deadline_from','')::date)
   AND (coalesce(p_query->>'deadline_to','')='' OR (t.deadline_at AT TIME ZONE zone)::date<=nullif(p_query->>'deadline_to','')::date)
 ), filtered AS MATERIALIZED (
  SELECT b.* FROM base b WHERE CASE view WHEN 'my' THEN b.assigned_to_employee_id=a.id WHEN 'team' THEN b.team WHEN 'relevant' THEN b.relevant ELSE true END
 ), matching AS MATERIALIZED (
  SELECT * FROM filtered WHERE CASE WHEN v2 THEN (show_closed OR NOT closed) AND (tab<>'overdue' OR overdue)
   ELSE CASE tab WHEN 'active' THEN NOT closed WHEN 'completed' THEN closed WHEN 'overdue' THEN overdue ELSE true END END
 ), chain AS (
  -- Matching tasks plus the minimum authorized ancestor chain (У-004).
  SELECT m.id,m.parent_task_id FROM matching m
  UNION SELECT v.id,v.parent_task_id FROM chain c JOIN visible v ON v.id=c.parent_task_id
 ), nodes AS MATERIALIZED (
  SELECT v.*,EXISTS(SELECT FROM matching m WHERE m.id=v.id) AS match,
   CASE WHEN EXISTS(SELECT FROM chain c WHERE c.id=v.parent_task_id) THEN v.parent_task_id END AS tree_parent,
   CASE sort WHEN 'deadline' THEN extract(epoch FROM v.deadline_at) WHEN 'created' THEN extract(epoch FROM v.created_at) WHEN 'updated' THEN extract(epoch FROM v.updated_at) WHEN 'priority' THEN CASE v.priority WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END END AS key_num,
   CASE sort WHEN 'status' THEN v.status WHEN 'title' THEN lower(v.title) END AS key_text
  FROM visible v WHERE EXISTS(SELECT FROM chain c WHERE c.id=v.id)
 ), ranked AS MATERIALIZED (
  SELECT n.*,row_number() OVER (PARTITION BY n.tree_parent ORDER BY
   CASE WHEN dir='asc' THEN n.key_num END ASC NULLS LAST,CASE WHEN dir='desc' THEN n.key_num END DESC NULLS LAST,
   CASE WHEN dir='asc' THEN n.key_text END ASC NULLS LAST,CASE WHEN dir='desc' THEN n.key_text END DESC NULLS LAST,n.id DESC) AS sibling_rank FROM nodes n
 ), tree AS (
  SELECT r.id,0 AS depth,ARRAY[r.sibling_rank] AS path FROM ranked r WHERE r.tree_parent IS NULL
  UNION ALL SELECT r.id,w.depth+1,w.path||r.sibling_rank FROM tree w JOIN ranked r ON r.tree_parent=w.id WHERE w.depth<200
 ), page_rows AS (
  SELECT r.*,w.depth,w.path FROM ranked r JOIN tree w ON w.id=r.id WHERE w.path[1]>(page-1)*size AND w.path[1]<=page*size
 )
 SELECT jsonb_build_object(
  'items',coalesce((SELECT jsonb_agg((to_jsonb(t)-ARRAY['key_num','key_text','sibling_rank','path','team','relevant','tree_parent'])||jsonb_build_object(
   'tree_parent_id',t.tree_parent,'depth',t.depth,'match',t.match,
   'assignee',CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id',e.id,'name',e.name,'avatar_path',e.avatar_path) END,
   'category',CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('id',c.id,'name',c.name) END,
   'progress',app_private.task_progress(t.id),
   'checklist',coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'text',i.text,'completed',i.completed) ORDER BY i.sort_order,i.id) FROM public."Task_checklist_items" i WHERE i.task_id=t.id),'[]')
  ) ORDER BY t.path) FROM page_rows t LEFT JOIN public."Employees" e ON e.id=t.assigned_to_employee_id LEFT JOIN public."Task_categories" c ON c.id=t.category_id),'[]'),
  'total',(SELECT count(*) FROM tree WHERE depth=0),'matching',(SELECT count(*) FROM matching),'page',page,'page_size',size,
  'counts',(SELECT jsonb_build_object('all',count(*),'active',count(*) FILTER(WHERE NOT closed),'completed',count(*) FILTER(WHERE closed),'overdue',count(*) FILTER(WHERE overdue)) FROM filtered),
  'views',CASE WHEN v2 THEN
    (SELECT jsonb_build_object('my',count(*) FILTER(WHERE assigned_to_employee_id=a.id),'team',count(*) FILTER(WHERE team),'relevant',count(*) FILTER(WHERE relevant),'all',count(*))
     FROM base WHERE (show_closed OR NOT closed) AND (tab<>'overdue' OR overdue))
   ELSE (SELECT jsonb_build_object('my',count(*) FILTER(WHERE assigned_to_employee_id=a.id),'team',count(*) FILTER(WHERE team),'relevant',count(*) FILTER(WHERE relevant),'all',count(*)) FROM visible WHERE NOT closed) END,
  'show_closed',CASE WHEN v2 THEN show_closed END,
  'team_available',EXISTS(SELECT FROM reports),
  'assignees',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'name',e.name) ORDER BY e.name) FROM public."Employees" e WHERE e.id IN (SELECT assigned_to_employee_id FROM visible)),'[]')
 ) INTO result;
 RETURN result;
END $$;

-- Grants: private helpers have no client EXECUTE; public RPC grants are unchanged by CREATE OR REPLACE.
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='app_private' AND p.proname IN ('task_can_edit','task_for_update','task_assignee_check','task_backlog_create','task_backlog_command','task_checklist_command','task_comment_command','task_event_json','task_validate_args','task_dispatch')
 LOOP EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',f.sig); END LOOP;
END $$;
COMMIT;
