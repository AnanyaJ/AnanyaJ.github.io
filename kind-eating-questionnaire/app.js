import {
  FREQ, PRODUCTS, byId, MEALS, PLACES, REASONS, BARRIERS, STAGES, PLANT_FOODS, HOW_OFTEN,
  buildPlan, recipeFor, suggestIfThen, topBarrier, listJoin, REJECT_REASONS, alternativeFor, menuOptions,
  CUT_LEVELS, MEAL_LEVELS, HIDDEN, offerDue, habitWeek, askEaseFromWeek, nextChange, nextCandidates, reaskFoods, progress,
} from './score.js?v=2026-12-01p'; // keep in step with the ?v= in index.html (and eatingout.js)
import { buildAIPrompt } from './aiprompt.js?v=2026-12-01p';
import { backupData, encodeBackup, decodeBackup, checkBackup, restoreLink, codeFromHash } from './backup.js?v=2026-12-01p';
import { showEatingOut, cafeteriaEater, levelFor, pickChains, nearestByChain, cuisineTips, CUISINES } from './eatingout.js?v=2026-12-01p';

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

let flash = null; // a one-time message shown at the top, e.g. after restoring

function render() {
  const focusId = document.activeElement?.id;
  const notice = flash && h('div', { class: 'card headline', role: 'status' }, h('p', { style: 'margin:0' }, flash));
  flash = null;
  view.replaceChildren(...[notice, VIEWS[state.view]()].flat(Infinity).filter((x) => x != null && x !== false));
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
      h('p', { class: 'muted' }, 'Saved your progress before? Open your progress link, or ', restoreFilePicker('restore from a backup file'), '.'),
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

      eatingOut(a),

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

      yourChanges(a),

      h('h2', {}, 'Making it last'),
      h('p', {}, 'Two weeks won’t make a habit on its own, so there’s a short check-in every week. If you slip, just carry on at the next meal.'),
      h('div', { class: 'ifthen', style: 'grid-template-columns: 7rem 12rem' },
        h('label', { for: 'start' }, 'Start date'),
        h('input', { id: 'start', type: 'date', value: state.startDate || todayISO(), onchange: (e) => { state.startDate = e.target.value; save(); render(); } })),
      h('p', { class: 'muted' }, `First check-in: ${niceDate(addDays(state.startDate || todayISO(), 7))}, then every week after.`),
      h('div', { class: 'actions' },
        h('button', { onclick: () => downloadICS(p) }, 'Add weekly check-ins to my calendar'),
        h('button', { class: 'secondary', onclick: () => go('checkin') }, 'Check in')),

      aiHelp(a, p),
      keepProgress(),
      resultActions(),
    ];
  },

  checkin() {
    const a = A();
    const first = buildPlan(a, state.override || {});
    if (!first.target) return [h('p', {}, 'There is no plan to check in on yet.'), resultActions()];
    state.weekly ??= [];
    const changes = changesList(a);
    const n = state.weekly.length + 1;
    const draft = (state.ciDraft ??= { changes: {} });
    draft.changes ??= {};
    const targets = new Set(changes.map((c) => planFor(a, c)?.target?.id).filter(Boolean));
    const others = PRODUCTS.filter((x) => !targets.has(x.id)).sort((x, y) => y.weight - x.weight);
    const easeDue = changes.filter((c) => weekOf(c.id) >= askEaseFromWeek); // habits too: offers need every change's ease
    const shown = state.shownResult != null ? state.weekly[state.shownResult] : null;
    const set = (cid, k, v) => { draft.changes[cid] = { ...(draft.changes[cid] || {}), [k]: v }; };

    if (shown) {
      return [
        h('h2', { style: 'margin-top:0' }, `Week ${state.shownResult + 1} check-in`),
        checkinResult(state.shownResult, a, changes),
        nextChangePanel(a, changes),
        h('p', { class: 'muted' }, 'Your progress has changed. Save a fresh link so you don’t lose this week: ', h('button', { class: 'linkbtn', onclick: copyLink }, 'copy my progress link'), '.'),
        h('div', { class: 'actions' }, h('button', { class: 'secondary', onclick: () => { state.shownResult = null; go('results'); } }, 'Back to my plan')),
      ];
    }

    return [
      h('h2', { style: 'margin-top:0' }, `Week ${n} check-in`),
      h('p', { class: 'muted' }, 'A few quick questions about the past week.'),

      changes.length === 1
        ? q('', 'How well did you stick to your plan this past week?', `Your plan: ${changeLabel(a, changes[0])}.`,
          radios('ci-stick-c1', STICK, draft.changes.c1?.stick, (v) => set('c1', 'stick', v), { stack: true }))
        : q('', 'How well did each change go this past week?', null,
          grid(changes.map((c) => [c.id, cap(changeLabel(a, c))]), STICK, (id) => draft.changes[id]?.stick, (id, v) => set(id, 'stick', v), 'ci-stick')),

      q('', 'Have you been eating more of any of these since you started?', 'Tick any, or “No”.',
        checks('ci-more', [...others.map((o) => [o.id, o.label]), ['none', 'No']], draft.more, (v) => {
          draft.more = v.includes('none') && !(draft.more || []).includes('none') ? ['none'] : v.filter((x) => x !== 'none');
        })),

      weekOf('c1') === 1 && q('', 'What has been hardest so far?', null,
        radios('ci-hard', [...BARRIERS, ['nothing', 'Nothing really']], draft.hard, (v) => { draft.hard = v; })),

      weekOf('c1') === 2 && q('', 'Does this feel like something you could keep doing?', null,
        radios('ci-sustain', [['yes', 'Yes'], ['tweaks', 'With a few tweaks'], ['no', 'Not really']], draft.sustain, (v) => { draft.sustain = v; })),

      easeDue.length > 0 && q('', easeDue.length === 1 ? 'How easy is it to keep going?' : 'How easy is each change to keep going?', '1 = very easy, 5 = very hard.',
        grid(easeDue.map((c) => [c.id, cap(changeLabel(a, c))]), scale5, (id) => draft.changes[id]?.c2, (id, v) => set(id, 'c2', v), 'ci-ease')),

      h('div', { class: 'actions' },
        h('button', {
          onclick: () => {
            if (changes.some((c) => draft.changes[c.id]?.stick == null) || !(draft.more || []).length) { alert('Please answer the first two questions.'); return; }
            state.weekly.push({ date: todayISO(), changes: Object.fromEntries(changes.map((c) => [c.id, draft.changes[c.id]])), more: draft.more, hard: draft.hard, sustain: draft.sustain, changedSince: !!state.pendingEvent });
            state.pendingEvent = false;
            state.ciDraft = { changes: {} };
            state.shownResult = state.weekly.length - 1;
            state.nextFlow = null;
            save(); render(); window.scrollTo({ top: 0 });
          },
        }, 'See how it’s going')),
      resultActions(),
    ];
  },
};

