-- Plan 2, Stage 2 (task2.md РБ-020; У-010, У-011): who deletes, cascade to every descendant, soft delete into a
-- 30-day trash, restore of exactly one deletion operation, and the server-side permanent purge (claim → Storage API
-- removal by the tasks-maintenance Edge Function → finish). Replaces the D-1/D-26 policy («a task with subtasks
-- cannot be deleted»). Additive; no existing row is modified. Rollback: supabase/rollback/plan2/202611190002_rollback.sql.
BEGIN;

CREATE TABLE public."Task_deletion_operations"(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 operation_id uuid NOT NULL UNIQUE,
 root_task_id bigint NOT NULL,                       -- no FK: the record outlives the purged task
 root_title text,                                    -- cleared on purge (content is erased, the audit record stays)
 task_count integer NOT NULL CHECK(task_count>=1),   -- root + descendants
 deleted_by_employee_id bigint NOT NULL REFERENCES public."Employees",
 deleted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status text NOT NULL DEFAULT 'deleted' CHECK(status IN ('deleted','restored','purging','purged')),
 restored_by_employee_id bigint REFERENCES public."Employees",
 restored_at timestamptz,
 root_parent_reset boolean,
 purge_claimed_at timestamptz,
 purged_at timestamptz,
 purge_result jsonb,
 CHECK((status='restored')=(restored_at IS NOT NULL)),
 CHECK(status<>'purged' OR (purged_at IS NOT NULL AND root_title IS NULL)));
CREATE INDEX task_deletion_ops_due ON public."Task_deletion_operations"(deleted_at) WHERE status IN ('deleted','purging');
CREATE INDEX task_deletion_ops_actor ON public."Task_deletion_operations"(deleted_by_employee_id) WHERE status='deleted';
CREATE TABLE public."Task_deletion_items"(
 deletion_id bigint NOT NULL REFERENCES public."Task_deletion_operations",
 task_id bigint NOT NULL REFERENCES public."Tasks" ON DELETE CASCADE,
 depth integer NOT NULL CHECK(depth>=0),
 previous_status text NOT NULL,
 previous_parent_task_id bigint,
 PRIMARY KEY(deletion_id,task_id));
CREATE UNIQUE INDEX task_deletion_items_task ON public."Task_deletion_items"(task_id);
ALTER TABLE public."Tasks" ADD COLUMN deletion_id bigint REFERENCES public."Task_deletion_operations";
CREATE INDEX tasks_deletion ON public."Tasks"(deletion_id) WHERE deletion_id IS NOT NULL;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['Task_deletion_operations','Task_deletion_items'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t); EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
 END LOOP;
END $$;

-- У-010 / У-011: author, Director, Administrator. Same right lists every deletion in the trash.
INSERT INTO app_private.role_permissions(role,permission) VALUES('administrator','tasks.delete.any'),('director','tasks.delete.any') ON CONFLICT DO NOTHING;

CREATE FUNCTION app_private.task_can_delete(p_task public."Tasks") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN coalesce(p_task.deleted_at IS NULL AND app_private.task_can_read(p_task) AND (p_task.created_by_employee_id=a.id OR app_private.has_permission('tasks.delete.any')),false);
END $$;
CREATE FUNCTION app_private.task_trash_visible(p_op public."Task_deletion_operations") RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN coalesce(p_op.deleted_by_employee_id=a.id OR app_private.has_permission('tasks.delete.any'),false);
END $$;

