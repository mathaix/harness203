// Builds the Video Grid story as one HTML file that needs no network and
// runs no script. The words are in docs/showcase/video-grid-story/story.json
// and the pictures come from scripts/storyboard-capture.mjs.
//   node scripts/storyboard.mjs [output.html]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = path.join(root, 'docs/showcase/video-grid-story');
const out = path.resolve(process.argv[2] ?? path.join(root, 'dist/video-grid-storyboard.html'));
const story = JSON.parse(readFileSync(path.join(home, 'story.json'), 'utf8'));
const captured = JSON.parse(readFileSync(path.join(home, 'shots/captured.json'), 'utf8'));

const text = value => String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function picture(name, alt, note) {
  const seen = captured[name];
  if (!seen) throw new Error('No captured picture for ' + name + '. Run scripts/storyboard-capture.mjs.');
  const data = readFileSync(path.join(home, 'shots', name + '.jpg')).toString('base64');
  // Read back from the grid at the moment the picture was taken.
  const facts = seen.alone
    ? [seen.alone + ' alone in full screen, ' + seen.at + ' s into the film', 'sound from ' + seen.heard.join(' and '), seen.status + ' underneath']
    : [seen.layout + ' layout', seen.featured ? seen.featured + ' featured' : 'no film featured', 'sound from ' + seen.heard.join(' and '), seen.status];
  return `<figure><img src="data:image/jpeg;base64,${data}" width="1440" height="900" alt="${text(alt)}">
<figcaption>${note ? `<b>${text(note)}.</b> ` : ''}Captured from the grid: ${text(facts.join(' · '))}.</figcaption></figure>`;
}
const person = text(story.person);
const scenes = story.scenes.map((scene, i) => `<section id="scene-${i + 1}">
<header><span class="act">${text(scene.act)}</span><h2><span class="n">${i + 1}</span>${text(scene.title)}</h2></header>
${picture(scene.shot, scene.alt)}
${scene.shot2 ? picture(scene.shot2, scene.alt2, scene.caption2) : ''}
<dl>
<dt>${person} wants</dt><dd>${text(scene.wants)}</dd>
<dt>${person} does</dt><dd>${text(scene.does)}</dd>
<dt>On screen</dt><dd>${text(scene.changes)}</dd>
<dt>${i + 1 < story.scenes.length ? 'So next' : 'The end'}</dt><dd class="next">${text(scene.leads)}</dd>
</dl></section>`).join('\n');

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text(story.title)} · ${text(story.kicker)}</title>
<style>
:root { --ink: #1d1a16; --soft: #645c52; --line: #ddd5c8; --paper: #f7f3ec; --card: #fffdf9; --accent: #a85f00; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 17px/1.55 Georgia, 'Times New Roman', serif; }
main { max-width: 1080px; margin: 0 auto; padding: 56px 28px 80px; }
.kicker, .act, dt, figcaption, .films span, footer { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; }
.kicker { margin: 0; color: var(--accent); font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
h1 { margin: 6px 0 18px; font-size: 46px; line-height: 1.1; letter-spacing: -.01em; }
.premise { max-width: 760px; margin: 0 0 28px; font-size: 20px; }
.films { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin: 0 0 36px; padding: 0; list-style: none; }
.films li { padding: 12px 14px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; }
.films b { display: block; font-size: 16px; }
.films span { display: block; margin-top: 2px; color: var(--soft); font-size: 13px; line-height: 1.35; }
.arc { margin: 0 0 12px; padding: 22px 26px; background: var(--card); border: 1px solid var(--line); border-radius: 10px; }
.arc h2 { margin: 0 0 10px; font-size: 20px; }
.arc ol { margin: 0; padding: 0; list-style: none; }
.arc li { display: grid; grid-template-columns: 26px 128px 1fr; align-items: baseline; padding: 5px 0; border-top: 1px solid var(--line); }
.arc li:first-child { border-top: 0; }
.arc a { color: inherit; text-decoration: none; }
.arc .act { font-size: 12px; }
.n { color: var(--accent); font-weight: 700; }
section { margin-top: 64px; padding-top: 30px; border-top: 2px solid var(--ink); }
.act { color: var(--accent); font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
section h2 { margin: 2px 0 18px; font-size: 32px; line-height: 1.2; }
section h2 .n { display: inline-block; min-width: 38px; }
figure { margin: 0 0 18px; }
img { display: block; width: 100%; height: auto; border-radius: 8px; border: 1px solid #000; box-shadow: 0 10px 30px rgba(40, 30, 10, .18); }
figcaption { margin-top: 8px; color: var(--soft); font-size: 13px; }
dl { display: grid; grid-template-columns: 128px 1fr; gap: 10px 20px; margin: 22px 0 0; }
dt { padding-top: 3px; color: var(--soft); font-size: 13px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
dd { margin: 0; max-width: 760px; }
dd.next { font-style: italic; }
footer { margin-top: 72px; padding-top: 22px; border-top: 1px solid var(--line); color: var(--soft); font-size: 14px; }
footer h2 { margin: 0 0 8px; color: var(--ink); font-size: 15px; }
footer ul { margin: 0; padding-left: 20px; }
@media (max-width: 760px) {
  h1 { font-size: 34px; }
  .films { grid-template-columns: 1fr 1fr; }
  .arc li { grid-template-columns: 26px 1fr; }
  .arc .act { grid-column: 2; }
  .arc a { grid-column: 2; }
  dl { grid-template-columns: 1fr; gap: 2px; }
  dd { margin-bottom: 10px; }
}
</style></head><body><main>
<p class="kicker">${text(story.kicker)}</p>
<h1>${text(story.title)}</h1>
<p class="premise">${text(story.premise)}</p>
<ul class="films">${story.films.map(film => `<li><b>${text(film.name)}</b><span>${text(film.role)}</span></li>`).join('')}</ul>
<nav class="arc"><h2>The story at a glance</h2><ol>
${story.scenes.map((scene, i) => `<li><span class="n">${i + 1}</span><span class="act">${text(scene.act)}</span><a href="#scene-${i + 1}">${text(scene.title)}</a></li>`).join('\n')}
</ol></nav>
${scenes}
<footer><h2>How these pictures were made</h2><ul>
<li>Every picture is a capture of the built extension’s Video Grid tab in Chromium, with the five films playing from YouTube. Nothing is drawn or composited. The line under each picture was read from the grid and from each player at the moment of capture.</li>
<li>The layout changes, stars, Undo, Mixer and Cinema presses were made with the pointer by <code>scripts/storyboard-capture.mjs</code>, in three short visits to the grid.</li>
<li>The full-screen button and the progress bar in the last scene belong to the YouTube player inside the tile, not to the grid. The grid itself has no control that removes or hides a film.</li>
<li>The Chat step in scene 1 was not captured. For these pictures the grid tab was handed the same checked plan that Chat sends after Allow.</li>
<li>${person} and the film night are invented. The five films are open movies from Blender Studio, used under their own names.</li>
</ul></footer>
</main></body></html>
`;
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, html);
console.log('Wrote ' + out + ' (' + Math.round(html.length / 1024) + ' KB)');
