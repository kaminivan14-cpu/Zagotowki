import { useEffect, useMemo, useState } from "react";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import { read, errorText } from "../client";
import TasksButton from "../components/ui/TasksButton";
import TasksIcon from "../components/ui/TasksIcon";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import PersonAvatar from "../employees/PersonAvatar";
import { DepartmentChip } from "../components/DepartmentChips";
import { Segmented } from "../components/SprintParts";
import { sprintTitle, addDays, weekStart, dmy } from "../sprints";
import { formatMinutes } from "../duration";
import { usePagePrefs } from "../viewPrefs";
import { sortTeam, TEAM_COLUMNS } from "../team";
import "../components/sprints.css";
// РБ-079 «Команда» (П-33): owner / directors / administrators see every active employee, a manager only the people below
// them in the reporting lines — the server decides (tasks_team, 42501 otherwise) and counts only tasks the viewer may
// read. Period: a sprint or a week; filter by department; every column sorts. A row opens «Планування завдань» of that
// person (assignee filter, the chosen sprint highlighted) — the same view and read rules as the planning page itself.
export default function TeamScreen({ context, revision, onDrill }) {
  useLocale();
  const prefs = usePagePrefs("team");
  const saved = prefs.initial || {};
  const [period, setPeriod] = useState(saved.period === "week" ? "week" : "sprint"),
    [sprintId, setSprintId] = useState(null),
    [week, setWeek] = useState(null),
    [department, setDepartment] = useState(Number.isSafeInteger(saved.department) ? saved.department : null),
    [sort, setSort] = useState(TEAM_COLUMNS.some(([id]) => id === saved.sort) ? saved.sort : "name"),
    [dir, setDir] = useState(saved.dir === "desc" ? "desc" : "asc"),
    [state, setState] = useState({ data: null, error: "", key: null }),
    [retry, setRetry] = useState(0);
  const query = useMemo(
    () => ({ period, ...(period === "sprint" && sprintId ? { sprint_id: sprintId } : {}), ...(period === "week" && week ? { week } : {}), ...(department ? { department_id: department } : {}) }),
    [period, sprintId, week, department],
  );
  const key = JSON.stringify([query, revision, retry]);
  useEffect(() => {
    let alive = true;
    read("tasks_team", { p_query: query })
      .then((data) => alive && setState({ data, error: "", key }))
      .catch((e) => alive && setState((s) => ({ ...s, error: errorText(e), key })));
    return () => {
      alive = false;
    };
  }, [key, query]);
  const persist = (patch) => prefs.save(patch);
  const data = state.data;
  const rows = useMemo(() => sortTeam(data?.employees || [], sort, dir), [data, sort, dir]);
  const totals = useMemo(() => {
    const t = { active: 0, overdue: 0, completed: 0, counted: 0, estimated_minutes: 0, actual_minutes: 0 };
    for (const e of data?.employees || []) for (const k of Object.keys(t)) t[k] += Number(e[k]) || 0;
    return t;
  }, [data]);
  const head = (id, label, align) => {
    const active = sort === id;
    return (
      <th key={id} aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"} className={align === "end" ? "is-number" : ""}>
        <button
          type="button"
          className="team-sort"
          onClick={() => {
            const nextDir = active ? (dir === "asc" ? "desc" : "asc") : id === "name" || id === "department" ? "asc" : "desc";
            setSort(id);
            setDir(nextDir);
            persist({ sort: id, dir: nextDir });
          }}
        >
          {tr(label)}
          {active && <TasksIcon name={dir === "asc" ? "arrowUp" : "arrowDown"} size={13} />}
        </button>
      </th>
    );
  };
  const today = data?.today || context.today;
  const currentWeek = data?.week?.start || weekStart(week || today);
  const sprints = (data?.sprints || []).slice().sort((a, b) => a.month_start.localeCompare(b.month_start));
  return (
    <section className="task-list-screen tk-list-screen team-page">
      <header className="tk-page-head">
        <div className="tk-page-title">
          <h2>{tr("Команда")}</h2>
          <p className="tk-page-description">
            {data?.scope === "subordinates" ? tr("Ваші підлеглі та їхні завдання за період.") : tr("Активні працівники та їхні завдання за період.")}
          </p>
        </div>
        <div className="tk-page-actions">
          <Segmented
            label={tr("Період")}
            value={period}
            onChange={(v) => {
              setPeriod(v);
              persist({ period: v });
            }}
            items={[
              { id: "sprint", label: tr("Спринт") },
              { id: "week", label: tr("Тиждень") },
            ]}
          />
          {period === "sprint" ? (
            <label className="tk-field-inline">
              <span className="sr-only">{tr("Спринт")}</span>
              <select aria-label={tr("Спринт")} value={String(sprintId ?? data?.sprint?.id ?? "")} onChange={(e) => setSprintId(Number(e.target.value) || null)}>
                {sprints.map((s) => (
                  <option key={s.id} value={s.id}>
                    {sprintTitle(s)}
                    {s.state === "active" ? ` · ${tr("Активний")}` : s.state === "completed" ? ` · ${tr("завершено")}` : ""}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="sprint-week" role="group" aria-label={tr("Навігація по тижнях")}>
              <TasksButton size="sm" variant="secondary" icon="chevronLeft" iconOnly onClick={() => setWeek(addDays(currentWeek, -7))}>
                {tr("Попередній тиждень")}
              </TasksButton>
              <strong className="sprint-week-range" aria-live="polite">
                {dmy(currentWeek).slice(0, 5)} – {dmy(addDays(currentWeek, 6)).slice(0, 5)}
              </strong>
              <TasksButton size="sm" variant="secondary" icon="chevronRight" iconOnly onClick={() => setWeek(addDays(currentWeek, 7))}>
                {tr("Наступний тиждень")}
              </TasksButton>
              <TasksButton size="sm" variant="link" disabled={!week || weekStart(week) === weekStart(today)} onClick={() => setWeek(null)}>
                {tr("Цей тиждень")}
              </TasksButton>
            </div>
          )}
          <label className="tk-field-inline">
            <span className="sr-only">{tr("Відділ")}</span>
            <select
              aria-label={tr("Відділ")}
              value={String(department ?? "")}
              onChange={(e) => {
                const v = Number(e.target.value) || null;
                setDepartment(v);
                persist({ department: v });
              }}
            >
              <option value="">{tr("Усі відділи")}</option>
              {(data?.departments || [])
                .slice()
                .sort((a, b) => String(a.name).localeCompare(String(b.name)))
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.active === false ? ` ${tr("(неактивний)")}` : ""}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </header>
      {state.error ? (
        <TasksStateMessage kind="error" title={tr("Не вдалося завантажити команду")} text={state.error} onAction={() => setRetry((n) => n + 1)} />
      ) : !data ? (
        <TasksStateMessage kind="loading" />
      ) : !rows.length ? (
        <TasksStateMessage kind="empty" title={tr("Немає працівників")} text={department ? tr("У цьому відділі немає активних працівників у вашій зоні.") : tr("Немає активних працівників у вашій зоні.")} />
      ) : (
        <div className={`tk-table-wrap team-table-wrap ${state.key !== key ? "task-list-refreshing" : ""}`.trim()} role="region" aria-label={tr("Команда")} tabIndex={0}>
          <table className="tk-table team-table">
            <caption className="sr-only">
              {period === "sprint" ? tr("Спринт {name}", { name: sprintTitle(data.sprint) }) : `${dmy(data.week?.start)} – ${dmy(data.week?.end)}`}
            </caption>
            <thead>
              <tr>{TEAM_COLUMNS.map(([id, label, align]) => head(id, label, align))}</tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td>
                    <button type="button" className="team-person" onClick={() => onDrill(e.id, period === "sprint" ? data.sprint?.id || null : null)} title={tr("Відкрити завдання: {name}", { name: e.name })}>
                      <PersonAvatar person={e} size={26} />
                      <span>{e.name}</span>
                    </button>
                  </td>
                  <td>{e.department ? <DepartmentChip department={e.department} compact /> : <span className="tk-muted">—</span>}</td>
                  <td className="is-number">{e.active}</td>
                  <td className={`is-number ${e.overdue > 0 ? "team-overdue" : ""}`.trim()}>{e.overdue}</td>
                  <td className="is-number">{e.completed}</td>
                  <td className="is-number">{e.percent == null ? "—" : `${e.percent}%`}</td>
                  <td className="is-number">{formatMinutes(e.estimated_minutes)}</td>
                  <td className="is-number">{formatMinutes(e.actual_minutes)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{tr("Разом")}</th>
                <td />
                <td className="is-number">{totals.active}</td>
                <td className="is-number">{totals.overdue}</td>
                <td className="is-number">{totals.completed}</td>
                <td className="is-number">{totals.counted ? `${Math.round((100 * totals.completed) / totals.counted)}%` : "—"}</td>
                <td className="is-number">{formatMinutes(totals.estimated_minutes)}</td>
                <td className="is-number">{formatMinutes(totals.actual_minutes)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="tk-muted team-note">
            <TasksIcon name="info" size={14} /> {tr("Враховано лише завдання, які ви бачите. % виконання — виконані з усіх, крім скасованих. Фактичний час — записи часу на завданнях працівника.")}
          </p>
        </div>
      )}
    </section>
  );
}
