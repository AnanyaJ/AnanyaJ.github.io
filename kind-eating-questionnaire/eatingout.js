// Plantnight "Eating out near you": curated chain orders, the by-cuisine guide and the rules that pick
// what to show. Pure functions, no DOM; locations come from data/ (built by tools/build_eating_out.py).
import { remainingServings, servings, PRODUCTS } from './score.js?v=2026-12-01p';

// Orders were checked against each chain's own guide on the date given. `contains` lists animal
// foods in the order as asked for: 'cheese', 'milk', or 'dairy' (some dairy, unspecified).
// Empty = fully plant-based as ordered. No order contains meat or fish or is built around eggs.
// `replaces` = dish types it stands in for, matched against A5 dishes.
export const CHAINS = [
  {
    id: 'chipotle', name: 'Chipotle', category: 'bowl', view: 'quick',
    guide: 'https://www.chipotle.com/allergens', guideLabel: 'Chipotle allergens and dietary info',
    orders: [
      { name: 'Sofritas burrito bowl', ask: 'rice, beans, sofritas, fajita veggies, salsa and guacamole; no cheese, queso or sour cream', replaces: ['bowl', 'rice'], contains: [], checked: '2026-12-01' },
      { name: 'Veggie burrito', ask: 'rice, beans, fajita veggies, salsa and guacamole; no cheese, queso or sour cream', replaces: ['burrito', 'wrap'], contains: [], checked: '2026-12-01' },
      { name: 'Veggie tacos', ask: 'beans, fajita veggies, salsa, guacamole and cheese', replaces: ['taco'], contains: ['cheese'], checked: '2026-12-01' },
    ],
  },
  {
    id: 'sweetgreen', name: 'Sweetgreen', category: 'bowl', view: 'quick',
    guide: 'https://www.sweetgreen.com/nutrition/carmel', guideLabel: 'Sweetgreen nutrition and allergens (check your location’s page)',
    orders: [
      { name: 'Shroomami', ask: 'as it comes', replaces: ['bowl', 'salad', 'rice'], contains: [], checked: '2026-12-01' },
      { name: 'Hummus Crunch', ask: 'as it comes', replaces: ['salad', 'bowl'], contains: ['dairy'], checked: '2026-12-01' },
    ],
  },
  {
    id: 'taco_bell', name: 'Taco Bell', category: 'fastfood', view: 'quick',
    guide: 'https://www.tacobell.com/food/vegetarian', guideLabel: 'Taco Bell vegetarian menu (AVA certified)',
    orders: [
      { name: 'Black Bean Crunchwrap Supreme', ask: 'as it comes', replaces: ['crunchwrap', 'wrap', 'burrito'], contains: ['dairy'], checked: '2026-12-01' },
      { name: 'Bean Burrito', ask: 'as it comes', replaces: ['burrito'], contains: ['cheese'], checked: '2026-12-01' },
      { name: 'Veggie Bowl', ask: 'as it comes', replaces: ['bowl', 'rice'], contains: ['dairy'], checked: '2026-12-01' },
    ],
  },
  {
    id: 'panda_express', name: 'Panda Express', category: 'asian', view: 'quick',
    guide: 'https://www.pandaexpress.com/nutritioninformation', guideLabel: 'Panda Express nutrition and allergens',
    orders: [
      { name: 'Eggplant Tofu with steamed rice', ask: 'white or brown steamed rice', replaces: ['stir-fry', 'stir fry', 'rice', 'orange chicken', 'chinese'], contains: [], checked: '2026-12-01' },
      { name: 'Eggplant Tofu with Super Greens', ask: 'Super Greens as the side', replaces: ['bowl', 'stir-fry', 'stir fry'], contains: [], checked: '2026-12-01' },
    ],
  },
  {
    id: 'cheesecake_factory', name: 'The Cheesecake Factory', category: 'sitdown', view: 'sitdown',
    guide: 'https://www.thecheesecakefactory.com/veg', guideLabel: 'The Cheesecake Factory vegetarian items',
    orders: [
      { name: 'Margherita Flatbread Pizza', ask: 'as it comes', replaces: ['pizza', 'flatbread'], contains: ['cheese'], checked: '2026-12-01' },
      { name: 'Fresh Basil, Tomato and Cheese Flatbread Pizza', ask: 'as it comes', replaces: ['pizza', 'flatbread'], contains: ['cheese'], checked: '2026-12-01' },
      { name: 'Evelyn’s Favorite Pasta', ask: 'as it comes', replaces: ['pasta', 'spaghetti'], contains: ['dairy'], checked: '2026-12-01' },
    ],
  },
  {
    id: 'pf_changs', name: 'P.F. Chang’s', category: 'sitdown', view: 'sitdown',
    guide: 'https://www.pfchangs.com/docs/default-source/pdf/pfc-national-menu-allergens-holiday-2026.pdf', guideLabel: 'P.F. Chang’s allergen menu',
    orders: [
      { name: 'Buddha’s Feast (steamed)', ask: 'with steamed rice; ask them to confirm no egg or dairy', replaces: ['stir-fry', 'stir fry', 'chinese'], contains: [], checked: '2026-12-01' },
      { name: 'Ma Po Tofu', ask: 'with steamed rice; ask them to confirm no egg or dairy', replaces: ['tofu', 'stir-fry', 'stir fry', 'rice'], contains: [], checked: '2026-12-01' },
      { name: 'Veggie Lettuce Wraps', ask: 'ask them to confirm no egg or dairy', replaces: ['lettuce wrap', 'wrap'], contains: [], checked: '2026-12-01' },
    ],
  },
];
export const chainById = Object.fromEntries(CHAINS.map((c) => [c.id, c]));

