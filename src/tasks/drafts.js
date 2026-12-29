import { useEffect, useId, useSyncExternalStore } from "react";
// Unsaved text drafts (РБ-068): a description in edit mode, a comment / reply being written, a renamed title, the time
// entry form, the creation form. Autosaved card fields (РБ-058) are never drafts. Each draft registers itself while it
// differs from the saved text, under a scope (e.g. "card:226", "create"); closing / leaving a scope with drafts asks
// «Є незбережені зміни. Закрити без збереження?» first, and the browser asks before the tab is closed or reloaded.
const drafts = new Map();
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());
const inScope = (owner, scope) => !scope || owner === scope || owner.startsWith(`${scope}/`);
export const hasDrafts = (scope) => [...drafts.values()].some((owner) => inScope(owner, scope));
export function discardDrafts(scope) {
  for (const [key, owner] of drafts) if (inScope(owner, scope)) drafts.delete(key);
  notify();
}
export function useDraft(scope, dirty) {
  const key = useId();
  useEffect(() => {
    if (!dirty || !scope) return undefined;
    drafts.set(key, scope);
    notify();
    return () => {
      drafts.delete(key);
      notify();
    };
  }, [key, scope, dirty]);
}
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useHasDrafts = (scope) => useSyncExternalStore(subscribe, () => hasDrafts(scope), () => false);
// browser-native protection while any draft exists (the wording is the browser's own)
export function useUnloadGuard() {
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!hasDrafts()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);
}
