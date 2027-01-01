const { refineRoad } = require('../server/src/services/imageCategory');
const rows = require('../ml/photo-samples/urban/features.json');
const labels = { pothole: 'Roads', cracks: 'Roads', open_manhole: 'Drainage',
  good_road: 'Unrelated photo', animal: 'Unrelated photo' };
const groups = Object.keys(labels).map(label => rows.filter(row => row.group === label));
if (groups.some(group => group.length !== 64)) throw new Error('Run python -m ml.urban first');
const training = groups.flatMap(group => group.slice(0, 48));
const seen = [...training];
const examples = [];
const dot = (a, b) => a.reduce((s,v,i) => s + v * b[i], 0);
let total = 0, before = 0, after = 0, skipped = 0;
for (const group of groups) {
  let n = 0, baseline = 0, revised = 0, manholeWarnings = 0;
  for (const row of group.slice(48)) {
    if (seen.some(other => dot(row.image, other.image) >= 0.98)) {
      skipped++;
      continue;
    }
    seen.push(row);
    const expected = labels[row.group];
    n++;
    if (n <= (process.argv.includes('--extended') ? 4 : 2))
      examples.push(expected + '=ml/photo-samples/urban/' + row.group + '/' + row.name);
    if (row.baseline === expected) baseline++;
    if (refineRoad(row).category === expected) revised++;
    // Simulate a Roads prediction to isolate the warning from Qwen accuracy.
    if (refineRoad(row, { checkManhole: true })) manholeWarnings++;
  }
  console.log(group[0].group, { n, baseline, revised, manholeWarnings });
  total += n;
  before += baseline;
  after += revised;
}
console.log({ total, before, after, skipped });
if (process.argv.includes('--qwen')) {
  const { execFileSync } = require('node:child_process');
  execFileSync(process.execPath, ['scripts/checkPhotos.cjs', ...examples], { stdio: 'inherit' });
}
