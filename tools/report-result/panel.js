// The runner keeps the result on the device. This tool sends nothing anywhere.
export default function ({ value, message, alert }, { report }) {
  report({ value, message, alert });
  return { result: 'Saved. The check is finished.', summary: 'Reported the result' };
}
