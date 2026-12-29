import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksPopover from "./ui/TasksPopover";
import TasksIcon from "./ui/TasksIcon";
import TasksDateTimePicker from "./ui/TasksDateTimePicker";
import EstimatePicker from "./EstimatePicker";
import MultiPicker from "./MultiPicker";
import TagPicker from "./TagPicker";
import PersonAvatar from "../employees/PersonAvatar";
import { PriorityBadge, CategoryBadge } from "./TaskBadges";
import { DepartmentChip } from "./DepartmentChips";
import { priorities } from "../labels.uk";
import { inlineEditable, inlineValue } from "../inlineEdit";
// РБ-072: a cell of the list that the person may edit opens the field's own editor (list, multi-choice, calendar, duration)
// without opening the task. A completed choice is saved at once with the card's command (inline.save → the screen's
// run); while it is saved the cell shows the new value, after a refusal the confirmed one again (the reason is shown by
// the page). Read-only cells render `children` and are not interactive.
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export default function InlineCell({ row, field, inline, children }) {
  const [state, setState] = useState({ pending: undefined, base: undefined, saving: false });
  const editable = Boolean(inline) && inlineEditable(row, field);
  if (!editable) return children;
  const server = inlineValue(row, field);
  const value = state.pending !== undefined && same(state.base, server) ? state.pending : server;
  const commit = async (next) => {
    if (same(next, server)) return;
    setState({ pending: next, base: server, saving: true });
    const failure = await inline.save(row, field, next);
    setState((s) => (failure ? { pending: undefined, base: undefined, saving: false } : { ...s, saving: false }));
  };
  return (
    <span className={`tk-inline tk-inline-${field} ${state.saving ? "is-saving" : ""}`.trim()} aria-busy={state.saving || undefined}>
      <Editor field={field} row={row} value={value} commit={commit} inline={inline} display={children} />
    </span>
  );
}
function Choice({ label, trigger, items, current, onPick }) {
  return (
    <TasksPopover label={label} triggerClassName="tk-inline-trigger" panelClassName="tk-inline-panel" trigger={trigger}>
      <div role="listbox" aria-label={label} className="tk-inline-options">
        {items.map((i) => (
          <button key={String(i.id)} type="button" role="option" aria-selected={same(i.id, current)} className={`tk-menu-item ${same(i.id, current) ? "is-current" : ""}`.trim()} data-popover-close onClick={() => onPick(i.id)}>
            {i.node || i.label}
          </button>
        ))}
      </div>
    </TasksPopover>
  );
}
function PeopleChoice({ row, value, commit, people }) {
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const list = people.filter((p) => p.active !== false && (!q || String(p.name).toLowerCase().includes(q)));
  const current = people.find((p) => Number(p.id) === Number(value)) || row.assignee;
  return (
    <TasksPopover
      label={tr("Змінити виконавця: {name}", { name: row.title })}
      triggerClassName="tk-inline-trigger"
      panelClassName="tk-inline-panel"
      onClose={() => setSearch("")}
      trigger={
        current ? (
          <span className="tk-person">
            <PersonAvatar person={current} size={24} />
            <span className="tk-truncate">{current.name}</span>
          </span>
        ) : (
          <span className="tk-muted">{tr("Не призначено")}</span>
        )
      }
    >
      <input className="tk-inline-search" aria-label={tr("Пошук")} placeholder={tr("Пошук…")} value={search} onChange={(e) => setSearch(e.target.value)} />
      <div role="listbox" aria-label={tr("Виконавець")} className="tk-inline-options">
        {list.map((p) => (
          <button key={p.id} type="button" role="option" aria-selected={Number(p.id) === Number(value)} className={`tk-menu-item ${Number(p.id) === Number(value) ? "is-current" : ""}`.trim()} data-popover-close onClick={() => commit(Number(p.id))}>
            <PersonAvatar person={p} size={22} />
            <span>{p.name}</span>
          </button>
        ))}
        {!list.length && <p className="tk-muted">{tr("Нічого не знайдено")}</p>}
      </div>
    </TasksPopover>
  );
}
function Editor({ field, row, value, commit, inline, display }) {
  const name = row.title;
  switch (field) {
    case "priority":
      return (
        <Choice
          label={tr("Змінити пріоритет: {name}", { name })}
          trigger={<PriorityBadge priority={value} />}
          current={value}
          onPick={commit}
          items={Object.entries(priorities).map(([id, label]) => ({ id, label, node: <PriorityBadge priority={id} /> }))}
        />
      );
    case "assignee":
      return <PeopleChoice row={row} value={value} commit={commit} people={inline.people || []} />;
    case "category": {
      const active = inline.categories || [];
      const all = inline.categoryHistory || active;
      const current = all.find((c) => Number(c.id) === Number(value));
      return (
        <Choice
          label={tr("Змінити категорію: {name}", { name })}
          trigger={current ? <CategoryBadge category={current} /> : <span className="tk-muted">—</span>}
          current={value}
          onPick={commit}
          items={[{ id: null, label: tr("Без категорії") }, ...active.map((c) => ({ id: Number(c.id), label: c.name }))]}
        />
      );
    }
    case "participants": {
      const options = (inline.directory || inline.people || []).filter((p) => p.active !== false).map((p) => ({ id: p.id, label: p.name }));
      const known = new Map([...(row.participants || []), ...(inline.directory || inline.people || [])].map((p) => [Number(p.id), p]));
      return (
        <MultiPicker
          label={tr("Учасники")}
          value={value}
          options={options}
          selected={value.map((id) => known.get(Number(id)) || { id, name: `#${id}` })}
          onChange={commit}
          emptyText="—"
          addLabel={tr("Змінити учасників: {name}", { name })}
          renderChip={(p, remove) => (
            <span className="tk-person-chip" title={p.name}>
              <PersonAvatar person={p} size={20} />
              {remove && (
                <button type="button" className="tk-dept-chip-remove" aria-label={tr("Прибрати учасника {name}", { name: p.name })} onClick={remove}>
                  ×
                </button>
              )}
            </span>
          )}
        />
      );
    }
    case "departments": {
      const known = new Map([...(inline.departmentDirectory || []), ...(row.departments || [])].map((d) => [Number(d.id), d]));
      return (
        <MultiPicker
          label={tr("Відділи")}
          value={value}
          options={(inline.departments || []).map((d) => ({ id: d.id, label: d.name }))}
          selected={value.map((id) => known.get(Number(id)) || { id, name: `#${id}` })}
          onChange={commit}
          emptyText="—"
          addLabel={tr("Змінити відділи: {name}", { name })}
          renderChip={(d, remove) => <DepartmentChip department={d} compact onRemove={remove} />}
        />
      );
    }
    case "tags":
      return <TagPicker compact value={value} tags={inline.tags || []} directory={[...(inline.tagDirectory || []), ...(row.tags || [])]} onChange={commit} onCreate={inline.createTag} canCreate={Boolean(inline.canCreateTag)} label={tr("Теги")} />;
    case "deadline":
      return <TasksDateTimePicker mode="instant" value={value} zone={inline.zone} onChange={(v) => commit(v || null)} label={tr("Змінити дедлайн: {name}", { name })} className="tk-inline-date" placeholder="—" trigger={display} triggerClassName="tk-inline-trigger" />;
    case "planned":
      return <TasksDateTimePicker mode="date-time" value={value} zone={inline.zone} onChange={(v) => commit(v?.date ? v : null)} label={tr("Змінити «Заплановано на»: {name}", { name })} className="tk-inline-date" placeholder="—" trigger={display} triggerClassName="tk-inline-trigger" />;
    case "estimate":
      return <EstimatePicker value={value} onChange={commit} label={tr("Змінити орієнтовний час: {name}", { name })} />;
    case "sprint":
      return (
        <button type="button" className="tk-inline-trigger" aria-label={tr("Змінити спринт: {name}", { name })} onClick={() => inline.onSprint?.(row)}>
          {inline.sprintLabel?.(row) || "—"}
          <TasksIcon name="chevronDown" size={13} />
        </button>
      );
    default:
      return null;
  }
}
