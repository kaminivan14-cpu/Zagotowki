-- ROLLBACK of supabase/migrations/202611280001_comment_replies.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Restores the previous validator, dispatcher and event rendering (kept by the migration
-- under *_20261128) and removes the reply link trigger. No data row is touched: reply events stay as ordinary
-- COMMENT_ADDED events (their immutable metadata keeps `reply_to`, which the previous UI ignores — they show as flat
-- comments in creation order).
BEGIN;
DO $$ BEGIN
 IF to_regprocedure('app_private.task_dispatch_20261128(text,jsonb,uuid)') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611280001 is not applied'; END IF;
END $$;
DROP TRIGGER task_comment_reply_link ON public."Task_events";
DROP FUNCTION app_private.task_comment_reply_link();
DROP FUNCTION app_private.task_dispatch(text,jsonb,uuid);
ALTER FUNCTION app_private.task_dispatch_20261128(text,jsonb,uuid) RENAME TO task_dispatch;
DROP FUNCTION app_private.task_validate_args(text,jsonb);
ALTER FUNCTION app_private.task_validate_args_20261128(text,jsonb) RENAME TO task_validate_args;
DROP FUNCTION app_private.task_event_json(public."Task_events",public."Tasks");
ALTER FUNCTION app_private.task_event_json_20261128(public."Task_events",public."Tasks") RENAME TO task_event_json;
COMMIT;
