import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { uid } from './helpers/audit-db.mjs'
import { workDatabase } from './helpers/work-db.mjs'

// Remediation 202611210001 (audit 2026-11-21) on the full repository migration chain in PGlite.
// Fixture: 1 specialist (location 1, outside every hierarchy), 2 manager (location 2), 4 director, 5 specialist reporting
// to 2, 6 administrator, 7 owner. 2 reports to 4 so the director reads 2's and 5's tasks.
const extra = `INSERT INTO public."Employee_reporting_lines"(employee_id,manager_employee_id,effective_from) VALUES(2,4,CURRENT_DATE-1);`

// The production Storage policy (supabase/storage/tasks-private-policies.sql) on the PGlite storage stub: a signed URL
// or download is issued by Storage only for an object this SELECT policy lets the caller see.
async function withStoragePolicy(h) {
 await h.db.exec(`RESET ROLE;
  CREATE OR REPLACE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
  GRANT USAGE ON SCHEMA storage TO anon; GRANT EXECUTE ON FUNCTION storage.foldername(text) TO authenticated;`)
 await h.db.exec(await readFile('supabase/storage/tasks-private-policies.sql', 'utf8'))
}

// What one person can read of one attachment and one task right now. false = refused by the server.
async function probe(h, who, task, file, key) {
 await h.as(who)
 const allowed = async (q, p) => { try { await h.db.query(q, p); return true } catch (e) { if (/TASKS_DENIED/.test(e.message)) return false; throw e } }
 const value = async (q, p) => (await h.db.query(q, p)).rows[0].v
 return {
  metadata: await allowed('SELECT public.tasks_file($1)', [file]),
  storage_select: await value('SELECT public.tasks_storage_select($1) v', [key]),
  storage_read: await value('SELECT public.tasks_storage_read($1) v', [key]),
  signed_url: (await value(`SELECT count(*)::int v FROM storage.objects WHERE bucket_id='tasks-private' AND name=$1`, [key])) === 1,
  activity: await allowed('SELECT public.tasks_events($1,NULL)', [task]),
 }
}
const ALL = { metadata: true, storage_select: true, storage_read: true, signed_url: true, activity: true }
const NONE = { metadata: false, storage_select: false, storage_read: false, signed_url: false, activity: false }

test('trashed task: files, metadata, signed URLs and activity only for trash-authorised users; restore returns access; purge removes it', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { db, as, cmd, details, sql } = h
 await withStoragePolicy(h)
 // 2 creates the task for 5; 5 (assignee) attaches a file and comments
 await as(2); let task = await cmd('create', { title: 'Has a file', assigned_to_employee_id: 5 })
 const file = randomUUID(), key = `${uid(5)}/${file}`
 await db.exec(`RESET ROLE; INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('tasks-private','${key}','{"mimetype":"application/pdf","size":3}')`)
 await as(5); await cmd('file_register', { id: file, object_key: key, name: 'x.pdf', mime: 'application/pdf', size_bytes: 3, task_id: task.id })
 await cmd('comment', { task_id: task.id, version: (await details(task.id)).task.version, text: 'Private note' })
 // active task: the usual readers read everything, an unrelated employee nothing
 for (const n of [5, 2, 4, 6]) assert.deepEqual(await probe(h, n, task.id, file, key), ALL, `active, employee ${n}`)
 assert.deepEqual(await probe(h, 1, task.id, file, key), NONE, 'active, unrelated employee (other location, no hierarchy)')

 // the administrator deletes it: former readers (assignee + uploader, author) lose files and activity at once
 await as(6); const del = await cmd('delete', { task_id: task.id, version: (await details(task.id)).task.version })
 assert.deepEqual(await probe(h, 5, task.id, file, key), NONE, 'trashed, assignee and uploader')
 assert.deepEqual(await probe(h, 2, task.id, file, key), NONE, 'trashed, author who did not delete it')
 assert.deepEqual(await probe(h, 1, task.id, file, key), NONE, 'trashed, unrelated employee')
 // trash-authorised: the deleter and holders of tasks.delete.any (director, owner)
 for (const n of [6, 4, 7]) assert.deepEqual(await probe(h, n, task.id, file, key), ALL, `trashed, trash-authorised ${n}`)
 // the assignee following the deletion notice still gets only the «deleted» stub (unchanged rule)
 await as(5); assert.equal((await details(task.id)).deleted, true)

 // restore returns the normal rules
 await as(6); await cmd('trash_restore', { deletion_id: del.deletion_id })
 for (const n of [5, 2]) assert.deepEqual(await probe(h, n, task.id, file, key), ALL, `restored, employee ${n}`)

 // delete again (by the author this time) and purge after 30 days: nothing is readable for anyone
 await as(2); const del2 = await cmd('delete', { task_id: task.id, version: (await details(task.id)).task.version })
 assert.deepEqual(await probe(h, 2, task.id, file, key), ALL, 'trashed again, the deleting author')
 assert.deepEqual(await probe(h, 5, task.id, file, key), NONE, 'trashed again, assignee')
 await sql(`UPDATE public."Task_deletion_operations" SET deleted_at=now()-interval '31 days' WHERE id=$1`, [del2.deletion_id])
 await db.exec('RESET ROLE; SET ROLE service_role'); await db.query('SELECT public.tasks_maintenance_purge_claim(10)'); await db.exec('RESET ROLE')
 await sql('DELETE FROM storage.objects WHERE name=$1', [key]) // the Storage API call of the Edge Function
 await db.exec('RESET ROLE; SET ROLE service_role'); await db.query('SELECT public.tasks_maintenance_purge_finish($1)', [del2.deletion_id]); await db.exec('RESET ROLE')
 for (const n of [2, 6, 7]) {
  const p = await probe(h, n, task.id, file, key)
  assert.deepEqual({ metadata: p.metadata, storage_read: p.storage_read, signed_url: p.signed_url, activity: p.activity }, { metadata: false, storage_read: false, signed_url: false, activity: false }, `purged, employee ${n}`)
 }

 // anonymous callers reach none of it
 await db.exec('RESET ROLE; SET request.jwt.claim.sub=\'\'; SET ROLE anon')
 for (const q of [`SELECT public.tasks_file('${file}')`, `SELECT public.tasks_storage_select('${key}')`, `SELECT public.tasks_events(${task.id},NULL)`, `SELECT name FROM storage.objects`])
  await assert.rejects(db.query(q), /permission denied/, q)
 await db.exec('RESET ROLE')
})

