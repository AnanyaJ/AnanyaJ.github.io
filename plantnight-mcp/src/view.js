// Sprig's interactive view (MCP Apps, spec 2026-01-26). One small HTML page, shown by AI apps
// that support MCP Apps next to recommend_plan, adjust_plan, check_in, next_change and progress
// results, and as a form next to get_questionnaire. It draws whatever result it gets (questionnaire
// form, plan card, menu, next change, check-in form and feedback, progress), and its buttons call Sprig's own tools through the host. After each
// call it tells the model the new plan code (ui/update-model-context), so the chat stays in step.
// Apps without MCP Apps ignore it: every tool still returns full text.

// The view's address carries a hash of its own code, so an app that caches views by address picks up
// a new copy whenever the view changes, rather than drawing new questions with an old view.
// resources/read still answers the plain address and older hashed ones with the current view.
export const VIEW_BASE = 'ui://sprig/app';
export const VIEW_MIME = 'text/html;profile=mcp-app';
// Tools whose results the view draws. The view may also call these itself.
export const VIEW_TOOLS = ['get_questionnaire', 'recommend_plan', 'adjust_plan', 'check_in', 'next_change', 'progress'];

const CSS = `
:root { --bg: #f2f4ee; --surface: #fff; --text: #1d2a1f; --muted: #56645a; --rule: #e3e8df; --chip: #f2f4ee; --soft: #dfe5da;
  --accent: #2f5e38; --on-accent: #fff; --hero: #2f5e38; --on-hero: #fff; --on-hero-muted: #cfe3cf; --warn: #8a4b00; --shadow: 0 1px 2px rgba(29,42,31,.06);
  font: 15px/1.55 "Inter", system-ui, -apple-system, "Segoe UI", sans-serif; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg: #111612; --surface: #1a211b; --text: #e6ece5; --muted: #a3b1a6; --rule: #2a332b; --chip: #232c24; --soft: #263027; --accent: #8fcf98; --on-accent: #0f1a11; --hero: #1f3b25; --on-hero: #e6ece5; --on-hero-muted: #a9c7ae; --warn: #f0b35c; --shadow: none; } }
:root[data-theme="dark"] { --bg: #111612; --surface: #1a211b; --text: #e6ece5; --muted: #a3b1a6; --rule: #2a332b; --chip: #232c24; --soft: #263027; --accent: #8fcf98; --on-accent: #0f1a11; --hero: #1f3b25; --on-hero: #e6ece5; --on-hero-muted: #a9c7ae; --warn: #f0b35c; --shadow: none; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); -webkit-font-smoothing: antialiased; }
main { padding: 14px 14px 16px; }
h1, h2, h3 { font-size: 1rem; margin: 0 0 6px; letter-spacing: -.01em; }
h1 { font-size: 1.35rem; line-height: 1.25; letter-spacing: -.02em; }
p { margin: 6px 0; }
.muted { color: var(--muted); }
@keyframes rise { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }
.enter > * { animation: rise .26s ease-out both; }
@media (prefers-reduced-motion: reduce) { .enter > * { animation: none; } }
.card { background: var(--surface); border-radius: 18px; padding: 14px 16px; margin: 10px 0; box-shadow: var(--shadow); }
.card.main { background: var(--hero); color: var(--on-hero); border-radius: 22px; padding: 18px; }
.card.main .muted { color: var(--on-hero-muted); }
.card.main button:not(.secondary):not(.link) { background: var(--on-hero); color: var(--hero); }
.card.main button.secondary { background: rgba(255,255,255,.16); color: var(--on-hero); }
.card.main input[type=text] { background: var(--surface); color: var(--text); }
.card.main .opt input { accent-color: var(--on-hero); }
.form { margin: 0; }
.progress { display: flex; gap: 6px; margin: 2px 0 8px; }
.progress span { flex: 1; height: 6px; border-radius: 999px; background: var(--soft); }
.progress span.done { background: var(--accent); }
ul { margin: 6px 0; padding-left: 0; list-style: none; }
li { margin: 8px 0; padding-left: 18px; position: relative; }
li::before { content: ""; position: absolute; left: 2px; top: .65em; width: 6px; height: 6px; border-radius: 999px; background: var(--accent); }
.card.main li::before { background: currentColor; opacity: .75; }
button { font: inherit; font-weight: 600; border-radius: 14px; min-height: 44px; padding: 8px 16px; border: 0; background: var(--accent); color: var(--on-accent); cursor: pointer; margin: 4px 6px 4px 0; transition: filter .15s, transform .1s; }
button:hover { filter: brightness(1.06); }
button:active { transform: scale(.98); }
button.secondary { background: var(--soft); color: var(--text); font-weight: 500; }
button.link { background: none; border: 0; padding: 0; min-height: 0; font-weight: 400; color: inherit; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); text-underline-offset: .25em; }
button:disabled { opacity: .5; cursor: default; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
a, .linkish { color: inherit; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); text-underline-offset: .25em; cursor: pointer; }
input[type=text] { font: inherit; width: 100%; min-height: 42px; padding: 8px 10px; border: 1px solid transparent; border-radius: 12px; background: var(--chip); color: var(--text); }
input[type=text]:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
label.opt { display: inline-flex; align-items: center; gap: 6px; margin: 4px 12px 4px 0; }
.opt input { accent-color: var(--accent); width: 18px; height: 18px; }
fieldset { border: 0; border-top: 1px solid color-mix(in srgb, currentColor 15%, transparent); margin: 12px 0 0; padding: 10px 0 0; min-width: 0; }
legend { font-weight: 600; padding: 0; }
.row { margin: 6px 0; }
.err { color: var(--warn); }
.pills { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 2px; }
.pills label { position: relative; display: inline-flex; align-items: center; justify-content: center; min-height: 42px; background: var(--chip); border-radius: 12px; padding: 6px 13px; cursor: pointer; user-select: none; transition: background .15s, color .15s; }
.pills label:hover { background: var(--soft); }
.pills input { position: absolute; opacity: 0; pointer-events: none; }
.pills label:has(input:checked) { background: var(--accent); color: var(--on-accent); font-weight: 600; }
.pills label:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.gridrow .pills { flex-wrap: nowrap; }
.gridrow .pills label { flex: 1; padding: 6px 4px; }
.q { margin: 10px 0; background: var(--surface); border-radius: 18px; padding: 14px 14px 12px; box-shadow: var(--shadow); }
.q .prompt { font-weight: 600; margin: 0 0 2px; }
.q > .muted { margin-top: 0; font-size: .93rem; }
.q .sub { margin: 10px 0 6px; font-size: .85rem; font-weight: 600; color: var(--muted); }
.gridrow { padding: 8px 0; border-top: 1px solid var(--rule); }
.gridrow:first-child { border-top: 0; padding-top: 4px; }
.gridrow .rowlabel { margin: 0 0 6px; font-weight: 500; }
.kbd-hint { display: none; font-size: .8rem; margin-top: 8px; }
@media (hover: hover) and (pointer: fine) { .kbd-hint { display: block; } }
.steps { color: var(--muted); font-size: .85rem; margin: 0 0 2px; }
.nav { margin-top: 12px; display: flex; gap: 8px; }
.nav button { margin: 0; }
.nav button:last-child { flex: 1; }
.asknext .pills button { margin: 0; text-align: left; }
.code { font-family: ui-monospace, Menlo, monospace; font-size: .8rem; word-break: break-all; color: var(--muted); }
`;

