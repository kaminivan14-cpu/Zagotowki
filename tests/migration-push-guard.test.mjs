import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { classify } from '../scripts/migration-push-guard.mjs'

// TEST migration history interlock (D-74 follow-up): every local migration missing from TEST's history is classified,
// 202610260002 is never treated as pending work, and a new unclassified migration is reported.
const manifest = JSON.parse(await readFile('supabase/migration-status/meuzkduxttjcuiynsnaa.json', 'utf8'))
const files = (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql')).map(f => f.slice(0, 12))
// the list `supabase migration list` printed for TEST on 2026-11-21 (CLI 3.2.0), rebuilt from the repository
const listed = [...files.map(v => manifest.local_only[v] ? { local: v, remote: '' } : { local: v, remote: v }),
 ...Object.values(manifest.local_only).filter(k => k.remote).map(k => ({ local: '', remote: k.remote }))]

test('every difference between the repository and TEST history is classified', () => {
 const r = classify(listed, manifest)
 assert.deepEqual([r.pending_unclassified, r.remote_only_unclassified, r.manifest_stale], [[], [], []])
 assert.deepEqual(r.pending_classified.filter(x => x.status !== 'applied').map(x => [x.version, x.status]),
  [['202610070001', 'excluded'], ['202610100001', 'excluded'], ['202610100002', 'excluded'], ['202610260002', 'superseded-not-recorded']])
 const applied = Object.entries(manifest.local_only).filter(([, k]) => k.status === 'applied')
 assert.equal(applied.filter(([v]) => v < '202612100001').length, 14, 'one remote row per applied Plan 2 step')
 // Stage 3 (2026-12-10): every Stage 3 migration is applied to TEST under its apply-time version (one remote row each)
 assert.deepEqual(applied.filter(([v]) => v >= '202612100001').map(([v]) => v), files.filter(v => v >= '202612100001'))
 assert.equal(new Set(applied.map(([, k]) => k.remote)).size, applied.length, 'no shared remote row')
})

test('a new migration or an unknown remote row makes the guard fail', () => {
 const r = classify([...listed, { local: '209912310001', remote: '' }, { local: '', remote: '20991231000000' }], manifest)
 assert.deepEqual(r.pending_unclassified, ['209912310001'])
 assert.deepEqual(r.remote_only_unclassified, ['20991231000000'])
})

test('the manifest forbids the CLI suggestion that would re-open the dangerous migrations', () => {
 assert.ok(manifest.rules.some(r => /repair --status reverted/.test(r) && /include-all/.test(r)))
 assert.ok(manifest.rules.some(r => /202610070001/.test(r) && /202610260002/.test(r)))
})
