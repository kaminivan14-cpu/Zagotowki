import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { workDatabase } from './helpers/work-db.mjs'

// 202611210002: the daily tasks-maintenance scheduler (pg_cron → tick → pg_net → Edge Function). pg_net and Vault are
// platform extensions; here they are replaced by minimal stand-ins with the same signatures (net.http_post records the
// call, net._http_response is filled by the test as pg_net would). The real platform run is verified on TEST.
const URL_OK = 'https://meuzkduxttjcuiynsnaa.supabase.co/functions/v1/tasks-maintenance'
const SECRET = 'x'.repeat(48)
async function db({ configured = true } = {}) {
 const h = await workDatabase()
 await h.db.exec(`RESET ROLE;
  CREATE SCHEMA net; CREATE TABLE net.calls(id bigserial PRIMARY KEY,url text,body jsonb,headers jsonb,timeout_milliseconds integer);
  CREATE TABLE net._http_response(id bigint,status_code integer,content_type text,headers jsonb,content text,timed_out boolean,error_msg text,created timestamptz DEFAULT now());
  CREATE FUNCTION net.http_post(url text,body jsonb DEFAULT '{}',params jsonb DEFAULT '{}',headers jsonb DEFAULT '{}',timeout_milliseconds integer DEFAULT 5000) RETURNS bigint LANGUAGE sql
   AS $$ INSERT INTO net.calls(url,body,headers,timeout_milliseconds) VALUES(url,body,headers,timeout_milliseconds) RETURNING id $$;
  CREATE SCHEMA vault; CREATE TABLE vault.decrypted_secrets(name text PRIMARY KEY,decrypted_secret text);
  ${configured ? `INSERT INTO vault.decrypted_secrets VALUES('tasks_maintenance_url','${URL_OK}'),('tasks_maintenance_secret','${SECRET}');` : ''}`)
 h.tick = async (now, trigger = 'cron') => (await h.db.query('SELECT app_private.tasks_maintenance_tick($1,$2::timestamptz) v', [trigger, now])).rows[0].v
 h.respond = async (id, status, body = { run: 'r', purge: { claimed: 0, purged: [], failed: [] }, recurring: { created: 1 } }, extra = {}) =>
  h.db.query('INSERT INTO net._http_response(id,status_code,content,timed_out,error_msg) VALUES($1,$2,$3,$4,$5)', [id, status, body === null ? null : JSON.stringify(body), extra.timed_out ?? false, extra.error_msg ?? null])
 h.runs = async () => (await h.db.query(`SELECT local_date::text d,attempt,trigger,status,http_status,error,result FROM app_private.maintenance_runs ORDER BY id`)).rows
 h.calls = async () => (await h.db.query('SELECT count(*)::int n FROM net.calls')).rows[0].n
 return h
}
const addMinutes = (iso, m) => new Date(new Date(iso).getTime() + m * 60000).toISOString()
const warsaw = iso => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))

test('a 15-minute cron gives exactly one run per Warsaw day at 03:00 local, across both DST changes', async t => {
 const h = await db(); t.after(() => h.db.close())
 const started = []
 for (const [from, to] of [['2026-03-27T00:00:00Z', '2026-03-31T00:00:00Z'], ['2026-10-23T00:00:00Z', '2026-10-27T00:00:00Z'], ['2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z']]) {
  for (let now = from; now < to; now = addMinutes(now, 15)) {
   const r = await h.tick(now)
   if (r.state === 'requested') { started.push(warsaw(now)); await h.respond(r.request_id, 200) }
  }
 }
 // 29.03 (CET→CEST) and 25.10 (CEST→CET) included; each day once, at the first tick at or after 03:00 local
 assert.deepEqual(started, ['2026-03-27 03:00', '2026-03-28 03:00', '2026-03-29 03:00', '2026-03-30 03:00',
  '2026-10-23 03:00', '2026-10-24 03:00', '2026-10-25 03:00', '2026-10-26 03:00', '2026-12-01 03:00'])
 assert.equal(await h.calls(), 9)
 const runs = await h.runs()
 assert.ok(runs.every(r => r.status === 'succeeded' && r.attempt === 1 && r.trigger === 'cron' && r.http_status === 200))
 assert.deepEqual(runs[0].result, { run: 'r', purge: { claimed: 0, purged: [], failed: [] }, recurring: { created: 1 } })
 // the request: POST to the Vault URL, both jobs, the secret only in the request header
 const call = (await h.db.query('SELECT url,body,headers,timeout_milliseconds FROM net.calls ORDER BY id LIMIT 1')).rows[0]
 assert.deepEqual(call, { url: URL_OK, body: { jobs: ['purge', 'recurring'] }, headers: { 'Content-Type': 'application/json', 'x-maintenance-secret': SECRET }, timeout_milliseconds: 150000 })
})