// Runs inside the view's sandboxed iframe. Kept as a plain function so it can be read and linted;
// it's inlined with toString() below.
function viewMain() {
  let nextId = 1;
  const pending = new Map();
  let code = null; // latest plan code
  let lastResult = null;
  const app = document.getElementById('app');

  const send = (m) => window.parent.postMessage(m, '*');
  const request = (method, params) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); send({ jsonrpc: '2.0', id, method, params }); });
  const notify = (method, params) => send({ jsonrpc: '2.0', method, params: params || {} });

  let lastHostResult = null;
  let lastFormResult = null; // the questionnaire the host opened this view with
  let movedOn = false; // the view has drawn something other than the questionnaire
  // The result of the form just finished in this app, kept for a short while in case the host
  // reloads the view (storage permitting; nothing is sent anywhere).
  const DONE_KEY = 'fortnight.done.v1';
  const DONE_MINUTES = 30;
  function saveDone(r) { try { localStorage.setItem(DONE_KEY, JSON.stringify({ result: { content: r.content, structuredContent: r.structuredContent }, at: Date.now() })); } catch (e) { /* storage blocked */ } }
  function loadDone() {
    try { const d = JSON.parse(localStorage.getItem(DONE_KEY) || 'null'); return d && d.result && Date.now() - (d.at || 0) < DONE_MINUTES * 6e4 ? d.result : null; } catch (e) { return null; }
  }
  function clearDone() { try { localStorage.removeItem(DONE_KEY); } catch (e) { /* storage blocked */ } }
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return;
    const m = e.data;
    if (!m || m.jsonrpc !== '2.0') return;
    if (m.id != null && !m.method && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      if (m.error) p.reject(new Error(m.error.message || 'Request failed')); else p.resolve(m.result);
      return;
    }
    if (m.method === 'ui/notifications/tool-result') {
      // A host may send the same result again (say, after the view updates the model's context).
      // Drawing it again would start the form over or put the form back over a plan, so skip repeats.
      // Compare what's drawn (structuredContent), since a host may add or change other fields.
      let key; try { key = JSON.stringify((m.params && m.params.structuredContent) || m.params); } catch (e) { key = null; }
      if (key && key === lastHostResult) return;
      lastHostResult = key;
      const isForm = !!(m.params && m.params.structuredContent && m.params.structuredContent.sections);
      if (isForm) lastFormResult = m.params;
      // Once the person has moved on from the form (a plan, a check-in), the questionnaire coming back
      // can only be the host replaying the call this view was opened for: keep what's on screen.
      if (isForm && movedOn) return;
      // A host that reloads the view replays that call too. If the form was just finished here,
      // show the plan it made rather than an empty form.
      if (isForm && !lastResult) { const done = loadDone(); if (done) { movedOn = true; return show(done, true); } }
      return show(m.params);
    }
    if (m.method === 'ui/notifications/host-context-changed') return applyTheme(m.params);
    if (m.method === 'ui/resource-teardown' || m.method === 'ping') { if (m.id != null) send({ jsonrpc: '2.0', id: m.id, result: {} }); return; }
    if (m.id != null && m.method) send({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
  });

  function applyTheme(ctx) { if (ctx && (ctx.theme === 'dark' || ctx.theme === 'light')) document.documentElement.dataset.theme = ctx.theme; }

  // Report the content's own size (not the frame's) once initialized, so hosts with flexible frames can fit it.
  const watchSize = () => new ResizeObserver(() => { const r = app.getBoundingClientRect(); notify('ui/notifications/size-changed', { width: Math.ceil(r.width), height: Math.ceil(r.height) }); }).observe(app);

  request('ui/initialize', {
    protocolVersion: '2026-01-26',
    appCapabilities: { availableDisplayModes: ['inline'] },
    clientInfo: { name: 'sprig-view', version: '1.0.0' },
    capabilities: {},
  }).then((r) => { applyTheme(r && r.hostContext); notify('ui/notifications/initialized'); watchSize(); }).catch(() => { notify('ui/notifications/initialized'); watchSize(); });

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
  keyboardHelpers(app);

  /* ---------- small DOM helpers (text only; nothing is parsed as HTML) ---------- */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'class') el.className = v; else if (k in el) el[k] = v; else el.setAttribute(k, v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const join = (xs, last = 'and') => xs.flatMap((x, i) => (i === 0 ? [x] : [i === xs.length - 1 ? ` ${last} ` : ', ', x]));
  const link = (text, url) => h('span', { class: 'linkish', role: 'link', tabindex: 0, onclick: () => request('ui/open-link', { url }).catch(() => {}) }, text);
  // Tips can hold markdown links ([Recipe](https://…)); draw them as links.
  const withLinks = (text) => {
    const out = []; let last = 0;
    for (const m of String(text).matchAll(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g)) { out.push(text.slice(last, m.index), link(m[1], m[2])); last = m.index + m[0].length; }
    out.push(String(text).slice(last)); return out;
  };
  // 2027-01-13 → Wed, Jan 13
  const niceDate = (iso) => { const d = new Date(`${iso}T12:00:00`); return isNaN(d) ? iso : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); };
  const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  /* ---------- calling Sprig's tools ---------- */
  let busy = false;
  async function callTool(name, args, what) {
    if (busy) return;
    busy = true;
    status('Working…');
    try {
      const r = await request('tools/call', { name, arguments: { ...(code && name !== 'recommend_plan' ? { plan_code: code } : {}), ...args } });
      if (r && r.isError) { status((r.content && r.content[0] && r.content[0].text) || 'Something went wrong.', true); return; }
      if (!(r.structuredContent && r.structuredContent.sections)) movedOn = true;
      if (name === 'recommend_plan') { clearDraft(); saveDone(r); }
      show(r);
      const text = (r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
      request('ui/update-model-context', {
        content: [{ type: 'text', text: `The person used the Sprig view (${what}). Use this plan code from now on: ${r.structuredContent && r.structuredContent.plan_code}\n\n${text}` }],
        structuredContent: r.structuredContent,
      }).catch(() => {});
    } catch (e) {
      status('That didn’t go through. You can also ask in the chat.', true);
    } finally { busy = false; }
  }
  let statusEl = null;
  function status(text, isErr) { if (statusEl) { statusEl.textContent = text; statusEl.className = isErr ? 'err' : 'muted'; } }

  /* ---------- rendering ---------- */
  function show(result, restored) {
    const sc = (result && result.structuredContent) || {};
    if (sc.plan_code) code = sc.plan_code;
    lastResult = sc;
    statusEl = h('p', { class: 'muted', role: 'status' });
    let body;
    if (sc.sections) body = questionnaireView(sc, result);
    else if (sc.status) body = nextChangeView(sc, result);
    else if (sc.feedback) body = checkInResultView(sc);
    else if (sc.foods_plant_based && sc.changes) body = progressView(sc);
    else if (sc.menu) body = menuView(sc.menu, (pick) => callTool('adjust_plan', { menu_pick: pick }, 'picked from the menu'));
    else if (sc.plan) body = planView(sc.plan, sc.eating_guidelines);
    else body = h('p', {}, (result && result.content && result.content[0] && result.content[0].text) || 'Sprig');
    const again = restored && h('p', { class: 'muted' }, 'This is the plan from the form you just filled in. ',
      h('button', { class: 'link', onclick: () => { clearDone(); movedOn = false; qAnswers = null; show(lastFormResult || result); } }, 'Start the questions again'));
    app.replaceChildren(h('main', { class: 'enter' }, again, body, statusEl,
      code && h('details', { class: 'muted' }, h('summary', {}, 'Your plan code'), h('p', {}, 'It holds your answers, so keep it private. Your assistant has the latest one.'), h('p', { class: 'code' }, code))));
  }

  /* ---------- the questionnaire as a form (get_questionnaire) ---------- */
  // Built from the connector's questionnaire data, with the browser version's conditions: A2 and C2
  // only for foods eaten 3+ times a week (in the short version, only the top 3 or 2 of those),
  // B3 only with 2+ reasons, follow-up boxes only after the matching answer. Everything but A1 can
  // be skipped. Submitting calls recommend_plan.
  let qAnswers = null, qStep = 0, qVersion = null;
  let toldStep = -1; // the part the assistant was last told about, kept across redraws
  const DRAFT_KEY = 'fortnight.draft.v1';
  const DRAFT_DAYS = 14;
  function loadDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || localStorage.getItem('plantnight.draft.v1') || 'null'); // also a draft from before the rename
      return d && d.answers && Date.now() - (d.savedAt || 0) < DRAFT_DAYS * 864e5 ? d : null;
    } catch (e) { return null; }
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); localStorage.removeItem('plantnight.draft.v1'); } catch (e) { /* storage blocked */ } }
  function questionnaireView(sc, result) {
    const sections = sc.sections || [];
    if (!sections.some((s) => s.questions.some((q) => q.id === 'a1'))) {
      return h('p', {}, (result && result.content && result.content[0] && result.content[0].text) || 'Sprig questions');
    }
    if (!qAnswers) { // a draft saved in this app, else answers the assistant passed back, else empty
      const draft = loadDraft();
      qAnswers = { a1: {}, a2: {}, a3: {}, where: {}, dishes: {}, a6: {}, b1: {}, c1: {}, c2: {}, ...((draft && draft.answers) || sc.prefill || {}) };
      qStep = 0;
      if (draft && draft.version === sc.version) { qVersion = sc.version; qStep = Math.min(draft.step || 0, sections.length - 1); }
    }
    const short = sc.version === 'short';
    if (qVersion !== sc.version) { qVersion = sc.version; qStep = 0; } // answers carry over between versions
    const a = qAnswers;
    if (typeof a.c3 === 'string') a.c3 = [a.c3]; // from an older draft, when c3 was one pick
    const a1q = sections[0].questions.find((q) => q.id === 'a1');
    const a1Rows = a1q.rows;
    const freqIndex = (label) => a1q.options.findIndex((o) => o.value === label);
    const frequent = () => a1Rows.filter((r) => a.a1[r.id] != null && freqIndex(a.a1[r.id]) >= 2);
    // The short version asks about the top foods only: eaten 3+ times a week, by servings × weight.
    const rk = sc.ranking || { servings: {}, weights: {} };
    const impact = (r) => (rk.servings[a.a1[r.id]] || 0) * (rk.weights[r.id] || 0);
    const top = (n) => frequent().map((r, i) => [r, i]).sort(([x, i], [y, j]) => impact(y) - impact(x) || i - j).slice(0, n).map(([r]) => r);
    // "How do you usually have it?" asks about the foods most likely to be in the plan: eaten at all,
    // by servings × weight × ease (score.js planFoods; C2 not answered yet counts as a middle rating).
    const planTop = (n) => a1Rows.map((r, i) => {
      const imp = impact(r);
      const c2 = freqIndex(a.a1[r.id]) >= 2 ? a.c2[r.id] : null;
      return { r, i, imp, score: imp * Math.pow(c2 ? (6 - c2) / 5 : 0.6, a.d1 === 'pre-decision' ? 2 : 1) };
    }).filter((x) => x.imp > 0).sort((x, y) => y.score - x.score || y.imp - x.imp || x.i - y.i).slice(0, n).map((x) => x.r);
    const rowsFor = (q) => (q.how ? planTop(q.how) : q.top ? top(q.top) : frequent());
    // A short rise and fade when moving between parts, from the top of the form.
    const glide = () => { box.classList.remove('enter'); void box.offsetWidth; box.classList.add('enter'); try { box.scrollIntoView({ block: 'start' }); } catch (e) { /* not in view */ } focusAnswer(); };
    // Keyboard use: focus the first question's answer (its picked one if any), so arrow keys choose
    // right away. Text boxes are skipped, so phones don't pop up a keyboard.
    const focusAnswer = () => {
      const first = box.querySelector('.q');
      const el = first && (first.querySelector('input:checked') || first.querySelector('input[type=radio], input[type=checkbox]'));
      if (el) el.focus({ preventScroll: true });
    };
    const box = h('div', { class: 'form', onchange: () => saveDraft(), oninput: () => saveDraft() });
    // Enter goes to the next part from anywhere in the form, except in a text box or on another button.
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      if (e.target.closest && e.target.closest('textarea, button, a, select')) return;
      const btn = box.querySelector('button.next');
      if (btn) { e.preventDefault(); btn.click(); }
    });
    let errEl;
    // Keep an unfinished form: in this app's storage when it allows it, and in the assistant's context, so
    // it can pass the answers back (get_questionnaire's answers) if the form starts over.
    function saveDraft() {
      const out = answersOut();
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ answers: out, step: qStep, version: sc.version, savedAt: Date.now() })); } catch (e) { /* storage blocked */ }
      if (toldStep !== qStep && Object.keys(out).length) {
        toldStep = qStep;
        request('ui/update-model-context', { content: [{ type: 'text', text: `The person is partway through the Sprig form (part ${qStep + 1} of ${sections.length}, ${sc.version || 'full'} version). Answers so far: ${JSON.stringify(out)}. If the form shows up empty later, call get_questionnaire with these as answers to fill it back in.` }] }).catch(() => {});
      }
    }

    const pills = (name, options, isOn, onPick, multi) => h('div', { class: 'pills', role: multi ? 'group' : 'radiogroup' },
      options.map((o) => h('label', {}, h('input', { type: multi ? 'checkbox' : 'radio', name, value: String(o.value), checked: isOn(o.value),
        onchange: (e) => onPick(o.value, e.target.checked) }), o.label)));
    const gridOf = (q, rows) => h('div', {}, rows.map((r) => h('div', { class: 'gridrow' }, h('p', { class: 'rowlabel' }, r.label),
      pills(`${q.id}-${r.id}`, q.options, (v) => a[q.id][r.id] === v, (v) => {
        const was = q.id === 'a1' && `${frequent().length}|${planTop(2).map((x) => x.id)}`;
        a[q.id][r.id] = v;
        if (q.id === 'a1' && `${frequent().length}|${planTop(2).map((x) => x.id)}` !== was) draw(); // A2 and "how you usually have it" follow A1
      }))));
    // Ticks a multi-select option on or off, keeping the options' own order.
    const toggle = (arr, v, on, options) => { const set = new Set(arr || []); if (on) set.add(v); else set.delete(v); return options.map((o) => o.value).filter((x) => set.has(x)); };

    function question(q) {
      const wrap = (control, extraHint) => h('div', { class: 'q' }, h('p', { class: 'prompt' }, q.prompt),
        (q.hint || extraHint) && h('p', { class: 'muted' }, [q.hint, extraHint].filter(Boolean).join(' ')), control);
      switch (q.id) {
        case 'a2': {
          const f = rowsFor(q);
          if (!f.length) return null;
          return wrap(h('div', {}, f.map((r) => h('div', { class: 'gridrow' }, h('p', { class: 'rowlabel' }, r.label),
            pills(`a2-${r.id}`, q.options, (v) => (a.a2[r.id] || []).includes(v), (v, on) => { a.a2[r.id] = toggle(a.a2[r.id], v, on, q.options); }, true)))));
        }
        case 'c2': {
          const f = rowsFor(q);
          if (!f.length) return null;
          return wrap(gridOf(q, f), q.top ? 'For your top foods. This matters most for your plan.' : 'For the foods you eat 3+ times a week. This matters most for your plan.');
        }
        case 'likes': case 'dislikes': { // plant foods that stand in for the food affecting the most animals in their week
          const eaten = a1Rows.filter((r) => impact(r) > 0).sort((x, y) => impact(y) - impact(x));
          const opts = eaten.length ? ((rk.likes || {})[eaten[0].id] || []) : [];
          if (!opts.length) return null;
          const other = q.id === 'likes' ? 'dislikes' : 'likes';
          return wrap(pills(q.id, opts, (v) => (a[q.id] || []).includes(v), (v, on) => {
            a[q.id] = toggle(a[q.id], v, on, opts);
            if (on && (a[other] || []).includes(v)) { a[other] = toggle(a[other], v, false, opts); draw(); } // one or the other
          }, true));
        }
        case 'where': { // one card per food, with where and in what (the dishes question) together
          const f = rowsFor(q);
          const dq = sections.flatMap((x) => x.questions).find((x) => x.id === 'dishes');
          if (!f.length) return null;
          a.where = a.where || {}; a.dishes = a.dishes || {};
          return h('div', {}, f.map((r) => {
            const name = r.id === 'eggs' ? 'eggs' : (r.label.split(' (')[0]).toLowerCase();
            const dOpts = dq && dq.row_options && dq.row_options[r.id];
            return h('div', { class: 'q' }, h('p', { class: 'prompt' }, `How do you usually have ${name}?`), h('p', { class: 'muted' }, 'Tick any.'),
              h('p', { class: 'sub' }, 'Where'),
              pills(`where-${r.id}`, q.options, (v) => (a.where[r.id] || []).includes(v), (v, on) => { a.where[r.id] = toggle(a.where[r.id], v, on, q.options); }, true),
              dOpts && h('p', { class: 'sub' }, r.id === 'milk' || r.id === 'eggs' ? 'How' : 'In what'),
              dOpts && pills(`dishes-${r.id}`, dOpts, (v) => (a.dishes[r.id] || []).includes(v), (v, on) => { a.dishes[r.id] = toggle(a.dishes[r.id], v, on, dOpts); }, true));
          }));
        }
        case 'dishes': return null; // drawn with where
        case 'b3': {
          const picked = q.options.filter((o) => (a.b2 || []).includes(o.value));
          if (picked.length < 2) return null;
          return wrap(pills('b3', picked, (v) => a.b3 === v, (v) => { a.b3 = v; }));
        }
        case 'c4why': if (a.c4 !== 'partly' && a.c4 !== 'gaveup') return null; break;
        case 'd4what': if (a.d4 !== 'yes') return null; break;
        default:
      }
      if (q.type === 'grid') return wrap(gridOf(q, q.rows));
      if ((q.type === 'multi' || q.type === 'choice' || q.type === 'scale') && !(q.options || []).length) return null;
      if (q.type === 'multi') {
        return wrap(pills(q.id, q.options, (v) => (a[q.id] || []).includes(v), (v, on) => {
          a[q.id] = toggle(a[q.id], v, on, q.options);
          if (q.id === 'b2') { if (a.b2.length === 1) a.b3 = a.b2[0]; else if (!a.b2.includes(a.b3)) delete a.b3; draw(); }
        }, true));
      }
      if (q.type === 'choice' || q.type === 'scale') {
        return wrap(pills(q.id, q.options, (v) => a[q.id] === v, (v) => { a[q.id] = v; if (q.id === 'c4' || q.id === 'd4') draw(); }));
      }
      if (q.type === 'text') {
        return wrap(h('input', { type: 'text', value: a[q.id] || '', maxLength: 300, 'aria-label': q.prompt, oninput: (e) => { a[q.id] = e.target.value; } }));
      }
      return null;
    }

    // A question this view can't draw (say, one added after this copy of the view was cached) is
    // left out rather than stopping the whole part, so Next always works.
    function safeQuestion(q) {
      try { return question(q); } catch (e) { return null; }
    }

    function answersOut() {
      const out = {};
      for (const [k, v] of Object.entries(a)) {
        if (v == null || v === '') continue;
        if (typeof v === 'string') { if (v.trim()) out[k] = v.trim(); continue; }
        if (Array.isArray(v)) { if (v.length) out[k] = v; continue; }
        if (typeof v === 'object') { const e = Object.entries(v).filter(([, x]) => x != null && !(Array.isArray(x) && !x.length)); if (e.length) out[k] = Object.fromEntries(e); continue; }
        out[k] = v;
      }
      const qs = sections.flatMap((s) => s.questions);
      for (const k of ['a2', 'c2', 'where', 'dishes']) if (out[k]) { const q = qs.find((x) => x.id === k); const f = new Set((q ? rowsFor(q) : []).map((r) => r.id)); for (const id of Object.keys(out[k])) if (!f.has(id)) delete out[k][id]; if (!Object.keys(out[k]).length) delete out[k]; }
      if (!['partly', 'gaveup'].includes(out.c4)) delete out.c4why;
      if (out.d4 !== 'yes') delete out.d4what;
      if (out.b3 && !(out.b2 || []).includes(out.b3)) delete out.b3;
      return out;
    }

    function draw() {
      // Answering can redraw the part (a follow-up appears): keep focus on the same answer.
      const act = document.activeElement;
      const keep = act && box.contains(act) && act.name ? [act.name, act.value] : null;
      drawPart();
      if (keep) { const el = [...box.querySelectorAll('input')].find((i) => i.name === keep[0] && i.value === keep[1]); if (el) el.focus({ preventScroll: true }); }
    }
    function drawPart() {
      const s = sections[qStep];
      const last = qStep === sections.length - 1;
      errEl = h('p', { class: 'err', role: 'alert' });
      const next = () => {
        if (s.id === 'A' && a1Rows.some((r) => a.a1[r.id] == null)) { errEl.textContent = 'Pick a number for every food in the first question (0 is fine).'; const miss = a1Rows.find((r) => a.a1[r.id] == null); const el = miss && box.querySelector(`input[name="a1-${miss.id}"]`); if (el) el.focus(); return; }
        if (last) { callTool('recommend_plan', { answers: answersOut(), today: localDate() }, 'filled in the questionnaire'); return; }
        qStep += 1;
        try { draw(); glide(); } catch (e) { qStep -= 1; draw(); errEl.textContent = 'Something went wrong showing the next part. You can answer in the chat instead.'; }
      };
      saveDraft();
      box.replaceChildren(...[
        h('div', { class: 'progress', role: 'img', 'aria-label': `Part ${qStep + 1} of ${sections.length}` }, sections.map((x, i) => h('span', { class: i <= qStep ? 'done' : '' }))),
        h('p', { class: 'steps' }, `Part ${qStep + 1} of ${sections.length}`),
        h('h1', {}, s.title), s.intro && h('p', { class: 'muted' }, s.intro),
        ...s.questions.map(safeQuestion),
        errEl,
        h('div', { class: 'nav' },
          qStep > 0 && h('button', { class: 'secondary', onclick: () => { qStep -= 1; draw(); glide(); } }, 'Back'),
          h('button', { class: 'next', onclick: next }, last ? 'Get my plan' : 'Next')),
        h('p', { class: 'muted kbd-hint' }, 'Keyboard: Tab moves between questions, Space or arrow keys choose, Enter goes on.'),
        qStep === 0 && h('p', { class: 'muted' }, 'Only the first question is needed; skip anything else. You can also answer in the chat instead.'),
        short && qStep === 0 && h('p', {}, h('button', { class: 'secondary', onclick: fullVersion }, 'Answer a few more for a better fit')),
      ].filter(Boolean));
    }
    // Switches to the full questionnaire; the answers so far carry over.
    async function fullVersion() {
      try {
        const r = await request('tools/call', { name: 'get_questionnaire', arguments: { version: 'full' } });
        if (r && !r.isError) show(r);
      } catch (e) { errEl.textContent = 'That didn’t load. You can also answer in the chat.'; }
    }
    draw();
    return box;
  }

  function ideasLine(ideas, dishIdeas) {
    if (dishIdeas && dishIdeas.length) {
      return h('div', {}, h('p', {}, 'Have whatever you like in its place. Some ideas for how you usually have it:'),
        h('ul', {}, dishIdeas.map((d) => h('li', {}, `${d.dish}: `, join(d.ideas.map((x) => (x.recipe ? link(x.idea, x.recipe) : x.idea)), 'or'), '.'))));
    }
    return h('p', {}, 'Have whatever you like in its place. A few ideas: ', join((ideas || []).map((x) => (x.recipe ? link(x.idea, x.recipe) : x.idea))), '.');
  }

  function planView(p, guide) {
    let rejecting = false;
    const box = h('div');
    const draw = () => {
      box.replaceChildren(
        h('div', { class: 'card main' },
          h('p', { class: 'muted' }, 'Your next two weeks'),
          h('h1', {}, p.headline),
          ideasLine(p.ideas, p.dish_ideas),
          p.impact && h('p', {}, p.impact),
          (p.notes || []).map((n) => h('p', {}, n)),
          rejecting
            ? reasonPicker((reason) => callTool('adjust_plan', { reason }, 'asked for another option'), () => { rejecting = false; draw(); })
            : h('button', { class: 'link', onclick: () => { rejecting = true; draw(); } }, 'Not for me right now')),
        p.support && h('div', { class: 'card' }, h('h3', {}, p.support.title), h('ul', {}, (p.support.tips || []).map((t) => h('li', {}, withLinks(t)))), p.support.extra && h('p', { class: 'muted' }, p.support.extra),
          guide && guide.nutrition && h('p', { class: 'muted' }, guide.nutrition)),
        askNextView(p.ask_next));
    };
    draw();
    return box;
  }

  // Tap to ask the assistant in the chat: sends the question as the person's own message.
  function askNextView(qs) {
    if (!qs || !qs.length) return null;
    const note = h('p', { class: 'muted', role: 'status' });
    // Hosts built on the MCP Apps SDK take content as a list of blocks; the spec's text shows a single
    // block. Send the list first and fall back to the single block if the host rejects it.
    const ask = (q) => {
      const text = { type: 'text', text: q };
      note.textContent = 'Sending…';
      request('ui/message', { role: 'user', content: [text] })
        .catch(() => request('ui/message', { role: 'user', content: text }))
        .then(() => { note.textContent = 'Asked in the chat.'; })
        .catch(async (e) => {
          // The app won't post it for us: tell the assistant what they picked, and copy it so they can paste it.
          request('ui/update-model-context', { content: [{ type: 'text', text: `In the Sprig view, the person tapped this question to ask next: “${q}”. If their next message is short (like “yes” or “that one”), answer this question.` }] }).catch(() => {});
          let copied = false;
          try { await navigator.clipboard.writeText(q); copied = true; } catch (err) { /* clipboard blocked in this frame */ }
          const why = e && e.message ? ` (${e.message})` : '';
          note.textContent = copied
            ? `Copied. Paste it in the chat to ask it.${why ? ` This app doesn’t let Sprig post it for you${why}.` : ''}`
            : `This app doesn’t let Sprig post it for you${why}. Type it in the chat, or just say “yes”: “${q}”`;
        });
    };
    return h('div', { class: 'card asknext' }, h('h3', {}, 'Ask next'),
      h('div', { class: 'pills' }, qs.map((q) => h('button', { class: 'secondary', onclick: () => ask(q) }, q))), note);
  }

  function reasonPicker(onPick, onCancel) {
    const reasons = [['hard', 'Too hard'], ['keep', 'I don’t want to give up that food'], ['routine', 'Doesn’t fit my routine']];
    return h('div', {}, h('p', {}, h('strong', {}, 'What’s the main reason?')),
      reasons.map(([v, l]) => h('button', { class: 'secondary', onclick: () => onPick(v) }, l)),
      h('button', { class: 'link', onclick: onCancel }, 'Cancel'));
  }

  function menuView(menu, onPick) {
    return h('div', { class: 'card main' }, h('h1', {}, 'Pick the change you’d like to try'), h('p', { class: 'muted' }, 'Each one is for two weeks.'),
      menu.map((m) => h('div', { class: 'row' }, h('p', { class: 'muted' }, m.label),
        m.choices.map((c) => h('button', { class: 'secondary', onclick: () => onPick(c.menu_pick) }, cap(c.dose))))));
  }

  function nextChangeView(sc, result) {
    if (sc.status === 'rate_ease') {
      const ratings = {};
      const btn = h('button', { disabled: true, onclick: () => callTool('next_change', { ease_ratings: ratings }, 'rated how hard each food would be') }, 'Show me the next change');
      return h('div', { class: 'card' }, h('h2', {}, 'How hard would it be to skip each of these for two weeks now?'), h('p', { class: 'muted' }, '1 = very easy, 5 = very hard.'),
        sc.foods.map((f) => h('div', { class: 'row' }, h('p', {}, f.label), [1, 2, 3, 4, 5].map((n) => h('label', { class: 'opt' },
          h('input', { type: 'radio', name: `ease-${f.id}`, value: n, onchange: () => { ratings[f.id] = n; btn.disabled = sc.foods.some((x) => ratings[x.id] == null); } }), n)))),
        btn);
    }
    if (sc.status === 'proposal') {
      let rejecting = false;
      const box = h('div');
      const draw = () => box.replaceChildren(h('div', { class: 'card main' },
        h('p', { class: 'muted' }, sc.proposal.step_up ? 'Your next step' : 'Your next change'),
        h('h1', {}, sc.proposal.headline),
        sc.proposal.tip ? h('p', {}, sc.proposal.tip) : ideasLine(sc.proposal.ideas),
        h('button', { onclick: () => callTool('next_change', { action: 'start' }, 'started the next change') }, 'Start this change'),
        rejecting
          ? reasonPicker((reason) => callTool('next_change', { action: 'not_for_me', reason }, 'asked for another option'), () => { rejecting = false; draw(); })
          : h('div', {}, h('button', { class: 'link', onclick: () => { rejecting = true; draw(); } }, 'Not for me right now'))));
      draw();
      return box;
    }
    if (sc.status === 'menu') return menuView(sc.menu, (pick) => callTool('next_change', { action: 'menu_pick', menu_pick: pick }, 'picked from the menu'));
    // The tool's text is written for the model, so the view uses its own words.
    const done = {
      started: [`For the next 14 days, ${sc.change}.`, 'It’s added to your weekly check-ins, alongside your other changes.'],
      notyet: ['No problem.', 'Sprig will ask again after two more weekly check-ins.'],
      happy: ['That’s great.', 'Sprig won’t suggest new changes. You can ask to add one any time.'],
      nothing_left: ['Everything on the list is plant-based for you now.', 'That’s a big change. Well done.'],
      already_plant_based: ['You already eat none of the foods Sprig plans for.', 'There’s nothing to swap. Ask in the chat for other ways to go further.'],
    }[sc.status] || ['Done.'];
    return h('div', {},
      h('div', { class: 'card main' }, sc.status === 'started' && h('p', { class: 'muted' }, 'Your new change'), h('h1', {}, done[0]), h('p', {}, done[1])),
      sc.next_check_in && checkInForm(sc.next_check_in, true));
  }

  function checkInResultView(sc) {
    const s = sc.smaller_steps || [];
    return h('div', {},
      h('div', { class: 'card main' }, h('h1', {}, `Week ${sc.week} check-in`),
        sc.feedback.filter((f) => !/call next_change|Ask: “Ready/.test(f)).map((f) => h('p', {}, f)),
        s.map((x) => h('button', { class: 'secondary', onclick: () => callTool('adjust_plan', { smaller: x.change_id }, 'switched to a smaller step') }, `Switch to: ${x.dose}`))),
      askNextView(sc.ask_next),
      sc.offer_next_change && h('div', { class: 'card main' }, h('h2', {}, 'You’ve stuck with this for two weeks. Ready to add another change?'),
        h('button', { onclick: () => callTool('next_change', { answer: 'yes' }, 'said yes to another change') }, 'Yes'),
        h('button', { class: 'secondary', onclick: () => callTool('next_change', { answer: 'not_yet' }, 'said not yet') }, 'Not yet'),
        h('button', { class: 'secondary', onclick: () => callTool('next_change', { answer: 'happy' }, 'said they’re happy where they are') }, 'I’m happy where I am')),
      checkInForm(sc.next_check_in, true));
  }

  function progressView(sc) {
    return h('div', {},
      h('div', { class: 'card main' }, h('h1', {}, 'Your Sprig progress'),
        h('p', {}, `${sc.foods_plant_based.done} of ${sc.foods_plant_based.total} foods are fully plant-based for you`, sc.servings_replaced_per_week ? `, and about ${sc.servings_replaced_per_week} servings a week are swapped for plant foods.` : '.'),
        h('ul', {}, sc.changes.map((c) => h('li', {}, cap(c.change), h('span', { class: 'muted' }, ` · since ${niceDate(c.since)} · week ${c.week}${c.habit ? ' · now a habit' : ''}`))))),
      sc.plan && h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Your first change'), h('p', {}, sc.plan.headline), ideasLine(sc.plan.ideas)),
      checkInForm(sc.next_check_in, true));
  }

  // The weekly check-in form, built from next_check_in.questions.
  function checkInForm(next, collapsed) {
    if (!next || !next.questions) return null;
    const box = h('div', { class: 'card' });
    const answers = { stick: {}, ease: {}, more: new Set(), hardest: new Set() };
    const drawClosed = () => box.replaceChildren(h('p', {}, `Next check-in: ${niceDate(next.date)}. `, h('button', { class: 'secondary', onclick: drawOpen }, 'Check in now')));
    function drawOpen() {
      const submit = h('button', { disabled: true, onclick: () => {
        const q = Object.fromEntries(next.questions.map((x) => [x.id, x]));
        const ids = q['changes[].stick'].for_changes.map((c) => c.change_id);
        const args = { date: localDate(), changes: ids.map((id) => ({ change_id: id, stick: answers.stick[id], ...(answers.ease[id] != null ? { ease: answers.ease[id] } : {}) })), more: answers.more.size ? [...answers.more] : ['none'] };
        if (answers.hardest.size) args.hardest = [...answers.hardest];
        if (answers.sustain) args.sustain = answers.sustain;
        callTool('check_in', args, 'filled in the weekly check-in');
      } }, 'See how it’s going');
      const ready = () => {
        const q = Object.fromEntries(next.questions.map((x) => [x.id, x]));
        const stickOk = q['changes[].stick'].for_changes.every((c) => answers.stick[c.change_id] != null);
        submit.disabled = !(stickOk && answers.moreAnswered);
      };
      const parts = next.questions.map((q) => {
        if (q.id === 'changes[].stick' || q.id === 'changes[].ease') {
          const key = q.id === 'changes[].stick' ? 'stick' : 'ease';
          const opts = key === 'stick' ? q.options.map((o) => [o.value, o.label]) : [1, 2, 3, 4, 5].map((n) => [n, String(n)]);
          return h('fieldset', {}, h('legend', {}, q.ask), q.for_changes.map((c) => h('div', { class: 'row' },
            q.for_changes.length > 1 || key === 'ease' ? h('p', { class: 'muted' }, cap(c.change)) : null,
            opts.map(([v, l]) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: `${key}-${c.change_id}`, value: v, onchange: () => { answers[key][c.change_id] = Number(v); ready(); } }), l)))));
        }
        if (q.id === 'more') {
          // No / Yes first; after Yes, the foods to tick.
          const foods = h('div', { hidden: true }, q.options.filter((o) => o.value !== 'none').map((o) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', value: o.value, onchange: (e) => {
            if (e.target.checked) answers.more.add(o.value); else answers.more.delete(o.value);
            answers.moreAnswered = answers.more.size > 0; ready();
          } }), o.label)));
          const yn = (v, l) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'more-yn', value: v, onchange: () => {
            foods.hidden = v === 'no';
            if (v === 'no') { answers.more.clear(); foods.querySelectorAll('input').forEach((x) => { x.checked = false; }); }
            answers.moreAnswered = v === 'no' || answers.more.size > 0; ready();
          } }), l);
          return h('fieldset', {}, h('legend', {}, q.ask), yn('no', 'No'), yn('yes', 'Yes'), foods);
        }
        if (q.id === 'hardest') {
          return h('fieldset', {}, h('legend', {}, q.ask), q.options.map((o) => h('label', { class: 'opt' }, h('input', { type: 'checkbox', value: o.value, onchange: (e) => {
            if (o.value === 'nothing' && e.target.checked) { answers.hardest.clear(); e.target.closest('fieldset').querySelectorAll('input').forEach((x) => { if (x !== e.target) x.checked = false; }); }
            else if (e.target.checked) { const n = e.target.closest('fieldset').querySelector('input[value=nothing]'); if (n) { n.checked = false; answers.hardest.delete('nothing'); } }
            if (e.target.checked) answers.hardest.add(o.value); else answers.hardest.delete(o.value);
          } }), o.label)));
        }
        return h('fieldset', {}, h('legend', {}, q.ask), q.options.map((o) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: q.id, value: o.value, onchange: () => { answers[q.id] = o.value; } }), o.label)));
      });
      box.replaceChildren(h('h2', {}, 'Weekly check-in'), ...parts, submit, h('button', { class: 'link', onclick: drawClosed }, 'Not now'));
    }
    if (collapsed) drawClosed(); else drawOpen();
    return box;
  }
}

// __name: Cloudflare's bundler (esbuild keepNames) can add __name(...) calls inside viewMain, so the
// inlined copy needs a stand-in.
export function viewHtml() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sprig</title><style>${CSS}</style></head><body><div id="app"><main><p class="muted">Loading your plan…</p></main></div><script>var __name = function (f) { return f; };(${viewMain.toString()})();</script></body></html>`;
}

function fnv1a(str) {
  let x = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) { x ^= str.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; }
  return x.toString(36);
}
export const VIEW_URI = `${VIEW_BASE}-${fnv1a(viewHtml())}`;
// Addresses from before the renames (ui://plantnight/app…, ui://fortnight/app…) are still served, for apps that kept them.
// (The draft and plan storage keys keep their older names, so nothing saved is lost.)
export const isViewUri = (uri) => typeof uri === 'string' && [VIEW_BASE, 'ui://fortnight/app', 'ui://plantnight/app'].some((b) => uri === b || uri.startsWith(`${b}-`));
