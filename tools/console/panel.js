// Read redacted browser console messages recorded while watching this tab.
export default async function ({ level = 'all', limit = 50, clear = false } = {}, { approve, cdp, site }) {
  if (!cdp) throw new Error('Watching this tab is turned off. Turn it on under Settings → Extras first.');
  const where = site ? ` on ${site}` : '';
  await approve(`Read recorded page errors and console messages${where} and send them to your model? Passwords, tokens, and keys are left out.`);
  const result = await cdp.console({ level, limit, clear });
  return { result, summary: `Read console messages${where}` };
}
