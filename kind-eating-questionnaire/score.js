// Plate Check scoring: pure functions, no DOM. Imported by app.js and testable in Node.

export const FREQ = [
  { label: '0', mid: 0 },
  { label: '1–2', mid: 1.5 },
  { label: '3–5', mid: 4 },
  { label: '6–10', mid: 8 },
  { label: '11+', mid: 12 },
];

// Working weights keep only the published per-serving ordering (high 10 / middle 3 / low 1).
// TODO before going public: replace with per-serving days-of-suffering values from
// Faunalytics' Animal Product Impact Scales 2026 data download.
// swaps: [label shown in the plan, keyword matched against the A6 answer]
export const PRODUCTS = [
  { id: 'chicken', label: 'Chicken', name: 'chicken', tier: 'High', weight: 10,
    swaps: [['tofu', 'tofu'], ['seitan', 'seitan'], ['chickpeas', 'chickpea'], ['soy curls', 'soy curl']] },
  { id: 'turkey', label: 'Turkey', name: 'turkey', tier: 'Middle', weight: 3,
    swaps: [['seitan', 'seitan'], ['smoked tofu', 'tofu'], ['tempeh', 'tempeh']] },
  { id: 'eggs', label: 'Eggs (as a main ingredient)', name: 'eggs', tier: 'High', weight: 10,
    swaps: [['tofu scramble', 'tofu'], ['a chickpea-flour omelette', 'chickpea'], ['silken tofu', 'silken']] },
  { id: 'fish', label: 'Fish', name: 'fish', tier: 'High', weight: 10,
    swaps: [['marinated tofu', 'tofu'], ['chickpea "tuna"', 'chickpea'], ['tempeh', 'tempeh']] },
  { id: 'shellfish', label: 'Shrimp or other shellfish', name: 'shrimp and shellfish', tier: 'High', weight: 10,
    swaps: [['king oyster mushrooms', 'mushroom'], ['tofu', 'tofu'], ['plant-based shrimp', 'plant-based']] },
  { id: 'pork', label: 'Pork (incl. bacon, ham, sausage)', name: 'pork', tier: 'Middle', weight: 3,
    swaps: [['plant-based sausage', 'sausage'], ['smoked tempeh', 'tempeh'], ['jackfruit', 'jackfruit']] },
  { id: 'beef', label: 'Beef', name: 'beef', tier: 'Low', weight: 1,
    swaps: [['lentils', 'lentil'], ['beans', 'bean'], ['plant-based mince', 'mince'], ['mushrooms', 'mushroom']] },
  { id: 'milk', label: 'Milk or yogurt', name: 'milk and yogurt', tier: 'Low', weight: 1,
    swaps: [['soy milk', 'soy milk'], ['oat milk', 'oat'], ['soy yogurt', 'yogurt']] },
  { id: 'cheese', label: 'Cheese', name: 'cheese', tier: 'Low', weight: 1,
    swaps: [['hummus', 'hummus'], ['nutritional yeast', 'nutritional yeast'], ['plant-based cheese', 'cheese']] },
];

export const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snacks'];

export const PLACES = [
  ['home', 'Home-cooked'],
  ['takeout', 'Takeout or delivery'],
  ['cafeteria', 'Work or school cafeteria'],
  ['restaurant', 'Restaurants'],
  ['others', 'Cooked by someone else'],
];

export const REASONS = [
  ['animals', 'Animal welfare'],
  ['health', 'My health'],
  ['climate', 'Climate and environment'],
  ['money', 'Saving money'],
  ['newfoods', 'Trying new foods'],
  ['faith', 'Faith or culture'],
  ['someone', 'Someone close to me'],
];

// Listed in the order the plan prioritises them when several are ticked:
// feeling unwell was the strongest lapse predictor, so health worries come first.
export const BARRIERS = [
  ['unwell', 'Felt unwell when I tried before'],
  ['nutrition', 'Worry about protein or nutrition'],
  ['dontknow', "Don't know what to eat instead"],
  ['cravings', 'Cravings'],
  ['cost', 'Cost'],
  ['eatingout', 'Few options where I eat out'],
  ['time', 'Cooking time or skills'],
  ['people', 'People I live or eat with'],
  ['standout', "Don't want to stand out"],
];
const BARRIER_ORDER = BARRIERS.map(([id]) => id);

