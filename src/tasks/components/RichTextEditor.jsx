import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { tr } from "../../i18n/runtime";
import TasksIcon from "./ui/TasksIcon";
import { domToMarkdown, editorHtml, safeUrl } from "../richText";
// Editor of descriptions and comments (РБ-065): toolbar above the field, Ctrl/Cmd shortcuts, Markdown input rules
// («- », «1. », «# », «> », «```», **жирний**, _курсив_, ~~закреслений~~). The value is the Markdown of the editor
// content (format "markdown"); pasted text is inserted as plain text (no foreign HTML), pasted / dropped image files go to
// `onPasteFiles` (РБ-066) which uploads them as attachments and returns [{ id, name }] — a reference to each one is put at
// the caret («📎 name», attachment:<id>).
// The toolbar shows what is on at the caret / selection (pressed buttons: bold, italic, strike, heading, list, quote,
// code, link) and every button works on the last selection even when the field was not focused; a link under the caret
// can be changed or removed.
const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");
const mod = isMac ? "⌘" : "Ctrl";
const exec = (cmd, arg) => {
  try {
    document.execCommand(cmd, false, arg);
  } catch {
    /* the browser refused the command: the text stays as it is */
  }
};
const queryState = (cmd) => {
  try {
    return document.queryCommandState(cmd);
  } catch {
    return null; // not supported: decided from the markup instead
  }
};
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
// formats at the selection: inline ones from the browser's typing state (a toggled-off B inside bold text is off), block
// ones and links from the ancestors of the caret
function formatsAt(root) {
  const s = window.getSelection();
  const out = new Set();
  if (!root || !s?.rangeCount || !root.contains(s.anchorNode)) return null;
  const inline = { bold: queryState("bold"), italic: queryState("italic"), strike: queryState("strikeThrough") };
  for (let n = s.anchorNode.nodeType === 3 ? s.anchorNode.parentNode : s.anchorNode; n && n !== root; n = n.parentNode) {
    const t = n.tagName;
    if (/^H[1-6]$/.test(t)) out.add("heading");
    else if (t === "UL") out.add("ul");
    else if (t === "OL") out.add("ol");
    else if (t === "BLOCKQUOTE") out.add("quote");
    else if (t === "PRE") out.add("code");
    else if (t === "A") out.add("link");
    else if (inline.bold === null && (t === "STRONG" || t === "B")) out.add("bold");
    else if (inline.italic === null && (t === "EM" || t === "I")) out.add("italic");
    else if (inline.strike === null && (t === "S" || t === "STRIKE" || t === "DEL")) out.add("strike");
  }
  for (const [k, v] of Object.entries(inline)) if (v) out.add(k);
  return out;
}
function linkAt(root) {
  const s = window.getSelection();
  for (let n = s?.anchorNode?.nodeType === 3 ? s.anchorNode.parentNode : s?.anchorNode; n && n !== root; n = n.parentNode) if (n.tagName === "A") return n;
  return null;
}
// a collapsed caret at the end of the editor's text — INSIDE the last block (an empty <p><br></p> or after its last text),
// never after it: text typed at the root level makes the browser nest the next list / heading inside a paragraph
function caretAtEnd(root) {
  let last = root.lastChild;
  while (last && last.nodeType === 1 && last.lastChild && !["BR", "IMG"].includes(last.lastChild.nodeName)) last = last.lastChild;
  const r = document.createRange();
  if (!last) r.setStart(root, 0);
  else if (last.nodeType === 3) r.setStart(last, last.nodeValue.length);
  else r.setStart(last, last.lastChild?.nodeName === "BR" ? 0 : last.childNodes.length);
  r.collapse(true);
  const s = window.getSelection();
  s.removeAllRanges();
  s.addRange(r);
}
// Chrome turns a <p> into <p><ol>…</ol></p> on «list» (and similar for other blocks): a block is never kept inside a
// paragraph — it is lifted out (inline text around it stays in paragraphs of its own), the caret stays where it was
const BLOCK_TAGS = /^(OL|UL|PRE|BLOCKQUOTE|H[1-6]|P|DIV)$/;
function unnestBlocks(root) {
  const bad = [...root.querySelectorAll("p")].filter((p) => [...p.children].some((c) => BLOCK_TAGS.test(c.tagName)));
  if (!bad.length) return false;
  const s = window.getSelection();
  const keep = s.rangeCount ? [s.anchorNode, s.anchorOffset, s.focusNode, s.focusOffset] : null;
  for (const p of bad) {
    let run = null;
    for (const c of [...p.childNodes]) {
      if (c.nodeType === 1 && BLOCK_TAGS.test(c.tagName)) {
        run = null;
        p.parentNode.insertBefore(c, p);
      } else if (c.nodeType === 3 && !c.nodeValue.trim() && !run) c.remove();
      else {
        if (!run) {
          run = document.createElement("p");
          p.parentNode.insertBefore(run, p);
        }
        run.appendChild(c);
      }
    }
    p.remove();
  }
  if (keep?.[0]?.isConnected && keep[2]?.isConnected) {
    try {
      s.setBaseAndExtent(keep[0], keep[1], keep[2], keep[3]);
    } catch {
      /* the caret node changed: the browser keeps its own position */
    }
  }
  return true;
}
// the caret as a character offset of the text (list / block commands rebuild the markup and leave the caret at the start
// of the item — it goes back to the same place in the text afterwards)
function caretOffset(root) {
  const s = window.getSelection();
  if (!s.rangeCount || !s.isCollapsed || !root.contains(s.focusNode)) return null;
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(s.focusNode, s.focusOffset);
  return r.toString().length;
}
function setCaretOffset(root, n) {
  if (n == null) return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let acc = 0;
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    if (acc + t.nodeValue.length >= n) {
      window.getSelection().collapse(t, n - acc);
      return;
    }
    acc += t.nodeValue.length;
  }
  caretAtEnd(root);
}
function blockOf(node, root) {
  let n = node?.nodeType === 3 ? node.parentNode : node;
  while (n && n !== root) {
    if (/^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE)$/.test(n.tagName)) return n;
    n = n.parentNode;
  }
  return root;
}
const RichTextEditor = forwardRef(function RichTextEditor(
  { value = "", format = "markdown", onChange, label, placeholder, autoFocus = false, disabled = false, compact = false, onSubmit, onCancel, onPasteFiles, maxLength = 20000 },
  ref,
) {
  const area = useRef(null),
    saved = useRef(null),
    [linking, setLinking] = useState(null),
    [editingLink, setEditingLink] = useState(false),
    linkEl = useRef(null),
    [active, setActive] = useState(() => new Set()),
    [length, setLength] = useState(0);
  // the pressed state of the toolbar follows the caret (typing, clicks, keyboard selection, toolbar actions)
  const refresh = useCallback(() => {
    const next = formatsAt(area.current);
    if (next) setActive((old) => (sameSet(old, next) ? old : next));
  }, []);
  useEffect(() => {
    document.addEventListener("selectionchange", refresh);
    return () => document.removeEventListener("selectionchange", refresh);
  }, [refresh]);
  useEffect(() => {
    const el = area.current;
    el.innerHTML = editorHtml(value, format);
    setLength(domToMarkdown(el).length);
    if (autoFocus) {
      el.focus();
      caretAtEnd(el);
    }
    // only the initial value: later the editor owns its content (a reset remounts it with a new key)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const emit = () => {
    const md = domToMarkdown(area.current);
    setLength(md.length);
    onChange?.(md);
    refresh();
  };
  useImperativeHandle(ref, () => ({
    focus: () => area.current?.focus(),
    value: () => domToMarkdown(area.current),
    insertReferences: (files) => insertRefs(files),
  }));
  const keepSelection = () => {
    const s = window.getSelection();
    if (s.rangeCount && area.current.contains(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange();
  };
  const restore = () => {
    area.current.focus();
    if (saved.current) {
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(saved.current);
    }
  };
  function insertRefs(files) {
    if (!files?.length) return;
    restore();
    exec("insertHTML", files.map((f) => `<a href="attachment:${esc(f.id)}">📎 ${esc(f.name)}</a>&nbsp;`).join(""));
    emit();
  }
  // a toolbar button pressed while the field is not focused works on the last selection there (or the end of the text)
  const focusArea = () => {
    if (document.activeElement === area.current) return;
    if (saved.current) return restore();
    area.current.focus();
    caretAtEnd(area.current);
  };
  const inline = (cmd) => {
    focusArea();
    const list = /List$/.test(cmd),
      at = list ? caretOffset(area.current) : null;
    exec(cmd);
    unnestBlocks(area.current);
    if (list) setCaretOffset(area.current, at);
    emit();
  };
  const block = (tag) => {
    focusArea();
    const s = window.getSelection();
    const current = s.rangeCount ? blockOf(s.anchorNode, area.current) : null;
    const at = caretOffset(area.current);
    exec("formatBlock", current?.tagName === tag ? "P" : tag);
    unnestBlocks(area.current);
    setCaretOffset(area.current, at);
    emit();
  };
  const actions = [
    { id: "bold", icon: "B", label: tr("Жирний"), keys: `${mod}+B`, run: () => inline("bold") },
    { id: "italic", icon: "I", label: tr("Курсив"), keys: `${mod}+I`, run: () => inline("italic") },
    { id: "strike", icon: "S", label: tr("Закреслений"), keys: `${mod}+Shift+X`, run: () => inline("strikeThrough") },
    { id: "heading", icon: "H", label: tr("Заголовок"), keys: `${mod}+Alt+1`, run: () => block("H3") },
    { id: "ul", icon: "•", label: tr("Маркований список"), keys: `${mod}+Shift+8`, run: () => inline("insertUnorderedList") },
    { id: "ol", icon: "1.", label: tr("Нумерований список"), keys: `${mod}+Shift+7`, run: () => inline("insertOrderedList") },
    { id: "quote", icon: "❝", label: tr("Цитата"), keys: `${mod}+Shift+9`, run: () => block("BLOCKQUOTE") },
    { id: "code", icon: "</>", label: tr("Блок коду"), keys: `${mod}+Alt+C`, run: () => block("PRE") },
    {
      id: "link",
      icon: "link",
      label: tr("Посилання"),
      keys: `${mod}+K`,
      run: () => {
        focusArea();
        keepSelection();
        // a link under the caret: its address can be changed or the link removed (the element itself is kept: the caret
        // may move while the address is typed)
        const a = linkAt(area.current);
        linkEl.current = a;
        setEditingLink(Boolean(a));
        setLinking(a ? a.getAttribute("href") || "" : "");
      },
    },
  ];
  const removeLink = () => {
    const a = linkEl.current;
    setLinking(null);
    setEditingLink(false);
    linkEl.current = null;
    if (a?.isConnected) {
      const at = (area.current.focus(), caretOffset(area.current));
      a.replaceWith(...a.childNodes);
      setCaretOffset(area.current, at);
    } else restore();
    emit();
  };
  const applyLink = (url) => {
    const href = safeUrl(url);
    if (url && !href) return; // the message under the field says why; nothing is lost
    setLinking(null);
    setEditingLink(false);
    const a = linkEl.current;
    linkEl.current = null;
    restore();
    if (!href) return;
    // an existing link: only its address changes
    if (a?.isConnected) {
      a.setAttribute("href", href);
      emit();
      return;
    }
    const s = window.getSelection();
    if (s.rangeCount && s.getRangeAt(0).collapsed) exec("insertHTML", `<a href="${esc(href)}">${esc(href)}</a>&nbsp;`);
    else exec("createLink", href);
    emit();
  };
  // Markdown shortcuts at the start of a block, after a space
  const blockRule = () => {
    const s = window.getSelection();
    if (!s.rangeCount || !s.getRangeAt(0).collapsed) return false;
    const blk = blockOf(s.anchorNode, area.current);
    if (blk.tagName === "PRE" || blk.tagName === "LI") return false;
    const r = document.createRange();
    r.setStart(blk, 0);
    r.setEnd(s.anchorNode, s.anchorOffset);
    const typed = r.toString();
    const rule = /^[-*+]$/.test(typed) ? ["insertUnorderedList"] : /^\d+\.$/.test(typed) ? ["insertOrderedList"] : /^#{1,3}$/.test(typed) ? ["formatBlock", "H3"] : typed === ">" ? ["formatBlock", "BLOCKQUOTE"] : typed === "```" ? ["formatBlock", "PRE"] : null;
    if (!rule) return false;
    s.removeAllRanges();
    s.addRange(r);
    exec("delete");
    exec(...rule);
    unnestBlocks(area.current);
    emit();
    return true;
  };
  // **a**, ~~a~~, _a_ right before the caret become formatted text
  const inlineRule = () => {
    const s = window.getSelection();
    if (!s.rangeCount || !s.getRangeAt(0).collapsed || s.anchorNode.nodeType !== 3) return;
    const node = s.anchorNode,
      before = node.nodeValue.slice(0, s.anchorOffset);
    const m = before.match(/\*\*([^*\n]+)\*\*$/) || before.match(/~~([^~\n]+)~~$/) || before.match(/(?:^|\s)_([^_\n]+)_$/);
    if (!m) return;
    const full = m[0].trimStart(),
      tag = full.startsWith("**") ? "strong" : full.startsWith("~~") ? "s" : "em";
    const r = document.createRange();
    r.setStart(node, s.anchorOffset - full.length);
    r.setEnd(node, s.anchorOffset);
    s.removeAllRanges();
    s.addRange(r);
    exec("insertHTML", `<${tag}>${esc(m[1])}</${tag}>&#8203;`);
    emit();
  };
  const onKeyDown = (e) => {
    const m = e.metaKey || e.ctrlKey;
    if (e.key === "Escape" && onCancel) {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    if (m && e.key === "Enter" && onSubmit) {
      e.preventDefault();
      onSubmit();
      return;
    }
    if (m) {
      const k = e.key.toLowerCase(),
        code = e.code;
      const hit =
        !e.shiftKey && !e.altKey && k === "b" ? "bold" :
        !e.shiftKey && !e.altKey && k === "i" ? "italic" :
        e.shiftKey && k === "x" ? "strike" :
        e.altKey && code === "Digit1" ? "heading" :
        e.shiftKey && code === "Digit8" ? "ul" :
        e.shiftKey && code === "Digit7" ? "ol" :
        e.shiftKey && code === "Digit9" ? "quote" :
        e.altKey && code === "KeyC" ? "code" :
        !e.shiftKey && k === "k" ? "link" : null;
      if (hit) {
        e.preventDefault();
        actions.find((a) => a.id === hit).run();
        return;
      }
    }
    if (e.key === " " && !m && !e.altKey && blockRule()) e.preventDefault();
  };
  const files = (list) => [...(list || [])].filter((f) => f && f.size >= 0);
  const onPaste = async (e) => {
    const pasted = files(e.clipboardData?.files);
    if (pasted.length && onPasteFiles) {
      e.preventDefault();
      keepSelection();
      insertRefs(await onPasteFiles(pasted));
      return;
    }
    // plain text only: no foreign markup or scripts enter the editor
    const text = e.clipboardData?.getData("text/plain");
    if (text != null) {
      e.preventDefault();
      exec("insertText", text);
      emit();
    }
  };
  const onDrop = async (e) => {
    const dropped = files(e.dataTransfer?.files);
    if (!dropped.length) return;
    e.preventDefault();
    e.stopPropagation();
    if (!onPasteFiles) return;
    keepSelection();
    insertRefs(await onPasteFiles(dropped));
  };
  return (
    <div className={`tk-rich-editor ${compact ? "is-compact" : ""} ${disabled ? "is-disabled" : ""}`.trim()}>
      <div className="tk-rich-toolbar" role="toolbar" aria-label={tr("Форматування")}>
        {actions.map((a) => (
          <button
            key={a.id}
            type="button"
            className={`tk-rich-tool tk-rich-tool-${a.id} ${active.has(a.id) ? "is-active" : ""}`.trim()}
            title={`${a.label} (${a.keys})`}
            aria-label={a.label}
            aria-pressed={active.has(a.id)}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={a.run}
          >
            {a.icon === "link" ? <TasksIcon name="link" size={14} /> : <span aria-hidden="true">{a.icon}</span>}
          </button>
        ))}
        {linking !== null && (
          <span className="tk-rich-link">
            <input
              type="url"
              autoFocus
              aria-label={tr("Адреса посилання")}
              placeholder="https://"
              value={linking}
              onChange={(e) => setLinking(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyLink(linking);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setLinking(null);
                  setEditingLink(false);
                  restore();
                }
              }}
            />
            <button type="button" className="tk-btn tk-btn-secondary tk-btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => applyLink(linking)}>
              {editingLink ? tr("Змінити") : tr("Додати")}
            </button>
            {editingLink && (
              <button type="button" className="tk-btn tk-btn-ghost tk-btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={removeLink}>
                {tr("Прибрати посилання")}
              </button>
            )}
            <button
              type="button"
              className="tk-btn tk-btn-ghost tk-btn-sm"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setLinking(null);
                setEditingLink(false);
                restore();
              }}
            >
              {tr("Скасувати")}
            </button>
            {linking && !safeUrl(linking) && <small className="tk-field-message">{tr("Лише https://, http:// або mailto:")}</small>}
          </span>
        )}
      </div>
      <div
        ref={area}
        className="tk-rich-area tk-rich"
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        data-placeholder={placeholder}
        contentEditable={!disabled}
        suppressContentEditableWarning
        onFocus={() => exec("defaultParagraphSeparator", "p")}
        onInput={() => {
          inlineRule();
          unnestBlocks(area.current);
          emit();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={() => {
          keepSelection();
          refresh();
        }}
        onMouseUp={() => {
          keepSelection();
          refresh();
        }}
        onBlur={keepSelection}
        onPaste={onPaste}
        onDrop={onDrop}
      />
      {length > maxLength * 0.8 && (
        <small className={`tk-rich-count ${length > maxLength ? "is-over" : ""}`.trim()}>
          {length}/{maxLength}
        </small>
      )}
    </div>
  );
});
export default RichTextEditor;
