// What a security check needs from the page as it is now. Facts only, for the panel. Nothing is
// clicked or changed, and what the user typed is never read. A name in [brackets] is a rule.
const local = (host) => /^(?:localhost|127(?:\.\d+){3}|\[::1\]|.+\.localhost)$/.test(host);
// ponytail: the last two labels stand in for the site's owner, so example.co.uk counts as co.uk.
const owner = (host) => host.split('.').slice(-2).join('.');

export default function (_args, { shown, isOwn, clip, queryAllDeep }) {
  // Keep complete paths for the panel to redact before shortening. Fragments
  // and query values can carry credentials and must stay on the page.
  const lines = [];
  const all = (selector) => queryAllDeep(document, selector).filter((el) => el.ownerDocument === document && !isOwn(el));
  const address = (el, name) => { try { return new URL(el.getAttribute(name) || location.href, document.baseURI); } catch { return null; } };
  const add = (list, title, max = 10) => { if (list.length) lines.push(...[...new Set(list)].slice(0, max).map((l) => title + l)); if (list.length > max) lines.push(`${list.length - max} more of these were left out`); };

  const forms = [];
  for (const form of all('form')) {
    const name = clip(form.getAttribute('aria-label') || form.id || form.getAttribute('name') || form.querySelector('button, [type=submit]')?.textContent?.trim() || 'no name', 60);
    // A button can send the form somewhere else, in another way.
    const button = form.querySelector('button[formaction], button[formmethod], input[formaction], input[formmethod]');
    const to = button?.hasAttribute('formaction') ? address(button, 'formaction') : address(form, 'action');
    const method = (button?.getAttribute('formmethod') || form.getAttribute('method') || 'get').toLowerCase();
    const plain = !form.hasAttribute('method') && !form.hasAttribute('action');
    const where = `form “${name}”`;
    if (form.querySelector('input[type=password]') && method === 'get') forms.push(`[password-in-address] ${where} has a password and uses GET${plain ? '. It names no method or address, so a script may be sending it another way: confirm before reporting' : ''}`);
    if (to?.protocol === 'http:' && !local(to.hostname)) forms.push(`[unencrypted] ${where} sends to ${to.host} over http`);
    const token = [...form.querySelectorAll('input[type=hidden]')].some((i) => /csrf|xsrf|token|nonce|authenticity/i.test(i.name));
    if (method === 'post' && !token && to?.origin === location.origin) forms.push(`[form-token] ${where} posts to ${to.pathname} with no token field`);
  }
  add(forms, '');

  // Names only. A hidden value can be a token.
  add(all('input[type=hidden]').filter((i) => /price|amount|total|cost|discount|role|is_?admin|user_?id/i.test(i.name)).map((i) => `“${clip(i.name, 60)}”`), '[price-in-page] hidden field ');
  add(all('a[href]').filter((a) => !shown(a)).map((a) => address(a, 'href')).filter((u) => u?.origin === location.origin && /\b(?:admin|internal|debug|staff|backoffice)\b/i.test(u.pathname + u.hash)).map((u) => u.pathname), '[admin-link] hidden link to ');
  add(all('script[src]').filter((s) => !s.integrity).map((s) => address(s, 'src')).filter((u) => /^https?:$/.test(u?.protocol) && owner(u.hostname) !== owner(location.hostname)).map((u) => u.host + u.pathname), '[outside-script] no integrity check on ');
  add(all('script[src]').map((s) => address(s, 'src')).filter((u) => u?.protocol === 'http:' && !local(u.hostname)).map((u) => u.host), '[unencrypted] script loaded over http from ');
  if (!lines.length) lines.push('Forms, hidden fields, hidden links and outside scripts were checked, and nothing matched a rule.');
  return { result: 'Checked the page.', lines };
}
