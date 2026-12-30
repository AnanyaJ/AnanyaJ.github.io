import {
  FREQ, PRODUCTS, byId, MEALS, PLACES, REASONS, BARRIERS, STAGES, PLANT_FOODS, HOW_OFTEN,
  buildPlan, recipeFor, suggestIfThen, topBarrier, listJoin, REJECT_REASONS, alternativeFor, menuOptions, rejectedDoses, MENU_LEVEL,
  CUT_LEVELS, MEAL_LEVELS, HIDDEN, offerDue, habitWeek, askEaseFromWeek, nextChange, nextCandidates, reaskFoods, progress,
  changesList as sharedChangesList, planFor, changeLabel, entriesFor as sharedEntriesFor, isHabit as sharedIsHabit,
  setChangeOv as sharedSetChangeOv, smallerOv, nextAlternative as sharedNextAlternative, startChange as sharedStartChange, checkinFeedback,
  topFoods, likeOptions, b12Note, planFoods, DISH_OPTIONS,
} from './score.js?v=2026-12-30t'; // keep in step with the ?v= in index.html (and aiprompt.js)
import { buildAIPrompt } from './aiprompt.js?v=2026-12-30t';
import { backupData, encodeBackup, decodeBackup, checkBackup, restoreLink, codeFromHash, NewerVersionError } from './backup.js?v=2026-12-30t';
const NEWER = 'That was saved by a newer version of Sprig. Reload this page to get the latest version, then try again.';

/* ---------- state ---------- */

const KEY = 'platecheck.v1'; // from the old name; kept so saved answers survive the rename
const blank = () => ({ answers: { a1: {}, a2: {}, a3: {}, where: {}, dishes: {}, a6: {}, b1: {}, c1: {}, c2: {} }, step: 0, view: 'intro', log: {}, checkins: {}, version: 'short' });

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    // Saved before the quick version existed: one already under way stays on the full version.
    if (s && s.answers) return { ...blank(), version: s.plannedAt || s.step > 0 ? 'full' : 'short', ...s };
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
  view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter');
  clearTimeout(go.t); go.t = setTimeout(() => view.classList.remove('enter'), 400);
  window.scrollTo({ top: document.getElementById('view').offsetTop - 24 });
  if (v === 'step') focusAnswer(view);
}

// Keyboard use: on a new part, focus goes to the first question's answer (its picked one if any),
// so arrow keys can choose right away. Text boxes are skipped, so phones don't pop up a keyboard.
function focusAnswer(root) {
  const first = root.querySelector('.q');
  const el = first && (first.querySelector('input:checked') || first.querySelector('input[type=radio], input[type=checkbox]'));
  el?.focus({ preventScroll: true });
}
// Keyboard helpers for a form root (used by the page and the connector view).
// - Clicking an answer focuses it, so Space and the arrow keys carry on from there (Safari and
//   label clicks otherwise leave focus behind).
// - Tab and Shift+Tab move between questions here rather than leaving it to the browser, so it
//   also works in Safari, which skips answers on Tab by default. A group of radios is one stop.
function stops(root) {
  const seen = new Set(), out = [];
  for (const el of root.querySelectorAll('input, textarea, select, button')) {
    if (el.disabled || el.type === 'hidden' || !(el.offsetWidth || el.offsetHeight || el.getClientRects().length)) continue;
    if (el.type === 'radio') {
      if (seen.has(el.name)) continue; seen.add(el.name);
      const group = [...root.querySelectorAll('input[type=radio]')].filter((r) => r.name === el.name);
      out.push(group.find((r) => r.checked) || group[0]);
    } else out.push(el);
  }
  return out;
}
function keyboardHelpers(root) {
  root.addEventListener('click', (e) => {
    const label = e.target.closest && e.target.closest('label');
    const input = label && (label.control || label.querySelector('input'));
    if (input && (input.type === 'radio' || input.type === 'checkbox') && document.activeElement !== input) input.focus({ preventScroll: true });
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    const list = stops(root);
    const cur = e.target.type === 'radio' ? list.find((x) => x.type === 'radio' && x.name === e.target.name) : e.target;
    const i = list.indexOf(cur);
    if (i < 0) return;
    const next = list[i + (e.shiftKey ? -1 : 1)];
    if (!next) return; // leave the form the browser's way
    e.preventDefault();
    next.focus();
  });
}
keyboardHelpers(view);

// Enter goes to the next part from anywhere in the form, except in a text box or on another button.
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
  if (state.view !== 'step' || e.target.closest?.('textarea, button, a, select')) return;
  const btn = document.getElementById('next-btn');
  if (btn) { e.preventDefault(); btn.click(); }
});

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