// For independent restaurants. level: 'all' | 'vegetarian' (people who still eat meat or fish only)
// | 'plant' (people who eat no meat or fish only). No dish here is built around eggs.
export const CUISINES = [
  { id: 'indian', name: 'Indian', dishes: [['Chana masala', 'all'], ['Dal', 'all'], ['Aloo gobi', 'all'], ['Vegetable biryani', 'all']], ask: [['ghee, butter or cream', 'plant']] },
  { id: 'thai', name: 'Thai', dishes: [['Tofu or vegetable curry', 'all'], ['Vegetable pad see ew without egg', 'all']], ask: [['fish sauce and shrimp paste', 'all']] },
  { id: 'italian', name: 'Italian', dishes: [['Pasta pomodoro or arrabbiata', 'all'], ['Margherita pizza', 'vegetarian']], ask: [['anchovies', 'all'], ['cheese and butter', 'plant']] },
  { id: 'mexican', name: 'Mexican', dishes: [['Bean or vegetable burrito', 'all'], ['Vegetable enchiladas or tacos', 'all']], ask: [['lard in refried beans and chicken stock in rice', 'all'], ['cheese and sour cream', 'plant']] },
  { id: 'chinese', name: 'Chinese', dishes: [['Garlic eggplant', 'all'], ['Buddha’s delight', 'all'], ['Dry-fried green beans', 'all']], ask: [['pork in green beans or tofu dishes, and oyster sauce', 'all']] },
  { id: 'japanese', name: 'Japanese', dishes: [['Avocado or cucumber rolls', 'all'], ['Inari', 'all'], ['Vegetable tempura', 'all']], ask: [['dashi (often made with fish) in soups and sauces', 'all']] },
  { id: 'middle_eastern', name: 'Middle Eastern', dishes: [['Falafel', 'all'], ['Hummus', 'all'], ['Mujadara', 'all']], ask: [['yogurt sauces', 'plant']] },
  { id: 'ethiopian', name: 'Ethiopian', dishes: [['Vegetarian combo with lentils, chickpeas and greens', 'all']], ask: [['butter (niter kibbeh) in some dishes', 'plant']] },
];

export const NEAR_MILES = 3;
export const STALE_DAYS = 183; // orders older than about 6 months are hidden
const MEAT_FISH = ['chicken', 'turkey', 'fish', 'shellfish', 'pork', 'beef'];

