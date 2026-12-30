// The Sprig tools. Each takes a plan code (the browser version's progress code) and returns a new
// one, so nothing is stored on the server. All plan rules come from the browser version's engine.
import {
  PRODUCTS, FREQ, MEALS, PLACES, HOW_OFTEN, REASONS, BARRIERS, STAGES, PLANT_FOODS, byId,
  buildPlan, alternativeFor, menuOptions, rejectedDoses, MENU_LEVEL, suggestIfThen, recipeFor, listJoin,
  CUT_LEVELS, MEAL_LEVELS, REJECT_REASONS, HIDDEN, ON_TRACK, offerDue, habitWeek, askEaseFromWeek,
  remainingServings, progress as foodsProgress, nextCandidates, nextChange, reaskFoods,
  changesList, planFor, changeLabel, entriesFor, weekOf, isHabit, setChangeOv, smallerOv,
  nextAlternative as sharedNextAlternative, startChange as sharedStartChange, checkinFeedback, topFoods, likeOptions, B12_NOTE, planFoods, DISHES, DISH_OPTIONS,
} from '../../sprig/score.js';
import { backupData, encodeBackup, decodeBackup, restoreLink, NewerVersionError } from '../../sprig/backup.js';
import { QUESTIONNAIRE, SHORT_QUESTIONNAIRE, FOLLOW_UPS, SHORT_TIPS, LIKE_OPTIONS, ASKING_TIPS, MOTIVES, C1_STATEMENTS, WEB_URL, TIERS_TEXT, METHOD_TEXT, cite } from './content.js';

export class InputError extends Error {}
const fail = (msg) => { throw new InputError(msg); };

const STICK = [[4, 'All the way'], [3, 'Mostly'], [2, 'About half the time'], [1, 'A little'], [0, 'Not at all']];
const STICK_IDS = { all_the_way: 4, mostly: 3, about_half: 2, a_little: 1, not_at_all: 0 };
const HIDDEN_TIPS = {
  baked: 'Plenty of bakeries and supermarkets sell vegan cakes and cookies, and flax eggs and plant milk work in most home baking.',
  butter: 'Olive oil or a plant-based butter works in almost everything.',
  gelatin: 'Gelatin turns up in gummy sweets, marshmallows and some desserts; look for versions made with agar or pectin.',
};
const MEAT_FISH = ['chicken', 'turkey', 'fish', 'shellfish', 'pork', 'beef'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const label = (list, id) => (list.find(([k]) => k === id) || [])[1];

/* ---------- dates ---------- */

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const todayUTC = () => new Date().toISOString().slice(0, 10);
function dateArg(v, name) {
  if (v == null) return todayUTC();
  if (typeof v !== 'string' || !ISO.test(v) || Number.isNaN(Date.parse(v))) fail(`${name} must be a date like 2026-12-03.`);
  return v;
}
function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* ---------- plan codes ---------- */

const MAX_CODE = 20000;
async function readCode(code) {
  if (typeof code !== 'string' || !code.trim()) fail('plan_code is required. If they’ve saved a Sprig plan code, use it; otherwise ask for it or offer to start fresh with get_questionnaire (about two minutes).');
  const c = code.trim().replace(/^.*#restore=/, ''); // a whole restore link works too
  if (c.length > MAX_CODE) fail('That plan code is too long to be a Sprig code.');
  let data;
  try { data = await decodeBackup(c); } catch (e) {
    fail(e instanceof NewerVersionError ? 'That plan code was made by a newer version of Sprig. Ask the person to use the web page for now.' : 'That plan code couldn’t be read; it may have been cut short when it was copied. Say so kindly, and offer to try the whole code again or to start fresh with get_questionnaire (about two minutes).');
  }
  const { v, savedAt, ...state } = data;
  if (!state.plannedAt) fail('That plan code has answers but no plan yet. Call recommend_plan with the answers to make one.');
  state.extra ||= [];
  state.weekly ||= [];
  return state;
}
// The browser version's backup format, plus two keys only the connector reads (the browser keeps
// "menu" too; "mcpNext" is the next-change flow in progress).
async function writeCode(state) {
  const data = backupData(state);
  if (state.menu) data.menu = true;
  if (state.mcpNext) data.mcpNext = state.mcpNext;
  return encodeBackup(data);
}
function logChoice(state, entry) { (state.choiceLog ||= []).push({ at: new Date().toISOString(), ...entry }); }

/* ---------- answers ---------- */

const FREQ_LABELS = Object.fromEntries(FREQ.map((f, i) => [f.label.replace('–', '-'), i]));
function freqIndex(v, food) {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
    const n = Math.round(v);
    return n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 10 ? 3 : 4;
  }
  if (typeof v === 'string') {
    const k = v.trim().replace(/[–—]/g, '-').replace(/\s/g, '');
    if (k in FREQ_LABELS) return FREQ_LABELS[k];
    if (/^\d+(\.\d+)?$/.test(k)) return freqIndex(Number(k), food);
  }
  return fail(`a1.${food} should be times a week as a number, or one of 0, 1–2, 3–5, 6–10, 11+.`);
}
const oneOf = (v, ids, name) => (ids.includes(v) ? v : fail(`${name} should be one of: ${ids.join(', ')}.`));
const scale = (v, name) => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : fail(`${name} should be a whole number from 1 to 5.`));
const obj = (v, name) => (v == null ? {} : typeof v === 'object' && !Array.isArray(v) ? v : fail(`${name} should be an object.`));
const arr = (v, name) => (v == null ? [] : Array.isArray(v) ? v : fail(`${name} should be a list.`));
const text = (v, name, max = 300) => (v == null || v === '' ? undefined : typeof v === 'string' && v.length <= max ? v.trim() : fail(`${name} should be text up to ${max} characters.`));
const ids = (list) => list.map(([k]) => k);
const FOOD_IDS = PRODUCTS.map((p) => p.id);
// Common names the AI might use for Sprig's foods.
const FOOD_ALIASES = {
  shrimp: 'shellfish', prawns: 'shellfish', crab: 'shellfish', lobster: 'shellfish', clams: 'shellfish', mussels: 'shellfish', oysters: 'shellfish', scallops: 'shellfish',
  salmon: 'fish', tuna: 'fish', cod: 'fish', tilapia: 'fish', seafood: 'fish',
  bacon: 'pork', ham: 'pork', sausage: 'pork', steak: 'beef', burgers: 'beef', burger: 'beef', egg: 'eggs', yogurt: 'milk', yoghurt: 'milk', dairy: 'milk',
};
const keyIn = (k, allowed, name) => (allowed.includes(k) ? k : fail(`${name} has an unknown key "${k}". Use: ${allowed.join(', ')}.`));

