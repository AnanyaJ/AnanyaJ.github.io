// The test cases from the Sprig design doc (originally "Plate Check"). Run with: node --test sprig/score.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, alternativeFor, menuOptions, recipeFor, RATINGS, ALL_RECIPE_URLS, offerDue, habitWeek, nextChange, nextCandidates, progress, rankProducts } from './score.js';

// A1 frequency indexes: 0 → "0", 1 → "1–2", 2 → "3–5", 3 → "6–10", 4 → "11+"
const scores = (p) => Object.fromEntries(p.ranking.map((r) => [r.id, Math.round(r.score * 100) / 100]));
// Every plan must name a plant-based replacement ("plant-based X" counts as plant-based).
function plantReplacement(p) {
  assert.ok(p.replacement, 'plan names a replacement');
  assert.doesNotMatch(p.replacement.replace(/plant-based \w+/gi, ''), /chicken|turkey|\beggs?\b|fish|shrimp|shellfish|pork|bacon|beef|(?<!soy |oat )\bmilk\b|cheese/i,
    `replacement "${p.replacement}" is plant-based`);
}

const case1 = {
  a1: { chicken: 3, pork: 2, beef: 2 },
  a2: { chicken: ['lunch'] },
  c2: { chicken: 4, pork: 2, beef: 2 },
  d1: 'pre-action',
  d2: 'one',
};

test('1: impact beats ease; pre-action with C2 of 3+ gets one meal type', () => {
  const p = buildPlan(case1);
  assert.deepEqual(scores(p), { chicken: 32, pork: 9.6, beef: 3.2 });
  assert.equal(p.target.id, 'chicken');
  assert.equal(p.dose, 'skip chicken at lunch');
  assert.equal(p.days, 14);
  assert.equal(p.full, false);
  plantReplacement(p);
});

test('2: ease² for pre-decision; stepping-stone rules', () => {
  const p = buildPlan({ a1: { chicken: 2, pork: 2 }, c2: { chicken: 4, pork: 1 }, d1: 'pre-decision', d2: 'one' });
  assert.deepEqual(scores(p), { pork: 12, chicken: 6.4 });
  assert.equal(p.target.id, 'pork');
  assert.equal(p.dose, 'replace pork at 3 meals');
  assert.equal(p.steppingStone?.id, 'chicken');
  plantReplacement(p);
});

test('3: ease² applies only to pre-decision', () => {
  const p = buildPlan({ a1: { chicken: 2, pork: 2 }, c2: { chicken: 4, pork: 1 }, d1: 'pre-action', d2: 'one' });
  assert.deepEqual(scores(p), { chicken: 16, pork: 12 });
  assert.equal(p.target.id, 'chicken');
  // No meals ticked for chicken, so a count rather than a guessed meal
  assert.equal(p.dose, 'replace chicken at 3 meals');
  assert.equal(p.steppingStone, null);
  plantReplacement(p);
});

test('4: meal slot by High-tier servings; pre-decision 3 days; no portion halving', () => {
  const p = buildPlan({ a1: { eggs: 3, chicken: 2 }, a2: { eggs: ['breakfast'], chicken: ['dinner'] }, d1: 'pre-decision', d2: 'meal' });
  assert.equal(p.meal, 'breakfast');
  assert.equal(p.dose, 'make breakfast plant-based 3 days a week');
  assert.equal(p.days, 14);
  assert.equal(p.replacement, 'tofu scramble');
  assert.match(p.impactLine, /about 3 servings of eggs a week/);
  const text = [p.dose, p.impactLine, ...p.notes, ...p.support.items].join(' ');
  assert.doesNotMatch(text, /halve|portion/i);
});

test('5: substitution guardrail', () => {
  const p = buildPlan({ a1: { beef: 3, pork: 2 }, c2: { beef: 3, pork: 3 }, d1: 'action', d2: 'one' });
  assert.deepEqual(scores(p), { pork: 7.2, beef: 4.8 });
  assert.equal(p.target.id, 'pork');
  assert.equal(p.dose, 'skip pork completely');
  assert.equal(p.full, true);
  plantReplacement(p);
  assert.doesNotMatch(p.replacement, /chicken|fish|turkey|shrimp/i);
});

