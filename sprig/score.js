// Sprig scoring: pure functions, no DOM. Imported by app.js and testable in Node.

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
    // Ties (within rounding) go to the easier food: same expected good, better odds of a first win.
    .sort((x, y) => (Math.abs(y.score - x.score) > 1e-9 ? y.score - x.score : 0) || y.ease - x.ease || (y.liked - x.liked) || y.impact - x.impact);
}

// The short questionnaire asks C2 and A2 only about someone's top foods: those eaten 3+ times a
// week, ranked by servings × weight before ease is known (ties keep the list's order).
export function topFoods(a1, n) {
  return PRODUCTS.map((p) => ({ p, impact: servings(a1?.[p.id]) * p.weight, s: servings(a1?.[p.id]) }))
    .filter((x) => x.s >= 4)
    .sort((x, y) => y.impact - x.impact)
    .slice(0, n)
    .map((x) => x.p.id);
}

export function topBarrier(c3) {
  const picked = new Set(c3 || []);
  return BARRIER_ORDER.find((b) => picked.has(b)) || null;
}

// Plant proteins that work in most dishes, used after the product-specific swaps.
// Dairy gets only its own swaps: tofu or lentils are no stand-in for milk or cheese.
const DAIRY = ['milk', 'cheese'];
const GENERAL = [['tofu', 'tofu'], ['tempeh', 'tempeh'], ['seitan', 'seitan'], ['lentils', 'lentil'], ['beans', 'bean'], ['chickpeas', 'chickpea']];

// The short questionnaire's "Which of these do you already like?": 8 plant foods, so there's plenty
// to choose from. The food affecting the most animals in their week gets its own swaps first, then
// the plant foods most people know (dairy alternatives first for milk and cheese).
const POPULAR = ['tofu', 'chickpea', 'bean', 'lentil', 'mushroom', 'hummus', 'peanut', 'plantmeat', 'tempeh', 'seitan', 'oatmilk', 'soymilk', 'plantyogurt', 'plantcheese', 'nutyeast', 'jackfruit'];
const DAIRY_ALTS = ['oatmilk', 'soymilk', 'plantyogurt', 'plantcheese', 'nutyeast'];
export const LIKE_COUNT = 8;
export function likeOptions(a1) {
  const top = PRODUCTS.filter((p) => servings(a1?.[p.id]) > 0).sort((x, y) => servings(a1[y.id]) * y.weight - servings(a1[x.id]) * x.weight)[0];
  return top ? likeOptionsFor(top) : [];
}
export function likeOptionsFor(product) {
  const ids = [...new Set(product.swaps.map(([, f]) => f))];
  for (const f of [...(DAIRY.includes(product.id) ? DAIRY_ALTS : []), ...POPULAR]) if (!ids.includes(f)) ids.push(f);
  return ids.slice(0, LIKE_COUNT);
}

const usable = (a6, f) => pref(a6, f) !== 'dislike';
// One label per plant food ("marinated tofu" and "tofu" would share a recipe), in order.
const labels = (xs) => { const seen = new Set(); return xs.filter(([l, f]) => !seen.has(f || l) && seen.add(f || l)).map(([l]) => l); };
// When every swap for a food is marked "not for me": other plant foods, still leaving those out.
const FALLBACK = [['hummus', 'hummus'], ['beans', 'bean'], ['lentils', 'lentil'], ['chickpeas', 'chickpea'], ['peanut butter', 'peanut'], ['mushrooms', 'mushroom'], ['plant-based meat', 'plantmeat'], ['tempeh', 'tempeh'], ['seitan', 'seitan']];
const fallbackOptions = (a6) => { const l = labels(FALLBACK.filter(([, f]) => usable(a6, f))); return l.length ? l.slice(0, 3) : ['other plant-based foods you enjoy']; };
// Breakfast and snacks need lighter ideas than tempeh or seitan.
const LIGHT_MEAL = [['tofu scramble', 'tofu'], ['peanut butter on toast', 'peanut'], ['plant-based yogurt', 'plantyogurt'], ['oats with soy milk', 'soymilk'], ['beans on toast', 'bean'], ['hummus', 'hummus']];

// Plant-based ideas to show for the target: foods marked 'like' first (product swaps, then
// general proteins), then unmarked ones. Foods marked 'dislike' are left out.
function replacementOptions(product, a6) {
  const all = [...product.swaps, ...(DAIRY.includes(product.id) ? [] : GENERAL)];
  const out = labels([...all.filter(([, f]) => pref(a6, f) === 'like'), ...all.filter(([, f]) => usable(a6, f))]);
  return (out.length ? out : fallbackOptions(a6)).slice(0, 4);
}

