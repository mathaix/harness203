// Runs a hook's saved script: a list of calls to the tools the hook already has, with no model in between.
// It holds no permission of its own. The runner hands it the hook's own tools, with every check already on them.
import { clip } from '../lib.js';
import { answerRows, answerTable } from './datasets.js';
import { textOf } from './engine.js';
import { state } from './state.js';
import { tameTabText } from './tame.js';

const DRAWN = 8; // seconds for a page to show what a step works on

// `here` is the address the run is on now, `start` the one it began on, and `run` names its steps in the trace.
export function scriptRunner({ tools, here, start, run, signal, onEvent }) {
  let ran = 0;

  // Shown in Chat and kept in the trace like a step the model takes.
  async function call(toolName, args, done = () => {}) {
    const tool = tools.find((t) => t.name === toolName);
    if (!tool) throw new Error('This hook has no tool called ' + toolName + '.');
    const toolCallId = run + ':' + ++ran;
    onEvent({ type: 'tool_execution_start', toolCallId, toolName, args });
    let result, isError = false;
    try {
      result = await tool.execute(toolCallId, args, signal);
      done(result.details?.summary);
      return result;
    } catch (error) {
      isError = true;
      result = { content: [{ type: 'text', text: error.message }] };
      throw error;
    } finally {
      onEvent({ type: 'tool_execution_end', toolCallId, toolName, result, isError });
    }
  }

  // Gives what each step said, the rows it was asked to show, and the last step in a few words.
  return async function runScript({ steps, show }) {
    // ponytail: goes back to the start page only when the address differs. Text typed while exploring stays; reload here if that misleads a test.
    if (here() !== start) await call('open_page', { url: start });
    const made = [];
    // A script calls its first table t1, whatever number it gets in this panel.
    const named = (args) => Object.fromEntries(Object.entries(args).map(([key, value]) => {
      if (!['table', 'append_to'].includes(key) || !/^t\d+$/.test(value)) return [key, value];
      const id = made[value.slice(1) - 1];
      if (!id) throw new Error('The script has not made table ' + value + ' yet.');
      return [key, id];
    }));
    const said = [];
    let did = '';
    for (const [i, { tool, args }] of steps.entries()) {
      const before = state.tableSeq;
      // A model is slow enough for a page to draw itself. A script is not, so it waits for what the step needs.
      const needs = tool !== 'wait' && (args.rows ?? args.target);
      if (needs) await tools.find((t) => t.name === 'wait')?.execute('wait', { target: needs, seconds: DRAWN }, signal).catch(() => signal.throwIfAborted());
      try {
        said.push('Step ' + (i + 1) + ', ' + tool + ': ' + clip(textOf(await call(tool, named(args), (summary) => { did = summary; })), steps.length > 4 ? 2500 : 5000));
      } catch (error) {
        signal.throwIfAborted();
        throw new Error('Step ' + (i + 1) + ' (' + tool + ') failed: ' + tameTabText(error.message) + (i ? '\nThe steps before it already ran.\n' + clip(said.join('\n'), 4000) : ''));
      }
      for (let n = before + 1; n <= state.tableSeq; n++) made.push('t' + n);
    }
    const rows = show && state.tables.get(named(show).table)?.table;
    if (show && !rows) throw new Error('The table ' + show.table + ' is gone.');
    const shown = show && answerRows(rows, show);
    return { shown, did, said: said.join('\n'), answer: show && answerTable(rows, show) };
  };
}
