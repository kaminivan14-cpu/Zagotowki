-- Rollback of 202612240009_stage5_notifications (after 202612240010_rollback.sql). Archived, never destroyed: the personal
-- modes (rollback_202612240009_preferences), the reminder rows (rollback_202612240009_reminders — they have no activity
-- event and cannot exist in the previous schema, so they leave the centre) and the delivery mode of every «Фонове» row
-- (rollback_202612240009_background — they count as unread again). Restores the three patched reads / the tick.
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240010_prior') IS NOT NULL THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: roll back 202612240010 first'; END IF;
END $$;
CREATE TABLE app_private.rollback_202612240009_preferences AS SELECT * FROM public."Task_notification_preferences";
CREATE TABLE app_private.rollback_202612240009_reminders AS SELECT * FROM public."Task_notifications" WHERE event_id IS NULL;
CREATE TABLE app_private.rollback_202612240009_background AS SELECT id,preference_type FROM public."Task_notifications" WHERE delivery='background';
REVOKE ALL ON app_private.rollback_202612240009_preferences,app_private.rollback_202612240009_reminders,app_private.rollback_202612240009_background FROM PUBLIC,anon,authenticated,service_role;
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240009_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
DROP TRIGGER task_notification_delivery ON public."Task_notifications";
DROP FUNCTION public.tasks_notifications_latest(bigint);
DROP FUNCTION public.tasks_notification_settings_save(jsonb,boolean);
DROP FUNCTION public.tasks_notification_settings();
DROP FUNCTION app_private.task_deadline_reminders(timestamptz);
DROP FUNCTION app_private.task_notification_delivery();
DROP FUNCTION app_private.notification_types();
DELETE FROM public."Task_notifications" WHERE event_id IS NULL;
DROP INDEX public.task_notifications_reminder_once;
ALTER TABLE public."Task_notifications" DROP CONSTRAINT task_notifications_reminder, DROP COLUMN delivery, DROP COLUMN preference_type, DROP COLUMN reminder_key;
ALTER TABLE public."Task_notifications" ALTER COLUMN event_id SET NOT NULL;
ALTER TABLE app_private.maintenance_settings DROP COLUMN reminders_enabled;
DROP TABLE public."Task_notification_preferences";
DROP TABLE app_private.migration_202612240009_prior;
DO $$ DECLARE r record; n bigint; BEGIN
 FOR r IN SELECT relname FROM pg_class WHERE relnamespace='app_private'::regnamespace AND relkind='r' AND relname LIKE 'rollback\_202612240009\_%' LOOP
  EXECUTE format('SELECT count(*) FROM app_private.%I',r.relname) INTO n;
  IF n=0 THEN EXECUTE format('DROP TABLE app_private.%I',r.relname); END IF;
 END LOOP;
END $$;
COMMIT;
