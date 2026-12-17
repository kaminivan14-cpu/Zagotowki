import { useEffect, useMemo, useState } from "react";
import { tr, getLocale } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import { read, errorText } from "../client";
import TasksButton from "../components/ui/TasksButton";
import TasksIcon from "../components/ui/TasksIcon";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import PersonAvatar from "../employees/PersonAvatar";
import { StatusBadge } from "../components/TaskBadges";
import { ViewModeTitle } from "../components/SprintParts";
import SprintToolbar from "../components/SprintToolbar";
import { useSprintPage } from "../components/useSprintPage";
import { rowFilter, peopleCounts, typeCounts, sprintTitle, sprintShort, sprintRange, quarterLabel, dmy, localDay, rowType, sprintToneOf } from "../sprints";
import { canonicalStatus } from "../statusModel";
import { statuses } from "../labels.uk";
import { asRow, historyItems, historySummary } from "../sprintHistory";
import "../components/sprints.css";
// РБ-053 «Історія спринтів»: completed sprints newest first, grouped by quarter. Each card shows the close-time summary
// and groups of the immutable snapshot (Task_sprint_snapshots) joined to the task as it is NOW (title, status, sprint).
// Only tasks the caller can read (and not in the trash) are listed, so the numbers are those of the visible tasks.

