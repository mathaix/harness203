// The editor draws the question. The words that come back are the user's own.
export default async function ({ question, choices }, { ask }) {
  return { result: 'The user answered: ' + await ask({ question, choices }), summary: 'Asked you a question' };
}
