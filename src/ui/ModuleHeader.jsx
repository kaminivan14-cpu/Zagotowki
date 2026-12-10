import { tr } from "../i18n/runtime";
import { useEffect, useRef } from "react";
import "./module-header.css";
export function Menu({ label, items, description, disabled }) {
  const root = useRef(null);
  // Safari does not focus a pressed button: pressing a menu item moves focus to the nearest focusable ancestor
  // (an order card has tabIndex=-1), so the blur below closed the menu before the click and the action was lost
  // (owner report 2026-11-30). A press inside the menu keeps it open; only keyboard focus leaving it closes it.
  const pressedInside = useRef(false);
  useEffect(() => {
    // Dismiss outside pointer interactions, not an ambiguous blur before click.
    const pointer = (event) => {
      const inside = Boolean(root.current?.contains(event.target));
      pressedInside.current = inside;
      if (root.current && !inside) root.current.open = false;
    };
    const keyboard = () => {
      pressedInside.current = false;
    };
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keyboard, true);
    };
  }, []);
  function close() {
    if (root.current) root.current.open = false;
  }
  return (
    <details
      ref={root}
      className="module-menu"
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
          root.current.querySelector("summary").focus();
        }
      }}
      onBlur={(event) => {
        // Touch/non-focusing buttons may blur summary with relatedTarget=null.
        // Closing here would hide the action before its click is dispatched.
        if (
          !pressedInside.current &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          close();
      }}
    >
      <summary>{label} ▾</summary>
      <div className="module-menu-items">
        {description && <span>{description}</span>}
        {items.map(
          ({
            label: actionLabel,
            action,
            disabled: itemDisabled = false,
            danger = false,
          }) => (
            <button
              key={actionLabel}
              type="button"
              className={danger ? "menu-danger" : undefined}
              disabled={disabled || itemDisabled}
              onClick={(event) => {
                close();
                action(event);
              }}
            >
              {actionLabel}
            </button>
          ),
        )}
      </div>
    </details>
  );
}
export default function ModuleHeader({
  title,
  employee,
  location,
  children,
  status,
  onWorktime,
  onEmployees,
  onModules,
  onSignOut,
  disabled = false,
}) {
  return (
    <header className="module-header">
      <div className="module-identity">
        <h1>{title}</h1>
        <p>
          {employee.name}
          {employee.role && ` · ${employee.role}`}
        </p>
        {location}
        {status}
      </div>
      {children}
      <div className="module-header-actions">
        {(onWorktime || onEmployees) && (
          <Menu
            label={tr("Інструменти")}
            disabled={disabled}
            items={[
              ...(onWorktime
                ? [{ label: tr("Час роботи"), action: onWorktime }]
                : []),
              ...(onEmployees
                ? [{ label: tr("Працівники"), action: onEmployees }]
                : []),
            ]}
          />
        )}
        {onModules && (
          <button disabled={disabled} onClick={onModules}>
            {tr("← Модулі")}
          </button>
        )}
        <Menu
          label={tr("Обліковий запис")}
          description={employee.name}
          disabled={disabled}
          items={[{ label: tr("Вийти"), action: onSignOut }]}
        />
      </div>
    </header>
  );
}
