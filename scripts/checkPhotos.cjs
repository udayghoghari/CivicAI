// Local files only. Paths and model descriptions stay out of the report.
const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { categories } = require('../server/src/complaintOptions');
const { cleanPhoto } = require('../server/src/services/photos');
const { classifyImage } = require('../server/src/services/imageCategory');
const { askLocal, secondOpinion } = require('../server/src/services/localVision');
const { ensureOllama } = require('../server/src/services/startOllama');

async function run() {
  const args = process.argv.slice(2);
  const clip = args.includes('--clip');
  const cases = args.filter(arg => !['--clip', '--controls', '--fixtures'].includes(arg)).map(arg => {
    const split = arg.indexOf('=');
    const expected = arg.slice(0, split);
    if (split < 1 || ![...categories, 'Unrelated photo', 'Unclear photo'].includes(expected))
      throw new Error('Expected Category=local-file');
    return [expected, arg.slice(split + 1)];
  });
  if (args.includes('--fixtures')) {
    for (const { file, expected, sha256 } of require('../ml/fixture-sources.json')) {
      if (expected) cases.push([expected, path.join('ml', 'photo-samples', 'fixtures', file), sha256]);
    }
  }
  if (!cases.length) {
    for (const category of categories)
      cases.push([category, path.join('ml', 'photo-samples', category + '.jpg')]);
  }
  if (args.includes('--controls')) {
    for (const fixture of ['traffic_lights01', 'traffic_lights02', 'traffic_lights05',
      'waste_container03', 'waste_container06', 'waste_container10'])
      cases.push(['Unrelated photo', path.join('ml', 'photo-samples', 'controls', fixture + '.jpg')]);
  }
  const child = clip ? null : await ensureOllama();
  let correct = 0, unclear = 0, secondaryMatches = 0, failures = 0;
  try {
    for (const [index, [expected, file, digest]] of cases.entries()) {
      try {
        const bytes = await fs.readFile(file);
        if (digest && createHash('sha256').update(bytes).digest('hex') !== digest)
          throw new Error('Sample checksum mismatch');
        const { data } = await cleanPhoto(bytes);
        const result = clip ? await classifyImage(data) : await secondOpinion(await askLocal(data), data);
        if (!result) throw new Error('No result');
        if (expected === result.category) correct++;
        if (result.category === 'Unclear photo') unclear++;
        if (result.category === 'Unclear photo' && result.secondaryCategory === expected) secondaryMatches++;
        console.log(index + 1, expected, '=>', result.category, result.secondaryCategory || '');
      } catch (error) {
        console.error(index + 1, expected, error.code || error.name);
        failures++;
      }
    }
    console.log(clip ? 'MobileCLIP' : 'Qwen with advisory checks',
      { total: cases.length, correct, unclear, secondaryMatches, failures });
    if (failures) process.exitCode = 1;
  } finally {
    child?.kill();
  }
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
