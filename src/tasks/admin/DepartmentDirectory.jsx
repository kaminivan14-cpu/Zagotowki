import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "../components/ui/TasksButton";
import TasksConfirmationDialog from "../components/ui/TasksConfirmationDialog";
import { DepartmentChip } from "../components/DepartmentChips";
import { DEPARTMENT_COLORS, colorName } from "../departments";
// «Відділи» (РБ-057 / П-26): create, rename, recolour (12 calm palette tones with readable text), deactivate and restore.
// Changes need «Керування довідниками» (dictionaries.manage, administrator by default); references are by id, so a
// rename shows everywhere at once. Deactivated departments are hidden until «Показати неактивні» (РБ-056); the server
// refuses to deactivate a department with active employees today.
function ColorPicker({ value, onChange, name }) {
  return (
    <span className="tk-palette" role="radiogroup" aria-label={tr("Колір відділу")}>
      {DEPARTMENT_COLORS.map((c) => (
        <label key={c} className={`tk-palette-swatch tk-dept-${c}`} title={colorName(c)}>
          <input type="radio" name={name} value={c} checked={value === c} onChange={() => onChange(c)} />
          <span className="sr-only">{colorName(c)}</span>
        </label>
      ))}
    </span>
  );
}
export default function DepartmentDirectory({ departments = [], canManage, run, busy }) {
  const [showInactive, setShowInactive] = useState(false),
    [editing, setEditing] = useState(null), // { id?, name, color }
    [deactivating, setDeactivating] = useState(null),
    [problem, setProblem] = useState("");
  const call = async (action, args) => {
    setProblem("");
    let failure = null;
    const ok = await run(action, args, { onError: (e) => (failure = e) });
    if (!ok && failure) {
      const m = String(failure.message || "");
      setProblem(
        m.includes("DEPARTMENT_IN_USE")
          ? tr("У відділі є активні працівники. Спершу перенесіть їх в іншій відділ (розділ «Структура»).")
          : m.includes("DEPARTMENT_NAME_TAKEN")
            ? tr("Відділ із такою назвою вже існує.")
            : m.includes("TASKS_DENIED")
              ? tr("Керувати відділами може лише працівник із дозволом «Керування довідниками».")
              : tr("Не вдалося зберегти відділ."),
      );
    }
    return ok;
  };
  const list = departments.filter((d) => showInactive || d.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return (
    <section className="admin-departments">
      <div className="admin-toolbar admin-toolbar-dictionary">
        <h3>{tr("Відділи")}</h3>
        <label className="tk-check">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          {tr("Показати неактивні")}
        </label>
        {canManage && (
          <TasksButton type="button" size="sm" variant="primary" icon="plus" disabled={busy} onClick={() => setEditing({ name: "", color: "green" })}>
            {tr("Додати відділ")}
          </TasksButton>
        )}
      </div>
      {problem && (
        <p className="tk-inline-error" role="alert">
          {problem}
        </p>
      )}
      {!list.length && <p className="tk-muted">{tr("Відділів поки немає.")}</p>}
      {list.map((d) => (
        <article className={`dictionary-row ${d.active === false ? "is-inactive" : ""}`.trim()} key={d.id}>
          <div>
            <DepartmentChip department={{ ...d, archived: d.active === false }} />
            <small>{d.active === false ? tr("Неактивний") : tr("Активний")} · {colorName(d.color)}</small>
          </div>
          {canManage && (
            <>
              <TasksButton type="button" disabled={busy} onClick={() => setEditing({ id: d.id, name: d.name, color: d.color || "slate" })}>
                {tr("Редагувати")}
              </TasksButton>
              <TasksButton
                type="button"
                disabled={busy}
                onClick={() => (d.active === false ? void call("department_set_active", { id: d.id, active: true }) : setDeactivating(d))}
              >
                {d.active === false ? tr("Відновити") : tr("Деактивувати")}
              </TasksButton>
            </>
          )}
        </article>
      ))}
      <p className="tk-muted">{tr("Неактивні відділи залишаються в історичних завданнях з позначкою «(неактивний)».")}</p>
      {editing && (
        <TasksConfirmationDialog
          title={editing.id ? tr("Редагувати відділ") : tr("Додати відділ")}
          text={tr("Назва й колір діють одразу в усіх завданнях, списках і фільтрах.")}
          details={
            <div className="tk-form admin-department-form">
              <label className="tk-field">
                <span className="tk-field-label">{tr("Назва")}</span>
                <input autoFocus maxLength={200} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </label>
              <div className="tk-field">
                <span className="tk-field-label">{tr("Колір")}</span>
                <ColorPicker name={`department-color-${editing.id || "new"}`} value={editing.color} onChange={(color) => setEditing({ ...editing, color })} />
              </div>
              <DepartmentChip department={{ name: editing.name || tr("Новий відділ"), color: editing.color }} />
            </div>
          }
          confirmLabel={editing.id ? tr("Зберегти") : tr("Додати")}
          busy={busy}
          onCancel={() => setEditing(null)}
          onConfirm={async () => {
            const args = editing.id ? { id: editing.id, name: editing.name.trim(), color: editing.color } : { name: editing.name.trim(), color: editing.color };
            if (await call(editing.id ? "department_update" : "department_create", args)) setEditing(null);
          }}
        />
      )}
      {deactivating && (
        <TasksConfirmationDialog
          danger
          title={tr("Деактивувати відділ «{name}»?", { name: deactivating.name })}
          text={tr("Відділ зникне з вибору для нових завдань; наявні завдання зберігають його. Відділ можна відновити.")}
          confirmLabel={tr("Деактивувати")}
          busy={busy}
          onCancel={() => setDeactivating(null)}
          onConfirm={async () => {
            await call("department_set_active", { id: deactivating.id, active: false });
            setDeactivating(null);
          }}
        />
      )}
    </section>
  );
}
