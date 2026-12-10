// Plan 2 backup of the TEST project ONLY (meuzkduxttjcuiynsnaa). Never production.
//
// Create:  TEST_DB_URL='postgresql://postgres.meuzkduxttjcuiynsnaa:<password>@<session-pooler-host>:5432/postgres' \
//          SUPABASE_URL='https://meuzkduxttjcuiynsnaa.supabase.co' SUPABASE_SERVICE_ROLE_KEY='<TEST service_role key>' \
//          node scripts/plan2-test-backup.mjs
// Verify:  node scripts/plan2-test-backup.mjs --verify backups/test/plan2/<YYYYMMDD-HHMMSS-UTC>
//
// Output (git-ignored): backups/test/plan2/<YYYYMMDD-HHMMSS-UTC>/
//   database.dump            pg_dump custom format, every schema (data + schema + functions + triggers + RLS + grants)
//   database-schema.sql      pg_dump --schema-only (plain SQL, readable diff base)
//   storage/<bucket>/<path>  every Storage object downloaded through the Storage API
//   manifest.json            target, versions, extensions, migration history, row counts, catalog, storage list
//   checksums.txt            SHA-256 of every file above (sha256sum format)
//   restore-verification.md  restore of the application schemas into a disposable local PostgreSQL cluster +
//                            catalog / row-count comparison with the source
// Never prints or stores credentials. Requires PostgreSQL client + server binaries (pg_dump, pg_restore, psql, initdb,
// pg_ctl, postgres) of a version >= the server (Homebrew postgresql@18 is used when present).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { tmpdir } from 'node:os'

