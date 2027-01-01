const Complaint = require('../models/Complaint');
const { matchReport, communityItem } = require('./community');

const visibleToCommunity = { shareTitle: true, manualReviewRequired: { $ne: true } };
const shareable = { ...visibleToCommunity, status: { $ne: 'Resolved' } };
const publicFields = 'reference anonymousAlias publicName publicLocality title category city area sector priority status citizen supporters';

async function findMatches(draft, userId) {
  const candidates = await Complaint.find({
    ...shareable,
    city: draft.city.trim(),
    area: draft.area.trim(),
    category: draft.category,
  })
    .collation({ locale: 'en', strength: 2 })
    .sort({ createdAt: -1 })
    .select(publicFields + ' point +photoHash');
  return candidates
    .map(c => {
      const match = matchReport(draft, c);
      return match && { ...communityItem(c, userId), ...match };
    })
    .filter(Boolean)
    .sort((a, b) => b.rank - a.rank || b.count - a.count)
    .slice(0, 5);
}

module.exports = { visibleToCommunity, findMatches, shareable, publicFields };
