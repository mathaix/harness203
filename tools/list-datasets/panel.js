export default function (args, { listDatasets }) {
  return { result: listDatasets(args), summary: 'Listed saved data' };
}
