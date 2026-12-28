// The panel supplies the same validation, preview and one-shot transfer
// as browser_layout. A scene can only open a single Video Grid tab.
export default function videoScene(args, { openGrid }) {
  return openGrid({ layout: 'video_grid', ...args });
}
