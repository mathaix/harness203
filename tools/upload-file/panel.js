// Opens Chrome's native file picker on a verified <input type="file"> so the user chooses
// the file directly and the model never names a filesystem path.
export default async function ({ target, frame } = {}, { page, approve, cdp, topOrigin, site }) {
  if (!cdp) throw new Error('Real mouse and keyboard control is turned off for this site. Turn it on in Settings first.');
  const found = await page({ target, ...(frame ? { frame } : {}) });
  const destHost = found.host || site || 'this website';
  const crossOrigin = !!found.origin && !!topOrigin && found.origin !== topOrigin;
  const where = crossOrigin ? `inside an embedded frame on ${destHost}` : `on ${destHost}`;
  await approve(
    `Open Chrome’s file picker for ${found.label} ${where}? ${crossOrigin ? `${destHost} will receive whichever file you choose.` : 'You will choose the file yourself.'}`,
    { pointTarget: found.ref, ...(frame ? { pointFrame: frame } : {}) },
  );

  if (!found.inViewport) {
    throw new Error(`Could not open the file picker because ${found.label} is hidden or off screen. Ask the user to click the visible upload button on the page instead.`);
  }
  if (!found.hitOk) {
    throw new Error(`Stopped before clicking ${found.label} because ${found.blockedBy || 'another element'} is covering it.`);
  }
  await cdp.clickLocated({ target, frame, found });
  return {
    result: `Opened Chrome’s file picker for ${found.label} (${found.ref}) ${where}. Wait for the user to choose a file.`,
    summary: `Opened file picker for ${found.label}`,
  };
}
