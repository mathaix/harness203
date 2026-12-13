// Pi supplies one invocation per query. Only network time consumes a slot.
// The same queue and attempt counters survive every model reply in this turn.
export function creatorSearch() {
  const seen = new Set();
  const waiting = [];
  let running = 0;
  let extracts = 0;
  let stopped = false;
  let round = 0;
  let inReply = 0;

  return {
    nextReply() { inReply = 0; },
    async dispatch({ name, params, signal, check, call, timing }) {
      const search = name === 'tavily_search';
      const start = performance.now();
      signal.throwIfAborted();
      if (stopped) throw new Error('Tavily stopped this run. Report the results already available.');
      if (search) {
        const query = String(params.query ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (!query || query.length > 400 || /https?:\/\/|<[^>]+>|\S+@\S+/.test(query)) throw new Error('Search with a short topic and town only.');
        const domains = Array.isArray(params.include_domains) ? params.include_domains.map((d) => d.trim().toLowerCase()).sort() : [];
        if (domains.some((d) => !/^[a-z0-9.-]+$/.test(d))) throw new Error('Use domain names only.');
        const key = JSON.stringify([query, domains]);
        if (seen.has(key)) throw new Error('Already searched. Reuse the earlier result.');
        // Some models emit one query per reply. Apply the same total budget.
        if (!inReply) round++;
        if (inReply >= (round === 1 ? 6 : 4) || seen.size >= 10) throw new Error('Search limit reached. Use the available results.');
        inReply++;
        seen.add(key);
        params = { query: params.query, max_results: Math.max(1, Math.min(5, Number(params.max_results) || 5)), search_depth: 'basic',
          ...(domains.length ? { include_domains: domains } : {}) };
      } else {
        if (name !== 'tavily_extract' || extracts >= 2) throw new Error('Use only search and up to two extracts for this skill.');
        extracts++;
      }
      if (running === 3) await new Promise((resolve) => waiting.push(resolve));
      else running++;
      try {
        signal.throwIfAborted();
        if (stopped) throw new Error('No more requests this run.');
        await check();
        signal.throwIfAborted();
        if (stopped) throw new Error('No more requests this run.');
        const sent = performance.now();
        try {
          const result = await call(params);
          signal.throwIfAborted();
          if (result?.isError) stopped = true;
          return result;
        } catch (e) {
          if ([401, 402, 403, 429].includes(e.status) || e.kind === 'rpc') stopped = true;
          throw e;
        } finally {
          timing?.(Math.round(sent - start), Math.round(performance.now() - sent));
        }
      } finally {
        if (waiting.length) waiting.shift()();
        else running--;
      }
    },
  };
}
