import { createClient } from 'npm:@supabase/supabase-js@2.116.0'
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts'
import { employeeAccessHandler, mailerFromEnv } from '../_shared/employee-access-handler.js'

// РБ-028. Required secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided by Supabase), INVITATION_APP_URL,
// MAIL_TRANSPORT (smtp | sink; sink = TEST mailbox in app_private.mail_outbox, refused when APP_ENV=production),
// and for smtp the owner-supplied SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM (TLS on connect, e.g. 465),
// optional SMTP_FROM_NAME (default «Zagotowki»). The subject arrives pre-encoded (RFC 2047, encodeMailSubject) because
// denomailer 1.6.0 breaks non-ASCII subjects.
const env = (name: string) => Deno.env.get(name)
const smtp = async (cfg: { host: string; port: number; user: string; password: string; from: string }, msg: { to: string; subject: string; text: string }) => {
  const client = new SMTPClient({ connection: { hostname: cfg.host, port: cfg.port, tls: true, auth: { username: cfg.user, password: cfg.password } } })
  try { await client.send({ from: cfg.from, to: msg.to, subject: msg.subject, content: msg.text }) } finally { await client.close() }
}
const db = createClient(env('SUPABASE_URL')!, env('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { autoRefreshToken: false, persistSession: false } })
Deno.serve(employeeAccessHandler({ createClient, env, mailer: mailerFromEnv(env, { db, smtp }) }))
