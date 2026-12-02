// Copy prompt for an AI assistant. Run with: node --test kind-eating-questionnaire/aiprompt.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAIPrompt } from './aiprompt.js';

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

test('asks about eating out for people who eat out a lot', () => {
  assert.ok(!buildAIPrompt(a, ctx).includes('What to order when I eat out'));
  assert.ok(buildAIPrompt({ ...a, a3: { restaurant: 3 } }, ctx).includes('What to order when I eat out or get takeout.'));
  assert.ok(buildAIPrompt({ ...a, c3: ['eatingout'] }, ctx).includes('What to order when I eat out'));
});
