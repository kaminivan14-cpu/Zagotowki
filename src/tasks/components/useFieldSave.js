import { useEffect, useRef, useState } from "react";
// Autosave state of one card field (РБ-058 / У-056), see FieldSave.jsx for the indicator.
//  * track(save, optimistic) sends the field's command; while it runs the field shows the chosen value (`shown(server)`),
//    after a confirmed save it keeps showing it until the reloaded server value arrives, after a refusal it shows the
//    last confirmed server value again;
//  * only the newest edit of the field decides the indicator; older answers are ignored.
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export function useFieldSave() {
  const [state, setState] = useState({ status: "idle", error: null, pending: undefined, base: undefined }),
    seq = useRef(0),
    timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const track = async (save, optimistic, server) => {
    const n = ++seq.current;
    clearTimeout(timer.current);
    setState({ status: "saving", error: null, pending: optimistic, base: server });
    let result = null,
      failure = null;
    try {
      result = await save({ onError: (e) => (failure = e) });
    } catch (e) {
      failure = e;
    }
    if (n !== seq.current) return result;
    if (result) {
      setState((s) => ({ ...s, status: "saved", error: null }));
      timer.current = setTimeout(() => setState((s) => (s.status === "saved" ? { ...s, status: "idle" } : s)), 2000);
    } else setState({ status: "error", error: failure || new Error("PENDING_OPERATION"), pending: undefined, base: undefined });
    return result;
  };
  // the value to show: the pending choice until the server value changed (reload after the save) or the save failed
  const shown = (server) => (state.pending !== undefined && same(state.base, server) && state.status !== "error" ? state.pending : server);
  return { status: state.status, error: state.error, track, shown, clear: () => setState({ status: "idle", error: null, pending: undefined, base: undefined }) };
}
