// Plate Check scoring: pure functions, no DOM. Imported by app.js and testable in Node.

export const FREQ = [
  { label: '0', mid: 0 },
  { label: '1–2', mid: 1.5 },
  { label: '3–5', mid: 4 },
  { label: '6–10', mid: 8 },
  { label: '11+', mid: 12 },
];

// Impact tiers (high 10 / middle 3 / low 1) keep the published per-serving ordering from
// Faunalytics' Animal Product Impact Scales 2026; the real gaps are much larger. Turkey's tier is an estimate.
// swaps: [label shown in the plan, PLANT_FOODS id it depends on]
export const PRODUCTS = [
  { id: 'chicken', label: 'Chicken', name: 'chicken', tier: 'High', weight: 10,
    swaps: [['tofu', 'tofu'], ['seitan', 'seitan'], ['chickpeas', 'chickpea'], ['plant-based chicken', 'plantmeat']] },
  { id: 'turkey', label: 'Turkey', name: 'turkey', tier: 'Middle', weight: 3,
    swaps: [['seitan', 'seitan'], ['smoked tofu', 'tofu'], ['tempeh', 'tempeh']] },
  { id: 'eggs', label: 'Eggs (as a main ingredient)', name: 'eggs', tier: 'High', weight: 10,
    swaps: [['tofu scramble', 'tofu'], ['a chickpea-flour omelette', 'chickpea'], ['silken tofu', 'tofu']] },
  { id: 'fish', label: 'Fish', name: 'fish', tier: 'High', weight: 10,
    swaps: [['marinated tofu', 'tofu'], ['chickpea "tuna"', 'chickpea'], ['tempeh', 'tempeh']] },
  { id: 'shellfish', label: 'Shrimp or other shellfish', name: 'shrimp and shellfish', tier: 'High', weight: 10,
    swaps: [['king oyster mushrooms', 'mushroom'], ['tofu', 'tofu'], ['plant-based shrimp', 'plantmeat']] },
  { id: 'pork', label: 'Pork (incl. bacon, ham, sausage)', name: 'pork', tier: 'Middle', weight: 3,
    swaps: [['plant-based sausage', 'plantmeat'], ['smoked tempeh', 'tempeh'], ['jackfruit', 'jackfruit']] },
  { id: 'beef', label: 'Beef', name: 'beef', tier: 'Low', weight: 1,
    swaps: [['lentils', 'lentil'], ['beans', 'bean'], ['plant-based mince', 'plantmeat'], ['mushrooms', 'mushroom']] },
  { id: 'milk', label: 'Milk or yogurt', name: 'milk and yogurt', tier: 'Low', weight: 1,
    swaps: [['soy milk', 'soymilk'], ['oat milk', 'oatmilk'], ['plant-based yogurt', 'plantyogurt']] },
  { id: 'cheese', label: 'Cheese', name: 'cheese', tier: 'Low', weight: 1,
    swaps: [['hummus', 'hummus'], ['nutritional yeast', 'nutyeast'], ['plant-based cheese', 'plantcheese']] },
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

// In the order C3 lists them.
export const BARRIERS = [
  ['dontknow', "Don't know what to eat instead"],
  ['time', 'Cooking time or skills'],
  ['cost', 'Cost'],
  ['eatingout', 'Few options where I eat out'],
  ['people', 'People I live or eat with'],
  ['nutrition', 'Worry about protein or nutrition'],
  ['unwell', 'Felt unwell when I tried before'],
  ['standout', "Don't want to stand out"],
  ['cravings', 'Cravings'],
];
// When several are ticked: felt unwell, then nutrition worry, then cost, then C3's order.
// Feeling unhealthy is the strongest lapse predictor; cost strategies were the only ones
// that consistently protected against abandonment.
const BARRIER_ORDER = ['unwell', 'nutrition', 'cost', ...BARRIERS.map(([id]) => id).filter((b) => !['unwell', 'nutrition', 'cost'].includes(b))];

export const STAGES = [
  ['pre-decision', 'Not sure I want to change what I eat'],
  ['pre-action', "I want to eat fewer animal products but haven't started"],
  ['action', "I've started cutting back in the last 6 months"],
  ['post-action', 'I cut back a while ago and want to go further, or I cut back and slipped'],
];

export function servings(freqIndex) {
  return freqIndex == null ? 0 : FREQ[freqIndex].mid;
}

// A6 checklist: each food can be marked 'like' or 'dislike'; unmarked means not sure.
export const PLANT_FOODS = [
  ['tofu', 'Tofu'], ['tempeh', 'Tempeh'], ['seitan', 'Seitan'], ['lentil', 'Lentils'], ['bean', 'Beans'],
  ['chickpea', 'Chickpeas'], ['hummus', 'Hummus'], ['peanut', 'Peanut butter'], ['mushroom', 'Mushrooms'],
  ['jackfruit', 'Jackfruit'], ['plantmeat', 'Plant-based meats (burgers, sausages, nuggets…)'],
  ['soymilk', 'Soy milk'], ['oatmilk', 'Oat milk'], ['plantyogurt', 'Plant-based yogurt'],
  ['plantcheese', 'Plant-based cheese'], ['nutyeast', 'Nutritional yeast'],
];

const pref = (a6, food) => (a6 && typeof a6 === 'object' ? a6[food] : undefined);

function likedSwap(product, a6) {
  return product.swaps.find(([, food]) => pref(a6, food) === 'like') || null;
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

// Plant proteins that work in most dishes, used after the product-specific swaps.
// Dairy gets only its own swaps: tofu or lentils are no stand-in for milk or cheese.
const DAIRY = ['milk', 'cheese'];
const GENERAL = [['tofu', 'tofu'], ['tempeh', 'tempeh'], ['seitan', 'seitan'], ['lentils', 'lentil'], ['beans', 'bean'], ['chickpeas', 'chickpea']];

const usable = (a6, f) => pref(a6, f) !== 'dislike';
const labels = (xs) => [...new Set(xs.map(([label]) => label))];

// Plant-based ideas to show for the target: foods marked 'like' first (product swaps, then
// general proteins), then unmarked ones. Foods marked 'dislike' are left out.
function replacementOptions(product, a6) {
  const all = [...product.swaps, ...(DAIRY.includes(product.id) ? [] : GENERAL)];
  const out = labels([...all.filter(([, f]) => pref(a6, f) === 'like'), ...all.filter(([, f]) => usable(a6, f))]);
  return (out.length ? out : [product.swaps[0][0]]).slice(0, 4);
}

// The single swap for a specific dish: one that suits the product comes first (liked, then
// unmarked), then a liked or unmarked general protein. Disliked foods are skipped.
function replacementFor(product, a6) {
  const order = [
    ...product.swaps.filter(([, f]) => pref(a6, f) === 'like'),
    ...product.swaps.filter(([, f]) => usable(a6, f)),
    ...(DAIRY.includes(product.id) ? [] : GENERAL.filter(([, f]) => pref(a6, f) === 'like')),
    ...(DAIRY.includes(product.id) ? [] : GENERAL.filter(([, f]) => usable(a6, f))),
  ];
  return (order[0] || product.swaps[0])[0];
}

function easiestMeal(mealsTicked) {
  const order = ['lunch', 'breakfast', 'snacks', 'dinner'];
  const set = new Set(mealsTicked || []);
  return order.find((m) => set.has(m)) || 'lunch';
}

// A3 answers per place: 0 never, 1 rarely, 2 sometimes, 3 often, 4 most meals.
export const HOW_OFTEN = ['Never', 'Rarely', 'Sometimes', 'Often', 'Most meals'];

// The away-from-home place the plan should prepare for: the most frequent one, if it is "sometimes" or more.
function biggestPlaceAway(a3) {
  const entries = Object.entries(a3 || {}).filter(([k, v]) => k !== 'home' && v >= 2);
  if (!entries.length) return null;
  entries.sort((x, y) => y[1] - x[1]);
  return entries[0][0];
}

export function suggestIfThen(target, replacement, barrier, place, a4) {
  const n = target.name;
  if (barrier === 'cravings') return { if: `I crave ${n}`, then: `I'll have a plant-based option, like ${replacement}, instead` };
  if (place === 'takeout' || place === 'restaurant' || barrier === 'eatingout')
    return { if: "I'm ordering takeout or eating out", then: 'I will order the plant-based dish I picked in advance' };
  if (place === 'cafeteria') return { if: `the cafeteria's main dish has ${n}`, then: "I'll take the plant-based option, or bring lunch from home that day" };
  if (place === 'others' || a4 === 'other' || barrier === 'people')
    return { if: `someone else cooks a meal with ${n}`, then: `I'll fill up on the sides and ask for a ${n}-free portion next time` };
  if (barrier === 'time') return { if: "I'm tired and short on time", then: `I'll make a 15-minute meal with ${replacement}` };
  return { if: `I'm about to eat ${n} out of habit`, then: `I'll have a plant-based option, like ${replacement}, instead` };
}

// Every food named in the plan's text goes through these helpers, so anything marked
// "not for me" in A6 is left out.
const FOOD_WORDS = { tofu: 'tofu', tempeh: 'tempeh', seitan: 'seitan', lentil: 'lentils', bean: 'beans', peanut: 'peanut butter', soymilk: 'soy milk' };
const okFoods = (a6, ids) => ids.filter((id) => pref(a6, id) !== 'dislike');
const foodList = (a6, ids, joiner = 'and') => {
  const words = okFoods(a6, ids).map((id) => FOOD_WORDS[id]);
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} ${joiner} ${words[words.length - 1]}`;
};

function factFor(reason, a6) {
  if (reason === 'health') { const l = foodList(a6, ['bean', 'lentil', 'tofu']); return l ? `${cap(l)} bring protein along with fibre.` : 'Plant proteins bring fibre along with protein.'; }
  if (reason === 'money') { const l = foodList(a6, ['tofu', 'lentil', 'bean', 'peanut']); return l ? `${cap(l)} are among the cheapest proteins you can buy.` : 'Many plant proteins cost less than meat.'; }
  return FACTS[reason];
}

function secondReason(kind, a6) {
  if (kind === 'money') { const l = foodList(a6, ['bean', 'lentil', 'tofu']); return l ? `plant proteins like ${l} usually cost less than meat.` : 'many plant proteins cost less than meat.'; }
  return SECOND_REASON[kind];
}

const FACTS = {
  animals: 'Per serving, chicken, eggs and fish affect far more animals than beef or dairy.',
  climate: 'Plant proteins are the climate win. Swapping beef for chicken or fish cuts carbon but raises the number of animals affected; a plant swap does both.',
  newfoods: 'A short trial is a low-stakes way to find a few new dishes you actually like.',
  faith: 'Many food traditions have long-standing plant-based dishes worth exploring.',
  someone: "Changes are easier to keep when the people close to you know what you're trying.",
};

const SECOND_REASON = {
  animals: 'every serving you replace means fewer animals raised and killed for food.',
};

// [meal, A6 foods it relies on]. The first three the person hasn't marked "not for me" are shown.
const QUICK_MEALS = [
  ['Chickpea curry with microwave rice', ['chickpea']],
  ['Tofu and frozen-veg stir-fry with noodles', ['tofu']],
  ['Black bean tacos with salsa and avocado', ['bean']],
  ['Canned lentil soup with crusty bread', ['lentil']],
  ['Peanut noodles with frozen veg', ['peanut']],
  ['Hummus and falafel wrap with salad', ['hummus', 'chickpea']],
  ['Mushroom and spinach pasta', ['mushroom']],
  ['Tempeh and veg rice bowl', ['tempeh']],
];
const quickMeals = (a6) => QUICK_MEALS.filter(([, foods]) => foods.every((f) => pref(a6, f) !== 'dislike')).slice(0, 3).map(([m]) => m);

// Words that tie a dish from A5 to the product in it.
const DISH_WORDS = {
  chicken: ['chicken', 'nugget', 'wings'], turkey: ['turkey'], eggs: ['egg', 'omelet', 'frittata', 'quiche'],
  fish: ['fish', 'tuna', 'salmon', 'cod', 'sushi'], shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'shellfish', 'scallop'],
  pork: ['pork', 'bacon', 'ham', 'sausage', 'chorizo', 'pepperoni'], beef: ['beef', 'burger', 'steak', 'mince', 'bolognese', 'meatball'],
  milk: ['milk', 'yogurt', 'yoghurt', 'latte', 'smoothie', 'cereal'], cheese: ['cheese', 'pizza', 'lasagna', 'mac', 'quesadilla', 'toastie'],
};

function dishSwaps(dishes, target, replacement, a6) {
  const out = dishes.map((d) => {
    const low = d.toLowerCase();
    const prod = PRODUCTS.find((p) => p.id === target.id && DISH_WORDS[p.id].some((w) => low.includes(w)))
      || PRODUCTS.find((p) => DISH_WORDS[p.id].some((w) => low.includes(w)));
    if (!prod) return null;
    const swap = prod.id === target.id ? replacement : replacementFor(prod, a6);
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
          ...dishSwaps(dishes, target, replacement, a.a6),
          "Plan this week's meals on day 1, so you're not deciding when you're hungry.",
          'Decide now what you will do at your most tempting moment (that is your if-then line above).',
        ],
      };
    case 'cost':
      return {
        title: 'Keep it cheap',
        items: [
          foodList(a.a6, ['tofu', 'lentil', 'bean', 'peanut']) ? `Build meals around ${foodList(a.a6, ['tofu', 'lentil', 'bean', 'peanut'])}: they are among the cheapest proteins.` : 'Build meals around the cheapest plant proteins you like; check the price per portion, not per pack.',
          foodList(a.a6, ['lentil', 'bean'], 'or') ? `Cook a big pot of ${foodList(a.a6, ['lentil', 'bean'], 'or')} once and use it across several meals.` : 'Cook a big batch once and use it across several meals.',
        ],
      };
    case 'eatingout':
    case 'time':
      return {
        title: 'Make it easy when you eat out or are short on time',
        items: [
          `Write down two go-to plant-based orders at places you already use.`,
          ...quickMeals(a.a6).map((m) => `15-minute meal: ${m}.`),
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
          `Put a protein source${foodList(a.a6, ['tofu', 'tempeh', 'bean', 'lentil', 'seitan', 'soymilk'], 'or') ? ` (${foodList(a.a6, ['tofu', 'tempeh', 'bean', 'lentil', 'seitan', 'soymilk'], 'or')})` : ''} on the plate at every meal where you replace ${target.name}.`,
          `Eat enough: plant meals can be less filling at first, so add a portion of ${pref(a.a6, 'bean') === 'dislike' ? 'whole grains' : 'beans or whole grains'}.`,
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

// Dose levels, smallest first. Cut-one-food style: 3 meals over two weeks → one meal type → full cut.
// One-meal style: 3 days a week → every day.
export const CUT_LEVELS = ['three', 'mealtype', 'full'];
export const MEAL_LEVELS = ['3days', 'daily'];

function defaultLevel(style, stage, target) {
  if (style === 'meal') return stage === 'pre-decision' ? '3days' : 'daily';
  if (stage === 'pre-decision') return 'three';
  if (stage === 'pre-action' && !(target.c2 && target.c2 <= 2)) return 'mealtype';
  return 'full';
}

// ov (optional) overrides the default plan: { style: 'one'|'meal', targetId, level } — used by
// the "Not for me right now" alternatives and the menu.
export function buildPlan(a, ov = {}) {
  const ranking = rankProducts(a);
  if (!ranking.length) return { ranking, target: null };

  const style = ov.style || (a.d2 === 'one' || !a.d2 ? 'one' : 'meal'); // older answers ('several', 'days') map to the meal style
  const picked = ov.targetId ? ranking.find((r) => r.id === ov.targetId) : null;
  const slot = style === 'meal' ? (picked ? slotForFood(a, ranking, picked) : chooseSlot(a, ranking)) : null;
  const target = slot?.target || picked || ranking[0];
  const second = ranking[1] || null;
  const stage = a.d1 || 'pre-action';
  const days = 14; // every plan is a two-week trial
  const replacement = replacementFor(target, a.a6);
  const meal = slot ? slot.meal : easiestMeal(a.a2?.[target.id]);
  const barrier = topBarrier(a.c3);
  const place = biggestPlaceAway(a.a3);
  const n = target.name;

  const levels = style === 'meal' ? MEAL_LEVELS : CUT_LEVELS;
  const level = levels.includes(ov.level) ? ov.level : defaultLevel(style, stage, target);
  let dose;
  let full = false;
  let servingsReplaced = null;
  const weeks = days / 7;
  let impactLine = null;
  let smallerStep;
  if (style === 'meal') {
    const perWeek = level === '3days' ? 3 : 7;
    dose = perWeek === 7 ? `make ${meal} plant-based every day` : `make ${meal} plant-based ${perWeek} days a week`;
    smallerStep = perWeek === 7 ? `make ${meal} plant-based 3 days a week` : `make ${meal} plant-based 2 days a week`;
    const counted = slot.items.filter((x) => x.r.tier === 'High').length ? slot.items.filter((x) => x.r.tier === 'High') : slot.items;
    const parts = counted.map((x) => ({ name: x.r.name, n: Math.round((x.servings * perWeek) / 7) })).filter((x) => x.n > 0);
    if (parts.length) {
      impactLine = `That’s about ${parts.map((x, i) => (i === 0 ? `${x.n} serving${x.n === 1 ? '' : 's'} of ${x.name}` : `${x.n} of ${x.name}`)).join(parts.length > 2 ? ', ' : ' and ')} a week replaced with plant foods.`;
    }
  } else if (level === 'three') {
    dose = `replace ${n} at 3 meals`;
    servingsReplaced = 3;
    smallerStep = `replace ${n} at 2 meals`;
  } else if (level === 'mealtype') {
    dose = `skip ${n} at ${meal}`;
    smallerStep = `replace ${n} at 3 meals over the next two weeks`;
  } else {
    dose = `skip ${n} completely`;
    full = true;
    servingsReplaced = target.servings * weeks;
    smallerStep = `skip ${n} at ${meal} only`;
  }
  if (servingsReplaced) impactLine = `That’s about ${fmtN(servingsReplaced)} serving${servingsReplaced === 1 ? '' : 's'} replaced with plant foods.`;

  const framing = [];
  if ((a.b4 || 0) >= 4) {
    framing.push(target.tier === 'High'
      ? `Per serving, ${n} is among the animal products that affect the most animals, so this is where your change counts most.`
      : `You picked a change that counts for animals. Keeping it plant-based (not swapping to chicken or fish) is what makes it count.`);
  }
  const reasons = a.b2 || [];
  if (reasons.length === 1 && reasons[0] === 'health') {
    framing.push(`A second reason worth keeping in mind: ${secondReason((a.b4 || 0) >= 3 ? 'animals' : 'money', a.a6)}`);
  }
  if (stage === 'pre-decision' && a.b3 && factFor(a.b3, a.a6) && !(a.b3 === 'animals' && (a.b4 || 0) >= 4)) framing.push(factFor(a.b3, a.a6));

  const notes = [];
  if (stage === 'action' && second) notes.push(`Optional add-on: also try it with ${second.name}.`);
  if (stage === 'post-action' && a.c4 === 'gaveup' && a.c4why) notes.push(`Last time: "${a.c4why}". Build your if-then line around that moment.`);
  if (stage === 'pre-decision') notes.push('No pledge needed: this is just an experiment.');
  // Stepping-stone rules: a plan that does not target the highest-impact product checks
  // chicken, egg and fish servings at days 7 and 14, and offers a small step on that product at day 14.
  const topImpact = ranking.reduce((m, r) => (r.impact > m.impact ? r : m), ranking[0]);
  const inPlan = slot ? slot.items.map((x) => x.r.id) : [target.id];
  const steppingStone = inPlan.includes(topImpact.id) ? null : topImpact;
  let checkins = (a.d5 || []).map(Number);
  if (steppingStone) {
    checkins = [...new Set([...checkins, 7, 14])];
    notes.push(`This is a first step. ${cap(topImpact.name)} has the biggest impact in your diet, so your day-14 check-in will suggest a small step on it too.`);
    notes.push('A slower start is fine: people who change gradually are as likely to keep going as people who change fast.');
  }
  if (a.d4 === 'yes') notes.push(a.d4what ? `You have ${a.d4what} coming up. Start after it.` : 'Something is changing your routine soon. Start after it.');

  return {
    ranking, target, second, stage, style, level, days, replacement, meal, barrier, place, full,
    dose, servingsReplaced, impactLine, smallerStep,
    options: replacementOptions(target, a.a6),
    daily: style === 'meal'
      ? { question: `Was ${meal} plant-based today?`, good: 'yes' }
      : { question: `Did you eat ${n} today?`, good: 'no' },
    ifThen: suggestIfThen(target, replacement, barrier, place, a.a4),
    support: {
      ...supportModule(barrier, target, replacement, a),
      secondary: (a.c3 || []).includes('cost') && barrier !== 'cost'
        ? (foodList(a.a6, ['tofu', 'lentil', 'bean', 'peanut']) ? `On a budget? ${cap(foodList(a.a6, ['tofu', 'lentil', 'bean', 'peanut']))} are among the cheapest proteins.` : null) : null,
    },
    framing, notes,
    steppingStone,
    slotHasHigh: slot ? slot.high > 0 : null,
    slotFor: slot && picked ? picked : null, // meal plan built around a food picked from the menu or an alternative
    mealKnown: !slot || !String(slot.meal).startsWith('the meal'),
    steppingMeal: steppingStone ? easiestMeal(a.a2?.[steppingStone.id]) : null,
    checkins: checkins.sort((x, y) => x - y),
  };
}

// The meal slot for a one-meal plan built around a chosen food: the A2 meal where it is eaten
// with the most High-tier servings (dinner if A2 was skipped for it).
function slotForFood(a, ranking, food) {
  const meals = a.a2?.[food.id] || [];
  const all = chooseSlotsList(a, ranking).filter((sl) => meals.includes(sl.meal));
  if (all.length) return { ...all[0], target: food };
  // A2 was skipped for this food, so name the meal by the food rather than guess one.
  return { meal: `the meal where you usually have ${food.name}`, items: [{ r: food, servings: food.servings }], high: food.tier === 'High' ? food.servings : 0, target: food };
}

function chooseSlotsList(a, ranking) {
  return MEALS.map((meal) => {
    const items = ranking
      .filter((r) => (a.a2?.[r.id] || []).includes(meal))
      .map((r) => ({ r, servings: r.servings / a.a2[r.id].length }));
    const high = items.filter((x) => x.r.tier === 'High').reduce((s, x) => s + x.servings, 0);
    const weighted = items.reduce((s, x) => s + x.servings * x.r.weight, 0);
    return { meal, items, high, weighted };
  }).filter((sl) => sl.items.length).sort((x, y) => y.high - x.high || y.weighted - x.weighted);
}

/* ---------- "Not for me right now" ---------- */

export const REJECT_REASONS = [
  ['hard', 'Too hard'],
  ['keep', "I don't want to give up that food"],
  ['routine', "Doesn't fit my routine"],
];

// One alternative per reason. Returns an override for buildPlan, or null when there is
// nothing left to offer (then the menu is shown).
export function alternativeFor(a, ov, reason) {
  const plan = buildPlan(a, ov);
  const { ranking, target, style, level } = plan;
  const nextFood = ranking[ranking.indexOf(ranking.find((r) => r.id === target.id)) + 1] || null;
  if (reason === 'routine') return style === 'meal' ? { style: 'one' } : { style: 'meal' };
  if (reason === 'hard') {
    const levels = style === 'meal' ? MEAL_LEVELS : CUT_LEVELS;
    const i = levels.indexOf(level);
    if (i > 0) return { style, targetId: target.id, level: levels[i - 1] };
  }
  // 'keep', or 'hard' at the smallest dose: the next-ranked food at its normal dose.
  return nextFood ? { style: 'one', targetId: nextFood.id } : null;
}

// After a second "not for me": the top 3 foods, each in both styles.
export function menuOptions(a) {
  const ranking = rankProducts(a);
  return ranking.slice(0, 3).map((r) => ({
    food: r,
    choices: ['one', 'meal'].map((style) => {
      const ov = { style, targetId: r.id };
      return { ov, plan: buildPlan(a, ov) };
    }),
  }));
}

// D2 "one meal plant-based": the A2 meal slot with the most High-tier servings a week.
// A product's servings are split evenly across the meals ticked for it.
function chooseSlot(a, ranking) {
  const slots = MEALS.map((meal) => {
    const items = ranking
      .filter((r) => (a.a2?.[r.id] || []).includes(meal))
      .map((r) => ({ r, servings: r.servings / a.a2[r.id].length }));
    const high = items.filter((x) => x.r.tier === 'High').reduce((s, x) => s + x.servings, 0);
    const weighted = items.reduce((s, x) => s + x.servings * x.r.weight, 0);
    return { meal, items, high, weighted };
  }).filter((sl) => sl.items.length);
  if (!slots.length) return { meal: 'dinner', items: [{ r: ranking[0], servings: 0 }], target: ranking[0] };
  slots.sort((x, y) => y.high - x.high || y.weighted - x.weighted);
  const best = slots[0];
  const target = [...best.items].sort((x, y) => y.servings * y.r.weight - x.servings * x.r.weight)[0].r;
  return { ...best, target };
}

function fmtN(x) { return Number.isInteger(x) ? String(x) : x.toFixed(1); }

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