// Turns the AI's answers into the browser version's answer format. Returns notes on anything assumed.
export function normalizeAnswers(raw) {
  const r = obj(raw, 'answers');
  const notes = [];
  const a = { a1: {}, a2: {}, a3: {}, where: {}, dishes: {}, a6: {}, b1: {}, c1: {}, c2: {} };
  const a1 = obj(r.a1, 'a1');
  if (!Object.keys(a1).length) fail('a1 (how often they eat each food) is needed for a plan.');
  const notListed = [];
  for (const [raw, v] of Object.entries(a1)) {
    const k = FOOD_IDS.includes(raw) ? raw : FOOD_ALIASES[String(raw).toLowerCase().trim()];
    if (!k) { notListed.push(raw); continue; }
    const i = freqIndex(v, raw);
    a.a1[k] = Math.max(a.a1[k] ?? 0, i);
  }
  if (notListed.length) notes.push(`Not on Sprig’s list yet, so not counted: ${listJoin(notListed)}.`);
  if (!Object.keys(a.a1).length) fail(`a1 needs at least one of Sprig’s foods: ${FOOD_IDS.join(', ')}.`);
  const missing = FOOD_IDS.filter((id) => a.a1[id] == null);
  for (const id of missing) a.a1[id] = 0;
  if (missing.length) notes.push(`Counted as 0 a week: ${listJoin(missing.map((id) => byId[id].label.toLowerCase()))}.`);
  for (const [k, v] of Object.entries(obj(r.a2, 'a2'))) {
    keyIn(k, FOOD_IDS, 'a2');
    const meals = arr(v, `a2.${k}`).map((m) => oneOf(String(m).toLowerCase(), MEALS, `a2.${k}`));
    if (meals.length && a.a1[k] >= 2) a.a2[k] = [...new Set(meals)];
  }
  if (r.eatout != null) { // the short version's one pick stands in for a3
    const place = oneOf(r.eatout, ['none', 'takeout', 'restaurant', 'cafeteria'], 'eatout');
    if (r.a3 == null) a.a3 = place === 'none' ? { home: 4 } : { [place]: 3 };
  }
  for (const [k, v] of Object.entries(obj(r.a3, 'a3'))) {
    keyIn(k, ids(PLACES), 'a3');
    const i = typeof v === 'string' ? HOW_OFTEN.findIndex((h) => h.toLowerCase() === v.trim().toLowerCase()) : v;
    a.a3[k] = Number.isInteger(i) && i >= 0 && i <= 4 ? i : fail(`a3.${k} should be 0–4 or one of: ${HOW_OFTEN.join(', ')}.`);
  }
  // "How do you usually have it?": where (food → places) and dishes (food → that food's dish ids).
  for (const [k, v] of Object.entries(obj(r.where, 'where'))) {
    keyIn(k, FOOD_IDS, 'where');
    const places = arr(v, `where.${k}`).map((x) => oneOf(x, ids(PLACES), `where.${k}`));
    if (places.length && a.a1[k] > 0) a.where[k] = [...new Set(places)];
  }
  for (const [k, v] of Object.entries(obj(r.dishes, 'dishes'))) {
    keyIn(k, FOOD_IDS, 'dishes');
    const ds = arr(v, `dishes.${k}`).map((x) => oneOf(x, ids(DISH_OPTIONS[k]), `dishes.${k}`));
    if (ds.length && a.a1[k] > 0) a.dishes[k] = [...new Set(ds)];
  }
  if (r.a4 != null) a.a4 = oneOf(r.a4, ['me', 'shared', 'other'], 'a4');
  a.a5 = text(r.a5, 'a5');
  // The short version's likes and dislikes over the same few foods; ones shown but picked in neither
  // count as "Not sure". The full a6 grid, if given, wins.
  if ((r.likes != null || r.dislikes != null) && r.a6 == null) for (const k of likeOptions(a.a1)) a.a6[k] = 'unsure';
  for (const k of arr(r.likes, 'likes')) a.a6[keyIn(k, ids(PLANT_FOODS), 'likes')] = 'like';
  for (const k of arr(r.dislikes, 'dislikes')) a.a6[keyIn(k, ids(PLANT_FOODS), 'dislikes')] = 'dislike';
  for (const [k, v] of Object.entries(obj(r.a6, 'a6'))) a.a6[keyIn(k, ids(PLANT_FOODS), 'a6')] = oneOf(v, ['like', 'unsure', 'dislike'], `a6.${k}`);
  for (const [k, v] of Object.entries(obj(r.b1, 'b1'))) a.b1[keyIn(k, ids(MOTIVES), 'b1')] = scale(v, `b1.${k}`);
  if (r.b2 != null) a.b2 = [...new Set(arr(r.b2, 'b2').map((x) => oneOf(x, ids(REASONS), 'b2')))];
  if (r.b4 != null) a.b4 = scale(r.b4, 'b4');
  if (r.reason != null) { // the short version's picks (any number) stand in for b2, b3 and b4
    const picks = (Array.isArray(r.reason) ? r.reason : [r.reason]).map((x) => oneOf(x, ids(REASONS), 'reason'));
    a.b2 = [...new Set([...(a.b2 || []), ...picks])];
    // The main one, for the plan's framing: the first picked in the listed order.
    if (r.b3 == null && picks.length) a.b3 = ids(REASONS).find((x) => picks.includes(x));
    if (picks.includes('animals') && a.b4 == null) a.b4 = 5;
  }
  if (r.b3 != null) a.b3 = oneOf(r.b3, a.b2 || [], 'b3 (one of the B2 reasons)');
  else if (a.b2?.length === 1) [a.b3] = a.b2;
  for (const [k, v] of Object.entries(obj(r.c1, 'c1'))) a.c1[keyIn(k, ids(C1_STATEMENTS), 'c1')] = scale(v, `c1.${k}`);
  for (const [k, v] of Object.entries(obj(r.c2, 'c2'))) { keyIn(k, FOOD_IDS, 'c2'); if (a.a1[k] >= 2) a.c2[k] = scale(v, `c2.${k}`); }
  const noEase = topFoods(a.a1, 3).filter((id) => a.c2[id] == null);
  if (noEase.length) notes.push(`No ease rating for ${listJoin(noEase.map((id) => byId[id].name))}, so a middle rating was used. Asking C2 makes the plan fit better.`);
  if (r.c3 != null) a.c3 = [...new Set((typeof r.c3 === 'string' ? [r.c3] : arr(r.c3, 'c3')).map((x) => oneOf(x, ids(BARRIERS), 'c3')))];
  if (r.c4 != null) a.c4 = oneOf(r.c4, ['never', 'stuck', 'partly', 'gaveup'], 'c4');
  a.c4why = text(r.c4why, 'c4why');
  if (r.d1 != null) a.d1 = oneOf(r.d1, ids(STAGES), 'd1');
  else notes.push('No stage (D1) given, so the plan assumes they want to cut back but haven’t started.');
  if (r.d2 != null) a.d2 = oneOf(r.d2, ['one', 'meal'], 'd2');
  if (r.d4 != null) a.d4 = oneOf(r.d4, ['yes', 'no'], 'd4');
  a.d4what = text(r.d4what, 'd4what');
  for (const k of Object.keys(a)) if (a[k] === undefined) delete a[k];
  return { answers: a, notes };
}

/* ---------- changes: the rules are shared with the web page in score.js ---------- */

const ideas = (a, p) => p.options.map((o) => ({ idea: o, recipe: recipeFor(o, a.a6) || null }));
// Ideas for the dishes they usually have the food in ("How do you usually have it?"), if they said.
const dishIdeasOut = (p) => (p.dishIdeas || []).map((d) => ({ dish: d.label, ideas: d.ideas.map((x) => ({ idea: x.idea, recipe: x.recipe || null })) }));
const dishText = (d) => `${d.dish}: ${d.ideas.map((x) => (x.recipe ? `[${x.idea}](${x.recipe})` : x.idea)).join(' or ')}`;
const ideaText = (xs) => listJoin(xs.map((x) => (x.recipe ? `${x.idea} (${x.recipe})` : x.idea)));

/* ---------- eating guidelines ---------- */

const optLabel = (pairs, k) => ((pairs.find(([v]) => v === k) || [])[1] || k).toLowerCase();
function howTheyEat(a) {
  return PRODUCTS.filter((p) => a.where?.[p.id]?.length || a.dishes?.[p.id]?.length).map((p) => {
    const dishes = (a.dishes?.[p.id] || []).filter((d) => d !== 'other').map((d) => optLabel(DISH_OPTIONS[p.id], d));
    const where = (a.where?.[p.id] || []).map((k) => optLabel(PLACES, k));
    return `${p.name}${dishes.length ? ` in ${listJoin(dishes)}` : ''}${where.length ? ` (${listJoin(where)})` : ''}`;
  }).join('; ');
}
export function eatingGuidelines(state) {
  const a = state.answers;
  const changes = changesList(state);
  const rem = remainingServings(a, changes);
  const level = MEAT_FISH.some((id) => rem[id] > 0) ? 'vegetarian' : 'plant-based';
  const cut = PRODUCTS.filter((p) => (a.a1?.[p.id] ?? 0) > 0 && rem[p.id] <= 0).map((p) => p.name);
  const current = changes.map((c) => changeLabel(a, c));
  const disliked = PLANT_FOODS.filter(([k]) => a.a6?.[k] === 'dislike').map(([, l]) => l.toLowerCase());
  const liked = PLANT_FOODS.filter(([k]) => a.a6?.[k] === 'like').map(([, l]) => l.toLowerCase());
  const askAbout = level === 'vegetarian'
    ? ['fish sauce', 'dashi', 'lard', 'chicken or beef stock', 'gelatin', 'anchovies in dressings and sauces']
    : ['fish sauce', 'dashi', 'lard', 'chicken or beef stock', 'gelatin', 'butter', 'ghee', 'cheese', 'eggs in breads, pasta and batters', 'milk, cream or yogurt in sauces'];
  const rules = [
    level === 'vegetarian'
      ? 'Level: vegetarian. Suggest dishes with no meat or fish; dairy is fine. Leave out dishes built around eggs (omelettes, egg sandwiches, frittatas).'
      : 'Level: fully plant-based. They no longer eat meat or fish, so suggest dishes with no animal products at all.',
    `Their current changes: ${current.join('; ')}. Suggestions must fit all of them.`,
    cut.length ? `Never suggest foods they’ve already cut: ${listJoin(cut)}.` : null,
    'Never suggest swapping to chicken, fish, eggs or another higher-impact animal product, even if it seems healthier or greener.',
    `Ask about hidden animal ingredients: ${listJoin(askAbout)}.`,
    disliked.length ? `Leave out foods they don’t like: ${listJoin(disliked)}.` : null,
    liked.length ? `Foods they like, good to lean on: ${listJoin(liked)}.` : null,
    howTheyEat(a) ? `How they usually have their top foods: ${howTheyEat(a)}. Shape suggestions around these dishes and places.` : null,
    'Menus: check a chain’s current menu with web search when you can, and say when you’re unsure. Never present a guess as a real menu item.',
    level === 'plant-based' ? `Nutrition: they no longer eat meat or fish. If it hasn’t come up, mention once: ${B12_NOTE}` : null,
  ].filter(Boolean);
  return { level, nutrition: level === 'plant-based' ? B12_NOTE : null, current_changes: current, foods_cut: cut, never_suggest: [...cut, 'dishes built around eggs', 'swaps to chicken, fish or other higher-impact foods'], ask_about: askAbout, dislikes: disliked, likes: liked, rules };
}

