import { useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import RichText from "./RichText";
import RichTextEditor from "./RichTextEditor";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import { useDraft } from "../drafts";
// Description (РБ-014 → РБ-065): rich text with toolbar, shortcuts and Markdown input rules; saved explicitly (a text
// draft, not an autosaved field — РБ-068 asks before an unsaved edit is lost). The text stays in the editor when the save
// fails. A text saved before Stage 5 is shown as is; editing it converts it to the rich format on save.
// `onSave(markdown)` resolves truthy on success. `onPasteFiles(files)` uploads pasted / dropped screenshots (РБ-066).
export default function DescriptionEditor({ value, format = "plain", canEdit, busy, onSave, scope, onPasteFiles, onOpenAttachment }) {
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(null),
    [saving, setSaving] = useState(false),
    [revision, setRevision] = useState(0),
    [confirmCancel, setConfirmCancel] = useState(false);
  const initial = value || "";
  // a draft exists as soon as the text was changed in the editor (the editor reports changes only)
  const dirty = editing && draft != null && draft !== initial;
  const stop = () => {
    setEditing(false);
    setDraft(null);
    setConfirmCancel(false);
  };
  useDraft(scope, dirty);
  async function save() {
    if (draft == null) return setEditing(false);
    setSaving(true);
    try {
      const ok = await onSave(draft);
      if (ok) {
        setEditing(false);
        setDraft(null);
      }
    } finally {
      setSaving(false);
    }
  }
  if (editing)
    return (
      <div className="task-description-editor tk-form">
        <RichTextEditor
          key={revision}
          value={initial}
          format={format}
          label={tr("Опис")}
          placeholder={tr("Опишіть завдання…")}
          autoFocus
          disabled={saving}
          onChange={setDraft}
          onSubmit={save}
          onCancel={() => (dirty ? setConfirmCancel(true) : stop())}
          onPasteFiles={onPasteFiles}
        />
        <div className="tk-row">
          <TasksButton size="sm" variant="primary" icon="save" loading={saving} disabled={busy || !dirty} onClick={save}>
            {tr("Зберегти опис")}
          </TasksButton>
          <TasksButton
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              setEditing(false);
              setDraft(null);
            }}
          >
            {tr("Скасувати")}
          </TasksButton>
          <small className="tk-muted">{tr("Ctrl+Enter — зберегти, Esc — скасувати")}</small>
        </div>
        {confirmCancel && (
          <TasksConfirmationDialog
            title={tr("Є незбережені зміни. Закрити без збереження?")}
            text={tr("Зміни опису буде втрачено.")}
            confirmLabel={tr("Закрити")}
            cancelLabel={tr("Залишитися")}
            onConfirm={stop}
            onCancel={() => setConfirmCancel(false)}
          />
        )}
      </div>
    );
  return (
    // РБ-030: an empty description is one compact line «Опис не додано — Додати опис»
    <div className={`task-description-view ${value ? "" : "is-empty"}`.trim()}>
      {value ? (
        <RichText className="task-description" value={value} format={format} onOpenAttachment={onOpenAttachment} />
      ) : (
        <p className="task-description tk-muted">{tr("Опис не додано")}</p>
      )}
      {canEdit && (
        <TasksButton
          size="sm"
          variant="ghost"
          icon="edit"
          onClick={() => {
            setDraft(null);
            setRevision((n) => n + 1);
            setEditing(true);
          }}
          disabled={busy}
          className="task-description-edit"
        >
          {value ? tr("Редагувати опис") : tr("Додати опис")}
        </TasksButton>
      )}
    </div>
  );
}
