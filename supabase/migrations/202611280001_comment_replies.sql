-- РБ-021 (owner review 2026-11-28): replies to comments; deleting a comment that has replies keeps the replies.
-- Rollback: supabase/rollback/plan2/202611280001_rollback.sql
--
-- A reply is an ordinary comment: an immutable COMMENT_ADDED activity event written by the existing `comment` command
-- (same read rights, version check, completed tasks allowed, trashed tasks refused, operation idempotency, activity
-- and notifications). The only addition is `reply_to` in the event's own metadata: the id of the thread's top-level
-- comment. Threads are one level deep: a reply to a reply joins the same thread.
--  * `comment` accepts an optional `reply_to` (a COMMENT_ADDED event of the same task). Replying directly to a deleted
--    comment is refused (COMMENT_DELETED); the server sets the link, the client cannot write it into the metadata.
--  * Deleting a comment stays the РБ-021 overlay (Task_comment_states): the parent's event and every reply event are
--    kept untouched; Task_events is append-only, so no database path removes or cascades a single comment.
--  * The event rendering adds `reply_to` (parent id, author, time, deleted flag, current text unless deleted),
--    `comment.reply_count` and `comment.can_reply`, so a thread renders correctly even when the parent is outside the
--    loaded activity window.
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('app_private.task_dispatch(text,jsonb,uuid)') IS NULL OR to_regprocedure('app_private.task_validate_args(text,jsonb)') IS NULL
  OR to_regprocedure('app_private.task_event_json(public."Task_events",public."Tasks")') IS NULL OR to_regclass('public."Task_comment_states"') IS NULL
  THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202611190001 (РБ-021 comments)'; END IF;
 IF to_regprocedure('app_private.task_dispatch_20261128(text,jsonb,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_APPLIED: 202611280001'; END IF;
END $$;

-- 1. Validation: `comment` may carry reply_to (a positive integer); everything else goes to the previous validator.
ALTER FUNCTION app_private.task_validate_args(text,jsonb) RENAME TO task_validate_args_20261128;
CREATE FUNCTION app_private.task_validate_args(p_action text,p_args jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF p_action='comment' AND p_args ? 'reply_to' THEN
  IF jsonb_typeof(p_args->'reply_to') IS DISTINCT FROM 'number' OR (p_args->>'reply_to') !~ '^[1-9][0-9]{0,17}$' THEN RAISE EXCEPTION 'INVALID_ARGUMENTS'; END IF;
  PERFORM app_private.task_validate_args_20261128(p_action,p_args-'reply_to');
  RETURN;
 END IF;
 PERFORM app_private.task_validate_args_20261128(p_action,p_args);
END $$;

-- 2. The link is written by the server only: a transaction-local setting read by an insert trigger on Task_events,
--    for exactly one COMMENT_ADDED event of the same task, and only when the parent is a comment of that task.
CREATE FUNCTION app_private.task_comment_reply_link() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v text:=current_setting('app.comment_reply_to',true); parent bigint; BEGIN
 IF coalesce(v,'')='' OR split_part(v,':',1)<>NEW.task_id::text THEN RETURN NEW; END IF;
 parent:=split_part(v,':',2)::bigint;
 PERFORM set_config('app.comment_reply_to','',true);
 IF NOT EXISTS(SELECT FROM public."Task_events" p WHERE p.id=parent AND p.task_id=NEW.task_id AND p.event_type='COMMENT_ADDED') THEN RAISE EXCEPTION 'INVALID_COMMENT'; END IF;
 NEW.metadata:=coalesce(NEW.metadata,'{}'::jsonb)||jsonb_build_object('reply_to',parent);
 RETURN NEW;
END $$;
CREATE TRIGGER task_comment_reply_link BEFORE INSERT ON public."Task_events" FOR EACH ROW WHEN (NEW.event_type='COMMENT_ADDED')
 EXECUTE FUNCTION app_private.task_comment_reply_link();

-- 3. Routing: a reply is checked here (same task, readable, parent not deleted) and then runs the unchanged `comment`
--    command; the previous dispatcher is kept and called for everything else.
ALTER FUNCTION app_private.task_dispatch(text,jsonb,uuid) RENAME TO task_dispatch_20261128;
CREATE FUNCTION app_private.task_dispatch(p_action text,p_args jsonb,p_op uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
  PERFORM set_config('app.comment_reply_to',t.id||':'||root,true);
  r:=app_private.task_dispatch_20261128(p_action,p_args-'reply_to',p_op);
  PERFORM set_config('app.comment_reply_to','',true);
  RETURN r;
 END IF;
 RETURN app_private.task_dispatch_20261128(p_action,p_args,p_op);
END $$;

-- 4. Rendering: the previous event JSON plus the thread information for comments.
ALTER FUNCTION app_private.task_event_json(public."Task_events",public."Tasks") RENAME TO task_event_json_20261128;
CREATE FUNCTION app_private.task_event_json(e public."Task_events",p_task public."Tasks") RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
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
 RETURN jsonb_set(r,'{comment}',coalesce(r->'comment','{}'::jsonb)||jsonb_build_object(
  'reply_count',(SELECT count(*) FROM public."Task_events" x WHERE x.task_id=e.task_id AND x.event_type='COMMENT_ADDED' AND x.metadata->>'reply_to'=e.id::text),
  'can_reply',p_task.deleted_at IS NULL AND NOT coalesce((r->'metadata'->>'deleted')::boolean,false)));
END $$;

-- Grants: private helpers have no client EXECUTE (as for every app_private task function).
REVOKE ALL ON FUNCTION app_private.task_validate_args(text,jsonb),app_private.task_dispatch(text,jsonb,uuid),
 app_private.task_event_json(public."Task_events",public."Tasks"),app_private.task_comment_reply_link() FROM PUBLIC,anon,authenticated;
COMMIT;
