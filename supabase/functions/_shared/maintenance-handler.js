// Work-module background jobs (task2.md РБ-020 trash purge, РБ-024 recurring generation). Called by the scheduler
// (pg_cron + pg_net or any external cron) with a shared secret; uses the service role only on the server.
// Never logs secrets, tokens, object contents or comment text: only ids and counts.
const BUCKET = 'tasks-private'
const enc = new TextEncoder()
function sameSecret(a, b) {
  const x = enc.encode(String(a)), y = enc.encode(String(b))
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] || 0) ^ (y[i] || 0)
  return diff === 0
}
export function maintenanceHandler({ createClient, env, log = (...a) => console.info(...a) }) {
  const headers = { 'Content-Type': 'application/json' }
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers })
  return async req => {
    if (req.method !== 'POST') return reply(405, { error: 'POST required' })
    const secret = env('TASKS_MAINTENANCE_SECRET')
    if (!secret || secret.length < 32) return reply(503, { error: 'maintenance is not configured' })
    if (!sameSecret(req.headers.get('x-maintenance-secret') || '', secret)) return reply(401, { error: 'unauthorized' })
    let body = {}
    try { body = await req.json() } catch { body = {} }
    const jobs = Array.isArray(body.jobs) && body.jobs.length ? body.jobs : ['purge', 'recurring']
    if (jobs.some(j => !['purge', 'recurring'].includes(j))) return reply(400, { error: 'unknown job' })
    const run = crypto.randomUUID()
    const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { autoRefreshToken: false, persistSession: false } })
    const result = { run }
    if (jobs.includes('purge')) result.purge = await purge(db, run, log, Number(body.limit) || 20)
    if (jobs.includes('recurring')) {
      const { data, error } = await db.rpc('tasks_maintenance_recurring_generate', { p_limit: Number(body.limit) || 500 })
      result.recurring = error ? { error: error.code || 'RPC_FAILED' } : data
      log('tasks-maintenance', { run, job: 'recurring', ...(error ? { error: error.code } : { created: data?.created, skipped: data?.skipped, templates: data?.templates }) })
    }
    const failed = result.purge?.failed?.length || result.recurring?.error
    return reply(failed ? 207 : 200, result)
  }
}
// Claim due deletion operations, remove their files through the Storage API, then let the database re-check and
// delete the rows. A failure leaves the operation claimed; the 15-minute lease makes the next run retry it.
async function purge(db, run, log, limit) {
  const out = { claimed: 0, purged: [], failed: [] }
  const { data, error } = await db.rpc('tasks_maintenance_purge_claim', { p_limit: limit })
  if (error) { log('tasks-maintenance', { run, job: 'purge', error: error.code || 'CLAIM_FAILED' }); return { ...out, failed: [{ stage: 'claim', error: error.code || 'CLAIM_FAILED' }] } }
  const operations = data?.operations || []
  out.claimed = operations.length
  for (const op of operations) {
    try {
      const files = op.files || []
      for (let i = 0; i < files.length; i += 100) {
        const { error: removeError } = await db.storage.from(BUCKET).remove(files.slice(i, i + 100))
        if (removeError) throw Object.assign(new Error('storage'), { code: 'STORAGE_REMOVE_FAILED' })
      }
      const { data: done, error: finishError } = await db.rpc('tasks_maintenance_purge_finish', { p_deletion: op.id })
      if (finishError) throw Object.assign(new Error('finish'), { code: finishError.message?.match(/[A-Z_]{6,}/)?.[0] || finishError.code || 'FINISH_FAILED' })
      out.purged.push({ id: op.id, tasks: done?.tasks ?? null, files: done?.files ?? files.length, already: Boolean(done?.already_purged) })
    } catch (e) {
      out.failed.push({ id: op.id, error: e.code || 'PURGE_FAILED' })
    }
  }
  log('tasks-maintenance', { run, job: 'purge', claimed: out.claimed, purged: out.purged.length, failed: out.failed.length })
  return out
}
