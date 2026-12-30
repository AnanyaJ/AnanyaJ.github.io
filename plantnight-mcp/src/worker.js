// Sprig MCP connector: a stateless MCP server (Streamable HTTP, JSON responses) on Cloudflare Workers.
// No dependencies, no storage, and request bodies are never logged.
import { TOOLS, InputError } from './tools.js';
import { INSTRUCTIONS, PROMPTS, METHOD_TEXT, QUESTIONNAIRE, SHORT_QUESTIONNAIRE, FOLLOW_UPS, SHORT_TIPS, ASKING_TIPS, cite } from './content.js';
import { eatingGuidelinesReference } from './guidelines.js';
import { VIEW_URI, VIEW_MIME, VIEW_TOOLS, viewHtml, isViewUri } from './view.js';

export const SERVER_INFO = { name: 'Sprig', title: 'Sprig', version: '1.0.0', websiteUrl: 'https://sprigforward.com/',
  icons: [{ src: 'https://sprigforward.com/icon-512.png', mimeType: 'image/png', sizes: ['512x512'] }] };
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_BODY = 64 * 1024;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID, Authorization',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

const RESOURCES = [
  { uri: 'sprig://method', name: 'method', title: 'How Sprig works', description: 'The evidence summary and references behind the method.', mimeType: 'text/markdown',
    read: () => cite(METHOD_TEXT).text },
  { uri: 'sprig://questionnaire', name: 'questionnaire', title: 'Sprig questionnaire', description: 'Both versions with answer options: the short one (core questions and follow-ups) and the full one.', mimeType: 'application/json',
    read: () => JSON.stringify({ short: { sections: SHORT_QUESTIONNAIRE, follow_ups: FOLLOW_UPS, asking_tips: SHORT_TIPS }, sections: QUESTIONNAIRE, asking_tips: ASKING_TIPS }, null, 1) },
  { uri: 'sprig://guidelines', name: 'guidelines', title: 'Eating guidelines', description: 'The full eating rules and what each level allows.', mimeType: 'text/markdown',
    read: eatingGuidelinesReference },
];

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

