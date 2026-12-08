import test from "node:test";
import assert from "node:assert/strict";
import { trackFocusModality } from "../src/ui/focusModality.js";

// Owner report 2026-11-30: Safari drew the keyboard focus ring after a mouse press. The root element records the
// last input modality; index.css hides the ring while it is "pointer".
const fakeDocument = () => Object.assign(new EventTarget(), { documentElement: { dataset: {} } });
const key = (k, extra = {}) => Object.assign(new Event("keydown"), { key: k, metaKey: false, ctrlKey: false, ...extra });

test("pointer press and keyboard navigation switch the modality; modifiers and shortcuts do not", () => {
  const doc = fakeDocument(), dataset = doc.documentElement.dataset;
  const stop = trackFocusModality(doc);
  assert.equal(dataset.inputModality, undefined); // until the first interaction the browser default applies
  doc.dispatchEvent(new Event("pointerdown"));
  assert.equal(dataset.inputModality, "pointer");
  for (const k of ["Shift", "Meta", "Control", "Alt"]) doc.dispatchEvent(key(k));
  doc.dispatchEvent(key("c", { metaKey: true }));
  doc.dispatchEvent(key("r", { ctrlKey: true }));
  assert.equal(dataset.inputModality, "pointer");
  doc.dispatchEvent(key("Tab"));
  assert.equal(dataset.inputModality, "keyboard");
  doc.dispatchEvent(new Event("pointerdown"));
  assert.equal(dataset.inputModality, "pointer");
  stop();
  doc.dispatchEvent(key("Escape"));
  assert.equal(dataset.inputModality, "pointer"); // listeners removed
});

test("no document (server rendering, tests): nothing to track", () => {
  assert.equal(typeof trackFocusModality(null), "function");
});
