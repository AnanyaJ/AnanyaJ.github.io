// Fixed text the connector serves: the questionnaire, server instructions, prompts and resources.
// Question wording matches the browser version (fortnight/app.js).
import { PRODUCTS, FREQ, MEALS, PLACES, REASONS, BARRIERS, STAGES, PLANT_FOODS, likeOptionsFor, DISH_OPTIONS, HOW_COUNT } from '../../fortnight/score.js';

export const WEB_URL = 'https://ananyaj.github.io/fortnight/';

const opts = (pairs) => pairs.map(([value, label]) => ({ value, label }));
const SCALE5 = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }));

export const MOTIVES = [['taste', 'Taste'], ['price', 'Price'], ['convenience', 'Convenience'], ['health', 'Health'],
  ['weight', 'Weight control'], ['mood', 'Mood'], ['familiarity', 'Familiarity'], ['natural', 'Natural ingredients'],
  ['ethics', 'Ethics (how the food was produced)']];
export const C1_STATEMENTS = [['a', 'Meals without meat feel less enjoyable'], ['b', 'I feel good when I picture a meal with meat'],
  ['c', 'Eating meat is natural and my choice to make'], ['d', "I'd struggle to feel full or healthy without it"]];

// "How do you usually have it?", for the foods most likely to be in their plan: where, and in what.
// The plan's ideas, tips and suggested questions build on the answers.
const PLAN_RULE = `the ${HOW_COUNT} foods most likely to be in their plan: of the foods in a1 (above 0), rank by times a week × impact weight × ease, where ease = (6 − c2) ÷ 5, or 0.6 with no c2 answer (squared when d1 is pre-decision); ties go to impact, then a1’s order. Call get_questionnaire with their answers so far (answers) to get the rows filled in.`;
const HOW_QUESTIONS = [
  { id: 'where', code: 'A3', prompt: 'Where do you usually have these?', hint: 'Tick any.', type: 'multi-grid', how: HOW_COUNT,
    condition: `Only for ${PLAN_RULE}`, options: PLACES.map(([value, label]) => ({ value, label })),
    answer_format: 'Object of food id → array of places, e.g. {"chicken": ["home", "takeout"]}.' },
  { id: 'dishes', code: 'A3', prompt: 'What do you usually have them in?', hint: 'Tick any.', type: 'multi-grid', how: HOW_COUNT,
    condition: 'The same foods as where. Each food has its own options.',
    row_options: Object.fromEntries(Object.entries(DISH_OPTIONS).map(([id, xs]) => [id, xs.map(([value, label]) => ({ value, label }))])),
    answer_format: 'Object of food id → array of that food’s option values, e.g. {"chicken": ["wraps", "stirfry"]}.' },
];

