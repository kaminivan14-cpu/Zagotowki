import { canonicalStatus } from "./statusModel.js";
// РБ-072: editing a cell of the list sends exactly the command of the same field in the task card (same rights, version
// check, active-record and backlog / deadline rules on the server). Pure helpers, unit-tested.
export const INLINE_FIELDS = ["priority", "assignee", "participants", "departments", "category", "tags", "deadline", "planned", "estimate", "sprint"];
// may the row's cell be edited by this person? (the server checks again; a read-only cell is not interactive)
export function inlineEditable(row, field) {
  if (!row || row.match === false || row.deleted_at) return false;
  if (["completed", "cancelled"].includes(canonicalStatus(row.status))) return false;
  if (field === "assignee") return Boolean(row.can_assign);
  if (field === "planned") return Boolean(row.can_planned ?? row.can_edit);
  return Boolean(row.can_edit);
}
// the command of the card for `field` with the new `value` → [action, args]
export function inlineCommand(row, field, value) {
  const base = { task_id: row.id, version: row.version };
  switch (field) {
    case "priority":
      return ["update", { ...base, priority: value }];
    case "assignee":
      return ["assign", { ...base, assigned_to_employee_id: Number(value) }];
    case "participants":
      return ["set_participants", { ...base, participant_ids: (value || []).map(Number) }];
    case "departments":
      return ["set_departments", { ...base, department_ids: (value || []).map(Number) }];
    case "category":
      return ["update", { ...base, category_id: value == null || value === "" ? null : Number(value) }];
    case "tags":
      return ["set_tags", { ...base, tag_ids: (value || []).map(Number) }];
    case "deadline":
      return ["update", { ...base, deadline_at: value || null }];
    case "planned":
      return ["set_planned_for", { ...base, date: value?.date || null, time: value?.date ? value?.time || null : null }];
    case "estimate":
      return ["update", { ...base, estimated_minutes: value == null ? null : Number(value) }];
    default:
      throw new Error(`INLINE_FIELD ${field}`);
  }
}
// the value of the row for `field` (what the editor starts from)
export function inlineValue(row, field) {
  switch (field) {
    case "priority": return row.priority;
    case "assignee": return row.assigned_to_employee_id ?? null;
    case "participants": return (row.participants || []).map((p) => Number(p.id));
    case "departments": return Array.isArray(row.departments) ? row.departments.map((d) => Number(d.id)) : row.task_department_id != null ? [Number(row.task_department_id)] : [];
    case "category": return row.category_id ?? null;
    case "tags": return (row.tags || []).map((t) => Number(t.id));
    case "deadline": return row.deadline_at || null;
    case "planned": return row.planned_for_date ? { date: row.planned_for_date, time: row.planned_for_time ? String(row.planned_for_time).slice(0, 5) : "" } : null;
    case "estimate": return row.estimated_minutes ?? null;
    default: return null;
  }
}
