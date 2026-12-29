-- РБ-080 backfill on PRODUCTION (Stage 5 release, owner authorisation 2026-12-28, РБ-029): the missing instances of every
-- active recurring template of PRODUCTION's own data up to the new horizon (the end of the fourth sprint: current + 3).
-- Same logic as the UAT run (supabase/upgrades/uat/stage5_rb080_recurring_backfill.sql, 2026-12-24); the UAT count is
-- not a target. Run after 202612240011 and the rest of the Stage 5 migrations, once, in one transaction; rehearsed on a
-- restore of backups/prod/stage5-release/20261228-184022-UTC first (same output required).
--  * Idempotent and bounded: the unique template × occurrence key (tasks_recurring_occurrence) and ON CONFLICT inside
--    rt_create_instance, under the per-template advisory lock; a second run creates nothing. No existing task is
--    updated, deleted or re-keyed: completed, hand-edited (recurring_edited) and deliberately removed (deleted / hidden)
--    instances keep their occurrence key, so they are neither touched nor recreated.
--  * Ambiguous rows (an instance of a template without its occurrence key) are only REPORTED, never guessed.
--  * Output: the checks before, the generation result, the checks after (one transaction).
BEGIN;
DO $$ BEGIN
 IF to_regclass('app_private.migration_202612240011_prior') IS NULL THEN RAISE EXCEPTION 'requires 202612240011 (RB-080)'; END IF;
END $$;
SELECT 'before' AS step, app_private.task_today() AS today, app_private.rt_horizon() AS horizon,
 (SELECT count(*) FROM public."Recurring_templates" WHERE deleted_at IS NULL AND active AND recurrence IS NOT NULL) AS active_rule_templates,
 (SELECT count(*) FROM public."Tasks" WHERE recurring_template_id IS NOT NULL) AS instances_all,
 (SELECT count(*) FROM public."Tasks" WHERE recurring_template_id IS NOT NULL AND deleted_at IS NULL AND status NOT IN ('completed','cancelled')) AS instances_open,
 (SELECT count(*) FROM public."Tasks" WHERE recurring_template_id IS NOT NULL AND status='completed') AS instances_completed,
 (SELECT count(*) FROM public."Tasks" WHERE recurring_template_id IS NOT NULL AND recurring_edited) AS instances_edited,
 (SELECT count(*) FROM public."Tasks" WHERE recurring_template_id IS NOT NULL AND recurring_occurrence IS NULL) AS ambiguous_without_key,
 (SELECT md5(string_agg(id||':'||version||':'||status||':'||coalesce(deleted_at::text,''),',' ORDER BY id)) FROM public."Tasks" WHERE recurring_template_id IS NOT NULL) AS existing_fingerprint;
CREATE TEMP TABLE rb080_existing ON COMMIT DROP AS SELECT id,version,status,deleted_at FROM public."Tasks" WHERE recurring_template_id IS NOT NULL;
SELECT 'generate' AS step, app_private.rt_generate(NULL,100000) AS result;
SELECT 'after' AS step,
 (SELECT count(*) FROM public."Tasks" WHERE recurring_template_id IS NOT NULL) AS instances_all,
 (SELECT count(*) FROM public."Tasks" t JOIN rb080_existing x ON x.id=t.id WHERE (t.version,t.status,t.deleted_at) IS DISTINCT FROM (x.version,x.status,x.deleted_at)) AS existing_changed,
 (SELECT count(*) FROM (SELECT 1 FROM public."Tasks" WHERE recurring_template_id IS NOT NULL GROUP BY recurring_template_id,recurring_occurrence HAVING count(*)>1) d) AS duplicate_keys,
 (SELECT count(*) FROM public."Tasks" WHERE recurring_template_id IS NOT NULL AND deleted_at IS NULL AND recurring_occurrence>app_private.rt_horizon()) AS beyond_horizon,
 (SELECT count(*) FROM public."Tasks" t WHERE t.recurring_template_id IS NOT NULL AND t.deleted_at IS NULL AND t.status<>'backlog' AND t.sprint_id IS NULL) AS without_sprint;
-- a second pass in the same transaction must create nothing (idempotency evidence)
SELECT 'repeat' AS step, (app_private.rt_generate(NULL,100000)->>'created')::integer AS created_again;
COMMIT;