export const QUESTIONNAIRE = [
  {
    id: 'A', title: 'What you eat now', intro: 'Roughly what you eat now, and where.',
    questions: [
      { id: 'a1', code: 'A1', prompt: 'In a typical week, how many times do you eat each of these?', type: 'grid', required: true,
        rows: PRODUCTS.map((p) => ({ id: p.id, label: p.label })), options: FREQ.map((f) => ({ value: f.label, label: f.label })),
        answer_format: 'Object of food id → times a week as a number (it is bucketed into 0, 1–2, 3–5, 6–10, 11+) or one of those labels. Foods left out count as 0.' },
      { id: 'a2', code: 'A2', prompt: 'At which meals do you usually eat these?', hint: 'For the products you eat 3+ times a week.', type: 'multi-grid',
        condition: 'Only for foods eaten 3 or more times a week in a1.', options: MEALS.map((m) => ({ value: m, label: m })),
        answer_format: 'Object of food id → array of meals, e.g. {"chicken": ["lunch", "dinner"]}.' },
      ...HOW_QUESTIONS,
      { id: 'a4', code: 'A4', prompt: 'Who decides what is cooked at home?', type: 'choice', options: opts([['me', 'Me'], ['shared', 'Shared'], ['other', 'Someone else']]) },
      { id: 'a5', code: 'A5', prompt: 'Name the 3 dishes with animal products you eat most often.', hint: 'Separate them with commas.', type: 'text',
        answer_format: 'A string, e.g. "chicken stir-fry, omelette, tuna sandwich".' },
      { id: 'a6', code: 'A6', prompt: 'How do you feel about these plant-based foods?', hint: 'Skip any you haven’t tried. Foods marked “Not for me” are never suggested; liked ones come first; “Not sure” ones can still appear.', type: 'grid',
        rows: PLANT_FOODS.map(([id, label]) => ({ id, label })), options: opts([['like', 'Like'], ['unsure', 'Not sure'], ['dislike', 'Not for me']]),
        answer_format: 'Object of plant food id → "like", "unsure" or "dislike".' },
    ],
  },
  {
    id: 'B', title: 'Why you might change', intro: 'What would make a change worth it for you.',
    questions: [
      { id: 'b1', code: 'B1', prompt: 'When you choose what to eat on a typical day, how important is…', hint: '1 = not at all, 5 = very.', type: 'grid',
        rows: MOTIVES.map(([id, label]) => ({ id, label })), options: SCALE5, answer_format: 'Object of motive id → 1–5.' },
      { id: 'b2', code: 'B2', prompt: 'If you ate fewer animal products, which reasons would matter to you?', hint: 'Tick all that apply.', type: 'multi',
        options: opts(REASONS), answer_format: 'Array of reason ids.' },
      { id: 'b3', code: 'B3', prompt: 'Which one of those reasons matters most?', type: 'choice', condition: 'Only when b2 has more than one reason.',
        options: opts(REASONS), answer_format: 'One reason id from b2.' },
      { id: 'b4', code: 'B4', prompt: 'How much do you agree: “How farm animals are treated matters to me.”', hint: '1 = strongly disagree, 5 = strongly agree.', type: 'scale', options: SCALE5 },
    ],
  },
  {
    id: 'C', title: 'What gets in the way', intro: 'What might make it harder.',
    questions: [
      { id: 'c1', code: 'C1', prompt: 'How much do you agree?', hint: '1 = strongly disagree, 5 = strongly agree.', type: 'grid',
        rows: C1_STATEMENTS.map(([id, label]) => ({ id, label })), options: SCALE5, answer_format: 'Object of statement id (a–d) → 1–5.' },
      { id: 'c2', code: 'C2', prompt: 'How hard would it be to skip each of these for two weeks?', hint: '1 = very easy, 5 = very hard.', type: 'grid',
        condition: 'Only for foods eaten 3 or more times a week in a1. This matters for the plan, so try not to skip it.', options: SCALE5,
        answer_format: 'Object of food id → 1–5.' },
      { id: 'c3', code: 'C3', prompt: 'What might make it harder to eat fewer animal products?', hint: 'Tick all that apply.', type: 'multi', options: opts(BARRIERS), answer_format: 'Array of barrier ids.' },
      { id: 'c4', code: 'C4', prompt: 'Have you tried eating fewer animal products before?', type: 'choice',
        options: opts([['never', 'Never'], ['stuck', 'Yes, and it stuck'], ['partly', 'Partly stuck'], ['gaveup', 'Gave up']]) },
      { id: 'c4why', code: 'C4 follow-up', prompt: 'What got in the way?', type: 'text', condition: 'Only when c4 is "partly" or "gaveup".' },
    ],
  },
  {
    id: 'D', title: 'Where you are now', intro: 'So the first step is the right size for you.',
    questions: [
      { id: 'd1', code: 'D1', prompt: 'Where are you with eating fewer animal products?', type: 'choice', options: opts(STAGES) },
      { id: 'd2', code: 'D2', prompt: 'Which kind of first step suits you better?', type: 'choice',
        options: opts([['one', 'Cut one food completely'], ['meal', 'Make one meal of the day plant-based']]) },
      { id: 'd4', code: 'D3', prompt: 'Is anything coming up in the next 2 weeks that will change your routine?', hint: 'Travel, holidays, a move, a new job…', type: 'choice',
        options: opts([['yes', 'Yes'], ['no', 'No']]) },
      { id: 'd4what', code: 'D3 follow-up', prompt: 'What is it?', type: 'text', condition: 'Only when d4 is "yes".' },
    ],
  },
];

const Q = Object.fromEntries(QUESTIONNAIRE.flatMap((s) => s.questions).map((q) => [q.id, q]));
const TOP_RULE = 'Ranked by times a week × impact weight (chicken, eggs, fish, shellfish 10; pork, turkey 3; beef, milk, cheese 1; 3–5 counts as 4, 6–10 as 8, 11+ as 12), ties in a1’s order. Call get_questionnaire with their a1 answer to get these rows filled in.';

