-- ROLLBACK of supabase/migrations/202611290001_comment_reply_target.sql  —  TEST PROJECT ONLY (meuzkduxttjcuiynsnaa).
-- NEVER run against production. Restores the exact previous definitions of app_private.task_dispatch,
-- task_comment_reply_link and task_event_json saved by the migration (replies are then linked to their thread only).
-- No data row is touched: replies written meanwhile keep `reply_to_comment` in their immutable metadata, which the
-- previous rendering simply does not show.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202611290001_prior') IS NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: 202611290001 is not applied'; END IF;
END $$;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202611290001_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TABLE app_private.migration_202611290001_prior;
COMMIT;
