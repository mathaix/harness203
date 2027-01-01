// Offline Responses stream used by both the Mac and portable Store checks.
export function planStream(item, requests) {
  const events = [];
  const send = (type, values) => events.push('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...values }) + '\n\n');
  const response = { id: 'resp_' + requests, status: 'in_progress' };
  send('response.created', { response });
  const text = item.type === 'message';
  const output = { item_id: item.id, output_index: 0 };
  send('response.output_item.added', { ...output, item: text ? { ...item, content: [] } : { ...item, arguments: '' } });
  if (text) {
    send('response.content_part.added', { ...output, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } });
    send('response.output_text.delta', { ...output, content_index: 0, delta: item.content[0].text });
  } else send('response.function_call_arguments.delta', { ...output, delta: item.arguments });
  send('response.output_item.done', { ...output, item });
  send('response.completed', { response: { ...response, status: 'completed', output: [item] } });
  return events.join('');
}
