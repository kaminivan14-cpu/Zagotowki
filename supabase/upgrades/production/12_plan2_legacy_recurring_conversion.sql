-- РБ-022 legacy recurring conversion (owner-approved 2026-12-09): legacy template #2 only, as administrator #1.
-- One transaction; any failed check raises and nothing is committed. Prints ids and counts only.
\set QUIET on
\set ON_ERROR_STOP 1
\o /dev/null
BEGIN;
SET LOCAL lock_timeout = '10s';
SELECT set_config('request.jwt.claims', json_build_object('sub',auth_user_id::text,'role','authenticated')::text, true),
       set_config('request.jwt.claim.sub', auth_user_id::text, true)
  FROM public."Employees" WHERE id=1 AND role='administrator' AND active AND auth_user_id IS NOT NULL;
CREATE TEMP TABLE _before ON COMMIT DROP AS SELECT id, md5(t::text) h FROM public."Tasks" t;
GRANT SELECT ON _before TO authenticated;
\o
DO $$ DECLARE inv jsonb; r jsonb; n_tpl bigint; tid bigint; BEGIN
 IF current_setting('request.jwt.claim.sub', true) IS NULL OR current_setting('request.jwt.claim.sub', true)='' THEN RAISE EXCEPTION 'STOP: administrator #1 not found/active'; END IF;
 EXECUTE 'SET LOCAL ROLE authenticated';
 inv := public.tasks_recurring_legacy_inventory();
 IF (inv->'summary'->>'legacy_templates')::int<>1 OR (inv->'summary'->>'migratable')::int<>1 OR (inv->'items'->0->>'legacy_id')::bigint<>2
    OR (inv->'items'->0->'linked_tasks'->0->>'id')::bigint<>68 THEN
  RAISE EXCEPTION 'STOP: inventory differs from the approved dry run: %', inv->'summary'; END IF;
 r := to_jsonb(public.tasks_command('recurring_legacy_migrate', '{"execute":true,"legacy_ids":[2]}'::jsonb, gen_random_uuid()));
 EXECUTE 'SET LOCAL ROLE postgres';
 IF jsonb_array_length(r->'migrated')<>1 OR jsonb_array_length(r->'skipped')<>0 THEN RAISE EXCEPTION 'STOP: unexpected result %', r; END IF;
 SELECT template_id INTO tid FROM app_private.recurring_legacy_migrations WHERE legacy_template_id=2;
 IF tid IS NULL THEN RAISE EXCEPTION 'STOP: no migration record'; END IF;
 IF (SELECT recurring_template_id FROM public."Tasks" WHERE id=68) IS DISTINCT FROM tid THEN RAISE EXCEPTION 'STOP: task 68 not linked'; END IF;
 SELECT count(*) INTO n_tpl FROM public."Recurring_templates";
 RAISE NOTICE 'converted legacy #2 -> recurring template #% (templates now %); task 68 linked; rule %', tid, n_tpl,
   (SELECT recurrence FROM public."Recurring_templates" WHERE id=tid);
 RAISE NOTICE 'existing tasks changed: % (expect only 68): %', (SELECT count(*) FROM public."Tasks" t JOIN _before b ON b.id=t.id WHERE md5(t::text)<>b.h),
   (SELECT string_agg(t.id::text,',') FROM public."Tasks" t JOIN _before b ON b.id=t.id WHERE md5(t::text)<>b.h);
 RAISE NOTICE 'new tasks generated: % (ids %, occurrences %)', (SELECT count(*) FROM public."Tasks" t WHERE NOT EXISTS(SELECT FROM _before b WHERE b.id=t.id)),
   (SELECT string_agg(t.id::text,',' ORDER BY t.id) FROM public."Tasks" t WHERE NOT EXISTS(SELECT FROM _before b WHERE b.id=t.id)),
   (SELECT string_agg(t.recurring_occurrence::text,',' ORDER BY t.recurring_occurrence) FROM public."Tasks" t WHERE NOT EXISTS(SELECT FROM _before b WHERE b.id=t.id));
 IF EXISTS(SELECT FROM public."Tasks" t JOIN _before b ON b.id=t.id WHERE md5(t::text)<>b.h AND t.id<>68) THEN RAISE EXCEPTION 'STOP: a task other than 68 changed'; END IF;
END $$;
COMMIT;
