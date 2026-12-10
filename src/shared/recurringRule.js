import { tr } from "../i18n/runtime.js";
import { plural } from "./recurrenceSummary.js";
// Recurrence rule v2 of recurring templates (РБ-023): the same format and calendar arithmetic as the server
// (app_private.rt_rule_check / rt_occurrences); tests/recurring-rule.test.mjs cross-checks both.
// Dates are local calendar dates (YYYY-MM-DD) of the company time zone; impossible dates are skipped (RFC 5545).
export const weekdayShort = ["пн", "вт", "ср", "чт", "пт", "сб", "нд"];
const weekdayLong = ["понеділок", "вівторок", "середу", "четвер", "п’ятницю", "суботу", "неділю"];
const ordinals = { 1: "перший", 2: "другий", 3: "третій", 4: "четвертий", 5: "п’ятий", [-1]: "останній" };
const monthNames = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];
export const presets = [
  ["daily", "Щодня"],
  ["weekdays", "Робочі дні (пн–пт)"],
  ["weekly", "Щотижня у вибрані дні"],
  ["monthly_day", "Щомісяця в певне число"],
  ["monthly_weekday", "Щомісяця в N-й день тижня"],
  ["quarterly", "Щокварталу"],
  ["yearly", "Щороку"],
];
const pad = (n) => String(n).padStart(2, "0");
const parse = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const fmt = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const isoDow = (d) => ((d.getUTCDay() + 6) % 7) + 1;
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);
const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
export function defaultRule(today) {
  return { frequency: "weekly", interval: 1, days_of_week: [isoDow(parse(today))], time: "17:00", starts_on: today, end_type: "never" };
}
// Turns a preset choice into a rule, keeping time, start and end of the current one.
export function applyPreset(rule, preset) {
  const base = { time: rule.time, starts_on: rule.starts_on, end_type: rule.end_type, until: rule.until, count: rule.count };
  const start = parse(rule.starts_on);
  switch (preset) {
    case "daily": return { ...base, frequency: "daily", interval: 1 };
    case "weekdays": return { ...base, frequency: "weekly", interval: 1, days_of_week: [1, 2, 3, 4, 5] };
    case "weekly": return { ...base, frequency: "weekly", interval: 1, days_of_week: rule.days_of_week?.length ? rule.days_of_week : [isoDow(start)] };
    case "monthly_day": return { ...base, frequency: "monthly", interval: 1, monthly_mode: "day", day_of_month: start.getUTCDate() };
    case "monthly_weekday": return { ...base, frequency: "monthly", interval: 1, monthly_mode: "weekday", week_of_month: Math.min(Math.ceil(start.getUTCDate() / 7), 5), weekday: isoDow(start) };
    case "quarterly": return { ...base, frequency: "monthly", interval: 3, monthly_mode: "day", day_of_month: start.getUTCDate() };
    case "yearly": return { ...base, frequency: "yearly", interval: 1, month: start.getUTCMonth() + 1, day_of_month: start.getUTCDate() };
    default: return rule;
  }
}
export function presetOf(r) {
  if (!r) return "weekly";
  if (r.frequency === "daily") return "daily";
  if (r.frequency === "weekly") return r.interval === 1 && JSON.stringify(r.days_of_week) === "[1,2,3,4,5]" ? "weekdays" : "weekly";
  if (r.frequency === "monthly") return r.monthly_mode === "weekday" ? "monthly_weekday" : r.interval === 3 ? "quarterly" : "monthly_day";
  return "yearly";
}
const units = { daily: ["день", "дні", "днів"], weekly: ["тиждень", "тижні", "тижнів"], monthly: ["місяць", "місяці", "місяців"], yearly: ["рік", "роки", "років"] };
// Short human description, e.g. «Щодня пн–пт о 11:00», «Перший понеділок кожного місяця о 09:00».
export function ruleSummary(r) {
  if (!r) return tr("Без повторення");
  const n = Number(r.interval) || 1,
    every = n > 1 ? tr("Кожні {n} {unit}", { n, unit: tr(plural(n, units[r.frequency] || units.daily)) }) : null;
  let text;
  if (r.frequency === "daily") text = every || tr("Щодня");
  else if (r.frequency === "weekly") {
    const days = [...(r.days_of_week || [])].sort((a, b) => a - b);
    const list = JSON.stringify(days) === "[1,2,3,4,5]" ? tr("пн–пт") : days.map((d) => tr(weekdayShort[d - 1])).join(", ");
    text = `${every || (JSON.stringify(days) === "[1,2,3,4,5]" ? tr("Щодня") : tr("Щотижня"))} ${list}`.trim();
  } else if (r.frequency === "monthly" && r.monthly_mode === "weekday")
    text = `${tr(ordinals[r.week_of_month] || "")} ${tr(weekdayLong[(r.weekday || 1) - 1])} ${n === 1 ? tr("кожного місяця") : tr("кожні {n} міс.", { n })}`.replace(/^./, (c) => c.toUpperCase());
  else if (r.frequency === "monthly") text = `${n === 3 ? tr("Щокварталу") : every || tr("Щомісяця")}, ${tr("{n}-го числа", { n: r.day_of_month })}`;
  else text = `${every || tr("Щороку")}, ${r.day_of_month} ${tr(monthNames[(r.month || 1) - 1])}`;
  text += ` ${tr("о {time}", { time: r.time })}`;
  if (r.end_type === "until" && r.until) text += ` · ${tr("до {date}", { date: r.until.split("-").reverse().join(".") })}`;
  if (r.end_type === "count" && r.count) text += ` · ${tr("{n} раз(ів)", { n: r.count })}`;
  return text;
}
// All occurrence dates from the start up to `to` (inclusive), honouring until / count — mirrors rt_occurrences.
export function occurrences(r, to) {
  const s = parse(r.starts_on),
    i = Math.max(1, Number(r.interval) || 1),
    limit = parse(r.end_type === "until" && r.until && r.until < to ? r.until : to),
    out = [];
  if (limit < s) return out;
  const push = (d) => d && d >= s && d <= limit && out.push(d);
  if (r.frequency === "daily") for (let d = s; d <= limit; d = addDays(d, i)) push(d);
  else if (r.frequency === "weekly") {
    const monday = addDays(s, 1 - isoDow(s)),
      days = r.days_of_week?.length ? r.days_of_week : [isoDow(s)];
    for (let w = monday; w <= limit; w = addDays(w, 7 * i)) for (const day of days) push(addDays(w, day - 1));
  } else if (r.frequency === "monthly") {
    for (let k = 0; ; k += i) {
      const y = s.getUTCFullYear() + Math.floor((s.getUTCMonth() + k) / 12),
        m = (s.getUTCMonth() + k) % 12;
      if (new Date(Date.UTC(y, m, 1)) > limit) break;
      if ((r.monthly_mode || "day") === "day") {
        const dom = r.day_of_month || s.getUTCDate();
        if (dom <= daysInMonth(y, m)) push(new Date(Date.UTC(y, m, dom)));
      } else if (r.week_of_month > 0) {
        const first = new Date(Date.UTC(y, m, 1)),
          d = addDays(first, ((r.weekday - isoDow(first) + 7) % 7) + (r.week_of_month - 1) * 7);
        if (d.getUTCMonth() === m) push(d);
      } else {
        const last = new Date(Date.UTC(y, m, daysInMonth(y, m)));
        push(addDays(last, -((isoDow(last) - r.weekday + 7) % 7)));
      }
    }
  } else {
    const mon = (r.month || s.getUTCMonth() + 1) - 1,
      dom = r.day_of_month || s.getUTCDate();
    for (let y = s.getUTCFullYear(); new Date(Date.UTC(y, 0, 1)) <= limit; y += i) if (dom <= daysInMonth(y, mon)) push(new Date(Date.UTC(y, mon, dom)));
  }
  out.sort((a, b) => a - b);
  const dates = out.map(fmt);
  return r.end_type === "count" && r.count ? dates.slice(0, r.count) : dates;
}
// Next `n` dates on or after `from` (preview in the editor).
export function nextDates(r, from, n = 3) {
  const to = fmt(addDays(parse(from), 800 * Math.max(1, r.frequency === "yearly" ? Number(r.interval) || 1 : 1)));
  return occurrences(r, to).filter((d) => d >= from).slice(0, n);
}
// Client-side check mirroring the server validation (the server stays authoritative).
export function ruleProblem(r) {
  if (!r) return "";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || "")) return tr("Вкажіть час виконання у форматі ГГ:ХХ.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.starts_on || "")) return tr("Вкажіть дату початку.");
  if (r.frequency === "weekly" && !(r.days_of_week || []).length) return tr("Оберіть хоча б один день тижня.");
  if (r.end_type === "until" && (!r.until || r.until < r.starts_on)) return tr("Дата закінчення має бути не раніше дати початку.");
  if (r.end_type === "count" && !(Number(r.count) >= 1)) return tr("Вкажіть кількість повторень.");
  return "";
}
