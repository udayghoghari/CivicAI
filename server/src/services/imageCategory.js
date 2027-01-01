const { categories } = require('../complaintOptions');
const urbanWeights = require('./urbanWeights.json');
const modelId = 'Xenova/mobileclip_s0';
const civic = new Set(categories);
const groups = {
  'Roads': [
    'a deep pothole in an asphalt road',
    'cracks and holes in broken pavement on a street',
    'a collapsed road surface with damaged asphalt',
    'a badly damaged public sidewalk'
  ],
  'Waste': [
    'a public litter bin overflowing with rubbish on the sidewalk',
    'trash spilling out of a full street litter bin with litter on the pavement',
    'bags of household garbage dumped on the street',
    'an overflowing bin full of trash',
    'plastic wrappers and discarded bottles littering a public space',
    'a pile of garbage by the roadside'
  ],
  'Water': [
    'a broken drinking water pipe leaking clean water',
    'a burst water supply pipe spraying water onto a road',
    'a leaking public water tap'
  ],
  'Drainage': [
    'a blocked storm drain full of debris',
    'sewage overflowing from a street manhole',
    'a flooded street with standing water',
    'an open sewer on a street'
  ],
  'Streetlights': [
    'a broken streetlight pole',
    'a dark street at night with unlit street lamps',
    'a damaged street lamp on the roadside'
  ],
  'Other': [
    'a broken bench in a public park',
    'damaged playground equipment in a public park',
    'a damaged public bus shelter',
    'a broken traffic signal'
  ],
  'Indoor tiled floor': [
    'a photo looking down at a white tiled floor inside a home',
    'plain ceramic floor tiles with grout lines',
    'an indoor floor made of glossy white tiles',
    'square tiles on a bathroom floor'
  ],
  'Indoor surface': [
    'a plain painted wall or ceiling inside a room',
    'a closeup of a smooth marble slab',
    'wood flooring inside a house',
    'a close-up of a flat blank surface'
  ],
  'Electronics': [
    'a mobile phone and electronic gadgets on a desk',
    'a laptop computer keyboard and mouse',
    'a close up of a phone or headphones'
  ],
  'Screenshot': [
    'a screenshot of a mobile phone app',
    'a computer screenshot of a website with text',
    'a screenshot of a smartphone screen',
    'a cropped screenshot of an app with a text panel and icons',
    'a user interface card with a heading, text and buttons',
    'a screenshot of text labels on a white background',
    'a cropped screenshot of a website with text on a white background',
    'a screen capture of a software menu'
  ],
  'Person': [
    'a selfie or a portrait of a person',
    'a photograph of a person indoors'
  ],
  'Food': [
    'a meal served on a plate',
    'a photograph of food on a table'
  ],
  'Indoor objects': [
    'indoor household objects and furniture',
    'a table and chairs in a room',
    'the inside of a house'
  ],
  'Public fixtures': [
    'a city intersection with ordinary traffic lights and cars',
    'traffic signals at a pedestrian crossing in a city',
    'a well lit street with glowing lamps at night',
    'an illuminated city street at night with street lights on',
    'a row of closed garbage dumpsters with no spilled trash',
    'a normal trash can with its lid closed on a clean street',
    'an empty public litter bin with no rubbish around it',
    'an empty clean trash container with a broom',
  ],
  'Outdoor scene': [
    'a normal street in good condition',
    'an undamaged concrete path outdoors',
    'a parked car',
    'a photograph of the sky and trees'
  ],
  'Animal': [
    'a wildlife photograph of an animal outdoors',
    'a photograph of a pet or wild animal',
    'a close up photograph of a bird',
    'a photograph of an animal in nature'
  ],
  'Unclear': [
    'an out of focus blurry picture',
    'an empty blank white image',
    'a completely dark photo'
  ]
};

