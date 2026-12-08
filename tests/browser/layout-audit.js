// DOM layout audit shared by responsive specs (no screenshots): horizontal page scroll, controls outside the viewport
// (unless inside an intentional horizontal scroll container), clipped button text, dialogs wider than the screen.
export async function layoutIssues(page) {
 return page.evaluate(() => {
  const issues = [], vw = window.innerWidth
  if (document.documentElement.scrollWidth > vw + 1) issues.push(`page scrolls horizontally: ${document.documentElement.scrollWidth} > ${vw}`)
  const scrollsX = el => { for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (['auto', 'scroll'].includes(s.overflowX) && p.scrollWidth > p.clientWidth) return true } return false }
  const label = el => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)
  for (const el of document.querySelectorAll('button, a[href], input, select, textarea, [role="switch"], [role="tab"]')) {
   const r = el.getBoundingClientRect(), s = getComputedStyle(el)
   if (!r.width || !r.height || s.visibility === 'hidden' || el.closest('[hidden],[aria-hidden="true"]')) continue
   if ((r.right > vw + 1 || r.left < -1) && !scrollsX(el)) issues.push(`outside viewport: ${label(el)} (${Math.round(r.left)}..${Math.round(r.right)} of ${vw})`)
   if (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 2 && s.textOverflow !== 'ellipsis' && s.overflow !== 'visible') issues.push(`clipped text: ${label(el)}`)
  }
  for (const d of document.querySelectorAll('[role="dialog"], dialog[open]')) {
   const r = d.getBoundingClientRect()
   if (r.width && (r.right > vw + 1 || r.left < -1)) issues.push(`dialog wider than the screen: ${Math.round(r.width)} of ${vw}`)
   // Safari 18 (2026-11-30): a dialog sized by its content collapsed to its border because its scrolling body had a
   // percentage flex-basis (`flex: 1`). Chromium and newer WebKit size it correctly, so the rule is checked as well.
   if (r.width && r.height < 60 && d.scrollHeight > r.height + 20) issues.push(`dialog collapsed: ${Math.round(r.height)}px of ${d.scrollHeight}px content`)
   for (const body of d.querySelectorAll(':scope > *')) {
    const s = getComputedStyle(body), b = body.getBoundingClientRect()
    if (!b.width || !['auto', 'scroll'].includes(s.overflowY)) continue
    const inner = body.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) // the padding stays when the content collapses
    if (inner < 30 && body.scrollHeight > body.clientHeight + 40) issues.push(`dialog body collapsed: ${Math.round(inner)}px of ${body.scrollHeight}px content`)
    if (getComputedStyle(d).display.includes('flex') && s.flexBasis.endsWith('%')) issues.push(`dialog body has a percentage flex-basis (${s.flexBasis}): collapses in Safari 18`)
   }
  }
  return issues
 })
}
