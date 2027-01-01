const User = require('../models/User');
const { subscriptionsForSave } = require('./subscriptions');

function exact(text) {
  const literal = text.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&').replace(/ +/g, '\\s+');
  return new RegExp('^\\s*' + literal + '\\s*$', 'i');
}

function sectorPattern(value) {
  const number = /^Sector (\d+[A-Z]?)$/.exec(value);
  if (!number) return exact(value);
  const digits = number[1].replace(/\d/g, d => '[' + d + '०१२३४५६७८९'[d] + ']');
  return new RegExp('^\\s*(?:(?:sector|sec\\.?|सेक्टर)[\\s-]*)?[0०]*' + digits + '\\s*$', 'i');
}

// Use the same literal matches in database queries and assignment decisions.
function regions(officer) {
  return (officer.jurisdiction || []).map(({ city, area, sectors }) => ({
    city: exact(city), area: exact(area),
    ...(sectors.length && { sector: { $in: sectors.map(sectorPattern) } }),
  }));
}

function officerScope(officer) {
  const areas = regions(officer);
  const query = { department: officer.department, manualReviewRequired: { $ne: true } };
  // Search and evidence queries add their own top-level $or.
  if (areas.length) query.$and = [{ $or: areas }];
  return query;
}

function rank(officer, report) {
  const areas = regions(officer);
  if (!areas.length) return 1;
  const region = areas.find(row => row.city.test(report.city || '') && row.area.test(report.area || '') &&
    (!row.sector || row.sector.$in.some(pattern => pattern.test(report.sector || ''))));
  return region ? (region.sector ? 3 : 2) : 0;
}

function canWork(officer, report) {
  return !report.manualReviewRequired && officer.department === report.department && rank(officer, report) > 0;
}

async function candidates(report, department) {
  const officers = await User.find({ role: 'staff', ...(department && { department }) })
    .select('name department jurisdiction').lean();
  return officers.map(person => ({
    _id: person._id, name: person.name, department: person.department, rank: rank(person, report),
  })).filter(person => person.rank).sort((a, b) => b.rank - a.rank);
}

async function automaticOwner(report, department) {
  const [first, second] = await candidates(report, department);
  return first && first.rank !== second?.rank ? first._id : null;
}

function parseCoverage(body) {
  const rows = subscriptionsForSave(body?.jurisdiction);
  if (!rows || typeof body.departmentWide !== 'boolean' || body.departmentWide !== (rows.length === 0)) return null;
  return rows;
}

module.exports = { officerScope, canWork, candidates, automaticOwner, parseCoverage };
