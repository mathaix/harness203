// Saves what is showing in the tab as a PNG in Downloads. The picture is not sent to the model.
export default async function (_args, { approve, capture, site }) {
  await approve(`Save a picture of what is showing on ${site || 'this page'} to your Downloads folder?`);
  const url = URL.createObjectURL(await capture());
  try {
    // Swedish dates are written 2026-12-22 17:45:03, so files sort by time.
    const when = new Date().toLocaleString('sv').replace(/\D+/g, '-');
    const filename = `harness203/screenshots/${site.replace(/[^\w.-]+/g, '-') || 'page'}-${when}.png`;
    const id = await chrome.downloads.download({ url, filename, conflictAction: 'uniquify', saveAs: false });
    const file = await finished(id);
    // Only the file's own name goes to the model: the full path holds the user's account name.
    const name = file.filename.split(/[\\/]/).pop();
    return { result: `Saved the screenshot as ${name} in the Downloads folder, in harness203/screenshots.`, summary: `Saved a screenshot as ${name}` };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function finished(id) {
  for (let i = 0; i < 300; i++) {
    const [file] = await chrome.downloads.search({ id });
    if (file?.state === 'complete') return file;
    if (!file || file.state === 'interrupted') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Chrome did not finish saving the screenshot.');
}
