import { tr } from "../../i18n/runtime";
import { DEPARTMENT_COLORS } from "../departments";
// РБ-077: a tag chip (the palette of РБ-057), «(неактивний)» for a deactivated tag that is still on the task (У-055).
export function TagChip({ tag, onRemove, compact = false }) {
  if (!tag) return null;
  const inactive = tag.active === false;
  return (
    <span className={`tk-tag-chip tk-dept-${DEPARTMENT_COLORS.includes(tag.color) ? tag.color : "slate"} ${inactive ? "is-inactive" : ""} ${compact ? "is-compact" : ""}`.trim()} title={tag.name}>
      <span className="tk-tag-chip-name">#{tag.name}</span>
      {inactive && <span className="tk-dept-chip-note">{tr("(неактивний)")}</span>}
      {onRemove && (
        <button type="button" className="tk-dept-chip-remove" aria-label={tr("Прибрати тег {name}", { name: tag.name })} onClick={onRemove}>
          ×
        </button>
      )}
    </span>
  );
}
export default function TagChips({ tags = [], compact = false, empty = null }) {
  if (!tags.length) return empty;
  return (
    <span className="tk-tag-chips">
      {tags.map((t) => (
        <TagChip key={t.id} tag={t} compact={compact} />
      ))}
    </span>
  );
}
