export default function (args, { compareData }) {
  return { result: compareData(args), summary: 'Compared saved rows' };
}
