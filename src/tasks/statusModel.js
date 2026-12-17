// Stage 3 status model (РБ-032, У-021 … У-024, П-8, П-9, П-11): the client mirror of
// app_private.task_status_transition. The server validates every change; this module only decides which choices the
// selector offers as active and the short reason shown on a disabled one.
export const PRIMARY = ["backlog", "todo", "in_progress", "review", "completed"];
export const SPECIAL = ["on_hold", "cancelled"];
export const CLOSED = ["completed", "cancelled"];
// Old values that older servers / cached rows may still return are shown as their Stage 3 equivalent.
const legacy = { planned: "todo", unplanned: "todo", paused: "on_hold" };
export const canonicalStatus = (status) => legacy[status] || status;
const rank = (status) => PRIMARY.indexOf(status);
// Tasks generated from recurring templates and processes never go to Backlog (П-10 text of РБ-032).
export const isGenerated = (task) =>
  Boolean(task?.recurring_template_id) || ["recurring", "process"].includes(task?.source_type);
// null = permitted; otherwise the server's error code for that transition.
export function transitionProblem(task, to) {
  const from = canonicalStatus(task?.status);
  if (to === from) return null;
  if (![...PRIMARY, ...SPECIAL].includes(to)) return "STATUS_INVALID";
  if (to === "backlog" && isGenerated(task)) return "STATUS_BACKLOG_GENERATED";
  if (to === "cancelled") return from === "completed" ? "STATUS_DONE_CANCEL" : null;
  if (from === "cancelled") return to === "todo" ? null : "STATUS_REOPEN_TODO";
  if (to === "on_hold") return ["todo", "in_progress", "review"].includes(from) ? null : "STATUS_HOLD_SOURCE";
  if (from === "on_hold") return to === canonicalStatus(task?.paused_from_status) ? null : "STATUS_RESUME_PREVIOUS";
  if (rank(to) < rank(from)) return null; // П-8: back to any earlier primary status
  return rank(to) === rank(from) + 1 ? null : "STATUS_SKIP";
}
// Short reasons for disabled choices (tooltip). Kept in Ukrainian here; tr() translates at render time.
export const statusReasons = {
  STATUS_SKIP: "Статуси змінюються по черзі: спочатку наступний крок.",
  STATUS_BACKLOG_GENERATED: "Періодичні та процесні завдання не переводяться в Беклог.",
  STATUS_DONE_CANCEL: "Виконане завдання не можна скасувати.",
  STATUS_REOPEN_TODO: "Скасоване завдання відновлюється лише в «До виконання».",
  STATUS_HOLD_SOURCE: "Призупинити можна лише завдання «До виконання», «В роботі» або «На перевірці».",
  STATUS_RESUME_PREVIOUS: "Призупинене завдання повертається лише в попередній статус.",
  STATUS_CANCEL_DENIED: "Скасувати може автор, директор або адміністратор.",
  STATUS_DENIED: "Змінювати статус може виконавець або той, хто має право редагувати завдання.",
  STATUS_INVALID: "Невідомий статус.",
  BACKLOG_ACTIVE_STATE: "Спочатку поверніть завдання у «До виконання».",
};
// Every option of the selector: five primary statuses, a divider, then the special ones (У-022).
// `perms` = { status, cancel } from tasks_details.permissions or the list row (can_status / can_cancel).
export function statusOptions(task, perms = {}) {
  const from = canonicalStatus(task?.status);
  const option = (value) => {
    if (value === from) return { value, current: true, disabled: true, reason: null };
    let reason = transitionProblem(task, value);
    // Stage 4 П-22 / У-039 (server: the sprint rules, not the Stage 3 transition): Backlog means «no sprint», so In
    // progress / Review / On hold go back to «До виконання» first
    if (!reason && value === "backlog" && ["in_progress", "review", "on_hold"].includes(from)) reason = "BACKLOG_ACTIVE_STATE";
    if (!reason && value === "cancelled" && !perms.cancel) reason = "STATUS_CANCEL_DENIED";
    if (!reason && value !== "cancelled" && !perms.status) reason = "STATUS_DENIED";
    return { value, current: false, disabled: Boolean(reason), reason };
  };
  return { primary: PRIMARY.map(option), special: SPECIAL.map(option) };
}
// The next forward step for the «→ На перевірку» button of the card (none for Done / Cancelled / On hold).
export function nextStatus(task) {
  const from = canonicalStatus(task?.status);
  if (from === "on_hold") return canonicalStatus(task?.paused_from_status) || null;
  const i = rank(from);
  return i >= 0 && i < PRIMARY.length - 1 ? PRIMARY[i + 1] : null;
}
export const needsReason = (status) => SPECIAL.includes(status);
