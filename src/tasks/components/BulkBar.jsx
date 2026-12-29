import { useState } from "react";
import { tr } from "../../i18n/runtime";
import { errorText } from "../client";
import Dialog from "./Dialog";
import TasksButton from "./ui/TasksButton";
import TasksDateTimePicker from "./ui/TasksDateTimePicker";
import MultiPicker from "./MultiPicker";
import TagPicker from "./TagPicker";
import { DepartmentChip } from "./DepartmentChips";
import { statuses, priorities } from "../labels.uk";
import { statusFilterIds } from "../taskFilters";
import { inlineCommand, inlineEditable, inlineValue } from "../inlineEdit";
import { BULK_MODES, mergeIds, withoutSelectedDescendants, bulkSummary } from "../bulk";
import { copyTitle } from "../duplicate";
import { copyAttachment } from "../attachments";
// РБ-074: the bar at the bottom while tasks are ticked — «Вибрано: N» and Статус, Пріоритет, Виконавець, Учасники,
// Відділи, Теги, Спринт, Дедлайн, Дублювати, Видалити, «Зняти вибір». Every task gets its own command (the card's: rights,
// version, status / backlog rules on the server), one after another, then the list reloads once; the result names every
// skipped task with the server's reason («Змінено 4 з 5. 1 пропущено: #111 — …»). Several values: «Додати» / «Прибрати» /
// «Замінити» is chosen explicitly (nothing is erased silently). A task whose ancestor is selected is duplicated / deleted
// with that ancestor, not twice.
const REASON_STATUSES = ["on_hold", "cancelled"];
// QA fix D1: the summary of a finished bulk action belongs to the page, not to the bar — the bar disappears as soon as
// nothing is selected any more (every task changed), the summary stays until it is closed or the next bulk action starts.
export function BulkResult({ result, onClose }) {
  if (!result) return null;
  const details = result.skipped.length + (result.same || []).length;
  return (
    <div className={`tk-bulk-result ${result.skipped.length ? "has-failures" : ""}`.trim()} role="status">
      <div>
        <strong>{result.text}</strong>
        {details > 0 && (
          <ul className="tk-bulk-skipped">
            {result.skipped.map((s) => (
              <li key={`s${s.id}`}>
                #{s.id} {s.title} — {s.reason}
              </li>
            ))}
            {(result.same || []).map((s) => (
              <li key={`u${s.id}`} className="is-unchanged">
                #{s.id} {s.title} — {tr("без змін: значення вже таке")}
              </li>
            ))}
          </ul>
        )}
      </div>
      <TasksButton size="sm" variant="ghost" icon="close" iconOnly onClick={onClose}>
        {tr("Закрити повідомлення")}
      </TasksButton>
    </div>
  );
}
export default function BulkBar({ rows, byId, run, reload, people = [], directory, departments = [], departmentDirectory = [], tags = [], tagDirectory = [], canCreateTag, createTag, zone, onMove, onDelete, onClear, onResult, canDuplicate }) {
  const [action, setAction] = useState(null),
    [value, setValue] = useState(null),
    [mode, setMode] = useState("add"),
    [reason, setReason] = useState(""),
    [running, setRunning] = useState(false);
  const open = (a, initial = null) => {
    setAction(a);
    setValue(initial);
    setMode("add");
    setReason("");
  };
  const apply = async (build, list = rows) => {
    setRunning(true);
    onResult?.(null);
    const out = [];
    try {
      for (const t of list) {
        const plan = build(t);
        if (plan.skip) {
          out.push({ task: t, ok: false, reason: plan.skip });
          continue;
        }
        let failure = null;
        const ok = await run(plan.action, plan.args, { quiet: true, onError: (e) => (failure = e) });
        let note = null;
        // РБ-067 for every copy: its attachments are copied through Storage like in the «Дублювати» dialog
        if (ok && plan.action === "duplicate") {
          let missed = 0;
          for (const f of ok.files || []) {
            try {
              await copyAttachment({ sourceFileId: f.source_file_id, taskId: f.task_id, run });
            } catch {
              missed++;
            }
          }
          if (missed) note = tr("копію створено, не скопійовано вкладень: {n}", { n: missed });
        }
        // D3: the server answers "unchanged" when the task already had the value (no version, no history entry)
        out.push({ task: t, ok: Boolean(ok) && !note, unchanged: Boolean(ok?.unchanged) && plan.action !== "duplicate", reason: ok ? note : errorText(failure) });
      }
    } finally {
      setRunning(false);
      await reload?.();
    }
    onResult?.(bulkSummary(out));
    setAction(null);
    if (out.every((r) => r.ok)) onClear();
  };
  const field = (f, compute) => (t) => {
    if (!inlineEditable(t, f)) return { skip: tr("немає права змінювати це завдання або воно закрите") };
    const [a, args] = inlineCommand(t, f, compute(t));
    return { action: a, args };
  };
  const submit = () => {
    switch (action) {
      case "status":
        return apply((t) => (t.can_status ? { action: "status", args: { task_id: t.id, version: t.version, status: value, ...(REASON_STATUSES.includes(value) ? { reason } : {}) } } : { skip: tr("немає права змінювати статус") }));
      case "priority":
        return apply(field("priority", () => value));
      case "assignee":
        return apply(field("assignee", () => value));
      case "participants":
      case "departments":
      case "tags":
        return apply(field(action, (t) => mergeIds(inlineValue(t, action), value || [], mode)));
      case "deadline":
        return apply(field("deadline", () => value || null));
      case "duplicate":
        return apply((t) => ({ action: "duplicate", args: { task_id: t.id, title: copyTitle(t.title) } }), withoutSelectedDescendants(rows, byId));
      default:
        return null;
    }
  };
  const statusChoices = statusFilterIds.filter((s) => s !== "backlog");
  const ready = action === "status" ? Boolean(value) && (!REASON_STATUSES.includes(value) || reason.trim().length > 0) : action === "duplicate" || action === "deadline" || (value != null && (!Array.isArray(value) || value.length > 0 || mode === "replace"));
  const title = {
    status: tr("Змінити статус"),
    priority: tr("Змінити пріоритет"),
    assignee: tr("Змінити виконавця"),
    participants: tr("Учасники"),
    departments: tr("Відділи"),
    tags: tr("Теги"),
    deadline: tr("Змінити дедлайн"),
    duplicate: tr("Дублювати вибрані"),
  }[action];
  const known = new Map([...(directory || people)].map((p) => [Number(p.id), p]));
  const deptKnown = new Map([...departmentDirectory, ...departments].map((d) => [Number(d.id), d]));
  return (
    <>
      <div className="tk-bulkbar sprint-bulkbar" role="region" aria-label={tr("Дії з вибраними завданнями")}>
        <strong>{tr("Вибрано: {n}", { n: rows.length })}</strong>
        <TasksButton size="sm" onClick={() => open("status")} disabled={running}>
          {tr("Статус")}
        </TasksButton>
        <TasksButton size="sm" onClick={() => open("priority")} disabled={running}>
          {tr("Пріоритет")}
        </TasksButton>
        <TasksButton size="sm" onClick={() => open("assignee")} disabled={running}>
          {tr("Виконавець")}
        </TasksButton>
        <TasksButton size="sm" onClick={() => open("participants", [])} disabled={running}>
          {tr("Учасники")}
        </TasksButton>
        <TasksButton size="sm" onClick={() => open("departments", [])} disabled={running}>
          {tr("Відділи")}
        </TasksButton>
        <TasksButton size="sm" onClick={() => open("tags", [])} disabled={running}>
          {tr("Теги")}
        </TasksButton>
        {onMove && (
          <TasksButton size="sm" icon="calendar" onClick={() => onMove(rows.map((r) => r.id))} disabled={running}>
            {tr("Спринт")}
          </TasksButton>
        )}
        <TasksButton size="sm" onClick={() => open("deadline")} disabled={running}>
          {tr("Дедлайн")}
        </TasksButton>
        {canDuplicate && (
          <TasksButton size="sm" icon="copy" onClick={() => open("duplicate")} disabled={running}>
            {tr("Дублювати")}
          </TasksButton>
        )}
        {onDelete && (
          <TasksButton size="sm" variant="danger" icon="trash" onClick={onDelete} disabled={running}>
            {tr("Видалити")}
          </TasksButton>
        )}
        <TasksButton size="sm" variant="ghost" icon="close" onClick={onClear} disabled={running}>
          {tr("Зняти вибір")}
        </TasksButton>
      </div>
      {action && (
        <Dialog title={title} onClose={() => !running && setAction(null)} busy={running}>
          <p className="tk-muted">{tr("Буде застосовано до кожного з {n} вибраних завдань за його правилами.", { n: action === "duplicate" ? withoutSelectedDescendants(rows, byId).length : rows.length })}</p>
          {action === "status" && (
            <div className="tk-stack">
              <select aria-label={tr("Новий статус")} value={value || ""} onChange={(e) => setValue(e.target.value || null)}>
                <option value="">{tr("Оберіть статус")}</option>
                {statusChoices.map((s) => (
                  <option key={s} value={s}>
                    {statuses[s]}
                  </option>
                ))}
              </select>
              {REASON_STATUSES.includes(value) && <input aria-label={tr("Причина")} placeholder={tr("Причина (обов’язково)")} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />}
              <p className="tk-muted">{tr("Статуси змінюються по черзі; завдання, для якого крок недоступний, буде пропущено з поясненням.")}</p>
            </div>
          )}
          {action === "priority" && (
            <select aria-label={tr("Новий пріоритет")} value={value || ""} onChange={(e) => setValue(e.target.value || null)}>
              <option value="">{tr("Оберіть пріоритет")}</option>
              {Object.entries(priorities).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
          {action === "assignee" && (
            <select aria-label={tr("Новий виконавець")} value={value ?? ""} onChange={(e) => setValue(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{tr("Оберіть виконавця")}</option>
              {people
                .filter((p) => p.active !== false)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          )}
          {["participants", "departments", "tags"].includes(action) && (
            <div className="tk-stack">
              <div className="tk-segment" role="radiogroup" aria-label={tr("Як змінити")}>
                {BULK_MODES.map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={mode === id} aria-pressed={mode === id} onClick={() => setMode(id)}>
                    {tr(label)}
                  </button>
                ))}
              </div>
              {action === "tags" ? (
                <TagPicker value={value || []} tags={tags} directory={tagDirectory} onChange={setValue} onCreate={createTag} canCreate={canCreateTag && mode !== "remove"} />
              ) : action === "departments" ? (
                <MultiPicker
                  label={tr("Відділи")}
                  value={value || []}
                  options={departments.map((d) => ({ id: d.id, label: d.name }))}
                  selected={(value || []).map((id) => deptKnown.get(Number(id)) || { id, name: `#${id}` })}
                  onChange={setValue}
                  renderChip={(d, remove) => <DepartmentChip department={d} onRemove={remove} />}
                />
              ) : (
                <MultiPicker
                  label={tr("Учасники")}
                  value={value || []}
                  options={(directory || people).filter((p) => p.active !== false).map((p) => ({ id: p.id, label: p.name }))}
                  selected={(value || []).map((id) => known.get(Number(id)) || { id, name: `#${id}` })}
                  onChange={setValue}
                  renderChip={(p, remove) => (
                    <span className="tk-chip">
                      {p.name}
                      {remove && (
                        <button type="button" className="tk-dept-chip-remove" aria-label={tr("Прибрати учасника {name}", { name: p.name })} onClick={remove}>
                          ×
                        </button>
                      )}
                    </span>
                  )}
                />
              )}
              <p className="tk-muted">
                {mode === "add" ? tr("Обрані значення буде додано до наявних.") : mode === "remove" ? tr("Обрані значення буде прибрано, решта лишається.") : tr("Наявні значення буде замінено обраними.")}
              </p>
            </div>
          )}
          {action === "deadline" && (
            <div className="tk-stack">
              <TasksDateTimePicker mode="instant" value={value} zone={zone} onChange={(v) => setValue(v || null)} label={tr("Новий дедлайн")} placeholder={tr("Без дедлайну")} />
              <p className="tk-muted">{value ? tr("Завдання в беклозі буде пропущено: у беклозі немає дедлайну.") : tr("Дедлайн буде очищено (завдання в спринтах без дедлайну лишаються у своєму спринті).")}</p>
            </div>
          )}
          {action === "duplicate" && <p>{tr("Кожне завдання буде скопійовано з назвою «… (копія)», статусом «До виконання» та усіма полями, підзавданнями й вкладеннями (без коментарів, історії й часу).")}</p>}
          <div className="tk-row tk-dialog-actions">
            <TasksButton variant="ghost" onClick={() => setAction(null)} disabled={running}>
              {tr("Скасувати")}
            </TasksButton>
            <TasksButton variant="primary" loading={running} disabled={!ready || running} onClick={() => void submit()}>
              {tr("Застосувати")}
            </TasksButton>
          </div>
        </Dialog>
      )}
    </>
  );
}