// How well they stuck to the plan this past week, best first.
const STICK = [[4, 'All the way'], [3, 'Mostly'], [2, 'About half the time'], [1, 'A little'], [0, 'Not at all']];

/* ---------- changes over time ---------- */

// The first change is the plan from the questionnaire; later ones are added at weekly check-ins.
function changesList(a) {
  const first = buildPlan(a, state.override || {});
  return [{ id: 'c1', ov: state.override || {}, start: state.startDate || todayISO(), stepFor: first.steppingStone?.id || null }, ...(state.extra || [])];
}
const HIDDEN_TIPS = {
  baked: 'Plenty of bakeries and supermarkets sell vegan cakes and cookies, and flax eggs and plant milk work in most home baking.',
  butter: 'Olive oil or a plant-based butter works in almost everything.',
  gelatin: 'Gelatin turns up in gummy sweets, marshmallows and some desserts; look for versions made with agar or pectin.',
};
function planFor(a, c) { return c.ov?.hidden ? null : buildPlan(a, c.ov || {}); }
function changeLabel(a, c) {
  if (c.ov?.hidden) return `skip ${HIDDEN.find(([k]) => k === c.ov.hidden)[1]}`;
  return planFor(a, c).dose;
}
function entriesFor(cid) { return (state.weekly || []).filter((ci) => ci.changes?.[cid]).map((ci) => ci.changes[cid]); }
function weekOf(cid) { return entriesFor(cid).length + 1; }
function isHabit(cid) { return habitWeek(entriesFor(cid)) != null; }
function setChangeOv(cid, ov) {
  if (cid === 'c1') { state.override = ov; state.ifThen = null; } else state.extra = (state.extra || []).map((c) => (c.id === cid ? { ...c, ov } : c));
  state.pendingEvent = true;
}
function smallerOv(a, c) {
  const p = planFor(a, c);
  if (!p) return null;
  const levels = p.style === 'meal' ? MEAL_LEVELS : CUT_LEVELS;
  const i = levels.indexOf(p.level);
  return i > 0 ? { style: p.style, targetId: p.target.id, level: levels[i - 1] } : null;
}

