import { tr } from "../i18n/runtime.js";
import { canAssignRole } from "./session.js";
import { activeCustomRoles, isCustomRole } from "../tasks/admin/roleRegistry.js";
// РБ-028: the one way to create an employee — the canonical admin_employee_save command (server: e-mail mandatory,
// normalised, unique; legacy auth_save_employee creation is closed by migration 202611210001). Shared by the Work
// admin panel (full form for tasks.admin, manager mode for employees.manage) through EmployeeCreateForm.
export const PRODUCTION_ROLES = [
  "crafter",
  "sushi-master",
  "shift-manager",
  "su-chef",
];
export const OFFICE_ROLES = [
  "owner",
  "administrator",
  "director",
  "manager",
  "expert",
  "specialist",
];
const NO_LOCATION_ROLES = [
  "owner",
  "administrator",
  "director",
  "expert",
  "specialist",
];
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Roles this actor may give a new employee (the server re-checks every one of them).
export function creatableRoles(actor) {
  if (actor?.role === "manager") return [...PRODUCTION_ROLES];
  if (!["owner", "administrator"].includes(actor?.role)) return [];
  // РБ-055: active roles created in «Доступи» are offered too (task-type: no location)
  return [...OFFICE_ROLES, ...activeCustomRoles(), ...PRODUCTION_ROLES].filter((role) =>
    canAssignRole(actor, role),
  );
}
export const roleNeedsLocation = (role) => !NO_LOCATION_ROLES.includes(role) && !isCustomRole(role);
// A manager adds production employees to the own location only, without organisation-structure fields.
export const isManagerMode = (actor) => actor?.role === "manager";

export function newEmployeeValues(actor, defaultRole) {
  const roles = creatableRoles(actor);
  return {
    name: "",
    email: "",
    role: roles.includes(defaultRole) ? defaultRole : roles[0] || "",
    location_id: isManagerMode(actor) ? (actor.location_id ?? "") : "",
    position: "",
    active: true,
    department_id: null,
    production_role: null,
    manager_id: null,
  };
}

// Messages that belong to the e-mail field — client checks and the mapped server codes EMAIL_REQUIRED, INVALID_EMAIL,
// EMAIL_TAKEN, EMAIL_LINKED_LOGIN (src/tasks/client.js) — shown directly under the field.
export const emailErrorMessages = () =>
  [
    "Електронна пошта обов’язкова для нового працівника.",
    "Перевірте адресу електронної пошти.",
    "Ця адреса електронної пошти вже використовується іншим працівником.",
    "Пошту працівника з активним входом змінює адміністратор облікових записів.",
  ].map((m) => tr(m));

// Client-side check before the request (same rules as the server; the server stays the gate). Returns a message or "".
export function validateNewEmployee(values, actor) {
  const email = String(values.email ?? "").trim();
  if (!String(values.name ?? "").trim()) return tr("Вкажіть ім’я працівника.");
  if (!email) return tr("Електронна пошта обов’язкова для нового працівника.");
  if (!EMAIL_PATTERN.test(email) || email.length > 254)
    return tr("Перевірте адресу електронної пошти.");
  if (!creatableRoles(actor).includes(values.role))
    return tr("Немає дозволу на цю дію або дані.");
  if (roleNeedsLocation(values.role) && !values.location_id)
    return tr("Оберіть локацію.");
  if (
    isManagerMode(actor) &&
    String(values.location_id) !== String(actor.location_id)
  )
    return tr("Менеджер додає працівників виробництва лише у своїй локації.");
  return "";
}

// p_args of tasks_command('admin_employee_save') for a new employee.
export function newEmployeePayload(values, actor, { structure = false } = {}) {
  const payload = {
    id: null,
    name: String(values.name).trim(),
    email: String(values.email).trim(),
    role: values.role,
    active: Boolean(values.active),
    location_id: isManagerMode(actor)
      ? actor.location_id
      : Number(values.location_id) || null,
    position: String(values.position ?? "").trim() || null,
  };
  if (structure && !isManagerMode(actor)) {
    payload.department_id = values.department_id || null;
    payload.production_role = values.production_role || null;
    payload.manager_id = values.manager_id || null;
  }
  return payload;
}