// The short version (the default): about eight taps before the plan, in the spec's order. Same ids
// and answer values as the full version, plus "reason", which stands in for b2, b3 and b4.
export const SHORT_QUESTIONNAIRE = [
  { id: 'S1', title: 'What you eat now', intro: 'Roughly what you eat in a typical week.', questions: [Q.a1] },
  { id: 'S2', title: 'Where you are now', intro: 'So the first step is the right size for you.', questions: [Q.d1, Q.d2] },
  { id: 'S3', title: 'Your top foods', intro: 'Just the foods that matter most for your plan.', questions: [
    { ...Q.c2, top: 3, condition: `Only for their top 3 foods: of the foods eaten 3 or more times a week in a1, the 3 that affect the most animals. ${TOP_RULE} This matters most for the plan, so try not to skip it.`,
      answer_format: 'Object of food id → 1–5. Foods without an answer get a middle rating.' },
    { ...Q.a2, top: 3, hint: 'For your top foods.', condition: `Only for their top 3 foods (the same rows as c2). ${TOP_RULE}` },
  ] },
  { id: 'S4', title: 'A few last things', intro: 'Nearly there.', questions: [
    { id: 'likes', code: 'A6 (short)', prompt: 'Which of these plant-based foods do you already like?', hint: 'Tick any. Your ideas will lean on them.', type: 'multi', likes: true,
      condition: 'Options: plant foods that stand in for the food in a1 that affects the most animals (times a week × impact weight, as above). Call get_questionnaire with their a1 answer to get them.',
      answer_format: 'Array of plant food ids, e.g. ["tofu", "chickpea"]. They count as “Like” in a6.' },
    { id: 'dislikes', code: 'A6 (short)', prompt: 'Any of these you’d rather not have?', hint: 'We’ll never suggest them.', type: 'multi', likes: true,
      condition: 'The same options as likes.',
      answer_format: 'Array of plant food ids. They count as “Not for me” in a6. Options picked in neither likes nor dislikes count as “Not sure”.' },
    ...HOW_QUESTIONS,
    { id: 'c3', code: 'C3', prompt: 'What might make it harder to eat fewer animal products?', hint: 'Tick all that apply.', type: 'multi', options: opts(BARRIERS),
      answer_format: 'Array of barrier ids. The plan’s tips go to the one that matters most (feeling unwell, then nutrition worries, then cost, then the order listed).' },
    { id: 'reason', code: 'Reason', prompt: 'If you ate fewer animal products, what would be your main reason?', type: 'choice',
      options: opts(REASONS.map(([v, l]) => [v, v === 'animals' ? 'How farm animals are treated' : l])),
      answer_format: 'One reason id. "animals" also counts as strongly agreeing that how farm animals are treated matters.' },
    Q.d4, Q.d4what,
  ] },
];

// Asked after the plan, only when they help. The answers go to adjust_plan as add_answers.
export const FOLLOW_UPS = [
  { ids: ['a6', 'a5'], when: 'Right after the plan, as “Want more swap ideas that fit your taste?”', applies: (a) => !a.a5 },
  { ids: ['where', 'dishes'], when: 'Only if they skipped them: “Want ideas that fit how you usually have it?”', applies: (a) => !Object.keys(a.where || {}).length && !Object.keys(a.dishes || {}).length && !Object.keys(a.a3 || {}).length },
  { ids: ['a4'], when: 'Only if the people they live or eat with are one of their obstacles (c3).', applies: (a) => (a.c3 || []).includes('people') && !a.a4 },
  { ids: ['c4', 'c4why'], when: 'Only for people who cut back a while ago (d1 is post-action).', applies: (a) => a.d1 === 'post-action' && !a.c4 },
  { ids: ['d4what'], when: 'Only after a yes to d4, if they didn’t say what it is.', applies: (a) => a.d4 === 'yes' && !a.d4what },
  { ids: ['b1', 'c1'], when: 'Optional, and only if they’re keen: “Want to help improve Fortnight? Two more questions.” The plan doesn’t use them.', applies: () => false },
].map((f) => ({ ...f, questions: f.ids.map((id) => Q[id]) }));

// For the view: each food's "already like" options, so the form can show them without a call.
export const LIKE_OPTIONS = Object.fromEntries(PRODUCTS.map((p) => [p.id, likeOptionsFor(p).map((id) => ({ value: id, label: PLANT_FOODS.find(([k]) => k === id)[1] }))]));