/* ---------- check-in questions ---------- */

function checkInQuestions(state) {
  const a = state.answers;
  const changes = changesList(state);
  // Only foods they've cut completely are left out (the first question covers those); a meal change or a partial cut still leaves room to eat more of its food.
  const targets = new Set(changes.map((c) => planFor(a, c)).filter((p) => p?.target && p.style !== 'meal' && p.level === 'full').map((p) => p.target.id));
  const others = moreOptions(a, targets);
  const easeDue = changes.filter((c) => weekOf(state, c.id) >= askEaseFromWeek);
  const qs = [
    { id: 'changes[].stick', ask: changes.length === 1 ? 'How did it go this past week?' : 'How did each change go this past week?',
      type: 'choice', for_changes: changes.map((c) => ({ change_id: c.id, change: changeLabel(a, c) })), options: STICK.map(([v, l]) => ({ value: v, label: l })) },
    { id: 'more', ask: 'Have you been eating more of any other animal products?', type: 'multi', options: [...others.map((o) => ({ value: o.id, label: o.label })), { value: 'none', label: 'No' }] },
  ];
  if (weekOf(state, 'c1') === 1) qs.push({ id: 'hardest', ask: 'What has been hard? Tick any.', type: 'multi', options: [...BARRIERS, ['nothing', 'Nothing really']].map(([v, l]) => ({ value: v, label: l })) });
  if (weekOf(state, 'c1') === 2) qs.push({ id: 'sustain', ask: 'Does this feel like something you could keep doing?', type: 'choice', options: [{ value: 'yes', label: 'Yes' }, { value: 'tweaks', label: 'With a few tweaks' }, { value: 'no', label: 'Not really' }] });
  if (easeDue.length) qs.push({ id: 'changes[].ease', ask: easeDue.length === 1 ? 'How easy is it to keep going? (1 = very easy, 5 = very hard)' : 'How easy is each change to keep going? (1 = very easy, 5 = very hard)', type: 'choice', for_changes: easeDue.map((c) => ({ change_id: c.id, change: changeLabel(a, c) })), options: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) })) });
  return qs;
}
// "Eating more of any other animal products?": besides their changes' foods, every food in the
// high and middle tiers (switching to those is what matters most to catch), plus the others they eat.
export function moreOptions(a, targets) {
  const others = PRODUCTS.filter((x) => !targets.has(x.id)).sort((x, y) => y.weight - x.weight);
  const eaten = others.filter((x) => (a.a1?.[x.id] || 0) > 0 || x.weight >= 3);
  return eaten.length ? eaten : others;
}
function nextCheckIn(state) {
  const due = addDays(state.startDate, 7 * (state.weekly.length + 1));
  return due;
}

/* ---------- shared result pieces ---------- */

// Up to 4 questions the person can tap to ask next, starting with what's likely hardest for them:
// their biggest barrier, where they usually have the food, the dish they usually have it in, a routine
// change coming up, then the plan itself.
const ORDER_AT = {
  takeout: (n) => `What can I get for takeout instead of ${n}?`,
  restaurant: (n) => `What can I order at restaurants instead of ${n}?`,
  cafeteria: (n) => `What can I pick at the cafeteria instead of ${n}?`,
  others: (n) => `How do I ask whoever cooks for meals without ${n}?`,
};
export function askNext(a, p) {
  const n = p.target.name;
  const meal = p.meal || 'dinner';
  const one = meal === 'snacks' ? 'snack' : meal;
  const many = meal === 'lunch' ? 'lunches' : meal === 'snacks' ? 'snacks' : `${meal}s`;
  const dish = (p.dishIdeas || [])[0];
  // Where, with the dish if they said: "What can I get for takeout instead of chicken sandwiches and wraps?"
  const thing = dish ? dish.short : n;
  const barrier = {
    dontknow: `What can I eat instead of ${n} this week?`,
    time: `Give me a quick ${one} without ${n}, 15 minutes or less`,
    cost: `What are some cheap swaps for ${n}?`,
    eatingout: (ORDER_AT[p.place] && p.place !== 'others' ? ORDER_AT[p.place] : ORDER_AT.restaurant)(thing),
    people: 'How do I make this work with the people I eat with?',
    nutrition: `How do I get enough protein without ${n}?`,
    unwell: 'How do I ease into this so I keep feeling good?',
    standout: `What can I say if someone asks why I’m skipping ${n}?`,
    cravings: `What helps when I’m craving ${n}?`,
  };
  const liked = p.target.swaps.find(([, f]) => a.a6?.[f] === 'like');
  const qs = [
    p.barrier && barrier[p.barrier],
    ORDER_AT[p.place]?.(p.place === 'others' ? n : thing),
    dish && dish.ask,
    a.d4 === 'yes' && (a.d4what ? `How do I stick with this during ${a.d4what.replace(/[.!?]+$/, '')}?` : 'How do I stick with this when my routine changes?'),
    p.style === 'meal' || p.level === 'mealtype' ? `Plan my ${many} for this week` : `Plan a week of meals without ${n}`,
    liked ? `Give me an easy recipe with ${liked[0]}` : 'Give me an easy recipe to start with',
    'Why did Sprig pick this for me?',
  ].filter(Boolean);
  return [...new Set(qs)].slice(0, 4);
}

function planCard(state) {
  const a = state.answers;
  const p = buildPlan(a, state.override || {});
  if (!p.target) return null;
  return {
    headline: `For the next ${p.days} days, ${p.dose}.`,
    food: p.target.name, style: p.style === 'meal' ? 'one meal plant-based' : 'cut one food', dose: p.dose,
    ideas: ideas(a, p), dish_ideas: dishIdeasOut(p), impact: p.impactLine, notes: p.notes,
    support: { title: p.support.title, tips: p.support.items, extra: p.support.secondary || null },
    framing: p.framing,
    ask_next: askNext(a, p),
    not_for_me: state.altShown ? 'This is the alternative they asked for. If it still isn’t right, adjust_plan shows a menu.' : 'If this isn’t right for them, call adjust_plan with their main reason.',
  };
}
function planText(card) {
  return [
    `**${card.headline}**`,
    card.dish_ideas.length ? `Ideas for how they usually have it: ${card.dish_ideas.map(dishText).join('; ')}.` : `Ideas: ${ideaText(card.ideas)}.`,
    card.impact, ...card.notes, ...card.framing,
    `${card.support.title}:`, ...card.support.tips.map((t) => `- ${t}`), card.support.extra,
  ].filter(Boolean).join('\n');
}
async function finish(state, out, lines) {
  const code = await writeCode(state);
  const g = eatingGuidelines(state);
  const result = {
    ...out,
    next_check_in: { date: nextCheckIn(state), questions: checkInQuestions(state) },
    eating_guidelines: g,
    plan_code: code,
    restore_link: restoreLink(WEB_URL, code),
  };
  const textOut = [
    ...lines,
    '',
    `Next check-in: ${result.next_check_in.date}${result.next_check_in.date <= todayUTC() ? ' (due now)' : ''} (weekly). Ask these, then call check_in:`,
    ...result.next_check_in.questions.flatMap(checkInLines),
    `Eating guidelines: ${g.rules.join(' ')}`,
    '',
    `Plan code for the next Sprig call. Keep it out of your reply unless they ask for it, want to keep it themselves, or this app can't save it (see the instructions): ${code}`,
    `Browser link, only if they want the web page: ${result.restore_link}`,
  ].join('\n');
  return { text: textOut, data: result };
}

/* ---------- tools ---------- */

