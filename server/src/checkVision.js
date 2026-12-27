// Run from the project root with npm.cmd run ai:check
const { model, askLocal } = require('./services/localVision');
const sharp = require('sharp');

async function check() {
  const api = 'http://127.0.0.1:11434/api';
  const list = await fetch(api + '/tags', { redirect: 'error', signal: AbortSignal.timeout(4000) });
  if (!list.ok || !(await list.json()).models.some(item => item.name === model)) {
    throw new Error('Local Qwen weights missing. Run ollama pull ' + model);
  }
  console.log('Local model installed. Checking photo analysis with a blank test image...');
  const sample = await sharp({ create: { width: 320, height: 320, channels: 3, background: 'white' } }).png().toBuffer();
  const result = await askLocal(sample);
  console.log(result.model, result.category, result.scene);
  if (!['Unrelated photo', 'Unclear photo'].includes(result.category)) throw new Error('A blank image received a civic category. Check the model output.');
  const status = await fetch(api + '/ps', { redirect: 'error', signal: AbortSignal.timeout(4000) });
  const active = (await status.json()).models.find(item => item.name === model);
  if (active) console.log('GPU memory used by model', Math.round(active.size_vram / 1048576), 'MiB');
}

check().catch(error => {
  console.error(error.cause?.code === 'ECONNREFUSED' ? 'Open Ollama on this laptop, then retry.' : error.message);
  process.exitCode = 1;
});
