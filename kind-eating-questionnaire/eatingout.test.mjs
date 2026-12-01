// Eating out near you: the design doc’s cases 26-38. Run with: node --test kind-eating-questionnaire/eatingout.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHAINS, CUISINES, showEatingOut, levelFor, ordersFor, pickChains, cuisineTips, chainById, STALE_DAYS } from './eatingout.js';

const TODAY = '2026-12-01';
const case1 = { a1: { chicken: 3, pork: 2, beef: 2 }, a2: { chicken: ['lunch'] }, c2: { chicken: 4, pork: 2, beef: 2 }, d1: 'pre-action', d2: 'one' };
const case5 = { a1: { beef: 3, pork: 2 }, c2: { beef: 3, pork: 3 }, d1: 'action', d2: 'one' };
const case31 = { a1: { eggs: 2, cheese: 2 }, c2: { eggs: 3, cheese: 3 }, d1: 'action', d2: 'one', a3: { restaurant: 3 } };
const counts = JSON.parse(readFileSync(new URL('./data/chain_counts.json', import.meta.url)));
const changes1 = [{ id: 'c1', ov: {} }];

test('26: only shown to people who eat out a lot', () => {
  assert.equal(showEatingOut({ ...case1, a3: { restaurant: 1, takeout: 1, cafeteria: 0 } }), false);
  assert.equal(showEatingOut({ ...case1, a3: { restaurant: 3 } }), true);
  assert.equal(showEatingOut({ ...case1, a3: { cafeteria: 4 } }), true);
  assert.equal(showEatingOut({ ...case1, c3: ['eatingout'] }), true);
});

test('27: works without location; three national chains from different categories, 2-3 orders each', () => {
  const picks = pickChains('quick', { ...case1, a3: { restaurant: 3 } }, changes1, null, counts, TODAY);
  assert.equal(picks.length, 3);
  assert.equal(new Set(picks.map((p) => p.chain.category)).size, 3);
  for (const p of picks) assert.ok(p.orders.length >= 2 && p.orders.length <= 3);
});

test('28: a chain with no location within 3 miles is not shown', () => {
  const nearby = { chipotle: 0.5, taco_bell: 1.2, panda_express: 4.8 };
  const ids = pickChains('quick', { ...case1, a3: { restaurant: 3 } }, changes1, nearby, counts, TODAY).map((p) => p.chain.id);
  assert.ok(!ids.includes('panda_express'));
  assert.deepEqual(ids, ['chipotle', 'taco_bell']);
});

test('29: every order is vegetarian for someone who still eats meat: no meat or fish, no egg-based dish', () => {
  const a = { ...case5, a3: { takeout: 4 } };
  assert.equal(levelFor(a, [{ id: 'c1', ov: {} }]), 'vegetarian');
  for (const c of CHAINS) for (const o of ordersFor(c, a, [{ id: 'c1', ov: {} }], TODAY)) {
    assert.ok(o.contains.every((x) => ['cheese', 'milk', 'dairy'].includes(x)), `${c.name}: ${o.name}`);
    assert.doesNotMatch(o.name, /chicken|beef|steak|pork|carnitas|fish|shrimp|egg sandwich|omelet|frittata/i);
  }
});

test('30: every order has a guide link and a check date within 6 months, or is hidden', () => {
  for (const c of CHAINS) {
    assert.match(c.guide, /^https:\/\//);
    for (const o of c.orders) assert.ok(Date.parse(TODAY) - Date.parse(o.checked) <= STALE_DAYS * 864e5, `${c.name}: ${o.name} is stale`);
  }
  // an order checked 7 months ago is hidden
  assert.equal(ordersFor(chainById.chipotle, case1, [], '2027-07-15').length, 0);
});

test('31: no meat or fish means every order is fully plant-based', () => {
  assert.equal(levelFor(case31, []), 'plant');
  for (const p of pickChains('quick', case31, [], null, counts, TODAY)) for (const o of p.orders) assert.deepEqual(o.contains, [], `${p.chain.name}: ${o.name}`);
});

test('32: orders respect foods already cut: no cheese once cheese is cut, other dairy still allowed', () => {
  const a = { ...case5, a1: { ...case5.a1, cheese: 2 }, a3: { takeout: 4 } };
  const changes = [{ id: 'c1', ov: {} }, { id: 'c2', ov: { style: 'one', targetId: 'cheese', level: 'full' } }];
  for (const c of CHAINS) for (const o of ordersFor(c, a, changes, TODAY)) assert.ok(!o.contains.includes('cheese') && !o.contains.includes('dairy'), `${c.name}: ${o.name}`);
  assert.ok(ordersFor(chainById.chipotle, a, [{ id: 'c1', ov: {} }], TODAY).some((o) => o.contains.includes('cheese')), 'cheese orders return without the cut');
});

test('33: one chain per category where possible, nearest first', () => {
  const nearby = { chipotle: 0.2, sweetgreen: 0.4, taco_bell: 1.0, panda_express: 2.5 };
  const ids = pickChains('quick', { ...case1, a3: { restaurant: 3 } }, changes1, nearby, counts, TODAY).map((p) => p.chain.id);
  assert.deepEqual(ids, ['chipotle', 'taco_bell', 'panda_express']);
});

test('34: the ZIP stays on the device: the page fetches only its own files', () => {
  const app = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const fetches = [...app.matchAll(/fetch\(([^)]*)\)/g)].map((m) => m[1]);
  assert.ok(fetches.length > 0);
  for (const f of fetches) assert.doesNotMatch(f, /https?:|\/\//, `fetch(${f}) must be a relative path`);
});

test('35: Sit-down view with a ZIP shows nearby sit-down chains', () => {
  const picks = pickChains('sitdown', { ...case1, a3: { restaurant: 3 } }, changes1, { cheesecake_factory: 1.5, pf_changs: 6 }, counts, TODAY);
  assert.deepEqual(picks.map((p) => p.chain.id), ['cheesecake_factory']);
  assert.ok(picks[0].orders.length >= 2);
});

test('36: Sit-down view with no sit-down chain nearby shows none (the cuisine guide still works)', () => {
  assert.deepEqual(pickChains('sitdown', { ...case1, a3: { restaurant: 3 } }, changes1, { chipotle: 1 }, counts, TODAY), []);
  assert.ok(cuisineTips('indian', 'vegetarian').dishes.length > 0);
});

test('37: cuisine picks follow the level (Italian, no meat or fish)', () => {
  const t = cuisineTips('italian', levelFor(case31, []));
  assert.ok(t.dishes.includes('Pasta pomodoro or arrabbiata'));
  assert.ok(!t.dishes.includes('Margherita pizza'));
  assert.ok(t.ask.includes('cheese and butter'));
  assert.ok(cuisineTips('italian', 'vegetarian').dishes.includes('Margherita pizza'));
});

test('38: no cuisine tip is built around eggs', () => {
  for (const c of CUISINES) for (const [d] of c.dishes) assert.doesNotMatch(d, /frittata|shakshuka|egg fried rice|omelet/i);
});
