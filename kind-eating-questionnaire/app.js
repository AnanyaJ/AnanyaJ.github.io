import {
  FREQ, PRODUCTS, byId, MEALS, PLACES, REASONS, BARRIERS, STAGES, PLANT_FOODS, HOW_OFTEN,
  buildPlan, recipeFor, suggestIfThen, topBarrier, compareA1, listJoin, REJECT_REASONS, alternativeFor, menuOptions,
} from './score.js?v=2026-12-01h'; // keep in step with the ?v= in index.html

/* ---------- state ---------- */

const KEY = 'platecheck.v1'; // from the old name; kept so saved answers survive the rename
const blank = () => ({ answers: { a1: {}, a2: {}, a3: {}, a6: {}, b1: {}, c1: {}, c2: {} }, step: 0, view: 'intro', log: {}, checkins: {} });

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.answers) return { ...blank(), ...s };
  } catch { /* storage unavailable */ }
  return blank();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}

let state = load();
if (!state.answers.a6 || typeof state.answers.a6 !== 'object') state.answers.a6 = {};
if (Object.values(state.answers.a3 || {}).some((v) => v > 4)) state.answers.a3 = {}; // old 0–100 slider answers
if (state.answers.d2 === 'several' || state.answers.d2 === 'days') state.answers.d2 = 'meal';
const A = () => state.answers;
let showErrors = false;

/* ---------- DOM helpers ---------- */

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const view = document.getElementById('view');

