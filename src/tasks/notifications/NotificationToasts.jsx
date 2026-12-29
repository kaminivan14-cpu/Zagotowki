import { useEffect, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import { read } from "../client";
import TasksIcon from "../components/ui/TasksIcon";
import { notificationText } from "./notificationText";
// РБ-081 «Звичайне»: a new notification pops up for a few seconds (click opens the task through its address, РБ-082).
// The server hands out only unread «Звичайне» items newer than the last seen one (tasks_notifications_latest); the first
// answer is the baseline, so nothing that existed before the page opened pops up. «Фонове» / «Вимкнено» never do.
const LIFETIME = 8000;
export default function NotificationToasts({ revision, onOpenTask }) {
  const [items, setItems] = useState([]);
  const after = useRef(undefined),
    timers = useRef(new Map());
  useEffect(() => {
    let alive = true;
    read("tasks_notifications_latest", { p_after: after.current ?? null })
      .then((r) => {
        if (!alive || !r || typeof r !== "object") return;
        const first = after.current === undefined;
        after.current = Math.max(after.current || 0, Number(r.latest_id) || 0);
        if (first) return;
        const fresh = (r.items || []).filter((n) => n.delivery !== "background").slice(0, 3);
        if (fresh.length) setItems((old) => [...fresh.reverse(), ...old].slice(0, 3));
      })
      .catch(() => null); // an older server: no pop-ups, the bell still counts
    return () => {
      alive = false;
    };
  }, [revision]);
  useEffect(() => {
    const map = timers.current;
    for (const n of items)
      if (!map.has(n.id))
        map.set(
          n.id,
          setTimeout(() => {
            map.delete(n.id);
            setItems((list) => list.filter((x) => x.id !== n.id));
          }, LIFETIME),
        );
  }, [items]);
  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const t of map.values()) clearTimeout(t);
    };
  }, []);
  if (!items.length) return null;
  return (
    <div className="tk-notification-toasts" role="status" aria-live="polite">
      {items.map((n) => {
        const text = notificationText(n);
        return (
          <div key={n.id} className="tk-notification-toast">
            <TasksIcon name="bell" size={16} />
            <button
              type="button"
              className="tk-notification-toast-body"
              onClick={() => {
                setItems((list) => list.filter((x) => x.id !== n.id));
                if (n.task) onOpenTask({ id: n.task.id, title: n.task.title });
              }}
            >
              <strong>{text.actor}</strong> {text.action}
              <span className="tk-notification-toast-title">{text.title}</span>
            </button>
            <button type="button" className="tk-notification-toast-close" aria-label={tr("Закрити повідомлення")} onClick={() => setItems((list) => list.filter((x) => x.id !== n.id))}>
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
