import { useEffect, useState } from "react";
import { setLocale, tr } from "../../../i18n/runtime";
import { useLocale } from "../../../i18n/useLocale";
// Tasks-owned language control for the Tasks header. Uses the shared locale runtime (logic),
// but its markup and styling belong to the Tasks design system.
// UX 2026-12-28: in the compact header (≤ 900 px) the options read «UA» / «PL» instead of a cut «Украін…»; the full
// language name stays the tooltip and the accessible name of the field stays «Мова».
const LANGUAGES = [
  ["uk", "Українська", "UA"],
  ["pl", "Polski", "PL"],
];
const COMPACT = "(max-width: 900px)";
function useCompact() {
  const query = () => typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(COMPACT) : null;
  const [compact, setCompact] = useState(() => Boolean(query()?.matches));
  useEffect(() => {
    const m = query();
    if (!m) return undefined;
    const change = () => setCompact(m.matches);
    change();
    m.addEventListener?.("change", change);
    return () => m.removeEventListener?.("change", change);
  }, []);
  return compact;
}
export default function TasksLanguageSwitcher({ className = "" }) {
  const locale = useLocale();
  const compact = useCompact();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const current = LANGUAGES.find(([id]) => id === locale)?.[1];
  return (
    <label className={`tk-language ${className}`.trim()}>
      <span className="tk-language-label">{tr("Мова")}</span>
      <select aria-label={tr("Мова")} title={current} value={locale} onChange={(e) => setLocale(e.target.value)}>
        {LANGUAGES.map(([id, name, short]) => (
          <option key={id} value={id} title={name}>
            {compact ? short : name}
          </option>
        ))}
      </select>
    </label>
  );
}
