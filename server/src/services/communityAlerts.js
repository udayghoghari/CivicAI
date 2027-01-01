const Complaint = require('../models/Complaint');
const { visibleToCommunity } = require('./nearbyReports');
const { matchingArea } = require('./subscriptions');

const descriptions = new Map([
  ['new', 'New issue reported'],
  ['newHigh', 'New high-priority issue'],
  ['high', 'Priority raised to High'],
  ['Pending', 'Issue is pending'],
  ['In Progress', 'Work started'],
  ['Resolved', 'Issue resolved'],
  ['reopened', 'Issue reopened'],
  ['escalated', 'Issue escalated'],
]);

async function communityAlerts(user) {
  if (user.role !== 'citizen') return [];
  const follows = new Map(user.following.map(entry => [String(entry.report), entry.since]));
  const areas = user.areaAlerts === 'off' ? [] : user.subscriptions;
  if (!areas.length && !follows.size) return [];

  const query = {
    ...visibleToCommunity,
    citizen: { $ne: user._id },
    'updates.communityEvent': { $in: [...descriptions.keys()] },
  };
  if (!areas.length) query._id = { $in: [...follows.keys()] };
  // Select only public fields and event codes. Free-text updates can contain private notes.
  const reports = await Complaint.find(query)
    .select('title reference city area sector updates._id updates.createdAt updates.communityEvent')
    .lean();
  const alerts = [];
  for (const report of reports) {
    const followedAt = follows.get(String(report._id));
    const area = matchingArea(areas, report);
    if (!area && !followedAt) continue;
    const published = report.updates.findLastIndex(u => ['new', 'newHigh'].includes(u.communityEvent));
    for (const event of report.updates.slice(Math.max(0, published))) {
      const type = event.communityEvent;
      if (!descriptions.has(type)) continue;
      const urgent = ['high', 'newHigh', 'escalated'].includes(type);
      const followed = followedAt && event.createdAt >= followedAt;
      const nearby = area && (!area.since || event.createdAt >= area.since) &&
        (user.areaAlerts === 'all' || urgent);
      if (!nearby && !followed) continue;
      alerts.push({
        id: event._id, complaintId: report._id, title: report.title, reference: report.reference,
        city: report.city, area: report.area, sector: report.sector,
        message: descriptions.get(type), createdAt: event.createdAt,
        community: true, followed: Boolean(followed), nearby: Boolean(nearby),
        escalation: type === 'escalated',
      });
    }
  }
  return alerts;
}

module.exports = { communityAlerts };
