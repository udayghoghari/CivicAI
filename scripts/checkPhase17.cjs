// Keep new archive examples separate from previously inspected development photos.
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const { cleanPhoto } = require('../server/src/services/photos');
const { imageFeatures, refineRoad } = require('../server/src/services/imageCategory');
const { askLocal, secondOpinion, model } = require('../server/src/services/localVision');
const { ensureOllama } = require('../server/src/services/startOllama');
const { categories } = require('../server/src/complaintOptions');
const root = 'ml/photo-samples/';
const groups = { pothole:'Roads', cracks:'Roads', open_manhole:'Drainage',
  good_road:'Unrelated photo', animal:'Unrelated photo' };
const dot = (a,b) => a.reduce((sum,x,i) => sum + x*b[i], 0);

async function select() {
  const seen = require('../ml/photo-samples/urban/features.json').map(row => row.image);
  if (seen.length !== 320) throw Error('Missing original urban features');
  const cases = [];
  for (const [group, expected] of Object.entries(groups)) {
    let count = 0;
    for (let i = 0; i < 20 && count < 8; i++) {
      const file = 'phase17/' + group + '/' + String(i).padStart(2, '0') + '.jpg';
      const {data} = await cleanPhoto(await fs.readFile(root + file));
      const {image} = await imageFeatures(data);
      if (seen.some(other => dot(image, other) >= 0.98)) continue;
      seen.push(image);
      count++;
      cases.push({group, expected, file});
    }
    if (count !== 8) throw Error('Insufficient distinct samples for ' + group);
  }
  for (const expected of categories) cases.push({group:'public', expected, file:expected + '.jpg'});
  for (const {file,expected,sha256} of require('../ml/fixture-sources.json')) {
    if (expected) cases.push({group:'fixtures', expected, file:'fixtures/' + file, sha256});
  }
  for (const [type, ids] of [['traffic_lights',['01','02','05']],['waste_container',['03','06','10']]]) {
    for (const id of ids) cases.push({group:'controls', expected:'Unrelated photo', file:'controls/' + type + id + '.jpg'});
  }
  return cases;
}

async function run() {
  const live = process.argv.includes('--live');
  const waste = process.argv.includes('--waste');
  const cases = waste ? [30,80,108,116,138].map(index => ({
    group:'spilled waste', expected:'Waste', file:'phase17/waste/' + index + '.jpg',
  })) : await select();
  const name = (live ? 'qwen' : 'clip') + (waste ? '-waste' : '');
  const output = root + 'phase17/' + name + '.json';
  const rows = [];
  const child = live ? await ensureOllama() : null;
  try {
    for (const item of cases) {
      const input = await fs.readFile(root + item.file);
      const sha256 = createHash('sha256').update(input).digest('hex');
      if (item.sha256 && item.sha256 !== sha256) throw Error('Fixture digest mismatch');
      const {data} = await cleanPhoto(input);
      if (!live && !waste) await fs.writeFile(root + 'phase17/input-' + rows.length + '.jpg', data);
      const start = Date.now();
      const result = live ? await secondOpinion(await askLocal(data), data) : refineRoad(await imageFeatures(data));
      const { category, secondaryCategory } = result;
      const verdict = category === item.expected ? 'exact' : category === 'Unclear photo' ? 'review' : 'wrong';
      rows.push({...item, sha256, model:live ? model : 'MobileCLIP', category, secondaryCategory, verdict, ms:Date.now()-start});
      await fs.writeFile(output, JSON.stringify(rows, null, 2));
      console.log(rows.length, item.group, item.expected, category, verdict);
    }
    console.log(name, 'complete', rows.length);
  } finally {
    child?.kill();
  }
}
run().catch(error => { console.error(error.message, error.cause?.code || ''); process.exitCode = 1; });