// Shown to people who eat out a lot, or who said eating out gets in the way.
export function showEatingOut(a) {
  const a3 = a.a3 || {};
  return ['restaurant', 'takeout', 'cafeteria'].some((k) => (a3[k] ?? 0) >= 3) || (a.c3 || []).includes('eatingout');
}
export const cafeteriaEater = (a) => ((a.a3 || {}).cafeteria ?? 0) >= 3;

// 'vegetarian' while they still eat any meat or fish (after their changes), else 'plant'.
export function levelFor(a, changes = []) {
  const rem = remainingServings(a, changes);
  return MEAT_FISH.some((id) => rem[id] > 0) ? 'vegetarian' : 'plant';
}

// Foods they have cut through a change (ate them before, none left now).
export function cutFoods(a, changes = []) {
  const rem = remainingServings(a, changes);
  return new Set(PRODUCTS.filter((p) => servings(a.a1?.[p.id]) > 0 && rem[p.id] <= 0).map((p) => p.id));
}

const daysSince = (iso, today) => Math.round((Date.parse(today) - Date.parse(iso)) / 864e5);

export function ordersFor(chain, a, changes = [], today = new Date().toISOString().slice(0, 10)) {
  const level = levelFor(a, changes);
  const cut = cutFoods(a, changes);
  const dishes = (a.a5 || '').toLowerCase();
  return chain.orders
    .filter((o) => daysSince(o.checked, today) <= STALE_DAYS)
    .filter((o) => (level === 'plant' ? o.contains.length === 0 : true))
    .filter((o) => !o.contains.some((c) => (c === 'dairy' ? cut.has('cheese') || cut.has('milk') : cut.has(c))))
    .map((o) => ({ ...o, matchesDish: o.replaces.some((r) => dishes.includes(r)) }))
    .sort((x, y) => y.matchesDish - x.matchesDish);
}

export function milesBetween(p, q) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(q[0] - p[0]) / 2) ** 2 + Math.cos(r(p[0])) * Math.cos(r(q[0])) * Math.sin(r(q[1] - p[1]) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

// The nearest location of each chain, in miles, from a ZIP's coordinates and that prefix's places file.
export function nearestByChain(zipPoint, places) {
  const out = {};
  for (const [chain, pts] of Object.entries(places || {})) {
    out[chain] = Math.min(...pts.map((pt) => milesBetween(zipPoint, pt)));
  }
  return out;
}

// Which chains to show. nearby: { chainId: miles } or null when no ZIP was given.
// counts: US locations per chain (ranks chains when there is no ZIP).
export function pickChains(view, a, changes, nearby, counts = {}, today) {
  const usable = CHAINS.filter((c) => c.view === view && ordersFor(c, a, changes, today).length >= 2);
  if (view === 'sitdown') {
    if (!nearby) return [];
    return usable.filter((c) => nearby[c.id] != null && nearby[c.id] <= NEAR_MILES)
      .sort((x, y) => nearby[x.id] - nearby[y.id]).slice(0, 2)
      .map((c) => ({ chain: c, miles: nearby[c.id], orders: ordersFor(c, a, changes, today).slice(0, 3) }));
  }
  let ranked;
  if (nearby) ranked = usable.filter((c) => nearby[c.id] != null && nearby[c.id] <= NEAR_MILES).sort((x, y) => nearby[x.id] - nearby[y.id]);
  else ranked = [...usable].sort((x, y) => (counts[y.id] || 0) - (counts[x.id] || 0));
  const picked = [];
  for (const c of ranked) if (picked.length < 3 && !picked.some((p) => p.category === c.category)) picked.push(c);
  if (nearby) for (const c of ranked) if (picked.length < 3 && !picked.includes(c)) picked.push(c);
  return picked.map((c) => ({ chain: c, miles: nearby ? nearby[c.id] : null, orders: ordersFor(c, a, changes, today).slice(0, 3) }));
}

export function cuisineTips(cuisineId, level) {
  const c = CUISINES.find((x) => x.id === cuisineId);
  if (!c) return null;
  const fits = (l) => l === 'all' || l === level;
  return { name: c.name, dishes: c.dishes.filter(([, l]) => fits(l)).map(([d]) => d), ask: c.ask.filter(([, l]) => fits(l)).map(([t]) => t) };
}