test('6: barrier priority', () => {
  const p = buildPlan({ ...case1, c3: ['cost', 'unwell'] });
  assert.equal(p.barrier, 'unwell');
  assert.match(p.support.items.join(' '), /protein/);
  assert.match(p.support.items.join(' '), /doctor or dietitian/);
  assert.match(p.support.secondary, /cheapest proteins/);
});

test('7: health-only adds a second reason; welfare framing needs B4 of 4–5', () => {
  const p = buildPlan({ ...case1, b2: ['health'], b4: 2 });
  const framing = p.framing.join(' ');
  assert.match(framing, /Another reason/);
  assert.doesNotMatch(framing, /affects more animals|helps animals/);
});

test('9: "not for me" → too hard: same food, one dose step smaller', () => {
  const ov = alternativeFor(case1, {}, 'hard');
  const p = buildPlan(case1, ov);
  assert.equal(p.target.id, 'chicken');
  assert.equal(p.dose, 'replace chicken at 3 meals');
  assert.equal(p.days, 14);
});

test('9b: too hard at the smallest dose moves to the next-ranked food', () => {
  const ov = alternativeFor(case1, { style: 'one', targetId: 'chicken', level: 'three' }, 'hard');
  assert.equal(buildPlan(case1, ov).target.id, 'pork');
});

test("10: \"not for me\" → don't want to give it up: next-ranked food; stepping-stone rules", () => {
  const p = buildPlan(case1, alternativeFor(case1, {}, 'keep'));
  assert.equal(p.target.id, 'pork');
  assert.equal(p.dose, 'skip pork completely');
  assert.equal(p.steppingStone?.id, 'chicken');
  plantReplacement(p);
});

test("11: \"not for me\" → doesn't fit my routine: style switch to the meal slot", () => {
  const p = buildPlan(case1, alternativeFor(case1, {}, 'routine'));
  assert.equal(p.style, 'meal');
  assert.equal(p.dose, 'make lunch plant-based every day');
  assert.equal(p.days, 14);
});

test('12: second "not for me" → menu of the top 3 foods in both styles', () => {
  const menu = menuOptions(case1);
  assert.deepEqual(menu.map((m) => m.food.id), ['chicken', 'pork', 'beef']);
  // Smallest steps; with no meals ticked, the meal style becomes the same count, so it's shown once
  assert.deepEqual(menu[0].choices.map((c) => c.plan.dose), ['replace chicken at 3 meals', 'make lunch plant-based 3 days a week']);
  for (const m of menu) assert.equal(new Set(m.choices.map((c) => c.plan.dose)).size, m.choices.length);
  // doses already turned down are left out
  assert.ok(!menuOptions(case1, ['replace chicken at 3 meals'])[0].choices.some((c) => c.plan.dose === 'replace chicken at 3 meals'));
  // a menu pick that isn't the top food gets the stepping-stone rules
  assert.equal(menu[1].choices[0].plan.steppingStone?.id, 'chicken');
});

// Not from the design doc: the A6 like/dislike checklist.
test('A6: liked foods lead the ideas; disliked foods never appear; dish swaps suit the dish', () => {
  const p = buildPlan({ ...case1, a6: { lentil: 'like', tofu: 'dislike', seitan: 'dislike' }, c3: ['dontknow'], a5: 'omelette' });
  assert.equal(p.options[0], 'lentils');
  assert.ok(!p.options.some((o) => /tofu|seitan/.test(o)), 'no disliked foods');
  assert.doesNotMatch(p.replacement, /tofu|seitan/);
  assert.match(p.support.items[0], /chickpea-flour omelette/);
});

