import { useState } from "react";
import { tr, getLocale } from "../../i18n/runtime";
import TasksIcon from "./ui/TasksIcon";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import PersonAvatar from "../employees/PersonAvatar";
import { PriorityBadge, StatusBadge } from "./TaskBadges";
import { errorText } from "../client";
import { statuses } from "../labels.uk";
import { boardColumns, boardDropProblem, sprintProgress, localDay, dmy, rowType, windowOf } from "../sprints";
import { statusReasons } from "../statusModel";
import { TransferMark, DoneInSprintChip } from "./SprintParts";
// РБ-044 Kanban board: До виконання · В роботі · На перевірці · Виконано, «Призупинено» on the right only when it has
// cards (П-19); Cancelled and Backlog are never columns (У-039 / У-041). A card goes forward one column, back to any
// earlier one (У-021); other columns are inactive while dragging. The card carries what РБ-044 lists — number, title,
// assignee, priority, deadline, subtask progress, parent — as in the mock-up; the keyboard / touch path to a status is
// the card itself (its title opens the task, the status selector is there). The server validates every change.
function Card({ row, lane, sprintsById, zone, onOpen, onDragStart, onDragEnd, dragging }) {
  const p = sprintProgress(row, lane.sprintId, sprintsById);
  return (
    <article
      className={`sprint-card-item ${dragging ? "is-dragging" : ""} ${row.overdue ? "is-overdue" : ""} ${row.status === "completed" ? "is-done" : ""}`.trim()}
      draggable={Boolean(row.can_status)}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", `#${row.id}`);
        onDragStart(row);
      }}
      onDragEnd={onDragEnd}
      aria-label={tr("Завдання #{id}: {name}", { id: row.id, name: row.title })}
    >
      <div className="sprint-card-head">
        <button type="button" className="sprint-card-title" onClick={() => onOpen(row)} title={row.title}>
          {rowType(row) === "recurring" && <TasksIcon name="repeat" size={13} className="sprint-card-kind" />}
          {rowType(row) === "process" && <TasksIcon name="processes" size={13} className="sprint-card-kind" />}
          <span className="task-tree-id">#{row.id}</span> {row.title}
        </button>
        <TransferMark row={row} lang={getLocale()} />
        <DoneInSprintChip row={row} sprintId={lane.sprintId} sprintsById={sprintsById} />
      </div>
      {row.parent_ref && <span className="sprint-card-parent" title={row.parent_ref.title}>↑ #{row.parent_ref.id} {row.parent_ref.title}</span>}
      <div className="sprint-card-meta">
        {row.assignee ? <PersonAvatar person={row.assignee} size={22} /> : <span className="tk-muted">—</span>}
        {row.status !== "completed" && <PriorityBadge priority={row.priority} />}
        {p && <span className="sprint-card-progress" title={p.tooltip}>{p.label}</span>}
        {row.deadline_at && (
          <span className={`sprint-card-deadline ${row.overdue ? "is-overdue" : ""}`.trim()}>
            {row.overdue && <TasksIcon name="clock" size={13} />}
            {dmy(localDay(row.deadline_at, zone)).slice(0, 5)}
            {row.overdue && <span className="sr-only">{tr("прострочено")}</span>}
          </span>
        )}
      </div>
    </article>
  );
}
const PAGE = 10; // cards per column at a time (owner 2026-12-16)
export default function SprintBoard({ lanes, sprintsById, zone, onOpen, onStatus }) {
  const [drag, setDrag] = useState(null),
    [over, setOver] = useState(null),
    // first visible card of every column (10 at a time, ▲ / ▼): no endless columns
    [offsets, setOffsets] = useState({}),
    // «Без дедлайну» swimlanes fold like the list block (РБ-051)
    [folded, setFolded] = useState(() => new Set()),
    [confirm, setConfirm] = useState(null),
    [failure, setFailure] = useState(null);
  // the same columns in every lane (On hold when any lane has paused cards)
  const anyPaused = lanes.some((l) => l.rows.some((r) => r.status === "on_hold"));
  const columns = boardColumns(anyPaused ? [{ status: "on_hold" }] : []).map((c) => c.status);
  const send = async (row, status) => {
    const err = await onStatus(row, status);
    if (err) setFailure({ row, status, text: errorText(err) });
  };
  const drop = (row, status) => {
    const open = (row.checklist || []).filter((c) => !c.completed).length;
    if (status === "completed" && (open > 0 || !(Number(row.actual_minutes) > 0))) setConfirm({ row, status, open });
    else void send(row, status);
  };
  return (
    <div className="sprint-board" role="region" aria-label={tr("Дошка спринту")}>
      {lanes.map((lane) => {
        const cols = boardColumns(lane.rows);
        const byStatus = Object.fromEntries(cols.map((c) => [c.status, c.rows]));
        return (
          <div key={lane.key} className={`sprint-lane ${lane.tone || ""} ${lane.kind === "nodeadline" ? "is-nodeadline" : ""} ${lane.title ? "" : "is-plain"}`.trim()}>
            {lane.title && (
              <div className="sprint-lane-head">
                {lane.kind === "nodeadline" ? (
                  <button
                    type="button"
                    className="sprint-lane-toggle"
                    aria-expanded={!folded.has(lane.key)}
                    onClick={() => setFolded((f) => { const n = new Set(f); if (n.has(lane.key)) n.delete(lane.key); else n.add(lane.key); return n; })}
                  >
                    <TasksIcon name={folded.has(lane.key) ? "chevronRight" : "chevronDown"} size={15} />
                    <strong>{lane.title}</strong>
                  </button>
                ) : (
                  <strong>{lane.title}</strong>
                )}
                {lane.note && <span className="tk-muted"> — {lane.note}</span>}
              </div>
            )}
            {!folded.has(lane.key) && (
            <div className="sprint-columns" style={{ "--cols": columns.length }}>
              {columns.map((status) => {
                const cards = byStatus[status] || [];
                const problem = drag && drag.lane === lane.key ? boardDropProblem(drag.row, status) : null;
                const allowed = drag && drag.lane === lane.key && problem === null;
                const blocked = drag && (drag.lane !== lane.key || (problem && problem !== "SAME"));
                return (
                  <div
                    key={status}
                    data-status={status}
                    className={`sprint-column ${allowed ? "is-allowed" : ""} ${blocked ? "is-blocked" : ""} ${over === `${lane.key}:${status}` && allowed ? "is-over" : ""}`.trim()}
                    aria-disabled={blocked || undefined}
                    title={blocked && problem && statusReasons[problem] ? tr(statusReasons[problem]) : undefined}
                    onDragOver={(e) => {
                      if (!allowed) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      setOver(`${lane.key}:${status}`);
                    }}
                    onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      const d = drag;
                      setDrag(null);
                      setOver(null);
                      if (d && d.lane === lane.key && boardDropProblem(d.row, status) === null) drop(d.row, status);
                    }}
                  >
                    <div className="sprint-column-head">
                      <StatusBadge status={status} />
                      <span className="tk-tab-count">{cards.length}</span>
                    </div>
                    {(() => {
                      const key = `${lane.key}:${status}`,
                        win = windowOf(cards, offsets[key] || 0, PAGE);
                      return (
                        <>
                          {win.items.map((row) => (
                      <Card
                        key={row.id}
                        row={row}
                        lane={lane}
                        sprintsById={sprintsById}
                        zone={zone}
                        onOpen={onOpen}
                        dragging={drag?.row.id === row.id}
                        onDragStart={(r) => setDrag({ row: r, lane: lane.key })}
                        onDragEnd={() => {
                          setDrag(null);
                          setOver(null);
                        }}
                      />
                          ))}
                          {(win.prev || win.next) && (
                            <div className="sprint-column-pager" role="group" aria-label={tr("Картки колонки")}>
                              <button type="button" disabled={!win.prev} aria-label={tr("Попередні картки")} onClick={() => setOffsets((o) => ({ ...o, [key]: win.from - PAGE }))}>
                                <TasksIcon name="chevronUp" size={16} />
                              </button>
                              <span>{tr("{from}–{to} з {total}", { from: win.from + 1, to: win.to, total: win.total })}</span>
                              <button type="button" disabled={!win.next} aria-label={tr("Наступні картки")} onClick={() => setOffsets((o) => ({ ...o, [key]: win.from + PAGE }))}>
                                <TasksIcon name="chevronDown" size={16} />
                              </button>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
            )}
          </div>
        );
      })}
      {confirm && (
        <TasksConfirmationDialog
          title={tr("Завершити завдання?")}
          text={confirm.open > 0 ? tr("У чек-листі {n} невиконаних пунктів. Все одно завершити?", { n: confirm.open }) : tr("Завершити завдання?")}
          details={!(Number(confirm.row.actual_minutes) > 0) ? <p className="tk-muted">{tr("Додатковий час не буде записано")}</p> : null}
          confirmLabel={tr("Завершити")}
          onConfirm={() => {
            const c = confirm;
            setConfirm(null);
            void send(c.row, c.status);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
      {failure && (
        <TasksConfirmationDialog
          title={tr("Статус не змінено: {status}", { status: statuses[failure.status] || failure.status })}
          text={failure.text}
          informational
          confirmLabel={tr("Зрозуміло")}
          onConfirm={() => setFailure(null)}
          onCancel={() => setFailure(null)}
        />
      )}
    </div>
  );
}
