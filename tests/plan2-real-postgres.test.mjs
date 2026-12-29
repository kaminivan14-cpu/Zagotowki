import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { hasLocalPostgres, startCluster, applyMigrations } from './helpers/local-pg.mjs'

// Real PostgreSQL 18 (not PGlite): the TEST-shaped chain (TEST lacks 202610070001 and 202610100001/2, verified
// 2026-11-20 through MCP), the full Plan 2 forward + reverse sequence, and the backup tool end to end.
const TEST_SHAPE = ['202610070001', '202610100001', '202610100002']
const PG = '/opt/homebrew/opt/postgresql@18/bin'
const schemaDump = c => execFileSync(join(PG, 'pg_dump'), ['--schema-only', '--schema=public', '--schema=app_private', c.url], { env: { ...process.env, LC_ALL: 'C' }, maxBuffer: 1 << 28 }).toString()
 .split('\n').filter(l => !/^-- Dumped (from|by)|^\\(un)?restrict /.test(l)).join('\n')
const plan2 = readdirSync('supabase/rollback/plan2').filter(f => /^\d{12}_rollback\.sql$/.test(f)).sort()

test('real PostgreSQL: Plan 2 forward then complete reverse rollback restores the exact pre-Plan-2 schema', { skip: !hasLocalPostgres }, t => {
 const before = startCluster(), after = startCluster(); t.after(() => { before.stop(); after.stop() })
 applyMigrations(before, { filter: f => f < '202611190001', skip: TEST_SHAPE })
 applyMigrations(after, { skip: TEST_SHAPE })
 assert.equal(after.value(`SELECT to_regclass('public."Recurring_templates"') IS NOT NULL`), 't')
 for (const f of stage5Rollbacks()) after.sql(null, { file: join('supabase/rollback/stage5', f) }) // Stage 5 first
 for (const f of stage4Rollbacks()) after.sql(null, { file: join('supabase/rollback/stage4', f) }) // then Stage 4
 for (const f of stage3Rollbacks()) after.sql(null, { file: join('supabase/rollback/stage3', f) }) // then Stage 3
 for (const f of [...plan2].reverse()) after.sql(null, { file: join('supabase/rollback/plan2', f) })
 // every rollback that archives data left its archive table; they are the only expected difference (202612240001: the role
 // directory, the permission catalog and the department colours are always archived; 202612240008 / 202612240010: the role
 // rows of the permissions they added — tags.create, team.view / team.view.all)
 const archives = after.value(`SELECT string_agg(relname,',' ORDER BY relname) FROM pg_class WHERE relnamespace='app_private'::regnamespace AND relname LIKE 'rollback\\_%' AND relkind='r'`).split(',')
 assert.deepEqual(archives.map(x => x.slice(9, 21)).filter((v, i, a) => a.indexOf(v) === i), ['202611190001', '202611190002', '202611190003', '202611190004', '202611190006', '202611190007', '202612240001', '202612240008', '202612240010'])
 after.sql(archives.map(x => `DROP TABLE app_private.${x};`).join(' '))
 const a = schemaDump(before), b = schemaDump(after)
 assert.equal(b.length > 100000, true)
 assert.equal(b, a)
})

