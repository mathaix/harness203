// Only the built-in creator skill resolves services by endpoint and capabilities.
// User-authored skills continue to select their tool servers by name.
export const CREATORS = 'find-creators';
export const TAVILY = 'https://mcp.tavily.com/mcp';
export const FIRECRAWL = 'https://mcp.firecrawl.dev/v2/mcp';
export const FIRECRAWL_OAUTH = 'https://mcp.firecrawl.dev/v2/mcp-oauth';

export function tavilyEndpoint(url) {
  try {
    const u = new URL(url);
    return !u.username && !u.password && u.origin === 'https://mcp.tavily.com' && /^\/mcp\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

export const creatorProviders = {
  tavily: { title: 'Tavily', matches: tavilyEndpoint, search: 'tavily_search', read: 'tavily_extract' },
  firecrawl: { title: 'Firecrawl', matches: url => url === FIRECRAWL || url === FIRECRAWL_OAUTH, search: 'firecrawl_search', read: 'firecrawl_scrape' },
};

export function creatorServer(provider, servers, clients) {
  const { matches, search, read, title } = creatorProviders[provider];
  const candidates = servers.filter(s => matches(s.url));
  // A renamed preset still works. Never guess between accounts.
  const named = candidates.filter(s => s.name.trim().toLowerCase() === provider);
  const cfg = candidates.length === 1 ? candidates[0] : named.length === 1 ? named[0] : null;
  const client = clients.get(cfg?.id);
  const connected = !!cfg && client?.status === 'ready' && client.config.id === cfg.id && client.config.url === cfg.url &&
    [search, read].every(name => client.tools.filter(t => t.name === name).length === 1);
  const name = cfg && cfg.name.toLowerCase() !== provider ? `${title} (${cfg.name})` : title;
  return { provider, name, cfg, connected, client };
}
