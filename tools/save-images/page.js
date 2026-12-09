// The addresses of the pictures to save: the fullest version each <img> offers. For the panel, not the model.
export default function ({ selector } = {}, { shown, isOwn }) {
  let els;
  try {
    els = [...document.querySelectorAll(selector || 'img')];
  } catch {
    throw new Error(`"${selector}" is not a valid CSS selector.`);
  }
  // A selector may name the pictures or what holds them.
  const imgs = [...new Set(els.flatMap((el) => (el instanceof HTMLImageElement ? [el] : [...el.querySelectorAll('img')])))].filter((img) => !isOwn(img) && shown(img));
  const best = (img) => {
    const widest = (img.srcset || '').split(',').map((s) => s.trim().split(/\s+/)).filter((p) => p[0]).sort((a, b) => parseFloat(b[1]) - parseFloat(a[1]))[0]?.[0];
    // The address the browser loaded, or a wider one from the same place; never somewhere else a srcset names.
    try {
      const loaded = new URL(img.currentSrc || img.src, location.href);
      const wide = widest ? new URL(widest, location.href) : loaded;
      return (wide.origin === loaded.origin ? wide : loaded).href;
    } catch {
      return '';
    }
  };
  // Without a selector, icons and avatars are left out.
  const all = [...new Set(imgs.filter((img) => selector || (img.naturalWidth >= 150 && img.naturalHeight >= 150)).map(best).filter((u) => /^https?:/.test(u)))];
  const urls = all.slice(0, 60);
  return {
    result: urls.length ? `${urls.length} pictures.` : `No pictures ${selector ? `match "${selector}"` : 'of 150 pixels or more are showing'}. Scroll to load more, or name them with a selector.`,
    urls,
    page: location.href,
    more: all.length > urls.length ? `${all.length - urls.length} more were left out: 60 at a time.` : '',
  };
}
