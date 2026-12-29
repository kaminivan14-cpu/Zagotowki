import { countLabel } from "../../i18n/runtime";
// Constants of the Stage 4 pages (kept out of the component files: React fast refresh).
export const VIEWS = [
  ["my", "Мої завдання", "Завдання, де ви виконавець."],
  ["team", "Завдання команди", "Завдання ваших безпосередніх підлеглих."],
  ["relevant", "Релевантні мені", "Ви виконавець, автор, учасник або відповідальний за процес."],
  ["all", "Всі завдання", "Усі завдання, доступні вам за правами."],
];
export const SORTS = [
  ["deadline", "Дедлайн"],
  ["planned", "Заплановано на"],
  ["priority", "Пріоритет"],
  ["created", "Дата створення"],
  ["updated", "Останнє оновлення"],
  ["status", "Статус"],
  ["title", "Назва"],
  // РБ-077: the alphabetically first tag, tasks without tags last
  ["tag", "Тег"],
];
export const TASK_FORMS = {
  uk: { one: "завдання", few: "завдання", many: "завдань", other: "завдання" },
  pl: { one: "zadanie", few: "zadania", many: "zadań", other: "zadania" },
};
export const SUBTASK_FORMS = {
  uk: { one: "підзавдання", few: "підзавдання", many: "підзавдань", other: "підзавдання" },
  pl: { one: "podzadanie", few: "podzadania", many: "podzadań", other: "podzadania" },
};
export const tasksCount = (n) => countLabel(n, TASK_FORMS);
