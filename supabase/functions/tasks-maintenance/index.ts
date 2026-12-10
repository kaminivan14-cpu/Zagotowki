import { createClient } from 'npm:@supabase/supabase-js@2.116.0'
import { maintenanceHandler } from '../_shared/maintenance-handler.js'

// Scheduled Work-module jobs (trash purge РБ-020, recurring generation РБ-024). Deploy with JWT verification
// disabled for this function only; it authenticates the scheduler with TASKS_MAINTENANCE_SECRET instead.
Deno.serve(maintenanceHandler({ createClient, env: (name: string) => Deno.env.get(name) }))
