// Optional macOS helper. Run with the JSON from Save script, never a shell
// command supplied by the model. Each act starts at its presentation offset.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [, , source, destination = 'narration.wav'] = process.argv;
if (!source || process.platform !== 'darwin') throw new Error('On macOS use node scripts/explainer-voice.mjs script.json [output.wav]');
const { acts } = JSON.parse(readFileSync(source, 'utf8'));
if (!Array.isArray(acts) || !acts.length || acts.length > 12 ||
    acts.some(a => !Number.isInteger(a.seconds) || a.seconds < 3 || typeof a.narration !== 'string' || a.narration.length > 480) ||
    acts.reduce((n, a) => n + a.seconds, 0) > 180) throw new Error('Choose a Visual Explainer script.');

const dir = mkdtempSync(join(tmpdir(), 'explainer-'));
const file = join(dir, 'voice.wav');
const bytesPerSecond = 22050 * 2;
function speak(text, rate) {
  execFileSync('/usr/bin/say', ['-o', file, '--file-format=WAVE', '--data-format=LEI16@22050', '-r', String(rate)],
    { input: text.replace(/[\[\]]/g, '') });
  const wave = readFileSync(file);
  unlinkSync(file);
  if (wave.readUInt16LE(22) !== 1 || wave.readUInt32LE(28) !== bytesPerSecond) throw new Error('Unexpected audio format.');
  // say may insert a filler chunk between fmt and data.
  for (let i = 12; i + 8 <= wave.length;) {
    const size = wave.readUInt32LE(i + 4);
    if (wave.toString('ascii', i, i + 4) === 'data' && size) return wave.subarray(i + 8, i + 8 + size);
    i += 8 + size + size % 2;
  }
  throw new Error('No speech returned. Check the installed Mac voice.');
}

try {
  const parts = acts.map(({ narration, seconds }, i) => {
    const slot = Buffer.alloc(bytesPerSecond * seconds);
    let pcm = speak(narration, 160);
    if (pcm.length > slot.length) pcm = speak(narration, Math.min(245, Math.ceil(168 * pcm.length / slot.length)));
    if (pcm.length > slot.length) throw new Error('Shorten the narration for act ' + (i + 1) + '.');
    pcm.copy(slot);
    return slot;
  });
  const header = Buffer.from('524946460000000057415645666d742010000000010001002256000044ac0000020010006461746100000000', 'hex');
  const result = Buffer.concat([header, ...parts]);
  result.writeUInt32LE(result.length - 8, 4);
  result.writeUInt32LE(result.length - 44, 40);
  writeFileSync(destination, result, { flag: 'wx' });
  console.log('Choose Add narration in Visual Explainer and select', destination);
} finally {
  try { unlinkSync(file); } catch {}
  rmdirSync(dir);
}
