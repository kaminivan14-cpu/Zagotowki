import { tr } from "../i18n/runtime";
import { orgLabels } from "./organization/labels";
import { supabase, supabaseUrl, supabaseKey } from "../supabase";
import { operationKey, prepareOperation } from "./operations";
export { operationKey } from "./operations";
// QA fix D2: a request that must survive the page being reloaded / closed (fetch keepalive) needs the signed-in
// user's own access token synchronously; it is followed from the auth client (never stored by this module).
let accessToken = null,
  tracking = false;
export function trackSession() {
  if (tracking || !supabase?.auth) return;
  tracking = true;
  supabase.auth.getSession?.().then(({ data }) => {
    accessToken = data?.session?.access_token || null;
  }).catch(() => {});
  supabase.auth.onAuthStateChange?.((_event, session) => {
    accessToken = session?.access_token || null;
  });
}
// the environment a browser-side record belongs to (the project of VITE_SUPABASE_URL): UAT and PROD never share one
export function environmentScope() {
  try {
    return new URL(supabaseUrl).hostname.split(".")[0] || "default";
  } catch {
    return "default";
  }
}
// POST an RPC with keepalive and the current session; false when it cannot be started (the caller keeps the change)
export function sendKeepalive(name, args) {
  if (!accessToken || !supabaseUrl || typeof fetch !== "function") return false;
  try {
    void fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: "POST",
      keepalive: true,
      headers: { apikey: supabaseKey, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
export async function read(name, args = {}) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}
export async function mutate(employee, action, args, storage = sessionStorage) {
  const op = prepareOperation(storage, employee, action, args);
  try {
    const data = await read("tasks_command", {
      p_action: op.action,
      p_args: op.args,
      p_operation: op.id,
    });
    storage.removeItem(operationKey(employee));
    return data;
  } catch (error) {
    // PostgreSQL exceptions conclusively rolled back. Network errors retain the intent.
    if (/^(P0001|42501|23\d{3}|22\w{3})$/.test(error.code || ""))
      storage.removeItem(operationKey(employee));
    throw error;
  }
}
export const errors = {
  // Stage 3 (РБ-032): refused status changes say what is allowed next
  STATUS_SKIP: "Статуси змінюються по черзі: Беклог → До виконання → В роботі → На перевірці → Виконано. Оберіть наступний крок.",
  STATUS_BACKLOG_GENERATED: "Періодичні та процесні завдання не переводяться в Беклог.",
  STATUS_DONE_CANCEL: "Виконане завдання не можна скасувати. Спочатку поверніть його в роботу.",
  STATUS_REOPEN_TODO: "Скасоване завдання можна відновити лише в статус «До виконання».",
  STATUS_HOLD_SOURCE: "Призупинити можна лише завдання «До виконання», «В роботі» або «На перевірці».",
  STATUS_RESUME_PREVIOUS: "Призупинене завдання повертається лише в той статус, з якого його призупинили.",
  STATUS_CANCEL_DENIED: "Скасувати завдання може лише автор, директор або адміністратор.",
  STATUS_RETIRED: "Цей статус більше не використовується. Оновіть сторінку.",
  STATUS_INVALID: "Невідомий статус. Оновіть сторінку.",
  ASSIGNEE_REQUIRED: "Спочатку призначте виконавця.",
  TIMER_NOT_RUNNING: "Таймер для цього завдання не запущено.",
  PROCESS_INVALID_POSITION: "Оберіть посаду з довідника працівників.",
  PROCESS_TEMPLATE_POSITIONS_ONLY:
    "У шаблоні обирайте посади. Працівників призначають під час запуску.",
  PROCESS_POSITION_ASSIGNMENT_REQUIRED:
    "Призначте доступного активного працівника відповідної посади.",
  ...orgLabels.errors,
  TASK_STAGE_DEADLINE: "Дедлайн завдання не може бути пізніше дедлайну етапу.",
  INVALID_RECURRENCE: "Невірні налаштування повторення.",
  INTERRUPTION_DENIED: "Немає дозволу переривати роботу.",
  INVALID_DEADLINE: "Заповніть обов’язкові поля.",
  PROCESS_REQUIRED_FIELDS:
    "Заповніть мету, результат, відповідальних і тривалість. При запуску вкажіть назву та дедлайн.",
  PROCESS_TEMPLATE_ROLES_ONLY:
    "У шаблоні обирайте ролі. Працівників призначають під час запуску.",
  PROCESS_INVALID_ROLE: "Оберіть роль з чинного довідника.",
  PROCESS_ROLE_ASSIGNMENT_REQUIRED:
    "Призначте активного працівника відповідної ролі з доступом до роботи для кожної ролі.",
  PROCESS_AUTOMATION_UNAVAILABLE:
    "Автоматичний запуск ще не налаштовано. Збережіть чернетку або оберіть запуск вручну.",
  PROCESS_ARCHIVED: "Цей шаблон архівований.",
  PROCESS_NOT_FINISHED: "Оцінити можна лише завершений процес.",
  INVALID_ASSIGNEE:
    "Виконавець має бути активним, із підключеним обліковим записом і доступом до роботи.",
  INVALID_LOCATION: "Оберіть активну локацію.",
  INVALID_PROCESS: "Перевірте назву, етапи та дані процесу.",
  EMPTY_PROCESS: "Додайте хоча б один етап.",
  EMPTY_STAGE: "Додайте завдання до кожного етапу.",
  INVALID_PROCESS_STEP: "Перевірте поля завдань у шаблоні.",
  INVALID_DEPENDENCY: "Залежність вказує на відсутнє завдання.",
  PROCESS_VERSION_IMMUTABLE:
    "Опублікована версія незмінна. Створіть нову версію.",
  PROCESS_VERSION_CONFLICT: "Версію вже змінено. Відкрийте її повторно.",
  PROCESS_NOT_PUBLISHED: "Спочатку опублікуйте версію.",
  PROCESS_ASSIGNEE_REQUIRED: "Оберіть доступних виконавців для всіх завдань.",
  PROCESS_APPROVER_REQUIRED:
    "Оберіть іншого активного працівника для підтвердження.",
  RESULT_APPROVAL_REQUIRED: "Очікується підтвердження результату іншою особою.",
  RESULT_REQUIRED: "Спочатку додайте обов’язковий результат.",
  INVALID_RESULT: "Перевірте формат результату.",
  INVALID_ATTACHMENT: "Не вдалося перевірити файл. Повторіть завантаження.",
  ATTACHMENT_TYPE: "Цей тип файлу не підтримується.",
  ATTACHMENT_TOO_LARGE: "Файл порожній або більший за 20 МБ.",
  STORAGE_UNAVAILABLE: "Сховище файлів ще не налаштовано.",
  INVALID_MANAGER: "Оберіть активного керівника.",
  REPORTING_CYCLE: "Підпорядкування не може утворювати цикл.",
  INVALID_DEPARTMENT: "Оберіть активний відділ.",
  INACTIVE_CATEGORY: "Оберіть активну категорію.",

  // Stage 4 (РБ-046 / У-039 / П-22): longer codes first — errorText takes the first code contained in the message
  BACKLOG_DEADLINE_CONFIRM: "Дедлайн буде очищено, бо в беклозі завдання не мають дедлайну. Підтвердьте перенесення.",
  BACKLOG_ACTIVE_STATE: "Спочатку поверніть завдання у «До виконання».",
  BACKLOG_NO_SPRINT: "Завдання в беклозі не належить до спринту. Перенесіть його у спринт.",
  BACKLOG_DEADLINE_REQUIRED: "Щоб вивести завдання з беклогу, вкажіть дедлайн.",
  BACKLOG_DEADLINE: "У беклозі завдання не мають дедлайну: очистьте дедлайн або оберіть спринт.",
  SPRINT_TASK_CLOSED: "Виконані та скасовані завдання лишаються у спринті, де їх завершили.",
  SPRINT_REQUIRED: "Завдання поза беклогом має належати до спринту.",
  SPRINT_CLOSED: "Цей спринт уже завершено: у нього не можна переносити завдання.",
  SPRINT_NOT_FOUND: "Спринт не знайдено. Оновіть сторінку.",
  SPRINT_PAST: "Спринт минулого місяця не створюється.",
  BACKLOG_STATE:
    "Завдання в беклозі. Спочатку перенесіть його у спринт (потрібен виконавець).",
  BACKLOG_ASSIGNEE_REQUIRED: "Щоб перенести завдання з беклогу у спринт, оберіть виконавця.",
  BACKLOG_NOT_PLANNABLE: "Завдання в Backlog не планується на дату.",
  BACKLOG_RECURRENCE: "Статус Backlog недоступний для періодичних завдань.",
  BACKLOG_URGENCY: "Термінове завдання не можна створити в Backlog.",
  INVALID_CHECKLIST: "Перевірте пункт чек-листа: текст від 1 до 2000 символів.",
  COMMENT_DELETED: "Коментар уже видалено.",
  INVALID_COMMENT: "Перевірте текст коментаря.",
  DELETE_COUNT_CHANGED:
    "Кількість підзавдань змінилася. Перевірте нове число та підтвердьте видалення ще раз.",
  TRASH_NOT_RESTORABLE:
    "Це видалення вже не можна відновити: його відновлено раніше або минуло 30 днів.",
  RECURRING_TREE_WITHOUT_RULE:
    "У дереві періодичного завдання хоча б один шаблон має мати правило повторення.",
  RECURRING_ASSIGNEE_REQUIRED:
    "Шаблон із повторенням (або підзавдання, що копіюється в екземпляри) потребує виконавця.",
  RECURRING_PARENT_INACTIVE: "Спочатку активуйте батьківський шаблон.",
  RECURRING_BACKLOG: "Статус Backlog недоступний для періодичних завдань.",
  RECURRENCE_MOVED:
    "Повторення налаштовується лише в розділі «Періодичні завдання».",
  INVALID_LEGACY_TEMPLATE: "Не знайдено старого шаблону повторення.",
  EMAIL_TAKEN: "Ця адреса електронної пошти вже використовується іншим працівником.",
  // РБ-028 (202611210001): e-mail mandatory for new employees; creation only through this form
  EMAIL_REQUIRED: "Електронна пошта обов’язкова для нового працівника.",
  EMPLOYEE_CREATE_CANONICAL: "Нового працівника додають лише через форму «Додати працівника».",
  "Manager zarządza": "Менеджер додає працівників виробництва лише у своїй локації.",
  INVALID_EMAIL: "Перевірте адресу електронної пошти.",
  EMAIL_LINKED_LOGIN: "Пошту працівника з активним входом змінює адміністратор облікових записів.",
  SELF_DEACTIVATION: "Не можна деактивувати власний обліковий запис.",
  OWNER_ONLY:
    "Лише власник може призначати, змінювати чи деактивувати власників і адміністраторів.",
  // before LAST_OWNER: the lookup takes the first code contained in the message
  LAST_OWNER_MANAGER:
    "Не можна прибрати останнього власника з «Керуванням власниками» та «Керуванням ролями». Спершу надайте ці права іншому власнику.",
  LAST_OWNER: "Не можна прибрати останнього активного власника.",
  SELF_ROLE_CHANGE: "Не можна змінити власну роль.",
  EMPLOYEE_ARCHIVED: "Архівного працівника не можна відновити тут.",
  SUBTASKS_INCOMPLETE:
    "Спочатку завершіть усі безпосередні підзавдання — лише тоді можна завершити батьківське завдання.",
  SELF_PARENT: "Завдання не може бути власним батьківським завданням.",
  PARENT_CYCLE: "Не можна призначити батьком власне підзавдання: це утворить цикл.",
  PARENT_FINAL: "Батьківське завдання вже завершене або скасоване. Оберіть активне завдання.",
  TASK_HAS_SUBTASKS:
    "У завдання є підзавдання. Спочатку перенесіть або видаліть їх — ієрархія не видаляється цілком.",
  TASK_FINAL: "Завершене або скасоване завдання змінювати не можна.",
  INVALID_ABSOLUTE_TIME: "Перевірте формат дати й часу.",
  ACTIVE_TASK_EXISTS: "У вас уже запущено таймер на іншому завданні. Спочатку зупиніть його.",
  DEPENDENCY_INCOMPLETE: "Спочатку виконайте залежні попередні завдання.",
  COMPLETION_CONFIRMATION_REQUIRED: "Підтвердьте, що завдання виконано.",
  TIMEZONE_IN_USE:
    "Зміна часового поясу потребує окремого перенесення наявних планів.",
  TASKS_DENIED: "Немає дозволу на цю дію або дані.",
  TASK_VERSION_CONFLICT: "Завдання вже змінено. Оновіть дані та повторіть дію.",
  NO_APPROVER:
    "Не призначено керівника для погодження. Зверніться до адміністратора.",
  NO_AVAILABILITY: "На цей день немає робочої зміни або вільного часу.",
  SCHEDULE_CONFLICT: "Обраний час перетинається із зайнятим інтервалом.",
  INVALID_PLAN_DATE: "Оберіть дату в межах дозволеного горизонту планування.",
  DEADLINE_CONFLICT: "Завдання не встигне до жорсткого дедлайну.",
  DEPENDENCY_PLAN_CONFLICT: "Дата суперечить плану залежних завдань.",
  TASK_NOT_READY:
    "Завдання ще не доступне: перевірте графік, оцінку часу та залежності.",
  CHECKLIST_INCOMPLETE: "Спочатку виконайте всі пункти переліку.",
  PENDING_OPERATION:
    "Попередня дія ще не підтверджена. Натисніть «Повторити дію».",
  OPERATION_CONFLICT: "Конфлікт повторної операції. Оновіть сторінку.",
  REASON_REQUIRED: "Вкажіть коротку причину.",
  TASK_STATE_CONFLICT: "Ця дія недоступна в поточному стані завдання.",
  INVALID_LOCAL_TIME:
    "Цей місцевий час неоднозначний або не існує через зміну годинника. Оберіть інший час.",
  APPROVAL_CONFLICT: "Запит уже розглянуто або план змінився.",
  RECOMMENDATION_CONFLICT: "Рекомендація застаріла. Оновіть розрахунок.",
  DEPENDENCY_CYCLE: "Залежності не можуть утворювати коло.",
  SCHEDULE_VERSION_CONFLICT: "Графік уже змінено. Оновіть дані.",
};
export const errorText = (error) =>
  tr(
    Object.entries(errors).find(([code]) =>
      String(error?.message).includes(code),
    )?.[1] ||
      "Не вдалося підтвердити дію. Перевірте з’єднання та повторіть спробу.",
  );
