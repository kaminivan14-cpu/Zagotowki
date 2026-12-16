import { tr } from "../../i18n/runtime";
import TasksIcon from "./ui/TasksIcon";
import TasksPagination from "./ui/TasksPagination";
import { SprintMeter } from "./SprintParts";

// One sprint / Backlog block (РБ-043): light tone + coloured stripe, header sticky inside its block, collapsible.
// Header (mock-up): [toggle] title [quarter] [state] meta (dates · days left · count) … [meter] [+ Завдання] or a hint.
// The table sits flush inside the block.
export function SprintSection({ id, tone, title, subtitle, badge, meta, summary, hint, collapsed, onToggle, actions, drop, children, className = "" }) {
  return (
    <section
      className={`sprint-section ${tone || ""} ${drop?.over ? "is-drop-target" : ""} ${drop?.dragging && drop?.accepts ? "is-drop-ready" : ""} ${collapsed ? "is-collapsed" : ""} ${className}`.trim()}
      aria-labelledby={`${id}-title`}
      {...(drop?.handlers || {})}
    >
      <header className="sprint-head">
        {onToggle && (
          <button type="button" className="sprint-toggle" aria-expanded={!collapsed} aria-controls={`${id}-body`} onClick={onToggle}>
            <TasksIcon name={collapsed ? "chevronRight" : "chevronDown"} size={16} />
            <span className="sr-only">{collapsed ? tr("Розгорнути: {name}", { name: title }) : tr("Згорнути: {name}", { name: title })}</span>
          </button>
        )}
        <div className="sprint-head-title">
          <h3 id={`${id}-title`} className="sprint-name">
            {title}
          </h3>
          {subtitle && <span className="sprint-quarter">{subtitle}</span>}
          {badge}
        </div>
        {meta && <span className="sprint-meta">{meta}</span>}
        {(summary || actions || hint) && (
          <div className="sprint-head-end">
            {hint && <span className="sprint-head-hint">{hint}</span>}
            {summary && <SprintMeter done={summary.done} total={summary.total} label={tr("Прогрес спринту {name}", { name: title })} />}
            {actions && <span className="sprint-actions">{actions}</span>}
          </div>
        )}
      </header>
      {!collapsed && (
        <div id={`${id}-body`} className="sprint-body">
          {children}
        </div>
      )}
    </section>
  );
}
export function QuarterDivider({ label }) {
  return (
    <div className="sprint-quarter-divider" role="separator" aria-label={label}>
      <span>{label}</span>
    </div>
  );
}
// «Показано рядки 1–20 з 55» under a sprint table: pages of top-level rows (a parent stays with its subtasks)
export function SprintPager({ paged, onPage, label }) {
  if (paged.pages <= 1) return null;
  return (
    <TasksPagination
      page={paged.page}
      pages={paged.pages}
      onChange={onPage}
      label={label}
      summary={tr("Показано рядки {from}–{to} з {total}", { from: paged.from, to: paged.to, total: paged.roots })}
    />
  );
}
