import { useEffect, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksButton from "./ui/TasksButton";
import TasksDropdownMenu from "./ui/TasksDropdownMenu";
import TasksConfirmationDialog from "./ui/TasksConfirmationDialog";
import PersonAvatar from "../employees/PersonAvatar";
import { instantLabel } from "../dateTime";
import { commentThreads } from "./commentThreads";
// Comments are COMMENT_ADDED activity events; posting uses the existing `comment` command.
// РБ-021 / У-009: the «⋯» menu offers Edit (author only) and Delete (author, director, administrator) exactly as the
// server reports in `comment.can_edit` / `comment.can_delete`; the server checks the same rules again. A deleted
// comment keeps its place as «Коментар видалено» so later comments stay in context.
// Replies (202611280001): `comment` with `reply_to`; threads are one level deep (the server attaches a reply to a reply
// to the same thread). A deleted parent stays as the «Коментар видалено» placeholder and its replies stay under it.
// When the parent is outside the loaded activity window, the server's `reply_to` summary stands in for it. «Відповісти»
// appears only when the server reports `comment.can_reply` (a database without 202611280001 offers no replies).
// 202611290001: a reply to a reply carries `reply_target` (the answered reply); it is shown as «↪ Відповідь на коментар
// <автор>: «…»» and jumps to that comment (scrolled into view and briefly highlighted).
// only the beginning of the answered comment (owner request 2026-11-29: «only part of them, 10 characters»)
const excerpt = (text, max = 10) => {
  const line = String(text || "").replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max).trimEnd()}…` : line;
};
const removed = (c) => Boolean(c?.comment?.deleted_at || c?.metadata?.deleted);

export default function CommentsSection({ task, events, run, busy, zone }) {
  const threads = commentThreads(events),
    [editing, setEditing] = useState(null), // { id, text }
    [deleting, setDeleting] = useState(null),
    [replying, setReplying] = useState(null), // { thread, to, text }
    [highlight, setHighlight] = useState(null),
    root = useRef(null),
    timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const jump = (id) => {
    const el = root.current?.querySelector(`[data-comment-id="${id}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    setHighlight(id);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHighlight(null), 2000);
  };
  const marked = (id) => (highlight === id ? " is-highlighted" : "");
  const base = { task_id: task.id, version: task.version };
  const canWrite = !task.deleted_at;

  const placeholder = (id) => (
    <div className={`task-comment is-deleted${marked(id)}`} data-comment-id={id}>
      <span className="task-comment-tombstone" aria-hidden="true" />
      <p className="task-comment-text tk-muted">{tr("Коментар видалено")}</p>
    </div>
  );

  const item = (c, thread) => {
    if (removed(c)) return placeholder(c.id);
    const state = c.comment || {};
    return (
      <div className={`task-comment${marked(c.id)}`} data-comment-id={c.id}>
        <PersonAvatar person={c.actor || { name: "?" }} size={30} />
        <div className="task-comment-body">
          <p className="task-comment-meta">
            <strong>{c.actor?.name || tr("Система")}</strong>
            <time dateTime={c.created_at}>{instantLabel(c.created_at, zone)}</time>
            {state.edited_at && (
              <span className="task-comment-edited" title={instantLabel(state.edited_at, zone)}>
                {tr("(змінено {time})", { time: instantLabel(state.edited_at, zone) })}
              </span>
            )}
            {(state.can_edit || state.can_delete) && (
              <TasksDropdownMenu
                className="task-comment-menu"
                label={tr("Дії з коментарем")}
                disabled={busy}
                items={[
                  state.can_edit ? { label: tr("Редагувати"), icon: "edit", onSelect: () => setEditing({ id: c.id, text: c.metadata?.text || "" }) } : null,
                  state.can_delete ? { label: tr("Видалити"), icon: "trash", danger: true, onSelect: () => setDeleting(c) } : null,
                ]}
              />
            )}
          </p>
          {c.reply_target && (
            <button
              type="button"
              className="task-comment-reply-target"
              title={tr("Показати коментар, на який це відповідь")}
              onClick={() => jump(c.reply_target.id)}
            >
              <span aria-hidden="true">↪</span>{" "}
              {c.reply_target.deleted ? (
                <span>{tr("Відповідь на видалений коментар")}</span>
              ) : (
                <>
                  <span>{tr("Відповідь на коментар {name}:", { name: c.reply_target.actor?.name || tr("Система") })}</span>{" "}
                  <q>{excerpt(c.reply_target.text)}</q>
                </>
              )}
            </button>
          )}
          {editing?.id === c.id ? (
            <form
              className="tk-form task-comment-edit"
              onSubmit={async (e) => {
                e.preventDefault();
                const text = editing.text.trim();
                if (!text) return;
                if (text === (c.metadata?.text || "").trim() || (await run("comment_edit", { ...base, comment_id: c.id, text }))) setEditing(null);
              }}
            >
              <label className="tk-field">
                <span className="sr-only">{tr("Текст коментаря")}</span>
                <textarea
                  aria-label={tr("Текст коментаря")}
                  value={editing.text}
                  required
                  maxLength={10000}
                  rows={3}
                  autoFocus
                  onChange={(e) => setEditing({ id: c.id, text: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      setEditing(null);
                    }
                  }}
                />
              </label>
              <div className="tk-row">
                <TasksButton type="submit" size="sm" variant="primary" disabled={busy}>
                  {tr("Зберегти")}
                </TasksButton>
                <TasksButton size="sm" variant="ghost" onClick={() => setEditing(null)}>
                  {tr("Скасувати")}
                </TasksButton>
              </div>
            </form>
          ) : (
            <p className="task-comment-text">{c.metadata?.text}</p>
          )}
          {canWrite && state.can_reply === true && editing?.id !== c.id && (
            <TasksButton
              size="sm"
              variant="link"
              className="task-comment-reply-action"
              disabled={busy}
              aria-label={tr("Відповісти: {name}", { name: c.actor?.name || tr("Система") })}
              onClick={() => setReplying({ thread, to: c.id, name: c.actor?.name || "", text: "" })}
            >
              {tr("Відповісти")}
            </TasksButton>
          )}
        </div>
      </div>
    );
  };

  // the parent of a loaded reply is older than the loaded activity: shown from the server's summary, read-only
  const stub = (s) =>
    s.deleted ? (
      placeholder(s.id)
    ) : (
      <div className="task-comment is-stub" data-comment-id={s.id}>
        <PersonAvatar person={s.actor || { name: "?" }} size={30} />
        <div className="task-comment-body">
          <p className="task-comment-meta">
            <strong>{s.actor?.name || tr("Система")}</strong>
            {s.created_at && <time dateTime={s.created_at}>{instantLabel(s.created_at, zone)}</time>}
          </p>
          <p className="task-comment-text">{s.text}</p>
          {canWrite && (
            <TasksButton size="sm" variant="link" className="task-comment-reply-action" disabled={busy} onClick={() => setReplying({ thread: s.id, to: s.id, name: s.actor?.name || "", text: "" })}>
              {tr("Відповісти")}
            </TasksButton>
          )}
        </div>
      </div>
    );

  return (
    <div className="task-comments" ref={root}>
      {!threads.length && <p className="tk-muted">{tr("Коментарів поки немає.")}</p>}
      <ul className="task-comment-list">
        {threads.map((th) => (
          <li key={th.id} className="task-comment-thread">
            {th.comment ? item(th.comment, th.id) : stub(th.stub)}
            {th.replies.length > 0 && (
              <ul className="task-comment-replies" aria-label={tr("Відповіді")}>
                {th.replies.map((r) => (
                  <li key={r.id}>{item(r, th.id)}</li>
                ))}
              </ul>
            )}
            {replying?.thread === th.id && (
              <form
                className="tk-form task-comment-reply-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const text = replying.text.trim();
                  if (!text) return;
                  if (await run("comment", { ...base, text, reply_to: replying.to })) setReplying(null);
                }}
              >
                <label className="tk-field">
                  <span className="tk-field-label">{replying.name ? tr("Відповідь для {name}", { name: replying.name }) : tr("Відповідь")}</span>
                  <textarea
                    aria-label={tr("Текст відповіді")}
                    value={replying.text}
                    required
                    maxLength={10000}
                    rows={2}
                    autoFocus
                    onChange={(e) => setReplying({ ...replying, text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        e.stopPropagation();
                        setReplying(null);
                      }
                    }}
                  />
                </label>
                <div className="tk-row">
                  <TasksButton type="submit" size="sm" variant="primary" icon="comment" disabled={busy}>
                    {tr("Надіслати відповідь")}
                  </TasksButton>
                  <TasksButton size="sm" variant="ghost" onClick={() => setReplying(null)}>
                    {tr("Скасувати")}
                  </TasksButton>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
      {canWrite && (
        <form
          className="tk-form task-comment-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            if (await run("comment", { ...base, text: new FormData(f).get("text") })) f.reset();
          }}
        >
          <label className="tk-field">
            <span className="tk-field-label">{tr("Додати коментар")}</span>
            <textarea name="text" required maxLength={10000} rows={3} placeholder={tr("Напишіть коментар...")} />
          </label>
          <div className="tk-row">
            <TasksButton type="submit" size="sm" variant="primary" icon="comment" disabled={busy}>
              {tr("Додати коментар")}
            </TasksButton>
          </div>
        </form>
      )}
      {deleting && (
        <TasksConfirmationDialog
          danger
          title={tr("Видалити коментар?")}
          text={
            deleting.comment?.reply_count > 0
              ? tr("Коментар буде видалено. Відповіді на нього ({n}) залишаться, а на його місці буде позначка «Коментар видалено»; дія записується в історію.", { n: deleting.comment.reply_count })
              : tr("Коментар буде видалено. На його місці залишиться позначка «Коментар видалено»; дія записується в історію.")
          }
          confirmLabel={tr("Видалити")}
          busy={busy}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            if (await run("comment_delete", { ...base, comment_id: deleting.id })) setDeleting(null);
          }}
        />
      )}
    </div>
  );
}