function yourChanges(a) {
  const changes = changesList(a);
  if (changes.length === 1 && !(state.weekly || []).length) return null;
  const prog = progress(a, changes);
  return h('div', {},
    h('h2', {}, 'Your changes'),
    h('ul', { class: 'plain' }, changes.map((c) => h('li', {},
      cap(changeLabel(a, c)),
      h('span', { class: 'muted' }, ` · since ${niceDate(c.start)}${isHabit(c.id) ? ' · now a habit' : ''}`)))),
    h('p', { class: 'muted' }, `${prog.done} of ${prog.total} foods are now fully plant-based for you.`));
}

function checkinResult(i, a, changes) {
  const r = state.weekly[i];
  const first = buildPlan(a, state.override || {});
  const advice = [];
  for (const c of changes) {
    const e = r.changes?.[c.id];
    if (!e) continue;
    const name = changes.length > 1 ? `${cap(changeLabel(a, c))}: ` : '';
    if (e.stick >= 3) advice.push(cap(`${name}${e.stick === 4 ? 'you stuck with it all the way this week.' : 'you mostly stuck with it this week.'}`));
    else {
      const smaller = smallerOv(a, c);
      advice.push(h('span', {}, cap(`${name}${e.stick === 2 ? 'about halfway there, which still counts.' : 'it hasn’t really happened yet, and that’s common.'} `),
        smaller ? [`A smaller step might help: ${buildPlan(a, smaller).dose}. `,
          i === state.weekly.length - 1 && h('button', { class: 'secondary', onclick: () => { setChangeOv(c.id, smaller); logChoice({ type: 'smaller', change: c.id, dose: buildPlan(a, smaller).dose }); save(); render(); } }, 'Switch to it')] : null));
    }
    if (e.c2 != null && e.c2 >= 4 && e.stick >= 3) advice.push(`${changes.length > 1 ? cap(changeLabel(a, c)) : 'It'} still feels hard, so there’s no rush to add anything new. Give it a few more weeks.`);
    const hw = habitWeek(entriesFor(c.id));
    if (hw != null && hw === entriesFor(c.id).indexOf(e) + 1) advice.push(`${cap(changeLabel(a, c))} is now a habit.`);
  }
  if (r.sustain === 'no') {
    const c1 = changes[0], smaller = smallerOv(a, c1);
    advice.push(h('span', {}, 'Thanks for being honest. A change only helps if you can keep it up, so it’s worth making it smaller. ',
      smaller ? [`How about: ${buildPlan(a, smaller).dose}? `, i === state.weekly.length - 1 && h('button', { class: 'secondary', onclick: () => { setChangeOv(c1.id, smaller); logChoice({ type: 'smaller', change: c1.id, dose: buildPlan(a, smaller).dose, why: 'not sustainable' }); save(); render(); } }, 'Switch to it')]
        : 'You can also pick a different change from your plan page with “Not for me right now”.'));
  } else if (r.sustain === 'tweaks') {
    advice.push(h('span', {}, 'Small tweaks often make the difference. Your if-then line and the tips on your plan page are a good place to start. ',
      h('button', { class: 'secondary', onclick: () => { state.shownResult = null; go('results'); } }, 'Open my plan')));
  }
  const more = (r.more || []).filter((x) => x !== 'none').map((id) => byId[id]);
  if (more.length) advice.push(`You’re eating more ${listJoin(more.map((x) => x.name))} than before. Try to fill the gap with plant foods rather than other animal products.`);
  else if (first.steppingStone && entriesFor('c1').length <= 2) advice.push('And you’re not eating more chicken, eggs or fish to make up for it.');
  if (r.hard && r.hard !== 'nothing') {
    const ifThen = suggestIfThen(first.target, first.replacement, r.hard, null, a.a4);
    advice.push(h('span', {}, `A new plan for the hard part: “If ${ifThen.if}, then ${ifThen.then}.” `,
      h('button', { class: 'secondary', onclick: () => { state.ifThen = ifThen; save(); state.shownResult = null; go('results'); } }, 'Use this')));
  }
  return h('div', { class: 'card' },
    h('p', { class: 'muted' }, niceDate(r.date)),
    advice.map((x) => h('p', {}, x)));
}

