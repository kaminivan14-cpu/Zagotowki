// Role directory known to the client (РБ-055): the names of roles created in «Доступи» (custom-<n>) and the active
// state of every role, from tasks_context.roles / tasks_roles. System roles keep their localised labels (labels.js).
let roles = [];
const CUSTOM = /^custom-\d+$/;
export function setRoleDirectory(list) {
  if (Array.isArray(list)) roles = list.map((r) => ({ role: r.role, name: r.name || null, system: Boolean(r.system), active: r.active !== false }));
}
export const roleDirectory = () => roles;
export const isCustomRole = (role) => CUSTOM.test(String(role || ""));
export const customRoleName = (role) => roles.find((r) => r.role === role)?.name || null;
export const roleActive = (role) => roles.find((r) => r.role === role)?.active !== false;
// active roles created in «Доступи», in creation order (codes grow)
export const activeCustomRoles = () => roles.filter((r) => !r.system && r.active && isCustomRole(r.role)).map((r) => r.role);
