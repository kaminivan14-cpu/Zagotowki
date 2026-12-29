import { tr } from "../../i18n/runtime";
import { DEPARTMENT_COLORS } from "../departments";
// РБ-057: one chip look for a department everywhere (task lists, card, filters, forms): the palette colour of the
// department (12 calm tones with readable text, light and dark theme in tasks-ui.css), «(неактивний)» for an archived one.
export function DepartmentChip({ department, onRemove, compact = false }) {
  if (!department) return null;
  const inactive = department.archived || department.active === false;
  return (
    <span className={`tk-dept-chip tk-dept-${DEPARTMENT_COLORS.includes(department.color) ? department.color : "slate"} ${inactive ? "is-inactive" : ""} ${compact ? "is-compact" : ""}`.trim()} title={department.name}>
      <span className="tk-dept-chip-name">{department.name}</span>
      {inactive && <span className="tk-dept-chip-note">{tr("(неактивний)")}</span>}
      {onRemove && (
        <button type="button" className="tk-dept-chip-remove" aria-label={tr("Прибрати відділ {name}", { name: department.name })} onClick={onRemove}>
          ×
        </button>
      )}
    </span>
  );
}
export default function DepartmentChips({ departments = [], compact = false, empty = null }) {
  if (!departments.length) return empty;
  return (
    <span className="tk-dept-chips">
      {departments.map((d) => (
        <DepartmentChip key={d.id} department={d} compact={compact} />
      ))}
    </span>
  );
}