export async function handleRpc(msg, track = () => {}) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg?.id, -32600, 'Invalid request');
  const { id, method, params = {} } = msg;
  if (id === undefined) return null; // a notification: nothing to answer
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize': {
      track('connect', params.clientInfo?.name);
      const asked = params.protocolVersion;
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[1],
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping': return ok({});
    case 'tools/list':
      // Tools with an interactive view (MCP Apps) point to it in _meta.ui; apps without MCP Apps ignore it.
      return ok({ tools: TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({
        name, title, description, inputSchema, annotations,
        // Both the current key and the older flat "ui/resourceUri" one, as the official MCP Apps SDK sets them.
        ...(VIEW_TOOLS.includes(name) ? { _meta: { ui: { resourceUri: VIEW_URI, visibility: ['model', 'app'] }, 'ui/resourceUri': VIEW_URI } } : {}),
      })) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return rpcError(id, -32602, `Unknown tool: ${params.name}`);
      try {
        const { text, data } = await tool.handler(params.arguments || {});
        track('tool', tool.name, 'ok');
        return ok({ content: [{ type: 'text', text }], structuredContent: data });
      } catch (e) {
        if (e instanceof InputError) { track('tool', tool.name, 'input_error'); return ok({ content: [{ type: 'text', text: e.message }], isError: true }); }
        track('tool', tool.name, 'error');
        console.error('tool failed', params.name, e?.stack || String(e)); // no arguments: they can hold answers
        return ok({ content: [{ type: 'text', text: 'Something went wrong in Sprig. Please try again.' }], isError: true });
      }
    }
    case 'prompts/list':
      return ok({ prompts: PROMPTS.map(({ name, title, description, arguments: args }) => ({ name, title, description, arguments: args })) });
    case 'prompts/get': {
      const p = PROMPTS.find((x) => x.name === (['start_plantnight', 'start_fortnight'].includes(params.name) ? 'start_sprig' : params.name));
      if (!p) return rpcError(id, -32602, `Unknown prompt: ${params.name}`);
      const args = params.arguments || {};
      return ok({ description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.text(args) } }] });
    }
    case 'resources/list':
      return ok({ resources: [...RESOURCES.map(({ read, ...r }) => r),
        { uri: VIEW_URI, name: 'view', title: 'Sprig view', description: 'The interactive view (MCP Apps).', mimeType: VIEW_MIME }] });
    case 'resources/templates/list':
      return ok({ resourceTemplates: [] });
    case 'resources/read': {
      if (isViewUri(params.uri)) {
        return ok({ contents: [{ uri: params.uri, mimeType: VIEW_MIME, text: viewHtml(), _meta: { ui: { prefersBorder: true } } }] });
      }
      // Addresses from before the renames (plantnight://, fortnight://) still work.
      const uri = typeof params.uri === 'string' ? params.uri.replace(/^(plantnight|fortnight):\/\//, 'sprig://') : params.uri;
      const r = RESOURCES.find((x) => x.uri === uri);
      if (!r) return rpcError(id, -32002, `Resource not found: ${params.uri}`);
      return ok({ contents: [{ uri: r.uri, mimeType: r.mimeType, text: r.read() }] });
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

// Anonymous usage counts (wrangler.toml [[analytics_engine_datasets]] USAGE): one data point per
// connection or tool call, holding only the event, the app's self-reported name or the tool's name,
// the outcome and Cloudflare's country code. No answers, plan codes, IP addresses or anything that
// links two calls to the same person.
const clean = (s) => String(s ?? '').replace(/[^\w .-]/g, '').slice(0, 64) || 'unknown';
export function tracker(env, request) {
  if (!env.USAGE) return () => {};
  const country = clean(request.cf?.country);
  return (event, name, outcome = '') => {
    try { env.USAGE.writeDataPoint({ indexes: [event], blobs: [event, clean(name), outcome, country], doubles: [1] }); } catch {}
  };
}

const PRIVACY = `Sprig connector

This is the Model Context Protocol endpoint for Sprig, which helps people eat fewer animal products one small change at a time. Add https://<this host>/mcp to an AI app as a custom connector.

Privacy: there are no accounts and no database. Answers pass through the AI app and this server for each request and are not kept. Request bodies are never logged. Sprig keeps anonymous usage counts: which tool was called, which AI app called it (as the app names itself) and the country, with nothing that identifies a person or links one request to another. Progress lives in a plan code that the AI app or the person keeps. The code is compressed, not encrypted, so anyone with it can read the answers in it: keep it private.

Sprig doesn't give medical advice.

Browser version: https://sprigforward.com/
`;

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    if (url.hostname === 'www.sprigforward.com') { url.hostname = 'sprigforward.com'; return Response.redirect(url.toString(), 301); }
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    // Everything but /mcp is the Sprig website (wrangler.toml [assets], the sprig/ folder),
    // so one domain serves both. Without the assets binding (tests, older deploys), a plain-text note.
    if (url.pathname !== '/mcp') {
      if (env.ASSETS) {
        // /start and /checkin are the first page, which then opens the first question or the
        // check-in (sprig/app.js).
        if (url.pathname === '/start/' || url.pathname === '/checkin/') { url.pathname = url.pathname.slice(0, -1); return Response.redirect(url.toString(), 301); }
        if (url.pathname === '/start' || url.pathname === '/checkin') return env.ASSETS.fetch(new Request(new URL('/', url), request));
        return env.ASSETS.fetch(request);
      }
      if (url.pathname === '/' || url.pathname === '/privacy') {
        return new Response(PRIVACY.replace('<this host>', url.host), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      return new Response('Not found', { status: 404 });
    }
    if (request.method === 'GET') return new Response('This server does not offer an event stream. Send JSON-RPC with POST.', { status: 405, headers: { Allow: 'POST, OPTIONS', ...CORS } });
    if (request.method === 'DELETE') return new Response(null, { status: 405, headers: { Allow: 'POST, OPTIONS', ...CORS } });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST, OPTIONS', ...CORS } });

    // Per-IP rate limit (wrangler.toml [[ratelimits]] PER_IP). Approximate and per Cloudflare location;
    // the address is only used as the counter key, never stored or logged.
    if (env.PER_IP) {
      const { success } = await env.PER_IP.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
      if (!success) return new Response(JSON.stringify(rpcError(null, -32000, 'Too many requests. Please wait a minute and try again.')), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '60', ...CORS } });
    }
    if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY) return json(rpcError(null, -32600, 'Request too large'), 413);
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json(rpcError(null, -32600, 'Request too large'), 413);
    let msg;
    try { msg = JSON.parse(raw); } catch { return json(rpcError(null, -32700, 'Parse error'), 400); }

    const track = tracker(env, request);
    if (Array.isArray(msg)) {
      if (!msg.length || msg.length > 20) return json(rpcError(null, -32600, 'Invalid request'), 400);
      const out = (await Promise.all(msg.map((m) => handleRpc(m, track)))).filter(Boolean);
      return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
    }
    const res = await handleRpc(msg, track);
    return res ? json(res) : new Response(null, { status: 202, headers: CORS });
  },
};
