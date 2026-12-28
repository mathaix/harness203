// Saving pictures from the page to the user's Downloads folder, as they are or resized
// and converted on the way. The model names elements, never addresses: the page script
// reads the addresses from the pictures themselves, so nothing the model writes is fetched.
const TYPES = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const clean = (s) => String(s || '').replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60);

// The file name a picture is saved under: its own name where it has one, numbered otherwise.
function fileName(url, i, format) {
  const base = clean(decodeURIComponent(new URL(url).pathname.split('/').pop() || '')).replace(/\.(jpe?g|png|webp|gif|avif|heic)$/i, '');
  const ext = format === 'jpeg' ? 'jpg' : format || (/\.(jpe?g|png|webp|gif|avif)(?=$|\?)/i.exec(url)?.[1] ?? 'jpg').toLowerCase();
  return `${String(i + 1).padStart(2, '0')}-${base || 'image'}.${ext}`;
}

// Every picture is fetched without the user's cookies, so a page cannot use a save to make a
// signed-in request to an address it chose. What is saved is the fetched copy.
async function fetched(url) {
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`the site answered ${res.status}`);
  const blob = await res.blob();
  if (!blob.type.startsWith('image/')) throw new Error('that address did not give a picture');
  return blob;
}

async function remade(blob, format, maxWidth) {
  const img = await createImageBitmap(blob);
  let canvas;
  try {
    const scale = Math.min(1, (maxWidth || img.width) / img.width);
    canvas = new OffscreenCanvas(Math.round(img.width * scale), Math.round(img.height * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  } finally {
    img.close();
  }
  return canvas.convertToBlob({ type: TYPES[format] ?? 'image/jpeg', quality: 0.9 });
}

export default async function ({ selector, folder, format, max_width } = {}, { page, approve, saved: keep }) {
  if (format && !TYPES[format]) throw new Error(`format must be one of: ${Object.keys(TYPES).join(', ')}.`);
  const found = await page({ selector });
  const urls = found.urls ?? [];
  if (!urls.length) return { result: found.result, summary: 'Found no pictures to save' };
  const dir = `harness203/${clean(folder) || clean(new URL(found.page).hostname)}`;
  const hosts = [...new Set(urls.map((u) => new URL(u).hostname))];
  await approve(`Save ${urls.length} picture${urls.length === 1 ? '' : 's'} from this page to your Downloads folder, in ${dir}? They come from ${hosts.slice(0, 4).join(', ')}${hosts.length > 4 ? ` and ${hosts.length - 4} more` : ''}, fetched without your sign-in.`);
  const change = !!format || max_width > 0;
  const failed = [];
  let saved = 0;
  for (const [i, url] of urls.entries()) {
    try {
      const blob = await fetched(url);
      const picture = change ? await remade(blob, format, Number(max_width)) : blob;
      const from = URL.createObjectURL(picture), name = fileName(url, i, change ? format || 'jpeg' : '');
      try {
        const downloadId = await chrome.downloads.download({ url: from, filename: `${dir}/${name}`, conflictAction: 'uniquify', saveAs: false });
        // Release the blob URL once Chrome finishes the download (or after a fallback delay).
        let done = false;
        const release = (complete) => {
          if (done) return;
          done = true;
          chrome.downloads.onChanged.removeListener(onChanged);
          URL.revokeObjectURL(from);
          if (complete) keep({ name, blob: picture });
        };
        const onChanged = (delta) => delta.id === downloadId && ['complete', 'interrupted'].includes(delta.state?.current) && release(delta.state.current === 'complete');
        chrome.downloads.onChanged.addListener(onChanged);
        setTimeout(() => release(false), 60_000);
        // A small picture can be on the disk before the listener is.
        chrome.downloads.search({ id: downloadId }).then(([item]) => { if (item?.state === 'complete') release(true); }, () => {});
      } catch (err) {
        URL.revokeObjectURL(from);
        throw err;
      }
      saved++;
    } catch (e) {
      failed.push(`${i + 1}: ${e?.message || e}`);
    }
  }
  const how = change ? ` (${[format && `as ${format}`, max_width > 0 && `at most ${max_width} pixels wide`].filter(Boolean).join(', ')})` : '';
  return {
    result: `Saved ${saved} of ${urls.length} pictures to the Downloads folder, in ${dir}${how}.${failed.length ? ` Not saved: ${failed.slice(0, 5).join('; ')}.` : ''}${found.more ? ` ${found.more}` : ''}`,
    summary: `Saved ${saved} picture${saved === 1 ? '' : 's'} to ${dir}`,
  };
}