export const SHORT_TIPS = [
  'These are the core questions, about two minutes. Ask them in this order. Follow-ups come after the plan, only when they help (recommend_plan lists the ones that apply).',
  'If they want the best fit from the start, call get_questionnaire with version "full" (“Answer a few more for a better fit”). Answers carry over: the ids are the same.',
];

export const ASKING_TIPS = [
  'Apps that show Fortnight’s interactive view display these questions as a form next to this result. You can’t see whether it appeared, so tell the person: if they see a Fortnight form they can fill it in there (it calls recommend_plan itself and you’ll get the plan), or they can answer here.',
  'Answering in the chat: if this app lets you offer tap-to-answer choices (for example a multiple-choice question tool), use them, one question or one grid row at a time, showing each option’s label and recording its value (value = label above); “any number” questions take several picks. If the cards take at most 4 choices, use each question’s Cards line: its labels and the values to record. Never split a question across cards: the ones that don’t fit are asked on their own as an open question. Otherwise ask one section at a time in plain conversation, grouping a grid into one question ("Roughly how many times a week do you eat chicken, eggs, fish…?").',
  'People can skip anything. Only a1 (what they eat) is needed for a plan; c2 (how hard each food would be) and d1 (stage) make it fit much better.',
  'Don’t read out ids or numbers for scales unless it helps; turn their words into the answer values yourself.',
  'Never pressure or judge. If they eat none of the listed foods, recommend_plan says so kindly and suggests what else they can do.',
];

export const INSTRUCTIONS = `Fortnight helps people eat fewer animal products, one small change at a time, starting with the foods that affect the most animals. It follows a research-backed questionnaire and two-week plans with weekly check-ins.

How to run it:
- First moment: when someone starts, open with one warm, short line in your own words before anything else: a few quick questions (about two minutes, and they can skip any), then one small change that fits how they eat, to try for two weeks, with a short check-in each week. No lecture about animals or health unless they ask.
- To start, call get_questionnaire. Apps that show Fortnight's interactive view display it as a form: the person fills it in, it calls recommend_plan itself, and you get the plan and plan code. You can't see whether the form appeared, so mention it and offer to ask the questions here instead. Otherwise, or if they'd rather answer in the chat, ask the questions with this app's tap-to-answer choices if it has them (one question or grid at a time, with the listed options), or else in conversation, one section at a time. Let people skip questions. If they come back to a form they didn't finish, call get_questionnaire with their answers so far (in your context) to fill it back in. Then call recommend_plan with their answers. The questionnaire is the short version by default; call get_questionnaire with version "full" if they want the best fit.
- Follow-ups: after presenting the first plan, ask the follow-ups the result lists (for example “Want swap ideas that fit your taste?”), then call adjust_plan with add_answers. They refine the plan's ideas and tips without changing the food.
- Present the plan warmly and practically, with no guilt or lecturing. If they say it isn't for them, call adjust_plan with their main reason (too hard, don't want to give up that food, doesn't fit my routine).
- Plan codes: every tool that changes progress returns a new plan_code. Pass the most recent one to the next tool call yourself, and never invent or edit one. Keep it out of your replies: people shouldn't have to handle it. After the first plan, ask once whether to save their Fortnight progress where this app can keep it between conversations (memory or this project), and if they agree, save it and keep it updated after each change. Show the code only if they ask, if they'd rather keep it themselves, or if this app has nowhere to keep it; then show it once with the browser link. The code holds their answers, so it should be kept private.
- When someone comes back: if they've saved a plan code, use it; otherwise ask for it or offer to start fresh.
- Weekly check-in nudges: after the first plan, mention once that a weekly reminder can help, and give the result's reminder details if they want one. Fortnight can't message anyone by itself.
- Check-ins are weekly. Before calling check_in, ask the questions listed in the latest result's next_check_in. If they missed a few weeks, just check in on the past week, with no guilt.
- Respect "I'm happy where I am". Only offer a next change when a check_in result says one is due, then call next_change.
- When people ask what to eat or order, follow the eating_guidelines in the latest result (call progress if you don't have them). Check a chain's current menu with web search when you can, say when you're unsure, and never present a guess as a real menu item.
- Edge cases: if they already eat none of the listed foods, celebrate that and offer what the result suggests instead of a plan. If a plan code can't be read, say so kindly and offer to start fresh (about two minutes) or try the code again.
- Fortnight never gives medical advice. If someone says a change made them feel unwell, suggest a smaller step and talking to a doctor or dietitian.`;

