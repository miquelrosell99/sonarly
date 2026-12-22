import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkGoRings, extractGoImports } from './check-go-rings.mjs';

const MOD = 'example.com/mod/server';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'go-ring-gate-'));
  const s = (...p) => join(root, 'server', ...p);
  mkdirSync(s(), { recursive: true });
  writeFileSync(s('go.mod'), `module ${MOD}\n\ngo 1.23\n`);
  return {
    root,
    write(rel, content) {
      const full = s(...rel.split('/'));
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content);
    },
  };
}

test('clean ring edges pass: platform→platform, domain→platform/sibling, adapter→domain', () => {
  const f = fixture();
  f.write('internal/db/db.go', `package db\nimport "${MOD}/internal/config"\n`);
  f.write('internal/modules/playlists/svc.go', `package playlists\nimport (\n  "${MOD}/internal/db"\n  "${MOD}/internal/modules/auth"\n)\n`);
  f.write('internal/modules/opensubsonic/browsing.go', `package opensubsonic\nimport "${MOD}/internal/modules/playlists"\n`);
  f.write('cmd/sonarly/main.go', `package main\nimport "${MOD}/internal/modules/opensubsonic"\n`);
  const { violations } = checkGoRings(f.root);
  assert.deepEqual(violations, []);
});

test('domain importing opensubsonic is flagged, including in _test.go and subpackages', () => {
  const f = fixture();
  f.write('internal/modules/playlists/svc_test.go', `package playlists\nimport _ "${MOD}/internal/modules/opensubsonic/adapterutil"\n`);
  const { violations } = checkGoRings(f.root);
  assert.equal(violations.length, 1);
  assert.match(violations[0], /domain module must not import opensubsonic/);
});

test('platform importing a domain module or opensubsonic is flagged (alias and dot imports)', () => {
  const f = fixture();
  f.write('internal/db/db.go', `package db\nimport (\n  pl "${MOD}/internal/modules/playlists"\n  . "${MOD}/internal/modules/opensubsonic"\n)\n`);
  const { violations } = checkGoRings(f.root);
  assert.equal(violations.length, 2);
  assert.ok(violations.every((v) => v.startsWith('internal/db/db.go: platform must not import')));
});

test('import extraction ignores commented-out imports and avoids lookalike module prefixes', () => {
  const specs = extractGoImports(`package a\n// import "x/y"\nimport (\n  // "commented/z"\n  a "real/pkg"\n)\nimport b "single/pkg"\n`);
  assert.deepEqual(specs.sort(), ['real/pkg', 'single/pkg']);
  const f = fixture();
  f.write('internal/modules/playlists/svc.go', `package playlists\nimport "${MOD}/internal/modules/opensubsonicfoo"\n`);
  assert.deepEqual(checkGoRings(f.root).violations, []);
});

test('the live repository passes the Go ring gate', () => {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
  const { violations, checkedFiles } = checkGoRings(repoRoot);
  assert.deepEqual(violations, []);
  assert.ok(checkedFiles > 100);
});
