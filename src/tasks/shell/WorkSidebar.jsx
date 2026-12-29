import { tr } from "../../i18n/runtime";
import TasksIcon from "../components/ui/TasksIcon";
import TasksButton from "../components/ui/TasksButton";
import { availableSections } from "./navigation";
// Persistent vertical navigation (РБ-003). On narrow screens the same element becomes a bottom bar.
// Stage 4 РБ-048 / У-042 order: «Створити завдання», «Активний спринт», «Планування завдань», «Періодичні завдання»,
// «Процеси», Stage 5 «Команда» (РБ-079: only with server access). «Кошик» stays in the account menu only (owner decisions 2026-12-10 and 2026-12-16), not in the sidebar.
function NavButton({ section, screen, onNavigate }) {
  return (
    <button
      type="button"
      aria-pressed={screen === section.id}
      aria-current={screen === section.id ? "page" : undefined}
      onClick={() => onNavigate(section.id)}
    >
      <TasksIcon name={section.icon} size={20} />
      <span>{tr(section.label)}</span>
    </button>
  );
}
export default function WorkSidebar({ screen, onNavigate, onCreate, capabilities, canCreate, teamAccess = null }) {
  return (
    <aside className="work-sidebar">
      <div className="work-sidebar-create">
        <TasksButton variant="primary" icon="plus" onClick={onCreate} disabled={!canCreate} className="work-create">
          {tr("Створити завдання")}
        </TasksButton>
      </div>
      <nav className="work-nav" aria-label={tr("Розділи роботи")}>
        {availableSections(capabilities, { team: teamAccess }).map((s) => (
          <NavButton key={s.id} section={s} screen={screen === "sprint_history" ? "tasks" : screen} onNavigate={onNavigate} />
        ))}
      </nav>
    </aside>
  );
}
