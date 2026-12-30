// The Sprig design doc's test cases, run through the connector's tools. Run with: node --test plantnight-mcp/test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { VIEW_URI } from '../src/view.js';
import { FREQ, buildPlan, alternativeFor, RATINGS } from '../../sprig/score.js';
import { decodeBackup, encodeBackup, backupData } from '../../sprig/backup.js';

let nextId = 1;
async function post(body, headers = {}) {
  return worker.fetch(new Request('https://sprig.test/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body: JSON.stringify(body),
  }));
}
async function rpc(method, params) {
  const res = await post({ jsonrpc: '2.0', id: nextId++, method, params });
  assert.equal(res.status, 200);
  return res.json();
}
async function call(name, args) {
  const { result, error } = await rpc('tools/call', { name, arguments: args });
  assert.equal(error, undefined, error?.message);
  return result;
}
async function ok(name, args) {
  const r = await call(name, args);
  assert.ok(!r.isError, r.content[0].text);
  return r.structuredContent;
}
async function bad(name, args, re) {
  const r = await call(name, args);
  assert.equal(r.isError, true, name);
  assert.match(r.content[0].text, re);
}
// Design-doc answers use A1 indexes; the connector takes the labels (or times a week).
const withLabels = (a) => ({ ...a, a1: Object.fromEntries(Object.entries(a.a1).map(([k, i]) => [k, FREQ[i].label])) });

