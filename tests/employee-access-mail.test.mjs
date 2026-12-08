import test from "node:test";
import assert from "node:assert/strict";
import {
  encodeMailSubject,
  formatMailFrom,
  mailerFromEnv,
} from "../supabase/functions/_shared/employee-access-handler.js";

// Invitation e-mail headers (TEST 2026-11-23): denomailer 1.6.0 broke the Ukrainian subject (raw spaces and «=\r\n»
// soft breaks inside the header ended the header block; Gmail showed the MIME source as the body). The subject is now
// sent as RFC 2047 base64 encoded-words; the sender carries the name «Zagotowki».

// denomailer 1.6.0 config/mail/encoding.ts quotedPrintableEncodeInline: a subject passes through untouched only when it
// is pure ASCII and does not start with «=?» (otherwise the library re-encodes it with the broken encoder).
const passesDenomailerUntouched = (s) =>
  ![...s].some((c) => c.codePointAt(0) > 0x7f) && !s.startsWith("=?");
// RFC 2047 «B» decoding of a header value made of encoded-words (adjacent words are concatenated).
const decodeWords = (s) => {
  const words = s.trim().split(" ");
  const bytes = words.flatMap((w) => {
    const m = /^=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=$/.exec(w);
    assert.ok(m, `encoded-word: ${w}`);
    const raw = Buffer.from(m[1], "base64");
    new TextDecoder("utf-8", { fatal: true }).decode(raw); // every word holds whole characters
    return [...raw];
  });
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Uint8Array.from(bytes),
  );
};

test("invitation subject: RFC 2047 encoded-words that denomailer passes through and mail clients decode back", () => {
  const subject = "Запрошення до системи Zagotowki";
  const encoded = encodeMailSubject(subject);
  assert.equal(passesDenomailerUntouched(encoded), true);
  assert.match(encoded, /^ =\?UTF-8\?B\?/);
  assert.doesNotMatch(encoded, /[\r\n]/);
  for (const word of encoded.trim().split(" "))
    assert.ok(word.length <= 75, `word ≤ 75 characters: ${word.length}`);
  assert.equal(decodeWords(encoded), subject);
});

test("long and mixed subjects split into several words on whole characters; ASCII stays plain", () => {
  const long =
    "Ваше запрошення до системи «Заготівки» — встановіть пароль і увійдіть протягом 72 годин 😀 ✔";
  const encoded = encodeMailSubject(long);
  const words = encoded.trim().split(" ");
  assert.ok(words.length > 1);
  for (const word of words) assert.ok(word.length <= 75);
  assert.equal(passesDenomailerUntouched(encoded), true);
  assert.equal(decodeWords(encoded), long);
  assert.equal(
    encodeMailSubject("Invitation to Zagotowki"),
    "Invitation to Zagotowki",
  );
  assert.equal(
    encodeMailSubject("Line one\r\nBcc: someone@example.invalid"),
    "Line one Bcc: someone@example.invalid",
  ); // no header injection
  const tricky = encodeMailSubject("=?utf-8?Q?looks encoded?="); // ASCII that denomailer would re-encode is encoded here
  assert.equal(passesDenomailerUntouched(tricky), true);
  assert.equal(decodeWords(tricky), "=?utf-8?Q?looks encoded?=");
});

test("sender: «Zagotowki <address>» by default, SMTP_FROM_NAME override, an existing name kept, unsafe characters dropped", () => {
  assert.equal(
    formatMailFrom("sender@example.invalid"),
    "Zagotowki <sender@example.invalid>",
  );
  assert.equal(
    formatMailFrom(" sender@example.invalid ", "Zagotowki TEST"),
    "Zagotowki TEST <sender@example.invalid>",
  );
  assert.equal(
    formatMailFrom("Office <sender@example.invalid>", "Zagotowki"),
    "Office <sender@example.invalid>",
  );
  assert.equal(
    formatMailFrom("sender@example.invalid", 'Za<go>"towki\r\n'),
    "Zagotowki <sender@example.invalid>",
  );
  assert.equal(
    formatMailFrom("sender@example.invalid", ""),
    "sender@example.invalid",
  );
});

test("SMTP transport hands the encoded subject and the named sender to the client; text and recipient unchanged", async () => {
  const calls = [];
  const settings = {
    MAIL_TRANSPORT: "smtp",
    SMTP_HOST: "smtp.example.invalid",
    SMTP_PORT: "465",
    SMTP_USER: "user",
    SMTP_PASSWORD: "not-a-real-password",
    SMTP_FROM: "sender@example.invalid",
  };
  const mailer = mailerFromEnv((k) => settings[k], {
    db: {},
    smtp: async (cfg, msg) => calls.push({ cfg, msg }),
  });
  assert.equal(mailer.transport, "smtp");
  const msg = {
    to: "new.employee@example.invalid",
    subject: "Запрошення до системи Zagotowki",
    text: "Вітаємо!\n\nhttp://localhost:5173/?invite=abc",
  };
  await mailer.send(msg);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cfg.from, "Zagotowki <sender@example.invalid>");
  assert.equal(calls[0].cfg.port, 465);
  assert.equal(calls[0].msg.to, msg.to);
  assert.equal(calls[0].msg.text, msg.text);
  assert.equal(decodeWords(calls[0].msg.subject), msg.subject);
  assert.equal(passesDenomailerUntouched(calls[0].msg.subject), true);
  const named = mailerFromEnv(
    (k) => ({ ...settings, SMTP_FROM_NAME: "Zagotowki UAT" })[k],
    { db: {}, smtp: async (cfg) => calls.push({ cfg }) },
  );
  await named.send(msg);
  assert.equal(calls[1].cfg.from, "Zagotowki UAT <sender@example.invalid>");
});
