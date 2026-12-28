const { categories } = require('../complaintOptions');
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
    'a screenshot of a smartphone screen'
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
  'Outdoor scene': [
    'a normal street in good condition',
    'an undamaged concrete path outdoors',
    'a parked car',
    'a photograph of the sky and trees'
  ],
  'Unclear': [
    'an out of focus blurry picture',
    'an empty blank white image',
    'a completely dark photo'
  ]
};

const prompts = Object.values(groups).flat();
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
  const vectors = [];
  for (let start = 0; start < prompts.length; start += 12) {
    const inputs = tokenizer(prompts.slice(start, start + 12), { padding: 'max_length', truncation: true });
    const { text_embeds } = await textModel(inputs);
    vectors.push(...text_embeds.normalize().tolist());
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

async function classifyImage(filePath) {
  try {
    if (!classifierPromise) {
      classifierPromise = loadClassifier().catch(error => {
        classifierPromise = null;
        throw error;
      });
    }
    const { vectors, processor, visionModel, RawImage, dot } = await classifierPromise;
    const { image_embeds } = await visionModel(await processor(await RawImage.read(filePath)));
    const image = image_embeds.normalize().tolist()[0];
    let index = 0;
    const scores = {};
    for (const [name, descriptions] of Object.entries(groups)) {
      // Require support from two descriptions so one incidental word cannot dominate.
      const values = descriptions.map(() => 100 * dot(image, vectors[index++])).sort((a,b) => b - a);
      scores[name] = (values[0] + values[1]) / 2;
    }
    return interpret(scores);
  } catch (error) {
    console.warn('Photo classification unavailable:', error.name);
    return null;
  }
}

module.exports = { classifyImage, interpret };
