// Self-tests for the Keep a Changelog gate and fragment archive summarizer (node --test scripts/changelog.test.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkChangelog, foldFragmentArchive, summarizeBody } from './changelog.mjs';

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'changelog-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeChangelog(root, body) {
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), body);
}

test('valid Keep a Changelog with Unreleased, version sections, and monthly summary sections passes', (t) => {
  const root = tmpDir(t);
  writeChangelog(root, [
    '# Changelog', '',
    '## [Unreleased]', '',
    '### Added', '', '- **feat(x): thing.** Details.',
    '  - Verification: `pnpm test` green.', '',
    '### Fixed', '', '- Fixed a bug.', '',
    '## [1.2.0] - 2026-12-01', '',
    '### Changed', '', '- Changed default port.', '',
    '## 2026-11', '', '### Fixed', '', '- fix(store): older summarized fix.', '',
  ].join('\n'));
  const res = checkChangelog(root);
  assert.deepEqual(res.problems, []);
  assert.equal(res.ok, true);
  assert.equal(res.versionCount, 1);
});

test('rejects missing Unreleased, non-standard groups, empty groups, stray bullets, bad months, and leftover fragment dirs', (t) => {
  const root = tmpDir(t);
  writeChangelog(root, [
    '# Changelog', '',
    '## [1.0.0] - 2026-13-40', '',
    '- Bullet outside group', '',
    '### Added', '', '',
    '### Improvements', '', '- Nice thing', '',
    '## 2026-13', '', '### Fixed', '', '- Bad month.', '',
    '## Release notes', '',
  ].join('\n'));
  fs.mkdirSync(path.join(root, 'docs/changelog/entries'), { recursive: true });
  const res = checkChangelog(root);
  const text = res.problems.join('\n');
  assert.equal(res.ok, false);
  assert.match(text, /\[Unreleased\]/);
  assert.match(text, /non-standard group/);
  assert.match(text, /no top-level "- " entries/);
  assert.match(text, /outside a "### Added/);
  assert.match(text, /not a real calendar date/);
  assert.match(text, /unexpected '## 2026-13'/);
  assert.match(text, /unexpected '## Release notes'/);
  assert.match(text, /entries\/ still exists/);
});

test('headings and bullets inside fenced code blocks and HTML comments are ignored', (t) => {
  const root = tmpDir(t);
  writeChangelog(root, [
    '# Changelog', '',
    '## [Unreleased]', '',
    '### Fixed', '', '- Fix parsing of docs.', '  ```markdown', '  ## Not a heading', '  ### Also not a group', '- not a bullet', '  ```',
    '<!--', '## [Hidden] - 2026-01-01', '-->', '',
  ].join('\n'));
  assert.deepEqual(checkChangelog(root).problems, []);
});

test('foldFragmentArchive summarizes fragments into monthly categories, preserves Unreleased, and drops Verification noise without .archive files', (t) => {
  const root = tmpDir(t);
  const m10 = path.join(root, 'docs/changelog/entries/2026-10');
  const m11 = path.join(root, 'docs/changelog/entries/2026-11');
  fs.mkdirSync(m10, { recursive: true });
  fs.mkdirSync(m11, { recursive: true });
  fs.writeFileSync(path.join(m10, '2026-10-01-0001-one.md'),
    '- **feat(sync): add delta pull.** Long mechanism explanation that should not dominate the summary.\n  - Verification: `pnpm test`.\n');
  fs.writeFileSync(path.join(m11, '2026-11-02-0001-two.md'),
    '- **fix(store): stop cursor regression.** Cause paragraph.\n  - Verification: tests.\n- perf(query): faster index lookup in plain text.\n');
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'),
    '# Changelog\n\nPointer page to replace.\n\n## [Unreleased]\n\n### Fixed\n\n- Keep my pending unreleased note.\n');

  const res = foldFragmentArchive(root, { write: true });
  assert.deepEqual(res.problems, []);
  assert.equal(res.fragmentCount, 2);
  assert.equal(res.bulletCount, 3);
  assert.equal(res.monthCount, 2);
  assert.ok(res.content.indexOf('## 2026-11') < res.content.indexOf('## 2026-10'), 'newer month appears first');
  assert.ok(res.content.includes('Keep my pending unreleased note.'), 'preserves existing Unreleased entries');
  assert.ok(!res.content.includes('Pointer page to replace'));
  assert.ok(!res.content.includes('Long mechanism explanation'), 'long mechanism prose dropped from summary');
  assert.ok(!res.content.includes('Verification:'), 'Verification sub-bullets omitted from summary');
  fs.rmSync(path.join(root, 'docs/changelog'), { recursive: true });
  assert.deepEqual(checkChangelog(root).problems, []);
});

test('summarizeBody prefers the bold headline and trims oversized bold text at a sentence boundary', () => {
  assert.equal(summarizeBody('**fix(web): stop overlap.** Extra detail here.'), 'fix(web): stop overlap.');
  const longBold = '**' + 'x'.repeat(60) + '. ' + 'y'.repeat(250) + '** rest';
  assert.equal(summarizeBody(longBold).length, 61);
  assert.ok(summarizeBody(longBold).endsWith('.'));
});

test('missing-dash legacy fragments summarize their paragraph instead of failing or lifting mid-sentence bold text', (t) => {
  const root = tmpDir(t);
  const m = path.join(root, 'docs/changelog/entries/2026-09');
  fs.mkdirSync(m, { recursive: true });
  fs.writeFileSync(path.join(m, '2026-09-26-0003-rc1.md'),
    '### v2.0.0-rc1\nComplete server rewrite in Go and cutover. The TS server has **removed** old code.\n');
  const res = foldFragmentArchive(root, { write: true });
  assert.deepEqual(res.problems, []);
  assert.equal(res.bulletCount, 1);
  assert.ok(res.content.includes('- Complete server rewrite in Go and cutover.'), res.content.slice(-500));
});
assert.equal(summarizeBody('**Track-list cover thumbnails:** body.'), 'Track-list cover thumbnails.')