export const STAGES = [
  ['pre-decision', 'Not sure I want to change what I eat'],
  ['pre-action', "I want to eat fewer animal products but haven't started"],
  ['action', "I've started cutting back in the last 6 months"],
  ['post-action', 'I cut back a while ago and want to go further, or I cut back and slipped'],
];

export function servings(freqIndex) {
  return freqIndex == null ? 0 : FREQ[freqIndex].mid;
}

function likedSwap(product, likedText) {
  const t = (likedText || '').toLowerCase();
  return product.swaps.find(([, key]) => t.includes(key)) || null;
}

// Impact = weekly servings × weight. Ease = (6 − C2) ÷ 5; C2 is only asked for products
// eaten 3+ times a week, so others get a neutral 0.6 (a C2 of 3).
// Score = impact × ease, or impact × ease² for pre-decision people, so an easy first win can lead.
export function rankProducts(a) {
  const easePower = a.d1 === 'pre-decision' ? 2 : 1;
  return PRODUCTS.map((p) => {
    const s = servings(a.a1?.[p.id]);
    const c2 = s >= 4 ? a.c2?.[p.id] : null;
    const ease = c2 ? (6 - c2) / 5 : 0.6;
    const impact = s * p.weight;
    return { ...p, servings: s, c2, ease, impact, score: impact * ease ** easePower, liked: !!likedSwap(p, a.a6) };
  })
    .filter((r) => r.servings > 0)
    .sort((x, y) => y.score - x.score || (y.liked - x.liked) || y.impact - x.impact);
}

export function topBarrier(c3) {
  const picked = new Set(c3 || []);
  return BARRIER_ORDER.find((b) => picked.has(b)) || null;
}

// Plant proteins that work in most dishes, used when A6 names one that isn't a product-specific swap.
const GENERAL = [['tofu', 'tofu'], ['tempeh', 'tempeh'], ['seitan', 'seitan'], ['lentils', 'lentil'], ['beans', 'bean'], ['chickpeas', 'chickpea']];

function replacementFor(product, likedText) {
  const t = (likedText || '').toLowerCase();
  return (likedSwap(product, likedText) || GENERAL.find(([, key]) => t.includes(key)) || product.swaps[0])[0];
}

function easiestMeal(mealsTicked) {
  const order = ['lunch', 'breakfast', 'snacks', 'dinner'];
  const set = new Set(mealsTicked || []);
  return order.find((m) => set.has(m)) || 'lunch';
}

function biggestPlaceAway(a3) {
  const entries = Object.entries(a3 || {}).filter(([k, v]) => k !== 'home' && v > 0);
  const total = Object.values(a3 || {}).reduce((s, v) => s + (v || 0), 0);
  if (!total || !entries.length) return null;
  entries.sort((x, y) => y[1] - x[1]);
  const [place, v] = entries[0];
  return v / total >= 0.2 ? place : null;
}

export function suggestIfThen(target, replacement, barrier, place, a4) {
  const n = target.name;
  if (barrier === 'cravings') return { if: `I crave ${n}`, then: `I'll have ${replacement} instead` };
  if (place === 'takeout' || place === 'restaurant' || barrier === 'eatingout')
    return { if: "I'm ordering takeout or eating out", then: 'I will order the plant-based dish I picked in advance' };
  if (place === 'cafeteria') return { if: `the cafeteria's main dish has ${n}`, then: "I'll take the plant-based option, or bring lunch from home that day" };
  if (place === 'others' || a4 === 'other' || barrier === 'people')
    return { if: `someone else cooks a meal with ${n}`, then: `I'll fill up on the sides and ask for a ${n}-free portion next time` };
  if (barrier === 'time') return { if: "I'm tired and short on time", then: `I'll make a 15-minute meal with ${replacement}` };
  return { if: `I'm about to eat ${n} out of habit`, then: `I'll have ${replacement} instead` };
}

const FACTS = {
  animals: 'Per serving, chicken, eggs and fish affect far more animals than beef or dairy.',
  health: 'Beans, lentils and tofu bring protein along with fibre.',
  climate: 'Plant proteins are the climate win. Swapping beef for chicken or fish cuts carbon but raises the number of animals affected; a plant swap does both.',
  money: 'Tofu, lentils, beans and peanut butter are among the cheapest proteins you can buy.',
  newfoods: 'A short trial is a low-stakes way to find a few new dishes you actually like.',
  faith: 'Many food traditions have long-standing plant-based dishes worth exploring.',
  someone: "Changes are easier to keep when the people close to you know what you're trying.",
};

