import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksPopover from "./ui/TasksPopover";
import TasksIcon from "./ui/TasksIcon";
import { ESTIMATE_PRESETS, MAX_ESTIMATE, formatMinutes, parseDuration, presetLabel, splitMinutes } from "../duration";
// «Орієнтовний час» (РБ-059): 15 хв … 8 год and «Інше…» (hours + minutes, or a typed «2 год 30 хв» / «1h 30m»). A
// choice is a completed change: onChange(minutes) once (autosave in the card, the value of the creation form).
export default function EstimatePicker({ value, onChange, disabled = false, label = tr("Орієнтовний час"), clearable = false }) {
  const [custom, setCustom] = useState(null),
    [problem, setProblem] = useState("");
  const minutes = value == null || value === "" ? null : Number(value);
  const openCustom = () => {
    const { hours, minutes: m } = splitMinutes(minutes ?? 0);
    setCustom({ hours: String(hours || ""), minutes: String(m || ""), text: "" });
    setProblem("");
  };
  const applyCustom = () => {
    let total = custom.text.trim() ? parseDuration(custom.text) : (Number(custom.hours) || 0) * 60 + (Number(custom.minutes) || 0);
    if (!Number.isFinite(total) || total == null || total < 1 || total > MAX_ESTIMATE || !Number.isInteger(total)) {
      setProblem(tr("Вкажіть від 1 хв до 8760 год, наприклад «2 год 30 хв» або «1h 30m»."));
      return false;
    }
    setCustom(null);
    onChange(total);
    return true;
  };
  return (
    <TasksPopover
      label={label}
      disabled={disabled}
      triggerClassName="tk-btn tk-btn-secondary tk-btn-sm tk-estimate-trigger"
      panelClassName="tk-estimate-panel"
      onClose={() => setCustom(null)}
      trigger={
        <>
          <TasksIcon name="clock" size={14} />
          <span>{minutes == null ? tr("Не вказано") : formatMinutes(minutes)}</span>
          <TasksIcon name="chevronDown" size={14} />
        </>
      }
    >
      <div className="tk-estimate-presets" role="listbox" aria-label={label}>
        {ESTIMATE_PRESETS.map((m) => (
          <button key={m} type="button" role="option" aria-selected={m === minutes} className={`tk-menu-item ${m === minutes ? "is-current" : ""}`.trim()} data-popover-close onClick={() => onChange(m)}>
            {presetLabel(m)}
          </button>
        ))}
        {clearable && (
          <button type="button" role="option" aria-selected={minutes == null} className="tk-menu-item" data-popover-close onClick={() => onChange(null)}>
            {tr("Не вказано")}
          </button>
        )}
        <button type="button" className="tk-menu-item" aria-expanded={custom != null} onClick={() => (custom ? setCustom(null) : openCustom())}>
          {tr("Інше…")}
          {minutes != null && !ESTIMATE_PRESETS.includes(minutes) && <small className="tk-muted"> {formatMinutes(minutes)}</small>}
        </button>
      </div>
      {custom && (
        <form
          className="tk-estimate-custom"
          onSubmit={(e) => {
            e.preventDefault();
            if (applyCustom()) e.currentTarget.closest(".tk-popover")?.querySelector("[aria-expanded]")?.click();
          }}
        >
          <label>
            <span>{tr("год")}</span>
            <input type="number" min="0" max="8760" inputMode="numeric" value={custom.hours} autoFocus onChange={(e) => setCustom({ ...custom, hours: e.target.value, text: "" })} />
          </label>
          <label>
            <span>{tr("хв")}</span>
            <input type="number" min="0" max="59" inputMode="numeric" value={custom.minutes} onChange={(e) => setCustom({ ...custom, minutes: e.target.value, text: "" })} />
          </label>
          <label className="tk-estimate-text">
            <span>{tr("або текстом")}</span>
            <input type="text" placeholder={tr("2 год 30 хв / 1h 30m")} value={custom.text} onChange={(e) => setCustom({ ...custom, text: e.target.value })} />
          </label>
          {problem && (
            <p className="tk-field-message" role="alert">
              {problem}
            </p>
          )}
          <button type="submit" className="tk-btn tk-btn-primary tk-btn-sm">
            {tr("Застосувати")}
          </button>
        </form>
      )}
    </TasksPopover>
  );
}
