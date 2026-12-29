import { useEffect, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksPopover from "./ui/TasksPopover";
import TasksIcon from "./ui/TasksIcon";
import TasksSearchInput from "./ui/TasksSearchInput";
import { TagChip } from "./TagChips";
// РБ-077 «Теги»: the chosen tags as chips (removable), «+» opens a search over the ACTIVE tags (У-055); typing a new name
// and Enter creates the tag through the server (tag_create, permission tags.create) and adds it — an existing name (any
// case) is simply chosen, a deactivated one is refused with its reason. Every change is a completed one: onChange(ids).
function Search(props) {
  const input = useRef(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  return <TasksSearchInput ref={input} {...props} />;
}
const clean = (s) => String(s || "").trim().replace(/\s+/g, " ");
export default function TagPicker({ value = [], tags = [], directory = [], onChange, onCreate, canCreate = false, disabled = false, label = tr("Теги"), compact = false }) {
  const [search, setSearch] = useState(""),
    [creating, setCreating] = useState(false),
    [problem, setProblem] = useState("");
  const ids = value.map(Number);
  const byId = new Map([...directory, ...tags].map((t) => [Number(t.id), t]));
  const selected = ids.map((id) => byId.get(id) || { id, name: `#${id}`, active: false });
  const q = clean(search).toLowerCase();
  const list = tags.filter((t) => t.active !== false && (!q || String(t.name).toLowerCase().includes(q)));
  const exact = tags.find((t) => t.active !== false && String(t.name).toLowerCase() === q);
  const toggle = (id, on) => onChange(on ? [...new Set([...ids, Number(id)])] : ids.filter((v) => v !== Number(id)));
  const create = async () => {
    const name = clean(search);
    if (!name || creating) return;
    if (exact) {
      toggle(exact.id, true);
      setSearch("");
      return;
    }
    if (!canCreate || !onCreate) return;
    setCreating(true);
    setProblem("");
    try {
      const tag = await onCreate(name);
      if (tag?.id) {
        toggle(tag.id, true);
        setSearch("");
      }
    } catch (e) {
      setProblem(e?.message || tr("Не вдалося створити тег."));
    } finally {
      setCreating(false);
    }
  };
  return (
    <div className={`tk-multi-picker tk-tag-picker ${compact ? "is-compact" : ""}`.trim()}>
      {selected.length ? (
        <span className="tk-multi-picker-chips">
          {selected.map((t) => (
            <span key={t.id} className="tk-multi-picker-item">
              <TagChip tag={t} compact={compact} onRemove={disabled ? undefined : () => toggle(t.id, false)} />
            </span>
          ))}
        </span>
      ) : (
        <span className="tk-muted tk-multi-picker-empty">{compact ? "—" : tr("Без тегів")}</span>
      )}
      {!disabled && (
        <TasksPopover
          label={tr("Змінити: {name}", { name: label })}
          triggerClassName="tk-btn tk-btn-ghost tk-btn-sm tk-btn-icon tk-multi-picker-add"
          panelClassName="task-multi-panel tk-multi-picker-panel"
          onClose={() => {
            setSearch("");
            setProblem("");
          }}
          trigger={<TasksIcon name="plus" size={14} />}
        >
          <Search
            className="task-multi-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void create();
              }
            }}
            placeholder={canCreate ? tr("Знайти або створити тег…") : tr("Пошук…")}
            label={tr("Пошук: {name}", { name: label })}
          />
          <fieldset className="task-multi-options">
            <legend className="sr-only">{label}</legend>
            {list.map((t) => (
              <label key={t.id} className="tk-check">
                <input type="checkbox" checked={ids.includes(Number(t.id))} onChange={(e) => toggle(t.id, e.target.checked)} />
                <TagChip tag={t} compact />
              </label>
            ))}
            {!list.length && !q && <p className="tk-muted task-multi-empty">{tr("Тегів ще немає")}</p>}
          </fieldset>
          {q && !exact && canCreate && (
            <button type="button" className="tk-btn tk-btn-secondary tk-btn-sm tk-tag-create" disabled={creating} onClick={() => void create()}>
              <TasksIcon name="plus" size={14} /> {tr("Створити тег «{name}»", { name: clean(search) })}
            </button>
          )}
          {problem && (
            <p role="alert" className="tk-inline-error">
              {problem}
            </p>
          )}
          <div className="task-multi-actions">
            <button type="button" className="tk-btn tk-btn-link tk-btn-sm" disabled={!ids.length} onClick={() => onChange([])}>
              {tr("Очистити")}
            </button>
            <button type="button" className="tk-btn tk-btn-primary tk-btn-sm" data-popover-close>
              {tr("Готово")}
            </button>
          </div>
        </TasksPopover>
      )}
    </div>
  );
}
