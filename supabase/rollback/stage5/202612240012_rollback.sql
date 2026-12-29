-- Rollback of 202612240012_stage5_notification_delivery_commit (run first, before 202612240011_rollback.sql): the delivery
-- mode is applied in the BEFORE INSERT trigger of 202612240009 again (and reminders no longer pre-filter «Вимкнено»).
BEGIN;
DROP TRIGGER task_notification_delivery ON public."Task_notifications";
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT definition FROM app_private.migration_202612240012_prior LOOP EXECUTE r.definition; END LOOP;
END $$;
CREATE TRIGGER task_notification_delivery BEFORE INSERT ON public."Task_notifications" FOR EACH ROW EXECUTE FUNCTION app_private.task_notification_delivery();
REVOKE ALL ON FUNCTION app_private.task_notification_delivery(),app_private.task_deadline_reminders(timestamptz) FROM PUBLIC,anon,authenticated,service_role;
DROP TABLE app_private.migration_202612240012_prior;
COMMIT;
