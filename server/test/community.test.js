const test = require('node:test');
const assert = require('node:assert/strict');
const { coordinates, matchReport, communityItem } = require('../src/services/community');
const { reviewReasons } = require('../src/services/review');
const { interpret } = require('../src/services/imageCategory');
const { parseResult, askLocal, secondOpinion } = require('../src/services/localVision');
const sharp = require('sharp');
const { draftFromPhoto } = require('../src/services/photoDraft');
const { interpretRepair, compareRepair, samePhoto } = require('../src/services/repairReview');
const { inspectFixture, candidate } = require('../src/services/fixtureReview');

test('public fixture inspection needs matching visible damage and retains department review', async () => {
  const primary = { subject: 'public_scene', category: 'Unclear photo', evidence: 'uncertain',
    scene: 'A park bench beside a paved path.', model: 'qwen3-vl:8b-instruct', confidence: null };
  const check = { object: 'bench', condition: 'broken', evidence: 'clear',
    observation: 'The bench has a snapped wooden slat.' };
  const run = changes => inspectFixture(primary, 'photo', 'English', async (_, messages) => {
    assert.deepEqual(messages[1].images, ['photo']);
    assert.ok(!messages[1].content.includes(primary.scene));
    return JSON.stringify({ ...check, ...changes });
  });
  const result = await run({});
  assert.equal(result.category, 'Other');
  assert.equal(result.scene, check.observation);
  assert.equal(result.evidence, 'clear');
  assert.ok(reviewReasons('Other', { category: 'Other', confidence: 0.95 }, result,
    { status: 'no_strong_ai_signal' }).includes('The issue needs a department decision'));
  for (const change of [{ condition: 'intact' }, { condition: 'uncertain' }, { object: 'signal' },
    { evidence: 'uncertain' }, { observation: ' ' }, { observation: 'The bench is not broken.' },
    { observation: 'A bench in the park.' }]) assert.equal(await run(change), primary);
  assert.equal(await inspectFixture(primary, 'photo', 'English', async () => 'invalid'), primary);
  assert.equal(await inspectFixture(primary, 'photo', 'English', async () => { throw Error('offline'); }), primary);
});

test('fixture checks skip private photos and known categories across languages', () => {
  const base = { subject: 'public_scene', category: 'Unclear photo', scene: 'A traffic signal' };
  for (const [scene, expected] of [['A pedestrian crossing light', 'signal'], ['बेंच तुटली आहे', 'bench'],
    ['बस स्टॉप का शेड', 'shelter'], ['झूला', 'playground'], ['A loose handrail', 'railing']])
    assert.equal(candidate({ ...base, scene }), expected);
  for (const change of [{ subject: 'personal_or_indoor' }, { subject: 'screen_or_document' },
    { subject: 'indistinct' }, { category: 'Roads' }, { scene: 'A traffic jam beside a lamp post' }])
    assert.equal(candidate({ ...base, ...change }), undefined);
});

test('a second look requires visible damage for each public object', async () => {
  const examples = [
    ['signal', 'A pedestrian crossing light', 'A detached signal box hangs from the pole.', 'English'],
    ['bench', 'एक लाकडी बाक आहे', 'बाकाचा एक पाय तुटला आहे.', 'Marathi'],
    ['shelter', 'बस स्टॉप', 'बस स्टॉप का शीशा टूट गया है।', 'Hindi'],
    ['playground', 'A playground', 'The slide has a cracked side panel.', 'English'],
    ['railing', 'A handrail', 'The handrail is detached from its support.', 'English'],
  ];
  for (const [object, scene, observation, language] of examples) {
    const primary = { subject: 'public_scene', category: 'Unclear photo', scene };
    const result = await inspectFixture(primary, 'image', language, async (_, messages) => {
      assert.ok(messages[1].content.includes(language));
      return JSON.stringify({ object, observation, condition: 'broken', evidence: 'clear' });
    });
    assert.equal(result.category, 'Other');
    assert.equal(result.scene, observation);
  }
});

test('small compression changes and real localized changes are treated differently', async () => {
  const gradient = Buffer.from(Array.from({ length: 96 * 96 }, (_, i) => (i % 96) * 2));
  const make = data => sharp(data, { raw: { width: 96, height: 96, channels: 1 } }).png().toBuffer();
  const original = await make(gradient);
  const compressed = await sharp(original).resize(192).jpeg({ quality: 74 }).toBuffer();
  assert.ok(await samePhoto(original, compressed));
  for (let y = 16; y < 24; y++) gradient.fill(58, y * 96 + 16, y * 96 + 24);
  assert.equal(await samePhoto(original, await make(gradient)), false);
});

