// "Copy prompt for an AI assistant": a plain-text summary of someone's plan and answers, plus ground
// rules and a few starter requests, to paste into whichever assistant they use. Pure function, no DOM.
import { PRODUCTS, FREQ, PLACES, HOW_OFTEN, REASONS, BARRIERS, STAGES, PLANT_FOODS, listJoin } from './score.js?v=2026-12-01q';

const STICK_WORDS = { 4: 'all the way', 3: 'mostly', 2: 'about half the time', 1: 'a little', 0: 'not at all' };
const label = (list, id) => (list.find(([k]) => k === id) || [])[1];
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// ctx: { changes: [{ label, since, habit }], ifThen: { if, then } | null,
//        checkins: [{ date, items: [{ label, stick }], more: [names] }] } (most recent last)
export function buildAIPrompt(a, ctx) {
  const L = [];
  const section = (title, lines) => { const xs = lines.filter(Boolean); if (xs.length) L.push('', `## ${title}`, ...xs); };

  L.push('I’m using Plantnight, a questionnaire that picks one plant-based change at a time to eat fewer animal products, starting with the ones that affect the most animals. Here is my plan and some background. Please help me stick with it.');

  section('My current changes', ctx.changes.map((c) => `- ${c.label.charAt(0).toUpperCase()}${c.label.slice(1)} (since ${c.since}${c.habit ? ', now a habit' : ''})`));
  if (ctx.ifThen) section('My plan for tricky moments', [`- If ${ctx.ifThen.if}, then ${ctx.ifThen.then}.`]);

  const eats = PRODUCTS.filter((p) => (a.a1?.[p.id] ?? 0) > 0).map((p) => `${p.name} ${FREQ[a.a1[p.id]].label} times`);
  const meals = Object.entries(a.a2 || {}).filter(([, m]) => m?.length).map(([id, m]) => `${PRODUCTS.find((p) => p.id === id)?.name} at ${listJoin(m)}`);
  const places = PLACES.filter(([k]) => (a.a3?.[k] ?? 0) >= 2).map(([k, l]) => `${lower(l)}: ${lower(HOW_OFTEN[a.a3[k]])}`);
  const liked = PLANT_FOODS.filter(([k]) => a.a6?.[k] === 'like').map(([, l]) => lower(l));
  const disliked = PLANT_FOODS.filter(([k]) => a.a6?.[k] === 'dislike').map(([, l]) => lower(l));
  section('About how I eat', [
    eats.length && `- In a typical week, before starting: ${listJoin(eats)}.`,
    meals.length && `- Usually: ${listJoin(meals)}.`,
    places.length && `- Where my meals come from: ${places.join('; ')}.`,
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

  section('What I’d like help with (pick what fits, or ask me)', [
    '- A grocery list for this week.',
    '- Three easy meals that fit my changes, using foods I like.',
    a.a5 && '- Plant-based versions of the dishes I eat most.',
    (['restaurant', 'takeout', 'cafeteria'].some((k) => (a.a3?.[k] ?? 0) >= 3) || (a.c3 || []).includes('eatingout')) && '- What to order when I eat out or get takeout.',
    '- What to do in my trickiest moment.',
  ]);
  return L.join('\n');
}
