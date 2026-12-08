import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import TasksIcon from "./TasksIcon";
// One styled option list for every native <select> of the Work module (mounted once in TasksApp).
// The <select> stays the real control: its value, `name`, `required`, labels, form submission, React onChange and
// tests (selectOption / toHaveValue) are untouched. Only the operating-system popup is replaced: a mouse press or
// Space / Enter / ↑ / ↓ / F4 on a focused select opens this list instead; choosing an option sets the select's value
// and dispatches the native input + change events. Touch devices keep the native picker (better on phones).
// Opt out per element with `data-native-select` on the select or an ancestor.
const LIST_MAX = 320,
  GAP = 4,
  EDGE = 8;
const enhanceable = (el) =>
  el instanceof HTMLSelectElement &&
  !el.multiple &&
  el.size <= 1 &&
  !el.disabled &&
  Boolean(el.closest(".work-shell")) &&
  !el.closest("[data-native-select]");
const finePointer = () => globalThis.matchMedia?.("(pointer: fine)").matches ?? true;
const readOptions = (select) =>
  [...select.options].map((o, index) => ({
    index,
    label: o.label || o.text,
    disabled: o.disabled || Boolean(o.parentElement?.disabled),
    hidden: o.hidden,
    group: o.parentElement?.tagName === "OPTGROUP" ? o.parentElement.label : null,
  }));
const usable = (o) => o && !o.disabled && !o.hidden;
function step(options, from, dir) {
  for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (usable(options[i])) return i;
  return from;
}
// Sets the native value and notifies React / forms exactly like a user choice in the native popup.
function commit(select, index) {
  if (select.selectedIndex === index) return;
  select.selectedIndex = index;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}