export const TEST_REF = 'meuzkduxttjcuiynsnaa'
export const PROD_REF = 'ssheqxdgsmndiutthxvd'
export const APP_SCHEMAS = ['public', 'app_private', 'auth', 'storage']
// The target is accepted only if BOTH the database URL and the API URL name the TEST project and nothing names PROD.
// Self-test mode (PLAN2_BACKUP_SELFTEST=1) accepts only a local database and a local mock API, used by the test suite.
export function verifyTarget(dbUrl, apiUrl, { selfTest = false } = {}) {
 if (!dbUrl || !apiUrl) throw new Error('TEST_DB_URL and SUPABASE_URL are required')
 if (`${dbUrl} ${apiUrl}`.includes(PROD_REF)) throw new Error('PRODUCTION reference detected — refusing')
 let db, api
 try { db = new URL(dbUrl); api = new URL(apiUrl) } catch { throw new Error('invalid URL') }
 if (selfTest) {
  if (!['localhost', '127.0.0.1'].includes(db.hostname) || api.hostname !== '127.0.0.1') throw new Error('self-test accepts only local targets')
  return { ref: 'local-self-test', dbHost: db.hostname }
 }
 if (api.protocol !== 'https:' || api.hostname !== `${TEST_REF}.supabase.co`) throw new Error('SUPABASE_URL is not the TEST project')
 const dbNamesTest = db.hostname === `db.${TEST_REF}.supabase.co` || decodeURIComponent(db.username) === `postgres.${TEST_REF}`
 if (!dbNamesTest) throw new Error('TEST_DB_URL does not name the TEST project (host db.<ref>.supabase.co or user postgres.<ref>)')
 return { ref: TEST_REF, dbHost: db.hostname }
}
// The service key must be TEST's service key: a legacy JWT key must carry ref=TEST and role=service_role; every key
// (also opaque sb_secret_… keys) must then be accepted by a service-role-only endpoint of the verified TEST API URL.
export function serviceKeyClaims(key, { selfTest = false } = {}) {
 if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY (TEST) is required for the Storage backup')
 if (key.startsWith('sb_publishable_')) throw new Error('SUPABASE_SERVICE_ROLE_KEY is a publishable key, not a service key')
 if (/^eyJ[\w-]*\.[\w-]+\.[\w-]*$/.test(key)) {
  let claims
  try { claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')) } catch { throw new Error('SUPABASE_SERVICE_ROLE_KEY is not a readable JWT') }
  if (claims.ref === PROD_REF) throw new Error('PRODUCTION service key detected — refusing')
  if (claims.role !== 'service_role') throw new Error(`SUPABASE_SERVICE_ROLE_KEY has role ${claims.role}, not service_role`)
  if (!selfTest && claims.ref !== TEST_REF) throw new Error('SUPABASE_SERVICE_ROLE_KEY does not belong to the TEST project')
  return { kind: 'jwt', ref: claims.ref }
 }
 if (key.startsWith('sb_secret_') || selfTest) return { kind: 'opaque', ref: null }
 throw new Error('SUPABASE_SERVICE_ROLE_KEY has an unknown format')
}
export async function verifyServiceKey(apiUrl, key, opts = {}) {
 const claims = serviceKeyClaims(key, opts)
 const res = await fetch(`${apiUrl}/auth/v1/admin/users?page=1&per_page=1`, { headers: { authorization: `Bearer ${key}`, apikey: key } })
 await res.arrayBuffer() // body discarded: only the status matters
 if (res.status !== 200) throw new Error(`the TEST API did not accept SUPABASE_SERVICE_ROLE_KEY as a service key (HTTP ${res.status})`)
 return claims
}
// Optional role to switch to on the source (e.g. the Supabase CLI's temporary `cli_login_postgres` login, which may
// SET ROLE postgres without inheriting it — exactly how `supabase db dump` reads every table). Identifier only.
export function sourceRole(value = process.env.PLAN2_BACKUP_DB_ROLE) {
 if (!value) return null
 if (!/^[a-z_][a-z0-9_]{0,62}$/.test(value)) throw new Error('PLAN2_BACKUP_DB_ROLE must be a plain role name')
 return value
}
export const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15) + '-UTC'
const sha = buf => createHash('sha256').update(buf).digest('hex')
const bin = n => (existsSync(`/opt/homebrew/opt/postgresql@18/bin/${n}`) ? `/opt/homebrew/opt/postgresql@18/bin/${n}` : n)
// Credentials never appear in an error message: connection-string passwords and PGPASSWORD values are scrubbed, and the
// failing command line is never echoed (only the first ERROR line of its stderr).
export const redact = text => String(text).replace(/(postgres(?:ql)?:\/\/[^:/@\s]+:)[^@\s]+@/g, '$1<redacted>@').replace(/PGPASSWORD=\S+/g, 'PGPASSWORD=<redacted>')
const run = (cmd, args, opts = {}) => {
 try { return execFileSync(bin(cmd), args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 30, env: { ...process.env, LC_ALL: 'C', LANG: 'C' }, ...opts }) }
 catch (e) {
  const detail = String(e.stderr || '').split('\n').find(l => /ERROR|FATAL|error:/i.test(l)) || e.code || 'failed'
  const err = new Error(redact(`${cmd} failed: ${detail.trim()}`)); err.stderr = redact(e.stderr || ''); throw err
 }
}
// Password out of argv (not visible in ps output or errors): it travels in PGPASSWORD to psql / pg_dump only.
export function connectionWithoutPassword(url) {
 const u = new URL(url)
 if (!u.password) return { url, password: null }
 const password = decodeURIComponent(u.password); u.password = ''
 return { url: u.toString(), password }
}
const psqlJson = (url, sql, role = null) => JSON.parse(run('psql', [url, '-AtX', '-v', 'ON_ERROR_STOP=1', ...(role ? ['-c', `SET ROLE "${role}"`] : []), '-c', 'SET default_transaction_read_only=on; SET search_path=pg_catalog;', '-c', `SELECT coalesce(jsonb_agg(x),'[]') FROM (${sql}) x`]).toString().trim().split('\n').at(-1))

