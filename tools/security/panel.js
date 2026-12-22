// Watching is turned on by the user. What was recorded is sent to the model only after a yes.
export default async function (_params, { approve, cdp, page, site }) {
  if (!cdp) throw new Error('Watching this tab is turned off. Ask the user to type /watch, then reload the page.');
  const where = site ? ` on ${site}` : '';
  await approve(`Read security details${where} and send them to your model? This includes security headers, cookie names and protections, library versions, form and script addresses, and short lines from the site’s own scripts. Cookie values are left out, and text that looks like a key is hidden.`);
  const seen = await page({});
  return { result: await cdp.security(seen.lines ?? []), summary: `Checked security details${where}` };
}
