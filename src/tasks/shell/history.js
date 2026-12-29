import { useEffect, useRef } from "react";
import { viewFromSearch, searchWithView } from "./navigation.js";
import { taskIdFromSearch, searchWithTask } from "../taskLink.js";
// РБ-082 (У-065): every page of the module and every open task has its own address (`?view=<page>&task=<id>`), and the
// browser's Back / Forward walk through them one step at a time. Opening a page, a task or a subtask from a card PUSHES an
// entry; filter / sort changes only REPLACE the state of the current entry (no new step). Each entry keeps its own list
// context (filters, view, tab, groups) and scroll position in `history.state.work`, so Back restores the list exactly as
// it was; Forward reopens the task. A guest's link survives the sign-in (the address is kept) and only in-module
// parameters with strict formats are read (no redirect target ever comes from the address: no open redirect).
// Restoration order: explicit address → this entry's context → saved preferences (РБ-076) → defaults.
const STATE_KEY = "work";
const win = () => (typeof window === "undefined" ? null : window);
const work = () => win()?.history.state?.[STATE_KEY] || null;
export const entryIndex = () => work()?.idx ?? 0;
// one-shot parameters of a drill-down («Команда» → «Планування завдань» of one person in one sprint)
export function drillFromSearch(search) {
  const p = new URLSearchParams(search || "");
  const assignee = /^\d{1,18}$/.test(p.get("assignee") || "") ? Number(p.get("assignee")) : null;
  const sprint = /^\d{1,18}$/.test(p.get("sprint") || "") ? Number(p.get("sprint")) : null;
  return assignee || sprint ? { assignee, sprint } : null;
}
export function readLocation() {
  const w = win();
  if (!w) return { screen: null, task: null, drill: null };
  return { screen: viewFromSearch(w.location.search), task: taskIdFromSearch(w.location.search), drill: drillFromSearch(w.location.search) };
}
export function urlFor({ screen, task, drill }, base = win()?.location) {
  let search = searchWithView(base?.search || "", screen);
  search = searchWithTask(search, task || null);
  const p = new URLSearchParams(search);
  p.delete("assignee");
  p.delete("sprint");
  if (drill?.assignee) p.set("assignee", String(drill.assignee));
  if (drill?.sprint) p.set("sprint", String(drill.sprint));
  const text = p.toString();
  return `${base?.pathname || "/"}${text ? `?${text}` : ""}${base?.hash || ""}`;
}
// the first entry of the module in this tab gets an index (a direct link: index 0, nothing of ours before it)
export function initEntry() {
  const w = win();
  if (!w || work()) return;
  w.history.replaceState({ ...(w.history.state || {}), [STATE_KEY]: { idx: 0, inApp: false, ctx: {}, scroll: null } }, "", w.location.href);
}
export function push(target) {
  const w = win();
  if (!w) return;
  const idx = entryIndex() + 1;
  w.history.pushState({ [STATE_KEY]: { idx, inApp: true, ctx: {}, scroll: null } }, "", urlFor(target));
}
export function replace(target) {
  const w = win();
  if (!w) return;
  w.history.replaceState({ ...(w.history.state || {}), [STATE_KEY]: { ...(work() || { idx: 0 }) } }, "", urlFor(target));
}
const patch = (fn) => {
  const w = win();
  if (!w) return;
  const cur = work() || { idx: 0, inApp: false, ctx: {}, scroll: null };
  w.history.replaceState({ ...(w.history.state || {}), [STATE_KEY]: fn(cur) }, "", w.location.href);
};
// the list context of `page` in the current entry (filters, view, tab, …) — replaced, never pushed
export const saveContext = (page, ctx) => patch((cur) => ({ ...cur, ctx: { ...(cur.ctx || {}), [page]: ctx } }));
export const entryContext = (page) => work()?.ctx?.[page] || null;
// the entry was opened from inside the module (closing the task may simply go Back)
export const enteredInApp = () => Boolean(work()?.inApp);
const scroller = () => win()?.document.scrollingElement || win()?.document.documentElement;
export const saveScroll = () => patch((cur) => ({ ...cur, scroll: scroller()?.scrollTop ?? 0 }));
// restore the entry's scroll position once the page has its data (after an async load)
export function useRestoreScroll(ready) {
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    const y = work()?.scroll;
    if (typeof y === "number" && y > 0) requestAnimationFrame(() => scroller()?.scrollTo?.({ top: y }));
  }, [ready]);
}
