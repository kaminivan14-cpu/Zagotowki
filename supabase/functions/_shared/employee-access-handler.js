// employee-access Edge Function (task2.md РБ-028; У-017, У-018; П-5: e-mail + password only).
//   invite / resend   (administrator session)  → 72-hour single-use link; only its SHA-256 hash is stored
//   accept_check      (public, token)          → is the link usable (no e-mail disclosure for unusable links)
//   accept            (public, token+password) → sets the password on the employee's Auth account, consumes the link
//   revoke / restore  (administrator session)  → bans / unbans the Auth user of a deactivated / reactivated employee
// Mail goes through the injected `mailer` (SMTP from owner-supplied settings, or the TEST sink). Never logs tokens,
// links, passwords or message bodies.
const enc = new TextEncoder();
const b64url = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
async function sha256Hex(text) {
  const d = new Uint8Array(
    await crypto.subtle.digest("SHA-256", enc.encode(text)),
  );
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const codeOf = (error) =>
  String(error?.message || "").match(/[A-Z][A-Z_]{4,}/)?.[0] || "RPC_FAILED";
const status = {
  TASKS_DENIED: 403,
  EMAIL_TAKEN: 409,
  EMPLOYEE_ALREADY_ACTIVE: 409,
  EMPLOYEE_DEACTIVATED: 409,
  INVALID_EMAIL: 400,
  INVALID_EMPLOYEE: 404,
  INVITATION_USED: 410,
  INVITATION_EXPIRED: 410,
  INVITATION_REVOKED: 410,
  INVITATION_INVALID: 410,
  INVITATION_EMAIL_MISMATCH: 409,
  EMPLOYEE_ACTIVE: 409,
};
export const passwordProblem = (p) =>
  typeof p !== "string" ||
  p.length < 10 ||
  p.length > 72 ||
  !/[A-Za-zА-Яа-яЇїІіЄєҐґ]/.test(p) ||
  !/\d/.test(p)
    ? "WEAK_PASSWORD"
    : "";

export function employeeAccessHandler({
  createClient,
  env,
  mailer,
  log = (...a) => console.info(...a),
}) {
  const appUrl = env("INVITATION_APP_URL") || env("APP_URL");
  let origin = "";
  try {
    const u = new URL(appUrl);
    if (u.protocol === "https:" && u.pathname === "/" && !u.search && !u.hash)
      origin = u.origin;
  } catch {
    /* fails closed */
  }
  // ADDITIONAL_APP_ORIGINS (optional, comma-separated): further app origins allowed to call this function, e.g. the
  // owner's local dev server on TEST. https anywhere; plain http only for localhost / 127.0.0.1 and never when
  // APP_ENV=production. Anything malformed is ignored (fails closed).
  const production = (env("APP_ENV") || "").toLowerCase() === "production";
  const allowed = new Set(
    [
      origin,
      ...String(env("ADDITIONAL_APP_ORIGINS") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
          try {
            const u = new URL(s);
            if (
              u.pathname !== "/" ||
              u.search ||
              u.hash ||
              u.username ||
              u.password
            )
              return "";
            if (u.protocol === "https:") return u.origin;
            if (
              u.protocol === "http:" &&
              !production &&
              ["localhost", "127.0.0.1"].includes(u.hostname)
            )
              return u.origin;
          } catch {
            /* ignored */
          }
          return "";
        }),
    ].filter(Boolean),
  );
  const base = {
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    Vary: "Origin",
  };
  return async (req) => {
    const caller = req.headers.get("origin");
    // the browser gets back its own origin only when it is allowed; otherwise the primary app origin
    const appOrigin = caller && allowed.has(caller) ? caller : origin;
    const headers = { ...base, "Access-Control-Allow-Origin": appOrigin };
    const reply = (code, body) =>
      new Response(JSON.stringify(body), { status: code, headers });
    if (!origin) return reply(503, { code: "NOT_CONFIGURED" });
    if (caller && !allowed.has(caller)) return reply(403, { code: "ORIGIN" });
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return reply(405, { code: "POST_REQUIRED" });
    let body;
    try {
      body = await req.json();
    } catch {
      return reply(400, { code: "INVALID_JSON" });
    }
    const db = createClient(
      env("SUPABASE_URL"),
      env("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
    const rpc = async (name, args) => {
      const { data, error } = await db.rpc(name, args);
      if (error)
        throw Object.assign(new Error(error.message), { code: codeOf(error) });
      return data;
    };
    const fail = (e) =>
      reply(status[e.code] || 500, { code: e.code || "FAILED" });
    try {
      if (body.action === "accept_check" || body.action === "accept") {
        if (
          typeof body.token !== "string" ||
          body.token.length < 32 ||
          body.token.length > 128
        )
          return reply(400, { code: "INVITATION_INVALID" });
        const hash = await sha256Hex(body.token);
        const check = await rpc("employee_access_accept_check", {
          p_token_hash: hash,
        });
        if (body.action === "accept_check")
          return reply(200, {
            state: check.state,
            email: check.state === "valid" ? check.email : null,
          });
        if (check.state !== "valid")
          return reply(410, {
            code: `INVITATION_${check.state.toUpperCase()}`,
          });
        const weak = passwordProblem(body.password);
        if (weak) return reply(400, { code: weak });
        let userId = check.auth_user_id,
          created = false;
        if (userId) {
          const { error } = await db.auth.admin.updateUserById(userId, {
            password: body.password,
            email_confirm: true,
            ban_duration: "none",
          });
          if (error) return reply(502, { code: "AUTH_UPDATE_FAILED" });
        } else {
          const { data, error } = await db.auth.admin.createUser({
            email: check.email,
            password: body.password,
            email_confirm: true,
          });
          if (error || !data?.user)
            return reply(502, { code: "AUTH_CREATE_FAILED" });
          userId = data.user.id;
          created = true;
        }
        try {
          await rpc("employee_access_accept_finish", {
            p_token_hash: hash,
            p_auth_user: userId,
          });
        } catch (e) {
          // only an account created by this very request is removed again (never a pre-existing one)
          if (created) await db.auth.admin.deleteUser(userId);
          throw e;
        }
        log("employee-access", {
          action: "accept",
          employee: check.employee_id,
        });
        return reply(200, { ok: true, email: check.email });
      }
      // administrator actions: verified session first
      const jwt = req.headers
        .get("authorization")
        ?.match(/^Bearer\s+(.+)$/i)?.[1];
      if (!jwt) return reply(401, { code: "SESSION_REQUIRED" });
      const { data: { user } = {}, error: authError } =
        await db.auth.getUser(jwt);
      if (authError || !user) return reply(401, { code: "SESSION_INVALID" });
      if (!/^\d+$/.test(String(body.employee_id)))
        return reply(400, { code: "INVALID_EMPLOYEE" });
      if (body.action === "invite" || body.action === "resend") {
        if (typeof body.email !== "string" || body.email.length > 254)
          return reply(400, { code: "INVALID_EMAIL" });
        const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
        const inv = await rpc("employee_access_invite", {
          p_actor: user.id,
          p_employee: Number(body.employee_id),
          p_email: body.email,
          p_token_hash: await sha256Hex(token),
        });
        // the link opens the app the administrator is using (primary origin or an allowed additional one)
        const link = new URL(appOrigin === origin ? appUrl : `${appOrigin}/`);
        // РБ-040: an invitation sent from the standalone Work entry opens that entry (fixed path, never caller-supplied)
        if (body.entry === "work") link.pathname = "/robota/";
        link.searchParams.set("invite", token);
        const until = new Date(inv.expires_at).toLocaleString("uk-UA", {
          timeZone: env("COMPANY_TIMEZONE") || "Europe/Warsaw",
        });
        try {
          await mailer.send({
            to: inv.email,
            subject: "Запрошення до системи ALKI",
            text: `Вітаємо, ${inv.name}!\n\nВас додано до системи Zagotowki. Щоб встановити пароль і увійти, відкрийте посилання:\n${link.href}\n\nПосилання одноразове і діє до ${until} (72 години). Якщо термін минув, попросіть адміністратора надіслати запрошення ще раз.`,
          });
        } catch {
          log("employee-access", {
            action: body.action,
            employee: inv.employee_id,
            delivered: false,
          });
          return reply(502, {
            code: "MAIL_FAILED",
            expires_at: inv.expires_at,
          });
        }
        log("employee-access", {
          action: body.action,
          employee: inv.employee_id,
          delivered: true,
          transport: mailer.transport,
        });
        return reply(200, {
          ok: true,
          expires_at: inv.expires_at,
          resent: inv.resent,
          transport: mailer.transport,
        });
      }
      if (body.action === "revoke" || body.action === "restore") {
        const target = await rpc("employee_access_session_target", {
          p_actor: user.id,
          p_employee: Number(body.employee_id),
        });
        if (body.action === "revoke" && target.active)
          return reply(409, { code: "EMPLOYEE_ACTIVE" });
        if (body.action === "restore" && !target.active)
          return reply(409, { code: "EMPLOYEE_DEACTIVATED" });
        if (target.auth_user_id) {
          // ban: no new sign-in and no token refresh; the database already refuses every request of an inactive employee
          const { error } = await db.auth.admin.updateUserById(
            target.auth_user_id,
            { ban_duration: body.action === "revoke" ? "876000h" : "none" },
          );
          if (error) return reply(502, { code: "AUTH_UPDATE_FAILED" });
        }
        await rpc("employee_access_sessions_revoked", {
          p_actor: user.id,
          p_employee: Number(body.employee_id),
          p_revoked: body.action === "revoke",
        });
        log("employee-access", {
          action: body.action,
          employee: Number(body.employee_id),
        });
        return reply(200, {
          ok: true,
          auth_user: Boolean(target.auth_user_id),
        });
      }
      return reply(400, { code: "UNKNOWN_ACTION" });
    } catch (e) {
      log("employee-access", {
        action: body?.action,
        error: e.code || "FAILED",
      });
      return fail(e);
    }
  };
}
// TEST mail sink: the message is stored in app_private.mail_outbox (service role only) instead of being sent.
export function sinkMailer(db) {
  return {
    transport: "sink",
    send: async ({ to, subject, text }) => {
      const { error } = await db.rpc("employee_access_outbox_put", {
        p_recipient: to,
        p_subject: subject,
        p_body: text,
      });
      if (error) throw new Error("sink");
    },
  };
}
// Mail subject as RFC 2047 base64 encoded-words (UTF-8), for denomailer 1.6.0. That library wraps a non-ASCII subject
// in its *body* quoted-printable encoder: spaces stay raw and «=\r\n» soft breaks land inside the header, which ends the
// header block early (seen on TEST 2026-11-23: subject cut off, the real headers and the MIME source shown as the body).
// Words carry at most 45 UTF-8 bytes (≤ 72 characters each, whole characters only) and are joined by spaces on one line.
// The leading space is deliberate: denomailer re-encodes every subject that *starts* with «=?»; whitespace before the
// first encoded-word is ignored by mail clients. Plain ASCII subjects are returned unchanged (line breaks removed).
const utf8 = new TextEncoder();
export function encodeMailSubject(subject) {
  const text = String(subject ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim();
  if (!/[^\x20-\x7e]/.test(text) && !text.startsWith("=?")) return text;
  const words = [];
  let bytes = [];
  for (const ch of text) {
    const b = [...utf8.encode(ch)];
    if (bytes.length + b.length > 45) {
      words.push(bytes);
      bytes = [];
    }
    bytes.push(...b);
  }
  if (bytes.length) words.push(bytes);
  return (
    " " +
    words.map((w) => `=?UTF-8?B?${btoa(String.fromCharCode(...w))}?=`).join(" ")
  );
}
// «Name <address>» for the From header (owner decision 2026-11-23: sender name «Zagotowki»; SMTP_FROM_NAME may override).
// An SMTP_FROM that already carries a name is kept as it is.
export function formatMailFrom(address, name = "Zagotowki") {
  const from = String(address ?? "").trim();
  if (from.includes("<")) return from;
  const clean = String(name ?? "")
    .replace(/[<>"\r\n]/g, "")
    .trim();
  return clean ? `${clean} <${from}>` : from;
}
// Picks the transport from the environment. SMTP settings come from the owner; nothing is invented. The sink is refused
// in production.
export function mailerFromEnv(env, { db, smtp }) {
  const transport = env("MAIL_TRANSPORT") || "sink";
  if (transport === "sink") {
    if ((env("APP_ENV") || "").toLowerCase() === "production")
      throw new Error("MAIL_TRANSPORT=sink is not allowed in production");
    return sinkMailer(db);
  }
  if (transport === "smtp") {
    for (const k of [
      "SMTP_HOST",
      "SMTP_PORT",
      "SMTP_USER",
      "SMTP_PASSWORD",
      "SMTP_FROM",
    ])
      if (!env(k)) throw new Error(`missing ${k}`);
    const from = formatMailFrom(
      env("SMTP_FROM"),
      env("SMTP_FROM_NAME") ?? "Zagotowki",
    );
    return {
      transport: "smtp",
      send: (msg) =>
        smtp(
          {
            host: env("SMTP_HOST"),
            port: Number(env("SMTP_PORT")),
            user: env("SMTP_USER"),
            password: env("SMTP_PASSWORD"),
            from,
          },
          { ...msg, subject: encodeMailSubject(msg.subject) },
        ),
    };
  }
  throw new Error("unknown MAIL_TRANSPORT");
}
