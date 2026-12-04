// Progress links and backup files. Run with: node --test kind-eating-questionnaire/backup.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupData, encodeBackup, decodeBackup, checkBackup, restoreLink, codeFromHash, BACKUP_VERSION, UPGRADES, NewerVersionError } from './backup.js';

const state = {
  view: 'checkin', step: 3, shownResult: 1, ciDraft: { changes: { c1: { stick: 3 } } }, nextFlow: { stage: 'ease' },
  plannedAt: '2026-12-01', startDate: '2026-12-01', override: { style: 'one', targetId: 'chicken', level: 'three' },
  answers: { a1: { chicken: 3, eggs: 2 }, a2: { chicken: ['lunch'] }, a5: 'chicken stir-fry, omelette', a6: { tofu: 'like' }, c2: { chicken: 4 }, d1: 'pre-action', d2: 'one' },
  extra: [{ id: 'c2', ov: { style: 'one', targetId: 'eggs', level: 'full' }, start: '2026-12-15', stepFor: null }],
  weekly: Array.from({ length: 12 }, (_, i) => ({ date: `2026-12-${String(8 + i).padStart(2, '0')}`, changes: { c1: { stick: 3, c2: 2 }, c2: { stick: 4, c2: 3 } }, more: ['none'], changedSince: false })),
  choiceLog: [{ at: '2026-12-01T10:00:00Z', type: 'reject', reason: 'hard' }],
};

test('a backup keeps progress and leaves out screen state', () => {
  const d = backupData(state, '2026-12-20T12:00:00Z');
  assert.equal(d.v, BACKUP_VERSION);
  assert.deepEqual(d.answers, state.answers);
  assert.deepEqual(d.weekly, state.weekly);
  assert.deepEqual(d.extra, state.extra);
  for (const k of ['view', 'step', 'shownResult', 'ciDraft', 'nextFlow']) assert.ok(!(k in d), k);
});

test('a progress link round-trips and stays short enough to share', async () => {
  const d = backupData(state, '2026-12-20T12:00:00Z');
  const code = await encodeBackup(d);
  assert.match(code, /^[01][A-Za-z0-9_-]+$/, 'URL-safe');
  const link = restoreLink('https://example.org/kind-eating-questionnaire/', code);
  assert.ok(link.length < 4000, `link is ${link.length} characters after 12 weekly check-ins`);
  assert.deepEqual(await decodeBackup(codeFromHash(new URL(link).hash)), d);
});

test('broken links and other files are refused', async () => {
  await assert.rejects(decodeBackup('1abc'));
  assert.throws(() => checkBackup({ hello: 1 }));
  assert.throws(() => checkBackup({ v: BACKUP_VERSION + 1, answers: {} }), /newer version/);
  assert.equal(codeFromHash('#something-else'), null);
});

test('old codes are upgraded step by step, and only newer ones are refused', () => {
  const upgrades = {
    1: (d) => ({ ...d, answers: { ...d.answers, a7: 'none' } }),
    2: (d) => ({ ...d, renamed: d.weekly, weekly: undefined }),
  };
  const v1 = { v: 1, answers: { a1: { chicken: 3 } }, weekly: [{ date: '2026-12-08' }] };
  const out = checkBackup(v1, upgrades, 3);
  assert.equal(out.v, 3);
  assert.equal(out.answers.a7, 'none');
  assert.deepEqual(out.renamed, [{ date: '2026-12-08' }]);
  assert.equal(v1.v, 1, 'the original is left alone');
  assert.equal(checkBackup({ v: 2, answers: {}, weekly: [] }, upgrades, 3).v, 3);
  assert.throws(() => checkBackup({ v: 4, answers: {} }, upgrades, 3), NewerVersionError);
});

test('every version before the current one has an upgrade', () => {
  for (let v = 1; v < BACKUP_VERSION; v++) assert.equal(typeof UPGRADES[v], 'function', `no upgrade from version ${v}`);
});
