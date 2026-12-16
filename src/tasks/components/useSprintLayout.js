import { useState } from "react";
import { readPref, writePref, prefKey } from "../sprints";
import { canonicalStatus } from "../statusModel";
// Collapsed / expanded state per section, remembered for the user (РБ-043). Default: active sprint + Backlog open.
export function useCollapsed(employeeId, page) {
  const key = prefKey(employeeId, `${page}:collapsed`);
  const [state, setState] = useState(() => readPref(key, {}));
  const isCollapsed = (groupKey, defaultOpen) => (groupKey in state ? state[groupKey] : !defaultOpen);
  const toggle = (groupKey, defaultOpen) =>
    setState((s) => {
      const next = { ...s, [groupKey]: !(groupKey in s ? s[groupKey] : !defaultOpen) };
      writePref(key, next);
      return next;
    });
  return { isCollapsed, toggle };
}

// HTML5 drag-and-drop between sections; the menu «Перемістити в спринт…» and the bulk action are the keyboard / touch
// alternative. Only matching (non-context) open rows the user may edit are drag sources; the server decides.
export function useSprintDrag(onDropTask) {
  const [drag, setDrag] = useState(null),
    [over, setOver] = useState(null);
  const source = (row, groupKey) =>
    row.match !== false && row.can_edit && !["completed", "cancelled"].includes(canonicalStatus(row.status))
      ? {
          draggable: true,
          "data-draggable": "true",
          onDragStart: (e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", `#${row.id}`);
            setDrag({ id: row.id, from: groupKey });
          },
          onDragEnd: () => {
            setDrag(null);
            setOver(null);
          },
        }
      : {};
  const target = (groupKey, sprintTarget, accepts = true) => ({
    over: Boolean(drag && accepts && over === groupKey && drag.from !== groupKey),
    dragging: Boolean(drag && drag.from !== groupKey),
    accepts,
    handlers: accepts
      ? {
          onDragOver: (e) => {
            if (!drag || drag.from === groupKey) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (over !== groupKey) setOver(groupKey);
          },
          onDragLeave: (e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setOver((o) => (o === groupKey ? null : o));
          },
          onDrop: (e) => {
            e.preventDefault();
            const d = drag;
            setDrag(null);
            setOver(null);
            if (d && d.from !== groupKey) onDropTask(d.id, sprintTarget);
          },
        }
      : {},
  });
  return { drag, source, target };
}


// Tree rows of the sprint tables: context ancestors open by default (their members must be visible, У-040), every
// other row closed; the user's own toggles win until the set of context rows changes (a new search / filter result
// opens its ancestors again, as on the former list). Derived during render — no state set from an effect.
export function useTreeExpansion(contextIds) {
  const key = [...contextIds].sort((a, b) => a - b).join(",");
  const [state, setState] = useState(() => ({ key, toggled: new Map() }));
  const context = new Set(contextIds);
  const toggled = state.key === key ? state.toggled : new Map([...state.toggled].filter(([id]) => !context.has(id)));
  const expanded = new Set();
  for (const id of contextIds) if (toggled.get(id) !== false) expanded.add(id);
  for (const [id, on] of toggled) if (on) expanded.add(id);
  const onChange = (next) => {
    const m = new Map(toggled);
    for (const id of new Set([...expanded, ...next])) if (expanded.has(id) !== next.has(id)) m.set(id, next.has(id));
    setState({ key, toggled: m });
  };
  return [expanded, onChange];
}
