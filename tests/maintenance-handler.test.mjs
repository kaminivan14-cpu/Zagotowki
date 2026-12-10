import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { maintenanceHandler } from '../supabase/functions/_shared/maintenance-handler.js'
import { uid } from './helpers/audit-db.mjs'
import { workDatabase } from './helpers/work-db.mjs'

// tasks-maintenance Edge Function handler against the real SQL (PGlite). The fake client runs RPCs as service_role
// and removes Storage objects like the Storage API would; `failStorage` simulates a Storage outage.
const SECRET = 'x'.repeat(40)
function client(db, state) {
 const rpc = async (name, args) => {
  try {
   await db.exec('RESET ROLE; SET ROLE service_role')
   const keys = Object.keys(args), r = await db.query(`SELECT public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`).join(',')}) v`, Object.values(args))
   return { data: r.rows[0].v, error: null }
  } catch (e) { return { data: null, error: { code: e.code, message: e.message } } } finally { await db.exec('RESET ROLE') }
 }
 return { rpc, storage: { from: bucket => ({ remove: async keys => {
  state.removed.push(...keys)
  if (state.failStorage) return { data: null, error: { message: 'down' } }
  await db.exec('RESET ROLE'); await db.query('DELETE FROM storage.objects WHERE bucket_id=$1 AND name=ANY($2)', [bucket, keys]); return { data: keys, error: null }
 } }) } }
}
const call = (handler, { secret = SECRET, body = { jobs: ['purge'] }, method = 'POST' } = {}) =>
 handler(new Request('https://test.invalid/functions/v1/tasks-maintenance', { method, headers: { 'x-maintenance-secret': secret }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }))

test('tasks-maintenance: secret required, unknown jobs refused, nothing touched without authorization', async t => {
 const h = await workDatabase(); t.after(() => h.db.close())
 const state = { removed: [] }, logs = []
 const handler = maintenanceHandler({ env: k => ({ TASKS_MAINTENANCE_SECRET: SECRET })[k], createClient: () => client(h.db, state), log: (...a) => logs.push(a) })
 assert.equal((await call(handler, { secret: 'wrong' })).status, 401)
 assert.equal((await call(handler, { method: 'GET' })).status, 405)
 assert.equal((await call(handler, { body: { jobs: ['drop_everything'] } })).status, 400)
 const unconfigured = maintenanceHandler({ env: () => undefined, createClient: () => { throw Error('must not connect') } })
 assert.equal((await call(unconfigured)).status, 503)
 assert.deepEqual(state.removed, []); assert.deepEqual(logs, [])
})

test('tasks-maintenance purge: removes files through Storage, then rows; Storage failure is retried after the lease', async t => {
 const h = await workDatabase(); t.after(() => h.db.close()); const { db, as, cmd, sql } = h
 await as(2); const task = await cmd('create', { title: 'Expired' })
 const fileId = randomUUID(), key = `${uid(2)}/${fileId}`
 await db.exec(`RESET ROLE; INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('tasks-private','${key}','{"mimetype":"image/png","size":12}')`); await as(2)
 const f = await cmd('file_register', { id: fileId, object_key: key, name: 'a.png', mime: 'image/png', size_bytes: 12, task_id: task.id })
 assert.ok(f)
 const del = await cmd('delete', { task_id: task.id, version: (await h.details(task.id)).task.version })
 await sql(`UPDATE public."Task_deletion_operations" SET deleted_at=now()-interval '31 days' WHERE id=$1`, [del.deletion_id])
 const state = { removed: [], failStorage: true }, logs = []
 const handler = maintenanceHandler({ env: k => ({ TASKS_MAINTENANCE_SECRET: SECRET })[k], createClient: () => client(db, state), log: (...a) => logs.push(a) })
 let res = await call(handler); let out = await res.json()
 assert.equal(res.status, 207); assert.deepEqual(out.purge.failed, [{ id: del.deletion_id, error: 'STORAGE_REMOVE_FAILED' }])
 assert.equal((await sql('SELECT count(*)::int n FROM public."Tasks" WHERE id=$1', [task.id]))[0].n, 1, 'nothing deleted while Storage failed')
 // a second run inside the lease does not touch it; after the lease it is retried and succeeds
 state.failStorage = false
 out = await (await call(handler)).json(); assert.equal(out.purge.claimed, 0)
 await sql(`UPDATE public."Task_deletion_operations" SET purge_claimed_at=now()-interval '16 minutes' WHERE id=$1`, [del.deletion_id])
 res = await call(handler); out = await res.json()
 assert.equal(res.status, 200); assert.deepEqual(out.purge.purged, [{ id: del.deletion_id, tasks: 1, files: 1, already: false }])
 assert.equal((await sql('SELECT count(*)::int n FROM storage.objects WHERE name=$1', [key]))[0].n, 0)
 assert.equal((await sql('SELECT count(*)::int n FROM public."Tasks" WHERE id=$1', [task.id]))[0].n, 0)
 // repeated runs are no-ops
 out = await (await call(handler)).json(); assert.deepEqual(out.purge, { claimed: 0, purged: [], failed: [] })
 // logs carry ids and counts only
 assert.ok(logs.every(([, entry]) => !JSON.stringify(entry).includes(key) && !JSON.stringify(entry).includes(SECRET)))
})
