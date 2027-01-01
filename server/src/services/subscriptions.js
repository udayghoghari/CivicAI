function clean(value) {
  if (typeof value !== 'string') return '';
  const text = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  return text.length <= 100 ? text : '';
}

const key = value => clean(value).toLowerCase();

function sectorName(value) {
  const text = clean(value);
  const digits = text.replace(/[०-९]/g, digit => String(digit.charCodeAt(0) - 2406));
  const number = digits.match(/^(?:(?:sector|sec\.?|सेक्टर)[ -]*)?0*(\d+[a-z]?)$/i);
  return number ? 'Sector ' + number[1].toUpperCase() : text;
}

// An empty sector list follows the whole area, including issues without a sector.
function subscriptionsForSave(input) {
  if (!Array.isArray(input)) return null;
  const subscriptions = [];
  const seen = new Set();
  for (const row of input) {
    const city = clean(row?.city);
    const area = clean(row?.area);
    if (!city || !area || !Array.isArray(row.sectors)) return null;
    const pair = JSON.stringify([key(city), key(area)]);
    if (seen.has(pair)) return null;
    seen.add(pair);
    const sectors = new Map();
    for (const value of row.sectors) {
      const sector = sectorName(value);
      if (!sector || sector.length > 100 || sector.includes(',')) return null;
      sectors.set(key(sector), sector);
    }
    subscriptions.push({ city, area, sectors: [...sectors.values()] });
  }
  return subscriptions;
}

function matchingArea(subscriptions, report) {
  return subscriptions.find(sub =>
    key(sub.city) === key(report.city) && key(sub.area) === key(report.area) &&
    (!sub.sectors.length || sub.sectors.some(value => key(value) === key(sectorName(report.sector))))
  );
}

function followsIssue(subscriptions, report) {
  return Boolean(matchingArea(subscriptions, report));
}

function datedSubscriptions(rows, previous, reset) {
  return rows.map(row => {
    const old = previous.find(item => key(item.city) === key(row.city) && key(item.area) === key(row.area));
    const unchanged = old && old.sectors.length === row.sectors.length &&
      row.sectors.every(sector => old.sectors.includes(sector));
    return { ...row, since: !reset && unchanged ? old.since : new Date() };
  });
}

module.exports = { subscriptionsForSave, followsIssue, matchingArea, datedSubscriptions };