const case1 = { a1: { chicken: 3, pork: 2, beef: 2 }, a2: { chicken: ['lunch'] }, c2: { chicken: 4, pork: 2, beef: 2 }, d1: 'pre-action', d2: 'one' };
const case2 = { a1: { chicken: 2, pork: 2 }, c2: { chicken: 4, pork: 1 }, d1: 'pre-decision', d2: 'one' };
const T0 = '2026-12-01';
const week = (n) => { const d = new Date(`${T0}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 7 * n); return d.toISOString().slice(0, 10); };

/* ---------- protocol ---------- */

test('initialize names the server Sprig and sends instructions', async () => {
  const { result } = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(result.serverInfo.name, 'Sprig');
  assert.equal(result.protocolVersion, '2025-06-18');
  assert.match(result.instructions, /plan_code/);
  assert.ok(result.capabilities.tools && result.capabilities.prompts && result.capabilities.resources);
  const unknown = await rpc('initialize', { protocolVersion: '1999-01-01' });
  assert.equal(unknown.result.protocolVersion, '2025-06-18');
});

test('notifications get 202, GET gets 405, bad JSON gets a parse error', async () => {
  assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.equal((await worker.fetch(new Request('https://sprig.test/mcp'))).status, 405);
  const www = await worker.fetch(new Request('https://www.sprigforward.com/privacy?x=1'));
  assert.deepEqual([www.status, www.headers.get('location')], [301, 'https://sprigforward.com/privacy?x=1']);
  const bad = await worker.fetch(new Request('https://sprig.test/mcp', { method: 'POST', body: '{' }));
  assert.equal((await bad.json()).error.code, -32700);
  const big = await worker.fetch(new Request('https://sprig.test/mcp', { method: 'POST', body: 'x'.repeat(70000) }));
  assert.equal(big.status, 413);
  assert.match(await (await worker.fetch(new Request('https://sprig.test/'))).text(), /not encrypted/);
});

test('seven read-only tools, three prompts, four resources', async () => {
  const { result } = await rpc('tools/list', {});
  assert.deepEqual(result.tools.map((t) => t.name), ['get_questionnaire', 'recommend_plan', 'adjust_plan', 'check_in', 'next_change', 'progress', 'explain']);
  for (const t of result.tools) assert.equal(t.annotations.readOnlyHint, true);
  assert.equal((await rpc('prompts/list', {})).result.prompts.length, 3);
  const msg = (await rpc('prompts/get', { name: 'weekly_check_in', arguments: { plan_code: 'ABC' } })).result.messages[0].content.text;
  assert.match(msg, /ABC/);
  // names from before the renames still work
  for (const name of ['start_plantnight', 'start_fortnight', 'start_sprig']) assert.ok((await rpc('prompts/get', { name, arguments: {} })).result.messages.length, name);
  for (const uri of ['plantnight://method', 'fortnight://method']) assert.match((await rpc('resources/read', { uri })).result.contents[0].text, /\S/);
  const res = (await rpc('resources/list', {})).result.resources.map((r) => r.uri);
  assert.deepEqual(res, ['sprig://method', 'sprig://questionnaire', 'sprig://guidelines', VIEW_URI]);
  assert.match(VIEW_URI, /^ui:\/\/sprig\/app-[0-9a-z]+$/);
});

test('method resource numbers references by first appearance', async () => {
  const text = (await rpc('resources/read', { uri: 'sprig://method' })).result.contents[0].text;
  const body = text.split('## References')[0];
  const firsts = [];
  for (const m of body.matchAll(/\[(\d+)\]/g)) if (!firsts.includes(Number(m[1]))) firsts.push(Number(m[1]));
  assert.deepEqual(firsts, firsts.map((_, i) => i + 1));
  assert.equal(text.split('## References')[1].trim().split('\n').length, firsts.length);
});

test('get_questionnaire version full returns sections A–D', async () => {
  const q = await ok('get_questionnaire', { version: 'full' });
  assert.deepEqual(q.sections.map((s) => s.id), ['A', 'B', 'C', 'D']);
  assert.equal(q.sections[0].questions[0].rows.length, 9);
  assert.deepEqual((await ok('get_questionnaire', { section: 'c' })).sections.map((s) => s.id), ['C']);
});

test('the short version is the default: the core questions in order, then follow-ups', async () => {
  const q = await ok('get_questionnaire', {});
  assert.equal(q.version, 'short');
  assert.deepEqual(q.sections.flatMap((s) => s.questions.map((x) => x.id)), ['a1', 'd1', 'd2', 'c2', 'a2', 'likes', 'dislikes', 'where', 'dishes', 'c3', 'reason', 'd4', 'd4what']);
  assert.deepEqual(q.follow_ups.map((f) => f.ids.join('+')), ['a6+a5', 'where+dishes', 'a4', 'c4+c4why', 'd4what', 'b1+c1']);
  const c3 = q.sections[3].questions.find((x) => x.id === 'c3');
  assert.equal(c3.type, 'multi');
  assert.equal(q.sections[3].questions.find((x) => x.id === 'reason').options[0].label, 'How farm animals are treated');
});

test('with a1, the short version asks c2 and a2 about the top 3 foods, and likes about the top food’s swaps', async () => {
  const q = await ok('get_questionnaire', { a1: { beef: 14, milk: 14, pork: 4, chicken: '3-5', eggs: 1, cheese: 7 } });
  const [c2, a2] = q.sections[2].questions;
  // chicken 4×10 = 40, beef 12, milk 12, pork 4×3 = 12, cheese 8: ties keep the list's order
  assert.deepEqual(c2.rows.map((r) => r.id), ['chicken', 'pork', 'beef']);
  assert.deepEqual(a2.rows.map((r) => r.id), ['chicken', 'pork', 'beef']);
  const likes = q.sections[3].questions.find((x) => x.id === 'likes');
  assert.deepEqual(likes.options.map((o) => o.value), ['tofu', 'seitan', 'chickpea', 'plantmeat', 'bean', 'lentil', 'mushroom', 'hummus']);
  const milk = (await ok('get_questionnaire', { a1: { milk: 14 } })).sections[3].questions.find((x) => x.id === 'likes');
  assert.deepEqual(milk.options.map((o) => o.value), ['soymilk', 'oatmilk', 'plantyogurt', 'plantcheese', 'nutyeast', 'tofu', 'chickpea', 'bean']);
  const none = await ok('get_questionnaire', { a1: { beef: 1 } });
  assert.deepEqual(none.sections[2].questions[0].rows, []);
  await bad('get_questionnaire', { section: 'A', version: 'short' }, /full/);
});

test('get_questionnaire passes unfinished answers back to the form', async () => {
  const q = await ok('get_questionnaire', { answers: { a1: { chicken: '6–10' }, d1: 'action' } });
  assert.deepEqual(q.prefill, { a1: { chicken: '6–10' }, d1: 'action' });
  assert.deepEqual(q.sections[2].questions[0].rows.map((r) => r.id), ['chicken'], 'rows follow the prefilled a1');
  assert.equal((await ok('get_questionnaire', {})).prefill, undefined);
});

test('short answers: reason stands in for b2, b3 and b4; c3 is one pick; ease is only missed for the top 3', async () => {
  const { normalizeAnswers } = await import('../src/tools.js');
  const a1 = { chicken: 7, fish: 4, eggs: 4, beef: 4, cheese: 4 };
  const { answers, notes } = normalizeAnswers({ a1, c2: { chicken: 2, fish: 3 }, c3: 'eatingout', reason: 'animals' });
  assert.deepEqual([answers.b2, answers.b3, answers.b4, answers.c3], [['animals'], 'animals', 5, ['eatingout']]);
  assert.ok(notes.some((n) => /No ease rating for eggs,/.test(n) && !/beef|cheese/.test(n)), notes.join(' '));
  const short = normalizeAnswers({ a1, likes: ['tofu'], eatout: 'takeout', a6: { tofu: 'dislike' } }).answers;
  assert.deepEqual([short.a6, short.a3], [{ tofu: 'dislike' }, { takeout: 3 }], 'a6 given in full wins over likes');
  assert.deepEqual(normalizeAnswers({ a1, eatout: 'none' }).answers.a3, { home: 4 });
  const taste = normalizeAnswers({ a1, likes: ['tofu', 'chickpea'], dislikes: ['seitan'] }).answers.a6;
  assert.deepEqual(taste, { tofu: 'like', seitan: 'dislike', chickpea: 'like', plantmeat: 'unsure', bean: 'unsure', lentil: 'unsure', mushroom: 'unsure', hummus: 'unsure' }, 'shown but unpicked counts as Not sure');
  assert.deepEqual(normalizeAnswers({ a1 }).answers.a6, {}, 'skipping both records nothing');
  const health = normalizeAnswers({ a1, reason: 'health', b4: 2 }).answers;
  assert.deepEqual([health.b2, health.b3, health.b4], [['health'], 'health', 2]);
});

test('short-version plans match the full engine and list the follow-ups that apply', async () => {
  const r = await ok('recommend_plan', { answers: { a1: { chicken: 7, beef: 4 }, d1: 'post-action', d2: 'one', c2: { chicken: 2, beef: 2 }, a2: { chicken: ['dinner'] }, c3: 'people', reason: 'animals', d4: 'yes' }, today: T0 });
  assert.equal(r.plan.dose, buildPlan({ a1: { chicken: 3, beef: 2 }, d1: 'post-action', d2: 'one', c2: { chicken: 2, beef: 2 }, a2: { chicken: ['dinner'] }, c3: ['people'], b2: ['animals'], b3: 'animals', b4: 5 }).dose);
  assert.ok(r.plan.framing.some((f) => /more animals/.test(f)), 'animals counts as a high b4');
  assert.deepEqual(r.follow_ups.map((f) => f.ids.join('+')), ['a6+a5', 'where+dishes', 'a4', 'c4+c4why', 'd4what']);
  const t = (await call('recommend_plan', { answers: { a1: { chicken: 7 }, c3: 'eatingout' }, today: T0 })).content[0].text;
  assert.match(t, /Follow-ups to ask after presenting the plan/);
  assert.match(t, /- where \(any number per row\)/);
  assert.match(t, /Options for chicken: wraps = Sandwiches or wraps/);
  assert.match(t, /- a6 \(one option per row\)/);
});

test('plans suggest up to 4 questions to tap, led by what’s likely hardest for them', async () => {
  const r = await ok('recommend_plan', { answers: { a1: { chicken: 7 }, a2: { chicken: ['lunch'] }, c2: { chicken: 4 }, d1: 'pre-action', likes: ['chickpea'], eatout: 'takeout', c3: 'cravings', d4: 'yes', d4what: 'a work trip.' }, today: T0 });
  assert.deepEqual(r.plan.ask_next, ['What helps when I’m craving chicken?', 'What can I get for takeout instead of chicken?', 'How do I stick with this during a work trip?', 'Plan my lunches for this week']);
  const plain = await ok('recommend_plan', { answers: { a1: { chicken: 7 }, d1: 'action', likes: ['chickpea'] }, today: T0 });
  assert.equal(plain.plan.ask_next.length, 3);
  assert.ok(plain.plan.ask_next.includes('Give me an easy recipe with chickpeas'));
  const t = (await call('recommend_plan', { answers: { a1: { chicken: 7 } }, today: T0 })).content[0].text;
  assert.match(t, /Questions they might want to ask next/);
});

test('how they usually have their top foods shapes the ideas, tips and questions to tap', async () => {
  const q = await ok('get_questionnaire', { answers: { a1: { chicken: 4, fish: 2, beef: 7 }, c2: { chicken: 5 } } });
  const where = q.sections.flatMap((s) => s.questions).find((x) => x.id === 'where');
  assert.deepEqual(where.rows.map((r) => r.id), ['fish', 'chicken'], 'ranked like the plan: a hard chicken drops below fish');
  const answers = { a1: { chicken: 7 }, d1: 'action', d2: 'one', c3: ['time'], dislikes: ['tofu'], likes: ['chickpea'],
    where: { chicken: ['home', 'takeout'] }, dishes: { chicken: ['wraps', 'stirfry', 'other'] } };
  const r = await ok('recommend_plan', { answers, today: T0 });
  assert.deepEqual(r.plan.dish_ideas.map((d) => d.dish), ['Sandwiches or wraps', 'Stir-fries or curries']);
  assert.deepEqual(r.plan.dish_ideas[0].ideas.map((x) => x.idea), ['falafel', 'chickpea shawarma'], 'liked first, no tofu');
  assert.ok(r.plan.dish_ideas.flatMap((d) => d.ideas).every((x) => x.recipe === null || RATINGS[x.recipe]), 'only rated recipes');
  assert.equal(r.plan.support.tips[0], 'Pick a go-to plant-based order at the places you usually get chicken from.');
  assert.ok(r.plan.ask_next.includes('What can I get for takeout instead of chicken sandwiches and wraps?'));
  assert.ok(r.plan.ask_next.includes('Give me an easy plant-based version of my chicken sandwiches and wraps'));
  assert.match(r.eating_guidelines.rules.join(' '), /chicken in sandwiches or wraps and stir-fries or curries \(home-cooked and takeout or delivery\)/);
  assert.ok(!r.follow_ups.some((f) => f.ids.includes('where')), 'not asked again');
  const cafe = await ok('recommend_plan', { answers: { ...answers, where: { chicken: ['cafeteria'] } }, today: T0 });
  assert.match(cafe.plan.support.tips[0], /cafeteria’s plant-based option/);
  await bad('recommend_plan', { answers: { ...answers, dishes: { chicken: ['sushi'] } }, today: T0 }, /dishes\.chicken/);
  await bad('recommend_plan', { answers: { ...answers, where: { chicken: ['moon'] } }, today: T0 }, /where\.chicken/);
});

test('adjust_plan add_answers refines the plan without changing the food', async () => {
  const first = await ok('recommend_plan', { answers: { a1: { chicken: 4, fish: 4 }, d1: 'action', d2: 'one' }, today: T0 });
  const food = first.plan.food;
  const r = await ok('adjust_plan', { plan_code: first.plan_code, add_answers: { a6: { tofu: 'like', bean: 'dislike' }, a5: 'chicken curry', a4: 'me' } });
  assert.equal(r.plan.food, food);
  const { decodeBackup } = await import('../../sprig/backup.js');
  const saved = await decodeBackup(r.plan_code);
  assert.deepEqual([saved.answers.a6, saved.answers.a5, saved.answers.a4], [{ tofu: 'like', bean: 'dislike' }, 'chicken curry', 'me']);
  assert.ok(!r.plan.ideas.some((x) => /bean/i.test(x.idea)), 'disliked foods are left out');
  await bad('adjust_plan', { plan_code: first.plan_code, add_answers: { a1: { beef: 3 } } }, /unknown key "a1"/);
});

/* ---------- first plan (design-doc cases 1–12) ---------- */

test('1: recommend_plan matches the engine: skip chicken at lunch', async () => {
  const r = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  assert.equal(r.plan.headline, 'For the next 14 days, skip chicken at lunch.');
  assert.equal(r.plan.dose, buildPlan(case1).dose);
  assert.deepEqual(r.ranking.map((x) => [x.food.split(' ')[0], x.score]), [['Chicken', 32], ['Pork', 9.6], ['Beef', 3.2]]);
  assert.equal(r.next_check_in.date, week(1));
  assert.equal(r.eating_guidelines.level, 'vegetarian');
  assert.ok(r.restore_link.startsWith('https://sprigforward.com/#restore=1'));
});

test('times a week are bucketed like the A1 grid; missing foods count as 0', async () => {
  const r = await ok('recommend_plan', { answers: { a1: { chicken: 7, pork: 4, beef: '3-5' }, a2: case1.a2, c2: case1.c2, d1: 'pre-action', d2: 'one' }, today: T0 });
  assert.equal(r.plan.dose, 'skip chicken at lunch');
  assert.ok(r.assumptions.some((n) => /Counted as 0/.test(n)));
});

test('2: ease² for pre-decision and stepping-stone notes', async () => {
  const r = await ok('recommend_plan', { answers: withLabels(case2), today: T0 });
  assert.equal(r.plan.dose, 'replace pork at 3 meals');
  assert.ok(r.plan.notes.some((n) => /one change at a time/.test(n)));
});

test('4: one-meal style, pre-decision: breakfast 3 days a week', async () => {
  const r = await ok('recommend_plan', { answers: withLabels({ a1: { eggs: 3, chicken: 2 }, a2: { eggs: ['breakfast'], chicken: ['dinner'] }, d1: 'pre-decision', d2: 'meal' }), today: T0 });
  assert.equal(r.plan.dose, 'make breakfast plant-based 3 days a week');
});

test('9–12: "not for me" gives one alternative, then the menu, then a pick', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const alt = await ok('adjust_plan', { plan_code: first.plan_code, reason: 'hard' });
  assert.equal(alt.plan.dose, buildPlan(case1, alternativeFor(case1, {}, 'hard')).dose);
  assert.equal(alt.plan.dose, 'replace chicken at 3 meals');
  const menu = await ok('adjust_plan', { plan_code: alt.plan_code, reason: 'keep' });
  assert.equal(menu.plan, null);
  assert.deepEqual(menu.menu.map((m) => m.food), ['chicken', 'pork', 'beef']);
  const picked = await ok('adjust_plan', { plan_code: menu.plan_code, menu_pick: { food: 'pork', style: 'one' } });
  assert.equal(picked.plan.food, 'pork');
  assert.ok(picked.plan.notes.some((n) => /one change at a time/.test(n)), 'a pick that isn’t the top food gets stepping-stone notes');
});

test('10 and 11: keep → next food; routine → the meal style', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  assert.equal((await ok('adjust_plan', { plan_code: first.plan_code, reason: 'keep' })).plan.dose, 'skip pork completely');
  assert.equal((await ok('adjust_plan', { plan_code: first.plan_code, reason: 'routine' })).plan.dose, 'make lunch plant-based every day');
});

test('adjust_plan: start date', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  assert.equal(first.plan.if_then, undefined);
  const r = await ok('adjust_plan', { plan_code: first.plan_code, start_date: '2026-12-07' });
  assert.equal(r.next_check_in.date, '2026-12-14');
});

/* ---------- check-ins and next changes (cases 16–25) ---------- */

async function checkins(code, weeks) {
  let r;
  for (const [i, w] of weeks.entries()) {
    r = await ok('check_in', { plan_code: code, date: week(i + 1), ...w });
    code = r.plan_code;
  }
  return r;
}
const wk = (stick, ease, extra = {}) => ({ changes: [{ change_id: 'c1', stick, ...(ease ? { ease } : {}) }], more: ['none'], ...extra });

test('week 1 asks what’s hardest; week 2 asks sustain and ease', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  assert.deepEqual(first.next_check_in.questions.map((q) => q.id), ['changes[].stick', 'more', 'hardest']);
  const w1 = await ok('check_in', { plan_code: first.plan_code, date: week(1), ...wk(2, null, { hardest: 'cravings' }) });
  assert.ok(w1.smaller_steps.some((s) => s.dose === 'replace chicken at 3 meals'));
  assert.ok(w1.feedback.some((f) => /^For cravings: “If I crave/.test(f)));
  assert.deepEqual(w1.next_check_in.questions.map((q) => q.id), ['changes[].stick', 'more', 'sustain', 'changes[].ease']);
});

test('16: two on-track weeks trigger the offer', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const r = await checkins(first.plan_code, [wk(3), wk(4, 3, { sustain: 'yes' })]);
  assert.equal(r.offer_next_change, true);
});

test('17: eating more of another product blocks the offer', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const r = await checkins(first.plan_code, [wk(3), { ...wk(4, 3), more: ['eggs'] }]);
  assert.equal(r.offer_next_change, false);
  assert.ok(r.feedback.some((f) => /eating more eggs/.test(f)));
});

test('Week 2 "Not really" holds the offer and suggests a smaller step', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const r = await checkins(first.plan_code, [wk(3), wk(4, 3, { sustain: 'no' })]);
  assert.equal(r.offer_next_change, false);
  const smaller = await ok('adjust_plan', { plan_code: r.plan_code, smaller: 'c1' });
  assert.equal(smaller.plan.dose, 'replace chicken at 3 meals');
});

test('19 and 20: "not yet" waits two check-ins; "happy" stops offers', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const r = await checkins(first.plan_code, [wk(3), wk(4, 3)]);
  const notYet = await ok('next_change', { plan_code: r.plan_code, answer: 'not_yet' });
  let s = await ok('check_in', { plan_code: notYet.plan_code, date: week(3), ...wk(4, 3) });
  assert.equal(s.offer_next_change, false);
  s = await ok('check_in', { plan_code: s.plan_code, date: week(4), ...wk(4, 3) });
  assert.equal(s.offer_next_change, true);
  const happy = await ok('next_change', { plan_code: s.plan_code, answer: 'happy' });
  s = await checkins(happy.plan_code, [wk(4, 3), wk(4, 3)]);
  assert.equal(s.offer_next_change, false);
});

test('21: a stepping stone leads to the food it stood in for', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case2), today: T0 });
  const r = await checkins(first.plan_code, [wk(3), wk(4, 2)]);
  assert.equal(r.offer_next_change, true);
  const rate = await ok('next_change', { plan_code: r.plan_code, answer: 'yes' });
  assert.equal(rate.status, 'rate_ease');
  const ease = Object.fromEntries(rate.foods.map((f) => [f.id, 4]));
  const prop = await ok('next_change', { plan_code: rate.plan_code, ease_ratings: ease });
  assert.equal(prop.status, 'proposal');
  assert.equal(prop.proposal.dose, 'replace chicken at 3 meals'); // no meals ticked for chicken, so a count
  const started = await ok('next_change', { plan_code: prop.plan_code, action: 'start' });
  assert.equal(started.status, 'started');
  const p = await ok('progress', { plan_code: started.plan_code });
  assert.equal(p.changes.length, 2);
  assert.equal(p.changes[1].change_id, 'c2');
  // The new change restarts the two weeks before another offer.
  const after = await checkins(started.plan_code, [
    { changes: [{ change_id: 'c1', stick: 4, ease: 2 }, { change_id: 'c2', stick: 4 }], more: ['none'] },
  ]);
  assert.equal(after.offer_next_change, false);
});

test('next change: "not for me" gives one alternative, then a menu', async () => {
  const first = await ok('recommend_plan', { answers: { ...withLabels(case2), a2: { chicken: ['dinner'] } }, today: T0 });
  const r = await checkins(first.plan_code, [wk(3), wk(4, 2)]);
  const prop = await ok('next_change', { plan_code: r.plan_code, answer: 'yes', ease_ratings: { chicken: 4, pork: 2 } });
  const alt = await ok('next_change', { plan_code: prop.plan_code, action: 'not_for_me', reason: 'routine' });
  assert.equal(alt.status, 'proposal');
  assert.notEqual(alt.proposal.dose, prop.proposal.dose);
  const menu = await ok('next_change', { plan_code: alt.plan_code, action: 'not_for_me', reason: 'keep' });
  assert.equal(menu.status, 'menu');
  const pick = menu.menu[0].choices[1].menu_pick;
  const started = await ok('next_change', { plan_code: menu.plan_code, action: 'menu_pick', menu_pick: pick });
  assert.equal(started.status, 'started');
});

test('next_change before an offer is due explains the pace', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const r = await call('next_change', { plan_code: first.plan_code, answer: 'yes' });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /two on-track/);
});

test('22: a habit after three easy, on-track weeks, no earlier than week 6', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const code = (await checkins(first.plan_code, [wk(3), wk(3, 3), wk(3, 3), wk(3, 2), wk(3, 2)])).plan_code;
  const w6 = await ok('check_in', { plan_code: code, date: week(6), ...wk(3, 2) });
  assert.deepEqual(w6.habits_formed, ['c1']);
  assert.ok((await ok('progress', { plan_code: w6.plan_code })).changes[0].habit);
});

/* ---------- guidelines, interop and errors ---------- */

test('guidelines: vegetarian while meat is left; plant-based once it isn’t', async () => {
  const veg = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  assert.match(veg.eating_guidelines.rules.join(' '), /dairy is fine/);
  assert.match(veg.eating_guidelines.rules.join(' '), /skip chicken at lunch/);
  const pb = await ok('recommend_plan', { answers: { a1: { eggs: 4, cheese: 4 }, c2: { eggs: 2, cheese: 4 }, d1: 'action', d2: 'one' }, today: T0 });
  assert.equal(pb.eating_guidelines.level, 'plant-based');
  assert.ok(pb.eating_guidelines.ask_about.includes('butter'));
  const dis = await ok('recommend_plan', { answers: { ...withLabels(case1), a6: { tofu: 'dislike' } }, today: T0 });
  assert.match(dis.eating_guidelines.rules.join(' '), /don’t like: tofu/);
});

test('plan codes are the browser version’s backup codes, both ways', async () => {
  const r = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const data = await decodeBackup(r.plan_code); // what the web page does with #restore=
  assert.equal(data.v, 1);
  assert.equal(data.answers.a1.chicken, 3);
  assert.equal(data.startDate, T0);
  const web = await encodeBackup(backupData({ ...data, weekly: [{ date: week(1), changes: { c1: { stick: 3 } }, more: ['none'] }] }));
  const p = await ok('progress', { plan_code: `https://sprigforward.com/#restore=${web}` });
  assert.equal(p.check_ins_done, 1);
});

