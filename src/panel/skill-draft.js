// A skill selected in the library stays in the composer until the user sends it.
import { skillTitle, sameSkillContent } from './agentskills.js';
import { missingServers, serverFor, skillsOn, skillSummary } from './agentskills-ui.js';
import { CREATORS } from './creator-servers.js';
import { h, icon } from './dom.js';

function connections(skill) {
  return [...skill.servers, ...(skill.optional ?? [])].map(name => serverFor(name, skill))
    .filter(server => server.connected).map(server => ({ name: server.name, id: server.cfg.id }));
}

export function skillDraft(skill) {
  const creator = skill.builtin && skill.name === CREATORS;
  const builder = skill.builtin && skill.name === 'skill-builder';
  const services = connections(skill);
  const recipients = services.map(s => s.name).join(', ');
  const examples = creator ? [
    'Find creators who reach customers near this business.',
    'Find people who review similar products and answer questions about price.',
  ] : builder ? [
    'Build a skill that turns a recipe into a shopping list grouped by aisle.',
    'Build a skill that compares prices and contract terms across attached tabs.',
  ] : [];
  return {
    name: skill.name,
    title: skillTitle(skill.name),
    placeholder: builder ? 'What task should the skill help with?' :
      creator ? 'Optional details, e.g. food creators in Orange County' : 'Add details or press Send to use this skill on the page',
    fallback: builder ? 'Help me build a new skill.' : '',
    notice: creator ? `Searches and public links go to ${recipients}. Credits or daily limits apply.` :
      recipients ? 'Can send data to ' + recipients + '.' : '',
    // A changed skill or connection needs a fresh selection in the library.
    current() {
      const live = skillsOn().find(s => s.name === skill.name);
      return live && live.id === skill.id && sameSkillContent(live, skill) && !missingServers(live).length &&
        JSON.stringify(connections(live)) === JSON.stringify(services);
    },
    welcome(fill) {
      return h('div', { id: 'empty', class: 'skill-welcome' },
        h('h2', { text: skillTitle(skill.name) }), h('p', { text: skillSummary(skill) }),
        examples.length > 0 && h('div', { class: 'ideas' },
          h('p', { text: 'Choose an example to edit or write your own.' }),
          examples.map(text => h('button', { type: 'button', onclick: () => fill(text) },
            icon('plus'), h('span', { text })))));
    },
  };
}
