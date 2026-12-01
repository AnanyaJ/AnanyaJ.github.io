// Progress links and backup files. Run with: node --test kind-eating-questionnaire/backup.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupData, encodeBackup, decodeBackup, checkBackup, restoreLink, codeFromHash, BACKUP_VERSION } from './backup.js';

const state = {
  view: 'checkin', step: 3, shownResult: 1, ciDraft: { changes: { c1: { stick: 3 } } }, nextFlow: { stage: 'ease' },
  plannedAt: '2026-12-01', startDate: '2026-12-01', override: { style: 'one', targetId: 'chicken', level: 'three' },
  answers: { a1: { chicken: 3, eggs: 2 }, a2: { chicken: ['lunch'] }, a5: 'chicken stir-fry, omelette', a6: { tofu: 'like' }, c2: { chicken: 4 }, d1: 'pre-action', d2: 'one' },
  extra: [{ id: 'c2', ov: { style: 'one', targetId: 'eggs', level: 'full' }, start: '2026-12-15', stepFor: null }],
  weekly: Array.from({ length: 12 }, (_, i) => ({ date: `2026-12-${String(8 + i).padStart(2, '0')}`, changes: { c1: { stick: 3, c2: 2 }, c2: { stick: 4, c2: 3 } }, more: ['none'], changedSince: false })),
  choiceLog: [{ at: '2026-12-01T10:00:00Z', type: 'reject', reason: 'hard' }],
  eo: { view: 'sitdown', zip: '94110', cuisine: 'thai' },
};

test('a backup keeps progress and leaves out screen state and the ZIP code', () => {
  const d = backupData(state, '2026-12-20T12:00:00Z');
  assert.equal(d.v, BACKUP_VERSION);
  assert.deepEqual(d.answers, state.answers);
  assert.deepEqual(d.weekly, state.weekly);
  assert.deepEqual(d.extra, state.extra);
  for (const k of ['view', 'step', 'shownResult', 'ciDraft', 'nextFlow']) assert.ok(!(k in d), k);
  assert.deepEqual(d.eo, { view: 'sitdown', cuisine: 'thai' });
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