test('bad input is refused with a clear message', async () => {
  for (const [name, args, re] of [
    ['progress', { plan_code: 'not-a-code' }, /couldn’t be read.*start fresh/],
    ['recommend_plan', { answers: {} }, /a1/],
    ['recommend_plan', { answers: { a1: { lamb: 3 } } }, /needs at least one of Sprig’s foods/],
    ['recommend_plan', { answers: { a1: { chicken: 3 }, d1: 'ready' } }, /d1 should be one of/],
    ['explain', { topic: 'why_this_food' }, /plan_code is required.*saved/],
  ]) {
    const r = await call(name, args);
    assert.equal(r.isError, true, name);
    assert.match(r.content[0].text, re);
  }
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const missing = await call('check_in', { plan_code: first.plan_code, changes: [], more: ['none'] });
  assert.match(missing.content[0].text, /skip chicken at lunch/);
});

test('explain: why this food, tiers and evidence', async () => {
  const first = await ok('recommend_plan', { answers: withLabels(case1), today: T0 });
  const why = await call('explain', { topic: 'why_this_food', plan_code: first.plan_code });
  assert.match(why.content[0].text, /Chicken came out on top/);
  assert.match(why.content[0].text, /\[1\]/);
  const ev = await ok('explain', { topic: 'evidence' });
  assert.ok(ev.references.length >= 10);
});

