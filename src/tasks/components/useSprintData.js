import { useEffect, useMemo, useState } from "react";
import { read, errorText } from "../client";
// tasks_sprint_data with the page revision; rows by id for the context chain
export function useSprintData({ revision, showClosed, retry }) {
  // `key` of the answer in hand: loading = the request for the current key has not answered yet (no state set in the
  // effect body itself)
  const key = `${revision}:${Boolean(showClosed)}:${retry}`;
  const [state, setState] = useState({ data: null, error: "", key: null });
  useEffect(() => {
    let alive = true;
    read("tasks_sprint_data", { p_query: { show_closed: Boolean(showClosed) } })
      .then((data) => alive && setState({ data, error: "", key }))
      .catch((e) => alive && setState((s) => ({ ...s, error: errorText(e), key })));
    return () => {
      alive = false;
    };
  }, [key, showClosed]);
  const derived = useMemo(() => {
    const d = state.data;
    if (!d) return null;
    const rows = d.rows || [],
      byId = new Map(rows.map((r) => [r.id, r])),
      sprintsById = new Map((d.sprints || []).map((s) => [s.id, s]));
    return { ...d, rows, byId, sprintsById, scope: rows.filter((r) => r.in_scope) };
  }, [state.data]);
  return { error: state.error, loading: state.key !== key, sprintData: derived };
}

