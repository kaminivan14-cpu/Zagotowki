import { tr } from "../../i18n/runtime";
import { errorText } from "../client";
import TasksIcon from "./ui/TasksIcon";
// Autosave state of one card field (РБ-058 / У-056): «Збереження…» while the server works, a short «Збережено» after a
// confirmed save, the reason next to the field after a refusal (the field shows the last confirmed value again — it
// renders the server value). The newest edit of the field decides the indicator; older responses are ignored.
export function FieldSaveState({ save }) {
  if (!save || save.status === "idle") return null;
  if (save.status === "saving")
    return (
      <small className="tk-save-state is-saving" role="status">
        <TasksIcon name="spinner" size={12} className="tk-spin" /> {tr("Збереження…")}
      </small>
    );
  if (save.status === "saved")
    return (
      <small className="tk-save-state is-saved" role="status">
        <TasksIcon name="check" size={12} /> {tr("Збережено")}
      </small>
    );
  return (
    <small className="tk-save-state is-error" role="alert">
      <TasksIcon name="alert" size={12} /> {errorText(save.error)}
    </small>
  );
}