test('trashed task: a file reached through another task (process step attachment) is refused as well', async t => {
 const h = await workDatabase(extra); t.after(() => h.db.close()); const { db, as, cmd, details } = h
 await withStoragePolicy(h)
 await as(2); const task = await cmd('create', { title: 'Has a file', assigned_to_employee_id: 5 })
 const file = randomUUID(), key = `${uid(2)}/${file}`
 await db.exec(`RESET ROLE; INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('tasks-private','${key}','{"mimetype":"application/pdf","size":3}')`)
 await as(2); await cmd('file_register', { id: file, object_key: key, name: 'x.pdf', mime: 'application/pdf', size_bytes: 3, task_id: task.id })
 // another, active task of 1 references the same attachment
 await as(1); const other = await cmd('create', { title: 'Mine' })
 await db.exec(`RESET ROLE; UPDATE public."Tasks" SET source_metadata=jsonb_build_object('attachments',jsonb_build_array('${file}')) WHERE id=${other.id}`)
 assert.equal((await probe(h, 1, other.id, file, key)).metadata, true, 'readable through the active task')
 await as(2); await cmd('delete', { task_id: task.id, version: (await details(task.id)).task.version })
 const p = await probe(h, 1, other.id, file, key)
 assert.deepEqual([p.metadata, p.storage_read, p.signed_url, p.activity], [false, false, false, true], 'the file follows its own trashed task; the other task stays readable')
})