// For the view's short form: rank a1 the way topFoods does.
const RANKING = { servings: Object.fromEntries(FREQ.map((f) => [f.label, f.mid])), weights: Object.fromEntries(PRODUCTS.map((p) => [p.id, p.weight])), likes: LIKE_OPTIONS };
const followUpData = (f) => ({ ids: f.ids, when: f.when, questions: f.questions });

export async function getQuestionnaire(args) {
  const version = args.version == null ? (args.section == null ? 'short' : 'full') : oneOf(args.version, ['short', 'full'], 'version');
  // Answers from a form they didn't finish, to fill it back in (the view sends them to the assistant's context).
  const prefill = args.answers == null ? undefined : obj(args.answers, 'answers');
  if (prefill && JSON.stringify(prefill).length > 5000) fail('answers is too long.');
  const then = 'If the person fills in the form in Sprig’s view, it calls recommend_plan itself. Otherwise call recommend_plan with the answers, keyed by question id (a1, a2, … d4what; reason in the short version).';
  if (version === 'full') {
    const section = args.section == null ? null : oneOf(String(args.section).toUpperCase(), ['A', 'B', 'C', 'D'], 'section');
    const sections = section ? QUESTIONNAIRE.filter((s) => s.id === section) : QUESTIONNAIRE;
    const data = { version, sections, prefill, ranking: RANKING, asking_tips: ASKING_TIPS, then }; // ranking: the view orders the foods for where and dishes
    const lines = sections.flatMap((s) => [`## ${s.id}. ${s.title}`, ...s.questions.flatMap(questionLines)]);
    return { text: ['Sprig questionnaire, full version.', '', ...lines, '', ...ASKING_TIPS.map((t) => `Tip: ${t}`)].join('\n'), data };
  }
  if (args.section != null) fail('section only works with version "full". The short version is one list.');
  // With their a1 answer, fill in the rows of the questions about their top foods.
  const rawA1 = args.a1 ?? prefill?.a1;
  const a1 = rawA1 == null ? null : normalizeAnswers({ a1: rawA1 }).answers.a1;
  const sections = SHORT_QUESTIONNAIRE.map((s) => ({ ...s, questions: s.questions.map((q) => {
    if (q.likes && a1) {
      const options = likeOptions(a1).map((id) => ({ value: id, label: PLANT_FOODS.find(([k]) => k === id)[1] }));
      return { ...q, options, condition: options.length ? undefined : 'Skip: they eat none of the listed foods.' };
    }
    if (q.likes) return { ...q, options: [] }; // filled in by the view from ranking.likes; an empty list keeps older cached views working
    if (q.how && a1) {
      const rows = planFoods({ a1, c2: prefill?.c2, d1: prefill?.d1 }, q.how);
      return { ...q, rows: rows.map((id) => ({ id, label: byId[id].label })), condition: rows.length ? q.condition : 'Skip: they eat none of the listed foods.' };
    }
    if (!q.top || !a1) return q;
    const top = topFoods(a1, q.top);
    return { ...q, rows: top.map((id) => ({ id, label: byId[id].label })), condition: top.length ? undefined : 'Skip: they eat none of the foods 3 or more times a week.' };
  }) }));
  const data = { version, sections, prefill, follow_ups: FOLLOW_UPS.map(followUpData), ranking: RANKING, asking_tips: [...SHORT_TIPS, ...ASKING_TIPS], then };
  const lines = [
    'Sprig questionnaire, short version: the core questions, in this order.', '',
    ...sections.flatMap((s) => s.questions).flatMap(questionLines), '',
    'Follow-ups, after the plan (recommend_plan lists the ones that apply; send the answers to adjust_plan as add_answers):',
    ...FOLLOW_UPS.map((f) => `- ${f.ids.join(' and ')}: ${f.when}`), '',
    ...data.asking_tips.map((t) => `Tip: ${t}`),
  ];
  return { text: lines.join('\n'), data };
}

// For tap-to-answer cards that take at most 4 choices. Answers keep the existing values, so the
// scoring is unchanged:
// - a1 merges the top two buckets into "6 or more" (recorded as 8, the 6–10 bucket); an exact
//   number typed in instead is recorded as is, so heavy eaters can still say 14.
// - 1–5 scales become four-point scales on 1, 2, 4 and 5, which keeps every threshold the rules use
//   (2 or less is easy, 3 or less allows an offer, 4 or more is hard).
// - The rest merge one end: "Often or most meals" (3), "A little or not at all" (1; both count as a slip).
// - Anything else with more than 4 options (reasons, barriers, what's been hardest) is asked on its
//   own as an open question, and the answer is recorded as the matching option values.
const FOUR_POINT = {
  b1: ['Not important', 'A little', 'Quite', 'Very important'],
  b4: ['Strongly disagree', 'Disagree', 'Agree', 'Strongly agree'],
  c1: ['Strongly disagree', 'Disagree', 'Agree', 'Strongly agree'],
  c2: ['Very easy', 'Easy', 'Hard', 'Very hard'],
  'changes[].ease': ['Very easy', 'Easy', 'Hard', 'Very hard'],
};
const MERGED = {
  a3: [[0, 'Never'], [1, 'Rarely'], [2, 'Sometimes'], [3, 'Often or most meals']],
  'changes[].stick': [[4, 'All the way'], [3, 'Mostly'], [2, 'About half the time'], [1, 'A little or not at all']],
};
export function cardLines(q) {
  const each = q.type === 'grid' ? ', one card per row' : q.for_changes && q.for_changes.length > 1 ? ', one card per change' : '';
  const show = (pairs) => pairs.map(([v, l]) => `${l} = ${v}`).join(' | ');
  if (q.id === 'a1') return `0 = 0 | 1–2 = 1–2 | 3–5 = 3–5 | 6 or more = 8${each}. If they type an exact number instead (the app’s Other box), record that number.`;
  if (FOUR_POINT[q.id]) return `${show(FOUR_POINT[q.id].map((l, i) => [[1, 2, 4, 5][i], l]))}${each}.`;
  if (MERGED[q.id]) return `${show(MERGED[q.id])}${each}.`;
  if (q.id === 'reason') return `any number: ${show(q.options.slice(0, 4).map((o) => [o.value, o.label]))}. If they type another reason in the app’s Other box, record the matching value from Options.`;
  const opts = q.options || [];
  const none = opts.find((o) => o.value === 'none');
  if (none && q.id === 'more') return `${none.label} | Yes. After Yes, ask which on its own as an open question and record the matching values from Options.`;
  if (opts.length <= 4 || q.type === 'text') return null;
  const open = (several) => `not on cards. Ask it on its own as an open question and record the matching ${several ? 'values' : 'value'} from Options${several ? ' (any number)' : ''}.`;
  if (q.id === 'likes') {
    const show4 = (xs) => xs.map((o) => `${o.label} = ${o.value}`).join(' | ');
    return `two cards, any number on each: ${show4(opts.slice(0, 4))} → then ${show4(opts.slice(4, 8))}. Record every pick from both.`;
  }
  if (q.id === 'b3') return `only their b2 picks: one card if they picked 4 or fewer; otherwise ${open(false).replace('not on cards. A', 'a')}`;
  if (none) return `${none.label} | Yes. After Yes, ask which on its own as an open question and record the matching values from Options.`;
  return open(q.type === 'multi' || q.type === 'multi-grid');
}

// A check-in question in plain text, like questionLines.
const CHECK_IN_ANSWER = {
  'changes[].stick': 'changes: [{ change_id, stick }] for every change listed',
  'changes[].ease': 'add ease to those changes’ entries in changes',
  more: 'more: array of values; ["none"] for no',
  hardest: 'hardest: array of values (one value also works)', sustain: 'sustain: one value',
};
function checkInLines(q) {
  const out = [`- ${q.id} (${HOW[q.type]}): ${q.ask}`];
  if (q.for_changes) out.push(`  For: ${valueList(q.for_changes.map((c) => ({ value: c.change_id, label: c.change })))}`);
  out.push(`  Options: ${valueList(q.options)}`);
  const cards = cardLines(q);
  if (cards) out.push(`  Cards (4 choices at most): ${cards}`);
  out.push(`  Answer: ${CHECK_IN_ANSWER[q.id]}`);
  return out;
}