// The connector's check-in feedback is the web page's, word for word.
import { checkinFeedback } from '../../sprig/score.js';
test('check_in feedback matches the web page (shared checkinFeedback)', async () => {
  const plan = await ok('recommend_plan', { answers: { a1: { chicken: 8, pork: 4, beef: 4 }, a2: { chicken: ['lunch'] }, c2: { chicken: 4, pork: 2, beef: 2 }, d1: 'pre-action', d2: 'one' }, today: '2026-12-01' });
  const ci = await ok('check_in', { plan_code: plan.plan_code, date: '2026-12-08', changes: [{ change_id: 'c1', stick: 1 }], more: ['fish'], hardest: 'cravings' });
  const state = await decodeBackup(ci.plan_code);
  const web = checkinFeedback(state, 0).map((x) => x.text);
  for (const t of web) assert.ok(ci.feedback.includes(t), `missing: ${t}`);
});

test('rate limit: over the per-IP limit gets 429 with Retry-After, keyed by CF-Connecting-IP', async () => {
  const seen = [];
  let allowed = 1;
  const env = { PER_IP: { limit: async ({ key }) => { seen.push(key); return { success: allowed-- > 0 }; } } };
  const req = () => new Request('http://x/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'CF-Connecting-IP': '203.0.113.7' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) });
  assert.equal((await worker.fetch(req(), env)).status, 200);
  const r = await worker.fetch(req(), env);
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('Retry-After'), '60');
  assert.deepEqual(seen, ['203.0.113.7', '203.0.113.7']);
  // without the binding (tests, local runs) nothing is limited
  assert.equal((await worker.fetch(req())).status, 200);
});

