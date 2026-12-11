import { tr } from "../../i18n/runtime";
import TasksIcon from "../components/ui/TasksIcon";
import TasksButton from "../components/ui/TasksButton";
import { availableSections } from "./navigation";
// Persistent vertical navigation (РБ-003). On narrow screens the same element becomes a bottom bar.
// РБ-041 order: «Створити завдання», «Завдання», «Періодичні завдання», «Процеси». РБ-036 (owner, 2026-12-10): the trash
// stays where it was — the account menu — and is not repeated in the sidebar.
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
export default function WorkSidebar({ screen, onNavigate, onCreate, capabilities, canCreate }) {
  return (
    <aside className="work-sidebar">
      <div className="work-sidebar-create">
        <TasksButton variant="primary" icon="plus" onClick={onCreate} disabled={!canCreate} className="work-create">
          {tr("Створити завдання")}
        </TasksButton>
      </div>
      <nav className="work-nav" aria-label={tr("Розділи роботи")}>
        {availableSections(capabilities).map((s) => (
          <NavButton key={s.id} section={s} screen={screen} onNavigate={onNavigate} />
        ))}
      </nav>
    </aside>
  );
}
