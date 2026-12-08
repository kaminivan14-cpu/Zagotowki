import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { workDatabase } from './helpers/work-db.mjs'
import { uid } from './helpers/audit-db.mjs'

// supabase/upgrades/uat/link_email_accounts.sql — operator-only creation + linking of e-mail test accounts.
// Fixture owner: #7 (linked). Synthetic *.invalid addresses only.
const script = await readFile('supabase/upgrades/uat/link_email_accounts.sql', 'utf8')
async function setup() {
 const h = await workDatabase()
 await h.db.exec(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"));
  ALTER TABLE auth.users ADD COLUMN email_confirmed_at timestamptz, ADD COLUMN banned_until timestamptz, ADD COLUMN deleted_at timestamptz;
  UPDATE auth.users SET email_confirmed_at=now();
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('${uid(51)}','test.one@example.invalid',now()),('${uid(52)}','Test.Two@example.invalid',now()),
   ('${uid(53)}','unconfirmed@example.invalid',NULL),('${uid(54)}','banned@example.invalid',now());
  UPDATE auth.users SET banned_until=now()+interval '1 day' WHERE id='${uid(54)}';`)
 h.run = async rows => {
  await h.db.exec('RESET ROLE')
  const values = rows.map(([n, e]) => `('${n}','${e}','employee',1)`).join(',')
  await h.db.exec(`BEGIN; CREATE TEMP TABLE link_requests(name text NOT NULL, email text NOT NULL, role text NOT NULL, location_id bigint) ON COMMIT DROP;
   INSERT INTO link_requests VALUES ${values};`)
  try { await h.db.exec(script); await h.db.exec('COMMIT') } catch (e) { await h.db.exec('ROLLBACK'); throw e }
 }
 h.profile = async n => { await h.as(n); const r = (await h.db.query('SELECT * FROM public.auth_employee_profile()')).rows; await h.db.exec('RESET ROLE'); return r }
 return h
}

test('creates Test1/Test2 through admin_employee_save and links the existing e-mail accounts through the audited invitation path', async t => {
 const h = await setup(); t.after(() => h.db.close())
 const before = (await h.sql('SELECT count(*)::int n FROM public."Employees"'))[0].n
 await h.run([['Test1', 'test.one@example.invalid'], ['Test2', 'test.two@example.invalid']])
 const rows = await h.sql(`SELECT id,name,role,location_id,active,auth_user_id::text u,email FROM public."Employees" WHERE name IN ('Test1','Test2') ORDER BY name`)
 assert.equal(rows.length, 2); assert.equal((await h.sql('SELECT count(*)::int n FROM public."Employees"'))[0].n, before + 2)
 assert.deepEqual(rows.map(r => [r.name, r.role, Number(r.location_id), r.active, r.u]), [['Test1', 'crafter', 1, true, uid(51)], ['Test2', 'crafter', 1, true, uid(52)]])
 // the real profile function, signed in as each account
 for (const [n, r] of [[51, rows[0]], [52, rows[1]]]) {
  const p = await h.profile(n); assert.equal(p.length, 1); assert.equal(Number(p[0].id), Number(r.id)); assert.equal(p[0].role, 'crafter')
 }
 // audit: creation by the owner, invitation created + accepted, token consumed
 assert.equal((await h.sql(`SELECT count(*)::int n FROM public."Task_admin_events" WHERE entity='employee' AND actor_employee_id=7 AND entity_id IN (${rows.map(r => `'${r.id}'`).join(',')}) AND action='created'`))[0].n, 2)
 assert.deepEqual((await h.sql(`SELECT event_type FROM app_private.employee_access_events WHERE employee_id=${rows[0].id} ORDER BY id`)).map(r => r.event_type), ['INVITATION_CREATED', 'INVITATION_ACCEPTED'])
 assert.equal((await h.sql(`SELECT count(*)::int n FROM app_private.employee_invitation_tokens WHERE employee_id IN (${rows.map(r => r.id).join(',')}) AND consumed_at IS NULL`))[0].n, 0)
 // running again changes nothing
 await h.run([['Test1', 'test.one@example.invalid'], ['Test2', 'test.two@example.invalid']])
 assert.equal((await h.sql('SELECT count(*)::int n FROM public."Employees"'))[0].n, before + 2)
 // the linked production accounts get only their own permissions (no privilege gain)
 await h.as(51); assert.equal((await h.db.query(`SELECT app_private.has_permission('employees.manage') v`)).rows[0].v, false)
})

test('refuses unknown, unconfirmed, banned and already-linked accounts without changing anything', async t => {
 const h = await setup(); t.after(() => h.db.close())
 const count = async () => (await h.sql('SELECT count(*)::int n FROM public."Employees"'))[0].n, before = await count()
 await assert.rejects(h.run([['X1', 'nobody@example.invalid']]), /Auth account not found/)
 await assert.rejects(h.run([['X2', 'unconfirmed@example.invalid']]), /not confirmed/)
 await assert.rejects(h.run([['X3', 'banned@example.invalid']]), /banned/)
 await assert.rejects(h.run([['X4', 'six@example.invalid']]), /already linked to employee 6/) // the administrator's account
 // one bad row rolls back the whole request
 await assert.rejects(h.run([['Test1', 'test.one@example.invalid'], ['X5', 'nobody@example.invalid']]), /not found/)
 assert.equal(await count(), before)
})