test('a reversed or ambiguous repair needs staff verification', async t => {
  const frame = background => sharp({ create: { width: 24, height: 24, channels: 3, background } }).png().toBuffer();
  const photos = await Promise.all([frame('green'), frame('blue')]);
  let worse;
  t.mock.method(global, 'fetch', async (_url, options) => {
    const { format, model } = JSON.parse(options.body);
    const result = format.properties.worse ? { first: 'A', second: 'B', worse }
      : { afterFrame: 'site_photo', site: 'same', beforeDamage: 'visible', change: 'fixed',
        landmarks: 'Same crossing', observation: 'Filled pothole' };
    return Response.json({ model, done: true, message: { content: JSON.stringify(result) } });
  });
  for (worse of ['first', 'second', 'similar', 'unclear']) {
    assert.equal((await compareRepair(...photos, 'Roads')).result, worse === 'first' ? 'fixed' : 'uncertain');
  }
});

test('second opinions on ambiguous public scenes stay advisory', async () => {
  const primary = { subject: 'public_scene', category: 'Unrelated photo', evidence: 'clear' };
  const photo = await secondOpinion(primary, null, async () => ({ category: 'Streetlights' }));
  assert.equal(photo.secondaryCategory, 'Streetlights');
  assert.equal(photo.category, 'Unclear photo');
  const text = { category: 'Streetlights', confidence: 0.95 };
  assert.ok(reviewReasons(text.category, text, photo, { status: 'no_strong_ai_signal' }).length);
  for (const change of [{ subject: 'screen_or_document' }, { subject: 'personal_or_indoor' },
    { category: 'Water' }]) {
    const input = { ...primary, ...change };
    assert.equal(await secondOpinion(input, null, () => assert.fail('Unexpected second opinion')), input);
  }
});

test('ordinary bins and lights can prompt review without suggesting a different department', async () => {
  const { fixtureConflict } = require('../src/services/imageCategory');
  for (const category of ['Waste', 'Streetlights']) {
    const primary = { subject: 'public_scene', category, evidence: 'clear' };
    for (const [score, warn] of [[28, true], [27, false], [21, false]]) {
      const result = await secondOpinion(primary, null, async (_, options) => {
        assert.equal(options.checkFixture, true);
        return { conflict: fixtureConflict({ 'Public fixtures': score, [category]: 27 }) };
      });
      assert.equal(result.category, warn ? 'Unclear photo' : category);
      assert.equal(result.evidence, warn ? 'uncertain' : 'clear');
      assert.equal(result.secondaryCategory, undefined);
    }
    assert.equal(await secondOpinion(primary, null, async () => null), primary);
  }
});

test('a possible open drain cannot be routed as a confirmed pothole', async () => {
  const road = { subject: 'public_scene', category: 'Roads', evidence: 'clear',
    scene: 'A hole in the road', model: 'qwen3-vl:8b-instruct', confidence: null };
  const result = await secondOpinion(road, null, async () => ({ category: 'Drainage' }));
  assert.equal(result.category, 'Unclear photo');
  assert.equal(result.evidence, 'uncertain');
  assert.equal(result.secondaryCategory, 'Drainage');
  assert.equal(result.scene, road.scene);
  for (const category of ['Roads', 'Drainage']) {
    const text = { category, confidence: 0.95 };
    assert.ok(reviewReasons(category, text, result, { status: 'no_strong_ai_signal' }).length);
  }
  for (const alternative of [null, { category: 'Roads' }, { category: 'Waste' }, { category: 'Unclear photo' }])
    assert.equal(await secondOpinion(road, null, async () => alternative), road);
});

test('real road photos distinguish a missing cover from a water-filled pothole', async t => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const { cleanPhoto } = require('../src/services/photos');
  const root = path.resolve(__dirname, '../../ml/photo-samples/urban');
  const read = async name => (await cleanPhoto(await fs.readFile(path.join(root, name)))).data;
  let hole, drain;
  try {
    hole = await read('pothole/6.jpg');
    drain = await read('open_manhole/1130.jpg');
  } catch (error) {
    if (error.code === 'ENOENT') return t.skip('Local urban samples are optional');
    throw error;
  }
  // Hold Qwen's prediction constant and exercise the real MobileCLIP and road classifier.
  const road = { subject: 'public_scene', category: 'Roads', evidence: 'clear' };
  assert.equal(await secondOpinion(road, hole), road);
  const warning = await secondOpinion(road, drain);
  assert.equal(warning.category, 'Unclear photo');
  assert.equal(warning.secondaryCategory, 'Drainage');
  assert.equal(warning.evidence, 'uncertain');
});

