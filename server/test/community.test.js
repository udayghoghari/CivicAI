const test = require('node:test');
const assert = require('node:assert/strict');
const { coordinates, matchReport, communityItem } = require('../src/services/community');
const { reviewReasons } = require('../src/services/review');
const { interpret } = require('../src/services/imageCategory');
const { parseResult, askLocal } = require('../src/services/localVision');
const sharp = require('sharp');
const { draftFromPhoto } = require('../src/services/photoDraft');

test('drafting skips unclear and fallback photos and tolerates model errors', async t => {
  const photo = { model: 'qwen3-vl:8b-instruct', category: 'Waste', subject: 'public_scene',
    scene: 'An overflowing garbage bin.', evidence: 'clear' };
  const mock = t.mock.method(global, 'fetch', async () => { throw new Error('offline'); });
  for (const changes of [{ fallback: true }, { evidence: 'uncertain' }, { scene: '' },
    { subject: 'personal_or_indoor' }, { category: 'Unrelated photo' }]) {
    assert.equal(await draftFromPhoto({ ...photo, ...changes }, 'en'), null);
  }
  assert.equal(mock.mock.callCount(), 0);
  assert.equal(await draftFromPhoto(photo, 'en'), null);
  assert.equal(mock.mock.callCount(), 1);
});

test('Qwen uses the fixed local model, strips metadata and requests a structured description', async t => {
  const file = await sharp({ create: { width: 1200, height: 800, channels: 3, background: 'white' } })
    .withMetadata().jpeg().toBuffer();
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.equal(body.model, 'qwen3-vl:8b-instruct');
    assert.equal(body.stream, false);
    assert.match(body.messages[1].content, /Marathi/);
    const metadata = await sharp(Buffer.from(body.messages[1].images[0], 'base64')).metadata();
    assert.equal(metadata.width, 960);
    assert.equal(metadata.exif, undefined);
    const content = JSON.stringify({ subject: 'personal_or_indoor', defect: 'no_public_problem', scene: 'पांढरी फरशी', evidence: 'clear' });
    return Response.json({ model: body.model, done: true, message: { content } });
  });
  const result = await askLocal(file, 'mr');
  assert.equal(result.scene, 'पांढरी फरशी');
  assert.equal(result.category, 'Unrelated photo');
  assert.equal(result.confidence, null);
});

test('Qwen cannot route weak, invalid, conflicting or fallback results automatically', () => {
  const issue = { subject: 'public_scene', defect: 'damaged_road_or_pavement', evidence: 'clear', scene: 'A pothole' };
  const parse = changes => parseResult(JSON.stringify({ ...issue, ...changes }));
  const review = image => reviewReasons('Roads', { category: 'Roads', confidence: 0.9 }, image, { status: 'no_strong_ai_signal' });
  assert.deepEqual(review(parse({})), []);
  for (const subject of ['screen_or_document', 'personal_or_indoor', 'other_subject']) {
    const result = parse({ subject });
    assert.equal(result.category, 'Unrelated photo');
    assert.ok(review(result).length);
  }
  assert.equal(parse({ subject: 'indistinct' }).category, 'Unclear photo');
  assert.equal(parse({ subject: 'indistinct', scene: 'no_public_problem' }).scene, '');
  assert.throws(() => parse({ subject: 'unknown' }));
  assert.ok(review(parse({ evidence: 'uncertain' })).length);
  assert.ok(review(parse({ defect: 'discarded_garbage' })).length);
  assert.ok(review(parse({ defect: 'no_public_problem' })).length);
  assert.equal(parse({ defect: 'insufficient_detail' }).category, 'Unclear photo');
  assert.equal(parse({ defect: 'other_public_damage', evidence: 'uncertain' }).category, 'Unclear photo');
  assert.ok(review({ category: 'Roads', confidence: 0.99, fallback: true }).length);
  assert.throws(() => parse({ defect: 'nope' }));
  assert.throws(() => parse({ defect: undefined, category: 'Roads' }));
  assert.throws(() => parse({ scene: '' }));
  assert.throws(() => parseResult('not JSON'));
});

