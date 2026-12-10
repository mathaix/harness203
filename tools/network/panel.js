// Read redacted network request metadata recorded while watching this tab.
export default async function ({ filter = '', failed_only = false, limit = 50, clear = false } = {}, { approve, cdp, site }) {
  if (!cdp) throw new Error('Watching this tab is turned off. Turn it on under Settings → Extras first.');
  const where = site ? ` on ${site}` : '';
  await approve(`Read recorded network requests${where} and send them to your model? Cookies, sign-in headers, and response bodies are left out.`);
  const result = await cdp.network({ filter, failedOnly: !!failed_only, limit, clear });
  return { result, summary: `Read network requests${where}` };
}
