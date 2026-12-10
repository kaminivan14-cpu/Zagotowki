// Safari draws the keyboard focus ring (:focus-visible) when a script moves focus after a mouse or touch press: a
// dialog focusing its × on open, focus returning on close to the opener's focusable container (the process table)
// (owner report 2026-11-30). Chromium does not, because the last interaction was a pointer. The root element carries
// the last input modality, and index.css hides that ring after a pointer press; any key brings it back.
const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn"]);

export function trackFocusModality(doc = globalThis.document) {
  if (!doc?.documentElement) return () => {};
  const root = doc.documentElement;
  const set = (value) => {
    if (root.dataset.inputModality !== value) root.dataset.inputModality = value;
  };
  const pointer = () => set("pointer");
  const keyboard = (event) => {
    // modifier keys alone and shortcuts (⌘C, Ctrl+R) are not keyboard navigation
    if (MODIFIERS.has(event.key) || event.metaKey || event.ctrlKey) return;
    set("keyboard");
  };
  const capture = { capture: true }; // an options object: Node's EventTarget does not remove a boolean-capture listener
  doc.addEventListener("pointerdown", pointer, capture);
  doc.addEventListener("keydown", keyboard, capture);
  return () => {
    doc.removeEventListener("pointerdown", pointer, capture);
    doc.removeEventListener("keydown", keyboard, capture);
  };
}
