// Read the logical values in an isolated test browser using the production
// decoder. No test interface is added to the extension or its page scripts.
import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';

const source = buildSync({ entryPoints: [fileURLToPath(new URL('../src/panel/store.js', import.meta.url))],
  bundle: true, write: false, format: 'iife', globalName: 'storageModule' }).outputFiles[0].text;
export const saved = (worker, keys) => worker.evaluate('(() => {\n' + source +
  '\nreturn storageModule.store.get(' + JSON.stringify(keys) + '); })()');
