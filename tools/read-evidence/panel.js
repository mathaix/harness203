export default function (args, { readEvidence }) {
  return { result: readEvidence(args), summary: 'Read saved data' };
}
