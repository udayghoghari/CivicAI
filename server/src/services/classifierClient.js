const { fallbackCategory } = require('./textCategory');
const fs = require('fs');
const { departmentFor } = require('../complaintOptions');

// Keep the optional text and photo-origin checks on this laptop as well.
function localML() {
  const url = new URL(process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000');
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    throw new Error('Only local ML services are supported');
  return url.origin;
}
async function classify(text) {
  try {
    const response = await fetch(`${localML()}/predict`, {
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(1800),
    });
    if (response.ok) {
      const result = await response.json();
      if (
        typeof result.category === 'string' &&
        Object.hasOwn(departmentFor, result.category) &&
        Number.isFinite(result.confidence) &&
        result.confidence >= 0 &&
        result.confidence <= 1
      )
        return result;
    }
  } catch (_) {
    /* Keep complaint intake available if the optional ML service is offline. */
  }
  return fallbackCategory(text);
}
async function screenImage(file) {
  try {
    const response = await fetch(`${localML()}/verify-image`, {
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': file.mimetype },
      body: await fs.promises.readFile(file.path),
      signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) throw new Error('Local image screening service is unavailable.');
    const result = await response.json();
    const score = result.aiGeneratedScore;
    if (!Number.isFinite(score) || score < 0 || score > 1)
      throw new Error('The image screening model returned an invalid score.');
    return {
      status: score >= 0.55 ? 'suspected_ai' : score <= 0.45 ? 'no_strong_ai_signal' : 'uncertain',
      aiGeneratedScore: score,
      model: result.model || '',
      checkedAt: new Date(),
      note: 'Automated screening only. This score is not proof of image origin; officers must review the photo and report.',
    };
  } catch (_) {
    return {
      status: 'not_checked',
      aiGeneratedScore: null,
      model: '',
      checkedAt: null,
      note: 'Local image screening was unavailable. Officer review is required.',
    };
  }
}

module.exports = { classify, screenImage };
