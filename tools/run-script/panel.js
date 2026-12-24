// A script is a list of our own tool calls. The runner checks and carries it out; no code is evaluated.
export default async function (script, { runScript }) {
  return { result: await runScript(script), summary: 'Ran the script' };
}
