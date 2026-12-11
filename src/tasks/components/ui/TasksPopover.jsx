// Tasks-owned copy of src/ui/Popover.jsx: the Tasks module styles and evolves it independently.
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import useTasksDismissable from "./useTasksDismissable";
// Anchored popover: `trigger` is the button content; children render inside the floating panel.
// The trigger is a real button (aria-expanded) so assistive tech and tests see it as one.
// Any element inside the panel carrying `data-popover-close` closes the popover when clicked.
// The open panel is kept inside the viewport (owner report 2026-12-10, filter dropdowns on smaller screens): it is shifted
// horizontally when it would cross the left / right edge, and when it does not fit below the trigger it opens upwards
// (more room there) or scrolls inside the remaining height.
const EDGE = 8;
export default function TasksPopover({
  trigger,
  triggerClassName = "tk-btn tk-btn-secondary tk-btn-sm",
  label,
  align = "start",
  width,
  children,
  onClose,
  panelClassName = "",
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => {
    setOpen(false);
    onClose?.();
  }, [onClose]);
  const ref = useTasksDismissable(open, close);
  const panelRef = useRef(null);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const el = panelRef.current;
      if (!el) return;
      el.style.transform = "";
      el.style.removeProperty("--tk-popover-max-height");
      el.classList.remove("is-up", "is-clamped");
      const vw = document.documentElement.clientWidth,
        vh = window.innerHeight,
        r = el.getBoundingClientRect();
      let dx = 0;
      if (r.right > vw - EDGE) dx = vw - EDGE - r.right;
      if (r.left + dx < EDGE) dx = EDGE - r.left;
      if (dx) el.style.transform = `translateX(${dx}px)`;
      if (r.bottom > vh - EDGE) {
        const trigger = ref.current?.querySelector("[aria-expanded]")?.getBoundingClientRect();
        const below = vh - EDGE - r.top,
          above = (trigger ? trigger.top : r.top) - EDGE - 6;
        const up = above > below && r.height > below;
        if (up) el.classList.add("is-up");
        // the height limit is a CSS variable: a panel with its own scrolling list (filters) scrolls only that list
        el.style.setProperty("--tk-popover-max-height", `${Math.max(160, Math.floor(up ? above : below))}px`);
        el.classList.add("is-clamped");
      }
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, ref]);
  return (
    <div
      ref={ref}
      className={`tk-popover tk-popover-${align}`}
      data-open={open ? "" : undefined}
    >
      <button
        type="button"
        className={triggerClassName}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="true"
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={panelRef}
          className={`tk-popover-panel ${panelClassName}`.trim()}
          style={width ? { width } : undefined}
          onClick={(e) => {
            if (e.target.closest("[data-popover-close]")) close();
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
