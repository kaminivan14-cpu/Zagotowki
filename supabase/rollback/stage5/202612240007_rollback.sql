-- Rollback of 202612240007_stage5_view_preferences (after 202612240008_rollback.sql, before 202612240006_rollback.sql).
-- The saved list preferences are archived in app_private.rollback_202612240007_preferences; the pages fall back to the
-- browser-session rules of Stage 4 (РБ-017 / РБ-037 / РБ-052 / РБ-054).
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240008_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240008 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202612240007_preferences AS SELECT * FROM public."Task_view_preferences";
REVOKE ALL ON app_private.rollback_202612240007_preferences FROM PUBLIC,anon,authenticated,service_role;
DROP FUNCTION public.tasks_view_preferences_save(text,jsonb,boolean);
DROP FUNCTION public.tasks_view_preferences();
DROP TABLE public."Task_view_preferences";
DROP TABLE app_private.migration_202612240007_prior;
DO $$ DECLARE n bigint; BEGIN
 SELECT count(*) INTO n FROM app_private.rollback_202612240007_preferences;
 IF n=0 THEN DROP TABLE app_private.rollback_202612240007_preferences; END IF;
END $$;
COMMIT;
