// "Copy prompt for an AI assistant": a plain-text summary of someone's plan and answers, plus ground
// rules and a few starter requests, to paste into whichever assistant they use. Pure function, no DOM.
import { PRODUCTS, FREQ, PLACES, HOW_OFTEN, REASONS, BARRIERS, STAGES, PLANT_FOODS, DISH_OPTIONS, listJoin } from './score.js?v=2026-12-28d';

const STICK_WORDS = { 4: 'all the way', 3: 'mostly', 2: 'about half the time', 1: 'a little', 0: 'not at all' };
const label = (list, id) => (list.find(([k]) => k === id) || [])[1];
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// ctx: { changes: [{ label, since, habit }], ifThen: { if, then } | null,
//        checkins: [{ date, items: [{ label, stick }], more: [names] }] (most recent last),
//        style: 'one' | 'meal', meal: e.g. 'breakfast' (for a one-meal plan) }
export function buildAIPrompt(a, ctx) {
  const L = [];
  const section = (title, lines) => { const xs = lines.filter(Boolean); if (xs.length) L.push('', `## ${title}`, ...xs); };

  L.push('I’m using Fortnight, a questionnaire that picks one plant-based change at a time to eat fewer animal products, starting with the ones that affect the most animals. Here is my plan and some background. Please help me stick with it.');

  section('My current changes', ctx.changes.map((c) => `- ${c.label.charAt(0).toUpperCase()}${c.label.slice(1)} (since ${c.since}${c.habit ? ', now a habit' : ''})`));
  if (ctx.ifThen) section('My plan for tricky moments', [`- If ${ctx.ifThen.if}, then ${ctx.ifThen.then}.`]);

  const eats = PRODUCTS.filter((p) => (a.a1?.[p.id] ?? 0) > 0).map((p) => `${p.name} ${FREQ[a.a1[p.id]].label} times`);
  const meals = Object.entries(a.a2 || {}).filter(([, m]) => m?.length).map(([id, m]) => `${PRODUCTS.find((p) => p.id === id)?.name} at ${listJoin(m)}`);
  const places = PLACES.filter(([k]) => (a.a3?.[k] ?? 0) >= 2).map(([k, l]) => `${lower(l)}: ${lower(HOW_OFTEN[a.a3[k]])}`);
  // "How do you usually have it?" for their top foods: where, and in what.
  const how = PRODUCTS.filter((p) => a.where?.[p.id]?.length || a.dishes?.[p.id]?.length).map((p) => {
    const where = (a.where?.[p.id] || []).map((k) => lower(label(PLACES, k) || k));
    const dishes = (a.dishes?.[p.id] || []).filter((k) => k !== 'other').map((k) => lower(label(DISH_OPTIONS[p.id], k) || k));
    return `${p.name}: ${[dishes.length && `usually ${listJoin(dishes)}`, where.length && `from ${listJoin(where)}`].filter(Boolean).join(', ')}`;
  });
  const liked = PLANT_FOODS.filter(([k]) => a.a6?.[k] === 'like').map(([, l]) => lower(l));
  const disliked = PLANT_FOODS.filter(([k]) => a.a6?.[k] === 'dislike').map(([, l]) => lower(l));
  section('About how I eat', [
    eats.length && `- In a typical week, before starting: ${listJoin(eats)}.`,
    meals.length && `- Usually: ${listJoin(meals)}.`,
    places.length && `- Where my meals come from: ${places.join('; ')}.`,
    how.length && `- How I usually have my top foods: ${how.join('; ')}.`,
    a.a4 && `- Who decides what's cooked at home: ${{ me: 'me', shared: 'shared', other: 'someone else' }[a.a4]}.`,
    a.a5 && `- Dishes with animal products I eat most: ${a.a5}.`,
    liked.length && `- Plant-based foods I like: ${listJoin(liked)}.`,
    disliked.length && `- Plant-based foods that aren't for me (please don't suggest these): ${listJoin(disliked)}.`,
  ]);

  const reasons = (a.b2 || []).map((r) => lower(label(REASONS, r) || r));
  const barriers = (a.c3 || []).map((b) => lower(label(BARRIERS, b) || b));
  section('What matters to me and what gets in the way', [
    reasons.length && `- Reasons I want to change: ${listJoin(reasons)}${a.b3 && reasons.length > 1 ? ` (most of all: ${lower(label(REASONS, a.b3) || a.b3)})` : ''}.`,
    barriers.length && `- What could get in the way: ${listJoin(barriers)}.`,
    a.c4why && `- Last time I tried, this got in the way: ${a.c4why}.`,
    a.d1 && `- Where I am: “${label(STAGES, a.d1) || a.d1}.”`,
  ]);

  section('Recent check-ins', (ctx.checkins || []).slice(-3).map((ci) => {
    const how = ci.items.map((i) => (ctx.changes.length > 1 ? `${i.label}: ${STICK_WORDS[i.stick]}` : `stuck with it ${STICK_WORDS[i.stick]}`)).join('; ');
    return `- ${ci.date}: ${how}${ci.more?.length ? `; eating more ${listJoin(ci.more)} than before` : ''}.`;
  }));

  section('Please keep to these', [
    '- Fill the gap with plant foods. Don’t suggest swapping to chicken, fish, eggs or other animal products, even if they seem healthier or greener.',
    '- Keep to the size of my current changes rather than pushing me to do more at once.',
    disliked.length && '- Leave out the foods I said aren’t for me.',
    '- If something sounds like a health issue, suggest I check with a doctor or dietitian rather than giving medical advice.',
  ]);

  section('What I’d like help with (pick what fits, or ask me)', helpRequests(a, ctx).map((r) => `- ${r}`));
  return L.join('\n');
}

