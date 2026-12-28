import { categories } from './complaintOptions';

export function scorePercent(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1 ? Math.round(value * 100) : null;
}

export function photoFinding(photo) {
  if (!photo?.category) return 'unavailable';
  if (photo.category === 'Unrelated photo') return 'unrelated';
  if (!categories.includes(photo.category)) return 'unclear';
  if (photo.evidence) return photo.evidence === 'clear' ? 'clear' : 'unclear';
  return scorePercent(photo.confidence) !== null && photo.confidence >= 0.4 ? 'clear' : 'unclear';
}

// Preview only. The server decides whether the resident needs to choose manual review.
export function compareCategories(selected, prediction, photo) {
  const text = prediction?.predictedCategory || prediction?.category;
  const visual = photoFinding(photo) === 'clear' && !photo.fallback ? photo.category : null;
  const choice = selected === 'AI' ? text : selected;
  const candidates = [...new Set([text, visual])].filter(c => categories.includes(c));
  const alternatives = candidates.filter(c => c !== choice && c !== 'Other');
  const review = prediction?.textReview;
  const reliable = scorePercent(prediction?.confidence) !== null && prediction.confidence >= 0.45 &&
    !prediction.fallback && !prediction.ambiguous && !review?.disagreement &&
    (!review?.state || review.state === 'issue') && text !== 'Other';
  const conflict = new Set([choice, ...candidates].filter(c => categories.includes(c))).size > 1;
  return {
    visual, text, choice, alternatives, conflict,
    match: !conflict && reliable && visual === text,
  };
}