// Keep existing quantized text batches stable when adding specialist descriptions.
const extraPrompts = {
  Water: [
    'a jet of water shooting upwards from a burst water main in the pavement',
    'a fountain of water spraying from a broken underground supply pipe',
    'a fire hydrant spraying water from a leaking valve',
    'pressurized water spurting from a small hole in a sidewalk',
    'an underground water main break shooting a tall plume of water into the air',
    'a burst pipe spraying jets of water across the street',
  ],
  Streetlights: [
    'a fallen streetlight pole lying flat on the grass beside a road',
    'a knocked down lamp post lying on the ground by a roadside curb',
    'a street lamp head hanging loose by its wires from the top of the pole',
    'a leaning bent lamp post with a light fixture at the top',
    'a streetlight fixture dangling upside down from its pole',
    'a crooked street lamp leaning dangerously to one side',
  ],
  Other: [
    'a knocked over traffic signal with red yellow and green lenses lying on the ground',
    'a damaged pedestrian crossing signal hanging sideways from a pole',
    'a vandalized park bench with missing or splintered wooden seat boards',
    'a fallen traffic light pole with a signal box lying on the roadside',
    'a pedestrian traffic light with the signal head twisted upside down',
    'a damaged traffic control signal on the ground showing three colored lights',
    'a fallen traffic light and its metal support lying flat beside an intersection',
    'a traffic light knocked down in an accident with the signal head on the grass',
    'a pedestrian crossing light hanging loose by its electrical cable',
    'a traffic signal torn from its mount and dangling from a wire',
    'a shattered glass panel in a public bus stop shelter',
    'a bus shelter with a collapsed roof and broken panels',
    'broken playground slide with a cracked plastic chute',
    'a damaged playground swing with a snapped chain',
    'a bent and broken handrail on a public staircase',
    'a torn metal railing hanging loose from its supports',
  ],
};
let classifierPromise;

async function loadClassifier() {
  const {
    AutoTokenizer, CLIPTextModelWithProjection, AutoProcessor,
    CLIPVisionModelWithProjection, RawImage, dot
  } = await import('@huggingface/transformers');
  const [tokenizer, textModel, processor, visionModel] = await Promise.all([
    AutoTokenizer.from_pretrained(modelId, { local_files_only: true }),
    CLIPTextModelWithProjection.from_pretrained(modelId, { dtype: 'q8', local_files_only: true }),
    AutoProcessor.from_pretrained(modelId, { local_files_only: true }),
    // Keep full precision for vision. The compressed encoder missed a clear pothole.
    CLIPVisionModelWithProjection.from_pretrained(modelId, { dtype: 'fp32', local_files_only: true })
  ]);
  const vectors = new Map();
  for (const group of [groups, extraPrompts]) {
    const batch = Object.values(group).flat();
    for (let start = 0; start < batch.length; start += 12) {
      const inputs = tokenizer(batch.slice(start, start + 12), { padding: 'max_length', truncation: true });
      const { text_embeds } = await textModel(inputs);
      text_embeds.normalize().tolist().forEach((vector, i) => vectors.set(batch[start + i], vector));
    }
  }
  return { vectors, processor, visionModel, RawImage, dot };
}

// Scores are 100 times cosine similarity. These conservative review thresholds
// are provisional. Relative scores compare candidate labels, not probabilities of truth.
function interpret(scores) {
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [winner, best] = ranked[0];
  const gap = best - ranked[1][1];
  const isCivic = civic.has(winner);
  const nearestIssue = ranked.find(([name]) => civic.has(name));
  const unclear = {
    category: 'Unclear photo', scene: '', confidence: null, model: modelId,
    note: 'Insufficient visual evidence for a reliable category. Review the submitted photo manually.'
  };
  if (!nearestIssue || !ranked.every(([, value]) => Number.isFinite(value)) ||
      winner === 'Unclear' || best < 19) return unclear;
  if (isCivic ? best < 21 || gap < 1.5 : best - nearestIssue[1] < 1.5) return unclear;

  // Each non-civic scene competes as part of one alternative to the six issue categories.
  const alternatives = ranked.filter(([name]) => civic.has(name));
  const background = ranked.find(([name]) => !civic.has(name));
  if (!background) return unclear;
  alternatives.push(background);
  const relative = 1 / alternatives.reduce((sum, [, value]) => sum + Math.exp(value - best), 0);
  if (relative < 0.4) return unclear;
  // A tile and a generic indoor surface may be nearly tied. In that case
  // describe the surface without claiming the exact type of room or material.
  const surface = ['Indoor tiled floor', 'Indoor surface'];
  const scene = gap >= 0.7 ? winner :
    surface.includes(winner) && surface.includes(ranked[1][0]) ? 'Indoor surface' : '';
  return {
    category: isCivic ? winner : 'Unrelated photo',
    scene: isCivic ? '' : scene,
    confidence: relative, model: modelId,
    note: 'Relative category match only. A scene label is a visual suggestion, not proof.'
  };
}

