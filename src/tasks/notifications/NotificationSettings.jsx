import { useEffect, useState } from "react";
import { tr } from "../../i18n/runtime";
import { useLocale } from "../../i18n/useLocale";
import { read, errorText } from "../client";
import Dialog from "../components/Dialog";
import TasksButton from "../components/ui/TasksButton";
import TasksStateMessage from "../components/ui/TasksStateMessage";
import { Segmented } from "../components/SprintParts";
import { NOTIFICATION_TYPES, NOTIFICATION_MODES, defaultMode } from "./notificationTypes";
// РБ-081 «Сповіщення» (profile settings): one of «Звичайне» / «Фонове» / «Вимкнено» per event type, saved on the server at
// once for the signed-in person only (tasks_notification_settings_save); «Скинути до стандартних». A change applies to
// notifications created from now on; the existing ones stay as they are.
export default function NotificationSettings({ onClose }) {
  useLocale();
  const [modes, setModes] = useState(null),
    [error, setError] = useState(""),
    [saving, setSaving] = useState(null),
    [saved, setSaved] = useState(false);
  const apply = (r) => setModes(Object.fromEntries((r?.types || []).map((x) => [x.type, x.mode])));
  useEffect(() => {
    let alive = true;
    read("tasks_notification_settings")
      .then((r) => alive && apply(r))
      .catch((e) => alive && setError(errorText(e)));
    return () => {
      alive = false;
    };
  }, []);
  const change = async (type, mode) => {
    const before = modes;
    setModes((m) => ({ ...m, [type]: mode }));
    setSaving(type);
    setSaved(false);
    setError("");
    try {
      apply(await read("tasks_notification_settings_save", { p_modes: { [type]: mode }, p_reset: false }));
      setSaved(true);
    } catch (e) {
      setModes(before); // the confirmed value again, never a false «saved»
      setError(errorText(e));
    } finally {
      setSaving(null);
    }
  };
  const reset = async () => {
    setSaving("reset");
    setError("");
    try {
      apply(await read("tasks_notification_settings_save", { p_modes: {}, p_reset: true }));
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(null);
    }
  };
  const standard = modes && NOTIFICATION_TYPES.every(([type]) => modes[type] === defaultMode(type));
  return (
    // one way to finish («Готово» = the × of the dialog), the footer stays visible while the list scrolls
    <Dialog title={tr("Сповіщення")} onClose={onClose} className="tk-notification-settings" hideClose>
      <p className="tk-muted">
        {tr("«Звичайне» — у центрі сповіщень, з лічильником на дзвіночку та спливаючим повідомленням. «Фонове» — лише в центрі сповіщень. «Вимкнено» — не надходить. Про власні дії сповіщень немає ніколи.")}
      </p>
      {error && (
        <p role="alert" className="tk-inline-error">
          {error}
        </p>
      )}
      {!modes ? (
        !error && <TasksStateMessage kind="loading" />
      ) : (
        <ul className="tk-notification-modes">
          {NOTIFICATION_TYPES.map(([type, label]) => (
            <li key={type}>
              <span className="tk-notification-mode-label">{tr(label)}</span>
              <Segmented
                label={tr(label)}
                value={modes[type]}
                onChange={(mode) => mode !== modes[type] && void change(type, mode)}
                items={NOTIFICATION_MODES.map(([id, name]) => ({ id, label: tr(name) }))}
              />
            </li>
          ))}
        </ul>
      )}
      <footer className="tk-dialog-foot tk-notification-settings-actions">
        <span role="status" className={`tk-notification-settings-status ${saved && !saving ? "is-saved" : ""}`.trim()}>
          {saving ? tr("Збереження…") : saved ? tr("Збережено") : standard ? tr("Стандартні налаштування") : ""}
        </span>
        <TasksButton variant="secondary" icon="repeat" disabled={!modes || standard || Boolean(saving)} onClick={() => void reset()}>
          {tr("Скинути до стандартних")}
        </TasksButton>
        <TasksButton variant="primary" onClick={onClose}>
          {tr("Готово")}
        </TasksButton>
      </footer>
    </Dialog>
  );
}
