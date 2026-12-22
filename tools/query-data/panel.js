export default function (args, { queryData }) {
  return { result: queryData(args), summary: 'Checked saved rows' };
}