/* ---------- next changes ---------- */

// Offered at a weekly check-in after two on-track weeks; the person sets the pace.
function nextChangePanel(a, changes) {
  const i = state.shownResult;
  const r = state.weekly[i];
  const happy = state.weekly.slice(0, i + 1).some((c) => c.offer === 'happy');
  const flow = state.nextFlow;
  if (!flow) {
    if (r.offer == null && offerDue(state.weekly, i)) {
      const answer = (v) => { r.offer = v; if (v === 'yes') state.nextFlow = { stage: 'ease', c2new: {} }; logChoice({ type: 'offer', answer: v }); save(); render(); };
      return h('div', { class: 'card headline' },
        h('p', { class: 'big', style: 'margin-top:0' }, 'You’ve stuck with this for two weeks. Ready to add another change?'),
        h('div', { class: 'actions', style: 'margin-top:0.5rem' },
          h('button', { onclick: () => answer('yes') }, 'Yes'),
          h('button', { class: 'secondary', onclick: () => answer('notyet') }, 'Not yet'),
          h('button', { class: 'secondary', onclick: () => answer('happy') }, 'I’m happy where I am')));
    }
    if (happy) return h('p', {}, h('button', { class: 'linkbtn', onclick: () => { state.nextFlow = { stage: 'ease', c2new: {} }; save(); render(); } }, 'Add a change'));
    return null;
  }

  if (flow.stage === 'ease') {
    const foods = reaskFoods(a, changes);
    if (!foods.length) { flow.stage = 'show'; return nextChangePanel(a, changes); }
    return h('div', { class: 'card' },
      q('', 'How hard would it be to skip each of these for two weeks now?', '1 = very easy, 5 = very hard. Things often feel easier after a success.',
        grid(foods.map((f) => [f.id, f.label]), scale5, (id) => flow.c2new[id], (id, v) => { flow.c2new[id] = v; }, 'nx-c2')),
      h('div', { class: 'actions' },
        h('button', { onclick: () => { if (foods.some((f) => flow.c2new[f.id] == null)) { alert('Rate each one.'); return; } flow.stage = 'show'; save(); render(); } }, 'Show me the next change')));
  }

  if (flow.stage === 'menu') {
    const options = nextCandidates(a, changes, flow.c2new).filter((x, k, xs) => xs.findIndex((y) => y.food.id === x.food.id) === k).slice(0, 3);
    return h('div', { class: 'card headline' },
      h('p', { class: 'big', style: 'margin-top:0' }, 'Pick the change you’d like to try'),
      options.map(({ food }) => h('div', { style: 'margin:0.75rem 0' },
        h('p', { class: 'muted', style: 'margin:0 0 0.25rem' }, food.label),
        h('div', { class: 'actions', style: 'margin-top:0' },
          ['one', 'meal'].map((style) => {
            const c2 = flow.c2new[food.id] ?? a.c2?.[food.id];
            const ov = { style, targetId: food.id, level: style === 'meal' ? 'daily' : (c2 && c2 <= 2 ? 'full' : 'mealtype') };
            return h('button', { class: 'secondary', onclick: () => startChange(a, changes, { ov }, 'menu') }, cap(buildPlan(a, ov).dose));
          })))));
  }

  // stage 'show'
  const cand = flow.cand || nextChange(a, changes, flow.c2new);
  if (!cand) {
    return h('div', { class: 'card headline' }, h('p', { class: 'big', style: 'margin-top:0' }, 'There’s nothing left to change. Everything on the list is plant-based for you now.'));
  }
  flow.cand = cand;
  const hidden = cand.ov.hidden;
  const p = hidden ? null : buildPlan(a, cand.ov);
  const rejectBox = flow.rejectOpen && h('div', { style: 'margin-top:1rem' },
    h('p', {}, h('strong', {}, 'What’s the main reason?')),
    radios('nx-reject', REJECT_REASONS, flow.reason, (v) => { flow.reason = v; }),
    h('div', { class: 'actions', style: 'margin-top:0.75rem' },
      h('button', {
        disabled: !flow.reason,
        onclick: () => {
          logChoice({ type: 'reject-next', reason: flow.reason, dose: hidden ? hidden : p.dose });
          flow.rejects = (flow.rejects || 0) + 1; flow.rejectOpen = false;
          const alt = flow.rejects === 1 && !hidden ? nextAlternative(a, changes, flow, cand, flow.reason) : null;
          if (alt) { flow.cand = alt; flow.altShown = true; } else flow.stage = 'menu';
          save(); render();
        },
      }, 'Show me another option'),
      h('button', { class: 'linkbtn', onclick: () => { flow.rejectOpen = false; save(); render(); } }, 'Cancel')));
  return h('div', { class: 'card headline' },
    h('p', { class: 'muted' }, cand.stepUp ? 'Your next step' : 'Your next change'),
    h('p', { class: 'big' }, `For the next 14 days, ${hidden ? changeLabel(a, cand) : p.dose}.`),
    hidden ? h('p', {}, HIDDEN_TIPS[hidden]) : h('p', {}, 'Have whatever you like in its place. A few ideas: ', joinNodes(p.options.map((o) => (recipeFor(o, a.a6) ? h('a', { href: recipeFor(o, a.a6), target: '_blank', rel: 'noopener' }, o) : o))), '.'),
    cand.stepUp && h('p', { class: 'muted' }, 'This builds on a change you’re already making.'),
    h('div', { class: 'actions' },
      h('button', { onclick: () => startChange(a, changes, cand, flow.altShown ? 'alternative' : 'offer') }, 'Start this change')),
    !flow.rejectOpen && h('p', { style: 'margin-top:1rem' },
      flow.altShown && h('span', { class: 'muted' }, 'How about this instead? '),
      h('button', { class: 'linkbtn', onclick: () => { flow.rejectOpen = true; flow.reason = null; save(); render(); } }, 'Not for me right now')),
    rejectBox);
}

