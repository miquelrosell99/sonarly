import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkModuleBoundaries, ALLOWED_CROSS, MODULES, PUBLIC_LEAVES } from './check-web-module-boundaries.mjs';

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
  // playlists (curation) -> playback is an ALLOWED_CROSS pair and must target a PUBLIC_LEAF.
  const playbackLeaf = PUBLIC_LEAVES.find((l) => l.startsWith('features/player/') || l.startsWith('features/songs/'));
  assert.ok(playbackLeaf);
  const targetRel = playbackLeaf.replace(/^features\//, '');
  writeFileSync(join(root, 'web/src/features/playlists/e.ts'), IMPORT('../' + targetRel));
  const { violations } = checkModuleBoundaries(root);
  assert.deepEqual(violations, []);
});

test('the live repository passes its own boundary map and baseline', () => {
  const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
  assert.deepEqual(checkModuleBoundaries(repoRoot), { violations: [], unassigned: [] });
  assert.ok(ALLOWED_CROSS.length > 0);
});

test('cross-context edge to a non-public leaf fails even when ALLOWED_CROSS permits the pair', () => {
  const root = fixture();
  writeFileSync(join(root, 'web/src/features/playlists/e.ts'), IMPORT('../now-playing/internalOnly.js'));
  const { violations } = checkModuleBoundaries(root);
  assert.equal(violations.length, 1);
  assert.match(violations[0], /non-public-leaf/);
});

test('feature barrels, non-kit ui paths, and foundation imports outside kit fail', () => {
  const root = fixture();
  writeFileSync(join(root, 'web/src/features/shell/index.ts'), IMPORT('./Layout.js'));
  writeFileSync(join(root, 'web/src/features/shell/a.ts'), IMPORT('../albums/index.js'));
  writeFileSync(join(root, 'web/src/features/shell/b.ts'), IMPORT('../components/ui/button.js'));
  writeFileSync(join(root, 'web/src/features/shell/c.ts'), IMPORT('react-aria-components'));
  writeFileSync(join(root, 'web/src/features/shell/d.ts'), IMPORT('lucide-react'));
  writeFileSync(join(root, 'web/src/features/shell/e.ts'), IMPORT('@radix-ui/react-dialog'));
  const { violations } = checkModuleBoundaries(root);
  assert.ok(violations.some((v) => v.includes('feature-index-barrel')));
  assert.ok(violations.some((v) => v.includes('barrel-import')));
  assert.ok(violations.some((v) => v.includes('non-kit-ui-import')));
  assert.ok(violations.filter((v) => v.includes('foundation-outside-kit')).length === 2);
  assert.ok(violations.some((v) => v.includes('banned-foundation')));
});

test('kit files may import React Aria and Lucide directly', () => {
  const root = fixture();
  const kitDir = join(root, 'web/src/components/ui/kit');
  mkdirSync(kitDir, { recursive: true });
  writeFileSync(join(kitDir, 'Example.tsx'), IMPORT('react-aria-components') + 'import { Icon } from "lucide-react";\n');
  assert.deepEqual(checkModuleBoundaries(root).violations, []);
});