// Up to five requests, the most pressing first, tailored to how they eat and how it's going.
export function helpRequests(a, ctx) {
  const a3 = a.a3 || {};
  // Where they eat: "How do you usually have it?" for their top foods, else the older A3 grid.
  const whereAny = new Set(Object.values(a.where || {}).flat());
  const often = (k) => whereAny.has(k) || (a3[k] ?? 0) >= 3; // "often" or "most meals"
  const barriers = new Set(a.c3 || []);
  const last = (ctx.checkins || []).at(-1);
  const out = [];
  const add = (cond, text) => { if (cond && !out.includes(text)) out.push(text); };

  // How it's going
  add(last && last.items.some((i) => i.stick <= 2), 'My last week didn’t go to plan. Help me work out what got in the way and a smaller step that would be easier.');
  add(last?.more?.length > 0, `I’ve been eating more ${listJoin(last?.more || [])}. Ideas to fill the gap with plant foods instead.`);
  // The plan itself
  add(ctx.style === 'meal' && ctx.meal && !ctx.meal.startsWith('the meal'), `Easy plant-based ${ctx.meal} ideas I won’t get bored of.`);
  add(a.d1 === 'pre-decision', 'One easy, tasty dish to try first, with a simple recipe.');
  // Where their food comes from
  const someoneElseCooks = a.a4 === 'other' || often('others');
  add(someoneElseCooks, 'How to bring this up with the person who cooks, and dishes that would work for all of us.');
  add(often('restaurant') || often('takeout') || barriers.has('eatingout'), 'What to order at the kinds of places I eat out or get takeout from.');
  add(often('cafeteria'), 'What to pick at a work or school cafeteria, and easy lunches to bring on days there’s nothing that fits.');
  const cooksAtHome = (whereAny.has('home') || (a3.home ?? 0) >= 2) && a.a4 !== 'other';
  // The dishes they usually have their top food in
  const top = PRODUCTS.find((p) => a.dishes?.[p.id]?.some((d) => d !== 'other'));
  const dishes = top ? a.dishes[top.id].filter((d) => d !== 'other').map((d) => lower(label(DISH_OPTIONS[top.id], d))) : [];
  add(dishes.length > 0, `Plant-based versions of how I usually have ${top?.name}: ${listJoin(dishes.slice(0, 3))}.`);
  add(cooksAtHome && barriers.has('cost'), 'A budget-friendly grocery list and cheap meals for this week.');
  add(cooksAtHome && barriers.has('time'), 'Quick meals or a batch-cooking plan so I’m not cooking from scratch every night.');
  add(cooksAtHome && !barriers.has('cost') && !barriers.has('time'), 'A grocery list and three easy meals for this week, using foods I like.');
  add(Boolean(a.a5), 'Plant-based versions of the dishes I eat most.');
  // Barriers
  add(barriers.has('nutrition') || barriers.has('unwell'), 'Meals that are filling and have enough protein, so I feel good doing this.');
  add(barriers.has('cravings'), 'What to eat when I get cravings.');
  add(barriers.has('people'), 'What to say to friends or family, and how to handle shared meals.');
  add(barriers.has('standout'), 'Low-key ways to order or eat with others without making a thing of it.');
  add(barriers.has('dontknow') && !cooksAtHome, 'Simple ideas for what to eat instead, with little or no cooking.');
  // Fallbacks
  for (const f of ['What to do in my trickiest moment.', 'Three easy meals that fit my changes, using foods I like.', 'Snacks and quick bites that fit my changes.']) {
    if (out.length < 3) add(true, f);
  }
  return out.slice(0, 5);
}
