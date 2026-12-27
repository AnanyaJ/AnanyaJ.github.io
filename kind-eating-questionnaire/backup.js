// Save and restore Fortnight progress without an account: the saved state is packed into a link
// (after "#restore=", which browsers never send to a server) or a backup file. Pure functions, no DOM.

export const BACKUP_VERSION = 1;

// Old plan codes keep working forever. When the saved format changes: raise BACKUP_VERSION and add an
// upgrade here that turns a backup of the previous version into the next one, e.g.
//   1: (d) => ({ ...d, answers: { ...d.answers, a7: d.answers.a7 ?? 'none' } }),
// checkBackup runs every upgrade from the code's version up, so a version-1 code still opens after
// version 5. Only codes from a newer version (a stale page or connector) are refused.
export const UPGRADES = {};

// What a backup keeps: the answers and everything that follows from them. Screen state (which view
// is open, half-filled forms) is left out.
const KEEP = ['answers', 'plannedAt', 'startDate', 'override', 'ifThen', 'extra', 'weekly', 'pendingEvent', 'choiceLog', 'rejects', 'altShown', 'version'];

export function backupData(state, savedAt = new Date().toISOString()) {
  const out = { v: BACKUP_VERSION, savedAt };
  for (const k of KEEP) if (state[k] !== undefined) out[k] = state[k];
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

// Throws on anything that isn't a Fortnight backup this page can read; upgrades older versions.
export function checkBackup(data, upgrades = UPGRADES, current = BACKUP_VERSION) {
  if (!data || typeof data !== 'object' || !Number.isInteger(data.v) || data.v < 0 || !data.answers || typeof data.answers !== 'object') throw new Error('not a Fortnight backup');
  if (data.v > current) throw new NewerVersionError();
  while (data.v < current) {
    const up = upgrades[data.v];
    if (!up) throw new Error(`no upgrade from version ${data.v}`);
    data = { ...up(data), v: data.v + 1 };
  }
  return data;
}

export class NewerVersionError extends Error {
  constructor() { super('made by a newer version of Fortnight'); this.name = 'NewerVersionError'; }
}

export const restoreLink = (base, code) => `${base}#restore=${code}`;
export const codeFromHash = (hash) => (hash.startsWith('#restore=') ? hash.slice('#restore='.length) : null);