// Ideas for a whole plant-based meal: proteins that make a meal (liked first), plus one swap for the
// meal's top food when that's dairy (oat milk alone isn't a lunch).
function mealOptions(product, a6, meal) {
  const pool = meal === 'breakfast' || meal === 'snacks' ? LIGHT_MEAL : GENERAL;
  const mains = labels([...pool.filter(([, f]) => pref(a6, f) === 'like'), ...pool.filter(([, f]) => usable(a6, f))]).slice(0, 3);
  const own = DAIRY.includes(product.id) ? labels(product.swaps.filter(([, f]) => usable(a6, f))).slice(0, 1) : [];
  const out = [...new Set([...mains, ...own])];
  return out.length ? out : replacementOptions(product, a6);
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
  return order[0] ? order[0][0] : fallbackOptions(a6)[0];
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

// "How do you usually have it?": where and in what, for the two foods most likely to be in the plan
// (where: food → PLACES ids; dishes: food → dish ids below). It replaces the general A3 grid, which
// older answers and plan codes may still hold.
export const HOW_COUNT = 2;
// The foods to ask about: eaten at all, ranked like rankProducts (servings × weight × ease, ease²
// for pre-decision) but without the "liked" tie-break, so ticking likes on the same page can't
// reorder them. C2 not yet answered counts as a middle rating.
export function planFoods(a, n = HOW_COUNT) {
  const pow = a.d1 === 'pre-decision' ? 2 : 1;
  return PRODUCTS.map((p, i) => {
    const s = servings(a.a1?.[p.id]);
    const c2 = s >= 4 ? a.c2?.[p.id] : null;
    const impact = s * p.weight;
    const ease = c2 ? (6 - c2) / 5 : 0.6;
    return { id: p.id, i, impact, ease, score: impact * ease ** pow };
  }).filter((x) => x.impact > 0).sort((x, y) => (Math.abs(y.score - x.score) > 1e-9 ? y.score - x.score : 0) || y.ease - x.ease || y.impact - x.impact || x.i - y.i).slice(0, n).map((x) => x.id);
}

// Per food: [id, option label, how it reads in a sentence, swaps, optional tap-to-ask question].
// A swap is [label, plant food it relies on (null: nothing to dislike), recipe for this dish]; with no
// recipe of its own it uses recipeFor(label). Every food also has "Something else".
const MB = 'https://minimalistbaker.com/', RPL = 'https://rainbowplantlife.com/', NC = 'https://www.noracooks.com/', LIV = 'https://lovingitvegan.com/';
const R = {
  crispyTofu: `${MB}quick-easy-crispy-tofu/`, falafel: `${MB}easy-vegan-falafel/`, shawarma: `${MB}chickpea-shawarma-sandwich/`,
  crispyChickpeas: `${MB}garlicky-kale-salad-with-crispy-chickpeas/`, bakedTofu: `${MB}italian-herb-crispy-baked-tofu/`,
  tofuStirFry: `${RPL}tofu-stir-fry/`, tikka: `${RPL}tofu-tikka-masala/`,
  frittata: `${MB}easy-egg-free-frittata/`, burrito: `${RPL}the-best-vegan-breakfast-burritos/`, tempehSausage: `${MB}spicy-tempeh-breakfast-sausage/`,
  friedRice: `${MB}easy-vegan-fried-rice/`, chili: `${RPL}vegan-chili/`, lentilLoaf: `${NC}lentil-loaf/`, beanBurger: `${LIV}vegan-black-bean-burgers/`,
  lentilTacos: `${RPL}lentil-tacos/`, tempehTacos: `${RPL}tempeh-tacos/`, portobello: `${MB}portobello-steaks-avocado-chimichurri/`,
  mac: `${RPL}crispy-baked-vegan-mac-and-cheese/`, cashewCream: `${RPL}guide-to-making-the-best-cashew-cream/`, burritoBowl: `${RPL}vegan-burrito-bowl/`,
  dahl: `${NC}red-lentil-dahl/`, curry: `${LIV}vegan-chickpea-curry/`,
};
export const DISHES = {
  chicken: [
    ['wraps', 'Sandwiches or wraps', 'chicken sandwiches and wraps', [['crispy tofu', 'tofu', R.crispyTofu], ['falafel', 'chickpea', R.falafel], ['chickpea shawarma', 'chickpea', R.shawarma], ['plant-based chicken', 'plantmeat']]],
    ['salads', 'Salads', 'chicken salads', [['crispy chickpeas', 'chickpea', R.crispyChickpeas], ['baked tofu', 'tofu', R.bakedTofu], ['tempeh', 'tempeh']]],
    ['stirfry', 'Stir-fries or curries', 'chicken stir-fries and curries', [['tofu', 'tofu', R.tofuStirFry], ['chickpeas', 'chickpea', R.curry], ['seitan', 'seitan']]],
    ['nuggets', 'Burgers, nuggets or tenders', 'chicken burgers and nuggets', [['crispy tofu', 'tofu', R.crispyTofu], ['plant-based nuggets', 'plantmeat'], ['seitan', 'seitan']]],
    ['roast', 'Roasted or grilled, with sides', 'roast or grilled chicken', [['marinated tofu', 'tofu'], ['seitan', 'seitan'], ['tempeh', 'tempeh']]],
    ['bowls', 'Pasta, rice or grain bowls', 'chicken pasta and bowls', [['baked tofu', 'tofu', R.bakedTofu], ['chickpeas', 'chickpea'], ['lentils', 'lentil']]],
  ],
  turkey: [
    ['sandwich', 'Sandwiches (deli slices)', 'turkey sandwiches', [['smoked tofu', 'tofu'], ['hummus', 'hummus'], ['plant-based deli slices', 'plantmeat']]],
    ['mince', 'Ground: burgers, meatballs or chili', 'ground turkey', [['beans', 'bean', R.chili], ['lentils', 'lentil'], ['plant-based mince', 'plantmeat']]],
    ['roast', 'Roast turkey', 'roast turkey', [['a lentil loaf', 'lentil', R.lentilLoaf], ['seitan', 'seitan']]],
  ],
  eggs: [
    ['scrambled', 'Scrambled or fried', 'scrambled or fried eggs', [['tofu scramble', 'tofu'], ['a chickpea-flour omelette', 'chickpea']]],
    ['omelette', 'Omelettes or frittatas', 'omelettes and frittatas', [['a chickpea-flour frittata', 'chickpea', R.frittata], ['tofu scramble', 'tofu']]],
    ['sandwich', 'Breakfast sandwiches or burritos', 'egg breakfast sandwiches and burritos', [['a tofu scramble burrito', 'tofu', R.burrito], ['tempeh breakfast sausage', 'tempeh', R.tempehSausage], ['black beans', 'bean']]],
    ['boiled', 'Boiled, on toast or in salads', 'boiled eggs', [['hummus', 'hummus'], ['smashed chickpeas', 'chickpea'], ['baked tofu', 'tofu', R.bakedTofu]]],
    ['rice', 'In fried rice or noodles', 'eggs in fried rice and noodles', [['tofu', 'tofu', R.friedRice], ['edamame', null]]],
    ['baking', 'In baking', 'eggs in baking', [['flax eggs', null], ['mashed banana or applesauce', null]], 'How do I replace eggs in baking?'],
  ],
  fish: [
    ['sushi', 'Sushi or poke', 'sushi and poke', [['avocado or cucumber rolls', null], ['marinated tofu', 'tofu']], 'What sushi can I get without fish?'],
    ['tuna', 'Tuna sandwiches or salads', 'tuna sandwiches and salads', [['chickpea "tuna"', 'chickpea'], ['hummus', 'hummus']]],
    ['fillets', 'Fillets with sides', 'fish fillets', [['marinated tofu', 'tofu'], ['tempeh', 'tempeh'], ['crispy chickpeas', 'chickpea', R.crispyChickpeas]]],
    ['fried', 'Fried, or in tacos', 'fried fish and fish tacos', [['crispy tofu', 'tofu', R.crispyTofu], ['tempeh', 'tempeh', R.tempehTacos], ['black beans', 'bean']]],
    ['curry', 'Curries or stews', 'fish curries and stews', [['chickpeas', 'chickpea', R.curry], ['tofu', 'tofu', R.tikka], ['lentils', 'lentil', R.dahl]]],
  ],
  shellfish: [
    ['stirfry', 'Stir-fries or fried rice', 'shrimp stir-fries and fried rice', [['tofu', 'tofu', R.tofuStirFry], ['edamame', null], ['king oyster mushrooms', 'mushroom']]],
    ['pasta', 'Pasta or paella', 'shrimp pasta and paella', [['king oyster mushrooms', 'mushroom'], ['white beans', 'bean'], ['chickpeas', 'chickpea']]],
    ['fried', 'Fried, tempura or in tacos', 'fried shrimp and shrimp tacos', [['crispy tofu', 'tofu', R.crispyTofu], ['plant-based shrimp', 'plantmeat'], ['vegetable tempura', null]]],
    ['sushi', 'Sushi or poke', 'shrimp sushi and poke', [['avocado or cucumber rolls', null], ['marinated tofu', 'tofu']], 'What sushi can I get without fish or shrimp?'],
    ['curry', 'Curries, soups or stews', 'shrimp curries and soups', [['chickpeas', 'chickpea', R.curry], ['tofu', 'tofu', R.tikka]]],
  ],
  pork: [
    ['bacon', 'Bacon', 'bacon', [['smoked tempeh', 'tempeh'], ['plant-based bacon', 'plantmeat'], ['mushroom "bacon"', 'mushroom']]],
    ['sausage', 'Sausages', 'sausages', [['plant-based sausage', 'plantmeat'], ['tempeh sausage', 'tempeh', R.tempehSausage]]],
    ['ham', 'Ham in sandwiches', 'ham sandwiches', [['smoked tofu', 'tofu'], ['hummus', 'hummus'], ['plant-based deli slices', 'plantmeat']]],
    ['pulled', 'Pulled pork, ribs or chops', 'pulled pork and chops', [['jackfruit', 'jackfruit'], ['seitan', 'seitan'], ['smoked tofu', 'tofu']]],
    ['stirfry', 'Stir-fries, dumplings or noodles', 'pork stir-fries and dumplings', [['tofu', 'tofu', R.tofuStirFry], ['mushrooms', 'mushroom'], ['plant-based mince', 'plantmeat']]],
  ],
  beef: [
    ['burgers', 'Burgers', 'burgers', [['a black bean burger', 'bean', R.beanBurger], ['a plant-based burger', 'plantmeat'], ['a portobello burger', 'mushroom']]],
    ['tacos', 'Tacos or burritos', 'beef tacos and burritos', [['lentils', 'lentil', R.lentilTacos], ['black beans', 'bean', R.burritoBowl], ['plant-based mince', 'plantmeat']]],
    ['mince', 'Mince in pasta, chili or lasagna', 'beef mince in pasta and chili', [['lentils', 'lentil'], ['beans', 'bean', R.chili], ['plant-based mince', 'plantmeat']]],
    ['steak', 'Steak or roast beef', 'steak and roast beef', [['portobello mushrooms', 'mushroom', R.portobello], ['seitan', 'seitan'], ['marinated tofu', 'tofu']]],
    ['stew', 'Stews, curries or stir-fries', 'beef stews and stir-fries', [['seitan', 'seitan'], ['mushrooms', 'mushroom'], ['chickpeas', 'chickpea', R.curry]]],
  ],
  milk: [
    ['coffee', 'In coffee or tea', 'milk in coffee or tea', [['oat milk', 'oatmilk'], ['soy milk', 'soymilk']], 'Which plant milk works best in coffee or tea?'],
    ['cereal', 'With cereal or oats', 'milk with cereal', [['soy milk', 'soymilk'], ['oat milk', 'oatmilk']], 'Which plant milk is best with cereal or oats?'],
    ['yogurt', 'Yogurt', 'yogurt', [['plant-based yogurt', 'plantyogurt']], 'Which plant-based yogurts are good to try?'],
    ['smoothie', 'Smoothies', 'smoothies', [['soy milk', 'soymilk'], ['plant-based yogurt', 'plantyogurt'], ['peanut butter', 'peanut']]],
    ['cooking', 'In cooking or baking', 'milk in cooking and baking', [['soy milk', 'soymilk'], ['oat milk', 'oatmilk']], 'How do I swap milk in cooking and baking?'],
  ],
  cheese: [
    ['sandwich', 'Sandwiches or toasties', 'cheese sandwiches', [['hummus', 'hummus'], ['plant-based cheese', 'plantcheese']]],
    ['pizza', 'Pizza', 'pizza', [['plant-based cheese', 'plantcheese'], ['a loaded veggie pizza without cheese', null]]],
    ['pasta', 'Pasta, mac and cheese or lasagna', 'cheesy pasta', [['a cashew mac and cheese', 'nutyeast', R.mac], ['cashew cream', null, R.cashewCream], ['plant-based cheese', 'plantcheese']]],
    ['mexican', 'Tacos, burritos or quesadillas', 'cheese in tacos and burritos', [['guacamole', null], ['beans', 'bean', R.burritoBowl], ['plant-based cheese', 'plantcheese']]],
    ['snack', 'Snacks, crackers or salads', 'cheese snacks', [['hummus', 'hummus'], ['peanut butter', 'peanut'], ['nuts', null]]],
  ],
};
// The plant foods each dish recipe uses, so none is linked to someone who marked one "not for me".
const DISH_RECIPE_FOODS = {
  [R.crispyTofu]: ['tofu'], [R.falafel]: ['chickpea'], [R.shawarma]: ['chickpea', 'hummus'], [R.crispyChickpeas]: ['chickpea'],
  [R.bakedTofu]: ['tofu'], [R.tofuStirFry]: ['tofu'], [R.tikka]: ['tofu', 'plantyogurt'],
  [R.frittata]: ['chickpea', 'bean', 'plantcheese'], [R.burrito]: ['tofu'], [R.tempehSausage]: ['tempeh'], [R.friedRice]: ['tofu', 'peanut'],
  [R.chili]: ['bean', 'plantcheese'], [R.lentilLoaf]: ['lentil', 'mushroom'], [R.beanBurger]: ['bean'], [R.lentilTacos]: ['lentil', 'mushroom', 'nutyeast'],
  [R.tempehTacos]: ['tempeh', 'plantyogurt'], [R.portobello]: ['mushroom'], [R.mac]: ['nutyeast'], [R.cashewCream]: ['nutyeast'],
  [R.burritoBowl]: ['bean'], [R.dahl]: ['lentil'], [R.curry]: ['chickpea'],
};
export const DISH_OPTIONS = Object.fromEntries(Object.entries(DISHES).map(([id, ds]) => [id, [...ds.map(([v, l]) => [v, l]), ['other', 'Something else']]]));

// Where the plan should prepare for: the first away-from-home place they have the target in, in
// this order; 'home' if they only have it at home; else the older A3 answer.
const AWAY = ['takeout', 'restaurant', 'cafeteria', 'others'];
export function placeFor(a, target) {
  const w = a.where?.[target.id];
  if (Array.isArray(w) && w.length) return AWAY.find((k) => w.includes(k)) || (w.includes('home') ? 'home' : null);
  return biggestPlaceAway(a.a3);
}

// Swap ideas for the dishes they usually have the target in (up to 3): two each, liked foods first,
// none they marked "not for me".
export function dishIdeas(a, target) {
  const picked = new Set(a.dishes?.[target.id] || []);
  const ok = (f) => !f || pref(a.a6, f) !== 'dislike';
  return (DISHES[target.id] || []).filter(([id]) => picked.has(id)).slice(0, 3).map(([id, label, short, swaps, ask]) => {
    const usable = swaps.filter(([, f]) => ok(f));
    const order = [...usable.filter(([, f]) => f && pref(a.a6, f) === 'like'), ...usable];
    const seen = new Set();
    const ideas = order.filter(([l]) => !seen.has(l) && seen.add(l)).slice(0, 2).map(([l, , url]) => ({
      idea: l, recipe: (url && DISH_RECIPE_FOODS[url].every(ok) ? url : null) || recipeFor(l, a.a6),
    }));
    return ideas.length ? { id, label, short, ideas, ask: ask || `Give me an easy plant-based version of my ${short}` } : null;
  }).filter(Boolean);
}

// A tip for where they usually have the target, put first in the plan's tips.
export function whereTip(place, target) {
  const n = target.name;
  return {
    takeout: `Pick a go-to plant-based order at the places you usually get ${n} from.`,
    restaurant: 'Before you eat out, look at the menu and pick a plant-based dish, so it’s an easy choice.',
    cafeteria: 'Check the cafeteria’s plant-based option first. On days there isn’t one, bring lunch from home.',
    others: `Tell whoever cooks what you’re trying, and ask for a portion without ${n}.`,
  }[place] || null;
}

// The check-in's "What has been hard?" answer: one id or several (tick any). The tip goes to the one
// that matters most, in the same order as the plan's (topBarrier).
export function hardBarrier(hard) {
  const picked = (Array.isArray(hard) ? hard : hard ? [hard] : []).filter((x) => x !== 'nothing');
  return topBarrier(picked);
}
const BARRIER_TIP_LEAD = {
  dontknow: 'For knowing what to eat', time: 'For busy days', cost: 'For keeping costs down', eatingout: 'For eating out',
  people: 'For meals with others', nutrition: 'For protein', unwell: 'For easing in', standout: 'For standing out less', cravings: 'For cravings',
};
// The check-in tip, using how they usually have the food (their dish and where) when they told us.
export function checkinTip(a, p, barrier) {
  const dish = (p.dishIdeas || [])[0];
  const idea = dish?.ideas?.[0]?.idea;
  const place = placeFor(a, p.target);
  if (dish && idea) {
    if (barrier === 'cravings') return { if: `I crave ${dish.short}`, then: `I'll have ${idea} instead` };
    if (barrier === 'eatingout' || (barrier === 'dontknow' && (place === 'takeout' || place === 'restaurant')))
      return { if: `I'm ordering ${dish.short}`, then: `I'll get ${idea} instead` };
    if (barrier === 'dontknow' || barrier === 'time') return { if: `I'd usually have ${dish.short}`, then: `I'll have ${idea} instead` };
  }
  return suggestIfThen(p.target, p.replacement, barrier, place, a.a4);
}

export function suggestIfThen(target, replacement, barrier, place, a4) {
  const n = target.name;
  if (barrier === 'cravings') return { if: `I crave ${n}`, then: `I'll have ${replacement} or another plant-based option` };
  if (place === 'takeout' || place === 'restaurant' || barrier === 'eatingout')
    return { if: "I'm ordering takeout or eating out", then: "I'll order the plant-based dish I picked out beforehand" };
  if (place === 'cafeteria') return { if: `the cafeteria's main dish has ${n}`, then: "I'll take the plant-based option, or bring lunch from home that day" };
  if (place === 'others' || a4 === 'other' || barrier === 'people')
    return { if: `someone else cooks a meal with ${n}`, then: `I'll fill up on the sides and ask for a ${n}-free portion next time` };
  if (barrier === 'time') return { if: "I'm tired and short on time", then: `I'll make a quick meal with ${replacement}` };
  return { if: `I'm about to eat ${n} out of habit`, then: `I'll have ${replacement} or another plant-based option` };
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
  climate: 'Plant foods are better for the climate. Swapping beef for chicken or fish lowers emissions but means more animals; switching to plants helps on both counts.',
  newfoods: 'Two weeks is a good excuse to find a few new dishes you actually like.',
  faith: 'Many food traditions have long-standing plant-based dishes worth exploring.',
  someone: "It's easier to keep a change going when the people close to you know about it.",
};

const SECOND_REASON = {
  animals: 'every serving you replace means fewer animals raised and killed for food.',
};

// [meal, A6 foods it relies on]. The first three the person hasn't marked "not for me" are shown.
// Quick meals: [name, A6 foods it relies on, recipe, minutes, site]. All links checked Dec 2026;
// every recipe linked anywhere is rated 4.7+ stars from 40+ ratings (see RATINGS).
// The first three the person hasn't marked "not for me" are shown.
const QUICK_MEALS = [
  ['Creamy chickpea curry', ['chickpea'], 'https://lovingitvegan.com/vegan-chickpea-curry/', 25, 'Loving It Vegan'],
  ['Tofu pad thai', ['tofu'], 'https://www.noracooks.com/vegan-pad-thai/', 30, 'Nora Cooks'],
  ['Spicy plantain and black bean tacos', ['bean'], 'https://minimalistbaker.com/spicy-plantain-black-bean-tacos/', 20, 'Minimalist Baker'],
  ['Red lentil dahl', ['lentil'], 'https://www.noracooks.com/red-lentil-dahl/', 30, 'Nora Cooks'],
  ['Thai peanut noodles', ['peanut'], 'https://www.noracooks.com/peanut-noodles/', 15, 'Nora Cooks'],
  ['Chickpea tacos', ['chickpea'], 'https://rainbowplantlife.com/chickpea-tacos/', 20, 'Rainbow Plant Life'],
  ['Creamy mushroom pasta', ['mushroom'], 'https://lovingitvegan.com/vegan-mushroom-pasta/', 30, 'Loving It Vegan'],
  ['BBQ tempeh', ['tempeh'], 'https://rainbowplantlife.com/bbq-tempeh/', 20, 'Rainbow Plant Life'],
];
// Quick meals: none with a "not for me" food; meals made only of foods they like come first, then
// the rest in list order (a "not sure" food is allowed, as for swap ideas).
const notLiked = (a6, foods) => foods.filter((f) => pref(a6, f) !== 'like').length;
const quickMeals = (a6) => QUICK_MEALS.filter(([, foods]) => foods.every((f) => pref(a6, f) !== 'dislike'))
  .map((m, i) => [m, i]).sort(([x, i], [y, j]) => notLiked(a6, x[1]) - notLiked(a6, y[1]) || i - j).map(([m]) => m).slice(0, 3)
  .map(([name, , url, mins, site]) => `[${name}](${url}) (${mins} min, ${site})`);

// Recipes for swap ideas: label → [recipe, A6 foods it uses]. A recipe is only linked when none of
// its foods is marked "not for me" (the lentil bolognese has mushrooms, for example).
const RECIPES = {
  'tofu': ['https://rainbowplantlife.com/marinated-tofu/', ['tofu']],
  'marinated tofu': ['https://rainbowplantlife.com/marinated-tofu/', ['tofu']],
  'tofu scramble': ['https://www.noracooks.com/tofu-scramble/', ['tofu', 'nutyeast']],
  'chickpea "tuna"': ['https://www.noracooks.com/chickpea-tuna-salad/', ['chickpea']],
  'chickpeas': ['https://lovingitvegan.com/vegan-chickpea-curry/', ['chickpea']],
  'seitan': ['https://www.noracooks.com/vegan-chicken/', ['seitan', 'nutyeast']],
  'tempeh': ['https://rainbowplantlife.com/bbq-tempeh/', ['tempeh']],
  'smoked tempeh': ['https://rainbowplantlife.com/tempeh-bacon/', ['tempeh']],
  'jackfruit': ['https://minimalistbaker.com/bbq-jackfruit-sandwiches-with-avocado-slaw/', ['jackfruit']],
  'lentils': ['https://minimalistbaker.com/vegan-bolognese-with-mushrooms-red-lentils/', ['lentil', 'mushroom']],
  'beans': ['https://minimalistbaker.com/spicy-plantain-black-bean-tacos/', ['bean']],
  'hummus': ['https://www.noracooks.com/hummus/', ['hummus', 'chickpea']],
};

// Star rating and number of ratings on each recipe page, checked Dec 2026. Only recipes with
// 4.7+ stars from 40+ ratings are linked; a test enforces this. Chickpea-flour omelette and
// king oyster "scallops" have no recipe that meets the bar yet, so they stay unlinked.
export const RATINGS = {
  'https://lovingitvegan.com/vegan-chickpea-curry/': [4.89, 51],
  'https://www.noracooks.com/vegan-pad-thai/': [4.89, 86],
  'https://minimalistbaker.com/spicy-plantain-black-bean-tacos/': [4.92, 48],
  'https://www.noracooks.com/red-lentil-dahl/': [4.94, 283],
  'https://www.noracooks.com/peanut-noodles/': [4.95, 69],
  'https://rainbowplantlife.com/chickpea-tacos/': [4.96, 149],
  'https://lovingitvegan.com/vegan-mushroom-pasta/': [4.91, 108],
  'https://rainbowplantlife.com/bbq-tempeh/': [5, 51],
  'https://rainbowplantlife.com/marinated-tofu/': [4.89, 79],
  'https://www.noracooks.com/tofu-scramble/': [4.96, 492],
  'https://www.noracooks.com/chickpea-tuna-salad/': [4.99, 88],
  'https://www.noracooks.com/vegan-chicken/': [4.93, 81],
  'https://rainbowplantlife.com/tempeh-bacon/': [4.94, 79],
  'https://minimalistbaker.com/bbq-jackfruit-sandwiches-with-avocado-slaw/': [4.86, 194],
  'https://minimalistbaker.com/vegan-bolognese-with-mushrooms-red-lentils/': [4.96, 44],
  'https://www.noracooks.com/hummus/': [4.99, 76],
  // Dish ideas ("How do you usually have it?"), checked Dec 28, 2026.
  'https://minimalistbaker.com/quick-easy-crispy-tofu/': [4.82, 79],
  'https://minimalistbaker.com/easy-vegan-falafel/': [4.73, 237],
  'https://minimalistbaker.com/chickpea-shawarma-sandwich/': [4.93, 94],
  'https://minimalistbaker.com/garlicky-kale-salad-with-crispy-chickpeas/': [4.74, 163],
  'https://minimalistbaker.com/italian-herb-crispy-baked-tofu/': [4.92, 59],
  'https://rainbowplantlife.com/tofu-stir-fry/': [4.95, 158],
  'https://www.noracooks.com/vegan-butter-chicken/': [4.96, 275],
  'https://rainbowplantlife.com/tofu-tikka-masala/': [4.95, 317],
  'https://minimalistbaker.com/easy-egg-free-frittata/': [4.83, 45],
  'https://rainbowplantlife.com/the-best-vegan-breakfast-burritos/': [4.99, 156],
  'https://minimalistbaker.com/spicy-tempeh-breakfast-sausage/': [4.72, 63],
  'https://minimalistbaker.com/easy-vegan-fried-rice/': [4.82, 440],
  'https://rainbowplantlife.com/vegan-chili/': [4.96, 661],
  'https://www.noracooks.com/lentil-loaf/': [4.9, 65],
  'https://lovingitvegan.com/vegan-black-bean-burgers/': [4.94, 58],
  'https://rainbowplantlife.com/lentil-tacos/': [4.94, 63],
  'https://rainbowplantlife.com/tempeh-tacos/': [4.92, 87],
  'https://minimalistbaker.com/portobello-steaks-avocado-chimichurri/': [4.85, 155],
  'https://rainbowplantlife.com/crispy-baked-vegan-mac-and-cheese/': [4.91, 261],
  'https://rainbowplantlife.com/guide-to-making-the-best-cashew-cream/': [4.99, 192],
  'https://rainbowplantlife.com/vegan-burrito-bowl/': [4.95, 99],
};
export const ALL_RECIPE_URLS = () => [...QUICK_MEALS.map((m) => m[2]), ...Object.values(RECIPES).map((r) => r[0]), ...Object.values(DISHES).flat().flatMap((d) => d[3].map((w) => w[2]).filter(Boolean))];

// The recipe link for a swap idea, or null.
export function recipeFor(label, a6) {
  const r = RECIPES[label];
  return r && r[1].every((f) => pref(a6, f) !== 'dislike') ? r[0] : null;
}
const linked = (label, a6) => (recipeFor(label, a6) ? `[${label}](${recipeFor(label, a6)})` : label);

// Words that tie a dish from A5 to the product in it.
const DISH_WORDS = {
  chicken: ['chicken', 'nugget', 'wings'], turkey: ['turkey'], eggs: ['egg', 'omelet', 'frittata', 'quiche'],
  fish: ['fish', 'tuna', 'salmon', 'cod', 'sushi'], shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'shellfish', 'scallop'],
  pork: ['pork', 'bacon', 'ham', 'sausage', 'chorizo', 'pepperoni'], beef: ['beef', 'burger', 'steak', 'mince', 'bolognese', 'meatball'],
  milk: ['milk', 'yogurt', 'yoghurt', 'latte', 'smoothie', 'cereal'], cheese: ['cheese', 'pizza', 'lasagna', 'mac', 'quesadilla', 'toastie'],
};