const FULL_STEPS = [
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
        ...howQuestions(a, 'A3'),
        q('A4', 'Who decides what is cooked at home?', null,
          radios('a4', [['me', 'Me'], ['shared', 'Shared'], ['other', 'Someone else']], a.a4, (v) => { a.a4 = v; })),
        q('A5', 'Name the 3 dishes with animal products you eat most often.', 'Separate them with commas.',
          textBox('a5', a.a5, (v) => { a.a5 = v; }, { multiline: false, placeholder: 'e.g. chicken stir-fry, omelette, tuna sandwich' })),
        q('A6', 'How do you feel about these plant-based foods?', 'Skip any you haven’t tried. We’ll never suggest anything marked “Not for me”, and we’ll put what you like first.',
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
    intro: 'What you might find challenging.',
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
        q('C3', 'What might you find challenging about eating fewer animal products?', 'Tick all that apply.',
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

// The quick version: the same core questions as the connector's short version, about two minutes.
// Its answers go straight into the full version's fields, so switching either way keeps them.
const topN = (n) => topFoods(A().a1, n).map((id) => byId[id]);
const SHORT_REASONS = REASONS.map(([v, l]) => [v, v === 'animals' ? 'How farm animals are treated' : l]);
// "How do you usually have it?": where and in what, for the two foods most likely to be in the
// plan (planFoods), one card each. The plan's ideas and tips build on the answers.
function howQuestions(a, code) {
  a.where ||= {}; a.dishes ||= {};
  return planFoods(a).map((id, i) => {
    const p = byId[id];
    const name = p.id === 'eggs' ? 'eggs' : p.name;
    const f = q(code && i === 0 ? code : null, `How do you usually have ${name}?`, 'Tick any.', [
      h('p', { class: 'sublabel' }, 'Where'),
      checks(`where-${id}`, PLACES, a.where[id], (v) => { a.where[id] = v; }),
      h('p', { class: 'sublabel' }, p.id === 'milk' || p.id === 'eggs' ? 'How' : 'In what'),
      checks(`dishes-${id}`, DISH_OPTIONS[id], a.dishes[id], (v) => { a.dishes[id] = v; }),
    ]);
    return f;
  });
}
// Likes and dislikes over the same few plant foods; ones shown but picked in neither count as "Not sure".
function likesQuestion(a, which) {
  const opts = likeOptions(a.a1);
  if (!opts.length) return null;
  const options = opts.map((id) => [id, PLANT_FOODS.find(([k]) => k === id)[1]]);
  const want = which === 'like' ? 'like' : 'dislike';
  return checks(`short-${which}`, options, opts.filter((id) => a.a6[id] === want), (picked) => {
    for (const id of opts) {
      if (picked.includes(id)) a.a6[id] = want;
      else if (a.a6[id] === want || a.a6[id] == null) a.a6[id] = 'unsure';
    }
  });
}
// Like q(), without the question code in the label (the quick version doesn't number its questions).
const sq = (code, prompt, hint, body, error) => { const f = q(code, prompt, hint, body, error); f.querySelector('legend').textContent = prompt; return f; };
const SHORT_STEPS = [
  {
    title: 'What you eat now',
    intro: 'Roughly what you eat in a typical week.',
    errors: FULL_STEPS[0].errors,
    render(a, e) {
      return [sq('A1', 'In a typical week, how many times do you eat each of these?', null,
        grid(PRODUCTS.map((p) => [p.id, p.label]), freqOpts, (id) => a.a1[id], (id, v) => { a.a1[id] = v; }, 'a1'), e.A1)];
    },
  },
  {
    title: 'Where you are now',
    intro: 'So the first step is the right size for you.',
    errors: FULL_STEPS[3].errors,
    render(a, e) {
      return [
        sq('D1', 'Which best describes you right now?', null, radios('d1', STAGES, a.d1, (v) => { a.d1 = v; }, { stack: true }), e.D1),
        sq('D2', 'Which kind of change suits you best?', null,
          radios('d2', [['one', 'Cut one food completely'], ['meal', 'Make one meal of the day plant-based']], a.d2, (v) => { a.d2 = v; }, { stack: true })),
      ];
    },
  },
  {
    title: 'Your top foods',
    intro: 'The foods that matter most for your plan.',
    errors() { return {}; },
    render(a) {
      const top = topN(3);
      if (!top.length) return [h('p', {}, 'You don’t eat any of these 3 or more times a week, so there’s nothing to ask here. On to the last part.')];
      return [
        sq('C2', 'How hard would it be to skip each of these for two weeks?', '1 = very easy, 5 = very hard. This matters most for your plan.',
          grid(top.map((p) => [p.id, p.label]), scale5, (id) => a.c2[id], (id, v) => { a.c2[id] = v; }, 'c2')),
        sq('A2', 'At which meals do you usually eat these?', null,
          h('table', { class: 'grid' }, h('tbody', {}, top.map((p) => h('tr', {},
            h('th', { class: 'rowlabel', scope: 'row' }, p.label),
            h('td', {}, checks(`a2-${p.id}`, MEALS.map((m) => [m, m]), a.a2[p.id], (v) => { a.a2[p.id] = v; }))))))),
      ];
    },
  },
  {
    title: 'A few last things',
    intro: 'Nearly there.',
    errors() { return {}; },
    render(a) {
      const likes = likesQuestion(a, 'like');
      return [
        likes && sq(null, 'Which of these do you already like?', 'Tick any. Your ideas will lean on them.', likes),
        likes && sq(null, 'Any of these that aren’t for you?', 'We’ll never suggest them.', likesQuestion(a, 'dislike')),
        ...howQuestions(a),
        sq('C3', 'What might you find challenging about eating fewer animal products?', 'Tick all that apply.', checks('c3', BARRIERS, a.c3, (v) => { a.c3 = v; })),
        sq(null, 'What would be your main motivation(s) for eating fewer animal products?', 'Tick any.',
          checks('reason', SHORT_REASONS, a.b2 || [], (v) => {
            a.b2 = v; a.b3 = SHORT_REASONS.map(([id]) => id).find((x) => v.includes(x));
            if (!a.b3) delete a.b3;
            // "How farm animals are treated" also counts as strongly agreeing with B4, until it's unticked.
            if (v.includes('animals')) { if (a.b4 == null) { a.b4 = 5; state.b4FromReason = true; } }
            else if (state.b4FromReason) { delete a.b4; delete state.b4FromReason; }
          }, { stack: true })),
        sq('D3', 'Anything in the next 2 weeks that changes your routine?', 'Travel, holidays, a move, a new job…', [
          radios('d4', [['yes', 'Yes'], ['no', 'No']], a.d4, (v) => { a.d4 = v; }),
          a.d4 === 'yes' && h('div', { style: 'margin-top:0.5rem' },
            h('label', { for: 'd4what', class: 'muted' }, 'What is it?'),
            textBox('d4what', a.d4what, (v) => { a.d4what = v; }, { multiline: false, placeholder: 'e.g. a trip next week' })),
        ]),
      ];
    },
  },
];
// New questionnaires start on the quick version (see load() for ones saved before it existed).
const isShort = () => state.version !== 'full';
const steps = () => (isShort() ? SHORT_STEPS : FULL_STEPS);
function switchVersion(short) { state.version = short ? 'short' : 'full'; go('step', 0); }

// The plan's swap ideas: for the dishes they usually have the food in, if they said, else general ones.
const recipeLink = (label, url) => (url ? h('a', { href: url, target: '_blank', rel: 'noopener' }, label) : label);
function ideasBlock(a, p) {
  if (p.dishIdeas?.length) {
    return [h('p', {}, 'Have whatever you like in its place. Some ideas for how you usually have it:'),
      h('ul', { class: 'plain' }, p.dishIdeas.map((d) => h('li', {}, `${d.label}: `, joinNodes(d.ideas.map((x) => recipeLink(x.idea, x.recipe)), 'or'), '.')))];
  }
  return h('p', {}, 'Have whatever you like in its place. A few ideas: ', joinNodes(p.options.map((o) => recipeLink(o, recipeFor(o, a.a6)))), '.');
}

/* ---------- views ---------- */

const VIEWS = {
  intro() {
    const has = !!state.plannedAt;
    return [
      h('div', { class: 'card headline' },
        h('p', { class: 'big' }, 'Answer a few questions, then try one small, animal-friendly food swap for two weeks.'),
        h('p', {}, h('a', { href: 'about.html' }, 'About Sprig')),
        h('div', { class: 'actions' },
          has
            ? [h('button', { onclick: () => go('results') }, 'See your plan'),
              h('button', { class: 'secondary', onclick: () => go('checkin') }, 'Check in'),
              h('button', { class: 'secondary', onclick: startOver }, 'Start over')]
            : h('button', { onclick: () => go('step', 0) }, state.answers.a1 && Object.keys(state.answers.a1).length ? 'Continue' : 'Start'))),
      h('div', { class: 'card' },
        h('h3', {}, 'Have a plan code?'),
        h('p', { class: 'muted' }, 'Paste it here, or ', restoreFilePicker('restore a backup file'), '.'),
        h('div', { class: 'ifthen', style: 'grid-template-columns: 1fr auto' },
          h('input', { id: 'paste-code', type: 'text', placeholder: 'Plan code' }),
          h('button', { class: 'secondary', onclick: openPastedCode }, 'Open it')),
        chatMsg && h('p', { role: 'status' }, chatMsg)),
      useInAssistant(),
    ];
  },

  step() {
    const i = state.step;
    const STEPS = steps();
    const s = STEPS[Math.min(i, STEPS.length - 1)];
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
          id: 'next-btn',
          onclick: () => {
            const errs = s.errors(a);
            if (Object.keys(errs).length) {
              showErrors = true; render();
              const bad = document.getElementById(`q-${Object.keys(errs)[0]}`);
              bad?.scrollIntoView({ block: 'start' });
              if (bad) focusAnswer({ querySelector: (sel) => (sel === '.q' ? bad : bad.querySelector(sel)) });
              return;
            }
            if (i < STEPS.length - 1) go('step', i + 1);
            else { state.plannedAt = todayISO(); state.startDate ??= todayISO(); state.ifThen = null; resetChoice(); go('results'); }
          },
        }, i < STEPS.length - 1 ? 'Next' : 'See my plan')),
      h('p', { class: 'muted kbd-hint' }, 'Keyboard: Tab moves between questions, Space or arrow keys choose, Enter goes on.'),
      isShort()
        ? h('p', { class: 'muted' }, 'Want a plan that fits even better? ', h('button', { class: 'linkbtn', onclick: () => switchVersion(false) }, 'Answer more questions'), ' (about six minutes; your answers so far carry over).')
        : h('p', { class: 'muted' }, 'Short on time? ', h('button', { class: 'linkbtn', onclick: () => switchVersion(true) }, 'Switch to the quick version'), ' (about two minutes; your answers carry over).'),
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
    const t = p.target;
    const headline = `For the next ${p.days} days, ${p.dose}.`;

    if (state.menu) return [h('div', { class: 'card headline' }, notForMe(a, p)), resultActions()];

    return [
      h('div', { class: 'card headline' },
        h('p', { class: 'muted' }, 'Your next two weeks'),
        h('p', { class: 'big' }, headline),
        ideasBlock(a, p),
        p.impactLine && h('p', {}, p.impactLine),
        p.notes.map((n) => h('p', {}, n)),
        notForMe(a, p)),

      aiHelp(a, p),

      h('div', { class: 'card' },
        h('h2', {}, p.support.title),
        h('ul', { class: 'plain' }, p.support.items.map((i) => h('li', {}, withLinks(i)))),
        p.support.secondary && h('p', { class: 'muted' }, p.support.secondary),
        b12Note(a, changesList()) && h('p', { class: 'muted' }, b12Note(a, changesList()))),

      yourChanges(a),

      h('div', { class: 'card' },
      h('h2', {}, 'Making it last'),
      h('p', {}, 'If you slip, just carry on at the next meal.'),
      h('div', { class: 'ifthen', style: 'grid-template-columns: 7rem 12rem' },
        h('label', { for: 'start' }, 'Start date'),
        h('input', { id: 'start', type: 'date', value: state.startDate || todayISO(), onchange: (e) => { state.startDate = e.target.value; save(); render(); } })),
      h('p', { class: 'muted' }, `First check-in: ${niceDate(addDays(state.startDate || todayISO(), 7))}.`),
      h('div', { class: 'actions' },
        h('button', { onclick: () => downloadICS(p) }, 'Add weekly check-ins to my calendar'),
        h('button', { class: 'secondary', onclick: () => go('checkin') }, 'Check in'))),

      keepProgress(),

      h('div', { class: 'card' },
      h('h2', {}, `Why ${p.style === 'meal' ? (p.mealKnown ? p.meal : 'this meal') : t.name}`),
      p.style === 'meal' && p.slotFor && h('p', {}, p.mealKnown
        ? `It’s built around ${p.slotFor.name}: ${p.meal} is when you usually have it.`
        : `It’s built around ${p.slotFor.name}, at whichever meal you usually have it.`),
      p.style === 'meal' && !p.slotFor && h('p', {}, p.slotHasHigh
        ? `Of the meals you ticked, ${p.meal} is where you eat the most chicken, eggs, fish and shellfish.`
        : `Of the meals you ticked, ${p.meal} is where your animal products have the biggest impact.`),
      p.framing.map((f) => h('p', {}, f)),
      h('p', {}, `Scores combine how often you eat each food, its impact on animals and how easy it is to change.${p.style === 'meal' || t.id !== p.ranking[0]?.id ? '' : ` ${t.label} came out on top.`}`),
      h('div', { class: 'scroll' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Product'), h('th', { class: 'num' }, 'Per week'), h('th', {}, 'Impact tier'), h('th', { class: 'num' }, 'Ease'), h('th', { class: 'num' }, 'Score'))),
        h('tbody', {}, p.ranking.map((r) => h('tr', { class: r.id === t.id ? 'target' : '' },
          h('td', {}, r.label), h('td', { class: 'num' }, FREQ[a.a1[r.id]].label), h('td', {}, r.tier),
          h('td', { class: 'num' }, r.ease.toFixed(1)), h('td', { class: 'num' }, fmt(r.score))))))),
      h('p', { class: 'muted' }, 'Swapping beef or pork for chicken or fish means more animals, not fewer.'),
      h('p', {}, h('a', { href: 'about.html' }, 'More about how Sprig works'))),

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
    // Only foods they've cut completely are left out (the first question covers those); a meal change or a partial cut still leaves room to eat more of its food.
  const targets = new Set(changes.map((c) => planFor(a, c)).filter((p) => p?.target && p.style !== 'meal' && p.level === 'full').map((p) => p.target.id));
    // Besides their changes' foods: every high- and middle-tier food (switching to those matters most), plus the others they eat.
    const othersAll = PRODUCTS.filter((x) => !targets.has(x.id)).sort((x, y) => y.weight - x.weight);
    const eaten = othersAll.filter((x) => (a.a1?.[x.id] || 0) > 0 || x.weight >= 3);
    const others = eaten.length ? eaten : othersAll;
    const easeDue = changes.filter((c) => weekOf(c.id) >= askEaseFromWeek); // habits too: offers need every change's ease
    const shown = state.shownResult != null ? state.weekly[state.shownResult] : null;
    const set = (cid, k, v) => { draft.changes[cid] = { ...(draft.changes[cid] || {}), [k]: v }; };

    if (shown) {
      return [
        h('h2', { style: 'margin-top:0' }, `Week ${state.shownResult + 1} check-in`),
        checkinResult(state.shownResult),
        nextChangePanel(a, changes),
        h('p', { class: 'muted' }, 'Your progress has changed. Save a fresh link so you don’t lose this week: ', h('button', { class: 'linkbtn', onclick: copyLink }, 'copy my progress link'), '.'),
        h('div', { class: 'actions' }, h('button', { class: 'secondary', onclick: () => { state.shownResult = null; go('results'); } }, 'Back to my plan')),
      ];
    }

    return [
      h('h2', { style: 'margin-top:0' }, `Week ${n} check-in`),
      h('p', { class: 'muted' }, 'A few quick questions about the past week.'),

      changes.length === 1
        ? q('', 'How did it go this past week?', null,
          radios('ci-stick-c1', STICK, draft.changes.c1?.stick, (v) => set('c1', 'stick', v), { stack: true }))
        : q('', 'How did each change go this past week?', null,
          grid(changes.map((c) => [c.id, cap(changeLabel(a, c))]), STICK, (id) => draft.changes[id]?.stick, (id, v) => set(id, 'stick', v), 'ci-stick')),

      q('', 'Have you been eating more of any other animal products?', null,
        [radios('ci-more-yn', [['no', 'No'], ['yes', 'Yes']], draft.moreYN, (v) => { draft.moreYN = v; draft.more = v === 'no' ? ['none'] : []; }),
          draft.moreYN === 'yes' && checks('ci-more', others.map((o) => [o.id, o.label]), draft.more, (v) => { draft.more = v; })]),

      weekOf('c1') === 1 && q('', 'What has been hard? Tick any.', null,
        checks('ci-hard', [...BARRIERS, ['nothing', 'Nothing really']], Array.isArray(draft.hard) ? draft.hard : draft.hard ? [draft.hard] : [], (v) => {
          const had = Array.isArray(draft.hard) ? draft.hard : [];
          draft.hard = v.includes('nothing') && !had.includes('nothing') ? ['nothing'] : v.filter((x) => x !== 'nothing');
        })),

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
// The rules live in score.js (shared with the MCP connector); these wrap them with this page's state.
function changesList() { return sharedChangesList(state, todayISO()); }
const HIDDEN_TIPS = {
  baked: 'Plenty of bakeries and supermarkets sell vegan cakes and cookies, and flax eggs and plant milk work in most home baking.',
  butter: 'Olive oil or a plant-based butter works in almost everything.',
  gelatin: 'Gelatin turns up in gummy sweets, marshmallows and some desserts; look for versions made with agar or pectin.',
};
function entriesFor(cid) { return sharedEntriesFor(state, cid); }
function weekOf(cid) { return entriesFor(cid).length + 1; }
function isHabit(cid) { return sharedIsHabit(state, cid); }
function setChangeOv(cid, ov) { sharedSetChangeOv(state, cid, ov); }

function yourChanges(a) {
  const changes = changesList(a);
  if (changes.length === 1 && !(state.weekly || []).length) return null;
  const prog = progress(a, changes);
  return h('div', { class: 'card' },
    h('h2', {}, 'Your changes'),
    h('ul', { class: 'plain' }, changes.map((c) => h('li', {},
      cap(changeLabel(a, c)),
      h('span', { class: 'muted' }, ` · since ${niceDate(c.start)}${isHabit(c.id) ? ' · now a habit' : ''}`)))),
    h('p', { class: 'muted' }, `${prog.done} of ${prog.total} foods are now fully plant-based for you.`));
}

function checkinResult(i) {
  const r = state.weekly[i];
  const latest = i === state.weekly.length - 1;
  const items = checkinFeedback(state, i, todayISO()).map((it) => {
    if (it.smaller) {
      return h('span', {}, `${it.text} `, latest && h('button', { class: 'secondary', onclick: () => {
        setChangeOv(it.smaller.changeId, it.smaller.ov);
        logChoice({ type: 'smaller', change: it.smaller.changeId, dose: it.smaller.dose, ...(it.kind === 'sustain' ? { why: 'not sustainable' } : {}) });
        save(); render();
      } }, 'Switch to it'));
    }
    if (it.kind === 'sustain' && !it.openPlan && !it.smaller) return `${it.text} You can pick one from your plan page with “Not for me right now”.`;
    if (it.openPlan) return h('span', {}, `${it.text} `, h('button', { class: 'secondary', onclick: () => { state.shownResult = null; go('results'); } }, 'Open my plan'));
    return it.text;
  });
  return h('div', { class: 'card' },
    h('p', { class: 'muted' }, niceDate(r.date)),
    items.map((x) => h('p', {}, x)));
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
    // Each food at its smallest step in both styles, leaving out doses they've turned down.
    const no = new Set(rejectedDoses(state));
    const options = nextCandidates(a, changes, flow.c2new).filter((x, k, xs) => xs.findIndex((y) => y.food.id === x.food.id) === k)
      .map(({ food }) => {
        const seen = new Set();
        const choices = ['one', 'meal'].map((style) => ({ style, targetId: food.id, level: MENU_LEVEL[style] }))
          .filter((ov) => { const d = buildPlan(a, ov).dose; return !no.has(d) && !seen.has(d) && seen.add(d); });
        return { food, choices };
      }).filter((o) => o.choices.length).slice(0, 3);
    return h('div', { class: 'card headline' },
      h('p', { class: 'big', style: 'margin-top:0' }, 'Pick the change you’d like to try'),
      options.map(({ food, choices }) => h('div', { style: 'margin:0.75rem 0' },
        h('p', { class: 'muted', style: 'margin:0 0 0.25rem' }, food.label),
        h('div', { class: 'actions', style: 'margin-top:0' },
          choices.map((ov) => h('button', { class: 'secondary', onclick: () => startChange(a, changes, { ov }, 'menu') }, cap(buildPlan(a, ov).dose)))))));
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
    hidden ? h('p', {}, HIDDEN_TIPS[hidden]) : ideasBlock(a, p),
    cand.stepUp && h('p', { class: 'muted' }, 'This builds on a change you’re already making.'),
    h('div', { class: 'actions' },
      h('button', { onclick: () => startChange(a, changes, cand, flow.altShown ? 'alternative' : 'offer') }, 'Start this change')),
    !flow.rejectOpen && h('p', { style: 'margin-top:1rem' },
      flow.altShown && h('span', { class: 'muted' }, 'How about this instead? '),
      h('button', { class: 'linkbtn', onclick: () => { flow.rejectOpen = true; flow.reason = null; save(); render(); } }, 'Not for me right now')),
    rejectBox);
}

// One alternative for a next change, picked by the reason (as for the first plan).
function nextAlternative(a, changes, flow, cand, reason) { return sharedNextAlternative(a, changes, flow.c2new, cand, reason); }

function startChange(a, changes, cand, via) {
  sharedStartChange(state, cand, todayISO(), state.nextFlow?.c2new || {});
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
    ifThen: null,
    style: p.style,
    meal: p.style === 'meal' ? p.meal : null,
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
  return h('div', { class: 'card' },
    h('h2', {}, 'Get help from an AI assistant'),
    h('p', {}, 'Paste your plan into a chat for grocery lists, meal ideas or help when it gets hard.'),
    h('div', { class: 'actions' },
      // ChatGPT fills a new chat from ?q=; the prompt goes in the address, so it isn't sent until they open it.
      h('a', { class: 'button', href: 'https://chatgpt.com/', target: '_blank', rel: 'noopener', style: 'text-decoration:none',
        onclick: (e) => { e.currentTarget.href = `https://chatgpt.com/?q=${encodeURIComponent(text())}`; } }, 'Open in ChatGPT'),
      h('button', { class: 'secondary', onclick: async () => { const ok = await copyText(text()); aiMsg = ok ? 'Copied. Paste it into a new chat with your assistant.' : 'Your browser didn’t allow copying. Select the text below and copy it.'; if (!ok) state.aiOpen = true; save(); render(); } }, 'Copy prompt for another assistant'),
      h('button', { class: 'linkbtn', onclick: () => { state.aiOpen = !state.aiOpen; save(); render(); } }, state.aiOpen ? 'Hide it' : 'See and edit it first')),
    aiMsg && h('p', { role: 'status' }, aiMsg),
    state.aiOpen && h('textarea', { id: 'ai-prompt', value: aiPromptText(a, p), style: 'min-height:16rem; margin-top:0.75rem; font-size:0.8125rem' }));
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
// A page can't send email itself, so this hands the link to the device: the share sheet on phones
// and tablets (Mail, Gmail and so on), otherwise the default email app. With no email app set up,
// a mailto link silently does nothing, so the link is also shown to copy.
async function emailLink() {
  const link = await progressLink();
  const subject = 'My Sprig progress';
  const text = 'Open this link to pick up where I left off:';
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: subject, text, url: link }); keepMsg = null; state.showLink = null; render(); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  state.showLink = link;
  keepMsg = 'Opening your email app. If nothing opens, copy the link below and email it to yourself.';
  render();
  location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${text}\n\n${link}`)}`;
}
function downloadBackup() {
  const data = backupData(state);
  state.lastBackup = data.savedAt; save();
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const link = h('a', { href: URL.createObjectURL(blob), download: `sprig-backup-${todayISO()}.json` });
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
      catch (e) { flash = e instanceof NewerVersionError ? NEWER : 'That file isn’t a Sprig backup this page can read.'; }
      render();
    },
  });
  return h('span', {}, input, h('button', { class: 'linkbtn', onclick: () => input.click() }, label));
}
// The Sprig MCP connector's address (plantnight-mcp/ in this repo), once it's deployed.
const CONNECTOR_URL = 'https://sprigforward.com/mcp';

