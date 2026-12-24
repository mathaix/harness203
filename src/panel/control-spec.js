// The host owns actions, targets and audio choices. A bundled skill only
// chooses controls and their arrangement. Reject typos at build time.
export const workspaceRow = [
  { type: 'button', action: 'workspace.show' },
  { type: 'select', action: 'workspace.setAudio' },
  { type: 'button', action: 'workspace.gather' },
];

export function parseControls(text) {
  const spec = JSON.parse(text);
  const valid = (ok) => {
    if (!ok) throw new Error('Invalid assets/controls.json. Check the layout, actions and labels.');
  };
  const fields = (item, keys) => item && typeof item === 'object' && Object.keys(item).every(k => keys.includes(k));
  const label = (value, limit) => typeof value === 'string' && !!value.trim() && value.length <= limit && !/[<>\x00-\x1f]/.test(value);
  valid(fields(spec, ['version', 'title', 'detachable', 'rows']) && spec.version === 1 &&
    label(spec.title, 36) && typeof spec.detachable === 'boolean' &&
    Array.isArray(spec.rows) && spec.rows.length >= 1 && spec.rows.length <= 3);
  const seen = new Set();
  for (const row of spec.rows) {
    valid(Array.isArray(row) && row.length >= 1 && row.length <= 3);
    for (const control of row) {
      valid(fields(control, ['type', 'action', 'label']) && !seen.has(control.action));
      const base = workspaceRow.find(item => item.action === control.action);
      if (base) valid(control.type === base.type && !('label' in control));
      else valid(control.type === 'button' && ['video.play', 'video.pause', 'workspace.mute'].includes(control.action) &&
        label(control.label, 20));
      seen.add(control.action);
    }
  }
  // Every layout keeps a way to restore audio and bring the tabs back.
  valid(workspaceRow.every(item => seen.has(item.action)));
  return spec;
}
