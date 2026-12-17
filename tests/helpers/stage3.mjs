// Stage 3 (РБ-032): a task is completed by walking the status sequence To do → In progress → Review → Done through the
// `status` command (the former one-click `mark_completed` may not skip steps any more). A step equal to the current
// status is a no-op on the server, so a task already in progress or in review continues from where it is.
export async function completeTask(cmd, id, version) {
 let t = await cmd('status', { task_id: id, version, status: 'in_progress' })
 if (t.status === 'in_progress') t = await cmd('status', { task_id: id, version: t.version, status: 'review' })
 return cmd('status', { task_id: id, version: t.version, status: 'completed' })
}
import { readdirSync, readFileSync } from 'node:fs'
// Stage 3 rollback files, newest first (supabase/rollback/stage3/<id>_rollback.sql). Chains that roll back Plan 2 on the
// full migration chain undo Stage 3 first, exactly as the rollback README prescribes (newest first).
export const STAGE3_FIRST = '202612100001'
// Stage 4 (monthly sprints) sits on top of Stage 3: every chain that undoes Stage 3 undoes Stage 4 first.
export const STAGE4_FIRST = '202612160001'
export const stage3Rollbacks = () => readdirSync('supabase/rollback/stage3').filter(f => /^\d{12}_rollback\.sql$/.test(f)).sort().reverse()
export const rollbackSql = f => readFileSync(`supabase/rollback/stage3/${f}`, 'utf8')
export const stage4Rollbacks = () => readdirSync('supabase/rollback/stage4').filter(f => /^\d{12}_rollback\.sql$/.test(f)).sort().reverse()
export const rollbackStage4Sql = f => readFileSync(`supabase/rollback/stage4/${f}`, 'utf8')
export async function rollbackStage4(db) { for (const f of stage4Rollbacks()) await db.exec(rollbackStage4Sql(f)) }
export async function rollbackStage3(db) { await rollbackStage4(db); for (const f of stage3Rollbacks()) await db.exec(rollbackSql(f)) }
