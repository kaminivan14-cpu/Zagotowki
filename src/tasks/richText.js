// Rich text of descriptions and comments (РБ-065). Stored as a small Markdown dialect (format "markdown"); texts saved
// before Stage 5 have format "plain" and are shown exactly as typed. Nothing from the database is ever injected as HTML:
// the text is parsed into a tree here and rendered as React elements (RichText.jsx) or as escaped editor HTML.
// Blocks: paragraph, heading («### »), quote («> »), fenced code block («```»), bulleted («- ») and numbered («1. »)
// lists. Inline: **bold**, _italic_ (also *italic*), ~~strikethrough~~, `code`, [text](https://…), bare http(s) links.
// A backslash escapes a marker character (the editor escapes them in plain text).
// attachment:<uuid> — a screenshot pasted into the text: a reference to the task's own attachment, opened through the
// authorised file read (never an external URL or inline data)
export const SAFE_URL = /^((https?:\/\/|mailto:)[^\s<>"]+|attachment:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const safeUrl = (url) => (SAFE_URL.test(String(url || "").trim()) ? String(url).trim() : null);

const ESCAPABLE = "\\*_~`[]()#>-+.!|";
export function escapeText(text) {
  return String(text ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/([*_~`[\]])/g, "\\$1")
    .replace(/^(\s*)([#>]|[-+](?=\s)|\d+(?=\.\s))/gm, (m, sp, mark) => `${sp}\\${mark}`);
}

// ---- inline --------------------------------------------------------------------------------------------------------
export function parseInline(text) {
  const out = [];
  let buf = "";
  const flush = () => {
    if (buf) out.push({ t: "text", v: buf });
    buf = "";
  };
  const s = String(text ?? "");
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "\\" && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      buf += s[i + 1];
      i += 2;
      continue;
    }
    if (c === "\n") {
      flush();
      out.push({ t: "br" });
      i++;
      continue;
    }
    if (c === "`") {
      const end = s.indexOf("`", i + 1);
      if (end > i + 1) {
        flush();
        out.push({ t: "code", v: s.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    const pair = (mark, type) => {
      if (!s.startsWith(mark, i)) return false;
      const end = findClose(s, mark, i + mark.length);
      if (end < 0 || end === i + mark.length) return false;
      flush();
      out.push({ t: type, c: parseInline(s.slice(i + mark.length, end)) });
      i = end + mark.length;
      return true;
    };
    if (pair("**", "b") || pair("~~", "s") || pair("_", "i") || (s[i + 1] !== "*" && pair("*", "i"))) continue;
    if (c === "[") {
      const close = findClose(s, "]", i + 1);
      if (close > i && s[close + 1] === "(") {
        const end = matchParen(s, close + 1);
        if (end > 0) {
          const href = safeUrl(s.slice(close + 2, end));
          flush();
          const label = parseInline(s.slice(i + 1, close));
          out.push(href ? { t: "a", href, c: label } : { t: "span", c: label });
          i = end + 1;
          continue;
        }
      }
    }
    if ((c === "h" || c === "H") && /^https?:\/\//i.test(s.slice(i, i + 8)) && (i === 0 || /[\s(]/.test(s[i - 1]))) {
      const m = s.slice(i).match(/^https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/i);
      if (m) {
        flush();
        out.push({ t: "a", href: m[0], c: [{ t: "text", v: m[0] }] });
        i += m[0].length;
        continue;
      }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}
function findClose(s, mark, from) {
  for (let j = from; j <= s.length - mark.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "\n" && s[j + 1] === "\n") return -1;
    if (s.startsWith(mark, j)) return j;
  }
  return -1;
}
function matchParen(s, open) {
  let depth = 0;
  for (let j = open; j < s.length; j++) {
    if (s[j] === "(") depth++;
    else if (s[j] === ")") {
      depth--;
      if (!depth) return j;
    } else if (s[j] === "\n") return -1;
  }
  return -1;
}

// ---- blocks --------------------------------------------------------------------------------------------------------
export function parseMarkdown(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let para = [];
  const endPara = () => {
    if (para.length) blocks.push({ type: "p", c: parseInline(para.join("\n")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^```/.test(line.trim())) {
      endPara();
      const code = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) code.push(lines[i++]);
      blocks.push({ type: "code", v: code.join("\n") });
      continue;
    }
    if (!line.trim()) {
      endPara();
      continue;
    }
    const h = line.match(/^#{1,6}\s+(.*)$/);
    if (h) {
      endPara();
      blocks.push({ type: "h", c: parseInline(h[1]) });
      continue;
    }
    if (/^>\s?/.test(line)) {
      endPara();
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ""));
      i--;
      blocks.push({ type: "quote", c: parseMarkdown(q.join("\n")) });
      continue;
    }
    const ul = line.match(/^\s*[-*+]\s+(.*)$/),
      ol = line.match(/^\s*(\d{1,9})\.\s+(.*)$/);
    if (ul || ol) {
      endPara();
      const ordered = Boolean(ol),
        items = [];
      const start = ordered ? Number(ol[1]) : 1;
      while (i < lines.length) {
        const m = ordered ? lines[i].match(/^\s*\d{1,9}\.\s+(.*)$/) : lines[i].match(/^\s*[-*+]\s+(.*)$/);
        if (!m) break;
        // a line break inside an item: the next line indented by two or more spaces that is not a list marker
        const parts = [m[1]];
        while (i + 1 < lines.length && /^ {2,}\S/.test(lines[i + 1]) && !/^\s*([-*+]|\d{1,9}\.)\s+/.test(lines[i + 1])) parts.push(lines[++i].trim());
        items.push(parseInline(parts.join("\n")));
        i++;
      }
      i--;
      blocks.push({ type: ordered ? "ol" : "ul", start, items });
      continue;
    }
    para.push(line);
  }
  endPara();
  return blocks;
}

// ---- editor HTML (escaped; built only from the parsed tree) ---------------------------------------------------------
const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function inlineHtml(nodes) {
  return nodes
    .map((n) =>
      n.t === "text"
        ? esc(n.v)
        : n.t === "br"
          ? "<br>"
          : n.t === "code"
            ? `<code>${esc(n.v)}</code>`
            : n.t === "b"
              ? `<strong>${inlineHtml(n.c)}</strong>`
              : n.t === "i"
                ? `<em>${inlineHtml(n.c)}</em>`
                : n.t === "s"
                  ? `<s>${inlineHtml(n.c)}</s>`
                  : n.t === "a"
                    ? `<a href="${esc(n.href)}">${inlineHtml(n.c)}</a>`
                    : inlineHtml(n.c || []),
    )
    .join("");
}
function blocksHtml(blocks) {
  return blocks
    .map((b) =>
      b.type === "p"
        ? `<p>${inlineHtml(b.c) || "<br>"}</p>`
        : b.type === "h"
          ? `<h3>${inlineHtml(b.c)}</h3>`
          : b.type === "quote"
            ? `<blockquote>${blocksHtml(b.c)}</blockquote>`
            : b.type === "code"
              ? `<pre>${esc(b.v)}</pre>`
              : `<${b.type}>${b.items.map((it) => `<li>${inlineHtml(it) || "<br>"}</li>`).join("")}</${b.type}>`,
    )
    .join("");
}
// value → contentEditable HTML; a plain (legacy) text becomes paragraphs without any interpretation
export function editorHtml(value, format = "markdown") {
  if (!value) return "<p><br></p>";
  if (format !== "markdown")
    return String(value)
      .split(/\n/)
      .map((l) => `<p>${esc(l) || "<br>"}</p>`)
      .join("");
  return blocksHtml(parseMarkdown(value)) || "<p><br></p>";
}

// ---- editor DOM → Markdown --------------------------------------------------------------------------------------------
const BLOCK = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "UL", "OL", "LI"]);
function inlineMd(node) {
  let out = "";
  for (const n of node.childNodes) {
    if (n.nodeType === 3) {
      out += escapeInline(n.nodeValue.replace(/ /g, " ").replace(/\u200B/g, ""));
      continue;
    }
    if (n.nodeType !== 1) continue;
    const tag = n.tagName;
    if (tag === "BR") out += "\n";
    else if (BLOCK.has(tag)) out += (out && !out.endsWith("\n") ? "\n" : "") + inlineMd(n);
    else {
      const inner = inlineMd(n);
      if (!inner.trim()) {
        out += inner;
        continue;
      }
      const weight = n.style?.fontWeight;
      if (tag === "STRONG" || tag === "B" || weight === "bold" || Number(weight) >= 600) out += wrap(inner, "**");
      else if (tag === "EM" || tag === "I" || n.style?.fontStyle === "italic") out += wrap(inner, "_");
      else if (tag === "S" || tag === "STRIKE" || tag === "DEL" || /line-through/.test(n.style?.textDecoration || "")) out += wrap(inner, "~~");
      else if (tag === "CODE") out += "`" + n.textContent.replace(/`/g, "'") + "`";
      else if (tag === "A") {
        const href = safeUrl(n.getAttribute("href"));
        out += href ? `[${inner}](${href})` : inner;
      } else out += inner;
    }
  }
  return out;
}
// markers stay outside the surrounding spaces (`** a**` is not bold)
function wrap(inner, mark) {
  const lead = inner.match(/^\s*/)[0],
    trail = inner.match(/\s*$/)[0];
  const core = inner.slice(lead.length, inner.length - trail.length);
  return core ? `${lead}${mark}${core}${mark}${trail}` : inner;
}
const escapeInline = (t) => t.replace(/\\/g, "\\\\").replace(/([*_~`[\]])/g, "\\$1");
const escapeLineStart = (line) => line.replace(/^(\s*)([#>]|[-+](?=\s)|\d+(?=\.\s))/, (m, sp, mark) => `${sp}\\${mark}`);
export function domToMarkdown(root) {
  const blocks = [];
  let loose = "";
  const pushLoose = () => {
    if (loose.trim()) blocks.push(loose.split("\n").map(escapeLineStart).join("\n"));
    loose = "";
  };
  for (const n of root.childNodes) {
    if (n.nodeType === 3 || (n.nodeType === 1 && !BLOCK.has(n.tagName))) {
      if (n.nodeType === 1 && n.tagName === "BR") loose += "\n";
      else loose += n.nodeType === 3 ? escapeInline(n.nodeValue.replace(/ /g, " ").replace(/\u200B/g, "")) : inlineMd({ childNodes: [n] });
      continue;
    }
    pushLoose();
    const tag = n.tagName;
    if (/^H[1-6]$/.test(tag)) {
      const t = inlineMd(n).replace(/\n+/g, " ").trim();
      if (t) blocks.push(`### ${t}`);
    } else if (tag === "BLOCKQUOTE") {
      const inner = domToMarkdown(n);
      if (inner.trim()) blocks.push(inner.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n"));
    } else if (tag === "PRE") {
      const code = n.textContent.replace(/ /g, " ").replace(/\u200B/g, "").replace(/\n$/, "").replace(/```/g, "ˋˋˋ");
      blocks.push("```\n" + code + "\n```");
    } else if (tag === "UL" || tag === "OL") {
      const items = [...n.children].filter((c) => c.tagName === "LI");
      // a line break inside an item (Shift+Enter) stays: the next lines are indented under the item's text
      const lines = items
        .map((li) => inlineMd(li).replace(/^\n+|\n+$/g, "").split(/\n+/).map((l) => l.trim()).filter(Boolean))
        .filter((parts) => parts.length)
        .map((parts, k) => {
          const marker = tag === "OL" ? `${k + 1}. ` : "- ";
          return [marker + parts[0], ...parts.slice(1).map((l) => " ".repeat(Math.max(2, marker.length)) + escapeLineStart(l))].join("\n");
        });
      if (lines.length) blocks.push(lines.join("\n"));
    } else {
      // P / DIV / LI outside a list: one paragraph, inner line breaks kept
      const t = inlineMd(n).replace(/\n+$/, "");
      if (t.trim()) blocks.push(t.split("\n").map(escapeLineStart).join("\n"));
      else blocks.push("");
    }
  }
  pushLoose();
  // empty paragraphs separate blocks; collapse runs and trim the ends
  return blocks
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
// plain text of a value (excerpts, «Відповідь на коментар: …», search)
export function plainText(value, format = "markdown") {
  if (format !== "markdown") return String(value ?? "");
  const walk = (nodes) => nodes.map((n) => (n.t === "text" || n.t === "code" ? n.v : n.t === "br" ? " " : walk(n.c || []))).join("");
  return parseMarkdown(value)
    .map((b) => (b.type === "code" ? b.v : b.type === "quote" ? plainText(blocksToText(b.c)) : b.items ? b.items.map(walk).join(" ") : walk(b.c)))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
const blocksToText = (blocks) => blocks.map((b) => (b.c ? b.c.map((n) => n.v || "").join("") : "")).join("\n");

// rich text → plain text with its line structure (recurring templates and process drafts keep plain descriptions)
export function markdownToPlain(value) {
  const walk = (nodes) => nodes.map((n) => (n.t === "text" || n.t === "code" ? n.v : n.t === "br" ? "\n" : walk(n.c || []))).join("");
  const block = (b) =>
    b.type === "code" ? b.v : b.type === "quote" ? b.c.map(block).join("\n") : b.type === "ul" ? b.items.map((it) => `• ${walk(it)}`).join("\n") : b.type === "ol" ? b.items.map((it, i) => `${b.start + i}. ${walk(it)}`).join("\n") : walk(b.c);
  return parseMarkdown(value).map(block).join("\n\n");
}