export default function TasksSelectEnhancer() {
  const [state, setState] = useState(null), // { select, options, active }
    [place, setPlace] = useState(null);
  const stateRef = useRef(null),
    listRef = useRef(null),
    typed = useRef({ text: "", at: 0 });
  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);
  const close = useCallback((refocus = true) => {
    const select = stateRef.current?.select;
    stateRef.current = null;
    setState(null);
    setPlace(null);
    if (refocus && select?.isConnected) select.focus();
  }, []);
  const open = useCallback((select) => {
    const options = readOptions(select);
    const active = usable(options[select.selectedIndex]) ? select.selectedIndex : step(options, -1, 1);
    setPlace(null);
    setState({ select, options, active });
  }, []);
  const choose = useCallback(
    (option) => {
      const select = stateRef.current?.select;
      if (!select || !usable(option)) return;
      close();
      commit(select, option.index);
    },
    [close],
  );
  // Global listeners: capture phase, so the native popup never opens and dialogs / menus do not see the keys.
  useEffect(() => {
    const onMouseDown = (e) => {
      const current = stateRef.current;
      if (current && listRef.current?.contains(e.target)) return;
      if (e.button === 0 && enhanceable(e.target) && finePointer()) {
        e.preventDefault();
        e.target.focus();
        if (current?.select === e.target) close();
        else open(e.target);
        return;
      }
      if (current) close(false);
    };
    const onKeyDown = (e) => {
      const current = stateRef.current;
      if (!enhanceable(e.target)) return;
      if (current?.select !== e.target) {
        const opens = [" ", "Enter", "ArrowDown", "ArrowUp", "F4"].includes(e.key) && !e.ctrlKey && !e.metaKey;
        if (opens && finePointer()) {
          e.preventDefault();
          e.stopImmediatePropagation();
          open(e.target);
        }
        return;
      }
      const { options, active } = current;
      let handled = true;
      if (e.key === "ArrowDown") setState({ ...current, active: step(options, active, 1) });
      else if (e.key === "ArrowUp") setState({ ...current, active: step(options, active, -1) });
      else if (e.key === "Home") setState({ ...current, active: step(options, -1, 1) });
      else if (e.key === "End") setState({ ...current, active: step(options, options.length, -1) });
      else if (e.key === "PageDown") setState({ ...current, active: Math.min(options.length - 1, active + 8) });
      else if (e.key === "PageUp") setState({ ...current, active: Math.max(0, active - 8) });
      else if (e.key === "Enter" || e.key === " ") choose(options[active]);
      else if (e.key === "Escape") close();
      else if (e.key === "Tab") {
        close(false);
        handled = false;
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // type-ahead: letters typed within a second form a prefix
        const now = Date.now(),
          text = (now - typed.current.at < 1000 ? typed.current.text : "") + e.key.toLowerCase();
        typed.current = { text, at: now };
        const order = [...options.slice(active + (text.length > 1 ? 0 : 1)), ...options.slice(0, active + 1)];
        const hit = order.find((o) => usable(o) && o.label.toLowerCase().startsWith(text));
        if (hit) setState({ ...current, active: hit.index });
      } else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    // a value set by other means (another script, a test) closes the list
    const onChange = (e) => {
      if (stateRef.current?.select === e.target) close(false);
    };
    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("change", onChange, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("change", onChange, true);
    };
  }, [open, close, choose]);
  const select = state?.select;
  // Mark the open select (focus ring / chevron state) and place the list under it — or above when there is no room.
  useLayoutEffect(() => {
    if (!select) return undefined;
    select.setAttribute("data-open", "");
    const position = () => {
      const list = listRef.current;
      if (!select.isConnected || !list) return close(false);
      const r = select.getBoundingClientRect(),
        vw = document.documentElement.clientWidth,
        vh = window.innerHeight;
      if (r.bottom < 0 || r.top > vh) return close(false);
      const width = Math.min(Math.max(r.width, 160), vw - 2 * EDGE),
        natural = Math.min(list.scrollHeight, LIST_MAX),
        below = vh - r.bottom - GAP - EDGE,
        above = r.top - GAP - EDGE,
        up = natural > below && above > below,
        maxHeight = Math.max(120, Math.min(LIST_MAX, up ? above : below)),
        height = Math.min(natural, maxHeight);
      setPlace({
        top: up ? r.top - GAP - height : r.bottom + GAP,
        left: Math.max(EDGE, Math.min(r.left, vw - EDGE - width)),
        width,
        maxHeight,
        up,
      });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      select.removeAttribute("data-open");
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [select, close]);
  const active = state?.active;
  useEffect(() => {
    listRef.current?.querySelector("[data-active]")?.scrollIntoView?.({ block: "nearest" });
  }, [active, place]);
  if (!state) return null;
  const host = select.closest("dialog") || select.closest(".work-shell") || document.body;
  const selected = select.selectedIndex;
  return createPortal(
    <div
      ref={listRef}
      className={`tk-select-list ${place?.up ? "is-up" : ""}`.trim()}
      role="listbox"
      aria-label={select.getAttribute("aria-label") || select.labels?.[0]?.textContent?.trim() || undefined}
      style={
        place
          ? { top: place.top, left: place.left, width: place.width, maxHeight: place.maxHeight }
          : { top: 0, left: 0, width: select.getBoundingClientRect().width, visibility: "hidden" }
      }
      onMouseDown={(e) => e.preventDefault()}
    >
      {state.options.map((o, i, all) => {
        if (o.hidden) return null;
        const header = o.group && o.group !== all[i - 1]?.group ? o.group : null;
        return [
          header && (
            <div key={`g-${o.index}`} className="tk-select-group" role="presentation">
              {header}
            </div>
          ),
          <div
            key={o.index}
            role="option"
            aria-selected={o.index === selected}
            aria-disabled={o.disabled || undefined}
            data-active={o.index === active ? "" : undefined}
            className="tk-select-option"
            title={o.label}
            onMouseMove={() => o.index !== active && usable(o) && setState({ ...state, active: o.index })}
            onClick={() => choose(o)}
          >
            <span className="tk-select-check" aria-hidden="true">
              {o.index === selected && <TasksIcon name="check" size={15} />}
            </span>
            <span className="tk-select-label">{o.label || " "}</span>
          </div>,
        ];
      })}
    </div>,
    host,
  );
}
