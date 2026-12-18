export default function (args, { searchEvidence }) {
  return { result: searchEvidence(args), summary: 'Checked research in this chat' };
}
