import { useCallback, useEffect, useId, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read, errorText } from "../client";
// TODO: TasksIcon no longer needed here — the search icon comes from TasksSearchInput.
// import TasksIcon from "./ui/TasksIcon";
import TasksSearchInput from "./ui/TasksSearchInput";
import useTasksDismissable from "./ui/useTasksDismissable";
import { StatusBadge } from "./TaskBadges";
// Server-side task search used for the parent field (РБ-008) and dependencies. Excludes the current
// task and its descendants on the server (tasks_parent_candidates); never loads the whole task tree.
// The results float under the field with the field's width (never widening the form); long titles are truncated
// with an ellipsis. Outside click or Escape closes the list (shared dismiss hook, like menus and popovers).
export default function TaskSearchSelect({ excludeTaskId = null, exclude = [], onSelect, placeholder, autoFocus = false, disabled = false }) {
  const [query, setQuery] = useState(""),
    [results, setResults] = useState([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [open, setOpen] = useState(false);
  const generation = useRef(0),
    listId = useId();
  const close = useCallback(() => setOpen(false), []);
  const ref = useTasksDismissable(open, close),
    listRef = useRef(null);
  // Keep the opened list in view inside a scrolling dialog body (it may open near the sticky footer).
  useEffect(() => {
    if (open) listRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open, results.length]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const n = ++generation.current;
    setLoading(true);
    const timer = setTimeout(() => {
      read("tasks_parent_candidates", { p_task: excludeTaskId, p_search: query, p_limit: 20 })
        .then((rows) => {
          if (alive && n === generation.current) {
            setResults(rows.filter((r) => !exclude.includes(r.id)));
            setError("");
          }
        })
        .catch((e) => {
          if (alive && n === generation.current) setError(errorText(e));
        })
        .finally(() => {
          if (alive && n === generation.current) setLoading(false);
        });
    }, 200);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, open, excludeTaskId, exclude.join(",")]);
  return (
    <div ref={ref} className="task-search-select tk-form" data-open={open ? "" : undefined}>
      <TasksSearchInput
        label={tr("Пошук завдань")}
        aria-label={tr("Пошук завдань")}
        autoFocus={autoFocus}
        disabled={disabled}
        placeholder={placeholder || tr("Пошук завдань...")}
        value={query}
        aria-controls={open ? listId : undefined}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <div ref={listRef} id={listId} className="task-search-results" role="listbox" aria-label={tr("Результати пошуку")}>
          {error ? (
            <p className="tk-inline-error">{error}</p>
          ) : loading && !results.length ? (
            <p className="tk-muted">{tr("Завантаження…")}</p>
          ) : !results.length ? (
            <p className="tk-muted">{tr("Завдань не знайдено")}</p>
          ) : (
            results.map((t) => (
              <button
                type="button"
                role="option"
                aria-selected="false"
                key={t.id}
                className="dependency-result task-search-item"
                onClick={() => {
                  onSelect(t);
                  setQuery("");
                  setOpen(false);
                }}
              >
                <span className="task-tree-id">#{t.id}</span>
                <span className="task-search-title" title={t.title}>
                  {t.title}
                </span>
                <StatusBadge status={t.status} />
                {t.assignee && (
                  <small className="tk-muted task-search-assignee" title={t.assignee}>
                    {t.assignee}
                  </small>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
