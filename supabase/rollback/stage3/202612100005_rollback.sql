-- Rollback of 202612100005_stage3_process_regroup (data): for every run regrouped by the migration (root created with
-- reason 'process_regroup') the steps get their previous parent back, the run loses its root link and the root task is
-- moved to the trash state (soft delete; its own history stays, Task_events are append-only). Roots of later launches
-- are not touched (roll back 202612100004 for those). Run only with the owner's authorisation.
BEGIN;
DO $$ DECLARE r record; actor bigint; BEGIN
 FOR r IN SELECT i.id AS run_id,i.root_task_id FROM public."Process_instances" i
  WHERE i.root_task_id IS NOT NULL AND EXISTS(SELECT FROM public."Task_events" e WHERE e.task_id=i.root_task_id AND e.event_type='TASK_CREATED' AND e.metadata->>'reason'='process_regroup') LOOP
  IF EXISTS(SELECT FROM public."Tasks" c WHERE c.parent_task_id=r.root_task_id AND NOT EXISTS(SELECT FROM app_private.process_regroup_map m WHERE m.run_id=r.run_id AND m.task_id=c.id))
   THEN RAISE EXCEPTION 'ROLLBACK_BLOCKED: root % has subtasks that were not attached by the migration',r.root_task_id; END IF;
  UPDATE public."Tasks" t SET parent_task_id=m.previous_parent_task_id FROM app_private.process_regroup_map m WHERE m.run_id=r.run_id AND m.task_id=t.id AND t.parent_task_id=r.root_task_id;
  UPDATE public."Process_instances" SET root_task_id=NULL WHERE id=r.run_id;
  SELECT created_by_employee_id INTO actor FROM public."Tasks" WHERE id=r.root_task_id;
  UPDATE public."Tasks" SET deleted_at=clock_timestamp(),deleted_by_employee_id=actor,status='cancelled' WHERE id=r.root_task_id AND deleted_at IS NULL;
  DELETE FROM app_private.process_regroup_map WHERE run_id=r.run_id;
 END LOOP;
END $$;
COMMIT;