-- Active descendants of a task at every depth (cycle-safe: parent links are acyclic by task_parent_guard, and the
-- recursion carries the visited path anyway).
CREATE FUNCTION app_private.task_active_subtree(p_task bigint) RETURNS TABLE(task_id bigint,depth integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH RECURSIVE s(id,depth,path) AS (SELECT p_task,0,ARRAY[p_task]
  UNION ALL SELECT c.id,s.depth+1,s.path||c.id FROM s JOIN public."Tasks" c ON c.parent_task_id=s.id WHERE c.deleted_at IS NULL AND c.id<>ALL(s.path))
 SELECT id,depth FROM s
$$;

CREATE FUNCTION app_private.task_trash_command(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; o public."Task_deletion_operations"; i record; b jsonb; n integer; busy integer; parent_ok boolean; reset boolean; BEGIN
 a:=app_private.task_actor();
 IF p_action='delete' THEN
  SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint;
  IF NOT FOUND OR NOT app_private.task_can_delete(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO t FROM public."Tasks" WHERE id=t.id FOR UPDATE;
  IF (p_args->>'version')::integer IS DISTINCT FROM t.version THEN RAISE EXCEPTION 'TASK_VERSION_CONFLICT'; END IF;
  -- tasks_command already holds the exclusive graph lock: the subtree, its count and the update use one snapshot.
  PERFORM 1 FROM public."Tasks" x JOIN app_private.task_active_subtree(t.id) s ON s.task_id=x.id FOR UPDATE OF x;
  SELECT count(*)-1,count(*) FILTER(WHERE x.status IN ('in_progress','paused','pending_approval')) INTO n,busy FROM public."Tasks" x JOIN app_private.task_active_subtree(t.id) s ON s.task_id=x.id;
  IF busy>0 THEN RAISE EXCEPTION 'TASK_STATE_CONFLICT' USING DETAIL=format('%s task(s) in the hierarchy are in progress, paused or awaiting approval',busy); END IF;
  -- The confirmation dialog shows the server count; a change in between asks the user to confirm again.
  IF p_args ? 'expected_subtasks' AND (p_args->>'expected_subtasks')::integer IS DISTINCT FROM n THEN RAISE EXCEPTION 'DELETE_COUNT_CHANGED' USING DETAIL=n::text; END IF;
  INSERT INTO public."Task_deletion_operations"(operation_id,root_task_id,root_title,task_count,deleted_by_employee_id) VALUES(p_op,t.id,t.title,n+1,a.id) RETURNING * INTO o;
  FOR i IN SELECT x.*,s.depth FROM public."Tasks" x JOIN app_private.task_active_subtree(t.id) s ON s.task_id=x.id ORDER BY s.depth,x.id LOOP
   b:=to_jsonb(i)-'depth';
   INSERT INTO public."Task_deletion_items"(deletion_id,task_id,depth,previous_status,previous_parent_task_id) VALUES(o.id,i.id,i.depth,i.status,i.parent_task_id);
   UPDATE public."Tasks" SET deleted_at=o.deleted_at,deleted_by_employee_id=a.id,deletion_id=o.id,status=CASE WHEN status='completed' THEN status ELSE 'cancelled' END,version=version+1,updated_at=clock_timestamp() WHERE id=i.id;
   UPDATE public."Task_work_contexts" SET return_task_ids=array_remove(return_task_ids,i.id) WHERE i.id=ANY(return_task_ids);
   -- one activity event per task; only the root event notifies (cascade events carry `cascade`, see task_notify)
   PERFORM app_private.task_event(i.id,'TASK_DELETED',p_op,b,CASE WHEN i.depth=0 THEN jsonb_build_object('deletion_id',o.id,'subtasks',n) ELSE jsonb_build_object('deletion_id',o.id,'root_task_id',t.id,'cascade',true) END);
  END LOOP;
  -- РБ-020: assignees of every deleted task learn about it once, through the root task's event.
  INSERT INTO public."Task_notifications"(recipient_employee_id,task_id,event_id,kind)
  SELECT DISTINCT x.assigned_to_employee_id,t.id,(SELECT id FROM public."Task_events" WHERE task_id=t.id AND operation_id=p_op AND event_type='TASK_DELETED'),'TASK_DELETED'
  FROM public."Task_deletion_items" d JOIN public."Tasks" x ON x.id=d.task_id JOIN public."Employees" e ON e.id=x.assigned_to_employee_id AND e.active AND e.archived_at IS NULL
  WHERE d.deletion_id=o.id AND x.assigned_to_employee_id IS NOT NULL AND x.assigned_to_employee_id<>a.id
  ON CONFLICT DO NOTHING;
  PERFORM app_private.task_admin_audit('task_deletion',o.id::text,'delete',NULL,jsonb_build_object('root_task_id',t.id,'task_count',n+1),p_op);
  SELECT * INTO t FROM public."Tasks" WHERE id=t.id;
  RETURN to_jsonb(t)||jsonb_build_object('deletion_id',o.id,'subtasks',n);
 ELSIF p_action='trash_restore' THEN
  SELECT * INTO o FROM public."Task_deletion_operations" WHERE id=(p_args->>'deletion_id')::bigint FOR UPDATE;
  IF NOT FOUND OR NOT app_private.task_trash_visible(o) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  IF o.status<>'deleted' OR o.deleted_at+interval '30 days'<=clock_timestamp() THEN RAISE EXCEPTION 'TRASH_NOT_RESTORABLE'; END IF;
  -- The root keeps its parent only if that parent is active now; otherwise it becomes a root task (РБ-020).
  SELECT p.id IS NOT NULL AND p.deleted_at IS NULL,d.previous_parent_task_id IS NOT NULL INTO parent_ok,reset FROM public."Task_deletion_items" d LEFT JOIN public."Tasks" p ON p.id=d.previous_parent_task_id WHERE d.deletion_id=o.id AND d.depth=0;
  parent_ok:=coalesce(parent_ok,false); reset:=coalesce(reset,false) AND NOT parent_ok;
  FOR i IN SELECT d.*,x.version AS v FROM public."Task_deletion_items" d JOIN public."Tasks" x ON x.id=d.task_id WHERE d.deletion_id=o.id ORDER BY d.depth,d.task_id LOOP
   SELECT to_jsonb(x) INTO b FROM public."Tasks" x WHERE id=i.task_id;
   -- Only this operation's rows: a task deleted by another operation under the same parent is never touched.
   UPDATE public."Tasks" SET deleted_at=NULL,deleted_by_employee_id=NULL,deletion_id=NULL,status=i.previous_status,
    parent_task_id=CASE WHEN i.depth=0 AND NOT parent_ok THEN NULL ELSE parent_task_id END,version=version+1,updated_at=clock_timestamp()
   WHERE id=i.task_id AND deletion_id=o.id;
   PERFORM app_private.task_event(i.task_id,'TASK_RESTORED',p_op,b,CASE WHEN i.depth=0 THEN jsonb_build_object('deletion_id',o.id,'restored_subtasks',o.task_count-1,'parent_reset',reset) ELSE jsonb_build_object('deletion_id',o.id,'root_task_id',o.root_task_id,'cascade',true) END);
  END LOOP;
  DELETE FROM public."Task_deletion_items" WHERE deletion_id=o.id;
  UPDATE public."Task_deletion_operations" SET status='restored',restored_by_employee_id=a.id,restored_at=clock_timestamp(),root_parent_reset=reset WHERE id=o.id;
  PERFORM app_private.task_admin_audit('task_deletion',o.id::text,'restore',jsonb_build_object('status','deleted'),jsonb_build_object('status','restored','task_count',o.task_count),p_op);
  SELECT * INTO t FROM public."Tasks" WHERE id=o.root_task_id;
  RETURN to_jsonb(t)||jsonb_build_object('deletion_id',o.id,'restored_subtasks',o.task_count-1);
 END IF;
 RAISE EXCEPTION 'INVALID_ACTION';
END $$;

-- Server-side count for the confirmation dialog («Буде видалено завдання та 7 підзавдань»).
CREATE FUNCTION public.tasks_delete_preview(p_task bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; BEGIN
 PERFORM app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=p_task;
 IF NOT FOUND OR NOT app_private.task_can_delete(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN (SELECT jsonb_build_object('task_id',t.id,'version',t.version,'subtasks',count(*)-1,'blocked',count(*) FILTER(WHERE x.status IN ('in_progress','paused','pending_approval')))
  FROM public."Tasks" x JOIN app_private.task_active_subtree(t.id) s ON s.task_id=x.id);
END $$;

-- Trash (Settings → «Видалені завдання»): the deleter sees own deletions, Director/Administrator see all.
CREATE FUNCTION public.tasks_trash() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN jsonb_build_object('all',app_private.has_permission('tasks.delete.any'),'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
   'id',o.id,'root_task_id',o.root_task_id,'title',o.root_title,'subtasks',o.task_count-1,'deleted_at',o.deleted_at,
   'purge_at',o.deleted_at+interval '30 days','days_left',greatest(0,ceil(extract(epoch FROM (o.deleted_at+interval '30 days'-clock_timestamp()))/86400)::integer),
   'deleted_by',(SELECT jsonb_build_object('id',e.id,'name',e.name) FROM public."Employees" e WHERE e.id=o.deleted_by_employee_id),
   'parent',(SELECT jsonb_build_object('id',p.id,'title',p.title,'active',p.deleted_at IS NULL) FROM public."Task_deletion_items" d JOIN public."Tasks" p ON p.id=d.previous_parent_task_id WHERE d.deletion_id=o.id AND d.depth=0),
   'can_restore',o.deleted_at+interval '30 days'>clock_timestamp()) ORDER BY o.deleted_at DESC,o.id DESC)
  FROM public."Task_deletion_operations" o WHERE o.status='deleted' AND app_private.task_trash_visible(o)),'[]'));
END $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Permanent purge after 30 days. Step 1 claims due operations and returns their Storage keys; the Edge Function
-- deletes the objects through the Storage API (deleting storage.objects rows in SQL would not remove the bytes);
-- step 2 re-checks and removes the database rows. Both steps are idempotent and safe to retry or run concurrently.
-- Only the service role may call them.
-- ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.tasks_maintenance_purge_claim(p_limit integer DEFAULT 20) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ids bigint[]; BEGIN
 -- SKIP LOCKED + the 15-minute lease: concurrent workers never claim the same operation; a crashed worker's claim
 -- expires and is retried.
 WITH due AS (SELECT id FROM public."Task_deletion_operations"
   WHERE (status='deleted' AND deleted_at+interval '30 days'<=clock_timestamp()) OR (status='purging' AND purge_claimed_at<clock_timestamp()-interval '15 minutes')
   ORDER BY deleted_at,id LIMIT greatest(1,least(coalesce(p_limit,20),200)) FOR UPDATE SKIP LOCKED),
 claimed AS (UPDATE public."Task_deletion_operations" o SET status='purging',purge_claimed_at=clock_timestamp() FROM due WHERE o.id=due.id RETURNING o.id)
 SELECT array_agg(id) INTO ids FROM claimed;
 RETURN jsonb_build_object('operations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',o.id,'tasks',o.task_count,
   'files',coalesce((SELECT jsonb_agg(f.object_key ORDER BY f.object_key) FROM public."Task_files" f JOIN public."Task_deletion_items" d ON d.task_id=f.task_id WHERE d.deletion_id=o.id),'[]')) ORDER BY o.id)
  FROM public."Task_deletion_operations" o WHERE o.id=ANY(ids)),'[]'));
