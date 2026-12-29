import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import { supabase } from "../../supabase";
import TasksButton from "./ui/TasksButton";
import TasksIcon from "./ui/TasksIcon";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import { instantLabel } from "../dateTime";
import { ATTACHMENT_ACCEPT, BUCKET, fileProblem, namedScreenshot, uploadObject, currentUserId, openTaskFile } from "../attachments";
// Multi-file attachments (РБ-014 / РБ-066). Each file has its own row: progress of the upload, then the server check
// (file_register verifies object, type and the 5 MB limit and records the activity event), or a clear reason when it was
// refused (too large, type not allowed). One refused file never stops the others. A retry re-registers the uploaded
// object without uploading it again. `upload(files)` (ref) is used by the card for drag-and-drop and pasted screenshots;
// it resolves with the registered files [{ id, name }].
const formatSize = (bytes) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`;
const isImage = (mime) => ["image/jpeg", "image/png", "image/webp"].includes(mime);
function Thumbnail({ objectKey }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let live = true;
    supabase.storage
      .from(BUCKET)
      .createSignedUrl(objectKey, 300)
      .then(({ data }) => {
        if (live && data?.signedUrl) setUrl(data.signedUrl);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [objectKey]);
  return url ? <img src={url} alt="" className="task-attachment-thumb" /> : <TasksIcon name="image" size={22} />;
}
// `registerFile` / `removeFile` (optional) let a recurring template reuse this component (D-63); a task uses the defaults.
const TaskAttachments = forwardRef(function TaskAttachments({ task, attachments, canAttach, run, busy, zone, registerFile, removeFile, dragging = false }, ref) {
  const input = useRef(null),
    chain = useRef(Promise.resolve());
  const [queue, setQueue] = useState([]),
    [removing, setRemoving] = useState(null),
    [error, setError] = useState("");
  const [keys, setKeys] = useState({});
  useEffect(() => {
    // Signed URLs need the object key, which the details RPC omits on purpose; resolve lazily through tasks_file.
    let live = true;
    const missing = attachments.filter((a) => isImage(a.mime) && !keys[a.id]);
    if (!missing.length) return;
    Promise.all(
      missing.map((a) =>
        supabase
          .rpc("tasks_file", { p_id: a.id })
          .then(({ data }) => [a.id, data?.object_key])
          .catch(() => [a.id, null]),
      ),
    ).then((pairs) => {
      if (live) setKeys((old) => ({ ...old, ...Object.fromEntries(pairs) }));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachments.map((a) => a.id).join(",")]);
  async function openFile(file, download = false) {
    setError("");
    try {
      await openTaskFile(file, download);
    } catch {
      setError(download ? tr("Не вдалося завантажити файл") : tr("Файл недоступний"));
    }
  }
  const patch = (key, values) => setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...values } : x)));
  // registrations go one after another (the module runs one command at a time); uploads run in parallel
  function register(item) {
    const next = chain.current.then(async () => {
      patch(item.key, { state: "registering" });
      let reason = null;
      const saved = registerFile
        ? await registerFile(item.payload)
        : await run("file_register", item.payload, { onError: (e) => (reason = e) });
      if (saved) {
        setQueue((q) => q.filter((x) => x.key !== item.key));
        return { id: item.payload.id, name: item.payload.name };
      }
      patch(item.key, { state: /ATTACHMENT_TOO_LARGE/.test(reason?.message || "") ? "too_large" : /ATTACHMENT_TYPE/.test(reason?.message || "") ? "type" : "failed" });
      return null;
    });
    chain.current = next.catch(() => null);
    return next;
  }
  async function upload(list) {
    setError("");
    const files = [...(list || [])].map((f) => namedScreenshot(f));
    if (!files.length) return [];
    const uid = await currentUserId();
    const jobs = files.map(async (file) => {
      const key = crypto.randomUUID(),
        problem = fileProblem(file);
      if (problem) {
        setQueue((q) => [...q, { key, name: file.name, size: file.size, state: problem }]);
        return null;
      }
      setQueue((q) => [...q, { key, name: file.name, size: file.size, state: "uploading", progress: 0 }]);
      const objectKey = `${uid}/${key}`;
      try {
        await uploadObject(file, objectKey, (p) => patch(key, { progress: p }));
      } catch (e) {
        patch(key, { state: e?.tooLarge ? "too_large" : "upload_failed" });
        return null;
      }
      const payload = { id: key, object_key: objectKey, name: file.name, mime: file.type, size_bytes: file.size, ...(registerFile ? {} : { task_id: task.id }) };
      patch(key, { payload });
      return register({ key, payload });
    });
    return (await Promise.all(jobs)).filter(Boolean);
  }
  useImperativeHandle(ref, () => ({ upload }));
  const states = {
    uploading: tr("Завантаження…"),
    registering: tr("Збереження…"),
    failed: tr("Не вдалося зберегти файл"),
    upload_failed: tr("Не вдалося завантажити файл"),
    too_large: tr("Файл більший за 5 МБ — не завантажено"),
    type: tr("Тип файлу не дозволений — не завантажено"),
    empty: tr("Порожній файл — не завантажено"),
  };
  const failed = (s) => ["failed", "upload_failed", "too_large", "type", "empty"].includes(s);
  return (
    // РБ-030: no attachments → one compact line «Вкладень поки немає — Додати файли»
    <div
      className={`task-attachments ${!attachments.length && !queue.length && !error ? "is-empty" : ""} ${dragging && canAttach ? "is-drop-target" : ""}`.trim()}
    >
      {dragging && canAttach && (
        <p className="task-attachment-drop" role="status">
          <TasksIcon name="paperclip" size={16} /> {tr("Відпустіть файли, щоб додати їх до завдання (до 5 МБ кожен)")}
        </p>
      )}
      {error && (
        <p role="alert" className="tk-inline-error">
          {error}
        </p>
      )}
      {!attachments.length && !queue.length && <p className="tk-muted">{tr("Вкладень поки немає.")}</p>}
      <ul className="task-attachment-list">
        {attachments.map((a) => (
          <li key={a.id} className="task-attachment">
            <span className="task-attachment-preview" aria-hidden="true">
              {isImage(a.mime) && keys[a.id] ? <Thumbnail objectKey={keys[a.id]} /> : <TasksIcon name={isImage(a.mime) ? "image" : "file"} size={22} />}
            </span>
            <span className="task-attachment-info">
              <button type="button" className="task-attachment-name" title={a.name} onClick={() => openFile(a)}>
                {a.name}
              </button>
              <small>
                {formatSize(a.size_bytes)} · {a.uploaded_by?.name} · {instantLabel(a.created_at, zone)}
              </small>
            </span>
            <span className="task-attachment-actions">
              <TasksButton size="sm" variant="ghost" icon="open" iconOnly onClick={() => openFile(a)}>
                {tr("Відкрити {name}", { name: a.name })}
              </TasksButton>
              <TasksButton size="sm" variant="ghost" icon="download" iconOnly onClick={() => openFile(a, true)}>
                {tr("Завантажити {name}", { name: a.name })}
              </TasksButton>
              {a.can_remove && (
                <TasksButton size="sm" variant="ghost" icon="trash" iconOnly disabled={busy} onClick={() => setRemoving(a)}>
                  {tr("Видалити {name}", { name: a.name })}
                </TasksButton>
              )}
            </span>
          </li>
        ))}
        {queue.map((q) => (
          <li key={q.key} className={`task-attachment task-attachment-${q.state}`} data-state={q.state}>
            <span className="task-attachment-preview" aria-hidden="true">
              <TasksIcon name={failed(q.state) ? "alert" : "spinner"} size={20} className={["uploading", "registering"].includes(q.state) ? "tk-spin" : ""} />
            </span>
            <span className="task-attachment-info">
              <span className="task-attachment-name">{q.name}</span>
              {q.state === "uploading" && (
                <progress className="task-attachment-progress" max={1} value={q.progress || 0} aria-label={tr("Завантаження {name}", { name: q.name })} />
              )}
              <small role={failed(q.state) ? "alert" : "status"}>
                {states[q.state]}
                {q.state === "uploading" && ` ${Math.round((q.progress || 0) * 100)}%`}
                {q.size != null && ` · ${formatSize(q.size)}`}
              </small>
            </span>
            <span className="task-attachment-actions">
              {q.state === "failed" && q.payload && (
                <TasksButton size="sm" onClick={() => register(q)} disabled={busy}>
                  {tr("Повторити")}
                </TasksButton>
              )}
              {failed(q.state) && (
                <TasksButton size="sm" variant="ghost" icon="close" iconOnly onClick={() => setQueue((list) => list.filter((x) => x.key !== q.key))}>
                  {tr("Прибрати")}
                </TasksButton>
              )}
            </span>
          </li>
        ))}
      </ul>
      {canAttach && (
        <div className="task-attachment-add">
          <TasksButton size="sm" icon="paperclip" disabled={busy} onClick={() => input.current?.click()}>
            {tr("Додати файли (до 5 МБ)")}
          </TasksButton>
          <input
            ref={input}
            hidden
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            aria-label={tr("Файли для завантаження")}
            onChange={(e) => {
              const files = [...(e.target.files || [])];
              e.target.value = "";
              if (files.length) void upload(files);
            }}
          />
          <small className="tk-muted">
            PDF, JPG, PNG, WebP, TXT, CSV, DOC, DOCX, XLS, XLSX · {tr("перетягніть файли сюди або вставте скриншот (Ctrl+V)")}
          </small>
        </div>
      )}
      {removing && (
        <TasksConfirmationDialog
          danger
          title={tr("Видалити вкладення?")}
          text={tr("«{name}» буде вилучено із завдання. Запис про видалення збережеться в історії.", { name: removing.name })}
          confirmLabel={tr("Видалити")}
          busy={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={async () => {
            const ok = removeFile ? await removeFile(removing) : await run("attachment_remove", { task_id: task.id, version: task.version, file_id: removing.id });
            if (ok) setRemoving(null);
          }}
        />
      )}
    </div>
  );
});
export default TaskAttachments;
