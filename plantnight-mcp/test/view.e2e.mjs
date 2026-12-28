// End-to-end check of the interactive view, the way a person goes through it in an MCP Apps host.
// Run with: npm run e2e   (needs Playwright; uses the copy in /opt/node-tools if it isn't installed)
//
// A small host page loads the view in a sandboxed iframe (scripts only, no same-origin, like Claude),
// answers its requests with the real tool handlers, and checks that:
//   - every part of the short and the full questionnaire draws, and Next moves on each time;
//   - "Get my plan" calls recommend_plan and the plan card appears with its Ask next buttons;
//   - "How do you usually have it?" sends where and dishes for two foods, and the plan's ideas follow them;
//   - tapping an Ask next button sends a well-formed ui/message;
//   - the page logs no errors;
//   - the keyboard works: Tab and Space after a click, Shift+Tab, arrow keys, Enter;
//   - the plan stays on screen when the host replays the opening call, or reloads the view and replays it.
// Each flow also runs with a host that re-sends the tool result whenever the view updates the
// model's context (as a host that re-renders might), and with the view from an earlier commit
// (E2E_OLD_REF, default HEAD~1) fed today's data, as when an app keeps a cached copy of the view.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { viewHtml } from '../src/view.js';
import { TOOLS } from '../src/tools.js';

let pw;
try { pw = await import('playwright'); } catch { pw = await import('/opt/node-tools/node_modules/playwright/index.js'); }
const chromium = pw.chromium || pw.default.chromium;

const run = async (name, args) => {
  const t = TOOLS.find((x) => x.name === name);
  try { const r = await t.handler(args); return { content: [{ type: 'text', text: r.text }], structuredContent: r.data }; } catch (e) { return { isError: true, content: [{ type: 'text', text: e.message }] }; }
};

