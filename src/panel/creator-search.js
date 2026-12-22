import { creatorProviders } from './creator-servers.js';

// Do not pass a model-written brief or any browsing context to Firecrawl.
const objective = 'Find public creator profiles and verify original posts.';

// MCP can report an account problem as HTTP, a JSON-RPC error, or a
// failed tool result. Only inspect error messages, never search content.
function failureKind(error) {
  const message = error.message ?? (Array.isArray(error.content) ? error.content.map((part) => part?.text).join(' ') : '');
  if ([401, 402, 403, 429].includes(error.status) ||
      /\b(401|402|403|429|unauthori[sz]ed|forbidden|authentication failed|invalid (?:api[ -]?)?key|quota|rate[ -]?limit(?:ed)?|too many requests|usage limit|daily limit|insufficient credits|out of credits|payment required)\b/i.test(message)) return 'stop';
  if (error.kind === 'timeout' || error.name === 'TimeoutError' || error.kind === 'network' || error.status === 408 || error.status >= 500 ||
      /\b(timeout|timed out|temporarily unavailable)\b/i.test(message)) return 'retry';
  return 'failed';
}

// Pi supplies one invocation per query. Only network time consumes a slot.
// The same queue and attempt counters survive every model reply in this turn.
export function creatorSearch(providers = ['tavily']) {
  const searches = new Map();
  const waiting = [];
  let attempts = 0;
  let running = 0;
  let extracts = 0;
  const scraped = new Set();
  const stopped = new Set();
  let round = 0;
  let inReply = 0;

  return {
    remaining() {
      const available = providers.filter(p => !stopped.has(p));
      if (!available.length) return 'Search stopped. Use existing evidence.';
      const budget = [`searches ${10 - attempts}`];
      if (available.includes('tavily')) budget.push(`extracts ${2 - extracts}`);
      if (available.includes('firecrawl')) budget.push(`scrapes ${4 - scraped.size}`);
      return 'Remaining budget: ' + budget.join(', ') + '. ' + available.map(p => creatorProviders[p].title).join(' and ') + ' available.';
    },
    nextReply() { inReply = 0; },
    async dispatch({ name, params, signal, check, call, timing }) {
      const provider = providers.find(p => [creatorProviders[p].search, creatorProviders[p].read].includes(name));
      if (!provider) throw new Error('Use a connected creator search or page reading tool.');
      const search = name === creatorProviders[provider].search;
      const firecrawl = provider === 'firecrawl';
      let attempt;
      const start = performance.now();
      signal.throwIfAborted();
      if (stopped.has(provider)) throw new Error(creatorProviders[provider].title + ' stopped. ' + this.remaining());
      if (search) {
        const query = String(params.query ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!query || query.length > 400 || /https?:\/\/|<[^>]+>|\S+@\S+/.test(query)) throw new Error('Search with a short topic and town only.');
        const filter = firecrawl ? params.includeDomains : params.include_domains;
        const domains = Array.isArray(filter) ? filter.map((d) => d.trim().toLowerCase()).sort() : [];
        if (domains.some((d) => !/^[a-z0-9.-]+$/.test(d))) throw new Error('Use domain names only.');
        const key = JSON.stringify([provider, query, domains]);
        const prior = searches.get(key);
        if (prior?.state === 'pending') throw new Error('Already searching. Wait for the result.');
        if (prior?.state === 'done') throw new Error('Already searched. Reuse the earlier result.');
        if (prior && (prior.state !== 'retry' || prior.retried)) throw new Error('That search failed. Use other results and report the gap.');
        // Some models emit one query per reply. Apply the same total budget.
        if (!inReply) round++;
        if (inReply >= (round === 1 ? 6 : 4) || attempts >= 10) throw new Error('Search limit reached. Use the available results.');
        inReply++;
        attempts++;
        attempt = { state: 'pending', retried: !!prior };
        searches.set(key, attempt);
        const limit = Math.max(1, Math.min(20, Math.trunc(Number(firecrawl ? params.limit : params.max_results)) || 20));
        params = firecrawl
          ? { query: params.query, limit, objective, ...(domains.length ? { includeDomains: domains } : {}) }
          : { query: params.query, max_results: limit, search_depth: 'basic', ...(domains.length ? { include_domains: domains } : {}) };
      } else if (firecrawl) {
        if (scraped.has(params.url)) throw new Error('Already requested this page. Use existing evidence.');
        if (scraped.size >= 4) throw new Error('Scrape limit reached. Use existing evidence.');
        scraped.add(params.url);
        params = { url: params.url, objective, formats: ['markdown'] };
      } else {
        if (name !== 'tavily_extract' || extracts >= 2) throw new Error('Use only search and up to two extracts for this skill.');
        extracts++;
      }
      if (running === 3) await new Promise((resolve) => waiting.push(resolve));
      else running++;
      try {
        signal.throwIfAborted();
        if (stopped.has(provider)) throw new Error('No more requests to this service this run.');
        await check();
        signal.throwIfAborted();
        if (stopped.has(provider)) throw new Error('No more requests to this service this run.');
        const sent = performance.now();
        let failure;
        try {
          const result = await call(params);
          signal.throwIfAborted();
          if (result?.isError) failure = result;
          return result;
        } catch (e) {
          failure = e;
          throw e;
        } finally {
          const outcome = failure ? failureKind(failure) : 'done';
          if (outcome === 'stop') stopped.add(provider);
          if (attempt) attempt.state = outcome;
          timing?.(Math.round(sent - start), Math.round(performance.now() - sent));
        }
      } finally {
        if (waiting.length) waiting.shift()();
        else running--;
      }
    },
  };
}