// Swaps that aren't cooked in place of meat (you don't make a chicken curry "with hummus"): for these,
// suggest a different meal built around them instead.
const NOT_DROP_IN = /hummus|peanut butter|nutritional yeast|other plant-based foods/;

function dishSwaps(dishes, target, replacement, a6) {
  const out = dishes.map((d) => {
    const low = d.toLowerCase();
    const prod = PRODUCTS.find((p) => p.id === target.id && DISH_WORDS[p.id].some((w) => low.includes(w)))
      || PRODUCTS.find((p) => DISH_WORDS[p.id].some((w) => low.includes(w)));
    if (!prod) return null;
    // Another food's dish: a swap that cooks in its place if there's one they'd eat (plant-based cheese on pizza, not hummus).
    const swap = prod.id === target.id ? replacement
      : (prod.swaps.find(([l, f]) => usable(a6, f) && !NOT_DROP_IN.test(l)) || [replacementFor(prod, a6)])[0];
    return NOT_DROP_IN.test(swap)
      ? `${cap(d)}: on those days, try a different meal built around ${linked(swap, a6)}.`
      : `${cap(d)}: make it the same way, with ${linked(swap, a6)} instead of ${prod.name}.`;
  }).filter(Boolean);
  if (out.length) return out;
  return [NOT_DROP_IN.test(replacement)
    ? `On days you’d usually have ${target.name}, try a meal built around ${linked(replacement, a6)} instead.`
    : `Take a few dishes you often make with ${target.name} and make them the same way with ${linked(replacement, a6)}.`];
}