test('no overlap: an open request blocks new ones; a lost answer becomes NO_RESPONSE; failures retry up to 3 times a day', async t => {
 const h = await db(); t.after(() => h.db.close())
 const day = '2026-11-21T02:00:00Z' // 03:00 CET
 const first = await h.tick(day); assert.equal(first.state, 'requested')
 assert.equal((await h.tick(addMinutes(day, 5))).state, 'in_progress')
 assert.equal((await h.tick(addMinutes(day, 5), 'manual')).state, 'in_progress', 'also a manual start waits')
 assert.equal(await h.calls(), 1)
 // a second open row is impossible even past the lock
 await assert.rejects(h.db.query(`INSERT INTO app_private.maintenance_runs(local_date,attempt,trigger,requested_at,status) VALUES('2026-11-21',9,'manual',now(),'requested')`), /maintenance_runs_one_open|duplicate key/)
 // no answer within 15 minutes: failed, then the retry waits 30 minutes
 assert.equal((await h.tick(addMinutes(day, 16))).state, 'retry_wait')
 assert.equal((await h.tick(addMinutes(day, 31))).state, 'retry_wait')
 const second = await h.tick(addMinutes(day, 46)); assert.equal(second.state, 'requested'); assert.equal(second.attempt, 2)
 await h.respond(second.request_id, 207, { run: 'r', purge: { claimed: 1, purged: [], failed: [{ id: 3, error: 'STORAGE_REMOVE_FAILED' }] } })
 assert.equal((await h.tick(addMinutes(day, 61))).state, 'retry_wait')
 const third = await h.tick(addMinutes(day, 91)); assert.equal(third.attempt, 3)
 await h.respond(third.request_id, 500, { error: 'boom' })
 assert.equal((await h.tick(addMinutes(day, 150))).state, 'attempts_exhausted')
 assert.deepEqual((await h.runs()).map(r => [r.attempt, r.status, r.http_status, r.error]), [[1, 'failed', null, 'NO_RESPONSE'], [2, 'partial', 207, null], [3, 'failed', 500, 'HTTP_500']])
 // the next Warsaw day starts again with attempt 1
 const next = await h.tick('2026-11-22T02:00:00Z'); assert.equal(next.attempt, 1); assert.equal(next.local_date, '2026-11-22')
 await h.respond(next.request_id, 0, null, { timed_out: true })
 await h.tick('2026-11-22T02:15:00Z')
 assert.deepEqual((await h.runs()).at(-1), { d: '2026-11-22', attempt: 1, trigger: 'cron', status: 'failed', http_status: 0, error: 'TIMED_OUT', result: null })
})

test('a manual start runs before 03:00 (operator verification) but never twice at once; a succeeded day is not repeated by cron', async t => {
 const h = await db(); t.after(() => h.db.close())
 const r = await h.tick('2026-11-21T09:00:00Z', 'manual'); assert.equal(r.state, 'requested')
 await h.respond(r.request_id, 200)
 assert.equal((await h.tick('2026-11-21T09:15:00Z')).state, 'done')
 assert.deepEqual((await h.runs()).map(x => [x.trigger, x.status]), [['manual', 'succeeded']])
 await assert.rejects(h.tick('2026-11-21T09:15:00Z', 'other'), /INVALID_ARGUMENTS/)
 // disabled by the operator: cron does nothing
 await h.db.query('UPDATE app_private.maintenance_settings SET enabled=false')
 assert.equal((await h.tick('2026-11-22T02:00:00Z')).state, 'disabled')
})

