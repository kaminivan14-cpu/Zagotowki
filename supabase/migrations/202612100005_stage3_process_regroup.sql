-- Stage 3 — РБ-039 / П-10 data step: every ACTIVE process run (finished_at IS NULL) without a root gets its root task and
-- its top-level steps are attached to it (app_private.process_regroup_execute). Completed runs are never touched.
-- Step tasks keep their ids, status, assignee, deadlines, comments / replies, checklist, files, history, notifications,
-- dependencies and result data: only parent_task_id of the top-level steps changes (recorded per task in
-- app_private.process_regroup_map for the rollback). Refuses on any conflict reported by the dry run
-- (app_private.process_regroup_plan(), reviewed on UAT before this step). Idempotent: runs that have a root are skipped;
-- on a database without active runs it changes nothing.
-- UAT dry run 2026-12-10: runs 4, 7, 8 (32 steps each, all top-level, no conflicts), 0 completed runs.
-- Rollback: supabase/rollback/stage3/202612100005_rollback.sql
BEGIN;
DO $$ DECLARE plan jsonb:=app_private.process_regroup_plan(); res jsonb; BEGIN
 res:=app_private.process_regroup_execute(jsonb_array_length(plan->'runs'),
  (SELECT coalesce(sum(jsonb_array_length(x->'steps_to_attach')),0)::integer FROM jsonb_array_elements(plan->'runs') x));
 RAISE NOTICE 'process regroup: %',res;
 -- verification: every active run has exactly one root, no step of a regrouped run is left at the top level,
 -- no completed run got a root
 IF EXISTS(SELECT FROM public."Process_instances" WHERE finished_at IS NULL AND root_task_id IS NULL AND EXISTS(SELECT FROM public."Tasks" t WHERE t.source_namespace='process:'||"Process_instances".id))
  THEN RAISE EXCEPTION 'REGROUP_INCOMPLETE'; END IF;
 IF EXISTS(SELECT FROM public."Tasks" t JOIN public."Process_instances" i ON t.source_namespace='process:'||i.id WHERE i.root_task_id IS NOT NULL AND t.parent_task_id IS NULL)
  THEN RAISE EXCEPTION 'REGROUP_ORPHAN_STEPS'; END IF;
 IF EXISTS(SELECT FROM public."Process_instances" i WHERE i.finished_at IS NOT NULL AND i.root_task_id IS NOT NULL AND EXISTS(SELECT FROM app_private.process_regroup_map m WHERE m.run_id=i.id AND m.executed_at>=now()))
  THEN RAISE EXCEPTION 'REGROUP_TOUCHED_COMPLETED_RUN'; END IF;
END $$;
COMMIT;
