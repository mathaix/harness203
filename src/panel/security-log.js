// What a security check needs from a watched tab: the headers and cookie protections of each
// response, and the lines of the site's own scripts worth a look. A name in [brackets] is a rule in
// skills/security-check/references/rules.json.
// Cookie values are dropped as they arrive and are never kept.
const WANTED = ['content-security-policy', 'content-security-policy-report-only', 'strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'access-control-allow-origin', 'access-control-allow-credentials', 'server', 'x-powered-by'];
const MAX_REQUESTS = 200;
const MAX_HITS = 40;
const HITS_PER_KIND = 5;

export const isLocal = (host) => /^(?:localhost|127(?:\.\d+){3}|\[::1\]|.+\.localhost)$/.test(host);

const HTML = 'address-to-html: writes HTML into the page';
const CODE = 'address-to-html: runs text as code';
const ADDRESS = 'address-to-html: reads the page address';
const MOVES = 'open-redirect: sends the visitor to an address that is not fixed';
const NAMED = /\b[\w$]*(?:api_?key|secret|passw(?:or)?d|token|private_?key)[\w$]*['"]?\s*[:=]\s*['"`][^'"`\s]{12,}['"`]/gi;
const RISKS = [
  ['secret-in-script: may hold a key or password', NAMED],
  [CODE, /\beval\s*\(|\bnew\s+Function\s*\(/g],
  [HTML, /\.(?:innerHTML|outerHTML)\s*\+?=(?!=)|\.insertAdjacentHTML\s*\(|\.html\s*\(\s*[^)\s]|\bdocument\.write(?:ln)?\s*\(/g],
  [ADDRESS, /\blocation\.(?:hash|search)\b|\bdocument\.referrer\b/g],
  [MOVES, /\blocation(?:\.href)?\s*=(?!=)\s*(?!['"`])[^\s;]|\blocation\.(?:assign|replace)\s*\(\s*(?!['"`])[^\s)]/g],
  ['message-origin: listens for messages with no origin check nearby', /\baddEventListener\s*\(\s*['"`]message['"`](?![\s\S]{0,400}\borigin\b)/g],
  ['browser-storage: keeps something private in browser storage', /\b(?:local|session)Storage\.setItem\s*\(\s*['"`][^'"`]*(?:passw|card|cvv|cvc|ssn|iban)/gi],
  ['websocket: opens an unencrypted connection', /['"`]ws:\/\/(?!localhost|127\.|\[::1\])[^'"`]+/g],
];

const header = (headers, name) => Object.entries(headers ?? {}).find(([k]) => k.toLowerCase() === name)?.[1];

// "id=abc; Path=/; HttpOnly" becomes its name and protections.
export function cookieFacts(line) {
  const [pair, ...attrs] = String(line).split(';').map((s) => s.trim());
  const attr = (name) => attrs.find((a) => a.toLowerCase().split('=')[0].trim() === name);
  return {
    name: pair.includes('=') ? pair.slice(0, pair.indexOf('=')).trim() : '(no name)',
    httpOnly: !!attr('httponly'),
    secure: !!attr('secure'),
    sameSite: attr('samesite')?.split('=')[1]?.trim() || '',
  };
}

const requestIn = (log, id) => {
  if (!log.has(id)) {
    log.set(id, { hops: [], cookies: [] });
    if (log.size > MAX_REQUESTS) log.delete(log.keys().next().value);
  }
  return log.get(id);
};

// A redirect reuses its request's id, so one request can have several responses, or hops.
export function recordHop(log, id, response, { type = '', hasExtra = true } = {}) {
  if (!response?.url) return;
  const headers = {};
  for (const name of WANTED) {
    const value = header(response.headers, name);
    if (value) headers[name] = String(value).replace(/'nonce-[^']*'/g, "'nonce-…'");
  }
  requestIn(log, id).hops.push({ url: response.url, status: response.status, type, headers, hasExtra });
}

// Chrome reports Set-Cookie in a separate event with no address, before or after its response.
// The two are matched by order when the report is written.
export function recordCookies(log, id, headers) {
  const value = header(headers, 'set-cookie');
  requestIn(log, id).cookies.push(value ? String(value).split('\n').map(cookieFacts) : []);
}

// Long unbroken text in quotes is hidden whether or not it is a key. So is anything its own name
// calls a password or token, even in plain letters.
const hidden = (q, text) => `${q}[hidden, ${text.length} characters${/^[a-z]+$/i.test(text) ? ', letters only' : ''}]${q}`;
const hideKeys = (s) => s
  .replace(NAMED, (all) => all.replace(/(['"`])([^'"`\s]{12,})['"`]$/, (_, q, text) => hidden(q, text)))
  .replace(/(['"`])([^'"`\s]{12,})\1/g, (all, q, text) => (/\d/.test(text) && /[a-z]/i.test(text) && !/^(?:https?:|\/)/.test(text) ? hidden(q, text) : all));

export function scanScript(source) {
  const hits = [];
  for (const [why, pattern] of RISKS) {
    for (const m of source.matchAll(pattern)) {
      const lineStart = source.lastIndexOf('\n', m.index) + 1;
      const lineEnd = source.indexOf('\n', m.index);
      const line = source.slice(lineStart, lineEnd < 0 ? source.length : lineEnd);
      // Hide keys in the whole line first: a cut through the middle of one would leave half of it.
      const at = hideKeys(line.slice(0, m.index - lineStart)).length;
      hits.push({ line: source.slice(0, m.index).split('\n').length, why, code: hideKeys(line).slice(Math.max(0, at - 60), at + 120).trim() });
    }
  }
  // Reading the address is ordinary. It matters where the same script can also turn text into HTML or
  // code, or move the visitor. Moving the visitor matters only where the script reads the address.
  const has = (...kinds) => hits.some((h) => kinds.includes(h.why));
  const reads = has(ADDRESS);
  const risky = has(HTML, CODE, MOVES);
  return hits.filter((h) => (h.why !== ADDRESS || risky) && (h.why !== MOVES || reads));
}

export const inlineScripts = (html) =>
  [...String(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script/gi)].filter(([, attrs, code]) => !/\ssrc\s*=/i.test(attrs) && code.trim()).map(([, , code]) => code);

// The policy of one page. Several policies all apply, so a gap counts only when every one has it.
export function policyGaps(values) {
  const policies = values.flatMap((v) => String(v).split(',')).map((policy) => {
    const rules = {};
    for (const part of policy.split(';')) {
      const [name, ...sources] = part.trim().toLowerCase().split(/\s+/);
      if (name && !Object.hasOwn(rules, name)) rules[name] = sources;
    }
    return rules;
  }).filter((rules) => Object.keys(rules).length);
  if (!policies.length) return ['not sent'];
  const gaps = policies.map((rules) => {
    const scripts = rules['script-src'] ?? rules['default-src'];
    const found = [];
    if (!scripts) found.push('does not limit scripts');
    else {
      const pinned = scripts.some((s) => /^'(?:nonce|sha\d+)-/.test(s));
      if (scripts.includes("'unsafe-inline'") && !pinned) found.push('allows any script written into the page (unsafe-inline)');
      if (scripts.includes("'unsafe-eval'")) found.push('allows text to run as code (unsafe-eval)');
      if (!scripts.includes("'strict-dynamic'") && scripts.some((s) => ['*', 'http:', 'https:', 'data:'].includes(s))) found.push('allows scripts from almost anywhere');
    }
    const only = (name) => rules[name]?.length === 1 && rules[name][0] === "'none'";
    if (!only('object-src') && !(!rules['object-src'] && only('default-src'))) found.push("object-src is not 'none'");
    if (!only('base-uri')) found.push("base-uri is not 'none'");
    return found;
  });
  return gaps[0].filter((gap) => gaps.every((list) => list.includes(gap)));
}

// What is wrong with one page's headers. meta: policies written in the page itself.
export function headerGaps(headers, { secure, meta = {} } = {}) {
  const out = [];
  const csp = headers['content-security-policy'];
  for (const gap of policyGaps([csp, meta.csp].filter(Boolean))) out.push(`[csp] Content-Security-Policy ${gap}`);
  // frame-ancestors is ignored when the policy is written in the page.
  const ancestors = /(?:^|[;,])\s*frame-ancestors\s+([^;,]*)/i.exec(csp ?? '')?.[1].trim();
  if (!ancestors) out.push(`[framing] no frame-ancestors rule${headers['x-frame-options'] ? '. Only X-Frame-Options is sent, which still works in browsers but is obsolete' : ''}`);
  else if (/(?:^|\s)(?:\*|https?:)(?=\s|$)/.test(ancestors)) out.push('[framing] frame-ancestors lets almost any site frame this page');
  if (secure) {
    const hsts = headers['strict-transport-security'];
    if (!hsts) out.push('[hsts] Strict-Transport-Security not sent');
    else if (!(Number(/max-age\s*=\s*"?(\d+)/i.exec(hsts)?.[1]) >= 31536000)) out.push('[hsts] Strict-Transport-Security lasts less than a year');
  }
  if (String(headers['x-content-type-options'] ?? '').toLowerCase() !== 'nosniff') out.push('[nosniff] X-Content-Type-Options: nosniff not sent');
  const referrer = (meta.referrer || headers['referrer-policy'] || '').toLowerCase();
  if (!referrer) out.push('[referrer] no Referrer-Policy');
  else if (/unsafe-url|no-referrer-when-downgrade/.test(referrer)) out.push('[referrer] Referrer-Policy sends the full address to other sites');
  return out;
}

const metaTag = (html, name) => {
  for (const [tag] of String(html ?? '').matchAll(/<meta\b[^>]*>/gi)) {
    if (new RegExp(`\\b(?:http-equiv|name)\\s*=\\s*["']?${name}["'\\s>/]`, 'i').test(tag)) return /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag)?.slice(1).find((v) => v != null) ?? '';
  }
  return '';
};
export const pageMeta = (html) => ({ csp: metaTag(html, 'content-security-policy'), referrer: metaTag(html, 'referrer') });

const PRIVATE = /passw|pwd|secret|token|card|cvv|cvc|api_?key/i;
const HARMLESS = /csrf|xsrf|authenticity/i;

// scripts: [{ name, source }], where a null source means Chrome could not give it.
// libraries: { updated, found, skipped } from library-check.js.
export function securityLines(log, scripts, origin, { page = [], meta = {}, path = '', libraries } = {}) {
  const own = [];
  for (const { hops, cookies } of log.values()) {
    let next = 0;
    for (const hop of hops) {
      const set = hop.hasExtra ? (cookies[next++] ?? []) : [];
      let url;
      try { url = new URL(hop.url); } catch { continue; }
      if (url.origin === origin) own.push({ ...hop, path: url.pathname, secrets: [...url.searchParams.keys()].filter((k) => PRIVATE.test(k) && !HARMLESS.test(k)), set });
    }
  }
  const pages = [...new Map(own.filter((r) => r.type === 'Document').map((r) => [`${r.status} ${r.path}`, r])).values()];
  if (!pages.length) return ['No page load has been recorded since watching started. Ask the user to reload the page while watching is on, then read again.'];
  const site = new URL(origin);
  const secure = site.protocol === 'https:';
  const lines = ['SECURITY HEADERS'];
  // A redirect shows nothing, so its headers are left out.
  const shown = pages.filter((r) => r.status < 300 || r.status >= 400);
  for (const r of shown.slice(-5)) {
    const gaps = headerGaps(r.headers, { secure, meta: r.path === path ? meta : {} });
    lines.push(`Page ${r.path} (${r.status}): ${gaps.length ? '' : 'no gaps'}`.trimEnd(), ...gaps.map((g) => `  ${g}`));
    if (r.headers['content-security-policy']) lines.push(`  The policy: ${r.headers['content-security-policy']}`);
    else if (r.headers['content-security-policy-report-only']) lines.push('  A report-only policy is sent, which blocks nothing');
  }
  if (shown.length > 5) lines.push(`  ${shown.length - 5} earlier pages not shown`);
  if (!secure) lines.push(isLocal(site.hostname) ? 'This is a local http address, so [hsts] was not checked.' : '[unencrypted] The site itself is on http.');
  const secrets = [...new Set(own.filter((r) => r.secrets.length).map((r) => `  [password-in-address] ${r.path} was sent ${r.secrets.join(', ')} in its address (value not shown)`))];
  if (secrets.length) lines.push('PRIVATE DETAILS IN ADDRESSES', ...secrets.slice(0, 10));
  const shared = [...new Set(own.filter((r) => r.headers['access-control-allow-origin'] && r.headers['access-control-allow-origin'] !== origin).map((r) => {
    const allow = r.headers['access-control-allow-origin'];
    const signedIn = allow !== '*' && r.headers['access-control-allow-credentials'];
    return `  ${signedIn ? '[cors] ' : ''}${r.path} allows reads from ${allow}${signedIn ? ', with sign-in' : ', without sign-in'}`;
  }))];
  if (shared.length) lines.push('ANSWERS OTHER SITES MAY READ (a problem only if the answer is private)', ...shared.sort((a, b) => b.includes('[cors]') - a.includes('[cors]')).slice(0, 10));
  lines.push('COOKIES SET WHILE WATCHING (values never read)');
  const cookies = [...new Set(own.flatMap((r) => r.set.map((c) => {
    const gaps = [!c.httpOnly && '[cookie-httponly] no HttpOnly', !c.secure && '[cookie-secure] no Secure', !c.sameSite && '[cookie-samesite] no SameSite', c.sameSite.toLowerCase() === 'none' && '[cookie-samesite] SameSite=None'].filter(Boolean);
    return `  “${c.name}” set by ${r.path}: ${gaps.join(', ') || 'no gaps'}`;
  })))];
  lines.push(...(cookies.length ? cookies.slice(0, 30) : ['  None. Sign-in cookies are seen only if the user signs in while watching']));
  if (libraries) {
    lines.push(`LIBRARIES (known flaws list from Retire.js, ${libraries.updated})`);
    for (const l of libraries.found) lines.push(`  ${l.flaws.length ? '[library-flaw] ' : ''}${l.name} ${l.version} in ${l.where}: ${l.flaws.length ? `${l.flaws.length} known, worst first: ${l.flaws.slice(0, 3).map((f) => `${f.id || 'no number'} (${f.severity}${f.about ? `, ${f.about}` : ''})`).join('; ')}` : 'none known'}`);
    if (!libraries.found.length) lines.push('  No version was recognised, which does not mean there are no libraries');
    if (libraries.skipped) lines.push(`  ${libraries.skipped} scripts were checked by name only or not fully`);
  }
  if (page.length) lines.push('THE PAGE AS IT IS NOW', ...page.map((l) => `  ${l}`));
  lines.push('THE SITE’S OWN SCRIPTS (matching lines only; a match is a place to look, not proof)');
  let left = MAX_HITS;
  for (const { name, source } of scripts) {
    if (source == null) { lines.push(`  ${name}: could not be read`); continue; }
    const hits = scanScript(source);
    // Large bundles repeat one kind many times. A few of each say more than many of one.
    const kinds = new Map();
    const picked = hits.filter((h) => kinds.set(h.why, (kinds.get(h.why) ?? 0) + 1).get(h.why) <= HITS_PER_KIND).slice(0, left);
    lines.push(`  ${name}: ${hits.length ? `${hits.length} to look at` : 'nothing matched'}`);
    for (const hit of picked) { const [rule, why] = hit.why.split(': '); lines.push(`    [${rule}] line ${hit.line}, ${why}: ${hit.code}`); }
    if (hits.length > picked.length) lines.push(`    ${hits.length - picked.length} more not shown`);
    left -= picked.length;
  }
  if (!scripts.length) lines.push('  None');
  lines.push('The code of scripts from other addresses was used only to recognise libraries.');
  return lines;
}
