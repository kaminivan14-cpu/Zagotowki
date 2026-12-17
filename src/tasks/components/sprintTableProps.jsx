import { tr, getLocale } from "../../i18n/runtime";
import TasksIcon from "./ui/TasksIcon";
import { sprintTitle, sprintShort, deadlineOutsideSprint } from "../sprints";
import { canonicalStatus } from "../statusModel";
import { SprintProgressCell, DoneInSprintChip, TransferMark } from "./SprintParts";
// Sprint hooks for the shared TaskTreeTable: sprint-local progress, ↪ N, U-051 chip, context label with the parent's
// sprint, deadline / sprint mismatch mark (У-043), «Перемістити в спринт…», drag source, subtasks without deadline.
export function sprintTableProps({ groupKey, sprint, sprintsById, zone, onMoveMenu, dragSource }) {
  const lang = getLocale(),
    sprintId = typeof groupKey === "number" ? groupKey : null;
  return {
    progressCell: (t) => <SprintProgressCell row={t} sprintId={sprintId} sprintsById={sprintsById} />,
    titleExtras: (t) => (
      <>
        <TransferMark row={t} lang={lang} />
        <DoneInSprintChip row={t} sprintId={sprintId} sprintsById={sprintsById} />
      </>
    ),
    contextLabel: (t) =>
      t.context_other
        ? t.sprint_id != null
          ? tr("контекст · спринт {name}", { name: sprintShort(sprintsById.get(t.sprint_id), lang) })
          : t.status === "backlog"
            ? tr("контекст · беклог")
            : tr("контекст")
        : tr("контекст"),
    deadlineExtras: (t) =>
      sprint && deadlineOutsideSprint(t, sprint, zone) ? (
        <span className="sprint-deadline-warning" title={tr("Дедлайн поза місяцем спринту «{name}»", { name: sprintTitle(sprint, lang) })}>
          <TasksIcon name="alert" size={13} />
          <span className="sr-only">{tr("Дедлайн поза місяцем спринту «{name}»", { name: sprintTitle(sprint, lang) })}</span>
        </span>
      ) : null,
    menuItems: (t) =>
      onMoveMenu && t.match !== false && t.can_edit && !["completed", "cancelled"].includes(canonicalStatus(t.status))
        ? [{ label: tr("Перемістити в спринт…"), icon: "calendar", onSelect: () => onMoveMenu(t, groupKey) }]
        : [],
    rowProps: dragSource ? (t) => dragSource(t, groupKey) : undefined,
    quickCreateArgs: { deadline_at: null },
  };
}
