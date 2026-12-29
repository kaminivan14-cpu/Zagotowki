import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
import TasksProgressBar from "./ui/TasksProgressBar";
import PersonAvatar from "../employees/PersonAvatar";
import { StatusBadge, PriorityBadge } from "./TaskBadges";
import TaskStatusControl from "./TaskStatusControl";
import QuickCreateInput from "./QuickCreateInput";
import TasksPopover from "./ui/TasksPopover";
import { instantLabel } from "../dateTime";
// Direct subtasks of an open task (РБ-004, РБ-010): completed children hidden by default with a
// toggle; progress always counts them. Quick create needs only a title.
// D-106: each row's status is changed in place with the same selector as the task list (`onStatus`); rows from a server
// without the selector fields (`can_status`) keep the plain badge.
// Stage 4 (РБ-047): `sprintOf(child)` names each subtask's sprint («Січень», «Беклог»); the progress stays overall.
// Stage 5 (РБ-061): the sprint is a chip; a click lists the open sprints and «Беклог» and moves that subtask by its own
// id (`onMoveSprint(child, target)` — the shared move flow: server preview, Backlog confirmation when a deadline is
// cleared, refusals for In progress / In review / On hold), without opening the subtask.
function SprintChip({ child, label, targets, onMove }) {
  const closed = ["completed", "cancelled"].includes(child.status);
  if (!onMove || closed || child.can_edit === false)
    return <small className="task-subtask-sprint">{tr("спринт: {name}", { name: label })}</small>;
  const generated = child.recurring_template_id || ["recurring", "process"].includes(child.source_type);
  return (
    <TasksPopover
      label={tr("Спринт підзавдання #{id}: {name}. Змінити", { id: child.id, name: label })}
      triggerClassName="tk-chip task-subtask-sprint is-button"
      panelClassName="task-subtask-sprint-panel"
      trigger={
        <>
          <span>{label}</span>
          <TasksIcon name="chevronDown" size={12} />
        </>
      }
    >
      <div role="menu" aria-label={tr("Перемістити в спринт")}>
        {targets
          .filter((s) => s.id !== child.sprint_id)
          .map((s) => (
            <button key={s.id} type="button" role="menuitem" className="tk-menu-item" data-popover-close onClick={() => onMove(child, s.id)}>
              {s.label}
            </button>
          ))}
        {child.status !== "backlog" && !generated && (
          <button type="button" role="menuitem" className="tk-menu-item" data-popover-close onClick={() => onMove(child, "backlog")}>
            {tr("Беклог")}
          </button>
        )}
      </div>
    </TasksPopover>
  );
}
export default function SubtasksSection({ task, items: children = [], hidden = 0, progress, canCreate, run, busy, onOpen, onStatus, zone, sprintOf, sprintTargets = [], onMoveSprint }) {
  const [showCompleted, setShowCompleted] = useState(false),
    [adding, setAdding] = useState(false);
  const completed = children.filter((c) => ["completed", "cancelled"].includes(c.status));
  const shown = showCompleted ? children : children.filter((c) => !["completed", "cancelled"].includes(c.status));
  const finished = ["completed", "cancelled"].includes(task.status) || task.deleted_at;
  return (
    // РБ-030: no subtasks → one compact line «Підзавдань поки немає — Додати підзавдання»
    <div className={`task-subtasks ${!children.length && !hidden && !adding ? "is-empty" : ""}`.trim()}>
      {(progress?.total > 0 || completed.length > 0) && (
      <div className="task-subtasks-head">
        <TasksProgressBar progress={progress} label={tr("Прогрес підзавдань")} />
        {completed.length > 0 && (
          <TasksButton size="sm" variant="link" onClick={() => setShowCompleted(!showCompleted)} aria-pressed={showCompleted}>
            {showCompleted ? tr("Сховати завершені ({n})", { n: completed.length }) : tr("Показати завершені ({n})", { n: completed.length })}
          </TasksButton>
        )}
      </div>
      )}
      {!shown.length && !adding && (
        <p className="tk-muted">{children.length ? tr("Усі підзавдання завершено.") : tr("Підзавдань поки немає.")}</p>
      )}
      <ul className="task-subtask-list">
        {shown.map((c) => (
          <li key={c.id} className={`task-subtask ${["completed", "cancelled"].includes(c.status) ? "is-done" : ""}`.trim()}>
            <TasksIcon name="subtask" size={16} className="tk-muted" />
            <button type="button" className="task-subtask-title" onClick={() => onOpen(c)}>
              <span className="task-tree-id">#{c.id}</span>
              <span className="tk-truncate">{c.title}</span>
            </button>
            {onStatus && "can_status" in c ? (
              <TaskStatusControl
                task={c}
                perms={{ status: c.can_status, cancel: c.can_cancel }}
                busy={busy}
                checklistOpen={Number(c.checklist_open) || 0}
                timeRecorded={Number(c.actual_minutes) > 0}
                onSubmit={(status, reason, opts) => onStatus(c, status, reason, opts)}
                errorAction={(code) =>
                  ["SUBTASKS_INCOMPLETE", "DEPENDENCY_INCOMPLETE", "ASSIGNEE_REQUIRED"].includes(code)
                    ? { label: tr("Відкрити підзавдання"), onClick: () => onOpen(c) }
                    : null
                }
              />
            ) : (
              <StatusBadge status={c.status} />
            )}
            <PriorityBadge priority={c.priority} />
            {c.assignee && (
              <span className="tk-person">
                <PersonAvatar person={c.assignee} size={24} />
                <span>{c.assignee.name}</span>
              </span>
            )}
            <span className="task-subtask-progress">
              <TasksProgressBar progress={c.progress} compact />
            </span>
            <small className="tk-muted task-subtask-deadline">{c.deadline_at ? instantLabel(c.deadline_at, zone) : ""}</small>
            {sprintOf && sprintOf(c) && <SprintChip child={c} label={sprintOf(c)} targets={sprintTargets} onMove={onMoveSprint} />}
          </li>
        ))}
      </ul>
      {hidden > 0 && <p className="tk-muted">{tr("Ще {n} підзавдань недоступні для перегляду.", { n: hidden })}</p>}
      {canCreate && !finished && (
        adding ? (
          <QuickCreateInput parentId={task.id} run={run} busy={busy} extraArgs={sprintOf ? { deadline_at: null } : undefined} onCreated={() => setAdding(false)} onCancel={() => setAdding(false)} />
        ) : (
          <TasksButton size="sm" variant="link" icon="plus" disabled={busy} onClick={() => setAdding(true)}>
            {tr("Додати підзавдання")}
          </TasksButton>
        )
      )}
    </div>
  );
}
