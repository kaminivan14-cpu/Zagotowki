// РБ-075: the canonical address of a task — the current Work entry with `?task=<id>` only (no filters, tokens or other
// state of the person who copies it). The server checks the reader's access when the link is opened (tasks_details).
export function taskUrl(id, loc = typeof window === "undefined" ? null : window.location) {
  if (!loc) return `?task=${Number(id)}`;
  const params = new URLSearchParams();
  params.set("task", String(Number(id)));
  return `${loc.origin}${loc.pathname}?${params.toString()}`;
}
// clipboard write that reports the real outcome (a refused / missing clipboard is false, never «copied»)
export async function copyText(text, nav = typeof navigator === "undefined" ? null : navigator) {
  try {
    if (!nav?.clipboard?.writeText) return false;
    await nav.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