test('without the Vault URL / secret nothing is sent and the history says NOT_CONFIGURED; the secret is stored nowhere else', async t => {
 const h = await db({ configured: false }); t.after(() => h.db.close())
 assert.equal((await h.tick('2026-11-21T02:00:00Z')).state, 'not_configured')
 assert.equal(await h.calls(), 0)
 assert.deepEqual((await h.runs()).map(r => r.error), ['NOT_CONFIGURED'])
 // a URL of another function or host is refused as well
 await h.db.query(`INSERT INTO vault.decrypted_secrets VALUES('tasks_maintenance_url','https://example.com/functions/v1/tasks-maintenance'),('tasks_maintenance_secret','${SECRET}')`)
 assert.equal((await h.tick('2026-11-21T02:31:00Z')).state, 'not_configured')
 await h.db.query(`UPDATE vault.decrypted_secrets SET decrypted_secret='${URL_OK}' WHERE name='tasks_maintenance_url'`)
 const ok = await h.tick('2026-11-21T03:02:00Z'); assert.equal(ok.state, 'requested')
 await h.respond(ok.request_id, 200); await h.tick('2026-11-21T03:17:00Z')
 const dump = (await h.db.query(`SELECT (SELECT coalesce(string_agg(x::text,''),'') FROM app_private.maintenance_runs x)||(SELECT string_agg(x::text,'') FROM app_private.maintenance_settings x) s`)).rows[0].s
 assert.ok(!dump.includes(SECRET), 'no secret in the history or the settings')
 const operator = await readFile('supabase/upgrades/uat/tasks_maintenance_schedule.sql', 'utf8')
 assert.match(operator, /cron\.schedule\('tasks-maintenance','\*\/15 \* \* \* \*','SELECT app_private\.tasks_maintenance_tick\(\)'\)/)
})

test('clients cannot run the tick or read the scheduler tables', async t => {
 const h = await db(); t.after(() => h.db.close())
 for (const role of ['anon', 'authenticated', 'service_role']) {
  await h.db.exec(`RESET ROLE; SET ROLE ${role}`)
  for (const q of [`SELECT app_private.tasks_maintenance_tick()`, `SELECT * FROM app_private.maintenance_runs`, `SELECT * FROM app_private.maintenance_settings`])
   await assert.rejects(h.db.query(q), /permission denied/, `${role}: ${q}`)
 }
 await h.db.exec('RESET ROLE')
})

test('the secret script refuses every project except TEST and never echoes the value', async () => {
 const { targetRef, scrubSecret } = await import('../scripts/tasks-maintenance-secret.mjs')
 assert.throws(() => targetRef(['--project-ref', 'abcdefghijklmnopqrst']), /refusing/)
 assert.throws(() => targetRef([]), /refusing/)
 assert.equal(targetRef(['--project-ref', 'meuzkduxttjcuiynsnaa']), 'meuzkduxttjcuiynsnaa')
 assert.equal(scrubSecret('ERROR: near "s3cr3t-value" PGPASSWORD=abc', 's3cr3t-value'), 'ERROR: near "<secret>" PGPASSWORD=<redacted>')
 const source = await readFile('scripts/tasks-maintenance-secret.mjs', 'utf8')
 // the value travels only through the child environment and a 0600 file, never argv
 assert.ok(!/\[[^\]]*\bsecret\b[^\]]*\]/.test(source.split('\n').filter(l => /execFileSync\(/.test(l)).join('\n')), 'no secret in an argv array')
 assert.match(source, /mode: 0o600/)
})
