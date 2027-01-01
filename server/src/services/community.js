const { votePriorityStage } = require('./deadlines');
const sharp = require('sharp');
const { maxPixels } = require('../../../shared/photoPolicy.json');
const { Types } = require('mongoose');

function coordinates(lat, lng) {
  if (lat == null && lng == null) return null;
  if ([lat, lng].some(v => !['number','string'].includes(typeof v) || !String(v).trim() || !Number.isFinite(Number(v)))
      || Math.abs(+lat) > 85.0511 || Math.abs(+lng) > 180) return false;
  return { lat: +lat, lng: +lng };
}

function metres(a, b) {
  const rad = Math.PI / 180;
  const d = Math.sin((a.lat - b.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((a.lng - b.lng) * rad / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(d, 1)));
}

// Approximate both pins before comparing. Repeated searches should not pinpoint a citizen's exact coordinates.
function grid(point) {
  return { lat: Math.round(point.lat * 2000) / 2000, lng: Math.round(point.lng * 2000) / 2000 };
}

// Difference hash compares local brightness changes even after a resize or re-encoding.
async function photoHash(path) {
  const pixels = await sharp(path, { limitInputPixels: maxPixels }).rotate()
    .resize(9, 8, { fit: 'fill' }).removeAlpha().greyscale().raw().toBuffer();
  let bits = '';
  for (let i = 0; i < pixels.length; i++) {
    if (i % 9 !== 8) bits += pixels[i] > pixels[i+1] ? '1' : '0';
  }
  const ones = bits.split('1').length - 1;
  return ones < 6 || ones > 58 ? '' : bits;
}

const groups = [
  'pothole potholes pothol khadda khadde khada gaddha gaddhe गड्ढा गड्ढे खड्डा खड्डे खड्ड्यात',
  'footpath sidewalk pavement फुटपाथ पदपथ',
  'garbage trash waste rubbish kachra kachara कचरा कचऱ्याचा कूड़ा कचरे',
  'bin dustbin dustbins कचरापेटी कूड़ेदान',
  'water pani paani पानी पाणी',
  'leak leakage leaking burst tuti गळती गळत रिसाव',
  'pipe pipeline पाइप पाईप जलवाहिनी',
  'drain drains gutter drainage sewer sewage नाली गटार गटर नाला',
  'manhole मॅनहोल मैनहोल',
  'flood floodwater flooding waterlogging waterlogged साचले साचलं जमा',
  'streetlight streetlights streetlamp पथदिवा पथदिवे स्ट्रीटलाइट',
  'school shala स्कुल स्कूल शाळा शाळेजवळ शाळेसमोर विद्यालय',
  'market bazaar bazar बाजार बाज़ार बाजारात',
  'park garden उद्यान बाग बागेजवळ',
  'station स्टेशन स्थानक स्टेशनजवळ',
  'busstop बसस्टॉप बसस्थानक बसथांबा',
  'hospital हॉस्पिटल रुग्णालय अस्पताल',
  'gate गेट प्रवेशद्वार',
  'bridge पूल पुल',
  'temple mandir मंदिर मंदिराजवळ',
  'road roads raod rasta रस्ता रस्त्यावर सड़क सडक',
];
const aliases = new Map();
for (const group of groups) {
  const [name, ...words] = group.split(' ');
  for (const word of words) aliases.set(word.normalize(), name);
}
const generic = new Set(('a an the this that there near on in and is are not at to by of has for from please ' +
  'road street issue problem fix repair broken damaged big large bad urgent help sector area opposite next beside ' +
  'hai ahe ke ka ki pe paas pass hai है पर के पास में का की से आहे जवळ येथे समोर').split(' '));
const landmarks = new Set(['school','market','park','station','busstop','hospital','bridge','temple']);
const issueTypes = [['pothole','footpath'], ['manhole','flood'], ['leak','outage']];

function normalize(text = '') {
  return text.normalize().toLowerCase().replace(/[०-९]/g, d => String(d.charCodeAt(0) - 2406))
    .replace(/street[\s-]*lights?/g, 'streetlight').replace(/pot[\s-]*holes?/g, 'pothole')
    .replace(/bus[\s-]+stop|बस\s+(?:स्टॉप|स्थानक|थांबा)/gu, 'busstop')
    .replace(/no water|पाणी येत नाही|पानी नहीं/g, 'outage');
}

function keywords(text) {
  const tokens = normalize(text).match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  return new Set(tokens.map(word => aliases.get(word) || word)
    .filter(word => word.length > 1 && !generic.has(word) && !/^\d+$/.test(word)));
}

function gate(text) {
  return normalize(text).match(/(?:gate|गेट|प्रवेशद्वार)\s*(?:no\.?|number|क्रमांक|#)?\s*(\d+)/u)?.[1];
}

function textMatch(draft, title) {
  // Compare the citizen's own draft only against the other report's public title.
  const details = [draft.title, draft.description, draft.address].filter(Boolean).join(' ');
  const a = keywords(details);
  const b = keywords(title);
  const common = [...b].filter(word => a.has(word));
  const conflicts = group => group.some(w => a.has(w)) && group.some(w => b.has(w)) &&
    !common.some(w => group.includes(w));
  const first = gate(details), second = gate(title);
  if ((first && second && first !== second) || issueTypes.some(conflicts)) return null;
  const place = common.some(w => landmarks.has(w)) || Boolean(first && first === second);
  if (!place && conflicts([...landmarks])) return null;
  const titleWords = keywords(draft.title);
  const matches = words => {
    const hits = [...b].filter(word => words.has(word)).length;
    return hits >= 2 && hits / Math.max(1, b.size) >= 0.5;
  };
  return {
    title: matches(titleWords),
    details: matches(a),
    place,
    shared: common.some(w => !landmarks.has(w) && w !== 'gate'),
  };
}

function matchReport(draft, report) {
  const sameSector = normalize(report.sector || '') === normalize(draft.sector || '');
  const distance = draft.point && report.point?.lat != null ? metres(grid(draft.point), grid(report.point)) : null;
  if (distance != null && distance > 250) return null;
  const close = distance != null && distance <= 100;
  if (!sameSector && !close) return null;

  const text = textMatch(draft, report.title);
  if (!text) return null;
  const photo = Boolean(draft.hash && report.photoHash &&
    draft.hash.split('').filter((v,i) => report.photoHash[i] !== v).length <= 6);
  const similar = text.details && text.shared;
  if (!photo && !similar && !(close && text.shared)) return null;

  const reasons = [];
  if (similar) reasons.push(text.title ? 'Similar title' : 'Matching details');
  if (close) reasons.push('Nearby pin');
  if (photo) reasons.push('Similar photo');
  if (text.place && !text.title) reasons.push('Same landmark');

  // A landmark or sector alone is too weak to interrupt submission.
  const strong = (photo && (close || similar)) || (close && similar && text.place);
  const rank = (strong ? 10 : 0) + (photo ? 4 : 0) + (close ? 2 : 0) +
    (similar ? 2 : 0) + (text.place ? 1 : 0);
  return { reasons, rank, strong };
}

function communityItem(c, userId) {
  return {
    ...(c.anonymousAlias ? { anonymousAlias: c.anonymousAlias } : {
      ...(c.publicName && { publicName: c.publicName }),
      ...(c.publicLocality && { publicLocality: c.publicLocality })
    }),
    id: c.id, reference: c.reference, title: c.title, category: c.category, city: c.city, area: c.area, sector: c.sector,
    priority: c.priority, status: c.status, count: c.supporters.length,
    mine: c.citizen.equals(userId), supported: c.supporters.some(id => id.equals(userId))
  };
}

// Publish the centre of a roughly 200 m grid cell, never the stored GPS object.
function communityMapItem(report, userId, now = Date.now()) {
  const item = communityItem(report, userId);
  if (report.status === 'Resolved') {
    // Older repairs recorded the evidence check, but no separate resolution date.
    // updatedAt also changes on confirmation or notes and must not restart the clock.
    const resolved = report.resolvedAt ?? report.repairReview?.checkedAt ?? report.createdAt;
    const expires = new Date(resolved).getTime() + 24 * 60 * 60 * 1000;
    if (!Number.isFinite(expires) || expires <= now) return null;
    item.mapExpiresAt = expires;
  }
  const { lat, lng } = report.point || {};
  const centre = n => (Math.floor(n * 500) * 2 + 1) / 1000;
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    item.approximatePoint = { lat: centre(lat), lng: centre(lng) };
  }
  item.escalated = Boolean(report.escalatedAt && report.status !== 'Resolved');
  return item;
}

// The filter excludes prior voters. MongoDB applies both stages in one atomic update.
function addSupport(userId) {
  return [
    { $set: {
      supporters: { $concatArrays: [{ $ifNull: ['$supporters', []] }, [userId]] },
      updates: { $concatArrays: [{ $ifNull: ['$updates', []] }, [{
        _id: new Types.ObjectId(), createdAt: new Date(), message: 'A citizen supported this issue.',
        communityEvent: { $cond: [{ $and: [
          { $eq: [{ $size: { $ifNull: ['$supporters', []] } }, 2] },
          { $ne: ['$priority', 'High'] },
        ] }, 'high', null] },
      }]] },
      __v: { $add: [{ $ifNull: ['$__v', 0] }, 1] }
    } },
    votePriorityStage(),
  ];
}

module.exports = { coordinates, photoHash, matchReport, communityItem, communityMapItem, addSupport };