END $$;

-- Task_events is append-only; the purge may delete events only of tasks that belong to an operation being purged.
CREATE OR REPLACE FUNCTION app_private.task_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN
 IF TG_OP='DELETE' AND current_setting('app.task_purge',true)='on' AND EXISTS(SELECT FROM public."Tasks" t JOIN public."Task_deletion_operations" o ON o.id=t.deletion_id WHERE t.id=OLD.task_id AND o.status='purging' AND t.deleted_at IS NOT NULL) THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'APPEND_ONLY';
END $$;

CREATE FUNCTION public.tasks_maintenance_purge_finish(p_deletion bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o public."Task_deletion_operations"; ids bigint[]; keys text[]; r jsonb; n integer; BEGIN
 SELECT * INTO o FROM public."Task_deletion_operations" WHERE id=p_deletion FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_DELETION'; END IF;
 IF o.status='purged' THEN RETURN jsonb_build_object('id',o.id,'already_purged',true); END IF;
 IF o.status<>'purging' THEN RAISE EXCEPTION 'PURGE_NOT_CLAIMED'; END IF;
 -- Re-check: every item is still soft-deleted by this very operation (a restore in between makes the op 'restored').
 SELECT array_agg(d.task_id) INTO ids FROM public."Task_deletion_items" d JOIN public."Tasks" t ON t.id=d.task_id WHERE d.deletion_id=o.id AND t.deletion_id=o.id AND t.deleted_at IS NOT NULL;
 IF coalesce(cardinality(ids),0)<>(SELECT count(*) FROM public."Task_deletion_items" WHERE deletion_id=o.id) THEN RAISE EXCEPTION 'PURGE_STATE_CONFLICT'; END IF;
 SELECT array_agg(object_key) INTO keys FROM public."Task_files" WHERE task_id=ANY(ids);
 -- Files first: the Edge Function must have removed every object through the Storage API; otherwise retry later.
 IF EXISTS(SELECT FROM storage.objects WHERE bucket_id='tasks-private' AND name=ANY(coalesce(keys,'{}'))) THEN RAISE EXCEPTION 'PURGE_FILES_REMAIN'; END IF;
 PERFORM set_config('app.task_purge','on',true);
 DELETE FROM public."Task_notifications" WHERE task_id=ANY(ids) OR event_id IN (SELECT id FROM public."Task_events" WHERE task_id=ANY(ids));
 DELETE FROM public."Task_comment_states" WHERE task_id=ANY(ids);
 DELETE FROM public."Task_checklist_items" WHERE task_id=ANY(ids);
 DELETE FROM public."Task_files" WHERE task_id=ANY(ids);
 DELETE FROM public."Task_dependencies" WHERE task_id=ANY(ids) OR depends_on_task_id=ANY(ids);
 DELETE FROM public."Task_results" WHERE task_id=ANY(ids);
 DELETE FROM public."Task_work_sessions" WHERE task_id=ANY(ids);
 DELETE FROM public."Task_planning_recommendations" WHERE task_id=ANY(ids);
 DELETE FROM public."Task_approval_requests" WHERE task_id=ANY(ids);
 DELETE FROM app_private.task_critical_ack WHERE task_id=ANY(ids);
 UPDATE public."Task_work_contexts" SET current_task_id=NULL WHERE current_task_id=ANY(ids);
 UPDATE public."Task_work_contexts" SET return_task_ids=ARRAY(SELECT x FROM unnest(return_task_ids) x WHERE x<>ALL(ids)) WHERE return_task_ids && ids;
 -- Tasks deleted by an older operation under one of these tasks become roots of their own (still in the trash).
 UPDATE public."Tasks" SET parent_task_id=NULL WHERE parent_task_id=ANY(ids) AND id<>ALL(ids);
 DELETE FROM public."Task_events" WHERE task_id=ANY(ids);
 -- children before parents
 FOR n IN SELECT DISTINCT depth FROM public."Task_deletion_items" WHERE deletion_id=o.id ORDER BY depth DESC LOOP
  DELETE FROM public."Tasks" WHERE id IN (SELECT task_id FROM public."Task_deletion_items" WHERE deletion_id=o.id AND depth=n);
 END LOOP;
 r:=jsonb_build_object('tasks',coalesce(cardinality(ids),0),'files',coalesce(cardinality(keys),0));
 UPDATE public."Task_deletion_operations" SET status='purged',purged_at=clock_timestamp(),root_title=NULL,purge_result=r WHERE id=o.id;
 RAISE LOG 'tasks_trash_purge %',jsonb_build_object('deletion_id',o.id)||r;
 RETURN jsonb_build_object('id',o.id)||r;
END $$;

-- Cascade TASK_DELETED / TASK_RESTORED events do not notify on their own (the root event covers the assignees).
-- Everything else is the 202611120001 body unchanged.
CREATE OR REPLACE FUNCTION app_private.task_notify(p_event bigint,p_task public."Tasks",p_actor bigint,p_type text,p_extra jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE parent public."Tasks"; BEGIN
 IF coalesce((p_extra->>'cascade')::boolean,false) THEN RETURN; END IF;
 -- 202611120001: unchanged assignee => no assignment notification
 IF p_type='TASK_ASSIGNED' AND EXISTS(SELECT FROM public."Task_events" e WHERE e.id=p_event
     AND (e.metadata->'before'->>'assigned_to_employee_id')::bigint IS NOT DISTINCT FROM p_task.assigned_to_employee_id) THEN RETURN; END IF;
 IF p_type='TASK_UPDATED' AND (p_extra ? 'recurrence' OR p_extra->>'reason'='process_launch') THEN RETURN; END IF;
 IF p_type NOT IN ('TASK_CREATED','COMMENT_ADDED','TASK_UPDATED','TASK_ASSIGNED','TASK_PLANNED','TASK_STARTED','TASK_RESUMED','TASK_PAUSED','TASK_COMPLETED','TASK_POSTPONED','TASK_CANCELLED','TASK_DELETED','TASK_REOPENED','TASK_PARENT_CHANGED','TASK_ATTACHMENT_ADDED','TASK_ATTACHMENT_REMOVED','TASK_AUTO_RESCHEDULED','TASK_RESCHEDULE_REQUESTED','TASK_RESCHEDULE_APPROVED','TASK_RESCHEDULE_REJECTED','TASK_APPROVAL_REQUESTED','TASK_APPROVAL_APPROVED','TASK_APPROVAL_REJECTED','TASK_RESULT_SUBMITTED','TASK_RESULT_APPROVED','TASK_CRITICAL_DECLINED') THEN RETURN; END IF;
 INSERT INTO public."Task_notifications"(recipient_employee_id,task_id,event_id,kind)
 SELECT DISTINCT r.id,p_task.id,p_event,p_type FROM (
  SELECT p_task.assigned_to_employee_id AS id UNION SELECT p_task.created_by_employee_id
  UNION SELECT e.actor_employee_id FROM public."Task_events" e WHERE e.task_id=p_task.id AND e.event_type='COMMENT_ADDED'
  UNION SELECT r.approver_employee_id FROM public."Task_approval_requests" r WHERE r.task_id=p_task.id AND r.status='pending'
  UNION SELECT i.owner_employee_id FROM public."Process_instances" i WHERE p_task.source_type='process' AND i.id=(p_task.source_metadata->>'process_instance_id')::bigint
  UNION SELECT (p_task.source_metadata->'step'->>'approver_id')::bigint
 ) r JOIN public."Employees" e ON e.id=r.id AND e.active AND e.archived_at IS NULL WHERE r.id IS NOT NULL AND r.id<>p_actor
 ON CONFLICT DO NOTHING;
 IF p_type IN ('TASK_COMPLETED','TASK_CANCELLED','TASK_DELETED','TASK_CREATED','TASK_PARENT_CHANGED','TASK_REOPENED') THEN
  FOR parent IN SELECT * FROM public."Tasks" WHERE deleted_at IS NULL AND (id=p_task.parent_task_id OR (p_type='TASK_PARENT_CHANGED' AND id=(p_extra->>'previous_parent_task_id')::bigint)) LOOP
   INSERT INTO public."Task_notifications"(recipient_employee_id,task_id,event_id,kind)
   SELECT DISTINCT r.id,parent.id,p_event,'PROGRESS_CHANGED' FROM (SELECT parent.assigned_to_employee_id AS id UNION SELECT parent.created_by_employee_id) r JOIN public."Employees" e ON e.id=r.id AND e.active AND e.archived_at IS NULL WHERE r.id<>p_actor
   ON CONFLICT DO NOTHING;
  END LOOP;
 END IF;
END $$;

-- Routing: delete / restore go to the trash command; no other command may touch a soft-deleted task.
ALTER FUNCTION app_private.task_dispatch(text,jsonb,uuid) RENAME TO task_dispatch_20261119;
CREATE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_action IN ('delete','trash_restore') THEN RETURN app_private.task_trash_command(p_action,p_args,p_op); END IF;
 IF p_args ? 'task_id' AND EXISTS(SELECT FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint AND deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 RETURN app_private.task_dispatch_20261119(p_action,p_args,p_op);
END $$;
ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261119;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_action='delete' THEN
  IF p_args-ARRAY['task_id','version','expected_subtasks']<>'{}' OR jsonb_typeof(p_args->'task_id') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF; RETURN;
 ELSIF p_action='trash_restore' THEN
  IF p_args-ARRAY['deletion_id']<>'{}' OR jsonb_typeof(p_args->'deletion_id') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF; RETURN;
 END IF;
 PERFORM app_private.task_validate_args_20261119(p_action,p_args);
END $$;

-- Details of a soft-deleted task: full read-only data for whoever may see it in the trash; everyone else (e.g. an
-- assignee following the TASK_DELETED notification) gets only the «Завдання видалено» state, never an error.
ALTER FUNCTION public.tasks_details(bigint) RENAME TO tasks_details_20261119;
ALTER FUNCTION public.tasks_details_20261119(bigint) SET SCHEMA app_private;
-- it was granted to authenticated as the public RPC; inside app_private it is called only by the new wrapper
REVOKE EXECUTE ON FUNCTION app_private.tasks_details_20261119(bigint) FROM authenticated;
CREATE FUNCTION public.tasks_details(p_task bigint) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; t public."Tasks"; o public."Task_deletion_operations"; r jsonb; BEGIN
 a:=app_private.task_actor(); SELECT * INTO t FROM public."Tasks" WHERE id=p_task;
 IF NOT FOUND THEN
  -- a purged task (or a wrong id) behaves like an unreadable one
  RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501';
 END IF;
 IF t.deleted_at IS NOT NULL THEN
  SELECT * INTO o FROM public."Task_deletion_operations" WHERE id=t.deletion_id;
  IF NOT (app_private.task_can_read(t) OR EXISTS(SELECT FROM public."Task_notifications" n WHERE n.task_id=t.id AND n.recipient_employee_id=a.id)) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  IF o.id IS NULL OR NOT app_private.task_trash_visible(o) THEN
   RETURN jsonb_build_object('deleted',true,'task',jsonb_build_object('id',t.id,'title',t.title,'deleted_at',t.deleted_at,'status',t.status));
  END IF;
 END IF;
 r:=app_private.tasks_details_20261119(p_task);
 RETURN jsonb_set(r,'{permissions}',(r->'permissions')||jsonb_build_object('delete',app_private.task_can_delete(t)))
  ||jsonb_build_object('deletion',CASE WHEN o.id IS NOT NULL THEN jsonb_build_object('id',o.id,'deleted_at',o.deleted_at,'purge_at',o.deleted_at+interval '30 days','root_task_id',o.root_task_id) END);
END $$;

-- Notifications of trashed tasks disappear (except the TASK_DELETED notice itself, which opens «Завдання видалено»).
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
   CROSS JOIN LATERAL (SELECT app_private.task_can_read(t) OR (t.deleted_at IS NOT NULL AND n.kind='TASK_DELETED') AS readable) r
   WHERE n.recipient_employee_id=a.id AND (t.deleted_at IS NULL OR n.kind='TASK_DELETED') AND (p_before IS NULL OR n.id<p_before) AND CASE coalesce(p_filter,'all') WHEN 'unread' THEN n.read_at IS NULL WHEN 'read' THEN n.read_at IS NOT NULL ELSE true END
   ORDER BY n.id DESC LIMIT greatest(1,least(coalesce(p_limit,30),100))) x),
  'unread',(SELECT count(*) FROM public."Task_notifications" n JOIN public."Tasks" t ON t.id=n.task_id WHERE n.recipient_employee_id=a.id AND n.read_at IS NULL AND (t.deleted_at IS NULL OR n.kind='TASK_DELETED')),
  'latest_id',(SELECT max(id) FROM public."Task_notifications" WHERE recipient_employee_id=a.id));
