import { tr } from "../i18n/runtime.js";
// Stage 5 durations (РБ-059 / РБ-070): one canonical unit per source — estimates are integer minutes, time entries are
// seconds. Display: below 60 minutes in minutes, from 60 on in hours and minutes («2 год 30 хв»).
export const ESTIMATE_PRESETS = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480];
export const DEFAULT_ESTIMATE = 30;
export const MAX_ESTIMATE = 525600;
export function formatMinutes(value) {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return tr("Час не оцінено");
  const total = Math.max(0, Math.round(Number(value)));
  if (total < 60) return tr("{m} хв", { m: total });
  const h = Math.floor(total / 60),
    m = total % 60;
  return m ? tr("{h} год {m} хв", { h, m }) : tr("{h} год", { h });
}
// seconds → «1 год 05 хв» style without seconds (the timer shows hh:mm:ss itself); under a minute «< 1 хв»
export function formatSeconds(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s > 0 && s < 60) return tr("< 1 хв");
  return formatMinutes(Math.floor(s / 60));
}
// the running timer: 00:12:34 (hours may exceed 24)
export function clock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
// «1h 30m», «1 год 30 хв», «1г 30хв», «1:30», «1,5 год», «90», «90 хв», «2h», «45m», «1.5h» → minutes (integer) or null
export function parseDuration(input) {
  const text = String(input ?? "")
    .trim()
    .toLowerCase()
    .replace(/,/g, ".");
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);
  const colon = text.match(/^(\d{1,4}):([0-5]\d)$/);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);
  const re = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|г|год|година|години|годин|godz|godzin|godziny|m|min|mins|minute|minutes|хв|хвилин|хвилина|хвилини|minut|minuty)\.?(?=[\s\d]|$)/gu;
  let total = 0,
    matched = "",
    m;
  while ((m = re.exec(text))) {
    const n = Number(m[1]),
      unit = m[2];
    total += /^(h|hr|hrs|hour|hours|г|год|година|години|годин|godz|godzin|godziny)$/.test(unit) ? n * 60 : n;
    matched += m[0];
  }
  // everything except spaces must have been understood
  if (!matched || text.replace(/\s+/g, "") !== matched.replace(/\s+/g, "")) return null;
  return Math.round(total);
}
// hours + minutes fields of «Інше…» / the manual time form
export function splitMinutes(total) {
  const t = Math.max(0, Math.round(Number(total) || 0));
  return { hours: Math.floor(t / 60), minutes: t % 60 };
}
export function presetLabel(minutes) {
  return minutes === 90 ? tr("1,5 год") : formatMinutes(minutes);
}