const fmt = (v, zone) => (v ? dmy(localDay(v, zone)) : "—");
function TaskName({ item, onOpen }) {
  return (
    <span className="sprint-history-name">
      <button type="button" className="task-tree-open" onClick={() => onOpen({ id: item.task_id, title: item.title })}>
        <span className="task-tree-id">#{item.task_id}</span>
        {rowType(item) === "recurring" && <TasksIcon name="repeat" size={13} />}
        {rowType(item) === "process" && <TasksIcon name="processes" size={13} />}
        <span className="task-tree-name">{item.title}</span>
      </button>
      {item.parent_ref && (
        <button type="button" className="task-tree-parent-ref" onClick={() => onOpen({ id: item.parent_ref.id, title: item.parent_ref.title })}>
          ↑ #{item.parent_ref.id} {item.parent_ref.title}
        </button>
      )}
    </span>
  );
}
const Person = ({ p }) => (p ? <span className="tk-person"><PersonAvatar person={p} size={22} /><span className="tk-truncate">{p.name}</span></span> : <span className="tk-muted">—</span>);
function HistoryGroup({ title, items, columns, collapsed = false, limit = 10 }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, limit);
  const table = (
    <div className="tk-table-wrap">
      <table className="tk-table sprint-history-table">
        <thead>
          <tr>{columns.map((c) => <th key={c[0]}>{c[0]}</th>)}</tr>
        </thead>
        <tbody>
          {shown.map((i) => (
            <tr key={`${i.group}-${i.task_id}`}>{columns.map((c) => <td key={c[0]}>{c[1](i)}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {items.length > limit && !all && (
        <TasksButton size="sm" variant="link" onClick={() => setAll(true)}>
          {tr("Показати всі {n}", { n: items.length })}
        </TasksButton>
      )}
    </div>
  );
  return collapsed ? (
    <details className="sprint-history-group">
      <summary>
        <strong>{title} · {items.length}</strong> <span className="tk-muted">— {tr("перенесені в інший спринт або беклог під час місяця")}</span>
      </summary>
      {table}
    </details>
  ) : (
    <div className="sprint-history-group">
      <h4>{title} · {items.length}</h4>
      {table}
    </div>
  );
}
export function SprintHistoryCard({ sprint, items, summary, compact = false, onOpen, zone, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen && !compact);
  const lang = getLocale();
  const closed = sprint.closed_at ? fmt(sprint.closed_at, zone) : "—";
  // У-032: Cancelled is outside the percent — «виконано X з Y» counts done + moved only
  const line = tr("Закрито {date} · виконано {done} з {counted} ({percent}%) · перенесено {moved} · скасовано {cancelled}", {
    date: closed.slice(0, 5), done: summary.done, counted: summary.counted, percent: summary.percent ?? "—", moved: summary.moved, cancelled: summary.cancelled,
  });
  const to = (i) => (i.to_sprint ? `→ ${sprintTitle(i.to_sprint, lang)}` : `→ ${tr("Беклог")}`);
  // «Зараз» — one pill: the status now and the sprint it is in («Виконано · Лютий»)
  const now = (i) => <StatusBadge status={i.current_status} suffix={i.current_sprint ? sprintShort(i.current_sprint, lang) : undefined} />;
  return (
    <section className={`sprint-section sprint-history-card ${sprintToneOf(sprint)} ${open ? "is-open" : "is-collapsed"}`.trim()} aria-labelledby={`hist-${sprint.id}`}>
      <header className="sprint-head">
        <button type="button" className="sprint-toggle" aria-expanded={open} onClick={() => setOpen(!open)} disabled={!items}>
          <TasksIcon name={open ? "chevronDown" : "chevronRight"} size={16} />
          <span className="sr-only">{open ? tr("Згорнути") : tr("Розгорнути")}</span>
        </button>
        <div className="sprint-head-title">
          <h3 id={`hist-${sprint.id}`} className="sprint-name">{sprintTitle(sprint, lang)}</h3>
        </div>
        {/* collapsed: the close-time summary in one line; open: dates (the tiles carry the numbers) — as in the mock-up */}
        {open ? <span className="sprint-meta">{sprintRange(sprint)} · {tr("закрито {date}", { date: closed })}</span> : <span className="sprint-meta sprint-history-line">{line}</span>}
      </header>
      {open && items && (
        <div className="sprint-body">
          <div className="sprint-history-tiles" role="list">
            {[
              [summary.planned, tr("Заплановано"), null, "is-planned"],
              [summary.done, tr("Виконано · {percent}%", { percent: summary.percent ?? "—" }), tr("виконані / (виконані + перенесені): {done} з {counted}", { done: summary.done, counted: summary.counted }), "is-done"],
              [summary.moved, tr("Перенесено далі"), null, "is-moved"],
              [summary.cancelled, tr("Скасовано"), tr("не входить у %"), "is-cancelled"],
            ].map(([n, label, note, cls]) => (
              <div key={cls} className={`sprint-history-tile ${cls}`} role="listitem" title={note || undefined}>
                <strong>{n}</strong>
                <span>{label}</span>
                {cls === "is-cancelled" && <small>{note}</small>}
              </div>
            ))}
          </div>
          <HistoryGroup
            title={tr("Виконано в цьому спринті")}
            items={items.filter((i) => i.group === "done")}
            columns={[
              [tr("Назва"), (i) => <>{<TaskName item={i} onOpen={onOpen} />}{i.partial && <span className="sprint-done-chip">{tr("частково: {d}/{t} · з {a}", { d: i.partial.done, t: i.partial.total, a: i.partial.all })}</span>}</>],
              [tr("Виконавець"), (i) => <Person p={i.assignee} />],
              [tr("Виконано"), (i) => fmt(i.completed_at, zone)],
            ]}
          />
          <HistoryGroup
            title={tr("Перенесено далі")}
            items={items.filter((i) => i.group === "moved")}
            columns={[
              [tr("Назва"), (i) => <>{<TaskName item={i} onOpen={onOpen} />}{i.transfer_count > 0 && <span className="sprint-transfer">↪ {i.transfer_count}</span>}</>],
              [tr("Виконавець"), (i) => <Person p={i.assignee} />],
              [tr("На момент закриття"), (i) => statuses[canonicalStatus(i.status)] || i.status],
              [tr("Куди"), to],
              [tr("Зараз"), now],
            ]}
          />
          <HistoryGroup
            title={tr("Скасовано")}
            items={items.filter((i) => i.group === "cancelled")}
            columns={[
              [tr("Назва"), (i) => <TaskName item={i} onOpen={onOpen} />],
              [tr("Хто скасував"), (i) => <Person p={i.cancelled_by_name ? { id: i.cancelled_by, name: i.cancelled_by_name } : null} />],
              [tr("Коли"), (i) => fmt(i.cancelled_at, zone)],
            ]}
          />
          <HistoryGroup
            title={tr("Знято зі спринту вручну")}
            collapsed
            items={items.filter((i) => i.group === "removed")}
            columns={[
              [tr("Назва"), (i) => <TaskName item={i} onOpen={onOpen} />],
              [tr("Куди"), to],
              [tr("Коли"), (i) => fmt(i.removed_at, zone)],
              [tr("Хто"), (i) => <Person p={i.removed_by_name ? { id: i.removed_by, name: i.removed_by_name } : null} />],
            ]}
          />
          {!items.length && <p className="tk-muted sprint-empty">{tr("Немає завдань за цими фільтрами.")}</p>}
        </div>
      )}
    </section>
  );
}
export default function SprintHistoryScreen({ context, revision, onDetails, onNavigate }) {
  useLocale();
  const me = context.employee_id,
    zone = context.settings.company_timezone;
  const page = useSprintPage("history", me, { defaultView: "relevant" });
  const { view, setView, query, types, filtersOpen, setFiltersOpen } = page;
  const [state, setState] = useState({ data: null, error: "" }),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    read("tasks_sprint_history", { p_query: {} })
      .then((data) => live && setState({ data, error: "" }))
      .catch((e) => live && setState({ data: null, error: errorText(e) }));
    return () => {
      live = false;
    };
  }, [revision, retry]);
  const model = useMemo(() => {
    const sprints = state.data?.sprints || [];
    const all = sprints.flatMap((s) => (s.items || []).map(asRow));
    const opts = { view, query, types, zone };
    const cards = sprints.map((s) => {
      const items = historyItems(s, opts);
      return { sprint: s, items, summary: historySummary(items) };
    });
    const quarters = [];
    for (const c of cards) {
      const q = quarterLabel(c.sprint);
      if (quarters.at(-1)?.label !== q) quarters.push({ label: q, cards: [] });
      quarters.at(-1).cards.push(c);
    }
    return {
      quarters,
      people: peopleCounts(all, { ...opts, showClosed: true }),
      types: typeCounts(all, { ...opts, showClosed: true }),
      viewCounts: Object.fromEntries(["my", "team", "relevant", "all"].map((v) => [v, all.filter(rowFilter({ ...opts, view: v })).length])),
      assignees: [...new Map(all.filter((i) => i.assignee).map((i) => [i.assignee.id, { ...i.assignee, active: true }])).values()],
    };
  }, [state.data, view, query, types, zone]);
  return (
    <section className="task-list-screen tk-list-screen sprint-page sprint-history-page">
      <header className="tk-page-head">
        <div className="tk-page-title">
          <TasksButton className="sprint-back" variant="link" size="sm" onClick={() => onNavigate?.("tasks")}>
            <TasksIcon name="chevronLeft" size={14} /> {tr("Планування завдань")}
          </TasksButton>
          <ViewModeTitle page={tr("Історія спринтів")} view={view} onView={setView} counts={model.viewCounts} teamAvailable={state.data?.team_available !== false} />
          <p className="tk-page-description">{tr("Підсумки фіксуються в момент закриття спринту; нижче — завдання, які ви бачите.")}</p>
        </div>
        <div className="tk-page-actions">
          <TasksButton icon="filter" aria-expanded={filtersOpen} aria-pressed={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            {tr("Фільтри")}
          </TasksButton>
        </div>
      </header>
      <div className="sprint-content">
        <SprintToolbar page={{ ...page, showClosed: true }} me={me} typeCounts={model.types} people={model.people} assignees={model.assignees} categories={context.category_history || context.categories || []} departments={state.data?.departments || []} showTabs={false} showSort={false} />
        {state.error ? (
          <TasksStateMessage kind="error" title={tr("Не вдалося завантажити історію спринтів")} text={state.error} onAction={() => setRetry((n) => n + 1)} />
        ) : !state.data ? (
          <TasksStateMessage kind="loading" />
        ) : !model.quarters.length ? (
          <TasksStateMessage kind="empty" title={tr("Завершених спринтів ще немає")} text={tr("Історія починається з моменту запуску спринтів: перший спринт закриється 1-го числа наступного місяця.")} />
        ) : (
          <div className="sprint-stack">
            {model.quarters.map((q) => (
              <div key={q.label} className="sprint-history-quarter">
                <h3 className="sprint-quarter-label">{q.label}</h3>
                {q.cards.map((c, i) => (
                  <SprintHistoryCard key={c.sprint.id} sprint={c.sprint} items={c.items} summary={c.summary} onOpen={onDetails} zone={zone} defaultOpen={i === 0 && q === model.quarters[0]} />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
