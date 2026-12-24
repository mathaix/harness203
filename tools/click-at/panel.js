// Real mouse click at viewport (x, y) coordinates. Always asks explicit approval naming what
// sits at that point, warning on buying/sending/deleting or cross-origin embedded frames.
const RISK_SAYS = {
  pay: 'This looks like it spends money. ',
  delete: 'This looks like it deletes something. ',
  send: 'This looks like it sends or submits something. ',
  private: 'This is a private field. ',
};

export default async function ({ x, y, double_click = false } = {}, { approve, cdp, site, topOrigin }) {
  if (!cdp) throw new Error('Real mouse and keyboard control is turned off for this site. Turn it on in Settings first.');
  const cx = Math.round(Number(x));
  const cy = Math.round(Number(y));
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || cx < 0 || cy < 0) throw new Error('x and y must be non-negative viewport coordinates.');
  const seen = await cdp.pointInfo(cx, cy).catch(() => null);
  const info = seen || {};
  if (info.own) throw new Error(info.own);
  const crossFrame = !!info.iframeOrigin && !!topOrigin && info.iframeOrigin !== topOrigin;
  const verb = double_click ? 'double-click' : 'click';
  const why = RISK_SAYS[info.risk] || '';
  const where = crossFrame
    ? `at (${cx}, ${cy}) inside an embedded frame on ${info.iframeHost || info.iframeOrigin}`
    : info.label
      ? `on ${info.label} at (${cx}, ${cy})${site ? ` on ${site}` : ''}`
      : `at (${cx}, ${cy})${site ? ` on ${site}` : ''}`;
  await approve(`${why}Allow a real ${verb} ${where}?`, {
    ...(info.risk ? { risk: info.risk } : {}),
    ...(info.ref ? { pointTarget: info.ref } : {}),
    // A hook, which has nobody to ask, does not click there. Nor where the point could not be looked at.
    ...(crossFrame || !seen || seen.unread ? { crossOriginFrame: true } : {}),
  });
  await cdp.clickAt(cx, cy, { clickCount: double_click ? 2 : 1, expected: info });
  const doneVerb = double_click ? 'Double-clicked' : 'Clicked';
  return {
    result: `${doneVerb} ${where}.`,
    summary: info.label && !crossFrame ? `${doneVerb} ${info.label}` : `${doneVerb} at (${cx}, ${cy})`,
  };
}