// Not from the design doc: nothing marked "not for me" in A6 shows up anywhere in the plan.
test('A6: disliked foods never appear in any plan text', () => {
  const words = { tofu: /tofu/i, tempeh: /tempeh/i, seitan: /seitan/i, lentil: /lentil/i, bean: /\bbeans?\b/i, chickpea: /chickpea/i,
    hummus: /hummus/i, peanut: /peanut/i, mushroom: /mushroom/i, jackfruit: /jackfruit/i, soymilk: /soy milk/i, oatmilk: /oat milk/i };
  const barriers = ['dontknow', 'time', 'cost', 'eatingout', 'people', 'nutrition', 'unwell', 'standout', 'cravings'];
  for (const [food, re] of Object.entries(words)) {
    for (const barrier of barriers) {
      for (const [b2, b3, d1] of [[['health'], 'health', 'pre-decision'], [['money'], 'money', 'pre-decision'], [['animals'], 'animals', 'action']]) {
        const a = { ...case1, a1: { chicken: 3, pork: 2, beef: 2, eggs: 2, milk: 2 }, c2: { chicken: 4, pork: 2, beef: 2, eggs: 3, milk: 3 },
          a6: { [food]: 'dislike' }, c3: [barrier, 'cost'], b2, b3, b4: 2, d1, a5: 'chicken curry, omelette, beef chilli, latte' };
        for (const ov of [{}, { style: 'meal' }, { style: 'one', targetId: 'beef' }, { style: 'one', targetId: 'milk' }]) {
          const p = buildPlan(a, ov);
          const text = [p.replacement, ...p.options, ...p.support.items, p.support.secondary, ...p.framing, ...p.notes, p.ifThen.if, p.ifThen.then]
            .filter(Boolean).join(' | ');
          assert.doesNotMatch(text, re, `${food} disliked, barrier ${barrier}, ${JSON.stringify(ov)}: ${text}`);
        }
      }
    }
  }
});

// Not from the design doc: recipe links skip recipes that use a disliked food.
test('Recipes: no link when the recipe uses a disliked food', () => {
  assert.match(recipeFor('lentils', {}), /^https:\/\//);
  assert.equal(recipeFor('lentils', { mushroom: 'dislike' }), null); // the bolognese has mushrooms
  const p = buildPlan({ a1: { chicken: 3 }, c2: { chicken: 3 }, c3: ['time'], d1: 'action', d2: 'one', a6: { bean: 'dislike' } });
  const meals = p.support.items.filter((i) => i.startsWith('Quick meal'));
  assert.equal(meals.length, 3);
  for (const m of meals) assert.match(m, /^Quick meal: \[[^\]]+\]\(https:\/\/[^)]+\) \(\d+ min, [^)]+\)$/);
  assert.ok(!meals.some((m) => /bean/i.test(m)));
});

test('Recipes: every linked recipe is rated 4.7+ stars from 40+ ratings', () => {
  for (const url of ALL_RECIPE_URLS()) {
    const r = RATINGS[url];
    assert.ok(r, `no rating recorded for ${url}`);
    assert.ok(r[0] >= 4.7 && r[1] >= 40, `${url} is rated ${r[0]} from ${r[1]}`);
  }
});

/* Next changes (design doc cases 16-23). A check-in: { changes: { id: { stick, c2 } }, more, changedSince, offer }. */
const wk = (stick, extra = {}, c2 = 3) => ({ changes: { c1: { stick, c2 } }, more: ['none'], ...extra });

test('16: two on-track weeks trigger the offer', () => {
  assert.equal(offerDue([wk(3), wk(4)], 1), true);
  assert.equal(offerDue([wk(3)], 0), false);
});

test('17: eating more of another product blocks the offer', () => {
  assert.equal(offerDue([wk(3), wk(4, { more: ['eggs'] })], 1), false);
});

test('18: an offer only comes after a slip is worked through', () => {
  const cis = [wk(2), wk(3), wk(3)];
  assert.equal(offerDue(cis, 1), false);
  assert.equal(offerDue(cis, 2), true);
});

test('19: "Not yet" waits two weekly check-ins', () => {
  const cis = [wk(3), wk(4, { offer: 'notyet' }), wk(4), wk(4)];
  assert.equal(offerDue(cis, 1), true);
  assert.equal(offerDue(cis, 2), false);
  assert.equal(offerDue(cis, 3), true);
});

test('20: "I\'m happy where I am" stops offers', () => {
  const cis = [wk(3), wk(4, { offer: 'happy' }), wk(4), wk(4), wk(4)];
  assert.equal(offerDue(cis, 3), false);
  assert.equal(offerDue(cis, 4), false);
});