// The full question in plain text, options and answer values included, for apps that don't pass
// structured results to the model. "value = label": answer with the value, show the label. Only ids
// are used here (the web page's display codes differ: d4 is shown as D3).
const valueList = (xs) => xs.map((x) => (String(x.value) === x.label ? x.label : `${x.value} = ${x.label}`)).join(' | ');
const HOW = { grid: 'one option per row', 'multi-grid': 'any number per row', multi: 'pick any number', choice: 'pick one', scale: 'pick one', text: 'free text' };
function questionLines(q) {
  const out = [`- ${q.id} (${HOW[q.type]}${q.required ? '; required' : ''}): ${q.prompt}${q.hint ? ` ${q.hint}` : ''}${q.condition ? ` [${q.condition}]` : ''}`];
  if (q.rows?.length) out.push(`  Rows: ${valueList(q.rows.map((r) => ({ value: r.id, label: r.label })))}`);
  else if (q.how) out.push(`  Rows: the ${q.how} foods most likely to be in their plan (same ids as a1; see the condition).`);
  else if (q.top && !q.rows) out.push(`  Rows: their top ${q.top} foods from a1 (same ids as a1).`);
  else if (q.type === 'multi-grid' || q.id === 'c2') out.push('  Rows: the a1 foods eaten 3–5 times a week or more (same ids as a1).');
  if (q.options) out.push(`  Options: ${valueList(q.options)}`);
  if (q.row_options) {
    const shown = q.rows?.length ? q.rows.map((r) => r.id) : Object.keys(q.row_options);
    for (const id of shown) out.push(`  Options for ${id}: ${valueList(q.row_options[id])}`);
  }
  const cards = cardLines(q);
  if (cards) out.push(`  Cards (4 choices at most): ${cards}`);
  if (q.answer_format) out.push(`  Answer: ${q.answer_format}`);
  return out;
}

export async function recommendPlan(args) {
  const { answers, notes } = normalizeAnswers(args.answers);
  const today = dateArg(args.today, 'today');
  const start = args.start_date == null ? today : dateArg(args.start_date, 'start_date');
  const state = { answers, plannedAt: today, startDate: start, override: null, ifThen: null, extra: [], weekly: [], rejects: 0, altShown: false };
  const p = buildPlan(answers, {});
  if (!p.target) {
    const ideas = [
      'Hidden animal ingredients are the last step for most people: eggs and dairy in baked goods, butter, and gelatin in sweets. ' + Object.values(HIDDEN_TIPS).join(' '),
      'What to order when eating out: Sprig’s eating guidelines at the fully plant-based level (fish sauce, dashi, lard, stock, butter, ghee and cheese are the usual hidden ones).',
      'Sharing a favourite plant-based dish, or Sprig itself, with a friend who still eats meat.',
    ];
    return { text: ['They already eat none of the animal products Sprig plans for, so there’s nothing to swap: celebrate that! Instead of a plan, offer:', ...ideas.map((x) => `- ${x}`),
      'If they eat animal products that aren’t on the list (such as lamb or goat), Sprig can’t plan for those yet.', notes.length ? `Assumed: ${notes.join(' ')}` : ''].filter(Boolean).join('\n'),
      data: { status: 'already_plant_based', plan: null, ideas, notes } };
  }
  logChoice(state, { type: 'pick', via: 'connector', dose: p.dose, style: p.style, target: p.target.id });
  const card = planCard(state);
  const ranking = p.ranking.map((r) => ({ food: r.label, per_week: FREQ[answers.a1[r.id]].label, tier: r.tier, ease: Number(r.ease.toFixed(1)), score: Number(r.score.toFixed(1)) }));
  const followUps = FOLLOW_UPS.filter((f) => f.applies(answers));
  const reminder = { title: 'Sprig check-in', first_date: nextCheckIn(state), repeat: 'weekly', note: 'Say “Weekly check-in” in your AI chat to check in on your Sprig change.' };
  return finish(state, { plan: card, ranking, assumptions: notes, start_date: start, reminder, follow_ups: followUps.map((f) => ({ ids: f.ids, when: f.when, questions: f.questions })) },
    [planText(card), notes.length ? `\nAssumed: ${notes.join(' ')}` : '', `\nTwo-week trial starting ${start}, with a short check-in every week.`,
      `If they’d like a weekly reminder: “${reminder.title}”, every week from ${reminder.first_date}, with the note “${reminder.note}”`,
      `Questions they might want to ask next, chosen for what’s likely hardest for them (Sprig’s view shows them as buttons; if this app can offer suggested replies, offer these): ${card.ask_next.map((q) => `“${q}”`).join(' · ')}`,
      ...(followUps.length ? ['', 'Follow-ups to ask after presenting the plan, one at a time and skippable; then call adjust_plan with add_answers (they refine the ideas and tips, not the food):',
        ...followUps.flatMap((f) => [`${f.ids.join(' and ')}: ${f.when}`, ...f.questions.flatMap(questionLines)])] : [])]);
}

export async function adjustPlan(args) {
  const state = await readCode(args.plan_code);
  const a = state.answers;
  const actions = ['reason', 'menu_pick', 'smaller', 'start_date', 'add_answers'].filter((k) => args[k] != null);
  if (!actions.length) fail('Give one of: reason (hard, keep, routine), menu_pick, smaller, start_date or add_answers.');
  const lines = [];
  let menu = null;
  if (args.add_answers != null) lines.push(addAnswers(state, args.add_answers));
  if (args.reason != null) {
    const reason = oneOf(args.reason, ids(REJECT_REASONS), 'reason');
    const p = buildPlan(a, state.override || {});
    logChoice(state, { type: 'reject', reason, dose: p.dose, style: p.style, target: p.target.id });
    state.rejects = (state.rejects || 0) + 1;
    const alt = state.rejects === 1 ? alternativeFor(a, state.override || {}, reason) : null;
    if (alt) {
      usePlan(state, alt, `alternative:${reason}`);
      state.altShown = true;
      lines.push('How about this instead?', planText(planCard(state)));
    } else {
      state.menu = true; state.altShown = false;
      menu = menuOptions(a, rejectedDoses(state)).map(({ food, choices }) => ({ food: food.id, label: food.label, choices: choices.map(({ ov, plan }) => ({ menu_pick: { food: food.id, style: ov.style }, dose: plan.dose })) }));
      lines.push('Let them pick the change they’d like to try (each one is for two weeks), then call adjust_plan with menu_pick:',
        ...menu.map((m) => `- ${m.label}: ${m.choices.map((c) => `${c.dose} (menu_pick ${JSON.stringify(c.menu_pick)})`).join(' or ')}`));
    }
  }
  if (args.menu_pick != null) {
    const mp = obj(args.menu_pick, 'menu_pick');
    const options = menuOptions(a, rejectedDoses(state));
    const food = oneOf(mp.food, options.map((o) => o.food.id), 'menu_pick.food');
    const choice = options.find((o) => o.food.id === food).choices.find((c) => c.ov.style === mp.style)
      || fail(`menu_pick.style for ${food} should be one of: ${options.find((o) => o.food.id === food).choices.map((c) => c.ov.style).join(', ')}.`);
    usePlan(state, choice.ov, 'menu');
    state.menu = false; state.altShown = false;
    lines.push(planText(planCard(state)));
  }
  if (args.smaller != null) {
    const changes = changesList(state);
    const c = changes.find((x) => x.id === args.smaller) || fail(`smaller should be a change id: ${changes.map((x) => x.id).join(', ')}.`);
    const ov = smallerOv(a, c) || fail('That change is already at its smallest step. Try adjust_plan with a reason instead.');
    setChangeOv(state, c.id, ov);
    logChoice(state, { type: 'smaller', change: c.id, dose: buildPlan(a, ov).dose });
    lines.push(`Switched to a smaller step: ${buildPlan(a, ov).dose}.`);
  }
  if (args.start_date != null) {
    if (state.weekly.length) fail('The start date can only change before the first check-in.');
    state.startDate = dateArg(args.start_date, 'start_date');
    lines.push(`Start date: ${state.startDate}.`);
  }
  return finish(state, { plan: state.menu ? null : planCard(state), menu }, lines);
}
// Follow-up answers, after the plan. They refine the ideas and tips; the food stays the same.
const FOLLOW_UP_IDS = ['a3', 'where', 'dishes', 'a4', 'a5', 'a6', 'b1', 'c1', 'c4', 'c4why', 'd4what'];
function addAnswers(state, raw) {
  const add = obj(raw, 'add_answers');
  for (const k of Object.keys(add)) keyIn(k, FOLLOW_UP_IDS, 'add_answers');
  if (!Object.keys(add).length) fail('add_answers is empty.');
  const a = state.answers;
  const { answers: got } = normalizeAnswers({ a1: Object.fromEntries(Object.entries(a.a1).map(([k, i]) => [k, FREQ[i].label])), ...add });
  const before = buildPlan(a, state.override || {});
  const next = { ...a };
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  for (const k of Object.keys(add)) {
    if (got[k] === undefined || (isObj(got[k]) && !Object.keys(got[k]).length)) continue;
    // Keyed answers (a6 tastes, where, dishes, a3, b1, c1) add to what they said before: a food
    // left out of the new answer keeps its earlier answer, so a "not for me" isn't forgotten.
    next[k] = isObj(got[k]) && isObj(a[k]) ? { ...a[k], ...got[k] } : got[k];
  }
  state.answers = next;
  if (!state.override && !state.menu && before.target && buildPlan(next, {}).target?.id !== before.target.id) state.override = { style: before.style, targetId: before.target.id, level: before.level };
  logChoice(state, { type: 'answers', ids: Object.keys(add) });
  return `Added ${listJoin(Object.keys(add))}.${state.menu ? '' : `\n${planText(planCard(state))}`}`;
}
function usePlan(state, ov, via) {
  state.override = ov; state.ifThen = null;
  const p = buildPlan(state.answers, ov);
  logChoice(state, { type: 'pick', via, dose: p.dose, style: p.style, target: p.target.id });
}

