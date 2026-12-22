// Self-tests for the reusable fragment-changelog script (run: node --test scripts/changelog.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkChangelog, collectEntries, migrateMonolith } from './changelog.mjs';

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-generator-changelog-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('check detects unbuilt fragments and drifted pages; --write restores sync (prevents stale generated pages)', (t) => {
  const root = tempDir(t);
  const dir = path.join(root, 'docs/changelog/entries/2026-12');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '2026-12-01-0001-a.md'), '- **feat(x): first**\n', 'utf8');
  assert.ok(checkChangelog(root).problems.length > 0);
  checkChangelog(root, 'docs/changelog', { write: true });
  assert.deepEqual(checkChangelog(root).problems, []);
  fs.writeFileSync(path.join(dir, '2026-12-01-0002-b.md'), '- **fix(x): second**\n', 'utf8');
  assert.ok(checkChangelog(root).problems.length > 0);
});

test('fragment validation rejects wrong month folder, # headings, and impossible dates (prevents broken month output)', (t) => {
  const root = tempDir(t);
  const dir = path.join(root, 'docs/changelog/entries/2026-11');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '2026-12-01-0001-a.md'), '- **x**\n', 'utf8');
  fs.writeFileSync(path.join(dir, '2026-11-02-0001-b.md'), '- **x**\n## bad\n', 'utf8');
  fs.writeFileSync(path.join(dir, '2026-11-31-0001-c.md'), '- **x**\n', 'utf8');
  const { errors } = collectEntries(root);
  assert.equal(errors.length, 3);
});

test('migrateMonolith preserves every entry byte-identically across duplicate dates, wrapped lines, groups, and missing dashes, then writes pointer', (t) => {
  const root = tempDir(t);
  const monolith = [
    '# Changelog',
    '',
    'Intro paragraph with context that must survive in the report or git history.',
    '',
    '## 2026-12-02',
    '',
    '- **feat(b): newer same day, hard wrapped line at column',
    'zero.** rest of sentence.',
    '  - Verification: suite green.',
    '',
    '### Group label (web client)',
    '- first group bullet',
    '- second group bullet',
    '',
    '## 2026-12-02',
    '',
    '*fix(c): missing dash bullet.** mechanism body',
    '  - Verification: unit tests.',
    '',
    '## 2026-12-01',
    '',
    '- **fix(a): older day.** body line one',
    '  continued with indent after a blank line',
    '',
    '  indented after blank still part of same item.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), monolith, 'utf8');

  const res = migrateMonolith(root);
  assert.equal(res.fragmentCount, 4, `expected 4 chunks (bullet, group, missing-dash, older-day), got ${res.fragmentCount}`);
  assert.match(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), /^# Changelog\n\nThis project records shipped work \*\*one file per change\*\*/);
  assert.deepEqual(checkChangelog(root).problems, []);

  const dec = fs.readFileSync(path.join(root, 'docs/changelog/2026-12.md'), 'utf8');
  assert.equal((dec.match(/^## 2026-12-02$/gm) || []).length, 1, 'duplicate date headings merged into one');
  assert.ok(dec.includes('zero.** rest of sentence.\n  - Verification: suite green.\n'), 'column-0 wrapped continuation kept verbatim with no blank between items');
  assert.ok(dec.includes('- first group bullet\n- second group bullet'), 'group bullets kept together under their ### label');
  assert.ok(!dec.includes('- - '), 'never double-dash');
  assert.ok(dec.includes('- *fix(c): missing dash bullet.**'), 'dash restored only on missing-dash entry');
  assert.ok(dec.includes('body line one\n  continued with indent after a blank line\n\n  indented after blank still part of same item.'), 'blank-separated continuation preserved verbatim');
  assert.ok(dec.indexOf('newer same day') < dec.indexOf('Group label') && dec.indexOf('Group label') < dec.indexOf('missing dash'), 'encounter order within day preserved');
});

test('failed migration leaves source CHANGELOG.md untouched (no silent data loss on unrecognized format)', (t) => {
  const root = tempDir(t);
  const monolith = '# Changelog\n\n## Keep a Changelog\n\n- not a date heading\n';
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), monolith, 'utf8');
  assert.throws(() => migrateMonolith(root), /non-date/);
  assert.equal(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), monolith);
});