// One alternative for a next change, picked by the reason (as for the first plan).
function nextAlternative(a, changes, flow, cand, reason) {
  const p = buildPlan(a, cand.ov);
  if (reason === 'routine') {
    const style = p.style === 'meal' ? 'one' : 'meal';
    const c2 = flow.c2new[p.target.id] ?? a.c2?.[p.target.id];
    return { ov: { style, targetId: p.target.id, level: style === 'meal' ? 'daily' : (c2 && c2 <= 2 ? 'full' : 'mealtype') } };
  }
  if (reason === 'hard') {
    const levels = p.style === 'meal' ? MEAL_LEVELS : CUT_LEVELS;
    const k = levels.indexOf(p.level);
    if (k > 0) return { ...cand, ov: { ...cand.ov, level: levels[k - 1] } };
  }
  const other = nextCandidates(a, changes, flow.c2new).find((x) => x.food.id !== p.target.id);
  return other || null;
}

function startChange(a, changes, cand, via) {
  const top = nextChange(a, changes, state.nextFlow?.c2new || {});
  if (cand.changeId) setChangeOv(cand.changeId, cand.ov);
  else {
    const id = `c${(state.extra || []).length + 2}`;
    const stepFor = top && !top.ov.hidden && !cand.ov.hidden && top.ov.targetId !== cand.ov.targetId ? top.ov.targetId : null;
    state.extra = [...(state.extra || []), { id, ov: cand.ov, start: todayISO(), stepFor }];
    state.pendingEvent = true;
  }
  logChoice({ type: 'next', via, ov: cand.ov });
  state.nextFlow = null; state.shownResult = null;
  save(); go('results');
}

/* ---------- copy a prompt for an AI assistant ---------- */