let chatMsg = null;
async function copyForChat() {
  const data = backupData(state);
  state.lastBackup = data.savedAt; save();
  const code = await encodeBackup(data);
  const ok = await copyText(`Continue my Sprig plan. My plan code: ${code}`);
  chatMsg = ok ? 'Copied. Paste it into a chat with the Sprig connector.' : 'Your browser didn’t allow copying. Use “Copy my progress link” below instead: the connector accepts that too.';
  render();
}
async function openPastedCode() {
  const raw = (document.getElementById('paste-code')?.value || '').trim();
  const code = raw.includes('#restore=') ? codeFromHash(raw.slice(raw.indexOf('#restore='))) : (raw.match(/[01][A-Za-z0-9_-]{20,}/) || [])[0];
  if (!code) { chatMsg = 'That doesn’t look like a plan code. It starts with 1 and is a long run of letters and numbers.'; render(); return; }
  try { if (applyBackup(await decodeBackup(code))) { chatMsg = null; window.scrollTo({ top: 0 }); } }
  catch (e) { chatMsg = e instanceof NewerVersionError ? NEWER : 'That plan code didn’t work. It may have been cut short when it was copied.'; }
  render();
}
// On the first page: how to use Sprig in an AI assistant instead of on this page.
let addressMsg = null;
// Sprig's listing in Claude's connector directory.
const CLAUDE_LISTING = 'https://claude.ai/plugins/id/plugin_01HaaggCZWpX8rirobL9L5uG';
function useInAssistant() {
  if (!CONNECTOR_URL) return null;
  return h('section', { class: 'card in-claude' },
    h('h3', {}, 'Or use it in your AI assistant'),
    h('p', {}, h('a', { class: 'button', href: CLAUDE_LISTING, target: '_blank', rel: 'noopener' }, 'Add to Claude')),
    h('p', { class: 'muted' }, 'In another assistant:'),
    h('ol', {},
      h('li', {}, 'Add a custom connector with this address: ', h('code', {}, CONNECTOR_URL), ' (',
        h('a', { href: 'connector.html#add' }, 'how to add one'), ').',
        h('div', { class: 'actions', style: 'margin-top:0.5rem' }, h('button', { class: 'secondary', onclick: async () => {
          addressMsg = (await copyText(CONNECTOR_URL)) ? 'Copied.' : 'Your browser didn’t allow copying. Select the address above instead.'; render();
        } }, 'Copy the address')),
        addressMsg && h('p', { role: 'status' }, addressMsg)),
      h('li', {}, 'Start a new chat and say “Start Sprig”.')),
    h('p', { class: 'muted' }, h('a', { href: 'connector.html' }, 'More about the connector')));
}