test('20b: a change added, made smaller or swapped restarts the two weeks', () => {
  assert.equal(offerDue([wk(3, { changedSince: true }), wk(4)], 1), false);
  assert.equal(offerDue([wk(3, { changedSince: true }), wk(4), wk(4)], 2), true);
});

test('21: a stepping stone leads to the food it stood in for; no ease²', () => {
  const a = { a1: { chicken: 2, pork: 2 }, c2: { chicken: 4, pork: 1 }, d1: 'pre-decision', d2: 'one' };
  const first = buildPlan(a);
  assert.equal(first.target.id, 'pork');
  const next = nextChange(a, [{ id: 'c1', ov: {}, stepFor: first.steppingStone.id }], { chicken: 4 });
  assert.deepEqual(next.ov, { style: 'one', targetId: 'chicken', level: 'mealtype' });
  assert.equal(buildPlan(a, next.ov).dose, 'replace chicken at 3 meals'); // no meals ticked, so a count
});

test('22: a habit after three easy, on-track weeks, no earlier than week 6', () => {
  const c2 = { 2: 3, 3: 3, 4: 2, 5: 2, 6: 2 };
  const e = Array.from({ length: 6 }, (_, i) => ({ stick: 3, c2: c2[i + 1] }));
  assert.equal(habitWeek(e), 6);
  assert.equal(habitWeek(e.slice(0, 5)), null);
  // easy from week 2 still waits until week 6
  assert.equal(habitWeek(Array.from({ length: 6 }, (_, i) => ({ stick: 3, c2: i ? 2 : undefined }))), 6);
});

test('23: the three easy weeks must be in a row', () => {
  const c2 = { 2: 3, 3: 3, 4: 3, 5: 3, 6: 2, 7: 2, 8: 3, 9: 2, 10: 2, 11: 2 };
  const e = Array.from({ length: 11 }, (_, i) => ({ stick: 3, c2: c2[i + 1] }));
  assert.equal(habitWeek(e.slice(0, 8)), null);
  assert.equal(habitWeek(e), 11);
});

test('Next changes: High tier first, step-ups count only what they add, progress counts plant-based foods', () => {
  const a = { a1: { chicken: 3, eggs: 2, beef: 3 }, a2: { chicken: ['lunch', 'dinner'] }, c2: { chicken: 4, eggs: 2, beef: 1 }, d1: 'pre-action', d2: 'one' };
  const changes = [{ id: 'c1', ov: { style: 'one', targetId: 'chicken', level: 'mealtype' } }]; // chicken at lunch
  const list = nextCandidates(a, changes, { chicken: 2, eggs: 2 });
  assert.ok(list.every((x) => x.food.tier === 'High'), 'beef waits until High-tier foods are done');
  assert.ok(list.some((x) => x.stepUp && x.food.id === 'chicken'));
  const all = [{ id: 'c1', ov: { style: 'one', targetId: 'chicken', level: 'full' } }, { id: 'c2', ov: { style: 'one', targetId: 'eggs', level: 'full' } }];
  assert.equal(nextCandidates(a, all)[0].food.id, 'beef');
  assert.equal(progress(a, all).done, 8); // 6 never eaten + chicken + eggs
});

test('Ties go to the easier food', () => {
  const a = { a1: { chicken: 3, eggs: 2, beef: 3 }, c2: { chicken: 4, eggs: 2 }, d1: 'pre-action', d2: 'one' };
  const r = rankProducts(a);
  assert.equal(r[0].score, r[1].score);
  assert.equal(r[0].id, 'eggs');
});

test('Next changes: once all nine foods are plant-based, the last steps are hidden animal products', () => {
  const a = { a1: { chicken: 2 }, c2: { chicken: 1 }, d1: 'action', d2: 'one' };
  const changes = [{ id: 'c1', ov: { style: 'one', targetId: 'chicken', level: 'full' } }];
  assert.deepEqual(nextChange(a, changes).ov, { hidden: 'baked' });
  assert.deepEqual(nextChange(a, [...changes, { id: 'c2', ov: { hidden: 'baked' } }]).ov, { hidden: 'butter' });
});

