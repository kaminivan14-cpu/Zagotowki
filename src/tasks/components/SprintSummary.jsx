import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
import { statuses } from "../labels.uk";
import { formatMinutes } from "../duration";
// РБ-078 «Підсумки» over the list (collapsed by default, the state is saved per page, РБ-076). The figures are computed from
// exactly the rows the list counts (the same server data, the same filters, view mode and period; every task once, not
// only the visible page). A figure that names a set of tasks applies it as a filter: a status → «Статус», «Прострочені» →
// the Overdue tab, «Без виконавця» → «Виконавець: Не вказано». Time totals and the completion share filter nothing.
const ORDER = ["backlog", "todo", "in_progress", "review", "on_hold", "completed", "cancelled"];
export default function SprintSummary({ summary, open, onToggle, onStatus, onOverdue, onUnassigned, completionLabel }) {
  return (
    <section className={`sprint-summary ${open ? "is-open" : ""}`.trim()} aria-label={tr("Підсумки")}>
      <TasksButton size="sm" variant="ghost" icon={open ? "chevronDown" : "chevronRight"} aria-expanded={open} onClick={onToggle} className="sprint-summary-toggle">
        {open ? tr("Сховати підсумки") : tr("Показати підсумки")}
      </TasksButton>
      {open && summary && (
        <div className="sprint-summary-body">
          <dl className="sprint-summary-grid">
            <div className="sprint-summary-item is-wide">
              <dt>{tr("За статусами")}</dt>
              <dd className="sprint-summary-statuses">
                {ORDER.filter((s) => summary.byStatus[s]).map((s) => (
                  <button key={s} type="button" className="tk-chip sprint-summary-status" onClick={() => onStatus(s)} title={tr("Показати: {name}", { name: statuses[s] })}>
                    {statuses[s]} <strong>{summary.byStatus[s]}</strong>
                  </button>
                ))}
                {!summary.total && <span className="tk-muted">{tr("Немає завдань")}</span>}
              </dd>
            </div>
            <div className="sprint-summary-item">
              <dt>{tr("Прострочені")}</dt>
              <dd>
                <button type="button" className={`sprint-summary-figure ${summary.overdue ? "is-danger" : ""}`.trim()} onClick={onOverdue} disabled={!summary.overdue}>
                  {summary.overdue}
                </button>
              </dd>
            </div>
            <div className="sprint-summary-item">
              <dt>{completionLabel}</dt>
              <dd>
                <span className="sprint-summary-figure">{summary.completion.total ? `${summary.completion.percent}%` : "—"}</span>
                <small className="tk-muted">{tr("{done} з {total}", { done: summary.completion.done, total: summary.completion.total })}</small>
              </dd>
            </div>
            <div className="sprint-summary-item">
              <dt>{tr("Орієнтовний час")}</dt>
              <dd>
                <span className="sprint-summary-figure">{formatMinutes(summary.estimate)}</span>
              </dd>
            </div>
            <div className="sprint-summary-item">
              <dt>{tr("Фактичний час")}</dt>
              <dd>
                <span className="sprint-summary-figure">{formatMinutes(Math.round(summary.actual))}</span>
              </dd>
            </div>
            <div className="sprint-summary-item">
              <dt>{tr("Без виконавця")}</dt>
              <dd>
                <button type="button" className="sprint-summary-figure" onClick={onUnassigned} disabled={!summary.unassigned}>
                  {summary.unassigned}
                </button>
              </dd>
            </div>
          </dl>
          <p className="tk-muted sprint-summary-note">
            <TasksIcon name="info" size={13} /> {tr("Цифри враховують поточні фільтри та період. Кожне завдання — один раз (батьківські й підзавдання окремо); фактичний час — записи самого завдання.")}
          </p>
        </div>
      )}
    </section>
  );
}