const SECOND_REASON = {
  animals: 'every serving you replace means fewer animals raised and killed for food.',
  money: 'plant proteins like beans, lentils and tofu usually cost less than meat.',
};

const QUICK_MEALS = ['Chickpea curry with microwave rice', 'Tofu and frozen-veg stir-fry with noodles', 'Black bean tacos with salsa and avocado'];

// Words that tie a dish from A5 to the product in it.
const DISH_WORDS = {
  chicken: ['chicken', 'nugget', 'wings'], turkey: ['turkey'], eggs: ['egg', 'omelet', 'frittata', 'quiche'],
  fish: ['fish', 'tuna', 'salmon', 'cod', 'sushi'], shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'shellfish', 'scallop'],
  pork: ['pork', 'bacon', 'ham', 'sausage', 'chorizo', 'pepperoni'], beef: ['beef', 'burger', 'steak', 'mince', 'bolognese', 'meatball'],
  milk: ['milk', 'yogurt', 'yoghurt', 'latte', 'smoothie', 'cereal'], cheese: ['cheese', 'pizza', 'lasagna', 'mac', 'quesadilla', 'toastie'],
};

function dishSwaps(dishes, target, replacement) {
  const out = dishes.map((d) => {
    const low = d.toLowerCase();
    const prod = PRODUCTS.find((p) => p.id === target.id && DISH_WORDS[p.id].some((w) => low.includes(w)))
      || PRODUCTS.find((p) => DISH_WORDS[p.id].some((w) => low.includes(w)));
    if (!prod) return null;
    const swap = prod.id === target.id ? replacement : prod.swaps[0][0];
    return `${d}: keep the same dish, swap the ${prod.name} for ${swap}.`;
  }).filter(Boolean);
  return out.length ? out : [`Pick three dishes you often make with ${target.name} and keep the same recipes, using ${replacement}.`];
}

function supportModule(barrier, target, replacement, a) {
  const dishes = (a.a5 || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 3);
  switch (barrier) {
    case 'dontknow':
    case 'cravings':
      return {
        title: 'Know what to eat instead',
        items: [
          ...dishSwaps(dishes, target, replacement),
          "Plan this week's meals on day 1, so you're not deciding when you're hungry.",
          'Decide now what you will do at your most tempting moment (that is your if-then line above).',
        ],
      };
    case 'cost':
      return {
        title: 'Keep it cheap',
        items: ['Build meals around tofu, lentils, dried or canned beans and peanut butter.', 'Cook a big pot of lentils or beans once and use it across several meals.'],
      };
    case 'eatingout':
    case 'time':
      return {
        title: 'Make it easy when you eat out or are short on time',
        items: [
          `Write down two go-to plant-based orders at places you already use.`,
          ...QUICK_MEALS.map((m) => `15-minute meal: ${m}.`),
        ],
      };
    case 'people':
      return {
        title: 'Bring people with you',
        items: ['Tell one person you live or eat with what you are trying, and ask them to support you.', 'Join an online community of people making the same change.'],
      };
    case 'unwell':
    case 'nutrition':
      return {
        title: 'Look after how you feel',
        items: [
          `Put a protein source (tofu, tempeh, beans, lentils, seitan or soy milk) on the plate at every meal where you replace ${target.name}.`,
          'Eat enough: plant meals can be less filling at first, so add a portion of beans or whole grains.',
          'If you plan to go further than this trial, check in with a clinician or dietitian.',
        ],
      };
    case 'standout':
      return {
        title: 'Keep it low-key',
        items: [
          'Treat it as a short experiment: "I\'m trying something for a couple of weeks" is all you need to say.',
          'When ordering, just ask for the dish without it, or pick the plant-based option.',
          `If it goes well, try saying "I don't eat ${target.name}". Seeing it as part of who you are helps it stick.`,
        ],
      };
    default:
      return {
        title: 'Set yourself up',
        items: ["Plan this week's meals on day 1.", `Keep ${replacement} in the kitchen so the swap is the easy choice.`],
      };
  }
}

