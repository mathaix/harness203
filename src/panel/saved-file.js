// The one way a picture or file harness203 makes is offered to the signed-in account (cloud/ui-files.js). In
// a build without sign-in, and for anyone who has not turned it on, nothing here does anything.
import { download } from './dom.js';
import { state } from './state.js';

// Asked for while the work is going on, so that the file goes with the right run and chat however long it takes.
// Gives back a function to call once the file has been taken or saved. That function never throws or waits:
// what the user asked for is already done and does not depend on it. `apart` is for a file that has nothing to
// do with the open chat, such as a skill.
export function fileKeeper(apart = false) {
  const keep = import.meta.cloudEnabled ? state.cloudFiles?.(apart) : null;
  return file => { keep?.(file); };
}

// Hands the user a text file, and offers the account the same one. Use plain `download` for copies of what the
// account already holds, and for exports of history, runs and account data, which have rules of their own.
export function downloadKept(name, text, type, { url, title, apart } = {}) {
  const keep = fileKeeper(apart);
  download(name, text, type);
  keep({ kind: 'download', name, url, title, blob: new Blob([text], { type }) });
}
