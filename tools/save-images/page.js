// The addresses of the pictures to save: the fullest version each <img> offers. For the panel, not the model.
export default function ({ selector } = {}, { shown, isOwn, resolve, queryAllDeep }) {
  const raw = typeof selector === 'string' ? selector.trim() : '';
  let els;
  if (!raw) {
    els = queryAllDeep(document, 'img');
  } else if (/^e\d+$/.test(raw)) {
    els = [resolve(raw)];
  } else {
    els = queryAllDeep(document, raw);
  }
  // A selector or reference may name the image(s) directly or a container holding them.
  const imgs = [
    ...new Set(els.flatMap((el) => (el.tagName === 'IMG' ? [el] : queryAllDeep(el, 'img')))),
  ].filter((img) => !isOwn(img) && shown(img));
  const best = (img) => {
    const widest = (img.srcset || '').split(',').map((s) => s.trim().split(/\s+/)).filter((p) => p[0]).sort((a, b) => parseFloat(b[1]) - parseFloat(a[1]))[0]?.[0];
    // The address the browser loaded, or a wider one from the same place; never somewhere else a srcset names.
    // currentSrc is only the browser's pick: when that picture never loaded (a site that is down, or still loading), it is not "loaded".
    try {
      const base = img.ownerDocument?.baseURI || location.href;
      const loaded = new URL(img.complete && img.naturalWidth > 0 && img.currentSrc ? img.currentSrc : img.src, base);
      const wide = widest ? new URL(widest, base) : loaded;
      return (wide.origin === loaded.origin ? wide : loaded).href;
    } catch {
      return '';
    }
  };
  // Without a selector, icons and avatars are left out.
  const all = [...new Set(imgs.filter((img) => raw || (img.naturalWidth >= 150 && img.naturalHeight >= 150)).map(best).filter((u) => /^https?:/.test(u)))];
  const urls = all.slice(0, 60);
  return {
    result: urls.length ? `${urls.length} pictures.` : `No pictures ${raw ? `match "${raw}"` : 'of 150 pixels or more are showing'}. Scroll to load more, or name them with a selector.`,
    urls,
    page: location.href,
    more: all.length > urls.length ? `${all.length - urls.length} more were left out: 60 at a time.` : '',
  };
}