async function oldViewHtml(ref) {
  try {
    const src = execFileSync('git', ['show', `${ref}:plantnight-mcp/src/view.js`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const file = join(mkdtempSync(join(tmpdir(), 'fortnight-view-')), 'view.mjs');
    writeFileSync(file, src);
    return (await import(pathToFileURL(file).href)).viewHtml();
  } catch { return null; }
}

const A1 = { Chicken: '6–10', Turkey: '0', Eggs: '3–5', Fish: '1–2', Shrimp: '0', Pork: '3–5', Beef: '3–5', Milk: '11+', Cheese: '3–5' };

async function flow(browser, { html, version, rerender, after, current }) {
  const problems = [];
  const page = await browser.newPage({ viewport: { width: 420, height: 1400 } });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  const sent = [];
  await page.exposeFunction('hostCall', async (method, params) => {
    sent.push([method, params]);
    if (method === 'tools/call') return run(params.name, params.arguments);
    return {};
  });
  // A host that reloads the view needs it on a real origin, so the view's storage works (as on Claude's own view domain).
  const reload = after === 'reload';
  if (reload) await page.route('http://view.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.setContent(`<iframe id=f sandbox="allow-scripts allow-forms${reload ? ' allow-same-origin' : ''}" style="width:400px;height:1300px;border:0"></iframe><script>
    const f = document.getElementById('f'); let last = null;
    window.deliver = (p) => { last = p; f.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: p }, '*'); };
    window.addEventListener('message', async (e) => {
      const m = e.data; if (!m || m.jsonrpc !== '2.0' || m.id == null || !m.method) return;
      const result = await window.hostCall(m.method, m.params);
      f.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result }, '*');
      if (${rerender ? 'true' : 'false'} && m.method === 'ui/update-model-context' && last) setTimeout(() => window.deliver(last), 50);
    });
  </script>`);
  if (reload) await page.evaluate(() => { document.getElementById('f').src = 'http://view.test/'; });
  else await page.evaluate((h) => { document.getElementById('f').srcdoc = h; }, html);
  await page.waitForTimeout(400);
  const opened = await run('get_questionnaire', version ? { version } : {});
  await page.evaluate((p) => window.deliver(p), opened);
  await page.waitForTimeout(300);
  const fr = page.frameLocator('#f');
  const stepText = async () => (await fr.locator('.steps').first().textContent({ timeout: 2000 }).catch(() => null));

  for (const [row, v] of Object.entries(A1)) {
    await fr.locator('.gridrow', { hasText: row }).first().locator('label', { hasText: v }).first().click({ timeout: 2000 }).catch(() => problems.push(`couldn't answer a1 for ${row}`));
  }
  let parts = 0;
  for (let guard = 0; guard < 20; guard += 1) {
    const before = await stepText();
    if (!before) { problems.push('the form disappeared'); break; }
    parts += 1;
    // Answer the first option of every other question on this part, so follow-ups and later parts draw.
    const groups = fr.locator('.q [role=radiogroup], .q [role=group]');
    for (let i = 0; i < await groups.count(); i += 1) {
      const g = groups.nth(i);
      if ((await g.locator('input:checked').count()) === 0) await g.locator('label').first().click({ timeout: 1000 }).catch(() => {});
    }
    const last = await fr.locator('button', { hasText: 'Get my plan' }).count();
    if (last) { await fr.locator('button', { hasText: 'Get my plan' }).click({ timeout: 3000 }).catch(() => problems.push(`couldn't press Get my plan on ${before}`)); break; }
    await fr.locator('button', { hasText: /^Next$/ }).click({ timeout: 2000 }).catch(() => problems.push(`no Next button on ${before}`));
    await page.waitForTimeout(rerender ? 200 : 50);
    const after = await stepText();
    if (after === before) { problems.push(`Next did nothing on ${before}`); break; }
  }
  await page.waitForTimeout(500);
  const rec = sent.find(([m, p]) => m === 'tools/call' && p.name === 'recommend_plan');
  if (!rec) problems.push('recommend_plan was never called');
  // "How do you usually have it?": two foods, each with where and in what, and the plan's ideas follow them.
  if (rec && current) {
    const { where, dishes } = rec[1].arguments.answers;
    if (Object.keys(where || {}).length !== 2 || Object.keys(dishes || {}).length !== 2) problems.push(`where/dishes not sent for two foods: ${JSON.stringify({ where, dishes })}`);
    else if (!(await fr.locator('.card.main li').count().catch(() => 0))) problems.push('the plan shows no ideas for how they usually have the food');
  }
  // After the plan: a host that replays the call the view was opened for (with a field changed), or
  // reloads the view and replays it. Either way the plan should stay on screen, not the form.
  if (after === 'replay') {
    await page.evaluate((p) => window.deliver({ ...p, _meta: { replayed: true } }), opened);
    await page.waitForTimeout(300);
  }
  if (after === 'reload') {
    await page.evaluate(() => { const f = document.getElementById('f'); f.src = 'about:blank'; setTimeout(() => { f.src = 'http://view.test/'; }, 50); });
    await page.waitForTimeout(600);
    await page.evaluate((p) => window.deliver(p), opened);
    await page.waitForTimeout(400);
  }
  if (after && await fr.locator('.steps').count().catch(() => 0)) problems.push(`after a ${after}, the form came back instead of the plan`);
  const asks = fr.locator('.asknext button');
  if (await asks.count().catch(() => 0)) {
    await asks.first().click({ timeout: 3000 }).catch(() => problems.push('couldn’t press an Ask next button'));
    await page.waitForTimeout(200);
    const msg = sent.find(([m]) => m === 'ui/message');
    const ok = msg && msg[1].role === 'user' && (Array.isArray(msg[1].content) ? msg[1].content : [msg[1].content]).every((c) => c.type === 'text' && c.text);
    if (!ok) problems.push(`Ask next sent a bad ui/message: ${JSON.stringify(msg)}`);
  } else if (!problems.length) problems.push('no plan card with Ask next buttons');
  await page.close();
  return { parts, problems };
}