let aiMsg = null;
function aiPromptText(a, p) {
  const changes = changesList(a);
  return buildAIPrompt(a, {
    changes: changes.map((c) => ({ label: changeLabel(a, c), since: niceDate(c.start), habit: isHabit(c.id) })),
    ifThen: state.ifThen || p.ifThen,
    checkins: (state.weekly || []).map((ci) => ({
      date: niceDate(ci.date),
      items: changes.filter((c) => ci.changes?.[c.id]).map((c) => ({ label: changeLabel(a, c), stick: ci.changes[c.id].stick })),
      more: (ci.more || []).filter((x) => x !== 'none').map((id) => byId[id]?.name).filter(Boolean),
    })),
  });
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
function aiHelp(a, p) {
  const text = () => document.getElementById('ai-prompt')?.value ?? aiPromptText(a, p);
  return h('div', {},
    h('h2', {}, 'Get help from an AI assistant'),
    h('p', {}, 'Copy a summary of your plan and answers to paste into an AI assistant you already use, such as Claude or ChatGPT. It’s a good starting point for a grocery list, meal ideas or help with a tricky moment.'),
    h('div', { class: 'actions' },
      h('button', { onclick: async () => { const ok = await copyText(text()); aiMsg = ok ? 'Copied. Paste it into a new chat with your assistant.' : 'Your browser didn’t allow copying. Select the text below and copy it.'; if (!ok) state.aiOpen = true; save(); render(); } }, 'Copy prompt'),
      h('button', { class: 'linkbtn', onclick: () => { state.aiOpen = !state.aiOpen; save(); render(); } }, state.aiOpen ? 'Hide it' : 'See and edit it first')),
    aiMsg && h('p', { role: 'status' }, aiMsg),
    state.aiOpen && h('textarea', { id: 'ai-prompt', value: aiPromptText(a, p), style: 'min-height:16rem; margin-top:0.75rem; font-size:0.8125rem' }),
    h('p', { class: 'muted' }, 'It includes your answers and check-ins (not your ZIP code). Nothing is sent anywhere until you paste it, and then it’s covered by that assistant’s own terms.'));
}

/* ---------- keep your progress (no account) ---------- */

// Everything lives in this browser. A progress link carries it after "#restore=", which browsers
// never send to a server, so the link works like a backup only the person holds.
async function progressLink() {
  const data = backupData(state);
  state.lastBackup = data.savedAt; save();
  return restoreLink(location.origin + location.pathname, await encodeBackup(data));
}
let keepMsg = null; // shown next to the progress buttons after copying
async function copyLink() {
  const link = await progressLink();
  try { await navigator.clipboard.writeText(link); keepMsg = 'Copied. Keep it somewhere safe, like a note or an email to yourself.'; state.showLink = null; }
  catch { state.showLink = link; keepMsg = 'Copy the link below and keep it somewhere safe.'; }
  render();
}
async function emailLink() {
  const link = await progressLink();
  location.href = `mailto:?subject=${encodeURIComponent('My Plantnight progress')}&body=${encodeURIComponent(`Open this link to pick up where I left off:\n\n${link}`)}`;
}
function downloadBackup() {
  const data = backupData(state);
  state.lastBackup = data.savedAt; save();
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const link = h('a', { href: URL.createObjectURL(blob), download: `plantnight-backup-${todayISO()}.json` });
  document.body.append(link); link.click(); link.remove();
  render();
}
function applyBackup(data) {
  const when = niceDate(data.savedAt.slice(0, 10));
  if (state.plannedAt && state.lastBackup !== data.savedAt && !confirm(`Replace the progress on this device with your saved progress from ${when}?`)) return false;
  const { v, savedAt, ...rest } = data;
  state = { ...blank(), ...rest, lastBackup: savedAt, view: rest.plannedAt ? 'results' : 'intro' };
  save();
  flash = `Welcome back. Your progress from ${when} is restored.`;
  return true;
}
function restoreFilePicker(label) {
  const input = h('input', {
    type: 'file', accept: '.json,application/json', style: 'display:none',
    onchange: async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try { if (applyBackup(checkBackup(JSON.parse(await file.text())))) { history.replaceState(null, '', location.pathname); } }
      catch { flash = 'That file isn’t a Plantnight backup this page can read.'; }
      render();
    },
  });
  return h('span', {}, input, h('button', { class: 'linkbtn', onclick: () => input.click() }, label));
}
function keepProgress() {
  return h('div', {},
    h('h2', {}, 'Keep your progress'),
    h('p', {}, 'Your answers and check-ins are saved in this browser only. To keep them if you switch devices or clear your browser, save a progress link. Opening it anywhere brings everything back.'),
    h('div', { class: 'actions' },
      h('button', { onclick: copyLink }, 'Copy my progress link'),
      h('button', { class: 'secondary', onclick: emailLink }, 'Email it to myself'),
      h('button', { class: 'secondary', onclick: downloadBackup }, 'Download a backup file')),
    keepMsg && h('p', { role: 'status' }, keepMsg),
    state.showLink && h('input', { id: 'progress-link', type: 'text', readonly: true, value: state.showLink, onfocus: (e) => e.target.select(), style: 'margin-top:0.75rem' }),
    h('p', { class: 'muted' },
      state.lastBackup ? `Last saved ${niceDate(state.lastBackup.slice(0, 10))}. Save again after a check-in so the link stays up to date. ` : 'Save again after each check-in so the link stays up to date. ',
      'The link holds your answers, so keep it private. Or ', restoreFilePicker('restore from a backup file'), '.'));
}