test('РБ-028 e-mail is mandatory for every new employee, normalised, valid and unique — enforced by the server', async t => {
 const h = await workDatabase(); t.after(() => h.db.close()); const { as, cmd, sql } = h
 await sql(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"))`)
 const count = async () => (await sql('SELECT count(*)::int n FROM public."Employees"'))[0].n
 const before = await count()
 const base = { name: 'New person', role: 'specialist', active: true }
 for (const [email, error] of [[undefined, /EMAIL_REQUIRED/], [null, /EMAIL_REQUIRED/], ['', /EMAIL_REQUIRED/], ['   ', /EMAIL_REQUIRED/], ['\t\n', /EMAIL_REQUIRED/],
  ['not-an-email', /INVALID_EMAIL/], ['a@b', /INVALID_EMAIL/], ['two words@example.com', /INVALID_EMAIL/], [`${'x'.repeat(250)}@example.com`, /INVALID_EMAIL/], [42, /INVALID_ARGUMENTS/]]) {
  await as(6); await assert.rejects(cmd('admin_employee_save', { ...base, ...(email === undefined ? {} : { email }) }), error, JSON.stringify(email))
 }
 assert.equal(await count(), before, 'no employee row from a refused request')
 await as(6); const created = await cmd('admin_employee_save', { ...base, email: '  New.Person@Example.COM ' })
 assert.deepEqual((await sql('SELECT email,email_normalized FROM public."Employees" WHERE id=$1', [created.id]))[0], { email: 'New.Person@Example.COM', email_normalized: 'new.person@example.com' })
 await as(6); await assert.rejects(cmd('admin_employee_save', { ...base, name: 'Clone', email: 'NEW.PERSON@example.com ' }), /EMAIL_TAKEN/)
 // an e-mail, once recorded, cannot be removed; it can be changed to another valid, free address
 await as(6); await assert.rejects(cmd('admin_employee_save', { ...base, id: created.id, email: '' }), /EMAIL_REQUIRED/)
 await as(6); await assert.rejects(cmd('admin_employee_save', { ...base, id: created.id, email: null }), /EMAIL_REQUIRED/)
 await as(6); await assert.rejects(cmd('admin_employee_save', { ...base, id: created.id, email: 'bad' }), /INVALID_EMAIL/)
 await as(6); await cmd('admin_employee_save', { ...base, id: created.id, email: 'other.person@example.com' })
 assert.equal((await sql('SELECT email FROM public."Employees" WHERE id=$1', [created.id]))[0].email, 'other.person@example.com')
 // other Work users do not learn whether an address is taken
 for (const n of [1, 4, 8]) { await as(n); await assert.rejects(cmd('admin_employee_save', { ...base, email: 'other.person@example.com' }), /TASKS_DENIED/) }
})

test('РБ-028 existing employees without an e-mail stay editable and unchanged (no invented addresses), also linked accounts', async t => {
 const h = await workDatabase(); t.after(() => h.db.close()); const { as, cmd, sql } = h
 // 5 has a linked login (PIN / e-mail account from before РБ-028) and no Employees.email
 for (const email of [undefined, null, '', '  ']) {
  await as(6); await cmd('admin_employee_save', { id: 5, name: 'Synthetic five', role: 'specialist', active: true, position: 'Cook', ...(email === undefined ? {} : { email }) })
 }
 assert.deepEqual((await sql('SELECT email,position,auth_user_id FROM public."Employees" WHERE id=5'))[0], { email: null, position: 'Cook', auth_user_id: uid(5) })
 // the linked login keeps its own address: a different one is still refused (unchanged rule)
 await as(6); await assert.rejects(cmd('admin_employee_save', { id: 5, name: 'Synthetic five', role: 'specialist', active: true, email: 'someone@example.com' }), /EMAIL_LINKED_LOGIN/)
 // the legacy production screen keeps editing through auth_save_employee (PIN sign-in data untouched)
 await as(2); await sql(`UPDATE public."Employees" SET role='crafter',location_id=2 WHERE id=3`); await as(2)
 assert.equal((await h.db.query(`SELECT public.auth_save_employee(3,'Inactive crafter','crafter',2,false) v`)).rows[0].v, 3)
 assert.deepEqual((await sql('SELECT name,email,auth_user_id FROM public."Employees" WHERE id=3'))[0], { name: 'Inactive crafter', email: null, auth_user_id: uid(3) })
 assert.equal((await sql(`SELECT count(*)::int n FROM public."Employees" WHERE email IS NULL`))[0].n, 8, 'no address was invented for any existing employee')
})

test('РБ-028 one creation workflow: direct auth_save_employee creation is refused for every role, also inside a transaction after the command', async t => {
 const h = await workDatabase(); t.after(() => h.db.close()); const { db, as, cmd, sql } = h
 await sql(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"))`)
 for (const [n, role, loc] of [[7, 'specialist', null], [6, 'specialist', null], [2, 'crafter', 2]]) {
  await as(n); await assert.rejects(db.query('SELECT public.auth_save_employee(NULL,$1,$2,$3,true)', ['Bypass', role, loc]), e => e.code === '42501' && /EMPLOYEE_CREATE_CANONICAL/.test(e.message), `role ${n}`)
 }
 // the canonical command's internal permit ends with the command: a second statement in the same transaction is refused
 await as(6); await db.exec('BEGIN')
 try {
  await cmd('admin_employee_save', { name: 'Canonical', role: 'specialist', active: true, email: 'canonical@example.com' })
  await assert.rejects(db.query(`SELECT public.auth_save_employee(NULL,'Bypass','specialist',NULL,true)`), /EMPLOYEE_CREATE_CANONICAL/)
 } finally { await db.exec('ROLLBACK') }
 // a client cannot call the internal functions
 await as(6); await assert.rejects(db.query(`SELECT app_private.ea_employee_save('{}'::jsonb,gen_random_uuid())`), /permission denied/)
 await assert.rejects(db.query(`SELECT app_private.tasks_employee_save('{}'::jsonb,gen_random_uuid())`), /permission denied/)
 assert.equal((await sql(`SELECT count(*)::int n FROM public."Employees" WHERE name='Bypass' OR name='Canonical'`))[0].n, 0)
})

test('РБ-028 managers create production-role employees in their own location through the canonical command only', async t => {
 const h = await workDatabase(); t.after(() => h.db.close()); const { as, cmd, sql } = h
 await sql(`SELECT setval(pg_get_serial_sequence('public."Employees"','id'),(SELECT max(id) FROM public."Employees"))`)
 const base = { name: 'New crafter', role: 'crafter', location_id: 2, active: true, email: 'new.crafter@example.com' }
 await as(2); await assert.rejects(cmd('admin_employee_save', { ...base, email: ' ' }), /EMAIL_REQUIRED/)
 await as(2); const r = await cmd('admin_employee_save', base)
 assert.deepEqual((await sql('SELECT role,location_id,email,department_id,auth_user_id FROM public."Employees" WHERE id=$1', [r.id]))[0], { role: 'crafter', location_id: 2, email: 'new.crafter@example.com', department_id: null, auth_user_id: null })
 // the legacy alias is stored as crafter, as in the production screen
 await as(2); const alias = await cmd('admin_employee_save', { ...base, name: 'Alias', role: 'employee', email: 'alias@example.com' })
 assert.equal((await sql('SELECT role FROM public."Employees" WHERE id=$1', [alias.id]))[0].role, 'crafter')
 // not another location, not another role, no organisation structure, no edits through this command
 await as(2); await assert.rejects(cmd('admin_employee_save', { ...base, location_id: 1, email: 'a1@example.com' }), /Manager zarządza/)
 for (const role of ['specialist', 'manager', 'director', 'administrator', 'owner']) { await as(2); await assert.rejects(cmd('admin_employee_save', { ...base, role, email: `${role}@example.com` }), /Manager zarządza|OWNER_ONLY/, role) }
 for (const extraArgs of [{ department_id: 1 }, { manager_id: 2 }, { production_role: 'cook' }, { id: r.id }]) { await as(2); await assert.rejects(cmd('admin_employee_save', { ...base, email: 'x2@example.com', ...extraArgs }), /TASKS_DENIED/, JSON.stringify(extraArgs)) }
 // ordinary employees cannot create anyone
 for (const n of [1, 5]) { await as(n); await assert.rejects(cmd('admin_employee_save', { ...base, email: `by${n}@example.com` }), /TASKS_DENIED/) }
})

test('РБ-024 / У-013 (202611210003): a template save that changes nothing leaves instances untouched; a checklist re-sync is recorded', async t => {
 const h = await workDatabase(); t.after(() => h.db.close()); const { as, cmd, sql } = h
 const today = (await sql('SELECT app_private.task_today()::text d'))[0].d
 await as(6); const tpl = await cmd('recurring_create', { template: { title: 'Weekly', assigned_to_employee_id: 5, estimated_minutes: 20, checklist: ['A'], recurrence: { frequency: 'weekly', interval: 1, time: '09:00', starts_on: today } } })
 const state = async () => sql(`SELECT t.id,t.version,t.updated_at::text u,(SELECT count(*)::int FROM public."Task_events" e WHERE e.task_id=t.id) events,(SELECT max(task_version) FROM public."Task_events" e WHERE e.task_id=t.id) ev FROM public."Tasks" t WHERE recurring_template_id=$1 ORDER BY id`, [tpl.id])
 const before = await state(); assert.ok(before.length >= 4)
 const version = async () => (await sql('SELECT version FROM public."Recurring_templates" WHERE id=$1', [tpl.id]))[0].version
 await as(6); const same = await cmd('recurring_update', { template_id: tpl.id, version: await version(), title: 'Weekly' })
 assert.equal(same.updated_instances, 0)
 assert.deepEqual(await state(), before, 'no version bump, no timestamp change, no event without a change')
 await as(6); const cl = await cmd('recurring_update', { template_id: tpl.id, version: await version(), checklist: ['A', 'B'] })
 assert.equal(cl.updated_instances, before.length)
 const after = await state()
 assert.ok(after.every((r, i) => r.version === before[i].version + 1 && r.events === before[i].events + 1 && r.ev === r.version), 'every change has its history entry')
 assert.deepEqual((await sql(`SELECT DISTINCT metadata->>'checklist_synced' c FROM public."Task_events" WHERE event_type='TASK_UPDATED' AND task_id=ANY($1)`, [after.map(r => r.id)])).map(r => r.c), ['true'])
})