// MCP Apps view (optional; text results stay complete without it).
test('view: six tools point to the view’s versioned address, and resources/read serves it as an MCP App', async () => {
  const { result } = await rpc('tools/list', {});
  const withUi = result.tools.filter((t) => t._meta?.ui?.resourceUri === VIEW_URI).map((t) => t.name).sort();
  assert.deepEqual(withUi, ['adjust_plan', 'check_in', 'get_questionnaire', 'next_change', 'progress', 'recommend_plan']);
  const read = await rpc('resources/read', { uri: VIEW_URI });
  const c = read.result.contents[0];
  assert.equal(c.mimeType, 'text/html;profile=mcp-app');
  assert.match(c.text, /^<!doctype html>/);
  assert.match(c.text, /ui\/initialize/);
  assert.doesNotMatch(c.text, /<script[^>]+src=|<link[^>]+href=|https?:\/\/[^"' ]+\.(js|css)/, 'no external scripts or styles');
  // listed like the official SDK does, and the older flat key is set too
  const list = await rpc('resources/list', {});
  assert.ok(list.result.resources.some((r) => r.uri === VIEW_URI && r.mimeType === 'text/html;profile=mcp-app'));
  assert.ok(result.tools.filter((t) => t._meta?.['ui/resourceUri'] === VIEW_URI).length === 6);
  // older addresses (the plain one, or an earlier hash) still get the current view
  for (const uri of ['ui://sprig/app', 'ui://sprig/app-old1', 'ui://fortnight/app', 'ui://fortnight/app-old1', 'ui://plantnight/app', 'ui://plantnight/app-old1']) {
    const r = (await rpc('resources/read', { uri })).result.contents[0];
    assert.equal(r.uri, uri);
    assert.equal(r.text, c.text);
  }
});

// A view cached from before a question was added must still be able to move past it: every
// choice question in the data carries an options list, even when the view fills it in itself.
test('view data: every choice question has an options list, so older cached views can draw it', async () => {
  for (const args of [{}, { version: 'full' }, { a1: { chicken: '6–10' } }]) {
    const { result } = await rpc('tools/call', { name: 'get_questionnaire', arguments: args });
    for (const q of result.structuredContent.sections.flatMap((s) => s.questions)) {
      if (['multi', 'choice', 'scale'].includes(q.type)) assert.ok(Array.isArray(q.options), `${JSON.stringify(args)} ${q.id}`);
    }
  }
});

test('usage counts: event, tool or app name, outcome and country only; never answers or addresses', async () => {
  const points = [];
  const env = { USAGE: { writeDataPoint: (p) => points.push(p) } };
  const send = (body) => {
    const r = new Request('http://x/mcp', { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '203.0.113.7' }, body: JSON.stringify(body) });
    Object.defineProperty(r, 'cf', { value: { country: 'GB' } });
    return worker.fetch(r, env);
  };
  await send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai<script>', version: '1' } } });
  await send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'recommend_plan', arguments: { answers: withLabels(case1), today: T0 } } });
  await send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'check_in', arguments: { plan_code: 'nope' } } });
  await send({ jsonrpc: '2.0', id: 4, method: 'ping' });
  assert.deepEqual(points.map((p) => p.blobs), [
    ['connect', 'claude-aiscript', '', 'GB'],
    ['tool', 'recommend_plan', 'ok', 'GB'],
    ['tool', 'check_in', 'input_error', 'GB'],
  ]);
  const all = JSON.stringify(points);
  assert.ok(!all.includes('203.0.113.7') && !all.includes('chicken'));
  // a failing analytics write never breaks a request
  const broken = { USAGE: { writeDataPoint: () => { throw new Error('down'); } } };
  const r = await worker.fetch(new Request('http://x/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'initialize', params: {} }) }), broken);
  assert.equal(r.status, 200);
});