/* ---------- eating out near you ---------- */

// Location data ships with the page (data/, built monthly from All the Places and the Census):
// the ZIP is only used to read the site's own files and never leaves the device.
let chainCounts = null;
const nearbyCache = {};
async function loadCounts() {
  if (chainCounts) return;
  try { chainCounts = await (await fetch('data/chain_counts.json')).json(); } catch { chainCounts = {}; }
  render();
}
async function loadNearby(zip) {
  if (nearbyCache[zip]) return;
  nearbyCache[zip] = { loading: true };
  try {
    const p = zip.slice(0, 3);
    const zips = await (await fetch(`data/zips/${p}.json`)).json();
    const pt = zips[zip];
    if (!pt) { nearbyCache[zip] = { error: 'We couldn’t find that ZIP code.' }; render(); return; }
    let places = {};
    try { places = await (await fetch(`data/places/${p}.json`)).json(); } catch { places = {}; }
    nearbyCache[zip] = { nearby: nearestByChain(pt, places) };
  } catch {
    nearbyCache[zip] = { error: 'We couldn’t find that ZIP code.' };
  }
  render();
}

function eatingOut(a) {
  if (!showEatingOut(a)) return null;
  const eo = (state.eo ??= { view: 'quick', zip: '', cuisine: null });
  const changes = changesList(a);
  const level = levelFor(a, changes);
  if (!chainCounts) loadCounts();
  const zipOk = /^\d{5}$/.test(eo.zip || '');
  if (zipOk && !nearbyCache[eo.zip]) loadNearby(eo.zip);
  const near = zipOk ? nearbyCache[eo.zip] : null;
  const nearby = near?.nearby || null;
  const picks = pickChains(eo.view, a, changes, nearby, chainCounts || {});
  const chainCard = ({ chain, miles, orders }) => h('div', { class: 'card' },
    h('p', { style: 'margin-top:0' }, h('strong', {}, chain.name), h('span', { class: 'muted' }, miles != null ? ` · ${miles < 0.1 ? 'under 0.1' : miles.toFixed(1)} mi` : '')),
    h('ul', { class: 'plain' }, orders.map((o) => h('li', {},
      h('strong', {}, o.name), o.ask !== 'as it comes' ? ` (${o.ask})` : '',
      o.matchesDish ? h('span', { class: 'muted' }, ' · like a dish you often have') : ''))),
    h('p', { class: 'muted', style: 'margin-bottom:0' }, 'Menus change, so check before ordering: ',
      h('a', { href: chain.guide, target: '_blank', rel: 'noopener' }, chain.guideLabel), '.'));

  const levelNote = level === 'plant' ? 'Every order here is fully plant-based.' : 'Every order here is vegetarian: no meat or fish.';
  return h('div', {},
    h('h2', {}, 'Eating out near you'),
    h('p', {}, `A few orders that fit your plan, so it works away from home too. ${levelNote}`),
    radios('eo-view', [['quick', 'Quick bite'], ['sitdown', 'Sit-down']], eo.view, (v) => { eo.view = v; }),
    h('div', { class: 'ifthen', style: 'grid-template-columns: 7rem 8rem; margin-top:0.75rem' },
      h('label', { for: 'eo-zip' }, 'ZIP code'),
      h('input', { id: 'eo-zip', type: 'text', inputmode: 'numeric', maxlength: 5, value: eo.zip || '', placeholder: 'optional',
        oninput: (e) => { eo.zip = e.target.value.replace(/\D/g, '').slice(0, 5); save(); if (eo.zip.length === 5 || !eo.zip) render(); } })),
    h('p', { class: 'muted', style: 'margin-top:0' }, near?.error || (zipOk ? 'Places within about 3 miles. Your ZIP stays on this device.' : 'Add a ZIP to see places near you. It stays on this device.')),
    near?.loading ? h('p', { class: 'muted' }, 'Looking nearby…') : [
      picks.map(chainCard),
      !picks.length && h('p', { class: 'muted' }, eo.view === 'sitdown'
        ? (zipOk ? 'None of the sit-down chains we’ve checked are within about 3 miles.' : 'Add a ZIP to see sit-down chains near you.')
        : (zipOk ? 'None of the chains we’ve checked are within about 3 miles.' : 'No chains to suggest right now.')),
    ],
    eo.view === 'sitdown' && h('div', {},
      h('h3', {}, 'What to order by cuisine'),
      radios('eo-cuisine', CUISINES.map((c) => [c.id, c.name]), eo.cuisine, (v) => { eo.cuisine = v; }),
      eo.cuisine && (() => { const t = cuisineTips(eo.cuisine, level); return h('div', { class: 'card' },
        h('p', { style: 'margin-top:0' }, h('strong', {}, 'Usually a good fit: '), listJoin(t.dishes.map((d) => d.charAt(0).toLowerCase() + d.slice(1))), '.'),
        t.ask.length > 0 && h('p', { style: 'margin-bottom:0' }, h('strong', {}, 'Worth asking about: '), listJoin(t.ask), '.')); })()),
    h('p', {}, 'For independent places, ', h('a', { href: 'https://www.happycow.net/', target: '_blank', rel: 'noopener' }, 'HappyCow'), ' lists vegan and vegetarian-friendly restaurants near you.'),
    cafeteriaEater(a) && h('p', {}, h('strong', {}, 'At the cafeteria: '), 'ask what the plant-based option is that day. If there isn’t one, then have the sides or bring lunch from home.'));
}

