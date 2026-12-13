// The built-in creator skill needs this particular service. User-authored skills
// still resolve their own dependencies by the names in their SKILL.md files.
export const CREATORS = 'find-local-creators';
export const TAVILY = 'https://mcp.tavily.com/mcp';

export function tavilyEndpoint(url) {
  try {
    const u = new URL(url);
    return !u.username && !u.password && u.origin === 'https://mcp.tavily.com' && /^\/mcp\/?$/.test(u.pathname);
  } catch {
    return false;
  }
}

export function tavilyServer(servers, clients) {
  const matches = servers.filter((s) => tavilyEndpoint(s.url));
  // Never pick a different account silently when more than one is configured.
  const cfg = matches.length === 1 ? matches[0] : matches.find((s) => s.name.trim().toLowerCase() === 'tavily');
  const client = clients.get(cfg?.id);
  const connected = !!cfg && client?.status === 'ready' && client.config.url === cfg.url &&
    ['tavily_search', 'tavily_extract'].every((name) => client.tools.filter((t) => t.name === name).length === 1);
  return { name: cfg?.name ?? 'tavily', cfg, connected, client };
}
