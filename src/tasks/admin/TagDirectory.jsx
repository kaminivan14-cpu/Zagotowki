import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
import TasksButton from "../components/ui/TasksButton";
import TasksConfirmationDialog from "../components/ui/TasksConfirmationDialog";
import { TagChip } from "../components/TagChips";
import { DEPARTMENT_COLORS, colorName } from "../departments";
// «Теги» (РБ-077): rename, recolour, merge, deactivate and restore — «Керування довідниками» (dictionaries.manage) only.
// Deactivated tags are hidden until «Показати неактивні» (РБ-056) and are never offered for new choices; tasks keep them.
// Merging moves every task of the source tag to the active target in one transaction (no task is lost, a task with both
// keeps one), the source stays as an inactive record «об'єднано з …» and saved «Теги» filters follow the target.
function ColorPicker({ value, onChange, name }) {
  return (
    <span className="tk-palette" role="radiogroup" aria-label={tr("Колір тегу")}>
      {DEPARTMENT_COLORS.map((c) => (
        <label key={c} className={`tk-palette-swatch tk-dept-${c}`} title={colorName(c)}>
          <input type="radio" name={name} value={c} checked={value === c} onChange={() => onChange(c)} />
          <span className="sr-only">{colorName(c)}</span>
        </label>
      ))}
    </span>
  );
}
const reason = (e) => {
  const m = String(e?.message || "");
  return m.includes("TAG_NAME_TAKEN")
    ? tr("Тег із такою назвою вже існує.")
    : m.includes("TAG_INACTIVE")
      ? tr("Цільовий тег неактивний. Спершу відновіть його.")
      : m.includes("TAG_MERGED")
        ? tr("Об’єднаний тег не відновлюється: його завдання вже мають інший тег.")
        : m.includes("TASKS_DENIED")
          ? tr("Керувати тегами може лише працівник із дозволом «Керування довідниками».")
          : errorText(e);
};
export default function TagDirectory({ run, busy, revision }) {
  const [data, setData] = useState(null),
    [loadError, setLoadError] = useState(""),
    [showInactive, setShowInactive] = useState(false),
    [editing, setEditing] = useState(null), // { id?, name, color }
    [merging, setMerging] = useState(null), // { source, target }
    [problem, setProblem] = useState(""),
    [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    read("tasks_tags")
      .then((d) => alive && (setData(d), setLoadError("")))
      .catch((e) => alive && setLoadError(errorText(e)));
    return () => {
      alive = false;
    };
  }, [revision, tick]);
  const call = async (action, args) => {
    setProblem("");
    let failure = null;
    const ok = await run(action, args, { onError: (e) => (failure = e) });
    if (!ok) setProblem(reason(failure));
    else setTick((n) => n + 1);
    return ok;
  };
  const save = async () => {
    const name = editing?.name.trim();
    if (!name || busy) return;
    const ok = editing.id ? await call("tag_update", { id: editing.id, name, color: editing.color }) : await call("tag_create", { name, color: editing.color });
    if (ok) setEditing(null);
  };
  if (loadError) return <p role="alert">{loadError}</p>;
  if (!data) return null;
  const canManage = data.can_manage;
  const list = data.tags.filter((t) => showInactive || t.active);
  const byId = new Map(data.tags.map((t) => [t.id, t]));
  return (
    <section className="admin-tags" aria-label={tr("Теги")}>
      <div className="admin-toolbar admin-toolbar-dictionary">
        <h3>{tr("Теги")}</h3>
        <label className="tk-check">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          {tr("Показати неактивні")}
        </label>
        {canManage && (
          <TasksButton size="sm" variant="primary" icon="plus" onClick={() => (setProblem(""), setEditing({ name: "", color: "slate" }))}>
            {tr("Новий тег")}
          </TasksButton>
        )}
      </div>
      {problem && !editing && (
        <p role="alert" className="tk-inline-error">
          {problem}
        </p>
      )}
      {editing && (
        // UX 2026-12-28: create / edit in a dialog like «Відділи» (opens in view even from the bottom of a long list):
        // name, colour with its name, a live preview of the chip; «Створити» waits for a name, Enter saves.
        <TasksConfirmationDialog
          title={editing.id ? tr("Змінити тег") : tr("Новий тег")}
          text={tr("Назва й колір діють одразу в усіх завданнях, списках і фільтрах.")}
          details={
            <div className="tk-form admin-tag-form">
              <label className="tk-field">
                <span className="tk-field-label">{tr("Назва тегу")}</span>
                <input
                  autoFocus
                  value={editing.name}
                  maxLength={50}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void save();
                    }
                  }}
                />
              </label>
              <div className="tk-field">
                <span className="tk-field-label">
                  {tr("Колір")} <span className="admin-tag-color-name">· {colorName(editing.color)}</span>
                </span>
                <ColorPicker value={editing.color} name="tag-color" onChange={(color) => setEditing({ ...editing, color })} />
              </div>
              <div className="tk-field admin-tag-preview">
                <span className="tk-field-label">{tr("Вигляд у завданні")}</span>
                <span>
                  <TagChip tag={{ name: editing.name.trim() || tr("Новий тег"), color: editing.color }} />
                </span>
              </div>
            </div>
          }
          confirmLabel={editing.id ? tr("Зберегти") : tr("Створити")}
          confirmDisabled={!editing.name.trim()}
          busy={busy}
          error={problem}
          onCancel={() => {
            setEditing(null);
            setProblem("");
          }}
          onConfirm={() => void save()}
        />
      )}
      {!list.length ? (
        <p className="tk-muted admin-tags-empty">
          {canManage
            ? tr("Тегів ще немає. Створіть перший кнопкою «Новий тег» або прямо з поля «Теги» завдання (назва → Enter).")
            : tr("Тегів ще немає. Їх створюють прямо з поля «Теги» завдання (назва → Enter).")}
        </p>
      ) : (
        <table className="tk-table admin-tags-table">
          <thead>
            <tr>
              <th>{tr("Тег")}</th>
              <th>{tr("Завдань")}</th>
              <th>{tr("Стан")}</th>
              {canManage && <th>{tr("Дії")}</th>}
            </tr>
          </thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                <td>
                  <TagChip tag={t} />
                </td>
                <td>{t.usage ?? "—"}</td>
                <td>{t.merged_into_id ? tr("об’єднано з «{name}»", { name: byId.get(t.merged_into_id)?.name || `#${t.merged_into_id}` }) : t.active ? tr("Активний") : tr("Неактивний")}</td>
                {canManage && (
                  <td className="tk-row">
                    {!t.merged_into_id && (
                      <TasksButton size="sm" variant="ghost" onClick={() => (setProblem(""), setEditing({ id: t.id, name: t.name, color: t.color }))}>
                        {tr("Змінити")}
                      </TasksButton>
                    )}
                    {t.active && (
                      <TasksButton size="sm" variant="ghost" onClick={() => setMerging({ source: t, target: "" })}>
                        {tr("Об’єднати…")}
                      </TasksButton>
                    )}
                    {t.active ? (
                      <TasksButton size="sm" variant="ghost" onClick={() => void call("tag_set_active", { id: t.id, active: false })}>
                        {tr("Деактивувати")}
                      </TasksButton>
                    ) : (
                      !t.merged_into_id && (
                        <TasksButton size="sm" variant="ghost" onClick={() => void call("tag_set_active", { id: t.id, active: true })}>
                          {tr("Відновити")}
                        </TasksButton>
                      )
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {merging && (
        <TasksConfirmationDialog
          title={tr("Об’єднати тег «{name}»", { name: merging.source.name })}
          text={tr("Усі завдання з цим тегом отримають обраний тег; тег «{name}» стане неактивним. Дію не можна скасувати автоматично.", { name: merging.source.name })}
          details={
            <label className="tk-field">
              <span className="tk-field-label">{tr("Об’єднати в")}</span>
              <select value={merging.target} onChange={(e) => setMerging({ ...merging, target: e.target.value })}>
                <option value="">{tr("Оберіть тег")}</option>
                {data.tags
                  .filter((x) => x.active && x.id !== merging.source.id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
          }
          confirmLabel={tr("Об’єднати")}
          busy={busy}
          onConfirm={async () => {
            if (!merging.target) return;
            if (await call("tag_merge", { source_id: merging.source.id, target_id: Number(merging.target) })) setMerging(null);
          }}
          onCancel={() => setMerging(null)}
        />
      )}
    </section>
  );
}
