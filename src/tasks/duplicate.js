import { getLocale } from "../i18n/runtime.js";
// РБ-067 options of «Дублювати» (П-29: all on by default) and the copy name «<назва> (копія)» in the app language.
export const DUPLICATE_OPTIONS = [
  ["description", "Опис"],
  ["checklist", "Чек-лист (усі пункти невиконані)"],
  ["deadline", "Дедлайн"],
  ["planned_for", "Заплановано на"],
  ["assignee", "Виконавець"],
  ["participants", "Учасники"],
  ["priority", "Пріоритет"],
  ["category", "Категорія"],
  ["departments", "Відділи"],
  // РБ-077: tags are copied with the task (subtasks never inherit them on creation)
  ["tags", "Теги"],
  ["estimate", "Орієнтовний час"],
  ["attachments", "Вкладення"],
  ["subtasks", "Підзавдання"],
];
export const copyTitle = (title, lang = getLocale()) => `${title} ${lang === "pl" ? "(kopia)" : "(копія)"}`.slice(0, 300);