export const PROMPTS = [
  { name: 'start_fortnight', title: 'Start Fortnight', description: 'Answer a short questionnaire and get one plant-based change to try for two weeks.',
    arguments: [],
    text: () => 'I’d like to start Fortnight. Tell me in a line what to expect, then start the questionnaire and give me my plan.' },
  { name: 'weekly_check_in', title: 'Weekly check-in', description: 'Check in on your Fortnight changes for the past week.',
    arguments: [{ name: 'plan_code', description: 'Your Fortnight plan code, if you have it handy', required: false }],
    text: (args) => `It’s time for my weekly Fortnight check-in.${args.plan_code ? ` My plan code is ${args.plan_code}.` : ' If you don’t have my plan code, look for where it was saved before asking me.'} Call progress to see which questions to ask, ask me them, then call check_in.` },
  { name: 'what_to_order', title: 'What should I order?', description: 'Ideas for what to eat or order that fit your current Fortnight changes.',
    arguments: [{ name: 'plan_code', description: 'Your Fortnight plan code, if you have it handy', required: false },
      { name: 'where', description: 'Where you’re eating, e.g. a chain, a cuisine or home', required: false }],
    text: (args) => `What should I order${args.where ? ` at ${args.where}` : ''}?${args.plan_code ? ` My Fortnight plan code is ${args.plan_code}.` : ' If you don’t have my Fortnight plan code, look for where it was saved before asking me.'} Call progress for my eating guidelines, then suggest a few options that follow them.` },
];

