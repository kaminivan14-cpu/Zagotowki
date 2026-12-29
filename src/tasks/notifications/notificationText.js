import { tr } from "../../i18n/runtime.js";
import { statuses } from "../labels.uk.js";
// Human-readable notification lines (РБ-013). Returns { title, detail } for one notification record.
const kinds = {
  TASK_CREATED: "призначив(ла) вам завдання",
  COMMENT_ADDED: "додав(ла) коментар",
  TASK_UPDATED: "змінив(ла) параметри завдання",
  TASK_ASSIGNED: "змінив(ла) виконавця",
  TASK_PLANNED: "запланував(ла) завдання",
  TASK_STARTED: "розпочав(ла) завдання",
  TASK_RESUMED: "відновив(ла) завдання",
  TASK_PAUSED: "призупинив(ла) завдання",
  TASK_COMPLETED: "завершив(ла) завдання",
  TASK_POSTPONED: "переніс(ла) завдання",
  TASK_CANCELLED: "скасував(ла) завдання",
  TASK_DELETED: "видалив(ла) завдання",
  TASK_REOPENED: "повторно відкрив(ла) завдання",
  TASK_PARENT_CHANGED: "змінив(ла) батьківське завдання",
  TASK_ATTACHMENT_ADDED: "додав(ла) вкладення",
  TASK_ATTACHMENT_REMOVED: "видалив(ла) вкладення",
  TASK_AUTO_RESCHEDULED: "завдання перенесено автоматично",
  TASK_RESCHEDULE_REQUESTED: "запитав(ла) перенесення",
  TASK_RESCHEDULE_APPROVED: "погодив(ла) перенесення",
  TASK_RESCHEDULE_REJECTED: "відхилив(ла) перенесення",
  TASK_APPROVAL_REQUESTED: "запитав(ла) погодження",
  TASK_APPROVAL_APPROVED: "погодив(ла) завдання",
  TASK_APPROVAL_REJECTED: "відхилив(ла) завдання",
  TASK_RESULT_SUBMITTED: "надіслав(ла) результат",
  TASK_RESULT_APPROVED: "підтвердив(ла) результат",
  TASK_CRITICAL_DECLINED: "відклав(ла) критичне завдання",
  PROGRESS_CHANGED: "змінив(ла) прогрес підзавдань",
  // Stage 3 (РБ-032): status steps without a dedicated kind (e.g. На перевірці, Беклог)
  TASK_STATUS_CHANGED: "змінив(ла) статус завдання",
  // Stage 5 (РБ-062): «Вас додано учасником»
  TASK_PARTICIPANT_ADDED: "додав(ла) вас учасником завдання",
  // Stage 5 (РБ-081): reminders by the deadline (no actor: «Система»)
  TASK_DEADLINE_TOMORROW: "нагадує: дедлайн завтра",
  TASK_OVERDUE: "нагадує: завдання прострочене",
  // РБ-077: tag changes never notify; listed for completeness of the activity texts
};
export function notificationText(n) {
  const actor = n.actor?.name || tr("Система"),
    // РБ-021 replies: a reply is a COMMENT_ADDED event whose metadata carries `reply_to`
    action = tr(n.kind === "COMMENT_ADDED" && n.metadata?.reply_to ? "відповів(ла) на коментар" : kinds[n.kind] || "оновив(ла) завдання"),
    title = n.task?.title || tr("Завдання недоступне");
  const detail =
    n.kind === "COMMENT_ADDED" && n.metadata?.text
      ? String(n.metadata.text).slice(0, 140)
      : n.kind?.startsWith("TASK_ATTACHMENT") && n.metadata?.file?.name
        ? n.metadata.file.name
        : n.metadata?.from && n.metadata?.to && statuses[n.metadata.to]
          ? `${statuses[n.metadata.from] || n.metadata.from} → ${statuses[n.metadata.to]}${n.metadata.reason ? ` · ${n.metadata.reason}` : ""}`
          : "";
  return { actor, action, title, detail };
}
export const notificationKinds = Object.keys(kinds);