function render() {
  const focusId = document.activeElement?.id;
  view.replaceChildren(...[VIEWS[state.view]()].flat(Infinity).filter((x) => x != null && x !== false));
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

function go(v, step) {
  state.view = v;
  if (step != null) state.step = step;
  showErrors = false;
  save();
  render();
  window.scrollTo({ top: document.getElementById('view').offsetTop - 24 });
}

/* radio chips; value stored via set(value) */
function radios(name, options, current, set, { stack = false, label } = {}) {
  return h('div', { class: `choices${stack ? ' stack' : ''}`, role: 'radiogroup', 'aria-label': label },
    options.map(([value, text], i) => h('label', { class: 'chip' },
      h('input', {
        type: 'radio', name, id: `${name}-${i}`, value: String(value),
        checked: current != null && String(current) === String(value),
        onchange: () => { set(value); save(); render(); },
      }),
      h('span', {}, text))));
}

function checks(name, options, current, set, { stack = false } = {}) {
  const cur = new Set(current || []);
  return h('div', { class: `choices${stack ? ' stack' : ''}` },
    options.map(([value, text], i) => h('label', { class: 'chip' },
      h('input', {
        type: 'checkbox', name, id: `${name}-${i}`, value: String(value), checked: cur.has(value),
        onchange: (e) => {
          if (e.target.checked) cur.add(value); else cur.delete(value);
          set([...options.map(([v]) => v).filter((v) => cur.has(v))]);
          save(); render();
        },
      }),
      h('span', {}, text))));
}

function textBox(id, current, set, { multiline = true, placeholder } = {}) {
  return h(multiline ? 'textarea' : 'input', {
    id, type: multiline ? null : 'text', value: current || '', placeholder,
    oninput: (e) => { set(e.target.value); save(); },
  });
}

function q(code, prompt, hint, body, error) {
  return h('fieldset', { class: `q${error ? ' invalid' : ''}`, id: code ? `q-${code}` : null },
    h('legend', {}, code ? `${code}. ${prompt}` : prompt),
    hint && h('p', { class: 'hint' }, hint),
    body,
    error && h('p', { class: 'error' }, error));
}

function grid(rows, options, get, set, name) {
  return h('table', { class: 'grid' }, h('tbody', {},
    rows.map(([id, label]) => h('tr', {},
      h('th', { class: 'rowlabel', scope: 'row' }, label),
      h('td', {}, radios(`${name}-${id}`, options, get(id), (v) => set(id, v), { label }))))));
}

const scale5 = [1, 2, 3, 4, 5].map((n) => [n, String(n)]);
const freqOpts = FREQ.map((f, i) => [i, f.label]);
const frequent = () => PRODUCTS.filter((p) => (A().a1[p.id] ?? -1) >= 2);

/* ---------- questionnaire sections ---------- */

const STEPS = [
  {
    title: 'What you eat now',
    intro: 'Roughly what you eat now, and where.',
    errors(a) {
      const e = {};
      if (PRODUCTS.some((p) => a.a1[p.id] == null)) e.A1 = 'Pick a number for every row (0 is fine).';
      return e;
    },
    render(a, e) {
      const freq = frequent();
      return [
        q('A1', 'In a typical week, how many times do you eat each of these?', null,
          grid(PRODUCTS.map((p) => [p.id, p.label]), freqOpts, (id) => a.a1[id], (id, v) => { a.a1[id] = v; }, 'a1'), e.A1),
        freq.length > 0 && q('A2', 'At which meals do you usually eat these?', 'For the products you eat 3+ times a week.',
          h('table', { class: 'grid' }, h('tbody', {}, freq.map((p) => h('tr', {},
            h('th', { class: 'rowlabel', scope: 'row' }, p.label),
            h('td', {}, checks(`a2-${p.id}`, MEALS.map((m) => [m, m]), a.a2[p.id], (v) => { a.a2[p.id] = v; }))))))),
        q('A3', 'How often are your meals…', null,
          grid(PLACES, HOW_OFTEN.map((label, i) => [i, label]), (id) => a.a3[id], (id, v) => { a.a3[id] = v; }, 'a3')),
        q('A4', 'Who decides what is cooked at home?', null,
          radios('a4', [['me', 'Me'], ['shared', 'Shared'], ['other', 'Someone else']], a.a4, (v) => { a.a4 = v; })),
        q('A5', 'Name the 3 dishes with animal products you eat most often.', 'Separate them with commas.',
          textBox('a5', a.a5, (v) => { a.a5 = v; }, { multiline: false, placeholder: 'e.g. chicken stir-fry, omelette, tuna sandwich' })),
        q('A6', 'How do you feel about these plant-based foods?', 'Skip any you haven’t tried. We’ll only suggest things you’re happy to eat.',
          grid(PLANT_FOODS, [['like', 'Like'], ['unsure', 'Not sure'], ['dislike', 'Not for me']], (id) => a.a6[id], (id, v) => { a.a6[id] = v; }, 'a6')),
      ];
    },
  },
  {
    title: 'Why you might change',
    intro: 'What would make a change worth it for you.',
    errors() { return {}; },
    render(a) {
      const motives = [['taste', 'Taste'], ['price', 'Price'], ['convenience', 'Convenience'], ['health', 'Health'],
        ['weight', 'Weight control'], ['mood', 'Mood'], ['familiarity', 'Familiarity'], ['natural', 'Natural ingredients'],
        ['ethics', 'Ethics (how the food was produced)']];
      const picked = REASONS.filter(([k]) => (a.b2 || []).includes(k));
      return [
        q('B1', 'When you choose what to eat on a typical day, how important is…', '1 = not at all, 5 = very.',
          grid(motives, scale5, (id) => a.b1[id], (id, v) => { a.b1[id] = v; }, 'b1')),
        q('B2', 'If you ate fewer animal products, which reasons would matter to you?', 'Tick all that apply.',
          checks('b2', REASONS, a.b2, (v) => {
            a.b2 = v;
            if (v.length === 1) a.b3 = v[0];
            else if (!v.includes(a.b3)) a.b3 = undefined;
          })),
        picked.length > 1 && q('B3', 'Which one of those reasons matters most?', null,
          radios('b3', picked, a.b3, (v) => { a.b3 = v; })),
        q('B4', 'How much do you agree: “How farm animals are treated matters to me.”', '1 = strongly disagree, 5 = strongly agree.',
          radios('b4', scale5, a.b4, (v) => { a.b4 = v; })),
        q('B5', 'What would make a change feel worth it to you after two weeks?', null,
          textBox('b5', a.b5, (v) => { a.b5 = v; })),
      ];
    },
  },
  {
    title: 'What gets in the way',
    intro: 'What might make it harder.',
    errors(a) {
      const e = {};
      if (frequent().some((p) => a.c2[p.id] == null)) e.C2 = 'Rate each product.';
      return e;
    },
    render(a, e) {
      const freq = frequent();
      const statements = [['a', 'Meals without meat feel less enjoyable'], ['b', 'I feel good when I picture a meal with meat'],
        ['c', 'Eating meat is natural and my choice to make'], ['d', "I'd struggle to feel full or healthy without it"]];
      return [
        q('C1', 'How much do you agree?', '1 = strongly disagree, 5 = strongly agree.',
          grid(statements, scale5, (id) => a.c1[id], (id, v) => { a.c1[id] = v; }, 'c1')),
        freq.length > 0 && q('C2', 'How hard would it be to skip each of these for two weeks?', '1 = very easy, 5 = very hard. For the products you eat 3+ times a week.',
          grid(freq.map((p) => [p.id, p.label]), scale5, (id) => a.c2[id], (id, v) => { a.c2[id] = v; }, 'c2'), e.C2),
        q('C3', 'Which of these would get in the way?', 'Tick all that apply.',
          checks('c3', BARRIERS, a.c3, (v) => { a.c3 = v; })),
        q('C4', 'Have you tried eating fewer animal products before?', null, [
          radios('c4', [['never', 'Never'], ['stuck', 'Yes, and it stuck'], ['partly', 'Partly stuck'], ['gaveup', 'Gave up']], a.c4, (v) => { a.c4 = v; }),
          (a.c4 === 'gaveup' || a.c4 === 'partly') && h('div', { style: 'margin-top:0.5rem' },
            h('label', { for: 'c4why', class: 'muted' }, 'What got in the way?'),
            textBox('c4why', a.c4why, (v) => { a.c4why = v; }, { multiline: false })),
        ]),
      ];
    },
  },
  {
    title: 'Where you are now',
    intro: 'So the first step is the right size for you.',
    errors(a) {
      const e = {};
      if (!a.d1) e.D1 = 'Pick the one that fits best.';
      return e;
    },
    render(a, e) {
      return [
        q('D1', 'Which best describes you right now?', null,
          radios('d1', STAGES, a.d1, (v) => { a.d1 = v; }, { stack: true }), e.D1),
        q('D2', 'Which kind of change suits you best?', null,
          radios('d2', [['one', 'Cut one food completely'], ['meal', 'Make one meal of the day plant-based']], a.d2, (v) => { a.d2 = v; }, { stack: true })),
        q('D3', 'Anything in the next 2 weeks that changes your routine?', 'Travel, holidays, a move, a new job…', [
          radios('d4', [['yes', 'Yes'], ['no', 'No']], a.d4, (v) => { a.d4 = v; }),
          a.d4 === 'yes' && h('div', { style: 'margin-top:0.5rem' },
            h('label', { for: 'd4what', class: 'muted' }, 'What is it?'),
            textBox('d4what', a.d4what, (v) => { a.d4what = v; }, { multiline: false, placeholder: 'e.g. a trip next week' })),
        ]),
        q('D4', 'Want check-ins to see how it’s going?', 'Tick any. You can add them to your calendar at the end.',
          checks('d5', [[7, 'Day 7'], [14, 'Day 14'], [30, 'Day 30'], [66, 'Day 66']], a.d5, (v) => { a.d5 = v; })),
      ];
    },
  },
];

/* ---------- views ---------- */

const VIEWS = {
  intro() {
    const has = !!state.plannedAt;
    return [
      h('p', {}, 'About 20 questions in four short parts, around six minutes. At the end you’ll get one change to try for two weeks, chosen to do the most for animals while still fitting your life.'),
      h('p', { class: 'muted' }, 'Your answers stay on this device. Nothing is sent anywhere.'),
      h('div', { class: 'actions' },
        has
          ? [h('button', { onclick: () => go('results') }, 'See your plan'),
            h('button', { class: 'secondary', onclick: () => go('checkin') }, 'Check in'),
            h('button', { class: 'secondary', onclick: startOver }, 'Start over')]
          : h('button', { onclick: () => go('step', 0) }, state.answers.a1 && Object.keys(state.answers.a1).length ? 'Continue' : 'Start')),
    ];
  },

  step() {
    const i = state.step;
    const s = STEPS[i];
    const a = A();
    const e = showErrors ? s.errors(a) : {};
    return [
      h('div', { class: 'progress', 'aria-hidden': 'true' }, STEPS.map((_, j) => h('span', { class: j <= i ? 'done' : '' }))),
      h('p', { class: 'step-label' }, `Part ${i + 1} of ${STEPS.length}`),
      h('h2', { style: 'margin-top:0' }, s.title),
      h('p', { class: 'muted' }, s.intro),
      s.render(a, e),
      h('div', { class: 'actions' },
        h('button', { class: 'secondary', onclick: () => (i === 0 ? go('intro') : go('step', i - 1)) }, 'Back'),
        h('button', {
          onclick: () => {
            const errs = s.errors(a);
            if (Object.keys(errs).length) {
              showErrors = true; render();
              document.getElementById(`q-${Object.keys(errs)[0]}`)?.scrollIntoView({ block: 'start' });
              return;
            }
            if (i < STEPS.length - 1) go('step', i + 1);
            else { state.plannedAt = todayISO(); state.startDate ??= todayISO(); state.ifThen = null; resetChoice(); go('results'); }
          },
        }, i < STEPS.length - 1 ? 'Next' : 'See my plan')),
    ];
  },

  results() {
    const a = A();
    const p = buildPlan(a, state.override || {});
    if (!p.target) {
      return [
        h('div', { class: 'card headline' },
          h('p', { class: 'big' }, 'You don’t eat any of the animal products on the list, so there’s nothing to swap.'),
          h('p', {}, 'If you want to do more, sharing a favourite dish with friends who still eat meat is a nice place to start.')),
        resultActions(),
      ];
    }
    const ifThen = state.ifThen || p.ifThen;
    const t = p.target;
    const headline = `For the next ${p.days} days, ${p.dose}.`;

    if (state.menu) return [h('div', { class: 'card headline' }, notForMe(a, p)), resultActions()];

    return [
      h('div', { class: 'card headline' },
        h('p', { class: 'muted' }, 'Your next two weeks'),
        h('p', { class: 'big' }, headline),
        h('p', {}, 'Have whatever you like in its place. A few ideas: ', joinNodes(p.options.map((o) => (recipeFor(o, a.a6) ? h('a', { href: recipeFor(o, a.a6), target: '_blank', rel: 'noopener' }, o) : o))), '.'),
        p.impactLine && h('p', {}, p.impactLine),
        p.notes.map((n) => h('p', {}, n)),
        notForMe(a, p)),

      h('div', { class: 'card' },
        h('p', { class: 'muted' }, 'For the tricky moments (change it to fit you)'),
        h('div', { class: 'ifthen' },
          h('label', { for: 'if' }, 'If'),
          h('input', { id: 'if', type: 'text', value: ifThen.if, oninput: (e) => { state.ifThen = { ...ifThen, if: e.target.value }; save(); } })),
        h('div', { class: 'ifthen' },
          h('label', { for: 'then' }, 'then'),
          h('input', { id: 'then', type: 'text', value: ifThen.then, oninput: (e) => { state.ifThen = { ...(state.ifThen || ifThen), then: e.target.value }; save(); } }))),

      h('h2', {}, p.support.title),
      h('ul', { class: 'plain' }, p.support.items.map((i) => h('li', {}, withLinks(i)))),
      p.support.secondary && h('p', { class: 'muted' }, p.support.secondary),

      h('h2', {}, `Why ${p.style === 'meal' ? (p.mealKnown ? p.meal : 'this meal') : t.name}`),
      p.style === 'meal' && p.slotFor && h('p', {}, p.mealKnown
        ? `It’s built around ${p.slotFor.name}: ${p.meal} is when you usually have it.`
        : `It’s built around ${p.slotFor.name}, at whichever meal you usually have it.`),
      p.style === 'meal' && !p.slotFor && h('p', {}, p.slotHasHigh
        ? `Of the meals you ticked, ${p.meal} is where you eat the most chicken, eggs, fish and shellfish, the products that affect the most animals per serving.`
        : `Of the meals you ticked, ${p.meal} is where your animal products have the biggest impact.`),
      p.framing.map((f) => h('p', {}, f)),
      h('p', {}, `${p.style === 'meal' ? 'Here’s how everything you eat compares. ' : ''}Each score is how often you eat something × its impact tier × how easy you said it would be to change${p.stage === 'pre-decision' ? ' (ease counts double while you’re just trying things out)' : ''}.${p.style === 'meal' ? '' : ` ${t.label} came out on top.`}`),
      h('div', { class: 'scroll' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Product'), h('th', { class: 'num' }, 'Per week'), h('th', {}, 'Impact tier'), h('th', { class: 'num' }, 'Ease'), h('th', { class: 'num' }, 'Score'))),
        h('tbody', {}, p.ranking.map((r) => h('tr', { class: r.id === t.id ? 'target' : '' },
          h('td', {}, r.label), h('td', { class: 'num' }, FREQ[a.a1[r.id]].label), h('td', {}, r.tier),
          h('td', { class: 'num' }, r.ease.toFixed(1)), h('td', { class: 'num' }, fmt(r.score))))))),
      h('p', { class: 'muted' }, 'Chicken, eggs, fish and shellfish are high impact; pork and turkey are middle; beef and dairy are low. That follows published rankings of how many animals each serving affects (turkey isn’t ranked on its own, so its tier is a best guess). The scores just put your options in order. They aren’t a count of animals.'),
      h('p', { class: 'muted' }, 'One thing to avoid: swapping beef or pork for chicken or fish. It can feel like progress, but it means more animals, not fewer.'),

      h('h2', {}, 'Making it last'),
      h('p', {}, 'Two weeks won’t make a habit on its own, so there’s a quick daily check-in and a few longer ones after. If you slip, just carry on at the next meal.'),
      h('div', { class: 'ifthen', style: 'grid-template-columns: 7rem 12rem' },
        h('label', { for: 'start' }, 'Start date'),
        h('input', { id: 'start', type: 'date', value: state.startDate || todayISO(), onchange: (e) => { state.startDate = e.target.value; save(); render(); } })),
      p.checkins.length
        ? h('ul', { class: 'plain' }, p.checkins.map((d) => h('li', {}, `Day ${d} check-in: ${niceDate(addDays(state.startDate, d))}`)))
        : h('p', { class: 'muted' }, 'You didn’t choose any check-ins. If you add some, day 14 and day 66 are the most useful.'),
      h('div', { class: 'actions' },
        h('button', { onclick: () => downloadICS(p) }, 'Add reminders to my calendar'),
        h('button', { class: 'secondary', onclick: () => go('checkin') }, 'Check in')),

      resultActions(),
    ];
  },

  checkin() {
    const a = A();
    const p = buildPlan(a, state.override || {});
    if (!p.target) return [h('p', {}, 'There is no plan to check in on yet.'), resultActions()];
    const t = p.target;
    const today = todayISO();
    const entry = state.log[today] || {};
    const logged = Object.entries(state.log).filter(([d]) => d >= (state.startDate || today));
    const good = logged.filter(([, v]) => v.ate === p.daily.good).length;
    const elapsed = daysBetween(state.startDate || today, today);
    state.ciDay ??= [7, 14, 30, 66].filter((d) => d <= Math.max(elapsed, 7)).pop();
    const day = state.ciDay;
    const draft = (state.ciDraft ??= { a1: {} });
    const result = state.checkins[day];

    return [
      h('p', { class: 'muted' }, `Your change: ${p.dose}, for ${p.days} days from ${niceDate(state.startDate || today)}.`),

      h('h2', {}, `Today, ${niceDate(today)}`),
      q('', p.daily.question, null,
        radios('log-ate', [['yes', 'Yes'], ['no', 'No']], entry.ate, (v) => { state.log[today] = { ...(state.log[today] || {}), ate: v }; })),
      h('div', {},
        h('label', { for: 'log-instead', class: 'muted' }, 'What did you eat instead?'),
        textBox('log-instead', entry.instead, (v) => { state.log[today] = { ...(state.log[today] || {}), instead: v }; }, { multiline: false })),
      entry.ate && entry.ate !== p.daily.good && h('p', {}, 'No problem. Just pick it up again at your next meal.'),
      logged.length > 0 && h('p', { class: 'muted' }, `${logged.length} day${logged.length === 1 ? '' : 's'} logged, ${good} on plan.`),

      h('h2', {}, 'Longer check-in'),
      radios('ciday', [7, 14, 30, 66].map((d) => [d, `Day ${d}`]), day, (v) => { state.ciDay = Number(v); }),

      q('', `In the past week, how many times did you eat each of these?`, null,
        grid(PRODUCTS.map((pp) => [pp.id, pp.label]), freqOpts, (id) => draft.a1[id], (id, v) => { draft.a1[id] = v; }, 'ci-a1')),

      day === 7 && q('', 'What has been hardest so far?', null,
        radios('ci-hard', BARRIERS, draft.hard, (v) => { draft.hard = v; }, { stack: false })),

      day === 14 && q('', 'Has it felt worth it?', a.b5 ? `At the start you said: “${a.b5}”` : null,
        radios('ci-worth', [['yes', 'Yes'], ['partly', 'Partly'], ['no', 'No']], draft.worth, (v) => { draft.worth = v; })),

      day === 66 && q('', `How hard would it be to keep skipping ${t.name} now?`, '1 = very easy, 5 = very hard.',
        radios('ci-c2', scale5, draft.c2, (v) => { draft.c2 = v; })),

      h('div', { class: 'actions' },
        h('button', {
          onclick: () => {
            if (PRODUCTS.some((pp) => draft.a1[pp.id] == null)) { alert('Pick a number for every row (0 is fine).'); return; }
            state.checkins[day] = { date: today, ...draft };
            state.ciDraft = { a1: {} };
            save(); render();
          },
        }, 'Save check-in')),

      result && checkinResult(day, result, a, p),
      resultActions(),
    ];
  },
};

function checkinResult(day, r, a, p) {
  const t = p.target;
  const cmp = compareA1(a.a1, r.a1, t.id);
  const advice = [];
  if (cmp.targetDown) advice.push(`You’re eating less ${t.name} than when you started.`);
  else advice.push(`You’re eating ${t.name} about as often as before. That happens a lot. It might help to try a smaller step: ${p.smallerStep}.`);
  if (cmp.increases.length) advice.push(`You’re eating more ${listJoin(cmp.increases.map((x) => x.name))} than before. Try to fill the gap with plant foods rather than other animal products.`);
  else if (p.steppingStone && (day === 7 || day === 14)) advice.push('And you’re not eating more chicken, eggs or fish to make up for it.');

  if (day === 7 && r.hard) {
    const ifThen = suggestIfThen(t, p.replacement, r.hard, null, a.a4);
    advice.push(h('span', {}, `A new plan for the hard part: “If ${ifThen.if}, then ${ifThen.then}.” `,
      h('button', { class: 'secondary', onclick: () => { state.ifThen = ifThen; save(); go('results'); } }, 'Use this')));
  }
  if (day === 14) {
    const choice = !cmp.targetDown || r.worth === 'no' ? 'adjust' : 'keep';
    advice.push(choice === 'keep'
      ? (p.steppingStone
        ? `Keep going, and try skipping ${p.steppingStone.name} at ${p.steppingMeal} too.`
        : `Keep going as you are.${p.second ? ` If it feels easy, you could add ${p.second.name}.` : ''}`)
      : 'Try a smaller step for another two weeks.');
  }
  if (day === 66 && r.c2) {
    advice.push(r.c2 <= 2 && cmp.targetDown
      ? `This seems to have stuck.${p.second ? ` If you want a next step, ${p.second.name} is next on your list.` : ''}`
      : 'It’s not automatic yet, which is normal. Habits can take a few months, and sticking with the same meal and the same swap helps.');
  }

  return h('div', { class: 'card' },
    h('p', { class: 'muted' }, `Day ${day} check-in · ${niceDate(r.date)}`),
    advice.map((x) => h('p', {}, x)),
    h('div', { class: 'scroll' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Product'), h('th', { class: 'num' }, 'At start'), h('th', { class: 'num' }, 'Now'))),
      h('tbody', {}, cmp.rows.filter((x) => x.before || x.now).map((x) => h('tr', { class: x.id === t.id ? 'target' : '' },
        h('td', {}, byId[x.id].label),
        h('td', { class: 'num' }, x.before != null ? FREQ[x.before].label : '–'),
        h('td', { class: `num${cmp.increases.includes(x) ? ' warn' : ''}` }, x.now != null ? FREQ[x.now].label : '–')))))));
}

/* ---------- "Not for me right now" ---------- */

// One plan at a time. The first "not for me" offers one alternative picked by the reason;
// the next shows a menu of the top 3 foods in both styles. Every reason and pick is logged
// (in this browser only, like everything else).
function resetChoice() {
  state.override = null; state.rejects = 0; state.menu = false; state.rejectOpen = false; state.rejectReason = null; state.altShown = false;
}

function logChoice(entry) {
  (state.choiceLog ??= []).push({ at: new Date().toISOString(), ...entry });
}

function usePlan(a, ov, via) {
  state.override = ov; state.ifThen = null;
  const p = buildPlan(a, ov);
  logChoice({ type: 'pick', via, dose: p.dose, style: p.style, target: p.target.id });
}

function notForMe(a, p) {
  if (state.menu) {
    return h('div', {},
      h('p', { class: 'big', style: 'margin-top:0' }, 'Pick the change you’d like to try'),
      h('p', { class: 'muted' }, 'Each one is for two weeks.'),
      menuOptions(a).map(({ food, choices }) => h('div', { style: 'margin:0.75rem 0' },
        h('p', { class: 'muted', style: 'margin:0 0 0.25rem' }, food.label),
        h('div', { class: 'actions', style: 'margin-top:0' },
          choices.map(({ ov, plan }) => h('button', {
            class: 'secondary',
            onclick: () => { usePlan(a, ov, 'menu'); state.menu = false; state.rejectOpen = false; save(); render(); },
          }, cap(plan.dose)))))));
  }
  if (!state.rejectOpen) {
    return h('p', { style: 'margin-top:1rem' },
      state.altShown && h('span', { class: 'muted' }, 'How about this instead? '),
      h('button', { class: 'linkbtn', onclick: () => { state.rejectOpen = true; state.rejectReason = null; save(); render(); } }, 'Not for me right now'));
  }
  return h('div', { style: 'margin-top:1rem' },
    h('p', {}, h('strong', {}, 'What’s the main reason?')),
    radios('reject', REJECT_REASONS, state.rejectReason, (v) => { state.rejectReason = v; }),
    h('div', { class: 'actions', style: 'margin-top:0.75rem' },
      h('button', {
        disabled: !state.rejectReason,
        onclick: () => {
          const reason = state.rejectReason;
          logChoice({ type: 'reject', reason, dose: p.dose, style: p.style, target: p.target.id });
          state.rejects = (state.rejects || 0) + 1;
          state.rejectOpen = false;
          const alt = state.rejects === 1 ? alternativeFor(a, state.override || {}, reason) : null;
          if (alt) { usePlan(a, alt, `alternative:${reason}`); state.altShown = true; } else { state.menu = true; state.altShown = false; }
          save(); render();
        },
      }, 'Show me another option'),
      h('button', { class: 'linkbtn', onclick: () => { state.rejectOpen = false; save(); render(); } }, 'Cancel')));
}

// Turns [label](https://…) in plan text into links that open in a new tab.
function withLinks(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g)) {
    out.push(text.slice(last, m.index), h('a', { href: m[2], target: '_blank', rel: 'noopener' }, m[1]));
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

// "a, b and c" with nodes.
function joinNodes(xs) {
  return xs.flatMap((x, i) => (i === 0 ? [x] : [i === xs.length - 1 ? ' and ' : ', ', x]));
}

function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }

