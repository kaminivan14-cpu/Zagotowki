// Helpers of the shared «calendar + time» field (РБ-058), kept out of the component file (React fast refresh).
const pad = (n) => String(n).padStart(2, "0");
export const QUICK_TIMES = ["09:00", "12:00", "18:00", "23:59"];
export const TIME_STEPS = [...Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`), "23:59"];
export function instantToLocal(iso, zone) {
  if (!iso) return { date: "", time: "" };
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(iso))
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
// «24.12.2026», «24.12.2026 18:30», «2026-12-24 9:05», «24.12» (this year) → { date, time } or null
export function parseManual(text, year) {
  const s = String(text || "").trim();
  if (!s) return { date: "", time: "" };
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{4}))?(?:[ ,T]+(\d{1,2})[:.](\d{2}))?$/);
  let d, mo, y, h, mi;
  if (m) [, d, mo, y, h, mi] = m;
  else {
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2})[:.](\d{2}))?$/);
    if (!m) return null;
    [, y, mo, d, h, mi] = m;
  }
  y = Number(y || year);
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  const check = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== date) return null;
  if (h != null && (Number(h) > 23 || Number(mi) > 59)) return null;
  return { date, time: h != null ? `${pad(h)}:${mi}` : "" };
}
