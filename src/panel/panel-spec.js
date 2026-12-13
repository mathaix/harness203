// The same card layout can bind to a built-in's records or a user's table
// columns. A layout contains labels and field names, never DOM properties.
export function parsePanel(text, packaged = false) {
  const fail = () => { throw new Error('Invalid card layout. Use version 1, a title and a heading column.'); };
  if (typeof text !== 'string' || text.length > 4096) fail();
  let spec;
  try { spec = JSON.parse(text); } catch { fail(); }
  const label = (s) => typeof s === 'string' && s.trim() && s.length <= 60 && !/[\r\n]/.test(s);
  if (spec?.version !== 1 || !label(spec.title) || !label(spec.heading)) fail();
  for (const [key, value] of Object.entries(spec)) {
    if (key === 'version') continue;
    if (['title', 'heading', 'subtitle', 'summary', 'badge', 'status', 'groupBy', 'expand', 'exportTitle', 'exportGroup'].includes(key)) {
      if (!label(value)) fail();
    } else if (key === 'details' || key === 'filters') {
      if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 8 ||
          Object.entries(value).some(([k, v]) => !label(k) || !label(v))) fail();
    } else if (!packaged || !['photos', 'links'].includes(key) || typeof value !== 'boolean') fail();
  }
  if ((spec.filters || spec.exportGroup) && !spec.groupBy) fail();
  return spec;
}
