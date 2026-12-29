import { useMemo, useState } from "react";
import { getLocale, tr } from "../../../i18n/runtime";
import TasksPopover from "./TasksPopover";
import TasksIcon from "./TasksIcon";
import { addDays, localToInstant } from "../../dateTime";
import { QUICK_TIMES, TIME_STEPS, instantToLocal, parseManual } from "../../dateTimePicker";
// One «calendar + time» field (РБ-058) for every date input with time: deadline (mode "instant": a moment in the company
// time zone), «Заплановано на» (mode "date-time": a calendar day, time optional) and date filters (mode "date").
// Time in 15-minute steps, quick choices 09:00 / 12:00 / 18:00 / 23:59 («кінець дня»), manual entry «ДД.ММ.РРРР ГГ:хх»,
// clearing when allowed. Every completed choice calls onChange once with the new value (autosave in the card).
const dmy = (d) => (d ? d.split("-").reverse().join(".") : "");
function monthGrid(month) {
  // Monday-first weeks covering the month
  const first = `${month}-01`;
  const weekday = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -weekday);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
export default function TasksDateTimePicker({
  mode = "instant",
  value,
  zone,
  onChange,
  clearable = true,
  label,
  disabled = false,
  placeholder,
  today,
  defaultTime = "18:00",
  className = "",
  tone = "",
  min,
  // Stage 5 (РБ-072): a list cell opens the picker from its own display (e.g. the red overdue date)
  trigger: customTrigger,
  triggerClassName: customTriggerClass,
}) {
  const local = useMemo(
    () => (mode === "instant" ? instantToLocal(value, zone) : mode === "date-time" ? { date: value?.date || "", time: value?.time ? String(value.time).slice(0, 5) : "" } : { date: value || "", time: "" }),
    [mode, value, zone],
  );
  const todayDay = today || instantToLocal(new Date().toISOString(), zone || "Europe/Warsaw").date;
  const [month, setMonth] = useState(() => (local.date || todayDay).slice(0, 7));
  const [text, setText] = useState(null),
    [problem, setProblem] = useState("");
  const withTime = mode !== "date";
  const shown = local.date ? `${dmy(local.date)}${local.time ? ` ${local.time}` : ""}` : "";
  const commit = (date, time) => {
    setProblem("");
    if (!date) {
      if (!clearable) return;
      onChange(mode === "date" ? "" : null);
      return;
    }
    if (min && date < min) {
      setProblem(tr("Дата раніше дозволеної"));
      return;
    }
    if (mode === "date") return onChange(date);
    if (mode === "date-time") return onChange({ date, time: time || null });
    try {
      onChange(localToInstant(`${date}T${time || defaultTime}`, zone));
    } catch {
      setProblem(tr("Цей місцевий час неоднозначний або не існує через зміну годинника. Оберіть інший час."));
    }
  };
  const pickDay = (day) => commit(day, local.time || (mode === "instant" ? defaultTime : ""));
  const pickTime = (time) => commit(local.date || todayDay, time);
  const manual = () => {
    if (text == null) return;
    const parsed = parseManual(text, Number(todayDay.slice(0, 4)));
    if (!parsed) {
      setProblem(withTime ? tr("Формат: ДД.ММ.РРРР ГГ:хх") : tr("Формат: ДД.ММ.РРРР"));
      return;
    }
    setText(null);
    commit(parsed.date, parsed.time || (mode === "instant" ? local.time || defaultTime : ""));
  };
  const lang = getLocale(),
    monthName = new Intl.DateTimeFormat(lang, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`)),
    weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + i))));
  const shift = (n) => {
    const d = new Date(`${month}-15T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + n);
    setMonth(d.toISOString().slice(0, 7));
  };
  return (
    <span className={`tk-dtp ${tone ? `tk-dtp-${tone}` : ""} ${className}`.trim()}>
      <TasksPopover
        label={label}
        disabled={disabled}
        triggerClassName={customTriggerClass || `tk-btn tk-btn-secondary tk-btn-sm tk-dtp-trigger ${local.date ? "" : "is-empty"}`.trim()}
        panelClassName="tk-dtp-panel"
        onClose={() => {
          setText(null);
          setProblem("");
          setMonth((local.date || todayDay).slice(0, 7));
        }}
        trigger={
          customTrigger || (
            <>
              <TasksIcon name="calendar" size={14} />
              <span className="tk-dtp-value">{shown || placeholder || tr("Не вказано")}</span>
            </>
          )
        }
      >
        <div className="tk-dtp-body">
          <label className="tk-dtp-manual">
            <span className="sr-only">{withTime ? tr("Дата й час вручну") : tr("Дата вручну")}</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder={withTime ? "ДД.ММ.РРРР ГГ:хх" : "ДД.ММ.РРРР"}
              value={text ?? shown}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  manual();
                }
              }}
              onBlur={manual}
            />
          </label>
          <div className="tk-dtp-month">
            <button type="button" className="tk-btn tk-btn-ghost tk-btn-sm" aria-label={tr("Попередній місяць")} onClick={() => shift(-1)}>
              <TasksIcon name="chevronLeft" size={14} />
            </button>
            <strong>{monthName}</strong>
            <button type="button" className="tk-btn tk-btn-ghost tk-btn-sm" aria-label={tr("Наступний місяць")} onClick={() => shift(1)}>
              <TasksIcon name="chevronRight" size={14} />
            </button>
          </div>
          <div className="tk-dtp-grid" role="grid" aria-label={monthName}>
            {weekdays.map((w) => (
              <span key={w} className="tk-dtp-weekday" aria-hidden="true">
                {w}
              </span>
            ))}
            {monthGrid(month).map((day) => (
              <button
                key={day}
                type="button"
                className={`tk-dtp-day ${day.slice(0, 7) !== month ? "is-outside" : ""} ${day === todayDay ? "is-today" : ""} ${day === local.date ? "is-selected" : ""}`.trim()}
                aria-pressed={day === local.date}
                aria-label={dmy(day)}
                disabled={Boolean(min && day < min)}
                onClick={() => pickDay(day)}
              >
                {Number(day.slice(8))}
              </button>
            ))}
          </div>
          {withTime && (
            <div className="tk-dtp-time">
              <div className="tk-dtp-quick" role="group" aria-label={tr("Швидкий вибір часу")}>
                {QUICK_TIMES.map((q) => (
                  <button key={q} type="button" className={`tk-btn tk-btn-secondary tk-btn-sm ${local.time === q ? "is-active" : ""}`.trim()} aria-pressed={local.time === q} onClick={() => pickTime(q)}>
                    {q === "23:59" ? tr("кінець дня 23:59") : q}
                  </button>
                ))}
              </div>
              <label className="tk-dtp-select">
                <span>{tr("Час")}</span>
                <select value={TIME_STEPS.includes(local.time) ? local.time : local.time ? "custom" : ""} onChange={(e) => (e.target.value === "" ? commit(local.date, "") : pickTime(e.target.value))}>
                  {mode === "date-time" && <option value="">{tr("Без часу")}</option>}
                  {mode === "instant" && !local.time && <option value="">—</option>}
                  {local.time && !TIME_STEPS.includes(local.time) && <option value="custom">{local.time}</option>}
                  {TIME_STEPS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {problem && (
            <p className="tk-field-message" role="alert">
              {problem}
            </p>
          )}
          <div className="tk-dtp-foot">
            <button type="button" className="tk-btn tk-btn-ghost tk-btn-sm" onClick={() => pickDay(todayDay)}>
              {tr("Сьогодні")}
            </button>
            {clearable && local.date && (
              <button type="button" className="tk-btn tk-btn-ghost tk-btn-sm" data-popover-close onClick={() => commit("", "")}>
                {tr("Очистити")}
              </button>
            )}
            <button type="button" className="tk-btn tk-btn-primary tk-btn-sm" data-popover-close>
              {tr("Готово")}
            </button>
          </div>
        </div>
      </TasksPopover>
    </span>
  );
}
