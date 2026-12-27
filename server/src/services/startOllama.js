const { existsSync } = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { model } = require('./localVision');

function executable() {
  if (process.platform === 'win32') {
    for (const root of [process.env.LOCALAPPDATA, process.env.ProgramFiles].filter(Boolean)) {
      const file = path.join(root, root === process.env.LOCALAPPDATA ? 'Programs' : '', 'Ollama', 'ollama.exe');
      if (existsSync(file)) return file;
    }
  }
  return 'ollama';
}

// A separate port lets tests exercise a real cold start without stopping a user's Ollama.
async function ensureOllama(port = 11434) {
  const host = '127.0.0.1:' + port;
  async function models(starting = false) {
    try {
      const response = await fetch('http://' + host + '/api/tags', {
        redirect: 'error', signal: AbortSignal.timeout(starting ? 3000 : 8000)
      });
      if (!response.ok) throw new Error('Ollama model check failed on ' + host);
      const result = await response.json();
      if (!Array.isArray(result.models)) throw new Error('Unexpected response on ' + host);
      return result.models;
    } catch (error) {
      if (error.cause?.code === 'ECONNREFUSED') return null;
      // Ollama can bind its port before GPU discovery finishes.
      if (starting && (error.name === 'TimeoutError' || error.cause?.code === 'ECONNRESET')) return null;
      throw error;
    }
  }

  let list = await models();
  let child;
  if (!list) {
    console.log('Starting local Ollama in the background...');
    child = spawn(executable(), ['serve'], {
      env: { ...process.env, OLLAMA_HOST: host, OLLAMA_NO_CLOUD: '1' },
      windowsHide: true, stdio: 'ignore'
    });
    // Only manage the server this CivicAI process started.
    const stop = () => { if (child.pid && child.exitCode === null && !child.killed) child.kill(); };
    process.once('exit', stop);
    child.once('close', () => process.off('exit', stop));
    let launchError;
    child.once('error', error => { launchError = error; });
    const deadline = Date.now() + 20000;
    try {
      while (!list && Date.now() < deadline) {
        await delay(400);
        if (launchError) throw launchError;
        list = await models(true);
        if (!list && child.exitCode !== null) break;
      }
      if (!list) throw new Error('Ollama did not start on ' + host);
    } catch (error) {
      stop();
      throw error;
    }
  } else {
    console.log('Using the existing local Ollama server.');
  }
  if (list.some(item => item.name === model)) console.log('Local vision model ready:', model);
  else console.warn('Qwen is missing. Run ollama pull ' + model + ' to enable local photo analysis.');
  return child;
}

module.exports = { ensureOllama };
