// Run against local copies of the comparison panels credited in docs/URBAN-EVALUATION.md.
const sharp = require('sharp');
const { cleanPhoto } = require('../server/src/services/photos');
const { readFile } = require('node:fs/promises');
const { compareRepair } = require('../server/src/services/repairReview');
const { ensureOllama } = require('../server/src/services/startOllama');

async function panel(number, left, top, width, height) {
  return sharp('ml/photo-samples/pair' + number + '.jpg')
    .extract({ left, top, width, height }).png().toBuffer();
}

async function run() {
  const a = await panel(0, 0, 0, 2048, 1024);
  const b = await panel(0, 0, 1024, 2048, 1024);
  const c = await panel(1, 0, 0, 362, 294);
  const d = await panel(1, 379, 0, 341, 294);
  const compressed = await sharp(a).resize(640).jpeg({ quality: 65 }).toBuffer();
  const oldProof = await sharp(b).resize(600).jpeg({ quality: 70 }).toBuffer();
  const cases = [
    ['Road shoulder', a, b, 'fixed'],
    ['Paving', c, d, 'fixed'],
    ['Reversed shoulder', b, a, 'not fixed'],
    ['Reversed paving', d, c, 'not fixed'],
    ['Different road', a, d, 'not fixed'],
    ['Recompressed original', a, compressed, 'duplicate'],
    ['Recompressed earlier repair', a, oldProof, 'reused_repair', b],
  ];
  if (process.argv.includes('--extended')) {
    // Use the same image sanitization as uploads. These are different sites, never verified repairs.
    const sample = async file => (await cleanPhoto(await readFile('ml/photo-samples/' + file + '.jpg'))).data;
    for (const [category, other] of [
      ['Roads', 'phase17/good_road/00'], ['Waste', 'controls/waste_container03'],
      ['Water', 'Drainage'], ['Drainage', 'Water'], ['Streetlights', 'controls/traffic_lights01'],
    ]) {
      const before = await sample(category);
      const after = await sample(other);
      cases.push([category + ' unrelated site', before, after, 'not fixed', null, category]);
      cases.push([category + ' original upload', before, before, 'duplicate', null, category]);
      cases.push([category + ' previous proof', before, after, 'reused_repair', after, category]);
    }
    cases.push(['Missing original', null, b, 'missing_original']);
    cases.push(['Unreadable original', Buffer.from('invalid'), b, 'missing_original']);
    for (const [name, before, after] of [['Shoulder', a, b], ['Paving', c, d]]) {
      const upload = async image => (await cleanPhoto(await sharp(image).jpeg({quality:80}).toBuffer())).data;
      cases.push([name + ' JPEG uploads', await upload(before), await upload(after), 'fixed']);
    }
  }
  const child = await ensureOllama();
  try {
    for (const [name, before, after, expected, previous, category = 'Roads'] of cases) {
      const { result } = await compareRepair(before, after, category, previous);
      const ok = expected === 'not fixed'
        ? ['partial','still_visible','different_site','uncertain'].includes(result)
        : result === expected;
      console.log(name, result, ok ? 'PASS' : 'CHECK');
      if (!ok) process.exitCode = 1;
    }
  } finally {
    child?.kill();
  }
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