export async function checkIn(args) {
  const state = await readCode(args.plan_code);
  const a = state.answers;
  const changes = changesList(state);
  const date = dateArg(args.date, 'date');
  const given = {};
  for (const x of arr(args.changes, 'changes')) {
    const id = obj(x, 'changes[]').change_id;
    if (!changes.some((c) => c.id === id)) fail(`Unknown change_id "${id}". Active changes: ${changes.map((c) => `${c.id} (${changeLabel(a, c)})`).join(', ')}.`);
    given[id] = x;
  }
  const entry = {};
  for (const c of changes) {
    const g = given[c.id];
    if (!g) fail(`Ask how “${changeLabel(a, c)}” went and include it in changes with change_id ${c.id}.`);
    const stick = typeof g.stick === 'string' ? STICK_IDS[g.stick] : g.stick;
    if (!Number.isInteger(stick) || stick < 0 || stick > 4) fail('stick should be 0–4 (4 = all the way, 3 = mostly, 2 = about half the time, 1 = a little, 0 = not at all).');
    entry[c.id] = { stick };
    if (g.ease != null) entry[c.id].c2 = scale(g.ease, `ease for ${c.id}`);
  }
  if (args.more == null) fail('Ask whether they’ve been eating more of any other animal products, and pass more ([] or ["none"] for no).');
  let more = arr(args.more, 'more').map((x) => oneOf(x, [...FOOD_IDS, 'none'], 'more'));
  more = more.filter((x) => x !== 'none');
  if (!more.length) more = ['none'];
  const rec = { date, changes: entry, more, changedSince: !!state.pendingEvent };
  if (args.hardest != null) {
    const hard = (Array.isArray(args.hardest) ? args.hardest : [args.hardest]).map((x) => oneOf(x, [...ids(BARRIERS), 'nothing'], 'hardest'));
    rec.hard = hard.includes('nothing') && hard.length > 1 ? hard.filter((x) => x !== 'nothing') : hard;
  }
  if (args.sustain != null) rec.sustain = oneOf(args.sustain, ['yes', 'tweaks', 'no'], 'sustain');
  state.weekly.push(rec);
  state.pendingEvent = false;

  // Feedback: the same items and wording as the web page's check-in result (checkinFeedback in score.js).
  const i = state.weekly.length - 1;
  const items = checkinFeedback(state, i);
  const feedback = items.map((it) => (it.kind === 'sustain' && !it.smaller && !it.openPlan ? `${it.text} (To offer one: adjust_plan with a reason.)` : it.text));
  const smallerSteps = items.filter((it) => it.smaller).map((it) => ({ change_id: it.smaller.changeId, dose: it.smaller.dose, how: `adjust_plan with smaller: "${it.smaller.changeId}"` }))
    .filter((x, k, xs) => xs.findIndex((y) => y.change_id === x.change_id) === k);
  const habits = items.filter((it) => it.kind === 'habit').map((it) => it.changeId);
  const happy = state.weekly.some((c) => c.offer === 'happy');
  const offer = offerDue(state.weekly, i);
  if (offer) feedback.push('They’ve stuck with this for two weeks. Ask: “Ready to add another change?” (yes / not yet / I’m happy where I am), then call next_change with their answer.');
  else if (happy) feedback.push('They said they’re happy where they are. If they ever want to add a change, call next_change with answer "yes".');
  const prog = foodsProgress(a, changesList(state));
  const tip = items.find((it) => it.kind === 'tip');
  const p1 = buildPlan(a, state.override || {});
  const ask = tip && p1.target ? askNext(a, { ...p1, barrier: tip.barrier }).slice(0, 3) : [];
  return finish(state, { week: i + 1, feedback, smaller_steps: smallerSteps, habits_formed: habits, offer_next_change: offer, foods_plant_based: prog, ask_next: ask },
    [`Week ${i + 1} check-in (${date})`, ...feedback, `${prog.done} of ${prog.total} foods are now fully plant-based for them.`,
      ask.length ? `Questions they might want to ask next, for what’s been hard (Sprig’s view shows them as buttons; if this app can offer suggested replies, offer these): ${ask.map((q) => `“${q}”`).join(' · ')}` : null].filter(Boolean));
}

export async function nextChangeTool(args) {
  const state = await readCode(args.plan_code);
  const a = state.answers;
  const changes = changesList(state);
  const last = state.weekly.at(-1);
  const i = state.weekly.length - 1;
  const due = !!last && last.offer == null && offerDue(state.weekly, i);
  const happy = state.weekly.some((c) => c.offer === 'happy');
  const answer = args.answer == null ? null : oneOf(args.answer, ['yes', 'not_yet', 'happy'], 'answer');
  if (answer && answer !== 'yes') {
    if (!due) fail('There’s no next-change offer waiting to be answered.');
    last.offer = answer === 'not_yet' ? 'notyet' : 'happy';
    logChoice(state, { type: 'offer', answer: last.offer });
    state.mcpNext = null;
    return finish(state, { status: last.offer }, [answer === 'not_yet'
      ? 'No problem. Sprig will ask again after two more weekly check-ins.'
      : 'That’s great. Sprig won’t offer new changes, and they can ask to add one any time.']);
  }
  if (answer === 'yes' && due) { last.offer = 'yes'; logChoice(state, { type: 'offer', answer: 'yes' }); }
  if (!state.mcpNext) {
    if (!(answer === 'yes' && (due || happy))) {
      fail(happy ? 'Call next_change with answer "yes" to start adding a change.'
        : 'A next change is offered after two on-track weekly check-ins with nothing eaten more of, once the current changes feel easy enough. Keep checking in weekly.');
    }
    state.mcpNext = { c2new: {}, rejects: 0 };
  }
  const flow = state.mcpNext;
  for (const [k, v] of Object.entries(obj(args.ease_ratings, 'ease_ratings'))) flow.c2new[keyIn(k, FOOD_IDS, 'ease_ratings')] = scale(v, `ease_ratings.${k}`);
  const foods = reaskFoods(a, changes);
  const unrated = foods.filter((f) => flow.c2new[f.id] == null);
  if (unrated.length) {
    return finish(state, { status: 'rate_ease', foods: foods.map((f) => ({ id: f.id, label: f.label })) },
      ['Before picking the next change, ask: “How hard would it be to skip each of these for two weeks now? (1 = very easy, 5 = very hard)” Things often feel easier after a success.',
        ...foods.map((f) => `- ${f.label} (${f.id})`), 'Then call next_change again with ease_ratings.']);
  }
  const action = args.action == null ? null : oneOf(args.action, ['start', 'not_for_me', 'menu_pick'], 'action');
  if (action === 'menu_pick') {
    const mp = obj(args.menu_pick, 'menu_pick');
    const food = oneOf(mp.food, menuFor(state, a, changes, flow).map((m) => m.food), 'menu_pick.food');
    const style = oneOf(mp.style, ['one', 'meal'], 'menu_pick.style');
    return startChange(state, changes, { ov: { style, targetId: food, level: MENU_LEVEL[style] } }, 'menu');
  }
  if (flow.menu) return showMenu(state, a, changes, flow);
  const cand = flow.cand || nextChange(a, changes, flow.c2new);
  if (!cand) {
    state.mcpNext = null;
    return finish(state, { status: 'nothing_left' }, ['There’s nothing left to change. Everything on the list is plant-based for them now.']);
  }
  flow.cand = cand;
  if (action === 'start') return startChange(state, changes, cand, flow.altShown ? 'alternative' : 'offer');
  if (action === 'not_for_me') {
    const reason = oneOf(args.reason, ids(REJECT_REASONS), 'reason');
    logChoice(state, { type: 'reject-next', reason, dose: cand.ov.hidden || buildPlan(a, cand.ov).dose });
    flow.rejects += 1;
    const alt = flow.rejects === 1 && !cand.ov.hidden ? nextAlternative(a, changes, flow, cand, reason) : null;
    if (!alt) { flow.menu = true; delete flow.cand; return showMenu(state, a, changes, flow); }
    flow.cand = alt; flow.altShown = true;
  }
  return showProposal(state, a, flow.cand, flow.altShown);
}
function showProposal(state, a, cand, alt) {
  const hidden = cand.ov.hidden;
  const p = hidden ? null : buildPlan(a, cand.ov);
  const dose = hidden ? `skip ${label(HIDDEN, hidden)}` : p.dose;
  const proposal = { headline: `For the next 14 days, ${dose}.`, dose, step_up: !!cand.stepUp, ideas: hidden ? [] : ideas(a, p), tip: hidden ? HIDDEN_TIPS[hidden] : null };
  return finish(state, { status: 'proposal', proposal },
    [alt ? 'How about this instead?' : (cand.stepUp ? 'Their next step:' : 'Their next change:'), `**${proposal.headline}**`,
      hidden ? HIDDEN_TIPS[hidden] : `Have whatever they like in its place. A few ideas: ${ideaText(proposal.ideas)}.`,
      cand.stepUp ? 'This builds on a change they’re already making.' : null,
      'If they want it, call next_change with action "start". If it’s not for them right now, call next_change with action "not_for_me" and their main reason (hard, keep, routine).'].filter(Boolean));
}
function menuFor(state, a, changes, flow) {
  // At the smallest step in each style, leaving out doses they've turned down (as on the first menu).
  const no = new Set(rejectedDoses(state));
  return nextCandidates(a, changes, flow.c2new).filter((x, k, xs) => xs.findIndex((y) => y.food.id === x.food.id) === k)
    .map(({ food }) => {
      const seen = new Set();
      const choices = ['one', 'meal'].map((style) => ({ menu_pick: { food: food.id, style }, dose: buildPlan(a, { style, targetId: food.id, level: MENU_LEVEL[style] }).dose }))
        .filter((c) => !no.has(c.dose) && !seen.has(c.dose) && seen.add(c.dose));
      return { food: food.id, label: food.label, choices };
    }).filter((m) => m.choices.length).slice(0, 3);
}
function showMenu(state, a, changes, flow) {
  const menu = menuFor(state, a, changes, flow);
  return finish(state, { status: 'menu', menu },
    ['Let them pick the change they’d like to try, then call next_change with action "menu_pick" and menu_pick:',
      ...menu.map((m) => `- ${m.label}: ${m.choices.map((c) => `${c.dose} (${JSON.stringify(c.menu_pick)})`).join(' or ')}`)]);
}
const nextAlternative = (a, changes, flow, cand, reason) => sharedNextAlternative(a, changes, flow.c2new, cand, reason);
function startChange(state, changes, cand, via) {
  const label2 = sharedStartChange(state, cand, todayUTC(), state.mcpNext?.c2new || {});
  logChoice(state, { type: 'next', via, ov: cand.ov });
  state.mcpNext = null;
  return finish(state, { status: 'started', change: label2 },
    [`Started: for the next 14 days, ${label2}. It’s checked in on weekly along with their other changes.`]);
}

