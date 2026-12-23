// Only prepare the data. The runner owns the destination and can still be stopped.
export default function ({ data }, { prepare }) {
  if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('Provide a JSON object.');
  prepare(data);
  return { result: 'Prepared. Do not call again or claim delivery.', summary: 'Prepared data' };
}
