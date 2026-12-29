import { localized, tr, getLocale } from "../i18n/runtime.js";
export const priorities = localized({
  low: "Низький",
  medium: "Середній",
  high: "Високий",
  critical: "Критичний",
});
export const urgencies = localized({
  normal: "Звичайна",
  critical_today: "Критично сьогодні",
  critical_now: "Негайно — перервати роботу",
});
export const statuses = localized({
  // Stage 3 (РБ-032): five primary statuses, then the special ones (stable codes, localized labels).
  backlog: "Беклог",
  todo: "До виконання",
  in_progress: "В роботі",
  review: "На перевірці",
  completed: "Виконано",
  on_hold: "Призупинено",
  cancelled: "Скасовано",
  // Former values (history, older servers): shown as their Stage 3 equivalent.
  unplanned: "До виконання",
  planned: "До виконання",
  paused: "Призупинено",
  draft: "Чернетка",
  pending_approval: "Очікує погодження",
  blocked: "Заблоковано",
});
export const scheduleTypes = localized({
  work: "Робоча зміна",
  day_off: "Вихідний",
  vacation: "Відпустка",
  meeting: "Зустріч",
  absence: "Відсутність",
});
export const events = localized({
  TASK_RESULT_SUBMITTED: "Результат збережено",
  TASK_RESULT_APPROVED: "Результат підтверджено",
  TASK_CREATED: "Створено",
  TASK_UPDATED: "Змінено",
  TASK_ASSIGNED: "Призначено",
  TASK_PLANNED: "Заплановано",
  TASK_STARTED: "Розпочато",
  TASK_PAUSED: "Призупинено",
  TASK_RESUMED: "Відновлено",
  TASK_COMPLETED: "Виконано",
  TASK_POSTPONED: "Перенесено",
  TASK_RESCHEDULE_REQUESTED: "Запит перенесення",
  TASK_RESCHEDULE_APPROVED: "Перенесення погоджено",
  TASK_RESCHEDULE_REJECTED: "Перенесення відхилено",
  TASK_AUTO_RESCHEDULED: "Автоматично перенесено",
  TASK_CANCELLED: "Скасовано",
  COMMENT_ADDED: "Коментар",
  TASK_CRITICAL_DECLINED: "Неможливо почати зараз",
  TASK_APPROVAL_REQUESTED: "Запит погодження",
  TASK_APPROVAL_APPROVED: "Погоджено",
  TASK_APPROVAL_REJECTED: "Відхилено",
  TASK_PARENT_CHANGED: "Змінено батьківське завдання",
  TASK_DELETED: "Видалено",
  TASK_REOPENED: "Повторно відкрито",
  TASK_ATTACHMENT_ADDED: "Додано вкладення",
  TASK_ATTACHMENT_REMOVED: "Видалено вкладення",
  CHECKLIST_ITEM_ADDED: "Додано пункт чек-листа",
  CHECKLIST_ITEM_EDITED: "Змінено пункт чек-листа",
  CHECKLIST_ITEM_DELETED: "Видалено пункт чек-листа",
  CHECKLIST_REORDERED: "Змінено порядок чек-листа",
  COMMENT_EDITED: "Коментар змінено",
  COMMENT_DELETED: "Коментар видалено",
  TASK_STATUS_CHANGED: "Змінено статус",
  // Stage 4 (РБ-046 / РБ-053): a move between sprints / Backlog (automatic rollovers have their own wording)
  TASK_SPRINT_CHANGED: "Змінено спринт",
  TASK_DEPARTMENT_CHANGED: "Змінено відділ",
  TASK_TIMER_STARTED: "Таймер запущено",
  TASK_TIMER_STOPPED: "Таймер зупинено",
  // Stage 5 (РБ-062 … РБ-070)
  TASK_TIMER_PAUSED: "Таймер на паузі",
  TASK_TIMER_RESUMED: "Таймер продовжено",
  TASK_DEPARTMENTS_CHANGED: "Змінено відділи",
  TASK_PARTICIPANTS_CHANGED: "Змінено учасників",
  // Stage 5 (РБ-077)
  TASK_TAGS_CHANGED: "Змінено теги",
  TASK_PLANNED_FOR_CHANGED: "Змінено «Заплановано на»",
  TIME_ENTRY_ADDED: "Додано час",
  TIME_ENTRY_CHANGED: "Змінено запис часу",
  TIME_ENTRY_DELETED: "Видалено запис часу",
});
export const duration = (value) =>
  value == null
    ? tr("Час не оцінено")
    : Number(value) >= 60
      ? `${(Number(value) / 60).toLocaleString(getLocale(), { maximumFractionDigits: 1 })} ${tr("год")}`
      : `${Math.round(Number(value))} ${tr("хв")}`;
export function categoryName(id, categories) {
  const byId = new Map(categories.map((c) => [String(c.id), c])),
    names = [],
    seen = new Set();
  let c = byId.get(String(id));
  while (c && !seen.has(c.id)) {
    seen.add(c.id);
    names.unshift(c.name);
    c = byId.get(String(c.parent_id));
  }
  return names.join(" · ") || tr("Без категорії");
}
export const planningLabels = {
  title: "Планування тижня",
  subtitle: "Розподіліть задачі на поточний або наступний тиждень.",
  current: "Поточний тиждень",
  next: "Наступний тиждень",
  period: "Період",
  dates: "Дати",
  planned: "Заплановано",
  load: "Завантаження",
  infoCurrent: "З понеділка до четверга доступна корекція поточного тижня.",
  infoNext: (day) =>
    `Сьогодні ${day}, тому доступне планування наступного тижня.`,
  unavailable: "Планування наступного тижня доступне з п’ятниці до неділі.",
  add: "+ Додати задачу",
  parameters: "Параметри плану",
  quick: "Швидкі дії",
  summary: "Підсумок",
  copy: "Скопіювати план минулого тижня",
  copyUnavailable: "Копіювання плану поки недоступне.",
  saved: "Усі зміни збережено",
  saving: "Збереження…",
  unconfirmed: "Є непідтверджені зміни. Повторіть дію.",
  partial:
    "Підсумок за пріоритетами й категоріями охоплює лише завантажені задачі.",
  unknown: "Без оцінки",
  emptyDay: "Немає запланованих задач.",
  tasks: (n) =>
    `${n} ${{ one: "задача", few: "задачі", many: "задач", other: "задачі" }[new Intl.PluralRules("uk-UA").select(n)]}`,
  near: "Близько до ліміту",
  overloaded: "Перевантаження",
  noCapacity: "Немає доступного часу",
  estimateHelp:
    "Навантаження — оцінка роботи, що залишилася; задачі без оцінки показані окремо.",
  noCreate: "Немає дозволу створювати задачі для цього співробітника.",
};

export const eventReason = (reason) =>
  ({
    complete: "Завершення",
    pause: "Пауза",
    end_of_day: "Перенесення на кінець дня",
    critical_interrupt: "Перерва на термінове завдання",
    manual_completion: "Позначено виконаним без додаткового часу",
    process_launch: "Створено під час запуску процесу",
    process_regroup: "Створено під час переведення запущеного процесу на кореневе завдання",
    process_relative_date:
      "Строк визначено після завершення попереднього етапу",
  })[reason] || reason;
