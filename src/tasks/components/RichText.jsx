import { createContext, useContext } from "react";
import { parseMarkdown } from "../richText";
// attachment:<id> references (pasted screenshots) open through the card's authorised file reader
const Attachments = createContext(null);
// Safe renderer of descriptions and comments (РБ-065): Markdown → React elements, links only http(s) / mailto (opened in
// a new tab without the opener); a «plain» text (every text saved before Stage 5) is shown exactly as typed.
function Inline({ nodes }) {
  return nodes.map((n, i) =>
    n.t === "text" ? (
      n.v
    ) : n.t === "br" ? (
      <br key={i} />
    ) : n.t === "code" ? (
      <code key={i}>{n.v}</code>
    ) : n.t === "b" ? (
      <strong key={i}>
        <Inline nodes={n.c} />
      </strong>
    ) : n.t === "i" ? (
      <em key={i}>
        <Inline nodes={n.c} />
      </em>
    ) : n.t === "s" ? (
      <s key={i}>
        <Inline nodes={n.c} />
      </s>
    ) : n.t === "a" && n.href.startsWith("attachment:") ? (
      <AttachmentRef key={i} id={n.href.slice(11)} nodes={n.c} />
    ) : n.t === "a" ? (
      <a key={i} href={n.href} target="_blank" rel="noopener noreferrer nofollow">
        <Inline nodes={n.c} />
      </a>
    ) : (
      <span key={i}>
        <Inline nodes={n.c || []} />
      </span>
    ),
  );
}
function AttachmentRef({ id, nodes }) {
  const open = useContext(Attachments);
  return open ? (
    <button type="button" className="tk-rich-attachment" onClick={() => open(id)}>
      <Inline nodes={nodes} />
    </button>
  ) : (
    <span className="tk-rich-attachment">
      <Inline nodes={nodes} />
    </span>
  );
}
function Blocks({ blocks }) {
  return blocks.map((b, i) =>
    b.type === "p" ? (
      <p key={i}>
        <Inline nodes={b.c} />
      </p>
    ) : b.type === "h" ? (
      <h4 key={i} className="tk-rich-heading">
        <Inline nodes={b.c} />
      </h4>
    ) : b.type === "quote" ? (
      <blockquote key={i}>
        <Blocks blocks={b.c} />
      </blockquote>
    ) : b.type === "code" ? (
      <pre key={i}>
        <code>{b.v}</code>
      </pre>
    ) : b.type === "ol" ? (
      <ol key={i} start={b.start !== 1 ? b.start : undefined}>
        {b.items.map((it, k) => (
          <li key={k}>
            <Inline nodes={it} />
          </li>
        ))}
      </ol>
    ) : (
      <ul key={i}>
        {b.items.map((it, k) => (
          <li key={k}>
            <Inline nodes={it} />
          </li>
        ))}
      </ul>
    ),
  );
}
export default function RichText({ value, format = "plain", className = "", as: Tag = "div", onOpenAttachment }) {
  if (format !== "markdown")
    return <Tag className={`tk-rich tk-rich-plain ${className}`.trim()}>{value}</Tag>;
  return (
    <Attachments.Provider value={onOpenAttachment || null}>
      <Tag className={`tk-rich ${className}`.trim()}>
        <Blocks blocks={parseMarkdown(value)} />
      </Tag>
    </Attachments.Provider>
  );
}
