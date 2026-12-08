import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { auditDatabase, uid } from './helpers/audit-db.mjs'

// Final acceptance audit 2026-11-23: view-scope evidence that had no test.
// У-002 «Команда» = direct reports only: an indirect report's task is readable through the hierarchy (it is in «Всі»)
// but never in «Команда». У-001 «Релевантні мені» includes the tasks of a process the user owns — and only tasks the user
// may already read: process ownership never grants access (plan.md §4.7 «resolve authorization independently»).
async function viewsDatabase() {
 const db = await auditDatabase()
 await db.exec(`UPDATE public."Employees" SET role='specialist' WHERE id=1;
 INSERT INTO auth.users(id,email) VALUES('${uid(5)}','five@example.invalid'),('${uid(6)}','six@example.invalid');
 INSERT INTO public."Employees"(id,name,role,location_id,active,auth_user_id) VALUES(5,'Synthetic five','specialist',NULL,true,'${uid(5)}'),(6,'Synthetic six','specialist',NULL,true,'${uid(6)}');
 INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(5,2,CURRENT_DATE-1),(6,5,CURRENT_DATE-1);`)
 const as = async n => db.exec(`RESET ROLE; SET request.jwt.claim.sub='${uid(n)}'; SET ROLE authenticated;`)
 const cmd = async (action, args) => (await db.query('SELECT public.tasks_command($1,$2::jsonb,$3::uuid) v', [action, JSON.stringify(args), randomUUID()])).rows[0].v
 const list = async q => (await db.query('SELECT public.tasks_list($1::jsonb) v', [JSON.stringify({ tab: 'active', ...q })])).rows[0].v
 const titles = async q => (await list(q)).items.map(t => t.title).sort()
 return { db, as, cmd, titles }
}

test('У-002: «Команда» lists direct reports only; an indirect report is readable in «Всі» but not in «Команда»', async t => {
 const { db, as, cmd, titles } = await viewsDatabase(); t.after(() => db.close())
 await as(5); await cmd('create', { title: 'Direct report task' })
 await as(6); await cmd('create', { title: 'Indirect report task' })
 await as(2) // manager of 5; 6 reports to 5
 assert.deepEqual(await titles({ view: 'team' }), ['Direct report task'])
 assert.deepEqual(await titles({ view: 'all' }), ['Direct report task', 'Indirect report task'])
 assert.deepEqual(await titles({ view: 'my' }), [])
 await as(5) // 6 reports to 5, but a specialist has no team read right: «Команда» follows structure AND access rights
 assert.deepEqual(await titles({ view: 'team' }), [])
 assert.deepEqual(await titles({ view: 'all' }), ['Direct report task'])
})

test('У-001: «Релевантні мені» includes tasks of a process the user owns; ownership grants no read access', async t => {
 const { db, as, cmd, titles } = await viewsDatabase(); t.after(() => db.close())
 await as(5); const a = await cmd('create', { title: 'Process step A' }); const b = await cmd('create', { title: 'Process step B' })
 // Two process instances (seeded directly: the launch flow is covered by the process tests): #901 owned by the manager
 // (2), #902 owned by employee 1, who has no read scope over employee 5.
 await db.exec(`RESET ROLE; SET session_replication_role=replica;
 INSERT INTO public."Process_instances"(id,version_id,owner_employee_id,starts_on,operation_id) OVERRIDING SYSTEM VALUE
  VALUES(901,1,2,CURRENT_DATE,'${randomUUID()}'),(902,1,1,CURRENT_DATE,'${randomUUID()}');
 UPDATE public."Tasks" SET source_type='process',source_metadata=jsonb_build_object('process_instance_id',901) WHERE id=${a.id};
 UPDATE public."Tasks" SET source_type='process',source_metadata=jsonb_build_object('process_instance_id',902) WHERE id=${b.id};
 SET session_replication_role=origin;`)
 await as(2) // not assignee, author or commenter of A / B; reads both through the direct-report scope
 assert.deepEqual(await titles({ view: 'relevant' }), ['Process step A'])
 assert.deepEqual(await titles({ view: 'team' }), ['Process step A', 'Process step B'])
 await as(1) // owns instance #902 but cannot read B: nothing appears and the details are refused
 for (const view of ['my', 'team', 'relevant', 'all']) assert.deepEqual(await titles({ view }), [], view)
 await assert.rejects(db.query('SELECT public.tasks_details($1)', [b.id]), /TASKS_DENIED/)
})