test('get_questionnaire text has every option value, so apps without structured results can ask it', async () => {
  for (const version of ['short', 'full']) {
  const r = await call('get_questionnaire', { version });
  const text = r.content[0].text;
  for (const s of r.structuredContent.sections) for (const q of s.questions) {
    assert.ok(text.includes(`- ${q.id} (`), q.id);
    for (const o of q.options || []) assert.ok(text.includes(String(o.value)), `${q.id}: ${o.value}`);
    for (const row of q.rows || []) assert.ok(text.includes(`${row.id} = `), `${q.id}: row ${row.id}`);
  }
  assert.match(text, /- d4what \(free text\): What is it\? \[Only when d4 is "yes"\.\]/);
  assert.doesNotMatch(text, /D3|structured result/);
  }
});

test('every question with more than 4 options has a card version with 4 choices at most per card', async () => {
  const { cardLines } = await import('../src/tools.js');
  const { QUESTIONNAIRE, SHORT_QUESTIONNAIRE, FOLLOW_UPS } = await import('../src/content.js');
  for (const q of [...QUESTIONNAIRE, ...SHORT_QUESTIONNAIRE].flatMap((s) => s.questions).concat(FOLLOW_UPS.flatMap((f) => f.questions))) {
    const line = cardLines(q);
    if (!q.options || q.options.length <= 4) { assert.equal(line, null, q.id); continue; }
    assert.ok(line, q.id);
    if (q.id === 'a1') continue;
    if (q.id === 'likes') { assert.match(line, /^two cards/); for (const c of line.split(': ').slice(1).join(': ').split(' → then ')) assert.ok(c.split(' | ').length <= 4, c); continue; }
    if (/^(only their b2|not on cards)/.test(line)) { assert.match(line, /open question/, q.id); continue; }
    assert.doesNotMatch(line, /→|card \d/, `${q.id}: one card only`);
    const cards = line.replace(/(, one card per (row|change))?\. (Record|Combine).*$|(, one card per (row|change))?\.$/, '').split(/ → then |; /).map((c) => c.replace(/^card \d+: /, '').split(' | '));
    for (const c of cards) assert.ok(c.length >= 2 && c.length <= 4, `${q.id}: ${c.join(' | ')}`);
    // every recorded value is one the tools accept
    for (const m of line.matchAll(/ = (\w+)/g)) assert.ok(q.options.some((o) => String(o.value) === m[1]), `${q.id}: ${m[1]}`);
  }
  assert.equal(cardLines(QUESTIONNAIRE[0].questions[0]), '0 = 0 | 1–2 = 1–2 | 3–5 = 3–5 | 6 or more = 8, one card per row. If they type an exact number instead (the app’s Other box), record that number.');
});