/* ---------- "Not for me right now" ---------- */

// One plan at a time. The first "not for me" offers one alternative picked by the reason;
// the next shows a menu of the top 3 foods in both styles. Every reason and pick is logged
// (in this browser only, like everything else).
function resetChoice() {
  state.nextFlow = null;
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
    `DTSTART;VALUE=DATE:${compact(addDays(start, 7))}`, `DTEND;VALUE=DATE:${compact(addDays(start, 8))}`, 'RRULE:FREQ=WEEKLY',
    `SUMMARY:${esc('Plantnight: weekly check-in')}`,
    `DESCRIPTION:${esc(`A few quick questions on how your change is going: ${url}?checkin\nYour plan for tricky moments: if ${ifThen.if}, then ${ifThen.then}.`)}`,
    'END:VEVENT');
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const link = h('a', { href: URL.createObjectURL(blob), download: 'plantnight-reminders.ics' });
  document.body.append(link); link.click(); link.remove();
}

/* ---------- boot ---------- */

const ciParam = new URLSearchParams(location.search).get('checkin');
if (ciParam != null && state.plannedAt) {
  state.view = 'checkin';
  state.shownResult = null;
}
if (state.view === 'step' || !VIEWS[state.view]) state.view = state.plannedAt ? state.view : 'intro';
// Restore from a progress link, on load or when one is pasted into a tab that's already open.
function restoreFromHash() {
  const code = codeFromHash(location.hash);
  if (!code) return false;
  decodeBackup(code)
    .then((data) => { applyBackup(data); })
    .catch(() => { flash = 'That progress link didn’t work. It may have been cut short when it was copied.'; })
    .finally(() => { history.replaceState(null, '', location.pathname + location.search); window.scrollTo({ top: 0 }); render(); });
  return true;
}
window.addEventListener('hashchange', restoreFromHash);
if (!restoreFromHash()) render();