test('floor scenes stay separate from the written claim and go to admin', () => {
  const floor = interpret({ 'Indoor tiled floor': 26, 'Indoor surface': 22, Roads: 18, Waste: 14 });
  assert.equal(floor.category, 'Unrelated photo');
  assert.equal(floor.scene, 'Indoor tiled floor');
  const text = { category: 'Roads', confidence: 0.95 };
  const origin = { status: 'no_strong_ai_signal' };
  assert.deepEqual(reviewReasons('Roads', text, floor, origin), ['The photo may not show a civic issue']);
  for (const scores of [
    { Roads: 17, Waste: 13, 'Indoor surface': 10 },
    { Roads: 23, Drainage: 22.6, 'Indoor surface': 15 },
    { Roads: 23, 'Indoor tiled floor': 23.5 },
    { Roads: 15, Unclear: 26 }
  ]) {
    const result = interpret(scores);
    assert.equal(result.category, 'Unclear photo');
    assert.equal(result.confidence, null);
    assert.deepEqual(reviewReasons('Roads', text, result, origin), ['Photo classification unavailable or unclear']);
  }
  assert.equal(interpret({ Roads: 29, Drainage: 25, 'Indoor surface': 12 }).category, 'Roads');
});

const point = { lat: 19.04, lng: 73.07 };
const draft = { sector: 'Sector 8', title: 'Pothole near school', point, hash: '01'.repeat(32) };
const report = { sector: 'Sector 8', title: 'शाळेजवळ खड्डा आहे', point, photoHash: draft.hash };

test('pins are optional but partial and invalid coordinates fail', () => {
  assert.equal(coordinates(), null);
  assert.deepEqual(coordinates('19.04', '73.07'), point);
  for (const args of [[0], ['', '0'], ['Infinity', 0], [0, -181], [90, 0], [false, false]])
    assert.equal(coordinates(...args), false);
});

test('a cross-language title, nearby pin and similar photo strengthen the match', () => {
  const match = matchReport(draft, { ...report, photoHash: '11' + report.photoHash.slice(2) });
  assert.deepEqual(match.reasons, ['Similar title', 'Nearby pin', 'Similar photo']);
  assert.equal(matchReport(draft, { sector: 'Sector 8', title: 'Broken footpath' }), null);
  assert.equal(match.strong, true);
  const basic = matchReport(draft, { ...report, point: null, photoHash: '' });
  assert.equal(basic.strong, false);
  assert.ok(match.rank > basic.rank);
});

test('mixed-language details and landmarks match without exposing private text', () => {
  const resident = { ...draft, title: 'Road issue', description: 'bus stop ke paas khadda hai', hash: '' };
  const existing = { ...report, title: 'बस थांबा जवळ खड्डा' };
  const found = matchReport(resident, existing);
  assert.equal(found.strong, true);
  assert.ok(found.reasons.includes('Matching details'));
  assert.equal(matchReport(resident, { ...existing, title: 'Pothole near market' }), null);
  assert.equal(matchReport({ ...draft, address: 'Gate २' }, { ...report, title: 'Pothole at gate 3' }), null);
  assert.equal(matchReport({ ...draft, hash: '' }, { ...report, title: 'School gate needs painting' }), null);
  assert.equal(matchReport({ ...draft, title: 'Broken road', hash: '' }, { ...report, title: 'Broken road' }), null);
});

test('nearby issues can cross a sector boundary but distant copies are excluded', () => {
  const other = { ...report, sector: 'Sector 9' };
  assert.ok(matchReport(draft, other));
  assert.equal(matchReport(draft, { ...other, point: null }), null);
  assert.equal(matchReport(draft, { ...report, point: { ...point, lat: point.lat + 0.01 } }), null);
});

test('community summaries hide personal details, photos, fingerprints and exact pins', () => {
  const id = { equals: value => value === 'me' };
  const result = communityItem({ ...report, citizen: id, supporters: [id], address: 'private', imageUrl: 'private' }, 'me');
  assert.equal(result.count, 1);
  assert.equal(result.supported, true);
  for (const key of ['citizen', 'supporters', 'address', 'point', 'imageUrl', 'photoHash'])
    assert.ok(!(key in result));
});

test('only clear, consistent evidence can bypass admin review', () => {
  const text = { category: 'Roads', confidence: 0.8 };
  const photo = { category: 'Roads', confidence: 0.7 };
  const origin = { status: 'no_strong_ai_signal' };
  assert.deepEqual(reviewReasons('Roads', text, photo, origin), []);
  for (const args of [
    ['Waste', text, photo, origin],
    ['Roads', text, { ...photo, category: 'Waste' }, origin],
    ['Roads', { ...text, ambiguous: true }, photo, origin],
    ['Roads', { ...text, fallback: true }, photo, origin],
    ['Roads', text, null, origin],
    ['Roads', text, { ...photo, confidence: 0.39 }, origin],
    ['Roads', text, photo, { status: 'uncertain' }],
    ['Roads', text, photo, { status: 'suspected_ai' }],
    ['Roads', text, photo, { status: 'not_checked' }]
  ]) assert.ok(reviewReasons(...args).length > 0);
});
