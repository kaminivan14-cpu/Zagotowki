import { useEffect, useRef } from "react";
import { tr } from "../../i18n/runtime";
import Dialog from "./Dialog";
import TasksButton from "./ui/TasksButton";
// РБ-075: the outcome of «Копіювати посилання» (see useCopyLink).
export default function CopyLinkFeedback({ state, onClose }) {
  const input = useRef(null);
  useEffect(() => {
    if (!state) return undefined;
    if (state.ok) {
      const t = setTimeout(onClose, 3000);
      return () => clearTimeout(t);
    }
    input.current?.select();
    return undefined;
  }, [state, onClose]);
  if (!state) return null;
  if (state.ok)
    return (
      <div className="tk-copy-toast" role="status">
        {tr("Посилання скопійовано")}
      </div>
    );
  return (
    <Dialog title={tr("Скопіюйте посилання")} onClose={onClose}>
      <p>{tr("Браузер не дозволив скопіювати автоматично. Скопіюйте посилання вручну (Ctrl+C / ⌘C):")}</p>
      <input ref={input} className="tk-copy-url" readOnly value={state.url} aria-label={tr("Посилання на завдання #{id}", { id: state.id })} onFocus={(e) => e.target.select()} />
      <div className="tk-row">
        <TasksButton variant="primary" onClick={onClose}>
          {tr("Готово")}
        </TasksButton>
      </div>
    </Dialog>
  );
}