export const REFERENCES = {
  graca19: ['Graça, Godinho & Truninger (2019). Reducing meat consumption and following plant-based diets: current evidence and future directions to inform integrated transitions. Trends in Food Science & Technology.', 'https://ciencia.iscte-iul.pt/publications/reducing-meat-consumption-and-following-plant-based-diets-current-evidence-and-future-directions-to/63126?lang=en'],
  whittle24: ['Whittle, Nash, Haggar & Whitmarsh (2024). The inclusion of habits in the stage model of self-regulated behavior change. Frontiers in Psychology.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11578820'],
  faun26: ['Faunalytics (2026). Animal Product Impact Scales 2026.', 'https://faunalytics.org/animal-product-impact-scales-2026-updated-u-s-estimates-and-the-u-k-s-first-animal-product-impact-data/'],
  green25: ['Green, Smith & Mathur (2025). Meaningfully reducing consumption of meat and animal products is an unsolved problem: a meta-analysis.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12376840/'],
  bianchi18: ['Bianchi, Dorsel, Garnett, Aveyard & Jebb (2018). Interventions targeting conscious determinants of human behaviour to reduce the demand for meat.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6194670'],
  frie22: ['Frie, Stewart, Piernas, Cook & Jebb (2022). Randomized trial of an online self-regulation intervention to reduce meat consumption. European Journal of Nutrition 61(5).', 'https://link.springer.com/article/10.1007/s00394-022-02828-9'],
  steptoe95: ['Steptoe, Pollard & Wardle (1995). Development of a measure of the motives underlying the selection of food: the Food Choice Questionnaire. Appetite 25(3).', 'https://agris.fao.org/search/en/records/65e00b616eef00c2cea3a5ef'],
  motives21: ['Anderson & Milyavskaya, Faunalytics (2021). Going Vegan or Vegetarian: Motivations & Influences.', 'https://faunalytics.org/going-veg-motivations-and-influences/'],
  mathur21: ['Mathur et al. (2021). Interventions to reduce meat consumption by appealing to animal welfare: meta-analysis and evidence-based recommendations. Appetite 164.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9205607'],
  graca15: ['Graça, Calheiros & Oliveira (2015). Attached to meat? (Un)willingness and intentions to adopt a more plant-based diet. Appetite 95.', 'https://research.rug.nl/en/publications/attached-to-meat-unwillingness-and-intentions-to-adopt-a-more-pla/'],
  barriers22: ['Anderson & Milyavskaya, Faunalytics (2022). Going Vegan or Vegetarian: Barriers and Strategies.', 'https://faunalytics.org/going-veg-barriers-and-strategies'],
  formerveg: ['Faunalytics. A Summary of Faunalytics’ Study of Current and Former Vegetarians and Vegans.', 'https://faunalytics.org/a-summary-of-faunalytics-study-of-current-and-former-vegetarians-and-vegans/'],
  paths21: ['Faunalytics (2021). Going Vegan or Vegetarian: Many Paths to One Goal.', 'https://faunalytics.org/going-veg-many-paths/'],
  tomasik: ['Tomasik. How Much Direct Suffering Is Caused by Various Animal Foods?', 'https://reducing-suffering.org/how-much-direct-suffering-is-caused-by-various-animal-foods'],
  loy16: ['Loy, Wieber, Gollwitzer & Oettingen (2016). Supporting sustainable food consumption: mental contrasting with implementation intentions. Frontiers in Psychology 7:607.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4850472'],
  veganuary: ['Vegconomist (2026). Six months after Veganuary, 82% of participants halved animal product consumption.', 'https://vegconomist.com/society/charity-campaigns/six-months-after-veganuary-82-participants-halved-animal-product-consumption/'],
  lally10: ['Lally et al. (2010), European Journal of Social Psychology, summarized in How to form a habit. BPS Research Digest.', 'https://bps.org.uk/research-digest/how-form-habit'],
  gardner12: ['Gardner, Lally & Wardle (2012). Making health habitual. British Journal of General Practice.', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3505409'],
};

export const TIERS_TEXT = 'Chicken, eggs, fish and shellfish are high impact; pork and turkey are middle; beef and dairy are low. That follows published rankings of how many animals each serving affects, and how much they suffer {faun26} (turkey isn’t ranked on its own, so its tier is a best guess). The working weights of 10, 3 and 1 only keep that order; the real gaps are much larger {faun26}{tomasik}. The scores put someone’s options in order. They aren’t a count of animals. One thing to avoid: swapping beef or pork for chicken or fish. It can feel like progress, but it means more animals, not fewer {faun26}{green25}.';

export const METHOD_TEXT = `# How Fortnight works

Fortnight picks one change at a time, sized to fit, and builds from there.

- **Which food.** Each food’s score is how often someone eats it × its impact tier × how easy they say skipping it would be. Ease counts double for people who aren’t sure they want to change yet, so an easy first win can lead {faun26}{paths21}.
- **How big a step.** Stage of change sets the dose: a few meals, one meal type, or the whole food; or one meal of the day made plant-based on some or all days. Smaller, specific goals with a plan for tricky moments (“if… then…”) work better than vague intentions {graca19}{bianchi18}{frie22}{loy16}.
- **Two-week trials and weekly check-ins.** Every plan is a two-week trial. Weekly check-ins catch slips early, offer a smaller step after one, and watch for eating more of other animal products to make up for it {green25}{barriers22}.
- **Next changes at the person’s pace.** Another change is offered only after two on-track weeks with nothing eaten more of, and only if the current change feels easy enough. “Not yet” and “I’m happy where I am” are respected {whittle24}{paths21}.
- **Habits.** A change counts as a habit after three easy, on-track weeks in a row, and no earlier than week 6. Habits usually take weeks to months to form {lally10}{gardner12}.
- **Barriers first.** The support tips target the biggest barrier. Feeling unwell is the strongest predictor of lapsing, and cost strategies were the ones that protected against giving up {barriers22}{formerveg}.

## Tiers

${TIERS_TEXT}

## Limits of the evidence

No study has tested a tailored, single-product two-week swap like this one, so Fortnight combines evidence rather than copying a proven program. Many trials only measure short-term, self-reported effects {green25}{mathur21}; barrier data are correlational {barriers22}; impact weights depend on contested assumptions {tomasik}; and the questionnaire itself hasn’t been validated yet {steptoe95}{graca15}.

## References

{REFERENCES}
`;

// Number citations ({key}) by first appearance and list just those references, in that order.
// A {REFERENCES} placeholder is replaced with the list; otherwise it is returned separately.
export function cite(text) {
  const order = [];
  const body = text.replace(/\{(\w+)\}/g, (m, k) => {
    if (k === 'REFERENCES' || !REFERENCES[k]) return m;
    if (!order.includes(k)) order.push(k);
    return `[${order.indexOf(k) + 1}]`;
  });
  const refs = order.map((k, i) => ({ n: i + 1, title: REFERENCES[k][0], url: REFERENCES[k][1] }));
  const list = refs.map((r) => `${r.n}. ${r.title} ${r.url}`).join('\n');
  return { text: body.replace('{REFERENCES}', list), refs, list };
}
