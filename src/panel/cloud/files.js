// What a snap or a saved file looks like when it goes to the account, and how waiting ones are sent. When that
// happens, and whether it may, is in ui-files.js; the service checks the agreement again for itself.
import { delimited } from '../table-export.js';
import { activityUrl } from './activity.js';
import { endsSession } from './client.js';
import { cloudText } from './conversations.js';
import { localRecordId } from './sync.js';

// The service's own limit for one file, so a larger one is not kept waiting for a refusal.
export const FILE_BYTES = 10 * 1024 * 1024;
const WAITING_BYTES = 64 * 1024 * 1024, WAITING_FILES = 100;
const KEEP_TRYING = 3 * 24 * 3_600_000;

// Use the same units and rounding as Storage on the account page.
export function fileSize(bytes) {
  if (bytes < 1024) return bytes + (bytes === 1 ? ' byte' : ' bytes');
  const mb = bytes >= 1024 ** 2;
  const value = bytes / (mb ? 1024 ** 2 : 1024);
  return (value < 10 ? Math.round(value * 10) / 10 : Math.round(value)) + (mb ? ' MB' : ' KB');
}

function fileError(blob) {
  if (!blob?.size) return 'The last file was empty, so it wasn’t saved to your account.';
  if (blob.size > FILE_BYTES) return 'The last file was too large to save to your account. The limit is ' + fileSize(FILE_BYTES) + '.';
}

// Only a clear yes counts. Null when the service did not answer the question.
export const filesOn = answer => answer?.available === true && answer.files === true;

// Clean one field at a time. In a serialized row a link can otherwise swallow the columns after it.
// CSV from tableFile doubles embedded quotes and quotes cells containing commas or line breaks.
function cloudCsv(text, secrets) {
  return text.replace(/"(?:[^"]|"")*"|[^",\r\n]+/g, field => {
    const value = field.startsWith('"') ? field.slice(1, -1).replaceAll('""', '"') : field;
    return delimited({ columns: [cloudText(value, secrets)], rows: [] }, ',');
  });
}

// `run` is the run the file was made in, when there is one the account will also have.
// `since` is when the agreement began, by the service's clock. This file is being made under it, so a clock here
// that runs behind must not date it earlier: the service would refuse it as made before the agreement.
export async function fileToSend({ kind, name, url, title, blob }, { accountId, device, version, since, run }, secrets, now = Date.now()) {
  now = Math.max(now, since ?? 0);
  const error = fileError(blob);
  if (error) return { error };
  // A picture goes as it is. Text loses keys and the query part of links, as saved chats and tables do. The
  // copy in Downloads is not touched.
  if (/^(text\/|application\/json)/.test(blob.type)) {
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blob.arrayBuffer());
    const clean = blob.type.split(';')[0] === 'text/csv' ? cloudCsv : cloudText;
    blob = new Blob([clean(text, secrets)], { type: blob.type });
    const after = fileError(blob);
    if (after) return { error: after };
  }
  return { id: crypto.randomUUID(), accountId, device, version, takenAt: now, after: now, tries: 0, kind,
    name: cloudText(name, secrets).trim().slice(0, 200) || 'File', url: activityUrl(url, secrets),
    title: cloudText(title, secrets).trim().slice(0, 300) || null, type: blob.type || null, blob,
    historyId: run ? await localRecordId('history', run.id, Date.parse(run.startedAt)) : null, conversationId: null };
}

// Whether there is room for one more. A browser that is offline for long stops adding rather than filling the disk.
export const roomFor = (waiting, file) => waiting.length < WAITING_FILES &&
  waiting.reduce((sum, item) => sum + item.blob.size, file.blob.size) <= WAITING_BYTES;

// Sends what is due, oldest first, one at a time. `answer` is the account's agreement as last heard and `live`
// says whether this session still holds. Returns whether the account turned out to be full, and how many files
// were given up on for any other reason.
export async function sendFiles(queue, client, { accountId, device }, answer, live, now = Date.now) {
  let full = false, dropped = 0;
  if (!Number.isSafeInteger(answer?.changedAt)) return { full, dropped };
  const waiting = (await queue.list(accountId)).sort((a, b) => a.takenAt - b.takenAt);
  for (const file of waiting) {
    if (!live()) return { full, dropped };
    // Another panel can have a newer agreement already. An older round cannot decide for it.
    if (file.version > answer.changedAt) continue;
    if (!filesOn(answer) || file.device !== device || file.version !== answer.changedAt) {
      await queue.remove(file.id);
      continue;
    }
    if (file.after > now()) continue;
    try {
      await client.uploadFile(file);
      await queue.remove(file.id);
    } catch (error) {
      if (error.code === 'sync_paused' || !live()) return { full, dropped };
      if (endsSession(error) || error.code === 'subscription_ended') throw error;
      const later = !error.status || error.status >= 500 || error.status === 429;
      if (error.code === 'file_storage_full') full = true;
      // Anything else the service says will be the same next time.
      if (!later || now() - file.takenAt > KEEP_TRYING) {
        await queue.remove(file.id);
        if (error.code !== 'file_storage_full') dropped++;
        continue;
      }
      await queue.change(file.id, { tries: file.tries + 1, after: now() + Math.min(3_600_000, 30_000 * 2 ** file.tries) });
      // The service or the network is down, so the rest would fail too.
      return { full, dropped };
    }
  }
  return { full, dropped };
}
