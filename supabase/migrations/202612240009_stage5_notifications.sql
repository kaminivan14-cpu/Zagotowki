-- Stage 5, part 9 — РБ-081 (У-064, П-30): personal delivery mode per event type — «Звичайне» (centre + bell counter +
-- pop-up), «Фонове» (centre only: no counter, no pop-up), «Вимкнено» (not delivered).
--  * public."Task_notification_preferences": employee × event type → mode. A missing row = the default: every type
--    «Звичайне» except «Зміна прогресу» = «Фонове». RLS on, no table grants; tasks_notification_settings() /
--    tasks_notification_settings_save(modes, reset) work on the signed-in employee only.
--  * The 11 types: comment_added (новий коментар), comment_reply (відповідь на мій коментар), assigned (мене призначено
--    виконавцем), participant_added (мене додано учасником), status_changed (зміна статусу), completed_reopened
--    (завершення / повторне відкриття), deadline_changed (зміна дедлайну), deadline_tomorrow (дедлайн завтра), overdue
--    (завдання прострочене), progress_changed (зміна прогресу), task_deleted (завдання видалене).
--  * One place applies the mode: a BEFORE INSERT trigger on Task_notifications (every generator — comments, replies,
--    assignment, participants, status, progress, deletion, reminders — goes through it). It classifies the row from its
--    kind and its event (plain expressions, nothing that can fail on odd metadata), drops «Вимкнено» rows and rows about
--    the recipient's own action (РБ-013, again here), marks «Фонове» rows `delivery='background'`.
--    Kinds outside the 11 types (attachments, approvals, generic parameter changes, someone else's assignment) keep the
--    previous behaviour («Звичайне»). Existing notifications are not reclassified (delivery 'normal').
--  * «Дедлайн завтра» / «Прострочене» did not exist: app_private.task_deadline_reminders(now) creates them by the
--    DEADLINE (never the planned date), company time zone, for the assignee, the author and the participants, once per
--    task × deadline value × recipient (a unique key; repeated / overlapping runs create nothing new; a moved deadline is
--    a new reminder). «Прострочене» only for deadlines passed within the last 24 hours (no flood of old tasks). Reminder
--    rows have no activity event (event_id NULL, `reminder_key` = the deadline). The scheduler tick runs it only when
--    app_private.maintenance_settings.reminders_enabled is switched on (default OFF: an owner decision per environment).
--  * Reads: tasks_notifications (+delivery, type, reminders), tasks_notifications_unread (counts «Звичайне» only),
--    tasks_notifications_latest(after) (the pop-ups: new unread «Звичайне» items after the given id).
-- Rollback: supabase/rollback/stage5/202612240009_rollback.sql
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240008_prior') IS NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: requires 202612240008'; END IF;
 IF to_regclass('app_private.migration_202612240009_prior') IS NOT NULL OR to_regclass('public."Task_notification_preferences"') IS NOT NULL THEN RAISE EXCEPTION 'SCHEMA_DRIFT: 202612240009 already applied'; END IF;
END $$;
CREATE TABLE app_private.migration_202612240009_prior(signature text PRIMARY KEY, definition text NOT NULL);
REVOKE ALL ON app_private.migration_202612240009_prior FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO app_private.migration_202612240009_prior SELECT s,pg_get_functiondef(to_regprocedure(s)) FROM unnest(ARRAY[
 'public.tasks_notifications(text,bigint,integer)','public.tasks_notifications_unread()']) s;

-- 1. schema ---------------------------------------------------------------------------------------------------------------
CREATE FUNCTION app_private.notification_types() RETURNS TABLE(type text, default_mode text, ord integer) LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT t,CASE WHEN t='progress_changed' THEN 'background' ELSE 'normal' END,o::integer FROM unnest(ARRAY['comment_added','comment_reply','assigned','participant_added',
  'status_changed','completed_reopened','deadline_changed','deadline_tomorrow','overdue','progress_changed','task_deleted']) WITH ORDINALITY x(t,o) $$;
CREATE TABLE public."Task_notification_preferences"(
 employee_id bigint NOT NULL REFERENCES public."Employees"(id) ON DELETE CASCADE,
 event_type text NOT NULL CONSTRAINT task_notification_preferences_type CHECK (event_type IN ('comment_added','comment_reply','assigned','participant_added',
  'status_changed','completed_reopened','deadline_changed','deadline_tomorrow','overdue','progress_changed','task_deleted')),
 mode text NOT NULL CONSTRAINT task_notification_preferences_mode CHECK (mode IN ('normal','background','off')),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(employee_id,event_type)
);
ALTER TABLE public."Task_notification_preferences" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."Task_notification_preferences" FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE public."Task_notifications" ALTER COLUMN event_id DROP NOT NULL;
ALTER TABLE public."Task_notifications" ADD COLUMN delivery text NOT NULL DEFAULT 'normal' CONSTRAINT task_notifications_delivery CHECK (delivery IN ('normal','background')),
 ADD COLUMN preference_type text,
 ADD COLUMN reminder_key text,
 ADD CONSTRAINT task_notifications_reminder CHECK ((event_id IS NOT NULL AND reminder_key IS NULL) OR (event_id IS NULL AND reminder_key IS NOT NULL AND kind IN ('TASK_DEADLINE_TOMORROW','TASK_OVERDUE')));
CREATE UNIQUE INDEX task_notifications_reminder_once ON public."Task_notifications"(recipient_employee_id,task_id,kind,reminder_key) WHERE event_id IS NULL;
ALTER TABLE app_private.maintenance_settings ADD COLUMN reminders_enabled boolean NOT NULL DEFAULT false;

-- 2. classification and the delivery trigger --------------------------------------------------------------------------------
-- One trigger function, no nested function call and no exception block (the delivery runs inside deep command chains such
-- as a process launch; see D-98): plain expressions over the row, its event and the recipient's setting.
CREATE FUNCTION app_private.task_notification_delivery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE e public."Task_events"; answered text; mode text; BEGIN
 IF NEW.event_id IS NOT NULL THEN
  SELECT * INTO e FROM public."Task_events" x WHERE x.id=NEW.event_id;
  IF e.actor_employee_id=NEW.recipient_employee_id THEN RETURN NULL; END IF; -- РБ-013: never about one's own action
 END IF;
 IF NEW.kind='COMMENT_ADDED' AND e.metadata ? 'reply_to' THEN
  -- «відповідь на мій коментар»: the answered comment (202611290001), else the thread's top-level comment, is mine
  answered:=coalesce(e.metadata->>'reply_to_comment',e.metadata->>'reply_to');
  answered:=CASE WHEN answered ~ '^[0-9]{1,18}$' THEN (SELECT x.actor_employee_id::text FROM public."Task_events" x WHERE x.id=answered::bigint) END;
 END IF;
 NEW.preference_type:=CASE
  WHEN NEW.kind='TASK_PARTICIPANT_ADDED' THEN 'participant_added'
  WHEN NEW.kind='TASK_DEADLINE_TOMORROW' THEN 'deadline_tomorrow'
  WHEN NEW.kind='TASK_OVERDUE' THEN 'overdue'
  WHEN NEW.kind='PROGRESS_CHANGED' THEN 'progress_changed'
  WHEN NEW.kind='TASK_DELETED' THEN 'task_deleted'
  WHEN NEW.kind IN ('TASK_COMPLETED','TASK_REOPENED') THEN 'completed_reopened'
  WHEN NEW.kind IN ('TASK_STATUS_CHANGED','TASK_STARTED','TASK_PAUSED','TASK_RESUMED','TASK_CANCELLED','TASK_PLANNED') THEN 'status_changed'
  WHEN NEW.kind IN ('TASK_POSTPONED','TASK_AUTO_RESCHEDULED','TASK_RESCHEDULE_APPROVED') THEN 'deadline_changed'
  WHEN NEW.kind='COMMENT_ADDED' THEN CASE WHEN answered=NEW.recipient_employee_id::text THEN 'comment_reply' ELSE 'comment_added' END
  WHEN NEW.kind='TASK_UPDATED' AND e.event_type='TASK_STATUS_CHANGED' THEN 'status_changed'
  WHEN NEW.kind='TASK_UPDATED' AND e.metadata ? 'after' AND (e.metadata->'before'->>'deadline_at') IS DISTINCT FROM (e.metadata->'after'->>'deadline_at') THEN 'deadline_changed'
  WHEN NEW.kind IN ('TASK_ASSIGNED','TASK_CREATED') AND coalesce(e.metadata->'after'->>'assigned_to_employee_id',
    (SELECT t.assigned_to_employee_id::text FROM public."Tasks" t WHERE t.id=NEW.task_id))=NEW.recipient_employee_id::text THEN 'assigned'
 END;
 IF NEW.preference_type IS NULL THEN NEW.delivery:='normal'; RETURN NEW; END IF;
 SELECT p.mode INTO mode FROM public."Task_notification_preferences" p WHERE p.employee_id=NEW.recipient_employee_id AND p.event_type=NEW.preference_type;
 mode:=coalesce(mode,CASE WHEN NEW.preference_type='progress_changed' THEN 'background' ELSE 'normal' END);
 IF mode='off' THEN RETURN NULL; END IF;
 NEW.delivery:=mode;
 RETURN NEW;
END $$;
CREATE TRIGGER task_notification_delivery BEFORE INSERT ON public."Task_notifications" FOR EACH ROW EXECUTE FUNCTION app_private.task_notification_delivery();

-- 3. reminders (deadline tomorrow / overdue) ----------------------------------------------------------------------------------
CREATE FUNCTION app_private.task_deadline_reminders(p_now timestamptz DEFAULT clock_timestamp()) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE zone text:=app_private.sprint_zone(); today date; tomorrow integer; late integer; BEGIN
 today:=(p_now AT TIME ZONE zone)::date;
 PERFORM pg_advisory_xact_lock(20261224,9); -- one reminder pass at a time
 INSERT INTO public."Task_notifications"(recipient_employee_id,task_id,event_id,kind,reminder_key)
 SELECT DISTINCT r.id,t.id,NULL::bigint,'TASK_DEADLINE_TOMORROW',to_char(t.deadline_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
 FROM public."Tasks" t
 CROSS JOIN LATERAL (SELECT t.assigned_to_employee_id AS id UNION SELECT t.created_by_employee_id UNION SELECT tp.employee_id FROM public."Task_participants" tp WHERE tp.task_id=t.id) r
 JOIN public."Employees" e ON e.id=r.id AND e.active IS TRUE AND e.archived_at IS NULL
 WHERE t.deleted_at IS NULL AND t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at IS NOT NULL
  AND (t.deadline_at AT TIME ZONE zone)::date=today+1 AND t.deadline_at>p_now
 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS tomorrow=ROW_COUNT;
 INSERT INTO public."Task_notifications"(recipient_employee_id,task_id,event_id,kind,reminder_key)
 SELECT DISTINCT r.id,t.id,NULL::bigint,'TASK_OVERDUE',to_char(t.deadline_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
 FROM public."Tasks" t
 CROSS JOIN LATERAL (SELECT t.assigned_to_employee_id AS id UNION SELECT t.created_by_employee_id UNION SELECT tp.employee_id FROM public."Task_participants" tp WHERE tp.task_id=t.id) r
 JOIN public."Employees" e ON e.id=r.id AND e.active IS TRUE AND e.archived_at IS NULL
 WHERE t.deleted_at IS NULL AND t.status NOT IN ('completed','cancelled','backlog','on_hold') AND t.deadline_at<=p_now AND t.deadline_at>p_now-interval '24 hours'
 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS late=ROW_COUNT;
 RETURN jsonb_build_object('local_date',today,'deadline_tomorrow',tomorrow,'overdue',late);
END $$;

-- 4. settings RPCs --------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.tasks_notification_settings() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 RETURN jsonb_build_object('types',(SELECT jsonb_agg(jsonb_build_object('type',x.type,'default',x.default_mode,'mode',coalesce(p.mode,x.default_mode),'custom',p.mode IS NOT NULL) ORDER BY x.ord)
  FROM app_private.notification_types() x LEFT JOIN public."Task_notification_preferences" p ON p.employee_id=a.id AND p.event_type=x.type));
END $$;
CREATE FUNCTION public.tasks_notification_settings_save(p_modes jsonb DEFAULT '{}'::jsonb, p_reset boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF coalesce(p_reset,false) THEN
  DELETE FROM public."Task_notification_preferences" WHERE employee_id=a.id;
 ELSE
  IF jsonb_typeof(p_modes) IS DISTINCT FROM 'object' OR EXISTS(SELECT FROM jsonb_each(p_modes) x WHERE x.key NOT IN (SELECT type FROM app_private.notification_types())
    OR jsonb_typeof(x.value)<>'string' OR x.value#>>'{}' NOT IN ('normal','background','off')) THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
  INSERT INTO public."Task_notification_preferences"(employee_id,event_type,mode) SELECT a.id,x.key,x.value#>>'{}' FROM jsonb_each(p_modes) x
  ON CONFLICT(employee_id,event_type) DO UPDATE SET mode=EXCLUDED.mode,updated_at=clock_timestamp() WHERE "Task_notification_preferences".mode IS DISTINCT FROM EXCLUDED.mode;
 END IF;
 RETURN public.tasks_notification_settings();
END $$;

-- 5. reads ----------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tasks_notifications(p_filter text DEFAULT 'all'::text, p_before bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 30) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN
 a:=app_private.task_actor();
 IF coalesce(p_filter,'all') NOT IN ('all','unread','read') THEN RAISE EXCEPTION 'INVALID_QUERY'; END IF;
 RETURN jsonb_build_object(
  'items',(SELECT coalesce(jsonb_agg(x ORDER BY x.id DESC),'[]') FROM (
   SELECT n.id,n.kind,n.read_at,n.created_at,n.task_id,e.event_type,n.delivery,n.preference_type AS type,
    CASE WHEN NOT r.readable THEN '{}'::jsonb
     WHEN n.event_id IS NULL THEN jsonb_build_object('reminder',true,'deadline_at',t.deadline_at)
     WHEN s.deleted_at IS NOT NULL THEN (e.metadata-ARRAY['before','after','text'])||jsonb_build_object('comment_deleted',true)
     WHEN s.body IS NOT NULL THEN (e.metadata-ARRAY['before','after'])||jsonb_build_object('text',s.body,'comment_edited',true)
     ELSE e.metadata-ARRAY['before','after'] END AS metadata,
    (SELECT jsonb_build_object('id',p.id,'name',p.name,'avatar_path',p.avatar_path) FROM public."Employees" p WHERE p.id=e.actor_employee_id) AS actor,
    CASE WHEN r.readable THEN jsonb_build_object('id',t.id,'title',t.title,'status',t.status,'deleted',t.deleted_at IS NOT NULL) END AS task
   FROM public."Task_notifications" n LEFT JOIN public."Task_events" e ON e.id=n.event_id JOIN public."Tasks" t ON t.id=n.task_id
   LEFT JOIN public."Task_comment_states" s ON s.event_id=e.id
   CROSS JOIN LATERAL (SELECT app_private.task_can_read(t) OR (t.deleted_at IS NOT NULL AND n.kind='TASK_DELETED') AS readable) r
   WHERE n.recipient_employee_id=a.id AND (t.deleted_at IS NULL OR n.kind='TASK_DELETED') AND (p_before IS NULL OR n.id<p_before) AND CASE coalesce(p_filter,'all') WHEN 'unread' THEN n.read_at IS NULL WHEN 'read' THEN n.read_at IS NOT NULL ELSE true END
   ORDER BY n.id DESC LIMIT greatest(1,least(coalesce(p_limit,30),100))) x),
  -- 202612240009: the counter is the «Звичайне» items only (РБ-081 / П-30)
  'unread',(SELECT count(*) FROM public."Task_notifications" n JOIN public."Tasks" t ON t.id=n.task_id WHERE n.recipient_employee_id=a.id AND n.read_at IS NULL AND n.delivery='normal' AND (t.deleted_at IS NULL OR n.kind='TASK_DELETED')),
  'unread_background',(SELECT count(*) FROM public."Task_notifications" n JOIN public."Tasks" t ON t.id=n.task_id WHERE n.recipient_employee_id=a.id AND n.read_at IS NULL AND n.delivery='background' AND (t.deleted_at IS NULL OR n.kind='TASK_DELETED')),
  'latest_id',(SELECT max(id) FROM public."Task_notifications" WHERE recipient_employee_id=a.id));
END $$;
CREATE OR REPLACE FUNCTION public.tasks_notifications_unread() RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; BEGIN a:=app_private.task_actor();
 RETURN (SELECT count(*)::integer FROM public."Task_notifications" n JOIN public."Tasks" t ON t.id=n.task_id WHERE n.recipient_employee_id=a.id AND n.read_at IS NULL AND n.delivery='normal' AND (t.deleted_at IS NULL OR n.kind='TASK_DELETED'));
END $$;
-- pop-ups (РБ-081 «Звичайне»): unread «Звичайне» items after `p_after`; without `p_after` only the latest id (the baseline)
CREATE FUNCTION public.tasks_notifications_latest(p_after bigint DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a public."Employees"; ids bigint[]; page jsonb; BEGIN
 a:=app_private.task_actor();
 IF p_after IS NOT NULL THEN
  SELECT coalesce(array_agg(n.id ORDER BY n.id DESC),'{}') INTO ids FROM (SELECT n.id FROM public."Task_notifications" n JOIN public."Tasks" t ON t.id=n.task_id
   WHERE n.recipient_employee_id=a.id AND n.id>p_after AND n.read_at IS NULL AND n.delivery='normal' AND (t.deleted_at IS NULL OR n.kind='TASK_DELETED') ORDER BY n.id DESC LIMIT 5) n;
 END IF;
 IF coalesce(array_length(ids,1),0)>0 THEN
  page:=public.tasks_notifications('unread',ids[1]+1,100);
  page:=(SELECT coalesce(jsonb_agg(i),'[]') FROM jsonb_array_elements(page->'items') i WHERE (i->>'id')::bigint = ANY (ids));
 END IF;
 RETURN jsonb_build_object('latest_id',(SELECT max(id) FROM public."Task_notifications" WHERE recipient_employee_id=a.id),'items',coalesce(page,'[]'::jsonb));
END $$;

-- 6. the scheduler tick runs the reminders when enabled (a failure never stops the other jobs) ---------------------------------
DO $$ DECLARE d text; anchor text:=$a$ BEGIN PERFORM app_private.sprint_maintain(p_now); EXCEPTION WHEN OTHERS THEN RAISE LOG 'tasks_sprint_maintain_failed %',SQLSTATE; END;$a$; BEGIN
 d:=pg_get_functiondef('app_private.tasks_maintenance_tick(text,timestamp with time zone)'::regprocedure);
 IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION 'SCHEMA_DRIFT tasks_maintenance_tick anchor'; END IF;
 INSERT INTO app_private.migration_202612240009_prior VALUES('app_private.tasks_maintenance_tick(text,timestamp with time zone)',d);
 EXECUTE replace(d,anchor,anchor||$b$
 -- 202612240009: «Дедлайн завтра» / «Прострочене» reminders (РБ-081), only when switched on for this environment
 BEGIN IF (SELECT reminders_enabled FROM app_private.maintenance_settings) THEN PERFORM app_private.task_deadline_reminders(p_now); END IF;
 EXCEPTION WHEN OTHERS THEN RAISE LOG 'tasks_deadline_reminders_failed %',SQLSTATE; END;$b$);
END $$;

REVOKE ALL ON FUNCTION app_private.notification_types(),app_private.task_notification_delivery(),
 app_private.task_deadline_reminders(timestamptz) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.tasks_notification_settings(),public.tasks_notification_settings_save(jsonb,boolean),public.tasks_notifications_latest(bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.tasks_notification_settings(),public.tasks_notification_settings_save(jsonb,boolean),public.tasks_notifications_latest(bigint) TO authenticated;
COMMIT;
