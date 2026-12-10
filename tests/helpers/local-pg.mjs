import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
// Disposable real PostgreSQL cluster (Homebrew postgresql@18) on a private Unix socket — used to exercise pg_dump /
// pg_restore and the migration chain on a real server. Skips when the binaries are not installed.
const BIN = '/opt/homebrew/opt/postgresql@18/bin'
export const hasLocalPostgres = existsSync(join(BIN, 'initdb'))
const run = (cmd, args, opts = {}) => execFileSync(join(BIN, cmd), args, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, env: { ...process.env, LC_ALL: 'C', LANG: 'C' }, ...opts }).toString()
export function startCluster() {
 const work = mkdtempSync(join(tmpdir(), 'zag-pg-')), data = join(work, 'data'), port = String(55000 + Math.floor(Math.random() * 900))
 run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust'])
 run('pg_ctl', ['-D', data, '-o', `-p ${port} -k ${work} -c listen_addresses=''`, '-l', join(work, 'log'), '-w', 'start'])
 const url = `postgresql://postgres@localhost:${port}/postgres?host=${encodeURIComponent(work)}`
 const sql = (text, { file } = {}) => run('psql', [url, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...(file ? ['-f', file] : ['-c', text])])
 const value = text => run('psql', [url, '-AtX', '-v', 'ON_ERROR_STOP=1', '-c', text]).trim()
 const stop = () => { try { run('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']) } catch { /* stopped */ } rmSync(work, { recursive: true, force: true }) }
 return { url, sql, value, stop, work }
}
// Supabase-like platform objects the migrations expect (roles, auth.uid(), storage tables, publication).
export const PLATFORM_SQL = `CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
 CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,email text UNIQUE,raw_app_meta_data jsonb DEFAULT '{}');
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
 CREATE PUBLICATION supabase_realtime;
 CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text,metadata jsonb,UNIQUE(bucket_id,name));
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO authenticated; GRANT SELECT,INSERT,DELETE,UPDATE ON storage.objects TO authenticated;
 CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;`
// Applies the repository migrations (optionally filtered / shaped like an environment) to a cluster.
export function applyMigrations(c, { filter = () => true, skip = [] } = {}) {
 c.sql(PLATFORM_SQL)
 for (const f of readdirSync('supabase/migrations').filter(x => x.endsWith('.sql') && filter(x) && !skip.some(s => x.startsWith(s))).sort()) {
  try { c.sql(null, { file: join('supabase/migrations', f) }) } catch (e) { throw new Error(`migration ${f}: ${String(e.stderr || e.message).split('\n').find(l => /ERROR/.test(l)) || e.message}`) }
 }
 c.sql(readFileSync('supabase/storage/audit-photo-policies.sql', 'utf8'))
}
