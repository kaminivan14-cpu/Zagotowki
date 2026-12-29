// РБ-081 (У-064, П-30): the 11 notification types of the personal settings, the three modes and the defaults (every type
// «Звичайне» except «Зміна прогресу» = «Фонове»). The server decides at delivery (202612240009); this list labels it.
export const NOTIFICATION_TYPES = [
  ["comment_added", "Новий коментар"],
  ["comment_reply", "Відповідь на мій коментар"],
  ["assigned", "Мене призначено виконавцем"],
  ["participant_added", "Мене додано учасником"],
  ["status_changed", "Зміна статусу"],
  ["completed_reopened", "Завершення / повторне відкриття"],
  ["deadline_changed", "Зміна дедлайну"],
  ["deadline_tomorrow", "Дедлайн завтра"],
  ["overdue", "Завдання прострочене"],
  ["progress_changed", "Зміна прогресу"],
  ["task_deleted", "Завдання видалене"],
];
export const NOTIFICATION_MODES = [
  ["normal", "Звичайне"],
  ["background", "Фонове"],
  ["off", "Вимкнено"],
];
export const defaultMode = (type) => (type === "progress_changed" ? "background" : "normal");
