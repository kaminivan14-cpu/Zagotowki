import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksIcon from "./ui/TasksIcon";
import TasksDropdownMenu from "./ui/TasksDropdownMenu";
import TasksProgressBar from "./ui/TasksProgressBar";
import PersonAvatar from "../employees/PersonAvatar";
import { StatusBadge, PriorityBadge, CategoryBadge } from "./TaskBadges";
import QuickCreateInput from "./QuickCreateInput";
import TaskStatusControl from "./TaskStatusControl";
import { statuses } from "../labels.uk";
import { canonicalStatus } from "../statusModel";
import { visibleRows, toggleExpanded, childCount } from "../taskTree";
import DepartmentChips from "./DepartmentChips";
import TagChips from "./TagChips";
import InlineCell from "./InlineCell";
import { plannedPast } from "../sprints";
import { columnLabel } from "../listColumns";
import { formatMinutes } from "../duration";
function deadlineLabel(value, zone) {
  return value
    ? new Intl.DateTimeFormat("uk-UA", { timeZone: zone, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value))
    : "—";
}
const dateLabel = (value, zone) =>
  value ? new Intl.DateTimeFormat("uk-UA", { timeZone: zone, day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value)) : "—";
// ClickUp-style nested table (РБ-007). Rows keep a stable height; children sit directly under their
// parent; context ancestors (match=false) are visually muted.
// Stage 5: `columns` (РБ-071) — the optional columns in the person's order (the column registry, src/tasks/listColumns.js);
// «Назва» is always first. Without it the Stage 4 set is rendered (status … category, «Вид» switches). `inline` (РБ-072):
// the editors of the editable cells and their save (see InlineCell); `quickRow` (РБ-073): a row under the table.
export default function TaskTreeTable({
  rows,
  expanded,
  onExpandedChange,
  zone,
  onOpen,
  onDelete,
  // РБ-020: whether the delete action is offered for a row (the server enforces the same rule).
  canDelete = () => true,
  onQuickCreate,
  run,
  busy,
  selected,
  onSelectedChange,
  compact = false,
  canCreate,
  // РБ-034: optional «Відділ» column (switched in «Вид»); Stage 5: several departments as palette chips (РБ-057 / РБ-062)
  showDepartment = false,
  // РБ-064: optional «Заплановано на» column (switched in «Вид»); a past planned date of an open task is yellow
  showPlanned = false,
  // РБ-032: in-place status change; async (task, status, reason, opts) => null | error
  onStatus,
  // Stage 4 (sprint views) — all optional; without them the table renders exactly as before:
  // progressCell(t) → the sprint-local progress (РБ-047), titleExtras(t) → «↪ N», «Виконано в спринті», contextLabel(t)
  // → «контекст · спринт Грудень», menuItems(t) → «Перемістити в спринт…», rowProps(t) → drag source props,
  // deadlineExtras(t) → the deadline / sprint mismatch mark (У-043), quickCreateArgs → extra args of the inline subtask
  progressCell,
  titleExtras,
  contextLabel,
  menuItems,
  rowProps,
  deadlineExtras,
  quickCreateArgs,
  label,
  columns,
  inline,
  sprintsById,
  footer,
}) {
  const [quick, setQuick] = useState(null),
    // Columns hidden by the responsive rules (category ≤1280px, priority ≤1100px) must not be spanned by the
    // inline «add subtask» row: a colSpan over hidden columns adds a phantom column and the row overflows the table.
    [quickSpan, setQuickSpan] = useState(8);
  const tableRef = useRef(null);
  useLayoutEffect(() => {
    if (quick == null) return undefined;
    const measure = () => {
      const cells = tableRef.current?.tHead?.rows[0]?.cells;
      if (!cells) return;
      const visible = [...cells].filter((c) => getComputedStyle(c).display !== "none").length;
      setQuickSpan(Math.max(1, visible - 1));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [quick]);
  const shown = visibleRows(rows, expanded);
  const registry = Array.isArray(columns);
  const cols = registry ? columns : ["status", "priority", "assignee", "progress", "deadline", "category", ...(showPlanned ? ["planned"] : []), ...(showDepartment ? ["departments"] : [])];
  const sprintName = (t) => {
    if (t.status === "backlog" && t.sprint_id == null) return tr("Беклог");
    const sp = sprintsById?.get?.(t.sprint_id);
    return sp ? new Intl.DateTimeFormat("uk-UA", { month: "long", year: "numeric" }).format(new Date(`${sp.month_start}T12:00:00Z`)) : t.sprint_id != null ? `#${t.sprint_id}` : "—";
  };
  const inlineProps = inline ? { ...inline, sprintLabel: inline.sprintLabel || sprintName } : null;
  // Context ancestors (match=false) are shown for orientation only: they are never selected or bulk targets (plan §4.8).
  const selectable = shown.filter((t) => t.match !== false);
  const allSelected = selectable.length > 0 && selectable.every((t) => selected.includes(t.id));
  // one cell of the registry (РБ-071); editable cells through InlineCell (РБ-072)
  const renderCell = (id, t) => {
    const cls = `tk-col-${id}`;
    switch (id) {
      case "status":
        return (
          <td className={`task-tree-status ${cls}`}>
            {onStatus && "can_status" in t ? (
              <TaskStatusControl
                task={t}
                perms={{ status: t.can_status, cancel: t.can_cancel }}
                overdue={t.overdue}
                busy={busy}
                checklistOpen={(t.checklist || []).filter((c) => !c.completed).length}
                timeRecorded={Number(t.actual_minutes) > 0}
                onSubmit={(status, reason, opts) => onStatus(t, status, reason, opts)}
                zone={zone}
                errorAction={(code) =>
                  ["SUBTASKS_INCOMPLETE", "DEPENDENCY_INCOMPLETE", "ASSIGNEE_REQUIRED"].includes(code) ? { label: tr("Відкрити завдання"), onClick: () => onOpen(t) } : null
                }
              />
            ) : (
              <StatusBadge status={t.status} overdue={t.overdue} />
            )}
          </td>
        );
      case "priority":
        return (
          <td className={cls}>
            <InlineCell row={t} field="priority" inline={inlineProps}>
              <PriorityBadge priority={t.priority} />
            </InlineCell>
          </td>
        );
      case "assignee":
        return (
          <td className={cls}>
            <InlineCell row={t} field="assignee" inline={inlineProps}>
              {t.assignee ? (
                <span className="tk-person" title={t.assignee.name}>
                  <PersonAvatar person={t.assignee} size={26} />
                  <span className="tk-truncate">{t.assignee.name}</span>
                </span>
              ) : (
                <span className="tk-muted">{tr("Не призначено")}</span>
              )}
            </InlineCell>
          </td>
        );
      case "participants":
        return (
          <td className={cls}>
            <InlineCell row={t} field="participants" inline={inlineProps}>
              {(t.participants || []).length ? (
                <span className="tk-avatar-stack" title={(t.participants || []).map((p) => p.name).join(", ")}>
                  {(t.participants || []).slice(0, 3).map((p) => (
                    <PersonAvatar key={p.id} person={p} size={22} />
                  ))}
                  {(t.participants || []).length > 3 && <span className="tk-avatar-more">+{t.participants.length - 3}</span>}
                </span>
              ) : (
                <span className="tk-muted">—</span>
              )}
            </InlineCell>
          </td>
        );
      case "progress":
        return <td className={cls}>{progressCell ? progressCell(t) : <TasksProgressBar progress={t.progress} compact label={tr("Прогрес: {name}", { name: t.title })} />}</td>;
      case "deadline":
        return (
          <td className={`${cls} ${t.overdue ? "task-tree-overdue" : ""}`.trim()}>
            <InlineCell row={t} field="deadline" inline={inlineProps}>
              <span className="task-tree-date">
                {/* РБ-050: the overdue deadline is red and carries a clock — the status itself is unchanged */}
                <TasksIcon name={t.overdue && deadlineExtras ? "clock" : "calendar"} size={14} />
                {deadlineLabel(t.deadline_at, zone)}
                {t.overdue && deadlineExtras && <span className="sr-only">{tr("прострочено")}</span>}
                {deadlineExtras?.(t)}
              </span>
            </InlineCell>
          </td>
        );
      case "category":
        return (
          <td className={cls}>
            <InlineCell row={t} field="category" inline={inlineProps}>
              <CategoryBadge category={t.category} />
            </InlineCell>
          </td>
        );
      case "planned":
        return (
          <td className={`task-tree-planned ${cls} ${plannedPast(t, zone) ? "is-late" : ""}`.trim()}>
            <InlineCell row={t} field="planned" inline={inlineProps}>
              {t.planned_for_date ? (
                <span className="task-tree-date" title={plannedPast(t, zone) ? tr("Запланована дата минула") : undefined}>
                  <TasksIcon name="calendar" size={14} />
                  {t.planned_for_date.split("-").reverse().join(".")}
                  {t.planned_for_time && ` ${String(t.planned_for_time).slice(0, 5)}`}
                  {plannedPast(t, zone) && <span className="sr-only">{tr("запланована дата минула")}</span>}
                </span>
              ) : (
                <span className="tk-muted">—</span>
              )}
            </InlineCell>
          </td>
        );
      case "departments":
        return (
          <td className={`task-tree-department ${cls}`}>
            <InlineCell row={t} field="departments" inline={inlineProps}>
              <DepartmentChips compact departments={Array.isArray(t.departments) ? t.departments : t.task_department ? [t.task_department] : []} empty={<span className="tk-muted">—</span>} />
            </InlineCell>
          </td>
        );
      case "tags":
        return (
          <td className={cls}>
            <InlineCell row={t} field="tags" inline={inlineProps}>
              <TagChips compact tags={t.tags || []} empty={<span className="tk-muted">—</span>} />
            </InlineCell>
          </td>
        );
      case "sprint":
        return (
          <td className={cls}>
            <InlineCell row={t} field="sprint" inline={inlineProps?.onSprint ? inlineProps : null}>
              <span className="tk-truncate">{sprintName(t)}</span>
            </InlineCell>
          </td>
        );
      case "estimate":
        return (
          <td className={cls}>
            <InlineCell row={t} field="estimate" inline={inlineProps}>
              <span>{t.estimated_minutes != null ? formatMinutes(t.estimated_minutes) : "—"}</span>
            </InlineCell>
          </td>
        );
      case "actual":
        return <td className={cls}>{Number(t.actual_minutes) > 0 ? formatMinutes(Math.round(Number(t.actual_minutes))) : <span className="tk-muted">—</span>}</td>;
      case "author":
        return (
          <td className={cls}>
            {t.author ? (
              <span className="tk-person" title={t.author.name}>
                <PersonAvatar person={t.author} size={22} />
                <span className="tk-truncate">{t.author.name}</span>
              </span>
            ) : (
              <span className="tk-muted">—</span>
            )}
          </td>
        );
      case "created":
        return <td className={cls}>{dateLabel(t.created_at, zone)}</td>;
      default:
        return <td className={cls} />;
    }
  };
  const toggleSelect = (id) =>
    onSelectedChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <div className={`tk-table-wrap task-tree-wrap ${compact ? "compact" : ""}`.trim()} role="region" aria-label={label || tr("Список завдань")} tabIndex={0}>
      <table ref={tableRef} className={`tk-table task-tree ${registry ? "has-columns" : ""}`.trim()} role="treegrid" aria-label={label || tr("Список завдань")} style={registry ? { "--tk-cols": cols.length } : undefined}>
        {/* One column grid for headings and cells (widths in task-list.css). */}
        <colgroup>
          <col className="col-select" />
          <col className="col-title" />
          {registry
            ? cols.map((id) => <col key={id} className={`tk-colw tk-colw-${id}`} />)
            : (
              <>
                <col className="col-status" />
                <col className="col-priority" />
                <col className="col-assignee" />
                <col className="col-progress" />
                <col className="col-deadline" />
                <col className="col-category" />
                {showPlanned && <col className="col-planned" />}
                {showDepartment && <col className="col-department" />}
              </>
            )}
          <col className="col-actions" />
        </colgroup>
        <thead>
          <tr>
            <th className="task-tree-select">
              <input
                type="checkbox"
                aria-label={tr("Вибрати сторінку")}
                checked={allSelected}
                onChange={(e) => onSelectedChange(e.target.checked ? selectable.map((t) => t.id) : [])}
              />
            </th>
            <th className="task-tree-title-col">{tr("Назва")}</th>
            {cols.map((id) => (
              <th key={id} className={`tk-col-${id} ${id === "planned" ? "task-tree-planned" : id === "departments" ? "task-tree-department" : ""}`.trim()}>
                {tr(columnLabel(id))}
              </th>
            ))}
            <th className="task-tree-actions">
              <span className="sr-only">{tr("Дії")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {shown.map((t) => {
            const kids = childCount(rows, t.id),
              hiddenKids = t.progress?.total || 0,
              open = expanded.has(t.id),
              expandable = kids > 0;
            return (
              <Fragment key={t.id}>
                <tr
                  className={`task-tree-row depth-${Math.min(t.depth, 6)} ${t.match ? "" : "is-context"} ${t.status === "completed" ? "is-completed" : ""} ${["completed", "cancelled"].includes(t.status) ? "is-closed" : ""} ${selected.includes(t.id) ? "is-selected" : ""}`.trim()}
                  aria-selected={selected.includes(t.id)}
                  role="row"
                  aria-level={t.depth + 1}
                  aria-expanded={expandable ? open : undefined}
                  {...(rowProps?.(t) || {})}
                >
                  <td className="task-tree-select">
                    <input
                      type="checkbox"
                      aria-label={tr("Вибрати: {name}", { name: t.title })}
                      checked={selected.includes(t.id)}
                      disabled={t.match === false}
                      onChange={() => toggleSelect(t.id)}
                    />
                  </td>
                  <td className="task-tree-title-col">
                    <div className="task-tree-title" style={{ "--depth": t.depth }}>
                      {t.depth > 0 && <span className="task-tree-guide" aria-hidden="true" />}
                      {expandable ? (
                        <button
                          type="button"
                          className="task-tree-toggle"
                          aria-label={(open ? tr("Згорнути: {name}") : tr("Розгорнути: {name}")).replace("{name}", t.title)}
                          aria-expanded={open}
                          onClick={() => onExpandedChange(toggleExpanded(expanded, t.id))}
                        >
                          <TasksIcon name={open ? "chevronDown" : "chevronRight"} size={16} />
                        </button>
                      ) : (
                        <span className="task-tree-toggle task-tree-toggle-empty" aria-hidden="true">
                          {hiddenKids > 0 && <TasksIcon name="subtask" size={14} />}
                        </span>
                      )}
                      <button type="button" className="task-tree-open" onClick={() => onOpen(t)} title={t.title}>
                        <span className="task-tree-id">#{t.id}</span>
                        {t.process_root && (
                          // РБ-039: root task of a process run (its steps are the subtasks)
                          <span className="task-tree-process" title={tr("Запуск процесу")}>
                            <TasksIcon name="processes" size={13} />
                            <span className="sr-only">{tr("Процес")}</span>
                          </span>
                        )}
                        {t.recurring_template_id && (
                          // РБ-024: generated instance of a recurring template
                          <span className="task-tree-recurring" title={tr("Екземпляр періодичного завдання")}>
                            <TasksIcon name="repeat" size={13} />
                            <span className="sr-only">{tr("Періодичне")}</span>
                          </span>
                        )}
                        <span className="task-tree-name">{t.title}</span>
                      </button>
                      {t.source_metadata?.recurring?.group && !t.tree_parent_id && (
                        <span className="task-tree-group" title={tr("Група періодичних завдань")}>
                          ↑ {t.source_metadata.recurring.group.title}
                        </span>
                      )}
                      {t.parent_ref && (
                        // РБ-035 / У-027: an active subtask of a hidden (closed) or unreadable-context parent is a top-level
                        // row that names its parent: «↑ #89 Назва (виконано)»
                        <button
                          type="button"
                          className="task-tree-parent-ref"
                          title={tr("Батьківське завдання: #{id} {name}", { id: t.parent_ref.id, name: t.parent_ref.title })}
                          onClick={() => onOpen({ id: t.parent_ref.id, title: t.parent_ref.title })}
                        >
                          ↑ #{t.parent_ref.id} {t.parent_ref.title}
                          {["completed", "cancelled"].includes(canonicalStatus(t.parent_ref.status)) &&
                            ` (${String(statuses[canonicalStatus(t.parent_ref.status)] || "").toLowerCase()})`}
                        </button>
                      )}
                      {titleExtras?.(t)}
                      {!t.match && <span className="task-tree-context">{contextLabel?.(t) || tr("контекст")}</span>}
                    </div>
                  </td>
                  {cols.map((id) => (
                    <Fragment key={id}>{renderCell(id, t)}</Fragment>
                  ))}
                  <td className="task-tree-actions">
                    <TasksDropdownMenu
                      label={tr("Дії: {name}", { name: t.title })}
                      items={[
                        { label: tr("Відкрити завдання"), icon: "open", onSelect: () => onOpen(t) },
                        canCreate && t.status !== "completed" && t.status !== "cancelled"
                          ? { label: tr("Додати підзавдання"), icon: "subtask", onSelect: () => { onExpandedChange(new Set([...expanded, t.id])); setQuick(t.id); } }
                          : null,
                        ...(menuItems?.(t) || []),
                        canDelete(t) ? { label: tr("Видалити завдання"), icon: "trash", danger: true, onSelect: () => onDelete(t) } : null,
                      ]}
                    />
                  </td>
                </tr>
                {quick === t.id && (
                  <tr className={`task-tree-row task-tree-quick depth-${Math.min(t.depth + 1, 6)}`}>
                    <td />
                    <td colSpan={quickSpan}>
                      <div className="task-tree-title" style={{ "--depth": t.depth + 1 }}>
                        <QuickCreateInput
                          parentId={t.id}
                          extraArgs={quickCreateArgs}
                          run={run}
                          busy={busy}
                          onCancel={() => setQuick(null)}
                          onCreated={(created) => onQuickCreate?.(created, t)}
                        />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {footer}
    </div>
  );
}
