export default function (args, { findSimilar }) {
  return { result: findSimilar(args), summary: 'Checked for similar passages' };
}
