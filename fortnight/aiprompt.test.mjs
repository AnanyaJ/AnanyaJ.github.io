// Copy prompt for an AI assistant. Run with: node --test fortnight/aiprompt.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAIPrompt, helpRequests } from './aiprompt.js';

const a = {
  a1: { chicken: 3, eggs: 2 }, a2: { chicken: ['lunch', 'dinner'] }, a3: { home: 4, takeout: 2, restaurant: 0 }, a4: 'shared',
  a5: 'chicken stir-fry, omelette', a6: { tofu: 'like', lentil: 'like', mushroom: 'dislike' },
  b2: ['animals', 'health'], b3: 'animals', c3: ['cost', 'time'], d1: 'pre-action', d2: 'one',
};
const ctx = {
  changes: [{ label: 'skip chicken at lunch', since: 'Tue, Dec 1', habit: false }],
  ifThen: { if: "I'm short on time", then: "I'll make a quick meal with tofu" },
  checkins: [{ date: 'Tue, Dec 8', items: [{ label: 'skip chicken at lunch', stick: 3 }], more: ['fish'] }],
};

test('includes the plan, background, likes and dislikes, and recent check-ins', () => {
  const t = buildAIPrompt(a, ctx);
  for (const s of ['Skip chicken at lunch (since Tue, Dec 1)', "If I'm short on time, then I'll make a quick meal with tofu.",
    'chicken 6–10 times and eggs 3–5 times', 'chicken at lunch and dinner', 'takeout or delivery: sometimes',
    'chicken stir-fry, omelette', 'Plant-based foods I like: tofu and lentils', 'please don\'t suggest these): mushrooms',
    'animal welfare and my health (most of all: animal welfare)', 'cost and cooking time or skills',
    'Tue, Dec 8: stuck with it mostly; eating more fish than before', 'Where I am: “I want to eat fewer animal products but haven\'t started.”']) assert.ok(t.includes(s), `missing: ${s}\n\n${t}`);
});

test('sets ground rules: plant-based swaps only, keep the dose, no medical advice', () => {
  const t = buildAIPrompt(a, ctx);
  assert.match(t, /Don’t suggest swapping to chicken, fish, eggs/);
  assert.match(t, /size of my current changes/);
  assert.match(t, /doctor or dietitian/);
});

test('leaves out empty sections', () => {
  const t = buildAIPrompt({ a1: { beef: 2 } }, { changes: [{ label: 'skip beef completely', since: 'Mon', habit: true }], ifThen: null, checkins: [] });
  assert.ok(!t.includes('## Recent check-ins'));
  assert.ok(!t.includes('## My plan for tricky moments'));
  assert.ok(t.includes('now a habit'));
});


const reqs = (answers, extra = {}) => helpRequests(answers, { ...ctx, checkins: [], ...extra }).join(' | ');

test('home cooks get a grocery list, worded for their barrier', () => {
  assert.match(reqs({ a3: { home: 4 }, a4: 'me' }), /grocery list and three easy meals/);
  assert.match(reqs({ a3: { home: 4 }, a4: 'me', c3: ['cost'] }), /budget-friendly grocery list/);
  assert.match(reqs({ a3: { home: 4 }, a4: 'me', c3: ['time'] }), /batch-cooking plan/);
});

test('people who eat out, use a cafeteria or have someone else cook get help with that, not a grocery list', () => {
  const out = reqs({ a3: { home: 0, takeout: 4, restaurant: 3 } });
  assert.match(out, /What to order at the kinds of places I eat out/);
  assert.doesNotMatch(out, /grocery list/);
  assert.match(reqs({ a3: { cafeteria: 3 } }), /work or school cafeteria/);
  const other = reqs({ a3: { home: 4 }, a4: 'other' });
  assert.match(other, /bring this up with the person who cooks/);
  assert.doesNotMatch(other, /grocery list/);
});

test('how it is going comes first: a slip, then eating more of something else', () => {
  const r = helpRequests({ a3: { home: 4 }, a4: 'me' }, { ...ctx, checkins: [{ date: 'x', items: [{ label: 'y', stick: 1 }], more: ['fish'] }] });
  assert.match(r[0], /didn’t go to plan/);
  assert.match(r[1], /eating more fish/);
});

test('the plan shapes the asks: meal ideas for a one-meal plan, a first dish for people trying it out', () => {
  assert.match(reqs({}, { style: 'meal', meal: 'breakfast' }), /plant-based breakfast ideas/);
  assert.doesNotMatch(reqs({}, { style: 'meal', meal: 'the meal where you usually have pork' }), /the meal where/);
  assert.match(reqs({ d1: 'pre-decision' }), /One easy, tasty dish to try first/);
});

test('barriers add specific asks; never more than five; at least three', () => {
  assert.match(reqs({ c3: ['nutrition'] }), /enough protein/);
  assert.match(reqs({ c3: ['people', 'standout'] }), /friends or family.*Low-key/);
  const many = helpRequests({ a3: { home: 4, takeout: 3, cafeteria: 3 }, a4: 'me', a5: 'x', c3: ['cost', 'nutrition', 'cravings', 'people'] }, { ...ctx, style: 'meal', meal: 'lunch' });
  assert.equal(many.length, 5);
  assert.ok(helpRequests({}, { ...ctx, checkins: [] }).length >= 3);
});

test('how they usually have their top foods goes into the prompt and the requests', () => {
  const a = { a1: { chicken: 3 }, where: { chicken: ['takeout'] }, dishes: { chicken: ['wraps', 'salads'] } };
  const text = buildAIPrompt(a, ctx);
  assert.match(text, /How I usually have my top foods: chicken: usually sandwiches or wraps and salads, from takeout or delivery\./);
  const r = helpRequests(a, ctx);
  assert.ok(r.includes('What to order at the kinds of places I eat out or get takeout from.'));
  assert.ok(r.includes('Plant-based versions of how I usually have chicken: sandwiches or wraps and salads.'));
});
