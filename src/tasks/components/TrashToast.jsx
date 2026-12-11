import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import { errorText } from "../client";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
// РБ-036: after a deletion — «Завдання переміщено в кошик» with «Скасувати» (restores the whole deletion at once through
// the existing trash_restore rule) and «Відкрити кошик». A polite live region; it closes by itself after 12 s unless
// the pointer or the keyboard focus is inside it.
export default function TrashToast({ notice, run, busy, onOpenTrash, onClose }) {
  useLocale();
  const [error, setError] = useState(""),
    [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold || error) return undefined;
    const timer = setTimeout(onClose, 12000);
    return () => clearTimeout(timer);
  }, [hold, error, onClose]);
  return (
    <div
      className="task-toast"
      role="status"
      aria-live="polite"
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={() => setHold(false)}
    >
      <TasksIcon name="trash" size={18} />
      <div className="task-toast-text">
        <strong>{tr("Завдання переміщено в кошик")}</strong>
        {notice.title && <small className="tk-muted">«{notice.title}»</small>}
        {error && (
          <small className="task-toast-error" role="alert">
            {error}
          </small>
        )}
      </div>
      <div className="task-toast-actions">
        <TasksButton
          size="sm"
          disabled={busy}
          onClick={async () => {
            let failure = null;
            const ok = await run("trash_restore", { deletion_id: notice.id }, { onError: (e) => (failure = e) });
            if (ok) onClose();
            else if (failure) setError(errorText(failure));
          }}
        >
          {tr("Скасувати")}
        </TasksButton>
        <TasksButton size="sm" variant="link" onClick={onOpenTrash}>
          {tr("Відкрити кошик")}
        </TasksButton>
        <TasksButton size="sm" variant="ghost" icon="close" iconOnly onClick={onClose}>
          {tr("Закрити")}
        </TasksButton>
      </div>
    </div>
  );
}