function resultActions() {
  return h('div', { class: 'actions', style: 'margin-top:2.5rem' },
    state.view !== 'results' && state.plannedAt && h('button', { class: 'secondary', onclick: () => go('results') }, 'Back to my plan'),
    h('button', { class: 'secondary', onclick: () => go('step', 0) }, 'Edit my answers'),
    h('button', { class: 'secondary', onclick: startOver }, 'Start over'));
}

function startOver() {
  if (!confirm('Clear your answers and start again?')) return;
  state = blank();
  save();
  history.replaceState(null, '', location.pathname);
  go('step', 0);
}

/* ---------- dates & calendar ---------- */

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(iso, n) {
  const d = parseISO(iso || todayISO()); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 864e5); }
function niceDate(iso) { return parseISO(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); }
function fmt(x) { return Number.isInteger(x) ? String(x) : x.toFixed(1); }

function downloadICS(p) {
  const start = state.startDate || todayISO();
  const url = location.origin + location.pathname;
  const compact = (iso) => iso.replaceAll('-', '');
  const esc = (s) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2)}@plantnight`;
  const ifThen = state.ifThen || p.ifThen;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Plantnight//EN', 'CALSCALE:GREGORIAN'];
  lines.push('BEGIN:VEVENT', `UID:${uid()}`, `DTSTAMP:${stamp}`,
    `DTSTART:${compact(start)}T190000`, `DURATION:PT5M`, `RRULE:FREQ=DAILY;COUNT=${p.days}`,
    `SUMMARY:${esc(`Plantnight: ${p.daily.question.charAt(0).toLowerCase()}${p.daily.question.slice(1)}`)}`,
    `DESCRIPTION:${esc(`10-second daily check. If ${ifThen.if}, then ${ifThen.then}.\n${url}?checkin=daily`)}`,
    'END:VEVENT');
  for (const d of p.checkins) {
    lines.push('BEGIN:VEVENT', `UID:${uid()}`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(addDays(start, d))}`, `DTEND;VALUE=DATE:${compact(addDays(start, d + 1))}`,
      `SUMMARY:${esc(`Plantnight: day ${d} check-in`)}`,
      `DESCRIPTION:${esc(`See how your change is going: ${url}?checkin=${d}`)}`,
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const link = h('a', { href: URL.createObjectURL(blob), download: 'plantnight-reminders.ics' });
  document.body.append(link); link.click(); link.remove();
}

/* ---------- boot ---------- */

const ciParam = new URLSearchParams(location.search).get('checkin');
if (ciParam != null && state.plannedAt) {
  state.view = 'checkin';
  if ([7, 14, 30, 66].includes(Number(ciParam))) state.ciDay = Number(ciParam);
}
if (state.view === 'step' || !VIEWS[state.view]) state.view = state.plannedAt ? state.view : 'intro';
render();
