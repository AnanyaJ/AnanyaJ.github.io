// Save and restore Plantnight progress without an account: the saved state is packed into a link
// (after "#restore=", which browsers never send to a server) or a backup file. Pure functions, no DOM.

export const BACKUP_VERSION = 1;

// What a backup keeps: the answers and everything that follows from them. Screen state (which view
// is open, half-filled forms) and the ZIP code are left out.
const KEEP = ['answers', 'plannedAt', 'startDate', 'override', 'ifThen', 'extra', 'weekly', 'pendingEvent', 'choiceLog', 'rejects', 'altShown'];

export function backupData(state, savedAt = new Date().toISOString()) {
  const out = { v: BACKUP_VERSION, savedAt };
  for (const k of KEEP) if (state[k] !== undefined) out[k] = state[k];
  if (state.eo) out.eo = { view: state.eo.view, cuisine: state.eo.cuisine };
  return out;
}

const toB64url = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

// "1" + compressed when the browser can compress, "0" + plain otherwise.
export async function encodeBackup(data) {
  const json = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === 'function') return `1${toB64url(await pipe(json, new CompressionStream('deflate-raw')))}`;
  return `0${toB64url(json)}`;
}

export async function decodeBackup(code) {
  const kind = code[0];
  const bytes = fromB64url(code.slice(1));
  const raw = kind === '1' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes;
  const data = JSON.parse(new TextDecoder().decode(raw));
  return checkBackup(data);
}

// Throws on anything that isn't a Plantnight backup this page can read.
export function checkBackup(data) {
  if (!data || typeof data !== 'object' || typeof data.v !== 'number' || !data.answers || typeof data.answers !== 'object') throw new Error('not a Plantnight backup');
  if (data.v > BACKUP_VERSION) throw new Error('made by a newer version of this page');
  return data;
}

export const restoreLink = (base, code) => `${base}#restore=${code}`;
export const codeFromHash = (hash) => (hash.startsWith('#restore=') ? hash.slice('#restore='.length) : null);
