// A short local check of the context model. Never substitute the offline classifier.
const { ensureOllama } = require('../server/src/services/startOllama');
const { readContext } = require('../server/src/services/textReview');
const examples = require('../ml/evaluation.json');

async function run() {
  const cases = [
    ['English', 'Streetlights'], ['Hindi', 'Roads'], ['Marathi', 'Drainage'],
    ['Transliterated', 'Waste'], ['Typos', 'Water'], ['Mixed', 'Other'],
  ];
  const child = await ensureOllama();
  try {
    let correct = 0;
    for (const [group, expected] of cases) {
      const result = await readContext('', examples[group][expected]);
      console.log(group, expected, result.state, result.category);
      if (result.state === 'issue' && result.category === expected) correct++;
    }
    console.log('Correct active issue and category:', correct, '/', cases.length);
  } finally {
    child?.kill();
  }
}

run().catch(error => {
  console.error('Local model check incomplete:', error.message);
  process.exitCode = 1;
});
