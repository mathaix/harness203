// Page half of upload_file: verifies the target is a file input, locates its visible click
// point (or its associated label if visually hidden), checks nothing covers it, and reports
// the exact origin/host of the frame that owns the input.
export default function ({ target, scroll = true, point } = {}, { resolve, human, ref, hitCheck }) {
  const el = resolve(target);
  if (el.tagName !== 'INPUT' || el.type !== 'file') {
    throw new Error(`${ref(el)} is not a file upload field (<input type="file">).`);
  }
  if (scroll) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  let hit = hitCheck(el, point);
  if (!hit.hitOk && el.labels?.[0]) {
    const lbl = el.labels[0];
    if (scroll) lbl.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const lblHit = hitCheck(lbl, point);
    if (lblHit.hitOk) hit = lblHit;
  }
  return {
    label: human(el),
    ref: ref(el),
    origin: location.origin,
    host: location.host,
    url: location.href,
    ...hit,
  };
}