function continueInChat() {
  return h('div', {},
    h('h3', {}, 'Continue in a chat'),
    h('p', {}, 'Paste your plan into a chat with the ', h('a', { href: 'connector.html' }, 'Sprig connector'), ' to check in there.'),
    h('div', { class: 'actions' }, h('button', { class: 'secondary', onclick: copyForChat }, 'Copy for a chat')),
    chatMsg && h('p', { role: 'status' }, chatMsg),
    h('div', { class: 'ifthen', style: 'grid-template-columns: 1fr auto; margin-top:0.75rem' },
      h('input', { id: 'paste-code', type: 'text', placeholder: 'Have a plan code from a chat? Paste it here' }),
      h('button', { class: 'secondary', onclick: openPastedCode }, 'Open it')));
}

function keepProgress() {
  return h('div', { class: 'card' },
    h('h2', {}, 'Keep your progress'),
    h('p', {}, 'It’s saved in this browser. To use it on another device, save a link.'),
    h('div', { class: 'actions' },
      h('button', { onclick: copyLink }, 'Copy my progress link'),
      h('button', { class: 'secondary', onclick: emailLink }, 'Email it to myself'),
      h('button', { class: 'secondary', onclick: downloadBackup }, 'Download a backup file')),
    keepMsg && h('p', { role: 'status' }, keepMsg),
    state.showLink && h('input', { id: 'progress-link', type: 'text', readonly: true, value: state.showLink, onfocus: (e) => e.target.select(), style: 'margin-top:0.75rem' }),
    h('p', { class: 'muted' },
      state.lastBackup ? `Last saved ${niceDate(state.lastBackup.slice(0, 10))}. ` : '', 'Save again after check-ins, and keep the link private.'),
    continueInChat());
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
      menuOptions(a, rejectedDoses(state)).map(({ food, choices }) => h('div', { style: 'margin:0.75rem 0' },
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
function joinNodes(xs, last = 'and') {
  return xs.flatMap((x, i) => (i === 0 ? [x] : [i === xs.length - 1 ? ` ${last} ` : ', ', x]));
}

function cap(x) { return x.charAt(0).toUpperCase() + x.slice(1); }

function resultActions() {
  return h('div', { class: 'actions', style: 'margin-top:2.5rem' },
    state.view !== 'results' && state.plannedAt && h('button', { class: 'secondary', onclick: () => go('results') }, 'Back to my plan'),
    h('button', { class: 'secondary', onclick: () => go('step', 0) }, 'Edit my answers'),
    isShort() && h('button', { class: 'secondary', onclick: () => switchVersion(false) }, 'Answer more questions for a better fit'),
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
  const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2)}@sprig`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sprig//EN', 'CALSCALE:GREGORIAN'];
  lines.push('BEGIN:VEVENT', `UID:${uid()}`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(addDays(start, 7))}`, `DTEND;VALUE=DATE:${compact(addDays(start, 8))}`, 'RRULE:FREQ=WEEKLY',
    `SUMMARY:${esc('Sprig: weekly check-in')}`,
    `DESCRIPTION:${esc(`A few quick questions on how your change is going: ${url}checkin`)}`,
    'END:VEVENT');
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const link = h('a', { href: URL.createObjectURL(blob), download: 'sprig-reminders.ics' });
  document.body.append(link); link.click(); link.remove();
}

/* ---------- boot ---------- */

// sprigforward.com/checkin opens the check-in.
if (/\/checkin\/?$/.test(location.pathname) && state.plannedAt) {
  state.view = 'checkin';
  state.shownResult = null;
}
if (state.view === 'step' || !VIEWS[state.view]) state.view = state.plannedAt ? state.view : 'intro';
// sprigforward.com/start goes straight to the first question (or the plan, for someone who has one).
if (/\/start\/?$/.test(location.pathname) && !state.plannedAt) { state.view = 'step'; state.step = 0; }
// Back to the plain address, so reloading or saving a progress link doesn't repeat it.
if (/\/(start|checkin)\/?$/.test(location.pathname)) {
  history.replaceState(null, '', location.pathname.replace(/(start|checkin)\/?$/, '') + location.search + location.hash);
}
// Restore from a progress link, on load or when one is pasted into a tab that's already open.
function restoreFromHash() {
  const code = codeFromHash(location.hash);
  if (!code) return false;
  decodeBackup(code)
    .then((data) => { applyBackup(data); })
    .catch((e) => { flash = e instanceof NewerVersionError ? NEWER : 'That progress link didn’t work. It may have been cut short when it was copied.'; })
    .finally(() => { history.replaceState(null, '', location.pathname + location.search); window.scrollTo({ top: 0 }); render(); });
  return true;
}
window.addEventListener('hashchange', restoreFromHash);
if (!restoreFromHash()) render();