export function buildPlan(a) {
  const ranking = rankProducts(a);
  if (!ranking.length) return { ranking, target: null };

  const target = ranking[0];
  const second = ranking[1] || null;
  const stage = a.d1 || 'pre-action';
  const style = a.d2 || 'one';
  const days = Number(a.d3) || 14;
  const replacement = replacementFor(target, a.a6);
  const meal = easiestMeal(a.a2?.[target.id]);
  const barrier = topBarrier(a.c3);
  const place = biggestPlaceAway(a.a3);
  const n = target.name;

  let dose;
  let full = false;
  let servingsReplaced = null;
  const weeks = days / 7;
  if (style === 'several') {
    const highs = ranking.filter((r) => r.tier === 'High');
    const names = (highs.length ? highs : [target]).map((r) => r.name);
    dose = `halve your portions of ${listJoin(names)} and double the vegetables or beans on the plate`;
    servingsReplaced = (highs.length ? highs : [target]).reduce((s, r) => s + r.servings, 0) * weeks / 2;
  } else if (stage === 'pre-decision') {
    dose = `replace ${n} at 3 meals`;
    servingsReplaced = 3;
  } else if (stage === 'pre-action' && !(target.c2 && target.c2 <= 2)) {
    dose = style === 'days' ? `keep every ${meal} free of ${n}` : `skip ${n} at ${meal}`;
  } else {
    dose = `skip ${n} completely`;
    full = true;
    servingsReplaced = target.servings * weeks;
  }

  const framing = [];
  if ((a.b4 || 0) >= 4) {
    framing.push(target.tier === 'High'
      ? `Per serving, ${n} is among the animal products that affect the most animals, so this is where your change counts most.`
      : `You picked a change that counts for animals. Keeping it plant-based (not swapping to chicken or fish) is what makes it count.`);
  }
  const reasons = a.b2 || [];
  if (reasons.length === 1 && reasons[0] === 'health') {
    framing.push(`A second reason worth keeping in mind: ${SECOND_REASON[(a.b4 || 0) >= 3 ? 'animals' : 'money']}`);
  }
  if (stage === 'pre-decision' && a.b3 && FACTS[a.b3]) framing.push(FACTS[a.b3]);

  const notes = [];
  if (stage === 'action' && second) notes.push(`Optional add-on: also try it with ${second.name}.`);
  if (stage === 'post-action' && a.c4 === 'gaveup' && a.c4why) notes.push(`Last time: "${a.c4why}". Build your if-then line around that moment.`);
  if (stage === 'pre-decision') notes.push('No pledge needed: this is just an experiment.');
  // Stepping-stone rules: a plan that does not target the highest-impact product checks
  // chicken, egg and fish servings at days 7 and 14, and offers a small step on that product at day 14.
  const topImpact = ranking.reduce((m, r) => (r.impact > m.impact ? r : m), ranking[0]);
  const steppingStone = topImpact.id !== target.id ? topImpact : null;
  let checkins = (a.d5 || []).map(Number);
  if (steppingStone) {
    checkins = [...new Set([...checkins, 7, 14])];
    notes.push(`This is a first step. ${cap(topImpact.name)} affects more animals per week in your diet, so your day-14 check-in will suggest a small step on it too.`);
    notes.push('A slower start is fine: people who change gradually are as likely to keep going as people who change fast.');
  }
  if (a.d4 === 'yes') notes.push(a.d4what ? `You have ${a.d4what} coming up. Start after it.` : 'Something is changing your routine soon. Start after it.');

  return {
    ranking, target, second, stage, style, days, replacement, meal, barrier, place, full,
    dose, servingsReplaced,
    ifThen: suggestIfThen(target, replacement, barrier, place, a.a4),
    support: supportModule(barrier, target, replacement, a),
    framing, notes,
    steppingStone,
    steppingMeal: steppingStone ? easiestMeal(a.a2?.[steppingStone.id]) : null,
    checkins: checkins.sort((x, y) => x - y),
  };
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

export function listJoin(xs) {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

// Compare a check-in's A1 answers with the baseline (frequency categories).
export function compareA1(before, now, targetId) {
  const rows = PRODUCTS.map((p) => ({ id: p.id, name: p.name, before: before?.[p.id], now: now?.[p.id] }))
    .filter((r) => r.before != null || r.now != null);
  const t = rows.find((r) => r.id === targetId);
  const targetDown = !!t && t.now != null && t.before != null && t.now < t.before;
  const targetSame = !!t && t.now != null && t.now >= t.before;
  const increases = rows.filter((r) => r.id !== targetId && r.now != null && r.before != null && r.now > r.before);
  return { rows, targetDown, targetSame, increases };
}
