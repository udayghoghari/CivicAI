// Both tasks use the installed Instruct model. Never accept an endpoint or model from a client.
const model = 'qwen3-vl:8b-instruct';
async function chat(format, messages, signal) {
  const timeout = AbortSignal.timeout(150000);
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, stream: false, format, keep_alive: '5m',
      options: { temperature: 0, num_ctx: 4096, num_predict: 220 }, messages
    })
  });
  if (!response.ok) throw new Error('Ollama HTTP ' + response.status);
  const result = await response.json();
  if (result.model !== model || result.done !== true || result.done_reason === 'length' ||
      typeof result.message?.content !== 'string') throw new Error('Incomplete local model result');
  return result.message.content;
}
module.exports = { chat, model };
