// Runs several check scripts side by side, each in a process of its own, for e2e.mjs and offline.mjs.
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { createInterface } from 'node:readline';

// jobs: { name, args } for node. Every line is printed as it comes, after its job's name, and returned with the exit code.
// Two processor cores for each browser, so a busy computer does not stall the clicks.
export async function runAll(jobs, lanes = Math.max(1, Math.floor(availableParallelism() / 2))) {
  const waiting = [...jobs];
  const done = [];
  const run = ({ name, args }) => new Promise((resolve) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const lines = [];
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', (line) => {
        lines.push(line);
        console.log(`[${name}] ${line}`);
      });
    }
    // A job stopped by a signal has no exit code, and is a failure like any other.
    child.on('close', (code) => {
      done.push({ name, ok: code === 0, lines });
      resolve();
    });
  });
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (waiting.length) await run(waiting.shift());
  }));
  return done;
}
