const { model: visionModel } = require('./localChat');

// Only the submit endpoint makes the routing decision. Preview results are advisory.
function reviewReasons(category, prediction, imageCategory, screening) {
  const reasons = [];
  const context = prediction.textReview;
  const reason = {
    no_issue: 'No active issue described',
    private: 'Possible private or household issue',
    multiple: 'Multiple issues described',
    unclear: 'More detail needed',
    offline: 'Local text analysis unavailable'
  }[context?.state];
  if (reason) reasons.push(reason);
  else if (category === 'Other') reasons.push('The issue needs a department decision');
  if (category !== prediction.category) reasons.push('Selected category differs from the description');
  if (prediction.fallback) reasons.push('Text classifier unavailable');
  else if (context?.disagreement) reasons.push('Text models suggest different categories');
  else if (!reason && (prediction.ambiguous || !Number.isFinite(prediction.confidence) || prediction.confidence < 0.45))
    reasons.push('AI could not confidently identify the issue from the report details');
  if (imageCategory?.fallback) reasons.push('Local vision model unavailable');
  const clear = imageCategory?.model === visionModel ? imageCategory.evidence === 'clear'
    : Number.isFinite(imageCategory?.confidence) && imageCategory.confidence >= 0.4;
  if (imageCategory?.category === 'Unrelated photo')
    reasons.push('The photo may not show a civic issue');
  else if (!imageCategory?.category || imageCategory.category === 'Unclear photo' ||
           !clear)
    reasons.push('Photo classification unavailable or unclear');
  else if (imageCategory.category !== prediction.category || imageCategory.category !== category)
    reasons.push('The AI photo category does not match the report category suggestion or selected category');
  if (screening?.status !== 'no_strong_ai_signal')
    reasons.push('Photo origin needs human review');
  return reasons;
}

module.exports = { reviewReasons };

