import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
import TasksPopover from "./ui/TasksPopover";
import TasksSearchInput from "./ui/TasksSearchInput";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import PersonAvatar from "../employees/PersonAvatar";
import { TYPES, toggleType, quickPeople, togglePerson, sprintProgress, sprintTitle, quarterLabel, completionPercent } from "../sprints";
import { VIEWS, tasksCount } from "./sprintConfig";
// Shared building blocks of the Stage 4 pages (Активний спринт, Планування завдань, Історія спринтів).

const TYPE_LABELS = { regular: "Звичайні", recurring: "Періодичні", process: "Процеси" };

// page title with the Мої / Команди / Релевантні / Всі selector (same behaviour as the former task list)
export function ViewModeTitle({ page, view, onView, counts = {}, teamAvailable = true }) {
  const current = VIEWS.find((v) => v[0] === view) || VIEWS[3];
  return (
    <TasksPopover
      align="start"
      label={tr("Режим перегляду")}
      triggerClassName="task-list-view-trigger"
      trigger={
        <>
          <h2>
            {page} <span className="sprint-title-view">· {tr(current[1])}</span>
          </h2>
          <TasksIcon name="chevronDown" size={18} />
        </>
      }
      panelClassName="task-list-view-panel"
    >
      <ul className="task-list-view-options" role="listbox" aria-label={tr("Режим перегляду")}>
        {VIEWS.filter(([id]) => id !== "team" || teamAvailable || view === "team").map(([id, label, hint]) => (
          <li key={id}>
            <button type="button" role="option" aria-selected={view === id} data-popover-close onClick={() => onView(id)}>
              <span>
                <strong>{tr(label)}</strong>
                <small>{tr(hint)}</small>
              </span>
              <span className="tk-tab-count">{counts[id] ?? "—"}</span>
            </button>
          </li>
        ))}
      </ul>
    </TasksPopover>
  );
}

// РБ-052: Звичайні · N / Періодичні · N / Процеси · N — at least one stays on
export function TypeChips({ types, counts, onChange }) {
  return (
    <div className="sprint-type-chips" role="group" aria-label={tr("Тип завдань")}>
      {TYPES.map((t) => {
        const on = types.includes(t),
          last = on && types.length === 1;
        return (
          <button
            key={t}
            type="button"
            className={`sprint-chip ${on ? "is-on" : ""}`.trim()}
            aria-pressed={on}
            aria-disabled={last || undefined}
            title={last ? tr("Хоча б один тип має лишатися увімкненим") : undefined}
            onClick={() => !last && onChange(toggleType(types, t))}
          >
            {on && <TasksIcon name="check" size={13} className="sprint-chip-check" />}
            {tr(TYPE_LABELS[t])} · <span className="sprint-chip-count">{counts?.[t] ?? 0}</span>
          </button>
        );
      })}
    </div>
  );
}
// a two-way switch from the shared segmented control (Місяць / Тиждень, Список / Дошка); the choice is a pressed button
export function Segmented({ label, value, onChange, items }) {
  return (
    <div className="tk-segment sprint-segment" role="group" aria-label={label}>
      {items.map((i) => (
        <button key={i.id} type="button" aria-pressed={value === i.id} onClick={() => onChange(i.id)}>
          {i.icon && <TasksIcon name={i.icon} size={15} />}
          {i.label}
        </button>
      ))}
    </div>
  );
}
// «done / total виконано» with a slim bar (sprint headers, the active sprint, the week); total = without Cancelled (У-032)
// [▬▬▬───] 6 / 21 виконано — the bar first, then the count (mock-up); the percent (У-032) is in the tooltip and the
// progressbar value
export function SprintMeter({ done = 0, total = 0, label, suffix }) {
  const percent = completionPercent(done, total) ?? 0;
  return (
    <span className="sprint-meter" title={tr("{done} з {total} виконано · {percent}%", { done, total, percent })}>
      <span className="sprint-meter-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}%`}>
        <span style={{ width: `${percent}%` }} />
      </span>
      <span className="sprint-meter-text">
        <strong>{done}</strong> / {total} {suffix || tr("виконано")}
      </span>
    </span>
  );
}

