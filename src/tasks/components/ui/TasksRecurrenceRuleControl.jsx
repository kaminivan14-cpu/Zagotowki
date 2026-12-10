import { useId, useState } from "react";
import { tr } from "../../../i18n/runtime";
import { useLocale } from "../../../i18n/useLocale";
import TasksIcon from "./TasksIcon";
import TasksButton from "./TasksButton";
import { presets, presetOf, applyPreset, ruleSummary, nextDates, ruleProblem, weekdayShort } from "../../../shared/recurringRule";
// Recurrence of a recurring template (РБ-023). Same compact pattern as the РБ-005 control (TasksRecurrenceControl):
// one-line summary + «Налаштувати повторення» panel, extended with the template options (Nth weekday, quarterly,
// execution time, start date, end condition). `value === null` means «no own recurrence» (grouping / copied node).
export default function TasksRecurrenceRuleControl({ value, onChange, today, allowNone = false, disabled = false }) {
  useLocale();
  const [open, setOpen] = useState(!value ? false : true);
  const daysId = useId();
  const r = value;
  const set = (patch) => onChange({ ...r, ...patch });
  const problem = ruleProblem(r);
  return (
    <div className="recurrence-control recurrence-rule-control">
      <div className="recurrence-control-row">
        <label className="recurrence-control-select">
          <TasksIcon name="repeat" size={16} className="tk-muted" />
          <select
            aria-label={tr("Повторення")}
            disabled={disabled}
            value={r ? presetOf(r) : "none"}
            onChange={(e) => {
              if (e.target.value === "none") onChange(null);
              else onChange(applyPreset(r || { time: "17:00", starts_on: today, end_type: "never" }, e.target.value));
            }}
          >
            {allowNone && <option value="none">{tr("Без власного повторення")}</option>}
            {presets.map(([v, l]) => (
              <option key={v} value={v}>
                {tr(l)}
              </option>
            ))}
          </select>
        </label>
        {r && (
          <TasksButton size="sm" variant="link" icon="settings" disabled={disabled} aria-expanded={open} onClick={() => setOpen(!open)}>
            {tr("Налаштувати повторення")}
          </TasksButton>
        )}
      </div>
      {r && <p className="recurrence-control-summary">{ruleSummary(r)}</p>}
      {r && open && (
        <fieldset className="recurrence-control-panel recurrence-rule-panel" disabled={disabled}>
          <legend className="sr-only">{tr("Налаштування повторення")}</legend>
          <div className="recurrence-rule-grid">
            <label className="tk-field">
              <span className="tk-field-label">
                {r.frequency === "daily" ? tr("Кожні N днів") : r.frequency === "weekly" ? tr("Кожні N тижнів") : r.frequency === "monthly" ? tr("Кожні N місяців") : tr("Кожні N років")}
              </span>
              <input type="number" min="1" max="999" value={r.interval || 1} onChange={(e) => set({ interval: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label className="tk-field">
              <span className="tk-field-label">{tr("Час виконання")}</span>
              <input type="time" value={r.time} required onChange={(e) => set({ time: e.target.value })} />
            </label>
            <label className="tk-field">
              <span className="tk-field-label">{tr("Дата початку")}</span>
              <input type="date" value={r.starts_on} required onChange={(e) => set({ starts_on: e.target.value })} />
            </label>
          </div>
          {r.frequency === "weekly" && (
            <div className="recurrence-rule-days">
              <span className="tk-field-label" id={daysId}>
                {tr("Дні тижня")}
              </span>
              {/* Seven equal toggle chips (one row at every width); each is a real checkbox for keyboard and AT. */}
              <div className="recurrence-weekdays" role="group" aria-labelledby={daysId}>
                {weekdayShort.map((d, i) => {
                  const on = (r.days_of_week || []).includes(i + 1);
                  return (
                    <label key={d} className={`recurrence-day ${on ? "is-on" : ""}`.trim()}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => set({ days_of_week: e.target.checked ? [...(r.days_of_week || []), i + 1].sort((a, b) => a - b) : (r.days_of_week || []).filter((x) => x !== i + 1) })}
                      />
                      <span>{tr(d)}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          {r.frequency === "monthly" && (
            <div className="recurrence-rule-grid">
              <label className="tk-field">
                <span className="tk-field-label">{tr("Спосіб")}</span>
                <select value={r.monthly_mode || "day"} onChange={(e) => onChange({ ...applyPreset(r, e.target.value === "day" ? "monthly_day" : "monthly_weekday"), interval: r.interval })}>
                  <option value="day">{tr("У певне число")}</option>
                  <option value="weekday">{tr("У N-й день тижня")}</option>
                </select>
              </label>
              {(r.monthly_mode || "day") === "day" ? (
                <label className="tk-field">
                  <span className="tk-field-label">{tr("Число місяця")}</span>
                  <input type="number" min="1" max="31" value={r.day_of_month || 1} onChange={(e) => set({ day_of_month: Math.min(31, Math.max(1, Number(e.target.value) || 1)) })} />
                </label>
              ) : (
                <>
                  <label className="tk-field">
                    <span className="tk-field-label">{tr("Тиждень місяця")}</span>
                    <select value={r.week_of_month} onChange={(e) => set({ week_of_month: Number(e.target.value) })}>
                      {[[1, "Перший"], [2, "Другий"], [3, "Третій"], [4, "Четвертий"], [5, "П’ятий"], [-1, "Останній"]].map(([v, l]) => (
                        <option key={v} value={v}>
                          {tr(l)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="tk-field">
                    <span className="tk-field-label">{tr("День тижня")}</span>
                    <select value={r.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>
                      {weekdayShort.map((d, i) => (
                        <option key={d} value={i + 1}>
                          {tr(d)}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </div>
          )}
          <div className="recurrence-rule-grid">
            <label className="tk-field">
              <span className="tk-field-label">{tr("Закінчення")}</span>
              <select value={r.end_type || "never"} onChange={(e) => set({ end_type: e.target.value, until: e.target.value === "until" ? r.until || r.starts_on : undefined, count: e.target.value === "count" ? r.count || 10 : undefined })}>
                <option value="never">{tr("Ніколи")}</option>
                <option value="until">{tr("У дату")}</option>
                <option value="count">{tr("Після кількості повторень")}</option>
              </select>
            </label>
            {r.end_type === "until" && (
              <label className="tk-field">
                <span className="tk-field-label">{tr("Дата закінчення")}</span>
                <input type="date" value={r.until || ""} min={r.starts_on} onChange={(e) => set({ until: e.target.value })} />
              </label>
            )}
            {r.end_type === "count" && (
              <label className="tk-field">
                <span className="tk-field-label">{tr("Кількість повторень")}</span>
                <input type="number" min="1" max="10000" value={r.count || 1} onChange={(e) => set({ count: Math.max(1, Number(e.target.value) || 1) })} />
              </label>
            )}
          </div>
          {problem ? (
            <p role="alert" className="tk-inline-error">
              {problem}
            </p>
          ) : (
            <p className="tk-muted recurrence-rule-preview">
              {tr("Найближчі дати")}: {nextDates(r, today, 3).map((d) => d.split("-").reverse().join(".")).join(", ") || "—"}
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}
