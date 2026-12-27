const phrases = require('../../../ml/phrases.json');

function fallbackCategory(text) {
  const words = text.normalize('NFC').toLowerCase().replace(/[\u200c\u200d]/g, '')
    .match(/[a-z\u0900-\u0963\u0970-\u097f]+/gu) || [];
  const source = ' ' + words.join(' ') + ' ';
  const matches = Object.entries(phrases).filter(([, data]) =>
    data.terms.some(term => source.includes(' ' + term + ' ')));
  return { category: matches.length === 1 ? matches[0][0] : 'Other', confidence: 0, fallback: true };
}

function electricalHazard(text) {
  const normalized = text.toLowerCase().replace(/\b(?:no|not|without) (?:a |any )?(?:live|exposed|sparking)\b/g, '');
  return /\b(?:live|exposed|sparking|fallen|dangling|hanging)\s+(?:(?:electric(?:al)?|power|live|electricity)\s+)?(?:wires?|cables?|power lines?)\b|\b(?:power|electric(?:al)?|live) (?:wires?|cables?) (?:is |are )?(?:hanging|sparking|exposed|fallen|down)\b|(?:बिजली|विजे|करंट|विद्युत).{0,30}(?:लटक|तुट|टूट|खुल|उघड|पडल|ठिणग)|(?:खुली|उघडी|लटकती|लटकणारी).{0,15}(?:तार|वायर)|bijli (?:ki |ka )?(?:taar|tar|wire).{0,20}(?:latak|tut|toot)/u.test(normalized);
}

function priorityFrom(text) {
  text = text.toLowerCase().replace(/\b(?:not|no|non|without)[ -]+(?:(?:an?|very|immediate) )?(?:urgent|urgency|danger|emergency|injuries|injury|accidents?)\b|तातडी(?:चे|ची|चा)? नाही|खतरा नहीं|धोका नाही|urgent (?:nahi|nhi)/gu, '');
  if (electricalHazard(text) || /danger|injur|accident|contaminat|burst pipe|overflow|collapse|\burgent|emergency|खतरा|धोका|अपघात|दुर्घटना|जखमी|घायल|दूषित|तातडी|आपात|फट गया|फुटली|खुला मैनहोल|उघडे गटार|khatra|durghatna/i.test(text)) return 'High';
  return /large|severe|multiple|blocked|major|no water|water not|बंद|तुंब|जाम|पाणी नाही|पाणी येत नाही|पानी नहीं|मोठ|बड़ा|paani? nahi|pani nahi|band hai/i.test(text) ? 'Medium' : 'Low';
}

module.exports = { fallbackCategory, priorityFrom, electricalHazard };
