import { tr } from "../../i18n/runtime";
import TasksLanguageSwitcher from "../components/ui/TasksLanguageSwitcher";
import TasksIcon from "../components/ui/TasksIcon";
import TasksButton from "../components/ui/TasksButton";
import TasksPopover from "../components/ui/TasksPopover";
import TasksBackButton from "../components/ui/TasksBackButton";
import PersonAvatar from "../employees/PersonAvatar";
import { roleName } from "../admin/labels";
import { canOpenAdminPanel } from "./navigation";
import NotificationCenter from "../notifications/NotificationCenter";
import { HeaderTimer } from "../timer";
// Single compact header (РБ-001): module identity, language, notifications and the account menu (admin panel,
// personal settings, deleted tasks, logout). Every destination appears exactly once.
export default function WorkHeader({
  employee,
  capabilities,
  screen,
  unread,
  unreadStale = false,
  onNavigate,
  onSettings,
  onNotificationSettings,
  onModules,
  onSignOut,
  onOpenTask,
  run,
  onCreate,
  canCreate,
}) {
  const admin = canOpenAdminPanel(capabilities);
  return (
    <header className="work-header">
      <TasksBackButton
        onBack={onModules}
        label={tr("Модулі")}
        className="work-back"
      />
      <div className="work-brand">
        <span className="work-logo" aria-hidden="true">
          <TasksIcon name="work" size={18} />
        </span>
        <div className="work-brand-text">
          <h1>{tr("Робота")}</h1>
        </div>
      </div>
      <div className="work-header-actions">
        {/* РБ-069: the running (or paused) timer on every page; a click opens its task */}
        <HeaderTimer onOpenTask={onOpenTask} />
        <TasksButton
          variant="primary"
          size="sm"
          icon="plus"
          iconOnly
          className="work-create-compact"
          onClick={onCreate}
          disabled={!canCreate}
        >
          {tr("Створити завдання")}
        </TasksButton>
        <TasksLanguageSwitcher />
        <NotificationCenter
          unread={unread}
          stale={unreadStale}
          onOpenTask={onOpenTask}
          run={run}
        />
        <span className="work-header-divider" aria-hidden="true" />
        <TasksPopover
          align="end"
          label={tr("Обліковий запис")}
          triggerClassName="tk-btn tk-btn-ghost tk-btn-sm work-account"
          trigger={
            <>
              <PersonAvatar person={employee} size={28} />
              <span className="work-account-name">{employee.name}</span>
              <TasksIcon name="chevronDown" size={16} />
            </>
          }
          panelClassName="work-account-panel"
        >
          <>
            <div className="work-account-identity">
              <PersonAvatar person={employee} size={36} />
              <div>
                <strong>{employee.name}</strong>
                <small>{roleName(employee.role)}</small>
              </div>
            </div>
            <div className="tk-menu-sep" />
            {/* Admin panel, personal settings and the trash: one place, the account menu (each item once). */}
            {admin && (
              <button
                type="button"
                className={`tk-menu-item ${screen === "settings" ? "is-current" : ""}`.trim()}
                aria-current={screen === "settings" ? "page" : undefined}
                data-popover-close
                onClick={() => onNavigate("settings")}
              >
                <TasksIcon name="admin" size={16} />
                <span>{tr("Адмін панель")}</span>
              </button>
            )}
            <button
              type="button"
              className="tk-menu-item"
              data-popover-close
              onClick={onSettings}
            >
              <TasksIcon name="settings" size={16} />
              <span>{tr("Налаштування")}</span>
            </button>
            {/* РБ-081: the personal delivery mode of every notification type (profile settings) */}
            {onNotificationSettings && (
              <button type="button" className="tk-menu-item" data-popover-close onClick={onNotificationSettings}>
                <TasksIcon name="bell" size={16} />
                <span>{tr("Сповіщення")}</span>
              </button>
            )}
            {/* РБ-020 / РБ-036: the trash («Кошик») stays here, in the account menu; it lists the caller's own deletions
                (Director / Administrator: all); the server filters. */}
            <button
              type="button"
              className={`tk-menu-item ${screen === "trash" ? "is-current" : ""}`.trim()}
              aria-current={screen === "trash" ? "page" : undefined}
              data-popover-close
              onClick={() => onNavigate("trash")}
            >
              <TasksIcon name="trash" size={16} />
              <span>{tr("Кошик")}</span>
            </button>
            <div className="tk-menu-sep" />
            {/* TODO: Disabled because «Модулі» is now a visible header button (TasksBackButton); kept for reference.
              {onModules && (
                <button type="button" className="tk-menu-item" data-popover-close onClick={onModules}>
                  <TasksIcon name="modules" size={16} />
                  <span>{tr("Модулі")}</span>
                </button>
              )} */}
            <button
              type="button"
              className="tk-menu-item tk-menu-danger"
              data-popover-close
              onClick={onSignOut}
            >
              <TasksIcon name="logout" size={16} />
              <span>{tr("Вийти")}</span>
            </button>
          </>
        </TasksPopover>
      </div>
    </header>
  );
}
