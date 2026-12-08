// Read-only check before any migration work on a remote project: compares `supabase migration list` with the
// reviewed manifest supabase/migration-status/<ref>.json. Exit 0 = every difference is known and classified (and
// `db push` must still not be used — see the manifest rules); exit 1 = an unclassified pending or remote-only entry.
// Usage: node scripts/migration-push-guard.mjs --project-ref meuzkduxttjcuiynsnaa
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

export function classify(list, manifest) {
 const local = list.filter(m => m.local && !m.remote).map(m => m.local)
 const remote = list.filter(m => m.remote && !m.local).map(m => m.remote)
 const known = manifest.local_only, mapped = new Set(Object.values(known).map(k => k.remote).filter(Boolean))
 return {
  pending_classified: local.filter(v => known[v]).map(v => ({ version: v, ...known[v] })),
  pending_unclassified: local.filter(v => !known[v]),
  remote_only_unclassified: remote.filter(v => !mapped.has(v)),
  manifest_stale: Object.keys(known).filter(v => !local.includes(v)),
 }
}

function main() {
 const i = process.argv.indexOf('--project-ref'), ref = i >= 0 ? process.argv[i + 1] : null
 if (!/^[a-z0-9]{20}$/.test(ref || '')) throw new Error('usage: --project-ref <ref>')
 const manifest = JSON.parse(readFileSync(`supabase/migration-status/${ref}.json`, 'utf8'))
 const out = execFileSync('npx', ['supabase', 'migration', 'list', `--remote=${ref}`], { stdio: ['ignore', 'pipe', 'pipe'] }).toString()
 const json = JSON.parse(out.slice(out.indexOf('{"migrations"')))
 if (json.target?.project_ref !== ref) throw new Error('the CLI listed another project — refusing')
 const r = classify(json.migrations, manifest)
 console.log(JSON.stringify({ project: ref, ...r, rules: manifest.rules }, null, 1))
 if (r.pending_unclassified.length || r.remote_only_unclassified.length) process.exitCode = 1
}
if (import.meta.url === `file://${process.argv[1]}`) try { main() } catch (e) { console.error(e.message); process.exitCode = 1 }
