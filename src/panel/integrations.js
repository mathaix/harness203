// Only these bundled endpoints get a branded setup or a browser sign-in.
// A custom server with the same name is still a custom server.
import { FIRECRAWL, FIRECRAWL_OAUTH, TAVILY, tavilyEndpoint } from './creator-servers.js';

export const NOTION_HOSTED = 'https://mcp.notion.com/mcp';
export const NOTION_API = 'https://api.notion.com/v1';
export const FIRECRAWL_LEGACY = 'https://mcp.firecrawl.dev/v2/mcp-search';

export const apps = [
  {
    name: 'tavily', title: 'Tavily', group: 'Web research', what: 'Search the web and find creators', url: TAVILY,
    oauth: { scope: 'openid offline_access', issuer: 'https://mcp.tavily.com/' },
    key: 'Tavily key', help: 'Sign in or paste a Tavily key. Find creators sends searches and public links to Tavily and uses credits.',
    docs: 'https://app.tavily.com/', docsLabel: 'Get a Tavily key',
  },
  {
    name: 'exa', title: 'Exa', group: 'Web research', what: 'Find similar sites and sources', url: 'https://mcp.exa.ai/mcp',
    key: 'API key', header: 'x-api-key', optional: true, help: 'Connect without a key for limited searches, or use your Exa credits.', docs: 'https://exa.ai/mcp',
  },
  {
    name: 'firecrawl', title: 'Firecrawl', group: 'Web research', what: 'Search the web, scrape pages and parse files',
    url: FIRECRAWL_OAUTH, manualUrl: FIRECRAWL,
    oauth: { issuer: 'https://www.firecrawl.dev', register: '/api/oauth/register', authorize: '/api/oauth/authorize', token: '/api/oauth/token', scope: 'firecrawl:global offline_access' },
    key: 'API key', optional: true, docs: 'https://docs.firecrawl.dev/mcp-server',
    help: 'Search, scrape pages and parse files without a key, up to daily limits. Sign in or paste a key to crawl sites using your Firecrawl credits.',
  },
  {
    name: 'apollo', title: 'Apollo', group: 'Prospecting & outreach', what: 'Find people and companies', url: 'https://mcp.apollo.io/mcp',
    oauth: { scope: 'mcp_scope', register: '/api/v1/oauth/applications/register_oauth_client', authorize: '/mcp/oauth_metadata/redirect_to_authorize', token: '/api/v1/oauth/token' },
    key: 'API key', header: 'X-Api-Key', help: 'Apollo requires model training to be off in your AI account. Contact enrichment can use credits.', docs: 'https://docs.apollo.io/docs/apollo-mcp',
  },
  {
    name: 'clay', title: 'Clay', group: 'Prospecting & outreach', what: 'Enrich leads with company data', url: 'https://api.clay.com/v3/mcp',
    oauth: { scope: 'mcp', register: '/oauth/register', authorize: 'https://app.clay.com/oauth/authorize', token: '/oauth/token' },
    help: 'Connect a Clay workspace to look up people and companies. Enrichment can use workspace credits.', docs: 'https://university.clay.com/docs/connect-to-clay-mcp',
  },
  {
    name: 'instantly', title: 'Instantly', group: 'Prospecting & outreach', what: 'Manage leads and campaigns', url: 'https://mcp.instantly.ai/mcp',
    oauth: { issuer: 'https://api.instantly.ai', register: '/oauth/register', authorize: '/oauth/authorize', token: '/oauth/token', resource: 'https://mcp.instantly.ai' },
    key: 'API key', header: 'Authorization', help: 'Sign in or use an Instantly API key. Requires an Outbound or Bundle plan. Campaign tools can send email.', docs: 'https://help.instantly.ai/en/articles/12980002-instantly-mcp-model-context-protocol',
  },
  {
    name: 'notion', title: 'Notion', group: 'Knowledge & data', what: 'Search notes and save research', url: NOTION_API,
    key: 'Notion API token', help: 'Choose New token, select Notion API and paste the token below. Harness203 can search, read and add notes to pages the token can access.',
    docs: 'https://www.notion.so/developers/tokens', docsLabel: 'Get a Notion token',
  },
  ...['sheets', 'docs'].map((service) => ({
    name: 'google-' + service, title: service === 'docs' ? 'Google Docs' : 'Google Sheets', group: 'Knowledge & data',
    what: service === 'docs' ? 'Read and update documents' : 'Save tables and compare rows',
    url: 'https://' + service + 'mcp.googleapis.com/mcp/v1', key: 'OAuth access token',
    oauth: { google: true, scope: 'https://www.googleapis.com/auth/' + (service === 'docs' ? 'documents' : 'spreadsheets') },
    help: service === 'docs' ? 'Google will ask for access to read and edit your documents.' : 'Google will ask for access to read and edit your spreadsheets.',
    docs: 'https://developers.google.com/workspace/' + service + '/api/guides/configure-mcp-server',
  })),
  {
    name: 'supabase', title: 'Supabase', group: 'Knowledge & data', what: 'Query a read-only project', url: 'https://mcp.supabase.com/mcp',
    key: 'Personal access token', help: 'Use the project reference from your Supabase dashboard. This connection requests read-only access to that project.', docs: 'https://supabase.com/docs/guides/ai-tools/mcp',
  },
];

export function appFor(url) {
  if (url === NOTION_HOSTED) return apps.find((app) => app.name === 'notion');
  if (url === FIRECRAWL_LEGACY) return apps.find((app) => app.name === 'firecrawl');
  if (tavilyEndpoint(url)) return apps[0];
  return apps.find((app) => app.url === url || (app.manualUrl && app.manualUrl === url) || (app.name === 'supabase' && /^https:\/\/mcp\.supabase\.com\/mcp\?project_ref=[a-z0-9]+&read_only=true$/.test(url)));
}