// РБ-054: «Я», up to eight people by visible task count, «+N» with search, «Скинути». The selection IS the РБ-033
// «Виконавець» filter (query.assignees); people come only from rows the caller can already read.
export function PeopleRow({ people, me, selected = [], onChange }) {
  const [search, setSearch] = useState("");
  const chosen = selected.map(Number),
    active = chosen.length > 0,
    { top, overflow } = quickPeople(people, me),
    mine = people.find((p) => p.id === me);
  const person = (p) => {
    const on = chosen.includes(p.id);
    return (
      <button
        key={p.id}
        type="button"
        className={`sprint-person ${on ? "is-on" : ""} ${active && !on ? "is-muted" : ""}`.trim()}
        aria-pressed={on}
        title={`${p.name} · ${tasksCount(p.count)}`}
        aria-label={tr("{name}: {count}", { name: p.name, count: tasksCount(p.count) })}
        onClick={() => onChange(togglePerson(selected, p.id))}
      >
        <PersonAvatar person={p} size={28} />
      </button>
    );
  };
  const q = search.trim().toLowerCase();
  return (
    <div className="sprint-people" role="group" aria-label={tr("Швидкий фільтр за людьми")}>
      <button
        type="button"
        className={`sprint-person sprint-me ${chosen.includes(me) ? "is-on" : ""} ${active && !chosen.includes(me) ? "is-muted" : ""}`.trim()}
        aria-pressed={chosen.includes(me)}
        title={`${tr("Я")} · ${tasksCount(mine?.count || 0)}`}
        onClick={() => onChange(togglePerson(selected, me))}
      >
        {tr("Я")}
      </button>
      {top.map(person)}
      {overflow.length > 0 && (
        <TasksPopover
          align="end"
          label={tr("Інші люди")}
          triggerClassName={`sprint-person sprint-more ${overflow.some((p) => chosen.includes(p.id)) ? "is-on" : ""}`.trim()}
          panelClassName="task-multi-panel"
          onClose={() => setSearch("")}
          trigger={<>+{overflow.length}</>}
        >
          <TasksSearchInput className="task-multi-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Пошук за іменем…")} label={tr("Пошук людей")} />
          <fieldset className="task-multi-options">
            <legend className="sr-only">{tr("Інші люди")}</legend>
            {overflow
              .filter((p) => !q || String(p.name).toLowerCase().includes(q))
              .map((p) => (
                <label key={p.id} className="tk-check">
                  <input type="checkbox" checked={chosen.includes(p.id)} onChange={() => onChange(togglePerson(selected, p.id))} />
                  <span className="task-multi-label">{p.name}</span>
                  <small className="tk-muted">{p.count}</small>
                </label>
              ))}
          </fieldset>
        </TasksPopover>
      )}
      {active && (
        <TasksButton size="sm" variant="link" onClick={() => onChange([])}>
          {tr("Скинути")}
        </TasksButton>
      )}
    </div>
  );
}

// РБ-047: «0/2 · з 4» (tooltip with the distribution), «✓ 1/1 · з 3», or the plain «0/4»
export function SprintProgressCell({ row, sprintId, sprintsById }) {
  const p = sprintProgress(row, sprintId, sprintsById);
  if (!p) return <span className="tk-progress-none">—</span>;
  return (
    <span className={`sprint-progress ${p.doneInSprint ? "is-done-in-sprint" : ""}`.trim()} title={p.tooltip}>
      <progress max={100} value={p.percent} aria-label={tr("Прогрес: {name}", { name: row.title })} />
      <span className="sprint-progress-text">{p.label}</span>
      <span className="sr-only">{p.tooltip}</span>
    </span>
  );
}
export function DoneInSprintChip({ row, sprintId, sprintsById }) {
  const p = sprintProgress(row, sprintId, sprintsById);
  return p?.doneInSprint ? <span className="sprint-done-chip">{tr("Виконано в спринті")}</span> : null;
}
// «↪ 2»: automatic rollovers; tooltip = the sprints the task went through
export function TransferMark({ row, lang }) {
  if (!row.sprint_transfer_count) return null;
  const path = (row.sprint_path || []).map((m) => sprintTitle({ year: Number(m.slice(0, 4)), month: Number(m.slice(5, 7)) }, lang)).join(" → ");
  return (
    <span className="sprint-transfer" title={path ? tr("Переносилося: {path}", { path }) : tr("Переносилося автоматично")}>
      ↪ {row.sprint_transfer_count}
      <span className="sr-only">{tr("переносів: {n}", { n: row.sprint_transfer_count })}</span>
    </span>
  );
}

// «Перемістити в спринт…»: the keyboard / touch alternative to drag-and-drop (one task or the selection)
export function MoveTargetDialog({ move, current, allowBacklog = true, onPick }) {
  if (!move.choosing) return null;
  return (
    <TasksConfirmationDialog
      title={tr("Перемістити в спринт")}
      text={tr("Оберіть спринт або беклог. Статус і дедлайн не змінюються; у беклог — лише після підтвердження.")}
      details={
        <div className="sprint-target-list" role="listbox" aria-label={tr("Спринти")}>
          {move.targets.map((s) => (
            <button key={s.id} type="button" role="option" aria-selected={false} disabled={s.id === current} className="sprint-target" onClick={() => onPick(move.choosing.ids, s.id)}>
              <strong>{sprintTitle(s)}</strong> <span className="tk-muted">{quarterLabel(s)}</span>
              {s.state === "active" && <span className="sprint-active-badge">{tr("Активний")}</span>}
            </button>
          ))}
          {allowBacklog && (
            <button type="button" role="option" aria-selected={false} disabled={current === "backlog"} className="sprint-target is-backlog" onClick={() => onPick(move.choosing.ids, "backlog")}>
              <strong>{tr("Беклог")}</strong> <span className="tk-muted">{tr("без спринту і без дедлайну")}</span>
            </button>
          )}
        </div>
      }
      confirmLabel={tr("Закрити")}
      informational
      onConfirm={move.close}
      onCancel={move.close}
    />
  );
}