test('four-point scales keep the plan’s thresholds: easy at 2 or less, hard at 4 or more', async () => {
  const { cardLines } = await import('../src/tools.js');
  assert.equal(cardLines({ id: 'c2', type: 'grid', options: [] }), 'Very easy = 1 | Easy = 2 | Hard = 4 | Very hard = 5, one card per row.');
  assert.equal(cardLines({ id: 'changes[].stick', type: 'choice', for_changes: [{}], options: [] }), 'All the way = 4 | Mostly = 3 | About half the time = 2 | A little or not at all = 1.');
});

test('check-in questions are in the result text, with options and 4-choice cards', async () => {
  const plan = await call('recommend_plan', { answers: withLabels(case1), today: T0 });
  const text = plan.content[0].text;
  for (const q of plan.structuredContent.next_check_in.questions) {
    assert.ok(text.includes(`- ${q.id} (`), q.id);
    for (const o of q.options) assert.ok(text.includes(`${o.value} = ${o.label}`) || text.includes(` ${o.label}`), `${q.id}: ${o.label}`);
  }
  assert.match(text, /Cards \(4 choices at most\): All the way = 4 \| Mostly = 3 \| About half the time = 2 \| A little or not at all = 1\./);
  assert.match(text, /Cards \(4 choices at most\): No \| Yes\. After Yes, ask which on its own as an open question/);
});

