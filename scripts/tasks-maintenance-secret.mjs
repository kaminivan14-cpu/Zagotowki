// Sets the shared secret of the tasks-maintenance scheduler (migration 202611210002) on the TEST project ONLY
// (meuzkduxttjcuiynsnaa). Never production. A new random secret is generated in memory and written to
//   * Supabase Vault: tasks_maintenance_secret (+ tasks_maintenance_url), read by app_private.tasks_maintenance_tick()
//   * the Edge Function secret TASKS_MAINTENANCE_SECRET, checked by supabase/functions/tasks-maintenance
// The value is never printed, never put in argv, a file name, a log or a table outside Vault: it reaches psql through an
// environment variable (\getenv) and the Supabase CLI through a 0600 env file in a private temporary directory that is
// deleted afterwards. The script proves both copies are equal by comparing SHA-256 digests (the CLI lists digests only).
// Requires: logged-in Supabase CLI (npx supabase login), psql. Usage:
//   node scripts/tasks-maintenance-secret.mjs --project-ref meuzkduxttjcuiynsnaa
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { TEST_REF } from './plan2-test-backup.mjs'

export function targetRef(argv) {
 const i = argv.indexOf('--project-ref'); const ref = i >= 0 ? argv[i + 1] : null
 if (ref !== TEST_REF) throw new Error(`refusing: --project-ref must be the TEST project ${TEST_REF}`)
 return ref
}
export const scrubSecret = (text, secret) => String(text).split(secret).join('<secret>').replace(/PGPASSWORD=\S+/g, 'PGPASSWORD=<redacted>')

const VAULT_SQL = `\\getenv maint_secret TASKS_MAINT_SECRET
\\getenv maint_url TASKS_MAINT_URL
SET ROLE postgres;
BEGIN;
SELECT vault.create_secret(:'maint_secret','tasks_maintenance_secret','tasks-maintenance shared secret (202611210002)') WHERE NOT EXISTS(SELECT FROM vault.secrets WHERE name='tasks_maintenance_secret');
SELECT vault.update_secret(id,:'maint_secret') FROM vault.secrets WHERE name='tasks_maintenance_secret';
SELECT vault.create_secret(:'maint_url','tasks_maintenance_url','tasks-maintenance Edge Function URL (202611210002)') WHERE NOT EXISTS(SELECT FROM vault.secrets WHERE name='tasks_maintenance_url');
SELECT vault.update_secret(id,:'maint_url') FROM vault.secrets WHERE name='tasks_maintenance_url';
COMMIT;
SELECT encode(extensions.digest(decrypted_secret,'sha256'),'hex') FROM vault.decrypted_secrets WHERE name='tasks_maintenance_secret';
`

async function main() {
 const ref = targetRef(process.argv.slice(2))
 const cwd = process.cwd(), psqlBin = existsSync('/opt/homebrew/opt/postgresql@18/bin/psql') ? '/opt/homebrew/opt/postgresql@18/bin/psql' : 'psql'
 const secret = randomBytes(48).toString('base64url'), digest = createHash('sha256').update(secret).digest('hex')
 const url = `https://${ref}.supabase.co/functions/v1/tasks-maintenance`
 // temporary CLI database login of the verified project (short-lived role; password only in the child environment)
 const dump = execFileSync('npx', ['supabase', 'db', 'dump', '--dry-run', `--remote=${ref}`], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
 const login = Object.fromEntries([...dump.matchAll(/^export (PG[A-Z]+)="?([^"\n]*)"?$/gm)].map(m => [m[1], m[2]]))
 if (login.PGHOST !== `db.${ref}.supabase.co`) throw new Error('the CLI login does not point at the TEST database host — refusing')
 let vaultDigest
 try {
  vaultDigest = execFileSync(psqlBin, ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], {
   input: VAULT_SQL, stdio: ['pipe', 'pipe', 'pipe'],
   env: { ...process.env, ...login, PGSSLMODE: 'require', TASKS_MAINT_SECRET: secret, TASKS_MAINT_URL: url },
  }).toString().trim().split('\n').at(-1)
 } catch (e) { throw new Error(scrubSecret(`vault update failed: ${String(e.stderr || '').split('\n').find(l => /ERROR|FATAL/.test(l)) || 'psql failed'}`, secret)) }
 const dir = mkdtempSync(join(tmpdir(), 'maint-')), envFile = join(dir, 'secret.env')
 try {
  writeFileSync(envFile, `TASKS_MAINTENANCE_SECRET=${secret}\n`, { mode: 0o600 })
  execFileSync('npx', ['supabase', 'secrets', 'set', `--remote=${ref}`, '--env-file', envFile, '--yes'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
 } catch (e) { throw new Error(scrubSecret(`edge secret update failed: ${String(e.stderr || e.message).split('\n')[0]}`, secret)) }
 finally { rmSync(dir, { recursive: true, force: true }) }
 const listed = JSON.parse(execFileSync('npx', ['supabase', 'secrets', 'list', `--remote=${ref}`, '-o', 'json'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString())
 const edgeDigest = listed.find(s => s.name === 'TASKS_MAINTENANCE_SECRET')?.value
 console.log(JSON.stringify({ project: ref, vault_url: url, vault_secret_matches: vaultDigest === digest, edge_secret_matches: edgeDigest === digest, secret_length: secret.length }))
 if (vaultDigest !== digest || edgeDigest !== digest) process.exitCode = 1
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e.message); process.exitCode = 1 })