// Row counts of every base table of the application schemas, and a catalog fingerprint per schema.
const ROWS_SQL = `SELECT table_schema||'.'||table_name AS t,(xpath('/row/c/text()',query_to_xml(format('SELECT count(*) AS c FROM %I.%I',table_schema,table_name),false,true,'')))[1]::text::bigint AS n FROM information_schema.tables WHERE table_schema IN ('public','app_private') AND table_type='BASE TABLE'`
const CATALOG_SQL = `SELECT n.nspname AS schema,
 (SELECT count(*) FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind IN ('r','p')) AS tables,
 (SELECT count(*) FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind IN ('v','m')) AS views,
 (SELECT count(*) FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind='S') AS sequences,
 (SELECT count(*) FROM pg_class c WHERE c.relnamespace=n.oid AND c.relkind='i') AS indexes,
 (SELECT count(*) FROM pg_proc p WHERE p.pronamespace=n.oid) AS functions,
 (SELECT md5(coalesce(string_agg(md5(pg_get_functiondef(p.oid)),'' ORDER BY p.oid::regprocedure::text COLLATE "C"),'')) FROM pg_proc p WHERE p.pronamespace=n.oid AND p.prokind IN ('f','p')) AS function_bodies,
 (SELECT count(*) FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid WHERE c.relnamespace=n.oid AND NOT g.tgisinternal) AS triggers,
 (SELECT count(*) FROM pg_constraint k WHERE k.connamespace=n.oid AND k.contype<>'n') AS constraints, -- PG 18 stores NOT NULL as constraints, PG 17 does not
 (SELECT count(*) FROM pg_policies p WHERE p.schemaname=n.nspname) AS policies,
 (SELECT count(*) FROM pg_class c WHERE c.relnamespace=n.oid AND c.relrowsecurity) AS rls_tables
 FROM pg_namespace n WHERE n.nspname IN ('public','app_private')`
const rowMap = rows => Object.fromEntries(rows.map(r => [r.t, Number(r.n)]))

