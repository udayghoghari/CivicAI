const fs = require('node:fs/promises');
const path = require('node:path');
const { cleanPhoto } = require('../server/src/services/photos');
const { imageFeatures, interpret } = require('../server/src/services/imageCategory');
const root = 'ml/photo-samples/urban';

async function run() {
  const rows = [];
  for (const group of ['pothole', 'cracks', 'open_manhole', 'good_road', 'animal']) {
    const dir = path.join(root, group);
    for (const name of (await fs.readdir(dir)).sort()) {
      if (!name.endsWith('.jpg')) continue;
      const { data } = await cleanPhoto(await fs.readFile(path.join(dir, name)));
      const { image, scores } = await imageFeatures(data);
      rows.push({ group, name, image, scores, baseline: interpret(scores).category });
    }
    console.log(group, rows.length);
  }
  const temporary = path.join(root, 'features-' + process.pid + '.tmp');
  await fs.writeFile(temporary, JSON.stringify(rows));
  await fs.rename(temporary, path.join(root, 'features.json'));
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
