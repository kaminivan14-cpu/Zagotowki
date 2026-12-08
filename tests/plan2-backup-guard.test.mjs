import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { verifyTarget, stamp, TEST_REF, PROD_REF, serviceKeyClaims } from '../scripts/plan2-test-backup.mjs'

// The backup tool accepts only the TEST project; anything ambiguous or production is refused before any connection.
test('backup target guard', () => {
 const api = `https://${TEST_REF}.supabase.co`
 assert.equal(verifyTarget(`postgresql://postgres:x@db.${TEST_REF}.supabase.co:5432/postgres`, api).ref, TEST_REF)
 assert.equal(verifyTarget(`postgresql://postgres.${TEST_REF}:x@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`, api).ref, TEST_REF)
 assert.throws(() => verifyTarget('postgresql://postgres:x@db.ssheqxdgsmndiutthxvd.supabase.co:5432/postgres', api), /PRODUCTION/)
 assert.throws(() => verifyTarget(`postgresql://postgres.${TEST_REF}:x@h/postgres`, 'https://ssheqxdgsmndiutthxvd.supabase.co'), /PRODUCTION/)
 assert.throws(() => verifyTarget('postgresql://postgres:x@localhost:5432/postgres', api), /does not name the TEST project/)
 assert.throws(() => verifyTarget(`postgresql://postgres:x@db.${TEST_REF}.supabase.co/postgres`, 'https://other.supabase.co'), /not the TEST project/)
 assert.throws(() => verifyTarget('', api), /required/)
 assert.match(stamp(new Date('2026-11-19T21:05:09Z')), /^20261119-210509-UTC$/)
})
test('without credentials the tool refuses and writes nothing', () => {
 let out = ''
 try { execFileSync('node', ['scripts/plan2-test-backup.mjs'], { env: { PATH: process.env.PATH }, stdio: 'pipe' }) } catch (e) { out = String(e.stderr) }
 assert.match(out, /backup refused\/failed: TEST_DB_URL and SUPABASE_URL are required/)
})
test('service key guard: only the TEST service_role key is accepted', () => {
 const jwt = claims => ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'sig'].join('.')
 assert.deepEqual(serviceKeyClaims(jwt({ ref: TEST_REF, role: 'service_role' })), { kind: 'jwt', ref: TEST_REF })
 assert.throws(() => serviceKeyClaims(jwt({ ref: PROD_REF, role: 'service_role' })), /PRODUCTION/)
 assert.throws(() => serviceKeyClaims(jwt({ ref: 'otherprojectref00000', role: 'service_role' })), /does not belong to the TEST project/)
 assert.throws(() => serviceKeyClaims(jwt({ ref: TEST_REF, role: 'anon' })), /role anon, not service_role/)
 assert.throws(() => serviceKeyClaims('sb_publishable_abc'), /publishable key/)
 assert.throws(() => serviceKeyClaims('random-value'), /unknown format/)
 assert.throws(() => serviceKeyClaims(''), /required/)
 assert.deepEqual(serviceKeyClaims('sb_secret_abc'), { kind: 'opaque', ref: null }) // then proven by the TEST API call
})
test('service key not accepted by the API → refused before anything is dumped', async t => {
 const { createServer } = await import('node:http')
 const server = createServer((req, res) => { res.writeHead(req.headers.authorization === 'Bearer good' ? 200 : 401); res.end('{}') })
 await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close())
 const { verifyServiceKey } = await import('../scripts/plan2-test-backup.mjs'), api = `http://127.0.0.1:${server.address().port}`
 assert.deepEqual(await verifyServiceKey(api, 'good', { selfTest: true }), { kind: 'opaque', ref: null })
 await assert.rejects(verifyServiceKey(api, 'wrong', { selfTest: true }), /did not accept SUPABASE_SERVICE_ROLE_KEY as a service key \(HTTP 401\)/)
})
test('source role option accepts only a plain role name', async () => {
 const { sourceRole } = await import('../scripts/plan2-test-backup.mjs')
 assert.equal(sourceRole(''), null); assert.equal(sourceRole('postgres'), 'postgres')
 assert.throws(() => sourceRole('postgres"; DROP'), /plain role name/); assert.throws(() => sourceRole('Postgres'), /plain role name/)
})
test('credentials never reach argv or error messages', async () => {
 const { redact, connectionWithoutPassword } = await import('../scripts/plan2-test-backup.mjs')
 const url = 'postgresql://cli_login_postgres:S3cr%40t-pass@db.meuzkduxttjcuiynsnaa.supabase.co:5432/postgres?sslmode=require'
 const c = connectionWithoutPassword(url)
 assert.equal(c.password, 'S3cr@t-pass'); assert.ok(!c.url.includes('S3cr')); assert.match(c.url, /^postgresql:\/\/cli_login_postgres@db\.meuzkduxttjcuiynsnaa/)
 assert.ok(!redact(`psql ${url} failed`).includes('S3cr')); assert.ok(!redact('PGPASSWORD=abc123 psql').includes('abc123'))
})
