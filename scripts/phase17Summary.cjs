// Compare identical inputs only. Report category matches separately from review hints.
const assert = require('node:assert/strict');
const clip = require('../ml/photo-samples/phase17/clip.json');
const qwen = require('../ml/photo-samples/phase17/qwen.json');
const wasteClip = require('../ml/photo-samples/phase17/clip-waste.json');
const wasteQwen = require('../ml/photo-samples/phase17/qwen-waste.json');
const screening = require('../ml/photo-samples/phase17/screening.json');
assert.equal(clip.length, 69);
assert.equal(wasteClip.length, 5);
assert.deepEqual(wasteClip.map(r => r.sha256), wasteQwen.map(r => r.sha256));
assert.equal(new Set([...clip, ...wasteClip].map(row => row.sha256)).size, 74);
assert.equal(new Set(clip.map(row => row.sha256)).size, 69);
for (const rows of [qwen, screening]) {
  assert.deepEqual(rows.map(row => row.sha256), clip.map(row => row.sha256));
}
const { reviewReasons } = require('../server/src/services/review');
const names = ['Roads', 'Waste', 'Water', 'Drainage', 'Streetlights'];
function metrics(rows) {
  const count = label => rows.filter(row => row.verdict === label).length;
  const hints = rows.filter(row => row.verdict === 'review' && row.secondaryCategory === row.expected).length;
  return [rows.length, count('exact'), count('review'), count('wrong'), hints].join('/');
}
console.log('Total / exact / uncertain / wrong / matching hints within uncertain');
for (const [label, test] of [
  ['Additional archive', row => row.file.startsWith('phase17/')],
  ['Previous samples', row => !row.file.startsWith('phase17/')],
  ['Main categories', row => names.includes(row.expected)],
  ...[...names, 'Other','Unrelated photo','Unclear photo'].map(label => [label, row => row.expected === label]),
]) {
  console.log(label, 'Qwen', metrics(qwen.filter(test)), 'MobileCLIP', metrics(clip.filter(test)));
}
console.log('Additional waste examples', 'Qwen', metrics(wasteQwen), 'MobileCLIP', metrics(wasteClip));
// Isolate the photo vs text routing rule by supplying a confident description.
let blocked = 0, conflicts = 0, eligible = 0;
for (const [i, row] of qwen.entries()) {
  if (!names.includes(row.expected)) continue;
  const photo = { ...row, evidence: row.category === 'Unclear photo' ? 'uncertain' : 'clear' };
  const strong = category => ({ category, confidence: 0.95, textReview: { state: 'issue' } });
  const screeningPass = { status: 'no_strong_ai_signal' };
  if (row.category !== row.expected) {
    assert.ok(reviewReasons(row.expected, strong(row.expected), photo, screeningPass).length);
    blocked++;
  } else {
    const different = names.find(name => name !== row.category);
    assert.ok(reviewReasons(different, strong(different), photo, screeningPass).length);
    conflicts++;
  }
  const origin = screening[i].score <= 0.45 ? screeningPass : { status: 'uncertain' };
  if (!reviewReasons(row.expected, strong(row.expected), photo, origin).length) eligible++;
}
console.log('Controlled routing: mismatches or unclear blocked, injected conflicts blocked, eligible with screening',
  blocked, conflicts, eligible);
const times = qwen.slice(1).map(row => row.ms).sort((a,b) => a-b);
console.log('First, warm median and warm p95 in ms', qwen[0].ms, times[33]/2+times[34]/2, times[64]);
assert.ok(screening.every(row => Number.isFinite(row.score) && row.score >= 0 && row.score <= 1));
console.log('Origin screening: low signal, uncertain, flagged',
  screening.filter(row => row.score <= 0.45).length,
  screening.filter(row => row.score > 0.45 && row.score < 0.55).length,
  screening.filter(row => row.score >= 0.55).length);
if (process.argv.includes('--csv')) {
  const lines = ['Sample,SHA256,Expected,Qwen,Qwen hint,MobileCLIP,Origin score'];
  const fallback = [...clip, ...wasteClip];
  for (const [i, row] of [...qwen, ...wasteQwen].entries()) {
    const fields = [row.file, row.sha256, row.expected, row.category, row.secondaryCategory,
      fallback[i].category, screening[i]?.score];
    lines.push(fields.map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(','));
  }
  require('node:fs').writeFileSync('docs/phase17-results.csv', lines.join('\n') + '\n');
}
for (const row of qwen.filter(row => row.verdict === 'wrong'))
  console.log('Qwen mismatch', row.file, row.expected, row.category);