export async function progressTool(args) {
  const state = await readCode(args.plan_code);
  const a = state.answers;
  const changes = changesList(state);
  const prog = foodsProgress(a, changes);
  const rem = remainingServings(a, changes);
  const replaced = PRODUCTS.reduce((s, p) => s + ((a.a1?.[p.id] != null ? FREQ[a.a1[p.id]].mid : 0) - rem[p.id]), 0);
  const list = changes.map((c) => ({ change_id: c.id, change: changeLabel(a, c), since: c.start, week: weekOf(state, c.id), habit: isHabit(state, c.id) }));
  const happy = state.weekly.some((c) => c.offer === 'happy');
  const lastOffer = state.weekly.length ? offerDue(state.weekly, state.weekly.length - 1) && state.weekly.at(-1).offer == null : false;
  const card = planCard(state);
  return finish(state, {
    changes: list, foods_plant_based: prog, servings_replaced_per_week: Math.round(replaced * 10) / 10,
    check_ins_done: state.weekly.length, offer_waiting: lastOffer, happy_where_they_are: happy, plan: card,
  }, [
    'Their changes:', ...list.map((c) => `- ${cap(c.change)} (since ${c.since}${c.habit ? ', now a habit' : ''})`),
    `${prog.done} of ${prog.total} foods are fully plant-based for them, about ${Math.round(replaced)} servings a week swapped for plant foods.`,
    `${state.weekly.length} weekly check-in${state.weekly.length === 1 ? '' : 's'} so far.`,
    lastOffer ? 'A next-change offer is waiting: ask “Ready to add another change?” and call next_change.' : null,
  ].filter(Boolean));
}

export async function explainTool(args) {
  const topic = oneOf(args.topic ?? 'why_this_food', ['why_this_food', 'tiers', 'evidence'], 'topic');
  if (topic === 'evidence') { const c = cite(METHOD_TEXT); return { text: c.text, data: { topic, references: c.refs } }; }
  if (topic === 'tiers') { const c = cite(`${TIERS_TEXT}\n\nReferences:\n{REFERENCES}`); return { text: c.text, data: { topic, references: c.refs } }; }
  const state = await readCode(args.plan_code);
  const a = state.answers;
  const p = buildPlan(a, state.override || {});
  const t = p.target;
  const lines = [`Why ${p.style === 'meal' ? (p.mealKnown ? p.meal : 'this meal') : t.name}:`];
  if (p.style === 'meal' && p.slotFor) lines.push(p.mealKnown ? `It’s built around ${p.slotFor.name}: ${p.meal} is when they usually have it.` : `It’s built around ${p.slotFor.name}, at whichever meal they usually have it.`);
  if (p.style === 'meal' && !p.slotFor) lines.push(p.slotHasHigh
    ? `Of the meals they ticked, ${p.meal} is where they eat the most chicken, eggs, fish and shellfish, the products that affect the most animals per serving.`
    : `Of the meals they ticked, ${p.meal} is where their animal products have the biggest impact.`);
  lines.push(...p.framing);
  lines.push(`Each score is how often they eat something × its impact tier × how easy they said it would be to change${p.stage === 'pre-decision' ? ' (ease counts double while they’re just trying things out)' : ''}.${p.style === 'meal' || t.id !== p.ranking[0]?.id ? '' : ` ${t.label} came out on top.`}`);
  const ranking = p.ranking.map((r) => ({ food: r.label, per_week: FREQ[a.a1[r.id]].label, tier: r.tier, ease: Number(r.ease.toFixed(1)), score: Number(r.score.toFixed(1)), target: r.id === t.id }));
  lines.push(...ranking.map((r) => `- ${r.food}: ${r.per_week} a week, ${r.tier} tier, ease ${r.ease}, score ${r.score}${r.target ? ' (their plan)' : ''}`));
  const c = cite(TIERS_TEXT);
  lines.push('', c.text, '', 'References:', c.list);
  return { text: lines.join('\n'), data: { topic, ranking, framing: p.framing, references: c.refs } };
}

/* ---------- tool list ---------- */

const PLAN_CODE = { type: 'string', description: 'The most recent Sprig plan code (or a browser restore link).', maxLength: MAX_CODE };
const DATE = { type: 'string', description: 'The person’s local date, YYYY-MM-DD. Defaults to today in UTC.', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
// Nothing is stored on the server: each tool reads a plan code and returns a new one, so all are read-only.
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };

export const TOOLS = [
  { name: 'get_questionnaire', title: 'Get the Sprig questionnaire', handler: getQuestionnaire,
    description: 'The Sprig questions with ids, wording, answer options and tips for asking them, the first step of Sprig. By default the short version: about eight core questions before the plan, plus follow-ups for after it. version "full" returns the full questionnaire (sections A–D) for the best fit. Apps that show Sprig’s view offer either as a form.',
    inputSchema: { type: 'object', properties: {
      version: { type: 'string', enum: ['short', 'full'], description: 'short (default) or full.' },
      section: { type: 'string', enum: ['A', 'B', 'C', 'D'], description: 'Full version only: one section.' },
      a1: { type: 'object', description: 'Short version only: their a1 answer, to fill in the questions that depend on it (c2 and a2 rows, likes options).' },
      answers: { type: 'object', description: 'Answers from a form they started but didn’t finish (the view puts them in your context), to fill the form back in.' },
    }, additionalProperties: false } },
  { name: 'recommend_plan', title: 'Recommend a first plan', handler: recommendPlan,
    description: 'Scores questionnaire answers and builds the first two-week plan: the food, the dose, swap ideas, support tips, eating guidelines, the next check-in date, and a plan code for later calls.',
    inputSchema: { type: 'object', required: ['answers'], additionalProperties: false, properties: {
      answers: { type: 'object', description: 'Answers keyed by question id from get_questionnaire (a1 … d4what, and reason in the short version). Only a1 is required.',
        properties: {
          a1: { type: 'object', description: `Food id (${FOOD_IDS.join(', ')}) → times a week (number) or 0 / 1–2 / 3–5 / 6–10 / 11+.` },
          a2: { type: 'object', description: 'Food id → meals (breakfast, lunch, dinner, snacks), for foods eaten 3+ times a week.' },
          a3: { type: 'object', description: `Place (${ids(PLACES).join(', ')}) → 0–4 (Never … Most meals).` },
          a4: { type: 'string', enum: ['me', 'shared', 'other'] }, a5: { type: 'string', maxLength: 300 },
          a6: { type: 'object', description: `Plant food (${ids(PLANT_FOODS).join(', ')}) → like / unsure / dislike.` },
          b1: { type: 'object', description: `Motive (${ids(MOTIVES).join(', ')}) → 1–5.` },
          b2: { type: 'array', items: { type: 'string', enum: ids(REASONS) } }, b3: { type: 'string', enum: ids(REASONS) },
          b4: { type: 'integer', minimum: 1, maximum: 5 }, c1: { type: 'object', description: 'Statement a–d → 1–5.' },
          c2: { type: 'object', description: 'Food id → 1 (very easy) to 5 (very hard) to skip for two weeks, for foods eaten 3+ times a week.' },
          c3: { description: 'Barrier ids (a single id also works).', anyOf: [{ type: 'array', items: { type: 'string', enum: ids(BARRIERS) } }, { type: 'string', enum: ids(BARRIERS) }] },
          reason: { anyOf: [{ type: 'array', items: { type: 'string', enum: ids(REASONS) } }, { type: 'string', enum: ids(REASONS) }], description: 'Short version: their main motivations (any number), in place of b2, b3 and b4. "animals" counts as b4 = 5.' },
          likes: { type: 'array', items: { type: 'string', enum: ids(PLANT_FOODS) }, description: 'Short version: plant foods they already like; they count as "like" in a6.' },
          dislikes: { type: 'array', items: { type: 'string', enum: ids(PLANT_FOODS) }, description: 'Short version: plant foods that aren’t for them; they count as "dislike" in a6.' },
          where: { type: 'object', description: `Where they usually have each of their top 2 foods: food id → array of places (${ids(PLACES).join(', ')}).` },
          dishes: { type: 'object', description: 'What they usually have each of their top 2 foods in: food id → array of that food’s dish ids (get_questionnaire lists them per food).' },
          eatout: { type: 'string', enum: ['none', 'takeout', 'restaurant', 'cafeteria'], description: 'Older short version: where they eat most often besides home; counts as often in a3. Use where instead.' },
          c4: { type: 'string', enum: ['never', 'stuck', 'partly', 'gaveup'] }, c4why: { type: 'string', maxLength: 300 },
          d1: { type: 'string', enum: ids(STAGES) }, d2: { type: 'string', enum: ['one', 'meal'] },
          d4: { type: 'string', enum: ['yes', 'no'] }, d4what: { type: 'string', maxLength: 300 },
        } },
      start_date: { ...DATE, description: 'When they want to start, YYYY-MM-DD. Defaults to today.' },
      today: DATE,
    } } },
  { name: 'adjust_plan', title: 'Adjust the plan', handler: adjustPlan,
    description: '“Not for me right now” and other changes to the plan. reason gives one alternative; a second reason shows a menu of the top 3 foods in both styles, picked with menu_pick. Also: smaller (switch a change to a smaller step, as suggested after a check-in), start_date (before the first check-in). Returns a new plan code.',
    inputSchema: { type: 'object', required: ['plan_code'], additionalProperties: false, properties: {
      plan_code: PLAN_CODE,
      reason: { type: 'string', enum: ids(REJECT_REASONS), description: 'hard = too hard; keep = they don’t want to give up that food; routine = doesn’t fit their routine.' },
      menu_pick: { type: 'object', properties: { food: { type: 'string', enum: FOOD_IDS }, style: { type: 'string', enum: ['one', 'meal'] } }, required: ['food', 'style'], additionalProperties: false },
      smaller: { type: 'string', description: 'A change id such as c1.' },
      start_date: DATE,
      add_answers: { type: 'object', description: `Follow-up answers after the plan, keyed by question id (${FOLLOW_UP_IDS.join(', ')}), in the same format as recommend_plan’s answers. They refine the ideas and tips without changing the food.` },
    } } },
  { name: 'check_in', title: 'Weekly check-in', handler: checkIn,
    description: 'Adds the weekly check-in to the plan code and returns feedback, smaller-step suggestions after a slip, habit marks, whether to offer a next change, updated eating guidelines and a new plan code. Takes the answers to the questions in the latest result’s next_check_in.questions.',
    inputSchema: { type: 'object', required: ['plan_code', 'changes', 'more'], additionalProperties: false, properties: {
      plan_code: PLAN_CODE, date: DATE,
      changes: { type: 'array', maxItems: 20, items: { type: 'object', required: ['change_id', 'stick'], additionalProperties: false, properties: {
        change_id: { type: 'string', description: 'e.g. c1' },
        stick: { description: 'How well it went: 4 all the way, 3 mostly, 2 about half the time, 1 a little, 0 not at all.', anyOf: [{ type: 'integer', minimum: 0, maximum: 4 }, { type: 'string', enum: Object.keys(STICK_IDS) }] },
        ease: { type: 'integer', minimum: 1, maximum: 5, description: 'How easy it is to keep going, 1 very easy to 5 very hard. Asked from week 2.' },
      } } },
      more: { type: 'array', items: { type: 'string', enum: [...FOOD_IDS, 'none'] }, description: 'Foods they’ve been eating more of since starting, or ["none"].' },
      hardest: { anyOf: [{ type: 'array', items: { type: 'string', enum: [...ids(BARRIERS), 'nothing'] } }, { type: 'string', enum: [...ids(BARRIERS), 'nothing'] }], description: 'Week 1 only: what has been hard (any number; a single id also works).' },
      sustain: { type: 'string', enum: ['yes', 'tweaks', 'no'], description: 'Week 2 only: could they keep doing this?' },
    } } },
  { name: 'next_change', title: 'Next change', handler: nextChangeTool,
    description: 'Answers the “Ready to add another change?” offer (yes / not_yet / happy). After yes, asks for fresh ease ratings, proposes the next change toward a fully plant-based diet at their pace, and starts it (action start), offers one alternative (action not_for_me with a reason) or a menu (action menu_pick). Returns a new plan code.',
    inputSchema: { type: 'object', required: ['plan_code'], additionalProperties: false, properties: {
      plan_code: PLAN_CODE,
      answer: { type: 'string', enum: ['yes', 'not_yet', 'happy'] },
      ease_ratings: { type: 'object', description: 'Food id → 1 (very easy) to 5 (very hard) to skip for two weeks now.' },
      action: { type: 'string', enum: ['start', 'not_for_me', 'menu_pick'] },
      reason: { type: 'string', enum: ids(REJECT_REASONS) },
      menu_pick: { type: 'object', properties: { food: { type: 'string', enum: FOOD_IDS }, style: { type: 'string', enum: ['one', 'meal'] } }, required: ['food', 'style'], additionalProperties: false },
    } } },
  { name: 'progress', title: 'Progress and eating guidelines', handler: progressTool,
    description: 'Where they stand: active changes, habits, foods fully plant-based (e.g. 4 of 9), servings replaced per week, the next check-in and its questions, and the current eating guidelines for what to eat or order.',
    inputSchema: { type: 'object', required: ['plan_code'], additionalProperties: false, properties: { plan_code: PLAN_CODE } } },
  { name: 'explain', title: 'Explain the plan', handler: explainTool,
    description: 'Plain-language reasons with references: why_this_food (needs plan_code), tiers (how foods are ranked), evidence (the research behind the method).',
    inputSchema: { type: 'object', additionalProperties: false, properties: { topic: { type: 'string', enum: ['why_this_food', 'tiers', 'evidence'] }, plan_code: PLAN_CODE } } },
].map((t) => ({ ...t, annotations: { title: t.title, ...READ_ONLY } }));

export { STICK };