// Keyboard: click an answer, then Tab and Space should pick the next food's first answer; Shift+Tab
// goes back a food; Enter on a part with every food answered moves on.
async function keyboard(browser, html) {
  const problems = [];
  const page = await browser.newPage({ viewport: { width: 420, height: 1400 } });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  await page.exposeFunction('hostCall', async (method, params) => (method === 'tools/call' ? run(params.name, params.arguments) : {}));
  await page.setContent(`<iframe id=f sandbox="allow-scripts allow-forms" style="width:400px;height:1300px;border:0"></iframe><script>
    const f = document.getElementById('f');
    window.deliver = (p) => f.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: p }, '*');
    window.addEventListener('message', async (e) => { const m = e.data; if (!m || m.id == null || !m.method) return; const result = await window.hostCall(m.method, m.params); f.contentWindow.postMessage({ jsonrpc: '2.0', id: m.id, result }, '*'); });
  </script>`);
  await page.evaluate((h) => { document.getElementById('f').srcdoc = h; }, html);
  await page.waitForTimeout(400);
  await page.evaluate((p) => window.deliver(p), await run('get_questionnaire', {}));
  await page.waitForTimeout(300);
  const frame = page.frames()[1];
  const fr = page.frameLocator('#f');
  const picked = () => frame.evaluate(() => Object.fromEntries([...document.querySelectorAll('.gridrow input:checked')].map((i) => [i.name, i.value])));
  await fr.locator('.gridrow').nth(0).locator('label').nth(2).click();
  await page.keyboard.press('Tab'); await page.keyboard.press('Space');
  const second = await frame.evaluate(() => document.querySelectorAll('.gridrow')[1].querySelector('input').name);
  if (!(await picked())[second]) problems.push(`Tab then Space after a click didn't answer the second food (${JSON.stringify(await picked())})`);
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('ArrowRight');
  const first = await frame.evaluate(() => document.querySelector('.gridrow input').name);
  if ((await picked())[first] !== '6–10') problems.push(`Shift+Tab then an arrow key didn't change the first food (${(await picked())[first]})`);
  for (let i = 0; i < 20; i += 1) { await page.keyboard.press('Tab'); await page.keyboard.press('Space'); if (await frame.evaluate(() => document.activeElement.tagName === 'BUTTON')) break; }
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const step = await fr.locator('.steps').first().textContent().catch(() => '');
  if (!/Part 2/.test(step)) problems.push(`Enter didn't move on to part 2 (${step})`);
  await page.close();
  return problems;
}

const oldRef = process.env.E2E_OLD_REF || 'HEAD~1';
const oldHtml = await oldViewHtml(oldRef);
const browser = await chromium.launch();
let failed = 0;
const cases = [
  ['short', { html: viewHtml(), current: true }],
  ['full', { html: viewHtml(), version: 'full', current: true }],
  ['short, host re-renders on context updates', { html: viewHtml(), rerender: true }],
  ['full, host re-renders on context updates', { html: viewHtml(), version: 'full', rerender: true }],
  ['short, host replays the form after the plan', { html: viewHtml(), after: 'replay' }],
  ['short, host reloads the view after the plan', { html: viewHtml(), after: 'reload' }],
  ...(oldHtml ? [[`short, cached view from ${oldRef}`, { html: oldHtml }], [`full, cached view from ${oldRef}`, { html: oldHtml, version: 'full' }]] : []),
];
for (const [name, opts] of cases) {
  const { parts, problems } = await flow(browser, opts);
  if (problems.length) failed += 1;
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${name} (${parts} parts)${problems.map((p) => `\n     - ${p}`).join('')}`);
}
{
  const problems = await keyboard(browser, viewHtml());
  if (problems.length) failed += 1;
  console.log(`${problems.length ? 'FAIL' : 'ok  '} keyboard: click, Tab, Space, Shift+Tab, arrows, Enter${problems.map((p) => `\n     - ${p}`).join('')}`);
}
await browser.close();
process.exit(failed ? 1 : 0);