async function embedImage(input) {
  if (!classifierPromise) {
    classifierPromise = loadClassifier().catch(error => {
      classifierPromise = null;
      throw error;
    });
  }
  const { processor, visionModel, RawImage } = await classifierPromise;
  const source = Buffer.isBuffer(input)
    ? await RawImage.fromBlob(new Blob([input]))
    : await RawImage.read(input);
  const { image_embeds } = await visionModel(await processor(source));
  return image_embeds.normalize().tolist()[0];
}

async function imageFeatures(input) {
  const image = await embedImage(input);
  const { vectors, dot } = await classifierPromise;
  function score(descriptions) {
    const values = descriptions.map(text => 100 * dot(image, vectors.get(text)));
    values.sort((a,b) => b - a);
    return (values[0] + values[1]) / 2;
  }
  const scores = {};
  for (const [name, descriptions] of Object.entries(groups)) scores[name] = score(descriptions);
  // Refine likely infrastructure scenes only. A normal street or unrelated
  // object should not become a fault merely because more prompts were added.
  const [leader, best] = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  // A close match to a normal intersection cannot establish a damaged fixture.
  if (['Streetlights', 'Other'].includes(leader) && best - scores['Public fixtures'] < 1.5)
    return { image, scores };
  if (best >= 21 && ['Water', 'Drainage', 'Streetlights', 'Other'].includes(leader) &&
      (leader === 'Drainage' || interpret(scores).category === 'Unclear photo')) {
    for (const [name, descriptions] of Object.entries(extraPrompts)) {
      scores[name] = Math.max(scores[name], score(descriptions));
    }
  }
  return { image, scores };
}

// The specialist has only seen road scenes and animals. It cannot decide
// whether a bin, water leak or streetlight needs service.
function refineRoad({ image, scores }, { checkManhole = false } = {}) {
  const base = interpret(scores);
  if (checkManhole && base.category !== 'Drainage') return null;
  const top = Object.keys(scores).sort((a,b) => scores[b] - scores[a])[0];
  if (!['Roads', 'Drainage', 'Outdoor scene'].includes(top)) return base;
  const ranked = Object.entries(urbanWeights).map(([group, { weights, bias }]) => ({
    group, score: weights.reduce((sum, w, i) => sum + w * image[i], bias),
  })).sort((a,b) => b.score - a.score);
  const [best, next] = ranked;
  // Standing water can win the drainage prompt on a genuine pothole.
  // Require a matching specialist vote for a warning, never for auto-routing.
  if (checkManhole)
    return best.group === 'open_manhole' && best.score > next.score ? base : null;
  if (!Number.isFinite(best.score - next.score) || best.score - next.score < 1) return base;
  if (best.group === 'animal') return base;
  if (best.group !== 'good_road' && base.category !== 'Unclear photo') return base;
  const category = best.group === 'good_road' ? 'Unrelated photo'
    : best.group === 'open_manhole' ? 'Drainage' : 'Roads';
  return { category, scene: '', confidence: null, model: modelId + '+urban',
    ...(civic.has(category) ? { secondaryCategory: category } : {}),
    note: 'Preliminary local road assessment. Review the photograph manually.' };
}

function fixtureConflict(scores) {
  const fixture = scores['Public fixtures'];
  return Number.isFinite(fixture) && fixture >= 19 &&
    Object.entries(scores).every(([name, score]) => name === 'Public fixtures' || fixture > score);
}

async function classifyImage(input, options) {
  try {
    const features = await imageFeatures(input);
    if (options?.checkFixture)
      return { conflict: fixtureConflict(features.scores) };
    return refineRoad(features, options);
  } catch (error) {
    console.warn('Photo classification unavailable:', error.name);
    return null;
  }
}

module.exports = { classifyImage, interpret, imageFeatures, refineRoad, fixtureConflict };