test('directory requirements: every tool has a title, short name and read-only annotations', async () => {
  const { result } = await rpc('tools/list', {});
  for (const t of result.tools) {
    assert.ok(t.name.length <= 64, t.name);
    assert.ok(t.title && t.annotations.title, `${t.name} title`);
    assert.equal(t.annotations.readOnlyHint, true, t.name);
    assert.equal(t.annotations.destructiveHint, false, t.name);
  }
});

test('first plan: weekly reminder details, and the code kept out of replies', async () => {
  const r = await call('recommend_plan', { answers: withLabels(case1), today: T0 });
  const d = r.structuredContent;
  assert.deepEqual(d.reminder, { title: 'Sprig check-in', first_date: week(1), repeat: 'weekly', note: d.reminder.note });
  assert.match(r.content[0].text, /If they’d like a weekly reminder/);
  assert.match(r.content[0].text, /Keep it out of your reply/);
  const { result } = await rpc('initialize', { protocolVersion: '2025-06-18' });
  assert.match(result.instructions, /First moment/);
  assert.match(result.instructions, /if they've saved a plan code, use it/);
  // Nothing asks the assistant to search its memory or the chat, or names other tools to use.
  assert.doesNotMatch(result.instructions, /earlier in the chat|scheduled tasks|calendar/);
});

test('edge cases: already plant-based, other foods, common food names, missed weeks', async () => {
  const none = await ok('recommend_plan', { answers: { a1: { chicken: 0, eggs: 0 }, d1: 'action' }, today: T0 });
  assert.equal(none.status, 'already_plant_based');
  assert.ok(none.ideas.some((x) => /baked goods/.test(x)));
  const other = await ok('recommend_plan', { answers: { a1: { lamb: 3, shrimp: 4, bacon: '1-2' }, c2: { shellfish: 2 }, d1: 'pre-action', d2: 'one' }, today: '2026-01-05' });
  assert.ok(other.assumptions.some((n) => /not counted: lamb/.test(n)));
  assert.equal(other.plan.food, 'shrimp and shellfish');
  const late = await call('progress', { plan_code: other.plan_code });
  assert.match(late.content[0].text, /\(due now\)/);
});

test('vitamin B12 note once no meat or fish is left, not before', async () => {
  const meatEater = await ok('recommend_plan', { answers: { a1: { chicken: 3, beef: 2, milk: 3 } }, today: T0 });
  assert.equal(meatEater.eating_guidelines.nutrition, null);
  assert.ok(!meatEater.eating_guidelines.rules.some((r) => /B12/.test(r)));
  // Still eating some chicken after a partial cut: no note yet.
  const partial = await ok('recommend_plan', { answers: { a1: { chicken: 3, eggs: 2, cheese: 3 } }, today: T0 });
  assert.equal(partial.eating_guidelines.level, 'vegetarian');
  assert.equal(partial.eating_guidelines.nutrition, null);
  const vegetarian = await ok('recommend_plan', { answers: { a1: { eggs: 3, cheese: 3, milk: 4 } }, today: T0 });
  assert.equal(vegetarian.eating_guidelines.level, 'plant-based');
  assert.match(vegetarian.eating_guidelines.nutrition, /fortified foods/);
});

test('adjust_plan add_answers: new tastes add to earlier ones', async () => {
  const first = await ok('recommend_plan', { answers: { a1: { chicken: 3 }, likes: ['chickpea'], dislikes: ['mushroom', 'tofu'] }, today: T0 });
  const more = await ok('adjust_plan', { plan_code: first.plan_code, add_answers: { a6: { tempeh: 'like' } } });
  const ideas = more.plan.ideas.map((i) => i.idea).join(' ');
  assert.ok(!/tofu|mushroom/.test(ideas), ideas);
  assert.match(ideas, /chickpea/);
});

test('menu after two "not for me": smallest steps, nothing already turned down', async () => {
  const first = await ok('recommend_plan', { answers: { a1: { chicken: 3, eggs: 2, fish: 2 }, a2: { chicken: ['lunch', 'dinner'] }, d1: 'pre-action' }, today: T0 });
  const alt = await ok('adjust_plan', { plan_code: first.plan_code, reason: 'hard' });
  const menu = await ok('adjust_plan', { plan_code: alt.plan_code, reason: 'hard' });
  const doses = menu.menu.flatMap((m) => m.choices.map((c) => c.dose));
  assert.ok(!doses.includes(first.plan.dose) && !doses.includes(alt.plan.dose), doses.join(' | '));
  assert.ok(doses.every((d) => /at 3 meals|3 days a week/.test(d)), doses.join(' | '));
  assert.ok(!doses.some((d) => /skip fish at|where you usually have/.test(d)), doses.join(' | '));
});

test('feeling unwell: doctor or dietitian, and no smaller step that isn’t smaller', async () => {
  const f = await ok('recommend_plan', { answers: { a1: { chicken: '3–5' } }, today: T0 });
  const c = await ok('check_in', { plan_code: f.plan_code, date: week(1), changes: [{ change_id: 'c1', stick: 0 }], more: ['none'], hardest: ['unwell'] });
  assert.ok(c.feedback.some((x) => /doctor or dietitian/.test(x)));
  const alt = await ok('adjust_plan', { plan_code: f.plan_code, reason: 'hard' });
  assert.notEqual(alt.plan?.dose, f.plan.dose);
});
