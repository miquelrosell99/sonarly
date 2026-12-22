import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkModuleBoundaries, ALLOWED_CROSS, MODULES } from './check-web-module-boundaries.mjs';

test('every MODULES feature dir is assigned at most once', () => {
  const seen = new Set();
  for (const dirs of Object.values(MODULES)) {
    for (const d of dirs) {
      assert.ok(!seen.has(d), `${d} assigned to two contexts`);
      seen.add(d);
    }
  }
  assert.ok(seen.size > 0);
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'web-mod-gate-'));
  const f = (...p) => join(root, 'web/src/features', ...p);
  for (const dir of ['now-playing', 'albums', 'playlists', 'shell', 'admin', 'new-feature']) {
    mkdirSync(f(dir), { recursive: true });
  }
  return root;
}

const IMPORT = (spec) => `export const x = 1;\nimport { y } from "${spec}";\n`;

test('a new cross-context edge outside ALLOWED_CROSS fails (including alias and dynamic imports)', () => {
  assert.ok(!ALLOWED_CROSS.some(([a, b]) => a === 'playback' && b === 'system'));
  const root = fixture();
  writeFileSync(join(root, 'web/src/features/now-playing/a.ts'), IMPORT('../admin/b.js'));
  writeFileSync(
    join(root, 'web/src/features/now-playing/c.ts'),
    `export const load = () => import("@/features/admin/d.js");\n`,
  );
  const { violations, unassigned } = checkModuleBoundaries(root);
  assert.deepEqual(unassigned, ['new-feature']);
  assert.equal(violations.length, 2);
  assert.ok(violations.every((v) => v.includes('playback -> system')));
});

test('within-context, into-shell, and baseline edges pass', () => {
  const root = fixture();
  writeFileSync(join(root, 'web/src/features/now-playing/a.ts'), IMPORT('../albums/b.js'));
  writeFileSync(join(root, 'web/src/features/playlists/c.ts'), IMPORT('../shell/d.js'));
  // playlists (curation) -> now-playing (playback) is a measured ALLOWED_CROSS pair.
  writeFileSync(join(root, 'web/src/features/playlists/e.ts'), IMPORT('../now-playing/f.js'));
  const { violations } = checkModuleBoundaries(root);
  assert.deepEqual(violations, []);
});

test('the live repository passes its own boundary map and baseline', () => {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
  assert.deepEqual(checkModuleBoundaries(repoRoot), { violations: [], unassigned: [] });
  assert.ok(ALLOWED_CROSS.length > 0);
});