END $$;
CREATE OR REPLACE FUNCTION public.tasks_notifications_unread() RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN a:=app_private.task_actor();
 RETURN (SELECT count(*)::integer FROM public."Task_notifications" n JOIN public."Tasks" t ON t.id=n.task_id WHERE n.recipient_employee_id=a.id AND n.read_at IS NULL AND (t.deleted_at IS NULL OR n.kind='TASK_DELETED'));
END $$;

-- D-1 / РБ-020: operational counters ignore trashed tasks. A deleted task that had been completed keeps status
-- 'completed' (needed for restore) and was still counted in «виконано сьогодні» and listed / counted in planning days.
-- Same bodies as before plus `deleted_at IS NULL`; historical reports (tasks_report*, hidden by У-006) are unchanged.
CREATE OR REPLACE FUNCTION public.tasks_execution_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE a public."Employees"; BEGIN a:=app_private.task_actor();
 RETURN public.tasks_work_state() || jsonb_build_object(
 'next',(SELECT to_jsonb(t) FROM app_private.task_queue_candidate(a.id)t),
 'session_started_at',(SELECT started_at FROM public."Task_work_sessions" WHERE employee_id=a.id AND ended_at IS NULL),
 'completed_today',(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=a.id AND status='completed' AND deleted_at IS NULL AND (completed_at AT TIME ZONE (SELECT company_timezone FROM public."Task_module_settings"))::date=app_private.task_today()),
 'locations',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name),'[]') FROM public."Locations" WHERE active AND (a.role IN ('owner','administrator') OR id=a.location_id))
 );END $function$;