test('an embedded photo or personal item cannot substantiate a repair', () => {
  const response = afterFrame => JSON.stringify({ afterFrame, site: 'same', change: 'fixed' });
  for (const type of ['screen_or_document', 'unrelated'])
    assert.equal(interpretRepair(response(type)), 'different_site');
  assert.equal(interpretRepair(response('unclear')), 'uncertain');
  assert.equal(interpretRepair(response('site_photo')), 'uncertain');
  const proof = { afterFrame: 'site_photo', site: 'same', change: 'fixed', beforeDamage: 'visible',
    landmarks: 'Same path and gate', observation: 'The hole has been filled.' };
  assert.equal(interpretRepair(JSON.stringify(proof)), 'fixed');
  for (const change of [{ landmarks: 'None' }, { beforeDamage: 'absent' }, { observation: '' }])
    assert.equal(interpretRepair(JSON.stringify({ ...proof, ...change })), 'uncertain');
  assert.throws(() => interpretRepair(response(undefined)));
});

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
  const labelOnly = parse({ scene: 'damaged_road_or_pavement' });
  assert.equal(labelOnly.category, 'Unclear photo');
  assert.ok(review(labelOnly).length);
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

test('traffic control and street lighting are separate types of equipment', () => {
  const read = scene => parseResult(JSON.stringify({ subject: 'public_scene',
    defect: 'damaged_street_lighting', evidence: 'clear', scene }));
  for (const scene of ['A detached traffic light', 'ट्रैफिक सिग्नल गिर गया', 'वाहतूक सिग्नल तुटला'])
    assert.equal(read(scene).category, 'Unclear photo');
  assert.equal(read('Broken street lamp beside a traffic signal').category, 'Streetlights');
});

test('conflicting captions stay advisory and cannot override a screenshot or private photo', async () => {
  const noModel = () => assert.fail('Unexpected classifier call');
  for (const [scene, category] of [
    ['A pedestrian crossing light is hanging off a pole', 'Other'],
    ['A fallen traffic signal lies on the grass', 'Other'],
    ['A stream of water shoots up from a ground-level source', 'Water'],
    ['वाहतूक सिग्नल तुटला आहे', 'Other'],
    ['जमीन से पानी का फव्वारा निकल रहा है', 'Water'],
  ]) {
    const primary = { scene, subject: 'other_subject', category: 'Unrelated photo', evidence: 'clear' };
    const result = await secondOpinion(primary, null, noModel);
    assert.equal(result.category, 'Unclear photo');
    assert.equal(result.secondaryCategory, category);
    assert.equal(result.evidence, 'uncertain');
    for (const subject of ['screen_or_document', 'personal_or_indoor']) {
      const input = { ...primary, subject };
      assert.equal(await secondOpinion(input, null, noModel), input);
    }
  }
});

test('standing water alone cannot suggest a road defect', async () => {
  const read = scene => secondOpinion({ subject: 'public_scene', category: 'Unclear photo',
    evidence: 'uncertain', scene }, null, async () => ({ category: 'Roads' }));
  for (const scene of ['Wet pavement', 'सड़क पर पानी है', 'रस्त्यावर पाणी आहे'])
    assert.equal((await read(scene)).secondaryCategory, undefined);
  assert.equal((await read('Water inside a pothole')).secondaryCategory, 'Roads');
});

test('water and drainage require supporting visual detail in the requested language', () => {
  const read = (defect, scene) => parseResult(JSON.stringify({
    subject: 'public_scene', defect, scene, evidence: 'clear',
  }));
  for (const scene of ['Wet pavement next to a barrier.', 'सड़क गीली है।', 'रस्ता ओला आहे.']) {
    for (const defect of ['supply_pipe_or_tap_leak', 'sewer_or_flooding']) {
      const result = read(defect, scene);
      assert.equal(result.category, 'Unclear photo');
      assert.equal(result.evidence, 'uncertain');
    }
  }
  for (const scene of ['A pipe is spraying water.', 'नल से पानी टपक रहा है।', 'पाईप फुटला आहे.'])
    assert.equal(read('supply_pipe_or_tap_leak', scene).category, 'Water');
  for (const scene of ['A flooded road.', 'नाली बंद है।', 'गटार तुंबले आहे.'])
    assert.equal(read('sewer_or_flooding', scene).category, 'Drainage');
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
