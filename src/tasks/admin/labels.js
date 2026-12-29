import { localized, tr } from "../../i18n/runtime.js";
import { customRoleName, roleDirectory } from "./roleRegistry.js";
export const systemRoles = localized({
  owner: "Власник",
  administrator: "Адміністратор",
  director: "Директор",
  manager: "Менеджер",
  expert: "Фахівець",
  specialist: "Спеціаліст",
});
export const productionRoles = localized({
  "su-chef": "Су-шеф",
  "shift-manager": "Керівник зміни",
  "sushi-master": "Суші-майстер",
  crafter: "Працівник виробництва",
  employee: "Працівник",
});
export const resultTypes = localized({
  done: "Виконано",
  comment: "Коментар",
  photo: "Фото",
  file: "Файл",
  link: "Посилання",
  number: "Число",
  approval: "Підтвердження іншої особи",
});
export const adminTabs = localized({
  employees: "Працівники",
  structure: "Структура",
  access: "Доступи",
  dictionaries: "Довідники",
});
// Stage 5 (РБ-055): a role created in «Доступи» shows its stored name; a renamed system role its new name
export const roleName = (role) =>
  customRoleName(role) || systemRoles[role] || productionRoles[role] || tr("Інша роль");
export const roleIsKnown = (role) => Boolean(systemRoles[role] || productionRoles[role] || roleDirectory().some((r) => r.role === role));
export const capabilityName = (code) =>
  ({
    "orders.cut": "Нарізання замовлень",
    "orders.dispatch": "Розподіл замовлень",
    "orders.finance": "Фінанси замовлень",
    "orders.history.local": "Історія замовлень локації",
    "orders.history.own": "Власна історія замовлень",
    "orders.issue": "Видача замовлень",
    "orders.rates.manage": "Керування ставками",
    "orders.test.generate": "Тестовий генератор замовлень",
    "orders.work": "Робота із замовленнями",
    "production.history": "Історія заготівок",
    "production.plan.manage": "Керування планами заготівок",
    "production.work.today": "Виробництво заготівок сьогодні",
    "worktime.read.all": "Перегляд часу всіх працівників",
    "worktime.read.scope": "Перегляд часу в межах доступу",
    "tasks.access": "Вхід до модуля роботи",
    "roles.manage": "Керування ролями",
    "tasks.admin": "Адміністрування роботи",
    "tasks.create.self": "Власні завдання",
    "tasks.create.request": "Запити на створення",
    "tasks.plan.self": "Власне планування",
    "tasks.assign": "Призначення завдань",
    "tasks.read.scope": "Перегляд завдань у межах доступу",
    "tasks.plan.scope": "Планування в межах доступу",
    "tasks.report.scope": "Звіти в межах доступу",
    "tasks.approve": "Погодження завдань",
    "tasks.schedule.manage": "Керування графіком",
    "employees.read": "Перегляд працівників",
    "employees.manage": "Керування працівниками",
    "dictionaries.read": "Перегляд довідників",
    "dictionaries.manage": "Керування довідниками",
    "processes.read": "Перегляд процесів",
    "processes.manage": "Конструктор процесів",
    "processes.launch": "Запуск процесів",
    "worktime.self": "Власний час роботи",
    "worktime.access": "Перегляд часу роботи",
    "worktime.correct": "Коригування часу роботи",
    "worktime.export": "Експорт часу роботи",
    "orders.access": "Вхід до замовлень",
    "production.access": "Вхід до заготівок",
    "products.manage": "Керування продуктами",
    "recipes.manage": "Керування рецептами",
    "locations.manage": "Керування локаціями",
    "access.owner.manage": "Керування власниками (лише власник)",
    "access.admin.manage": "Призначення адміністраторів (лише власник)",
  })[code] || "Додатковий дозвіл іншого модуля";
export const blankTask = () => ({
  key: crypto.randomUUID(),
  title: "Нове завдання",
  description: "",
  instruction: "",
  priority: "medium",
  estimated_minutes: 30,
  offset_days: 0,
  relative_to: null,
  depends_on: [],
  parallel: true,
  result_type: "done",
  checklist: [],
  attachments: [],
  requires_confirmation: false,
  required_file: false,
});
// A new template starts in the current assignment format (schema 3: business positions), so it is never treated as
// a legacy (system-role) version.
export const blankProcess = () => ({
  name: "Новий процес",
  description: "",
  instruction: "",
  launch_condition: "",
  start_offset_days: 0,
  schema_version: 3,
  responsible_position: "",
  involved_positions: [],
  goal: "",
  expected_result: "",
  launch_type: "manual",
  sequential_stages: false,
  attachments: [],
  stages: [],
});