CREATE OR REPLACE FUNCTION public.tasks_planning(p_employee bigint, p_from date, p_to date, p_cursor bigint DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ DECLARE a public."Employees"; page jsonb; next_id bigint; BEGIN
 a:=app_private.task_actor(); IF p_employee IS NULL OR p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>62 THEN RAISE EXCEPTION 'INVALID_RANGE'; END IF;
 IF a.id<>p_employee AND NOT app_private.task_scope('tasks.read.scope',p_employee) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(x ORDER BY id),'[]'),CASE WHEN count(*)=100 THEN max(id) END INTO page,next_id FROM (SELECT * FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND deleted_at IS NULL AND id>p_cursor AND (planned_date BETWEEN p_from AND p_to OR planned_date IS NULL AND status='unplanned') ORDER BY id LIMIT 100)x;
 RETURN jsonb_build_object('days',(SELECT jsonb_agg(jsonb_build_object('date',d,'capacity_minutes',app_private.task_capacity(p_employee,d),'planned_minutes',app_private.task_load(p_employee,d),'task_count',(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND planned_date=d AND status<>'cancelled' AND deleted_at IS NULL),'unknown_count',(SELECT count(*) FROM public."Tasks" WHERE assigned_to_employee_id=p_employee AND planned_date=d AND estimated_minutes IS NULL AND deleted_at IS NULL AND status NOT IN ('completed','cancelled')))) FROM (SELECT p_from+i AS d FROM generate_series(0,p_to-p_from)i) dates),
 'tasks',(SELECT coalesce(jsonb_agg(v ORDER BY v->>'planned_date',v->>'planned_order'),'[]') FROM jsonb_array_elements(page)v WHERE v->>'planned_date' IS NOT NULL),
 'unplanned',(SELECT coalesce(jsonb_agg(v),'[]') FROM jsonb_array_elements(page)v WHERE v->>'planned_date' IS NULL),'next_cursor',next_id);
END $function$;

-- Grants: private helpers have no client EXECUTE; trash RPCs for authenticated users; purge only for the service role.
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure sig,n.nspname,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE (n.nspname='app_private' AND p.proname IN ('task_can_delete','task_trash_visible','task_active_subtree','task_trash_command','task_dispatch','task_validate_args'))
     OR (n.nspname='public' AND p.proname IN ('tasks_delete_preview','tasks_trash','tasks_details','tasks_maintenance_purge_claim','tasks_maintenance_purge_finish'))
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.sig);
  IF f.proname IN ('tasks_delete_preview','tasks_trash','tasks_details') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.sig); END IF;
  IF f.proname IN ('tasks_maintenance_purge_claim','tasks_maintenance_purge_finish') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.sig); END IF;
 END LOOP;
END $$;
COMMIT;
