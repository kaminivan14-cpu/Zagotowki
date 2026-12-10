// Tasks-owned copy of src/ui/ActionMenu.jsx: the Tasks module styles and evolves it independently.
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import TasksIcon from "./TasksIcon";
import useTasksDismissable from "./useTasksDismissable";
// Row-level "⋯" menu with stable placement. Items: { label, icon, onSelect, danger, disabled }.
// The trigger is a real button (aria-expanded / aria-haspopup="menu") rather than a <summary>.
// The open panel is rendered in a portal at the top of the nearest dialog (or the Work shell) and placed in viewport
// coordinates (position: fixed) next to the trigger: menus inside scrolling tables or sticky cells are never clipped
// or painted over by the next row. It opens upwards when there is no room below, stays inside the viewport
// horizontally and follows the trigger while the page or a container scrolls.
const GAP = 6,
  EDGE = 8;
export default function TasksDropdownMenu({
  label,
  items,
  align = "end",
  icon = "more",
  disabled = false,
  className = "",
  triggerLabel,
}) {
  const [open, setOpen] = useState(false),
    [place, setPlace] = useState(null),
    [host, setHost] = useState(null);
  const close = useCallback(() => setOpen(false), []);
  const panelRef = useRef(null),
    triggerRef = useRef(null);
  const ref = useTasksDismissable(open, close, panelRef);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const position = () => {
      const trigger = triggerRef.current,
        panel = panelRef.current;
      if (!trigger || !panel) return;
      const r = trigger.getBoundingClientRect(),
        w = panel.offsetWidth,
        h = panel.offsetHeight,
        vw = document.documentElement.clientWidth,
        vh = window.innerHeight;
      const below = r.bottom + GAP + h <= vh - EDGE || r.top - GAP - h < EDGE;
      const top = below ? r.bottom + GAP : r.top - GAP - h;
      const left = align === "end" ? r.right - w : r.left;
      setPlace({
        top: Math.max(EDGE, Math.min(top, vh - EDGE - h)),
        left: Math.max(EDGE, Math.min(left, vw - EDGE - w)),
        up: !below,
      });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, align]);
  const shown = items.filter(Boolean);
  return (
    <div
      ref={ref}
      className={`tk-menu tk-menu-${align} ${className}`.trim()}
      data-open={open ? "" : undefined}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`tk-btn tk-btn-ghost tk-btn-sm ${triggerLabel ? "" : "tk-btn-icon"}`.trim()}
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={disabled}
        onClick={(e) => {
          setPlace(null);
          setHost(e.currentTarget.closest("dialog") || e.currentTarget.closest(".work-shell") || document.body);
          setOpen((o) => !o);
        }}
      >
        <TasksIcon name={icon} />
        {triggerLabel && <span>{triggerLabel}</span>}
      </button>
      {open && host && createPortal(
        <div
          ref={panelRef}
          className={`tk-menu-items tk-menu-floating ${place?.up ? "is-up" : ""}`.trim()}
          role="menu"
          aria-label={label}
          style={
            place
              ? { top: place.top, left: place.left }
              : { top: 0, left: 0, visibility: "hidden" }
          }
        >
          {shown.map(
            ({ label: text, icon: itemIcon, onSelect, danger, disabled: off }) => (
              <button
                key={text}
                type="button"
                role="menuitem"
                className={`tk-menu-item ${danger ? "tk-menu-danger" : ""}`.trim()}
                disabled={off}
                onClick={(e) => {
                  close();
                  onSelect(e);
                }}
              >
                {itemIcon && <TasksIcon name={itemIcon} size={16} />}
                <span>{text}</span>
              </button>
            ),
          )}
        </div>,
        host,
      )}
    </div>
  );
}