test('real PostgreSQL: backup tool creates, checksums, restores and verifies; tampering is detected', { skip: !hasLocalPostgres }, async t => {
 const src = startCluster(); t.after(() => src.stop())
 applyMigrations(src, { filter: f => f < '202611190001', skip: TEST_SHAPE })
 src.sql(`INSERT INTO public."Locations"(id,name,active) VALUES(1,'L',true); INSERT INTO auth.users(id,email) VALUES('30000000-0000-4000-8000-000000000001','a@example.invalid');
  INSERT INTO public."Employees"(id,name,role,location_id,active,auth_user_id) VALUES(1,'One','administrator',1,true,'30000000-0000-4000-8000-000000000001');
  INSERT INTO storage.objects(bucket_id,name,metadata) VALUES('tasks-private','u/a.png','{"size":3}'),('audit-photos','x/y/z.jpg','{"size":4}');`)
 // mock Storage API (bucket list, recursive object list with folders, download)
 const files = { 'tasks-private': { 'u/a.png': 'PNG' }, 'audit-photos': { 'x/y/z.jpg': 'JPEG' } }
 const server = createServer(async (req, res) => {
  if (req.headers.authorization !== 'Bearer service-test') { res.writeHead(401); return res.end() }
  const url = new URL(req.url, 'http://x'); let body = ''; for await (const c of req) body += c
  if (url.pathname === '/auth/v1/admin/users') return res.end('{"users":[]}')
  if (url.pathname === '/storage/v1/bucket') return res.end(JSON.stringify(Object.keys(files).map(id => ({ id, public: false }))))
  const list = url.pathname.match(/^\/storage\/v1\/object\/list\/(.+)$/)
  if (list) {
   const { prefix } = JSON.parse(body), names = Object.keys(files[list[1]]).filter(k => !prefix || k.startsWith(prefix + '/')).map(k => (prefix ? k.slice(prefix.length + 1) : k))
   const out = [...new Set(names.map(n => n.split('/')[0]))].map(n => names.includes(n) ? { name: n, id: 'x', metadata: { mimetype: 'image/png' } } : { name: n, id: null })
   return res.end(JSON.stringify(out))
  }
  const obj = url.pathname.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/)
  if (obj) return res.end(files[obj[1]][decodeURIComponent(obj[2])])
  res.writeHead(404); res.end()
 })
 await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close())
 const out = mkdtempSync(join(tmpdir(), 'zag-backup-')); t.after(() => rmSync(out, { recursive: true, force: true }))
 const env = { ...process.env, PLAN2_BACKUP_DB_ROLE: 'postgres', PLAN2_BACKUP_SELFTEST: '1', PLAN2_BACKUP_DIR: out, TEST_DB_URL: src.url, SUPABASE_URL: `http://127.0.0.1:${server.address().port}`, SUPABASE_SERVICE_ROLE_KEY: 'service-test' }
 const child = await new Promise(resolve => { const { spawn } = require_spawn(); const p = spawn('node', ['scripts/plan2-test-backup.mjs'], { env }); let o = '', e = ''; p.stdout.on('data', d => (o += d)); p.stderr.on('data', d => (e += d)); p.on('close', code => resolve({ code, o, e })) })
 assert.equal(child.code, 0, child.e + child.o)
 assert.match(child.o, /restore verification PASSED — integrity OK/)
 for (const f of ['database.dump', 'database-schema.sql', 'manifest.json', 'checksums.txt', 'restore-verification.md', 'storage/tasks-private/u/a.png', 'storage/audit-photos/x/y/z.jpg']) assert.ok(existsSync(join(out, f)), f)
 const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'))
 assert.equal(manifest.restore_verified, true); assert.equal(manifest.service_key_check.accepted_by_test_api, true); assert.equal(manifest.database.dump_role, 'postgres'); assert.equal(manifest.storage.objects, 2); assert.equal(manifest.database.row_counts['public.Employees'], 1)
 assert.ok(manifest.database.extensions.some(x => x.name === 'pgcrypto')); assert.ok(manifest.database.catalog.find(x => x.schema === 'public').policies >= 0)
 assert.ok(!readFileSync(join(out, 'manifest.json'), 'utf8').includes('service-test'), 'no secret in the manifest')
 assert.match(readFileSync(join(out, 'restore-verification.md'), 'utf8'), /row-count mismatches \| none[\s\S]*catalog mismatches \(public, app_private\) \| none[\s\S]*PASSED/)
 const verify = () => { try { return execFileSync('node', ['scripts/plan2-test-backup.mjs', '--verify', out]).toString() } catch (e) { return String(e.stdout) } }
 assert.match(verify(), /backup OK/)
 writeFileSync(join(out, 'storage/tasks-private/u/a.png'), 'TAMPERED')
 assert.match(verify(), /backup INVALID — checksum mismatch storage\/tasks-private\/u\/a\.png/)
})
function require_spawn() { return { spawn: (...a) => execSpawn(...a) } }
import { spawn as execSpawn } from 'node:child_process'
import { stage3Rollbacks, stage4Rollbacks, stage5Rollbacks } from './helpers/stage3.mjs'