test('Week 2: "Not really" sustainable holds the offer back, even when on track', () => {
  assert.equal(offerDue([wk(3), wk(4, { sustain: 'no' })], 1), false);
  assert.equal(offerDue([wk(3), wk(4, { sustain: 'tweaks' })], 1), true);
});

test('25: a change that still feels hard (ease 4) holds back the offer', () => {
  const cis = [wk(3, {}, null), wk(4, {}, 4), wk(4, {}, 3)];
  assert.equal(offerDue(cis, 1), false);
  assert.equal(offerDue(cis, 2), true);
  assert.equal(offerDue([wk(3, {}, null), wk(4, {}, null)], 1), false, 'ease must be known at the latest check-in');
});

/* Shared state helpers (used by both the web page and the MCP connector). */
import { checkinFeedback, changesList, startChange, smallerOv } from './score.js';

test('checkinFeedback: slips offer a smaller step, ease 4 says it still feels hard, sustain and hardest add their lines', () => {
  const state = { answers: case1, startDate: '2026-12-01', override: null, extra: [],
    weekly: [{ date: '2026-12-08', changes: { c1: { stick: 1 } }, more: ['fish'], hard: 'cravings' }, { date: '2026-12-15', changes: { c1: { stick: 3, c2: 4 } }, more: ['none'], sustain: 'tweaks' }] };
  const w1 = checkinFeedback(state, 0);
  assert.deepEqual(w1.map((x) => x.kind), ['stick', 'more', 'tip']);
  assert.equal(w1[0].smaller.dose, 'replace chicken at 3 meals');
  assert.match(w1[1].text, /eating more fish/);
  const w2 = checkinFeedback(state, 1);
  assert.deepEqual(w2.map((x) => x.kind), ['stick', 'hard', 'sustain']);
  assert.ok(w2[2].openPlan);
});

test('startChange: a pick that is not the top candidate becomes a stepping stone to it', () => {
  const state = { answers: { ...case1, a1: { chicken: 3, eggs: 2, pork: 2 }, c2: { chicken: 4, eggs: 2, pork: 2 } }, startDate: '2026-12-01', override: null, extra: [], weekly: [] };
  const label = startChange(state, { ov: { style: 'one', targetId: 'pork', level: 'full' } }, '2026-12-15');
  assert.equal(label, 'skip pork completely');
  assert.equal(state.extra[0].id, 'c2');
  assert.ok(state.extra[0].stepFor, 'stepping stone recorded');
  assert.equal(state.pendingEvent, true);
  assert.equal(changesList(state).length, 2);
  assert.equal(smallerOv(state.answers, changesList(state)[1]).level, 'three'); // no meals ticked for pork, so a count
});

// Not from the design doc: quick meals made of liked foods come first; "not sure" ones can follow.
test('Quick meals: liked foods first, "not sure" allowed, "not for me" never', () => {
  const meals = (a6) => buildPlan({ a1: { chicken: 3 }, c2: { chicken: 3 }, c3: ['time'], d1: 'action', d2: 'one', a6 })
    .support.items.filter((i) => i.startsWith('Quick meal'));
  const liked = meals({ peanut: 'like', mushroom: 'like', tempeh: 'like' });
  assert.deepEqual(liked.map((m) => m.match(/\[([^\]]+)\]/)[1]), ['Thai peanut noodles', 'Creamy mushroom pasta', 'BBQ tempeh']);
  const some = meals({ peanut: 'like', tofu: 'dislike' });
  assert.match(some[0], /peanut/);
  assert.ok(!some.some((m) => /tofu/i.test(m)));
  assert.equal(meals({}).length, 3, 'nothing marked: the list order');
});