// The where tip goes first, standing in for the general "go-to order" tip.
function withWhereTip(mod, tip) {
  if (!tip) return mod;
  return { ...mod, items: [tip, ...mod.items.filter((t) => !t.startsWith('Pick a go-to plant-based order'))] };
}

function supportModule(barrier, target, replacement, a) {
  const dishes = (a.a5 || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 3);
  switch (barrier) {
    case 'dontknow':
    case 'cravings':
      return {
        title: 'Ideas for what to eat',
        items: [
          ...dishSwaps(dishes, target, replacement, a.a6),
          "Plan the week's meals at the start, so you're not deciding when you're already hungry.",
          'Think about when you’ll be most tempted and what you’ll do then.',
        ],
      };
    case 'cost':
      return {
        title: 'Keep it cheap',
        items: [
          foodList(a.a6, ['tofu', 'lentil', 'bean', 'peanut']) ? `${cap(foodList(a.a6, ['tofu', 'lentil', 'bean', 'peanut']))} are some of the cheapest proteins around, so they’re good to build meals on.` : 'Compare plant proteins by price per portion rather than per pack. Some are much cheaper than they look.',
          foodList(a.a6, ['lentil', 'bean'], 'or') ? `Cooking a big pot of ${foodList(a.a6, ['lentil', 'bean'], 'or')} once covers several meals.` : 'Cooking one big batch covers several meals.',
        ],
      };
    case 'eatingout':
    case 'time':
      return {
        title: 'For busy days and eating out',
        items: [
          'Pick a go-to plant-based order at two places you already go to.',
          ...quickMeals(a.a6).map((m) => `Quick meal: ${m}`),
        ],
      };
    case 'people':
      return {
        title: 'Getting the people around you on board',
        items: ['Tell someone you live or eat with what you’re trying, and ask them to back you up.', 'Find an online group of people making the same change.'],
      };
    case 'unwell':
    case 'nutrition':
      return {
        title: 'Feeling full and well',
        items: [
          `Have some protein${foodList(a.a6, ['tofu', 'tempeh', 'bean', 'lentil', 'seitan', 'soymilk'], 'or') ? `, like ${foodList(a.a6, ['tofu', 'tempeh', 'bean', 'lentil', 'seitan', 'soymilk'], 'or')},` : ''} at every meal where you’d normally have ${target.name}.`,
          `Plant meals can feel less filling at first, so add an extra portion of ${pref(a.a6, 'bean') === 'dislike' ? 'whole grains' : 'beans or whole grains'}.`,
          'If you decide to go further, it’s worth checking in with a doctor or dietitian.',
        ],
      };
    case 'standout':
      return {
        title: 'Keep it low-key',
        items: [
          'If anyone asks, “I’m trying something for a couple of weeks” is plenty.',
          'When ordering, just ask for the dish without it, or pick the plant-based option.',
          `If it goes well, you might start saying “I don’t eat ${target.name}.” People who see a change as part of who they are tend to keep it.`,
        ],
      };
    default:
      return {
        title: 'Getting started',
        items: ["Plan the week's meals at the start.", `Keep ${replacement} in the kitchen so the swap is the easy choice.`],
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
// The "cheapest proteins" point can come from the framing (saving money) and the tips (cost): say it once.
function noRepeat(framing, support) {
  if (!framing.some((f) => /cheapest proteins/.test(f))) return support;
  return { ...support, items: support.items.filter((i) => !/cheapest proteins/.test(i)), secondary: support.secondary && /cheapest proteins/.test(support.secondary) ? null : support.secondary };
}

export function buildPlan(a, ov = {}) {
  const ranking = rankProducts(a);
  if (!ranking.length) return { ranking, target: null };

  let style = ov.style || (a.d2 === 'one' || !a.d2 ? 'one' : 'meal'); // older answers ('several', 'days') map to the meal style
  const picked = ov.targetId ? ranking.find((r) => r.id === ov.targetId) : null;
  // With no meals ticked for a food, a meal-based change would have to guess the meal, so it's
  // a count instead: "replace fish at 3 meals".
  const mealsOf = (r) => (a.a2?.[r.id] || []).length > 0;
  let ovLevel = ov.level;
  if (style === 'meal' && picked && !mealsOf(picked)) { style = 'one'; ovLevel = 'three'; }
  const slot = style === 'meal' ? (picked ? slotForFood(a, ranking, picked) : chooseSlot(a, ranking)) : null;
  const target = slot?.target || picked || ranking[0];
  // The next food to suggest: the best-ranked one this plan doesn't already cover.
  const covered = slot ? slot.items.map((x) => x.r.id) : [target.id];
  const second = ranking.find((r) => !covered.includes(r.id)) || null;
  const stage = a.d1 || 'pre-action';
  const days = 14; // every plan is a two-week trial
  const replacement = replacementFor(target, a.a6);
  const meal = slot ? slot.meal : easiestMeal(a.a2?.[target.id]);
  const barrier = topBarrier(a.c3);
  const place = placeFor(a, target);
  const n = target.name;

  const levels = style === 'meal' ? MEAL_LEVELS : CUT_LEVELS;
  let level = levels.includes(ovLevel) ? ovLevel : defaultLevel(style, stage, target);
  if (style === 'one' && level === 'mealtype' && !mealsOf(target)) level = 'three';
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
      impactLine = `That’s about ${parts.map((x, i) => (i === 0 ? `${x.n} serving${x.n === 1 ? '' : 's'} of ${x.name}` : `${x.n} of ${x.name}`)).join(parts.length > 2 ? ', ' : ' and ')} a week swapped for plant foods.`;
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
    smallerStep = mealsOf(target) ? `skip ${n} at ${meal} only` : `replace ${n} at 3 meals`;
  }
  if (servingsReplaced) impactLine = `That’s about ${fmtN(servingsReplaced)} serving${servingsReplaced === 1 ? '' : 's'} swapped for plant foods.`;

  const framing = [];
  if ((a.b4 || 0) >= 4) {
    framing.push(target.tier === 'High'
      ? `Serving for serving, ${n} ${/s$| and /.test(n) ? 'affect' : 'affects'} more animals than most other animal products, so this is where a change does the most good.`
      : `This helps animals as long as what you eat instead is plant-based, not chicken or fish.`);
  }
  const reasons = a.b2 || [];
  if (reasons.length === 1 && reasons[0] === 'health') {
    framing.push(`Another reason to keep in mind: ${secondReason((a.b4 || 0) >= 3 ? 'animals' : 'money', a.a6)}`);
  }
  if (stage === 'pre-decision' && a.b3 && factFor(a.b3, a.a6) && !(a.b3 === 'animals' && (a.b4 || 0) >= 4)) framing.push(factFor(a.b3, a.a6));

  const notes = [];
  if (stage === 'action' && second) notes.push(`If you want to go further, you could do the same with ${second.name}.`);
  if (stage === 'post-action' && a.c4 === 'gaveup' && a.c4why) notes.push(`Last time, you said this got in the way: “${a.c4why}.” It’s worth planning around that.`);
  if (stage === 'pre-decision') notes.push('There’s no commitment here. Think of it as an experiment.');
  // Stepping-stone rules: a plan that does not target the highest-impact product checks
  // chicken, egg and fish servings at days 7 and 14, and offers a small step on that product at day 14.
  const topImpact = ranking.reduce((m, r) => (r.impact > m.impact ? r : m), ranking[0]);
  const inPlan = slot ? slot.items.map((x) => x.r.id) : [target.id];
  const steppingStone = inPlan.includes(topImpact.id) ? null : topImpact;
  if (steppingStone) {
    notes.push('Sprig works one change at a time. After two weeks, if this is going well, you can pick a next step.');
  }
  if (a.d4 === 'yes') notes.push(a.d4what ? `You mentioned ${a.d4what} coming up, so it might be easier to start after that.` : 'You mentioned a change to your routine coming up, so it might be easier to start after that.');

  return {
    ranking, target, second, stage, style, level, days, replacement, meal, barrier, place, full,
    dose, servingsReplaced, impactLine, smallerStep,
    options: style === 'meal' ? mealOptions(target, a.a6, meal) : replacementOptions(target, a.a6),
    ifThen: suggestIfThen(target, replacement, barrier, place, a.a4),
    dishIdeas: dishIdeas(a, target),
    support: noRepeat(framing, {
      ...withWhereTip(supportModule(barrier, target, replacement, a), whereTip(place, target)),
      secondary: (a.c3 || []).includes('cost') && barrier !== 'cost'
        ? (foodList(a.a6, ['tofu', 'lentil', 'bean', 'peanut']) ? `If cost matters, ${foodList(a.a6, ['tofu', 'lentil', 'bean', 'peanut'])} are some of the cheapest proteins around.` : null) : null,
    }),
    framing, notes,
    steppingStone,
    slotHasHigh: slot ? slot.high > 0 : null,
    slotFor: slot && picked ? picked : null, // meal plan built around a food picked from the menu or an alternative
    mealKnown: !slot || !String(slot.meal).startsWith('the meal'),
    steppingMeal: steppingStone ? easiestMeal(a.a2?.[steppingStone.id]) : null,
    slotItems: slot ? slot.items.map((x) => ({ id: x.r.id, servings: x.servings })) : null,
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
  const alt = alternativeForRaw(a, ov, reason);
  const plan = buildPlan(a, ov);
  if (alt && buildPlan(a, alt).dose === plan.dose) {
    const nextFood = plan.ranking.find((r) => r.id !== plan.target.id);
    return nextFood ? { style: 'one', targetId: nextFood.id } : null;
  }
  return alt;
}
function alternativeForRaw(a, ov, reason) {
  const plan = buildPlan(a, ov);
  const { ranking, target, style, level } = plan;
  // The best-ranked food other than the one they turned down (a meal plan's food needn't be the top one).
  const nextFood = ranking.find((r) => r.id !== target.id) || null;
  if (reason === 'routine') return style === 'meal' ? { style: 'one' } : { style: 'meal' };
  if (reason === 'hard') {
    const smaller = smallerLevel(a, { style, targetId: target.id, level });
    if (smaller) return smaller;
  }
  // 'keep', or 'hard' at the smallest dose: the next-ranked food at its normal dose.
  return nextFood ? { style: 'one', targetId: nextFood.id } : null;
}

// After a second "not for me": the top 3 foods, each in both styles at its smallest step
// (they've just said no twice), leaving out any dose they've already turned down.
export const MENU_LEVEL = { one: 'three', meal: '3days' };
export function menuOptions(a, rejected = []) {
  const no = new Set(rejected);
  return rankProducts(a).map((r) => {
    const seen = new Set();
    const choices = ['one', 'meal'].map((style) => {
      const ov = { style, targetId: r.id, level: MENU_LEVEL[style] };
      return { ov, plan: buildPlan(a, ov) };
    }).filter(({ plan }) => !no.has(plan.dose) && !seen.has(plan.dose) && seen.add(plan.dose));
    return { food: r, choices };
  }).filter((m) => m.choices.length).slice(0, 3);
}
// Doses they've said "not for me" to, from the choice log.
export const rejectedDoses = (state) => (state.choiceLog || []).filter((e) => e.type === 'reject' || e.type === 'reject-next').map((e) => e.dose);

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

/* ---------- Weekly check-ins, habits and next changes ---------- */

// A change: { id, ov, stepFor? } where ov is a buildPlan override ({ style, targetId, level })
// or { hidden: key } for the last steps (animal products inside other foods).
// A weekly check-in: { changes: { [changeId]: { stick, c2? } }, more: [ids] | ['none'],
//   changedSince: bool (a change was added, made smaller or swapped since the last check-in),
//   offer?: 'yes' | 'notyet' | 'happy' }.

export const ON_TRACK = 3; // "mostly" or "all the way"
export const HIDDEN = [
  ['baked', 'eggs and dairy in baked goods'],
  ['butter', 'butter'],
  ['gelatin', 'gelatin'],
];

const onTrack = (ci) => Object.values(ci.changes || {}).every((c) => c.stick >= ON_TRACK);
const noMore = (ci) => !(ci.more || []).some((x) => x !== 'none');
const sustainable = (ci) => ci.sustain !== 'no';
const nothingHard = (ci) => Object.values(ci.changes || {}).every((c) => c.c2 != null && c.c2 <= 3); // ease 3 or lower // "Not really" at the week-2 check-in holds offers back

// Whether to ask "Ready to add another change?" at check-in i (0-based).
export function offerDue(checkins, i) {
  const now = checkins[i], prev = checkins[i - 1];
  if (!now || !prev) return false;
  if (checkins.slice(0, i).some((c) => c.offer === 'happy')) return false;
  const lastNotYet = checkins.slice(0, i).map((c, j) => (c.offer === 'notyet' ? j : -1)).filter((j) => j >= 0).pop();
  if (lastNotYet != null && i < lastNotYet + 2) return false;
  return onTrack(now) && onTrack(prev) && noMore(now) && noMore(prev) && sustainable(now) && sustainable(prev) && nothingHard(now) && !now.changedSince && !prev.changedSince;
}

// The 1-based week of a change at each of its check-ins, and the week it became a habit (or null):
// C2 is asked from week 2; a habit = C2 of 1-2 and on track three weeks in a row, no earlier than week 6.
export function habitWeek(entries) {
  for (let k = 6; k <= entries.length; k += 1) {
    const last3 = entries.slice(k - 3, k);
    if (last3.every((e) => e && e.stick >= ON_TRACK && e.c2 != null && e.c2 <= 2)) return k;
  }
  return null;
}
export const askEaseFromWeek = 2;

// Weekly servings each change replaces, per food.
function replaced(a, change) {
  if (change.ov?.hidden) return {};
  const p = buildPlan(a, change.ov || {});
  if (!p.target) return {};
  if (p.style === 'meal') {
    const perWeek = p.level === '3days' ? 3 : 7;
    return Object.fromEntries((p.slotItems || []).map((x) => [x.id, (x.servings * perWeek) / 7]));
  }
  const t = p.target;
  if (p.level === 'full') return { [t.id]: t.servings };
  if (p.level === 'mealtype') return { [t.id]: t.servings / ((a.a2?.[t.id] || []).length || 3) };
  return { [t.id]: Math.min(t.servings, 1.5) }; // 3 meals over two weeks
}

// Each food's weekly servings once the active changes are taken off.
export function remainingServings(a, changes) {
  const base = Object.fromEntries(PRODUCTS.map((p) => [p.id, servings(a.a1?.[p.id])]));
  for (const c of changes) {
    for (const [id, s] of Object.entries(replaced(a, c))) base[id] = Math.max(0, base[id] - s);
  }
  return base;
}

// Vitamin B12: once someone no longer eats meat or fish (counting their changes), a short factual
// line on getting B12, which plant foods don't provide. Shared by the web page and the connector.
export const MEAT_FISH_IDS = ['chicken', 'turkey', 'fish', 'shellfish', 'pork', 'beef'];
export const B12_NOTE = 'Plant foods don’t provide vitamin B12, so if you eat little or no meat, fish, eggs or dairy, get it from fortified foods (some plant milks, cereals and nutritional yeast) or a supplement.';
export function b12Note(a, changes) {
  const rem = remainingServings(a, changes);
  return MEAT_FISH_IDS.some((id) => rem[id] > 0) ? null : B12_NOTE;
}

// "4 of 9 foods": foods never eaten, or now cut fully, count as plant-based.
export function progress(a, changes) {
  const fullyCut = new Set(changes.filter((c) => !c.ov?.hidden).map((c) => buildPlan(a, c.ov || {}))
    .filter((p) => p.target && p.style === 'one' && p.level === 'full').map((p) => p.target.id));
  const rem = remainingServings(a, changes);
  const done = PRODUCTS.filter((p) => fullyCut.has(p.id) || rem[p.id] <= 0).length;
  return { done, total: PRODUCTS.length };
}

const TIER_ORDER = ['High', 'Middle', 'Low'];

// Candidates for the next change, best first. c2new: C2 re-asked for the top 3 remaining foods.
// Each candidate: { ov, food, added, score, stepUp, changeId? }.
export function nextCandidates(a, changes, c2new = {}) {
  const style = a.d2 === 'meal' ? 'meal' : 'one';
  const rem = remainingServings(a, changes);
  const a2 = { ...a, d1: 'action', c2: { ...(a.c2 || {}), ...c2new } }; // no ease² from here on
  const ranking = rankProducts(a2);
  const easeOf = (id) => { const c = c2new[id] ?? a.c2?.[id]; return c ? (6 - c) / 5 : 0.6; };
  const byFood = Object.fromEntries(ranking.map((r) => [r.id, r]));
  const out = [];

  // Step-ups on earlier changes: three -> one meal type -> full; 3 days a week -> every day.
  for (const c of changes) {
    if (c.ov?.hidden) continue;
    const p = buildPlan(a, c.ov || {});
    if (!p.target) continue;
    const f = p.target;
    if (p.style === 'meal' && p.level === '3days') {
      const added = (p.slotItems || []).reduce((s, x) => s + (x.servings * 4) / 7 * byId[x.id].weight, 0);
      out.push({ ov: { ...c.ov, style: 'meal', targetId: f.id, level: 'daily' }, food: f, added, score: added * easeOf(f.id), stepUp: true, changeId: c.id });
    } else if (p.style === 'one' && p.level !== 'full' && rem[f.id] > 0) {
      const level = p.level === 'three' ? 'mealtype' : 'full';
      const mealServ = f.servings / ((a.a2?.[f.id] || []).length || 3);
      const added = (level === 'full' ? rem[f.id] : Math.max(0, mealServ - 1.5)) * f.weight;
      out.push({ ov: { style: 'one', targetId: f.id, level }, food: f, added, score: added * easeOf(f.id), stepUp: true, changeId: c.id });
    }
  }
  // New foods: anything with servings left that no change targets yet.
  const targeted = new Set(changes.map((c) => c.ov?.targetId).filter(Boolean));
  for (const f of ranking) {
    if (targeted.has(f.id) || !(rem[f.id] > 0)) continue;
    const c2 = c2new[f.id] ?? a.c2?.[f.id];
    const level = style === 'meal' ? 'daily' : (c2 && c2 <= 2 ? 'full' : 'mealtype');
    const mealServ = f.servings / ((a.a2?.[f.id] || []).length || 3);
    const added = (style === 'meal' || level === 'mealtype' ? Math.min(rem[f.id], mealServ) : rem[f.id]) * f.weight;
    out.push({ ov: { style, targetId: f.id, level }, food: f, added, score: added * easeOf(f.id), stepUp: false });
  }
  // Work through High-tier foods first, then Middle, then Low.
  const tiers = out.map((x) => TIER_ORDER.indexOf(x.food.tier));
  const best = tiers.length ? Math.min(...tiers) : 0;
  return out.filter((x) => TIER_ORDER.indexOf(x.food.tier) === best)
    .sort((x, y) => y.score - x.score || (y.stepUp - x.stepUp));
}

// The next change to offer, or null when nothing is left.
export function nextChange(a, changes, c2new = {}) {
  // A stepping stone leads to the higher-impact food it stood in for.
  const targeted = new Set(changes.map((c) => c.ov?.targetId).filter(Boolean));
  const stone = changes.find((c) => c.stepFor && !targeted.has(c.stepFor));
  if (stone) {
    const c2 = c2new[stone.stepFor] ?? a.c2?.[stone.stepFor];
    const style = a.d2 === 'meal' ? 'meal' : 'one';
    return { ov: { style, targetId: stone.stepFor, level: style === 'meal' ? 'daily' : (c2 && c2 <= 2 ? 'full' : 'mealtype') }, stepUp: false };
  }
  const list = nextCandidates(a, changes, c2new);
  if (list.length) return list[0];
  const done = new Set(changes.map((c) => c.ov?.hidden).filter(Boolean));
  const hidden = HIDDEN.find(([k]) => !done.has(k));
  return hidden ? { ov: { hidden: hidden[0] }, stepUp: false } : null;
}

// Foods to re-ask C2 for before picking the next change: the top 3 with servings left.
export function reaskFoods(a, changes) {
  const rem = remainingServings(a, changes);
  return rankProducts({ ...a, d1: 'action' }).filter((r) => rem[r.id] > 0).slice(0, 3);
}

/* ---------- progress state helpers (shared by the web page and the MCP connector) ---------- */

// The saved state: { answers, startDate, override (first change's ov), extra (later changes),
// weekly (check-ins), pendingEvent, ifThen, choiceLog, ... }. These read or update it; neither
// surface keeps its own copy of these rules.

const capFirst = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Every active change, the first plan first.
export function changesList(state, today) {
  const first = buildPlan(state.answers, state.override || {});
  return [{ id: 'c1', ov: state.override || {}, start: state.startDate || today, stepFor: first.steppingStone?.id || null }, ...(state.extra || [])];
}
export const planFor = (a, c) => (c.ov?.hidden ? null : buildPlan(a, c.ov || {}));
export function changeLabel(a, c) {
  if (c.ov?.hidden) return `skip ${HIDDEN.find(([k]) => k === c.ov.hidden)[1]}`;
  return planFor(a, c).dose;
}
// A change's check-in entries, up to check-in `upTo` (0-based, inclusive; default all).
export function entriesFor(state, cid, upTo = Infinity) {
  return (state.weekly || []).slice(0, upTo + 1).filter((ci) => ci.changes?.[cid]).map((ci) => ci.changes[cid]);
}
export const weekOf = (state, cid) => entriesFor(state, cid).length + 1;
export const isHabit = (state, cid) => habitWeek(entriesFor(state, cid)) != null;

// Switch a change to a new override; counts as "added, made smaller or swapped".
export function setChangeOv(state, cid, ov) {
  if (cid === 'c1') { state.override = ov; state.ifThen = null; } else state.extra = (state.extra || []).map((c) => (c.id === cid ? { ...c, ov } : c));
  state.pendingEvent = true;
}
// One dose step smaller for a change, or null at the smallest dose.
export function smallerOv(a, c) {
  const p = planFor(a, c);
  if (!p) return null;
  return smallerLevel(a, { ...(c.ov || {}), style: p.style, targetId: p.target.id, level: p.level });
}
// Servings a change covers, per week.
function covered(a, ov) { return Object.values(replaced(a, { ov })).reduce((x, y) => x + y, 0); }
// The next level down that actually covers fewer servings ("skip eggs at breakfast" is no smaller
// for someone who only has eggs at breakfast), or null at the smallest.
export function smallerLevel(a, ov) {
  const levels = ov.style === 'meal' ? MEAL_LEVELS : CUT_LEVELS;
  const now = covered(a, ov);
  for (let i = levels.indexOf(ov.level) - 1; i >= 0; i -= 1) {
    const next = { ...ov, level: levels[i] };
    const p = buildPlan(a, next);
    if (p.level === levels[i] || ov.style === 'meal') if (covered(a, next) < now - 1e-9) return { style: p.style, targetId: p.target.id, level: p.level };
  }
  return null;
}

// One alternative for a proposed next change, picked by the "not for me" reason.
// An alternative that comes out as the same dose (a meal change for a food with no meals ticked
// is a count again) isn't one: then it's the next food.
export function nextAlternative(a, changes, c2new, cand, reason) {
  const p = buildPlan(a, cand.ov);
  const alt = nextAlternativeRaw(a, changes, c2new, cand, reason, p);
  if (alt && !alt.ov.hidden && buildPlan(a, alt.ov).dose === p.dose) return nextCandidates(a, changes, c2new).find((x) => x.food.id !== p.target.id) || null;
  return alt;
}
function nextAlternativeRaw(a, changes, c2new, cand, reason, p) {
  if (reason === 'routine') {
    const style = p.style === 'meal' ? 'one' : 'meal';
    const c2 = c2new[p.target.id] ?? a.c2?.[p.target.id];
    return { ov: { style, targetId: p.target.id, level: style === 'meal' ? 'daily' : (c2 && c2 <= 2 ? 'full' : 'mealtype') } };
  }
  if (reason === 'hard') {
    const smaller = smallerLevel(a, { ...cand.ov, style: p.style, targetId: p.target.id, level: p.level });
    if (smaller) return { ...cand, ov: { ...cand.ov, ...smaller } };
  }
  return nextCandidates(a, changes, c2new).find((x) => x.food.id !== p.target.id) || null;
}

// Start a next change (or step up an existing one). A pick that isn't the top candidate becomes a
// stepping stone to it. Returns the new change's label.
export function startChange(state, cand, today, c2new = {}) {
  const a = state.answers;
  const changes = changesList(state, today);
  const top = nextChange(a, changes, c2new);
  if (cand.changeId) setChangeOv(state, cand.changeId, cand.ov);
  else {
    const id = `c${(state.extra || []).length + 2}`;
    const stepFor = top && !top.ov.hidden && !cand.ov.hidden && top.ov.targetId !== cand.ov.targetId ? top.ov.targetId : null;
    state.extra = [...(state.extra || []), { id, ov: cand.ov, start: today, stepFor }];
    state.pendingEvent = true;
  }
  return changeLabel(a, { ov: cand.ov });
}

// The feedback for check-in i, as a list of items in display order. Each has `text`; some carry an
// action the surface can offer: `smaller` ({ changeId, ov, dose }) or
// `openPlan` (point them back to the tips in their plan).
export function checkinFeedback(state, i, today) {
  const a = state.answers;
  const r = state.weekly[i];
  const changes = changesList(state, today);
  const first = buildPlan(a, state.override || {});
  const items = [];
  const smallerFor = (c) => { const ov = smallerOv(a, c); return ov ? { changeId: c.id, ov, dose: buildPlan(a, ov).dose } : null; };
  for (const c of changes) {
    const e = r.changes?.[c.id];
    if (!e) continue;
    const name = changes.length > 1 ? `${capFirst(changeLabel(a, c))}: ` : '';
    if (e.stick >= ON_TRACK) items.push({ kind: 'stick', changeId: c.id, text: capFirst(`${name}${e.stick === 4 ? 'you stuck with it all the way this week.' : 'you mostly stuck with it this week.'}`) });
    else {
      const smaller = smallerFor(c);
      items.push({ kind: 'stick', changeId: c.id, smaller,
        text: capFirst(`${name}${e.stick === 2 ? 'about halfway there, which still counts.' : 'it hasn’t really happened yet, and that’s common.'}`) + (smaller ? ` A smaller step might help: ${smaller.dose}.` : '') });
    }
    if (e.c2 != null && e.c2 >= 4 && e.stick >= ON_TRACK) items.push({ kind: 'hard', changeId: c.id, text: `${changes.length > 1 ? capFirst(changeLabel(a, c)) : 'It'} still feels hard, so there’s no rush to add anything new. Give it a few more weeks.` });
    const upTo = entriesFor(state, c.id, i);
    if (habitWeek(upTo) === upTo.length) items.push({ kind: 'habit', changeId: c.id, text: `${capFirst(changeLabel(a, c))} is now a habit.` });
  }
  if (r.sustain === 'no') {
    const smaller = smallerFor(changes[0]);
    items.push({ kind: 'sustain', smaller, text: smaller
      ? `Thanks for being honest. A change only helps if you can keep it up, so it’s worth making it smaller. How about: ${smaller.dose}?`
      : 'Thanks for being honest. A change only helps if you can keep it up, so a different change might suit you better.' });
  } else if (r.sustain === 'tweaks') {
    items.push({ kind: 'sustain', openPlan: true, text: 'Small tweaks often make the difference. The tips in your plan are a good place to start.' });
  }
  const more = (r.more || []).filter((x) => x !== 'none').map((id) => byId[id]);
  if (more.length) items.push({ kind: 'more', text: `You’re eating more ${listJoin(more.map((x) => x.name))} than before. Try to fill the gap with plant foods rather than other animal products.` });
  else if (first.steppingStone && entriesFor(state, 'c1', i).length <= 2) items.push({ kind: 'more', text: 'And you’re not eating more chicken, eggs or fish to make up for it.' });
  const barrier = hardBarrier(r.hard);
  if (barrier === 'unwell') {
    items.push({ kind: 'tip', barrier, text: 'If a change made you feel unwell, talk to a doctor or dietitian before going further. Going at a slower pace can help too.' });
  } else if (barrier && first.target) {
    const it = checkinTip(a, first, barrier);
    items.push({ kind: 'tip', barrier, text: `${BARRIER_TIP_LEAD[barrier]}: “If ${it.if}, ${it.then}.”` });
  }
  return items;
}
