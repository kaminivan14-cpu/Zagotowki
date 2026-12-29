-- Stage 5, part 12 — РБ-081 follow-up: the personal delivery mode is applied at COMMIT instead of inside the INSERT.
-- 202612240009 classified every new notification in a BEFORE INSERT row trigger. Notifications are written deep inside
-- command chains (a process launch creates many tasks, events and notifications in one command); the extra trigger level
-- there exceeded the small stack of the WASM test database (PGlite, D-98). Same rules, evaluated once per new row when
-- the transaction commits (a deferred constraint trigger, outside the command's call depth):
--  * about the recipient's own action (РБ-013) or «Вимкнено» → the row is removed before anybody can see it;
--  * otherwise delivery = «Звичайне» / «Фонове» and the type are written to the row.
-- Rows are classified from their FINAL kind (e.g. a status step renamed to TASK_STATUS_CHANGED within the same command).
-- Inside the creating transaction a new row reads as «Звичайне» until commit; other sessions only ever see the final row.
-- Reminder recipients with «Вимкнено» are skipped by task_deadline_reminders itself (no row at all).
-- Rollback: supabase/rollback/stage5/202612240012_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240011_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240011'; END IF;
 IF to_regclass('app_private.migration_202612240012_prior') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240012 already applied'; END IF;
 IF NOT EXISTS(SELECT FROM pg_trigger WHERE tgname='task_notification_delivery' AND tgrelid='public."Task_notifications"'::regclass) THEN RAISE EXCEPTION 'SCHEMA_DRIFT: delivery trigger of 202612240009 missing'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240012_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612240012_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612240012_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY[
 'app_private.task_notification_delivery()','app_private.task_deadline_reminders(timestamp with time zone)']) s;

DROP TRIGGER task_notification_delivery ON public."Task_notifications";
CREATE OR REPLACE FUNCTION app_private.task_notification_delivery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n public."Task_notifications"; e public."Task_events"; answered text; mode text; kind text; BEGIN
 SELECT * INTO n FROM public."Task_notifications" x WHERE x.id=NEW.id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF n.event_id IS NOT NULL THEN
  SELECT * INTO e FROM public."Task_events" x WHERE x.id=n.event_id;
  IF e.actor_employee_id=n.recipient_employee_id THEN DELETE FROM public."Task_notifications" WHERE id=n.id; RETURN NULL; END IF; -- РБ-013
 END IF;
 kind:=n.kind;
 IF kind='COMMENT_ADDED' AND e.metadata ? 'reply_to' THEN
  -- «відповідь на мій коментар»: the answered comment (202611290001), else the thread's top-level comment, is mine
  answered:=coalesce(e.metadata->>'reply_to_comment',e.metadata->>'reply_to');
  answered:=CASE WHEN answered ~ '^[0-9]{1,18}$' THEN (SELECT x.actor_employee_id::text FROM public."Task_events" x WHERE x.id=answered::bigint) END;
 END IF;
 n.preference_type:=CASE
  WHEN kind='TASK_PARTICIPANT_ADDED' THEN 'participant_added'
  WHEN kind='TASK_DEADLINE_TOMORROW' THEN 'deadline_tomorrow'
  WHEN kind='TASK_OVERDUE' THEN 'overdue'
  WHEN kind='PROGRESS_CHANGED' THEN 'progress_changed'
  WHEN kind='TASK_DELETED' THEN 'task_deleted'
  WHEN kind IN ('TASK_COMPLETED','TASK_REOPENED') THEN 'completed_reopened'
  WHEN kind IN ('TASK_STATUS_CHANGED','TASK_STARTED','TASK_PAUSED','TASK_RESUMED','TASK_CANCELLED','TASK_PLANNED') THEN 'status_changed'
  WHEN kind IN ('TASK_POSTPONED','TASK_AUTO_RESCHEDULED','TASK_RESCHEDULE_APPROVED') THEN 'deadline_changed'
  WHEN kind='COMMENT_ADDED' THEN CASE WHEN answered=n.recipient_employee_id::text THEN 'comment_reply' ELSE 'comment_added' END
  WHEN kind='TASK_UPDATED' AND e.event_type='TASK_STATUS_CHANGED' THEN 'status_changed'
  WHEN kind='TASK_UPDATED' AND e.metadata ? 'after' AND (e.metadata->'before'->>'deadline_at') IS DISTINCT FROM (e.metadata->'after'->>'deadline_at') THEN 'deadline_changed'
  WHEN kind IN ('TASK_ASSIGNED','TASK_CREATED') AND coalesce(e.metadata->'after'->>'assigned_to_employee_id',
    (SELECT t.assigned_to_employee_id::text FROM public."Tasks" t WHERE t.id=n.task_id))=n.recipient_employee_id::text THEN 'assigned'
 END;
 IF n.preference_type IS NULL THEN mode:='normal';
 ELSE
  SELECT p.mode INTO mode FROM public."Task_notification_preferences" p WHERE p.employee_id=n.recipient_employee_id AND p.event_type=n.preference_type;
  mode:=coalesce(mode,CASE WHEN n.preference_type='progress_changed' THEN 'background' ELSE 'normal' END);
 END IF;
 IF mode='off' THEN DELETE FROM public."Task_notifications" WHERE id=n.id; RETURN NULL; END IF;
 UPDATE public."Task_notifications" SET delivery=mode,preference_type=n.preference_type WHERE id=n.id AND (delivery,preference_type) IS DISTINCT FROM (mode,n.preference_type);
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER task_notification_delivery AFTER INSERT ON public."Task_notifications" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app_private.task_notification_delivery();

-- reminders: a recipient who switched the type off gets no row at all (no insert / delete every scheduler tick)
DO $$ DECLARE d text; a text; b text; BEGIN
 d:=pg_get_functiondef('app_private.task_deadline_reminders(timestamp with time zone)'::regprocedure);
 a:=$x$ JOIN public."Employees" e ON e.id=r.id AND e.active IS TRUE AND e.archived_at IS NULL
 WHERE t.deleted_at IS NULL AND t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at IS NOT NULL$x$;
 b:=$x$ JOIN public."Employees" e ON e.id=r.id AND e.active IS TRUE AND e.archived_at IS NULL
 WHERE NOT EXISTS(SELECT FROM public."Task_notification_preferences" p WHERE p.employee_id=r.id AND p.event_type='deadline_tomorrow' AND p.mode='off')
  AND t.deleted_at IS NULL AND t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at IS NOT NULL$x$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT reminders anchor 1'; END IF;
 d:=replace(d,a,b);
 a:=$x$ JOIN public."Employees" e ON e.id=r.id AND e.active IS TRUE AND e.archived_at IS NULL
 WHERE t.deleted_at IS NULL AND t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at<=p_now$x$;
 b:=$x$ JOIN public."Employees" e ON e.id=r.id AND e.active IS TRUE AND e.archived_at IS NULL
 WHERE NOT EXISTS(SELECT FROM public."Task_notification_preferences" p WHERE p.employee_id=r.id AND p.event_type='overdue' AND p.mode='off')
  AND t.deleted_at IS NULL AND t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at<=p_now$x$;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT reminders anchor 2'; END IF;
 EXECUTE replace(d,a,b);
END $$;
REVOKE ALL ON FUNCTION app_private.task_notification_delivery(),app_private.task_deadline_reminders(timestamptz) FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
