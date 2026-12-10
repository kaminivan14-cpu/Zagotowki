-- РБ-021 (owner review 2026-11-29): a reply to a reply shows whom it answers.
-- Rollback: supabase/rollback/plan2/202611290001_rollback.sql
--
-- 202611280001 keeps threads one level deep: a reply to a reply joins the thread of the top-level comment and only that
-- comment was recorded (`reply_to`). In a longer thread nobody could tell which reply was being answered. Now the
-- server also records the comment that was actually answered (`reply_to_comment`, only when it differs from the thread's
-- top-level comment) in the same immutable event, and the event rendering adds a `reply_target` summary (author, time,
-- deleted flag, current text unless deleted) so the UI can show «у відповідь …» even when that comment is not loaded.
-- Replies written before this migration carry only `reply_to`; their exact target was not recorded and stays unknown.
-- The three functions of 202611280001 are replaced; their exact previous definitions are saved for the rollback.
BEGIN;
CREATE TABLE app_private.migration_202611290001_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202611290001_prior FROM PUBLIC,anon,authenticated,service_role;
DO $$ BEGIN
 IF to_regprocedure('app_private.task_dispatch_20261128(text,jsonb,uuid)') IS NULL OR to_regprocedure('app_private.task_comment_reply_link()') IS NULL
  OR to_regprocedure('app_private.task_event_json_20261128(public."Task_events",public."Tasks")') IS NULL
  THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202611280001 (comment replies)'; END IF;
END $$;
INSERT INTO app_private.migration_202611290001_prior
SELECT s, pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY[
 'app_private.task_dispatch(text,jsonb,uuid)','app_private.task_comment_reply_link()',
 'app_private.task_event_json(public."Task_events",public."Tasks")']) s;

-- Routing: the setting now carries the thread (top-level comment) and, for a reply to a reply, the answered comment.
CREATE OR REPLACE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t public."Tasks"; parent public."Task_events"; root bigint; r jsonb; BEGIN
 IF p_action='comment' AND p_args ? 'reply_to' THEN
  PERFORM app_private.task_actor();
  SELECT * INTO t FROM public."Tasks" WHERE id=(p_args->>'task_id')::bigint;
  -- same answer for a missing, unreadable or trashed task: no information about comment ids of other tasks
  IF NOT FOUND OR t.deleted_at IS NOT NULL OR NOT app_private.task_can_read(t) THEN RAISE EXCEPTION 'TASKS_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO parent FROM public."Task_events" WHERE id=(p_args->>'reply_to')::bigint AND task_id=t.id AND event_type='COMMENT_ADDED';
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_COMMENT'; END IF;
  IF EXISTS(SELECT FROM public."Task_comment_states" s WHERE s.event_id=parent.id AND s.deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'COMMENT_DELETED'; END IF;
  root:=coalesce((parent.metadata->>'reply_to')::bigint,parent.id); -- one level: a reply to a reply joins the thread
  -- task:thread[:answered comment] — the answered comment only when it is a reply itself
  PERFORM set_config('app.comment_reply_to',t.id||':'||root||CASE WHEN parent.id<>root THEN ':'||parent.id ELSE '' END,true);
  r:=app_private.task_dispatch_20261128(p_action,p_args-'reply_to',p_op);
  PERFORM set_config('app.comment_reply_to','',true);
  RETURN r;
 END IF;
 RETURN app_private.task_dispatch_20261128(p_action,p_args,p_op);
END $$;

-- The insert trigger writes `reply_to` and, when given, `reply_to_comment` (a reply in the same thread of the same task).
CREATE OR REPLACE FUNCTION app_private.task_comment_reply_link() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v text:=current_setting('app.comment_reply_to',true); parent bigint; target bigint; BEGIN
 IF coalesce(v,'')='' OR split_part(v,':',1)<>NEW.task_id::text THEN RETURN NEW; END IF;
 parent:=split_part(v,':',2)::bigint;
 target:=nullif(split_part(v,':',3),'')::bigint;
 PERFORM set_config('app.comment_reply_to','',true);
 IF NOT EXISTS(SELECT FROM public."Task_events" p WHERE p.id=parent AND p.task_id=NEW.task_id AND p.event_type='COMMENT_ADDED') THEN RAISE EXCEPTION 'INVALID_COMMENT'; END IF;
 IF target IS NOT NULL AND NOT EXISTS(SELECT FROM public."Task_events" p WHERE p.id=target AND p.task_id=NEW.task_id AND p.event_type='COMMENT_ADDED' AND p.metadata->>'reply_to'=parent::text)
  THEN RAISE EXCEPTION 'INVALID_COMMENT'; END IF;
 NEW.metadata:=coalesce(NEW.metadata,'{}'::jsonb)||jsonb_build_object('reply_to',parent)
  ||CASE WHEN target IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reply_to_comment',target) END;
 RETURN NEW;
END $$;

-- Rendering: as in 202611280001, plus the `reply_target` summary of the answered reply.
CREATE OR REPLACE FUNCTION app_private.task_event_json(e public."Task_events",p_task public."Tasks") RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r jsonb; p public."Task_events"; s public."Task_comment_states"; BEGIN
 r:=app_private.task_event_json_20261128(e,p_task);
 IF e.event_type<>'COMMENT_ADDED' THEN RETURN r; END IF;
 IF e.metadata ? 'reply_to' THEN
  SELECT * INTO p FROM public."Task_events" WHERE id=(e.metadata->>'reply_to')::bigint AND task_id=e.task_id AND event_type='COMMENT_ADDED';
  IF FOUND THEN
   SELECT * INTO s FROM public."Task_comment_states" WHERE event_id=p.id;
   r:=r||jsonb_build_object('reply_to',jsonb_build_object('id',p.id,'created_at',p.created_at,
    'actor',(SELECT jsonb_build_object('id',x.id,'name',x.name,'avatar_path',x.avatar_path) FROM public."Employees" x WHERE x.id=p.actor_employee_id),
    'deleted',s.deleted_at IS NOT NULL,
    'text',CASE WHEN s.deleted_at IS NULL THEN coalesce(s.body,p.metadata->>'text') END));
  END IF;
 END IF;
 IF e.metadata ? 'reply_to_comment' THEN
  SELECT * INTO p FROM public."Task_events" WHERE id=(e.metadata->>'reply_to_comment')::bigint AND task_id=e.task_id AND event_type='COMMENT_ADDED';
  IF FOUND THEN
   SELECT * INTO s FROM public."Task_comment_states" WHERE event_id=p.id;
   r:=r||jsonb_build_object('reply_target',jsonb_build_object('id',p.id,'created_at',p.created_at,
    'actor',(SELECT jsonb_build_object('id',x.id,'name',x.name,'avatar_path',x.avatar_path) FROM public."Employees" x WHERE x.id=p.actor_employee_id),
    'deleted',s.deleted_at IS NOT NULL,
    'text',CASE WHEN s.deleted_at IS NULL THEN coalesce(s.body,p.metadata->>'text') END));
  END IF;
 END IF;
 RETURN jsonb_set(r,'{comment}',coalesce(r->'comment','{}'::jsonb)||jsonb_build_object(
  'reply_count',(SELECT count(*) FROM public."Task_events" x WHERE x.task_id=e.task_id AND x.event_type='COMMENT_ADDED' AND x.metadata->>'reply_to'=e.id::text),
  'can_reply',p_task.deleted_at IS NULL AND NOT coalesce((r->'metadata'->>'deleted')::boolean,false)));
END $$;
COMMIT;