async function storageBackup(apiUrl, key, dir) {
 const h = { authorization: `Bearer ${key}`, apikey: key }
 const get = async (path, init) => { const res = await fetch(`${apiUrl}${path}`, { ...init, headers: { ...h, ...(init?.headers || {}) } }); if (!res.ok) throw new Error(`Storage API ${res.status} on ${path.split('?')[0]}`); return res }
 const buckets = await (await get('/storage/v1/bucket')).json()
 const objects = []
 for (const b of buckets) {
  const walk = async prefix => {
   for (let offset = 0; ; offset += 1000) {
    const page = await (await get(`/storage/v1/object/list/${b.id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefix, limit: 1000, offset }) })).json()
    for (const o of page) {
     const path = prefix ? `${prefix}/${o.name}` : o.name
     if (o.id === null || o.id === undefined) await walk(path) // folder
     else {
      const buf = Buffer.from(await (await get(`/storage/v1/object/${b.id}/${path.split('/').map(encodeURIComponent).join('/')}`)).arrayBuffer()), file = join(dir, 'storage', b.id, path)
      mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, buf)
      objects.push({ bucket: b.id, path, bytes: buf.length, sha256: sha(buf), mimetype: o.metadata?.mimetype || null })
     }
    }
    if (page.length < 1000) break
   }
  }
  await walk('')
 }
 return { buckets: buckets.map(b => ({ id: b.id, public: b.public, file_size_limit: b.file_size_limit ?? null, allowed_mime_types: b.allowed_mime_types ?? null })), objects }
}

// Restores the application schemas into a disposable local cluster and compares catalog and row counts.
function restoreCheck(dumpFile, source) {
 const work = mkdtempSync(join(tmpdir(), 'plan2-restore-')), data = join(work, 'data'), port = String(54000 + Math.floor(Math.random() * 900))
 const lines = [], warnings = []
 try {
  run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust'])
  run('pg_ctl', ['-D', data, '-o', `-p ${port} -k ${work} -c listen_addresses=''`, '-l', join(work, 'log'), '-w', 'start'])
  const local = `postgresql://postgres@localhost:${port}/postgres?host=${encodeURIComponent(work)}`
  // Supabase roles and schemas the application objects reference; owners and grants are skipped (--no-owner --no-acl)
  const roles = ['anon', 'authenticated', 'service_role', 'supabase_admin', 'authenticator', 'supabase_auth_admin', 'supabase_storage_admin']
  run('psql', [local, '-X', '-v', 'ON_ERROR_STOP=1', '-c', roles.map(r => `CREATE ROLE ${r};`).join(' '), '-c', 'CREATE PUBLICATION supabase_realtime; CREATE SCHEMA IF NOT EXISTS auth; CREATE SCHEMA IF NOT EXISTS storage; CREATE SCHEMA IF NOT EXISTS app_private; CREATE SCHEMA IF NOT EXISTS extensions; CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions; CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;'])
  // one run with all application schemas, so pg_restore keeps the dump's cross-schema dependency order
  try { run('pg_restore', ['--no-owner', '--no-acl', ...APP_SCHEMAS.flatMap(x => ['--schema', x]), '-d', local, dumpFile]) }
  catch (e) { warnings.push(...String(e.stderr).split('\n').filter(l => /error/i.test(l)).slice(0, 20).map(l => l.replace(/\s+/g, ' ').slice(0, 200))) }
  const restored = { rows: rowMap(psqlJson(local, ROWS_SQL)), catalog: psqlJson(local, CATALOG_SQL) }
  const rowDiff = Object.keys(source.rows).filter(k => restored.rows[k] !== source.rows[k])
  const catDiff = source.catalog.flatMap(s => { const r = restored.catalog.find(x => x.schema === s.schema) || {}; return Object.keys(s).filter(k => k !== 'schema' && String(r[k]) !== String(s[k])).map(k => `${s.schema}.${k}: source=${s[k]} restored=${r[k]}`) })
  lines.push(`| check | result |`, `|---|---|`, `| tables compared | ${Object.keys(source.rows).length} |`, `| row-count mismatches | ${rowDiff.length ? rowDiff.map(k => `${k} ${source.rows[k]}→${restored.rows[k]}`).join(', ') : 'none'} |`, `| catalog mismatches (public, app_private) | ${catDiff.length ? catDiff.join('; ') : 'none'} |`)
  return { ok: rowDiff.length === 0 && catDiff.length === 0, lines, warnings, restored }
 } finally {
  try { run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']) } catch { /* already stopped */ }
  rmSync(work, { recursive: true, force: true })
 }
}

const allFiles = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? allFiles(p) : [p] })
export function writeChecksums(dir) {
 const files = allFiles(dir).filter(f => !f.endsWith('checksums.txt')).sort()
 writeFileSync(join(dir, 'checksums.txt'), files.map(f => `${sha(readFileSync(f))}  ${relative(dir, f)}`).join('\n') + '\n')
 return files.length
}
// --verify: every listed file exists and matches; the manifest names the TEST project and a passed restore.
export function verifyBackup(dir) {
 const problems = []
 const sums = readFileSync(join(dir, 'checksums.txt'), 'utf8').trim().split('\n').map(l => l.split(/\s{2}/))
 for (const [h, f] of sums) if (!existsSync(join(dir, f))) problems.push(`missing ${f}`); else if (sha(readFileSync(join(dir, f))) !== h) problems.push(`checksum mismatch ${f}`)
 const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
 if (![TEST_REF, 'local-self-test'].includes(manifest.project_ref)) problems.push('manifest does not name the TEST project')
 if (!manifest.restore_verified) problems.push('restore verification did not pass')
 for (const o of manifest.storage.files) if (!sums.some(([h, f]) => f === join('storage', o.bucket, o.path) && h === o.sha256)) problems.push(`storage object not covered: ${o.bucket}/${o.path}`)
 if (!run('pg_restore', ['--list', join(dir, 'database.dump')]).toString().includes('TABLE DATA')) problems.push('database.dump has no table data')
 return { ok: problems.length === 0, files: sums.length, problems }
}

async function create() {
 const selfTest = process.env.PLAN2_BACKUP_SELFTEST === '1'
 const target = verifyTarget(process.env.TEST_DB_URL, process.env.SUPABASE_URL, { selfTest })
 const keyCheck = await verifyServiceKey(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { selfTest })
 const ts = stamp(), dir = selfTest ? process.env.PLAN2_BACKUP_DIR : join('backups', 'test', 'plan2', ts)
 if (!dir) throw new Error('PLAN2_BACKUP_DIR is required in self-test mode')
 mkdirSync(join(dir, 'storage'), { recursive: true })
 const conn = connectionWithoutPassword(process.env.TEST_DB_URL), url = conn.url, dump = join(dir, 'database.dump')
 if (conn.password) process.env.PGPASSWORD = conn.password
 const role = sourceRole(), roleArgs = role ? ['--role', role] : []
 run('pg_dump', ['--format=custom', '--no-password', ...roleArgs, '--file', dump, url])
 run('pg_dump', ['--schema-only', '--no-password', ...roleArgs, '--file', join(dir, 'database-schema.sql'), url])
 const toc = run('pg_restore', ['--list', dump]).toString()
 const source = { rows: rowMap(psqlJson(url, ROWS_SQL, role)), catalog: psqlJson(url, CATALOG_SQL, role) }
 const server = psqlJson(url, `SELECT current_setting('server_version') v, current_database() d`, role)[0]
 const extensions = psqlJson(url, `SELECT extname AS name, extversion AS version, extnamespace::regnamespace::text AS schema FROM pg_extension ORDER BY 1`, role)
 const hasHistory = psqlJson(url, "SELECT to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS present", role)[0].present === true
 const history = hasHistory ? psqlJson(url, 'SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version', role) : null
 const storage = await storageBackup(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, dir)
 const restore = restoreCheck(dump, source)
 const manifest = { project_ref: target.ref, service_key_check: { format: keyCheck.kind, jwt_ref: keyCheck.ref, accepted_by_test_api: true }, environment: selfTest ? 'SELF-TEST (local)' : 'TEST', created_at: new Date().toISOString(), directory: dir,
  tools: { pg_dump: run('pg_dump', ['--version']).toString().trim(), pg_restore: run('pg_restore', ['--version']).toString().trim(), server_version: server.v, database: server.d },
  database: { file: 'database.dump', format: 'custom', dump_role: role, schema_file: 'database-schema.sql', bytes: statSync(dump).size, sha256: sha(readFileSync(dump)), toc_entries: toc.split('\n').filter(l => /^\d+;/.test(l)).length, extensions, migration_history: history, row_counts: source.rows, catalog: source.catalog },
  storage: { buckets: storage.buckets, objects: storage.objects.length, bytes: storage.objects.reduce((s, o) => s + o.bytes, 0), files: storage.objects },
  coverage: ['database.dump: every schema of the database (application, auth, storage metadata, supabase_migrations, extensions schema), data, functions, triggers, constraints, indexes, sequences, views, RLS policies and grants', 'storage/: bytes of every object of every bucket, with SHA-256 per object'],
  not_covered: ['Supabase project settings (Auth providers, SMTP, rate limits), Edge Function secrets and cron/pg_net schedules — record them in the dashboard', 'Edge Function code — kept in this repository', 'Supabase-managed roles and their passwords'],
  restore_verified: restore.ok, restore_warnings: restore.warnings }
 writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 1))
 writeFileSync(join(dir, 'restore-verification.md'), `# Restore verification ${ts}\n\nTarget: ${target.ref} (${manifest.environment}). Archive integrity: \`pg_restore --list\` read ${manifest.database.toc_entries} entries.\nRestored schemas auth, storage, app_private, public with \`--no-owner --no-acl\` into a disposable local cluster (${run('postgres', ['--version']).toString().trim()}), then compared with the source (read-only queries).\n\n${restore.lines.join('\n')}\n\nWarnings: ${restore.warnings.length ? restore.warnings.join('; ') : 'none'}\n\nStorage: ${manifest.storage.objects} objects, ${manifest.storage.bytes} bytes; SHA-256 per object in manifest.json and checksums.txt.\n\nResult: ${restore.ok ? 'PASSED' : 'FAILED — do not run migrations'}\n`)
 const n = writeChecksums(dir)
 const check = verifyBackup(dir)
 console.log(`backup written to ${dir} — ${n} files checksummed — restore verification ${restore.ok ? 'PASSED' : 'FAILED'} — integrity ${check.ok ? 'OK' : 'FAILED: ' + check.problems.join(', ')}`)
 if (!restore.ok || !check.ok) process.exitCode = 2
}

async function main() {
 const i = process.argv.indexOf('--verify')
 if (i > 0) {
  const r = verifyBackup(process.argv[i + 1])
  console.log(r.ok ? `backup OK — ${r.files} files verified` : `backup INVALID — ${r.problems.join('; ')}`)
  if (!r.ok) process.exitCode = 2
  return
 }
 await create()
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(`backup refused/failed: ${redact(e.message)}`); process.exitCode = 1 })
