import { tr } from "../../i18n/runtime";
import TasksBadge from "./ui/TasksBadge";
import TasksIcon from "./ui/TasksIcon";
import { priorities, statuses } from "../labels.uk";
import { canonicalStatus, SPECIAL } from "../statusModel";
// Task-specific pills built on the shared TasksBadge: status, priority, category.
const statusTone = {
  backlog: "neutral",
  todo: "blue",
  in_progress: "amber",
  review: "purple",
  completed: "green",
  on_hold: "pink",
  cancelled: "gray",
  draft: "gray",
  pending_approval: "purple",
  blocked: "red",
};
// Special statuses (Призупинено / Скасовано) are drawn outlined so they never read as one of the five steps (РБ-032).
// `suffix` joins a note into the same pill («Виконано · Лютий», the sprint history «Зараз»).
export function StatusBadge({ status, overdue = false, deleted = false, suffix }) {
  const code = canonicalStatus(status);
  if (deleted)
    return (
      <TasksBadge tone="gray" dot>
        {tr("Видалено")}
      </TasksBadge>
    );
  // Stage 4 РБ-050 / У-045: overdue is not a status — no «Прострочено» chip anywhere (list, board, card); the real status
  // stays and the deadline itself is red (with a clock). `overdue` is still accepted from older callers and ignored.
  void overdue;
  return (
    <TasksBadge tone={statusTone[code] || "neutral"} dot className={SPECIAL.includes(code) ? "task-status-special" : undefined}>
      {statuses[code] || code}
      {suffix ? ` · ${suffix}` : null}
    </TasksBadge>
  );
}
const priorityIcon = { critical: "arrowUp", high: "arrowUp", medium: "minus", low: "arrowDown" };
export function PriorityBadge({ priority }) {
  return (
    <span className={`task-priority priority-${priority}`}>
      <TasksIcon name={priorityIcon[priority] || "minus"} size={14} />
      {priorities[priority] || priority}
    </span>
  );
}
const tones = ["neutral", "blue", "purple", "amber", "green", "pink", "teal"];
export function CategoryBadge({ category }) {
  if (!category) return <TasksBadge tone="gray">{tr("Без категорії")}</TasksBadge>;
  return <TasksBadge tone={tones[(Number(category.id) || 0) % tones.length]}>{category.name}</TasksBadge>;
}
