// The checks that have a browser of their own and need no network or live key. Run with: npm run test:offline
import { fileURLToPath } from 'node:url';
import { runAll } from './parallel.mjs';

// The slowest first, so that the last one to start is a short one.
const scripts = {
  'hook-edges': 'hook approvals, timing and failure cases',
  'hook-journeys': 'create, schedule and remove hooks',
  'hook-lifecycle': 'hook navigation and reloads',
  'creator-demo': 'creator research, export and reuse',
  modes: 'approval modes and long chats',
  integrations: 'integration setup and OAuth',
  storage: 'encrypted local data, Cloud cache and pending files',
  onboarding: 'first setup and local model discovery',
  'anthropic-prefix': 'Claude requests keep their tools and history',
  openrouter: 'OpenRouter sign-in and model discovery',
  gemini: 'Gemini discovery, screenshots and tool calls',
  'chatgpt-callback': 'ChatGPT loopback callback',
};

const done = await runAll(Object.keys(scripts).map((name) => ({ name, args: [fileURLToPath(new URL(`${name}.mjs`, import.meta.url))] })));
console.log(`\n${done.map(({ name, ok }) => `${ok ? 'PASS' : 'FAIL'}  ${name}: ${scripts[name]}`).join('\n')}`);
console.log(`\n${done.filter((d) => d.ok).length} of ${done.length} offline scripts passed.`);
process.exitCode = done.every((d) => d.ok) ? 0 : 1;