test('"How do you usually have it?" asks about the likely plan foods and shapes the ideas and tips', async () => {
  const { planFoods, dishIdeas, placeFor, DISHES, DISH_OPTIONS, PLANT_FOODS, buildPlan: plan } = await import('./score.js');
  // Ranked with ease: chicken rated very hard drops below fish; beef is eaten but third.
  assert.deepEqual(planFoods({ a1: { chicken: 2, fish: 1, beef: 3 }, c2: { chicken: 5 } }), ['fish', 'chicken']);
  assert.deepEqual(planFoods({ a1: {} }), []);
  for (const [id, ds] of Object.entries(DISHES)) {
    assert.ok(ds.length >= 3 && DISH_OPTIONS[id].at(-1)[0] === 'other', id);
    for (const [, , , swaps] of ds) for (const [, f] of swaps) assert.ok(f === null || PLANT_FOODS.some(([k]) => k === f), `${id}: ${f}`);
  }
  const a = { a1: { chicken: 3 }, d1: 'action', d2: 'one', c3: ['eatingout'], a6: { chickpea: 'dislike' },
    where: { chicken: ['home', 'restaurant'] }, dishes: { chicken: ['wraps', 'other'] } };
  assert.equal(placeFor(a, { id: 'chicken' }), 'restaurant');
  assert.equal(placeFor({ where: { chicken: ['home'] } }, { id: 'chicken' }), 'home');
  assert.equal(placeFor({ a3: { takeout: 3 } }, { id: 'chicken' }), 'takeout', 'older A3 answers still work');
  assert.deepEqual(dishIdeas(a, { id: 'chicken' }).map((d) => d.ideas.map((x) => x.idea)), [['crispy tofu', 'plant-based chicken']], 'no chickpea ideas');
  const p = plan(a);
  assert.match(p.support.items[0], /look at the menu/);
  assert.ok(!p.support.items.some((t) => t.startsWith('Pick a go-to plant-based order at two places')), 'the where tip replaces the general one');
  // A disliked food also drops its recipe: falafel's own recipe needs chickpeas.
  const tofuOut = dishIdeas({ ...a, a6: { tofu: 'dislike' } }, { id: 'chicken' })[0].ideas;
  assert.deepEqual(tofuOut.map((x) => x.recipe), ['https://minimalistbaker.com/easy-vegan-falafel/', 'https://minimalistbaker.com/chickpea-shawarma-sandwich/']);
});

test('Ideas never fall back to a food marked "not for me"; one idea per food; light ideas at breakfast', () => {
  const dis = Object.fromEntries(['tofu', 'seitan', 'chickpea', 'plantmeat', 'tempeh', 'lentil', 'bean', 'mushroom'].map((f) => [f, 'dislike']));
  assert.deepEqual(buildPlan({ a1: { chicken: 3 }, a6: dis }).options, ['hummus', 'peanut butter']);
  const fish = buildPlan({ a1: { fish: 3 } }).options;
  assert.equal(fish.filter((o) => /tofu/.test(o)).length, 1);
  const bk = buildPlan({ a1: { eggs: 3, milk: 3 }, a2: { eggs: ['breakfast'], milk: ['breakfast'] }, d2: 'meal' }).options;
  assert.ok(!bk.some((o) => /tempeh|seitan|chicken/.test(o)), bk.join(', '));
});

test('"Too hard" is really smaller; "keep" goes to the best-ranked other food', () => {
  const e = { a1: { eggs: 3 }, a2: { eggs: ['breakfast'] }, c2: { eggs: 1 }, d1: 'action' };
  assert.equal(buildPlan(e, alternativeFor(e, {}, 'hard')).dose, 'replace eggs at 3 meals');
  const m = { a1: { chicken: 3, shellfish: 1, beef: 2 }, a2: { chicken: ['dinner'], beef: ['dinner'] }, d2: 'meal', d1: 'action' };
  assert.equal(buildPlan(m, alternativeFor(m, {}, 'keep')).target.id, 'shellfish');
});

test('Swaps that aren’t cooked in place of meat get a different meal, not "the same way"', () => {
  const dis = Object.fromEntries(['tofu', 'seitan', 'chickpea', 'plantmeat', 'tempeh', 'lentil', 'bean', 'mushroom'].map((f) => [f, 'dislike']));
  const items = buildPlan({ a1: { chicken: 3 }, a6: dis, c3: ['dontknow'], a5: 'chicken curry' }).support.items.join(' ');
  assert.ok(!/same way/.test(items), items);
  assert.match(items, /Chicken curry: on those days, try a different meal built around/);
  assert.match(buildPlan({ a1: { chicken: 3 }, c3: ['dontknow'] }).support.items[0], /same way with \[tofu\]/);
});
