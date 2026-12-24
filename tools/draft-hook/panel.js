// The panel validates this data and supplies the actual document and skill catalog.
export default function ({ origin, path, event, source, action, skills, tool, css, name, instructions, page, every, at, days }, { draft }) {
  return { result: 'Draft ready for review. Nothing has been enabled.', summary: 'Prepared a draft',
    hookDraft: draft({ origin, path, event, source, action, skills, tool, css, name, instructions, page, every, at, days }) };
}
