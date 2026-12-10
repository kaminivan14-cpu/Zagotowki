import { randomUUID } from 'node:crypto'
import { auditDatabase, uid } from './audit-db.mjs'
// Shared Work-module fixture (Plan 2 tests). Employees after the base fixture:
// 1 specialist (location 1), 2 manager (location 2), 3 inactive employee, 4 director, 5 specialist reporting to 2,
// 6 administrator, 7 owner, 8 expert. All synthetic, *.invalid addresses.
// Reporting lines start on a fixed past date, not CURRENT_DATE-1: tests that pin app_private.task_today() (earliest
// pinned day 2026-11-23) must still see them after the real clock has moved past the pinned day.
export const FIXTURE_FROM = `DATE '2026-01-01'`
export async function workDatabase(extra = '') {
 const db = await auditDatabase()
 await db.exec(`UPDATE public."Employees" SET role='specialist' WHERE id=1;
 INSERT INTO auth.users(id,email) VALUES('${uid(4)}','four@example.invalid'),('${uid(5)}','five@example.invalid'),('${uid(6)}','six@example.invalid'),('${uid(7)}','seven@example.invalid'),('${uid(8)}','eight@example.invalid');
 INSERT INTO public."Employees"(id,name,role,location_id,active,auth_user_id) VALUES(4,'Synthetic director','director',NULL,true,'${uid(4)}'),(5,'Synthetic five','specialist',NULL,true,'${uid(5)}'),
  (6,'Synthetic admin','administrator',NULL,true,'${uid(6)}'),(7,'Synthetic owner','owner',NULL,true,'${uid(7)}'),(8,'Synthetic expert','expert',NULL,true,'${uid(8)}');
 INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(5,2,${FIXTURE_FROM});${extra}`)
 const as = async n => db.exec(`RESET ROLE; SET request.jwt.claim.sub='${uid(n)}'; SET ROLE authenticated;`)
 const cmd = async (action, args, op = randomUUID()) => (await db.query('SELECT public.tasks_command($1,$2::jsonb,$3::uuid) v', [action, JSON.stringify(args), op])).rows[0].v
 const list = async (q = {}) => (await db.query('SELECT public.tasks_list($1::jsonb) v', [JSON.stringify(q)])).rows[0].v
 const details = async id => (await db.query('SELECT public.tasks_details($1) v', [id])).rows[0].v
 const rpc = async (name, args = []) => (await db.query(`SELECT public.${name}(${args.map((_, i) => '$' + (i + 1)).join(',')}) v`, args)).rows[0].v
 // superuser read for assertions (restores the previous role afterwards is the caller's job via `as`)
 const sql = async (q, p = []) => { await db.exec('RESET ROLE'); return (await db.query(q, p)).rows }
 const fresh = async id => (await details(id)).task
 return { db, as, cmd, list, details, rpc, sql, fresh }
}
export const titles = r => r.items.map(t => t.title)
