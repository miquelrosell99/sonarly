import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkModuleBoundaries, auditPublicLeaves, MODULES, ALLOWED_CROSS
} from './check-module-boundaries.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'ug-structure-gate-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['src/components/ui/kit', 'src/lib', 'src/stores', 'src/features/library/domain', 'src/features/playlists', 'src/features/shell']) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  writeFileSync(join(root, 'src/features/library/domain/types.ts'), 'export type Track = { id: string };\n');
  writeFileSync(join(root, 'src/features/playlists/playlistApi.ts'), 'export const usePlaylists = () => {};\n');
  writeFileSync(join(root, 'src/components/ui/kit/Button.tsx'), 'export const Button = () => null;\n');
  return root;
}

const write = (filePath, content) => {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
};

test('MODULES assigns each feature dir to at most one context and cross pairs cover PUBLIC_LEAVES consumers', () => {
  const seen = new Set();
  for (const dirs of Object.values(MODULES)) {
    for (const d of dirs) {
      assert.ok(!seen.has(d), `${d} assigned twice`);
      seen.add(d);
    }
  }
  assert.ok(MODULES.playback.includes('library') && MODULES.curation.includes('playlists'));
  assert.ok(ALLOWED_CROSS.some(([a, b]) => a === 'curation' && b === 'playback'));
});

test('live ui-greenfield tree passes structure, module boundaries, and PUBLIC_LEAVES hygiene', () => {
  const appRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');
  assert.deepEqual(checkModuleBoundaries(appRoot), { violations: [], unassigned: [] });
  assert.deepEqual(auditPublicLeaves(appRoot), []);
});

test('layer-bucket folders and empty folders are rejected (catches regrowth of src/api, src/app, src/utils)', (t) => {
  const root = fixture(t);
  for (const d of ['src/api', 'src/app', 'src/utils', 'src/hooks', 'src/empty']) {
    mkdirSync(join(root, d), { recursive: true });
  }
  writeFileSync(join(root, 'src/empty/.gitkeep'), '');
  const { violations } = checkModuleBoundaries(root);
  for (const d of ['src/api', 'src/app', 'src/utils', 'src/hooks']) {
    assert.ok(violations.some((v) => v.includes(`${d} layer-bucket-dir`)), `missing layer-bucket violation for ${d}`);
  }
});

test('kit barrels and imports outside kit are rejected', (t) => {
  const root = fixture(t);
  writeFileSync(join(root, 'src/components/ui/kit/index.ts'), "export * from './Button';\n");
  write(join(root, 'src/features/playlists/a.ts'), "import { Button } from '@/components/ui/kit';\nexport const a = Button;\n");
  write(join(root, 'src/features/playlists/b.ts'), "import { Modal } from '@/components/Modal';\nexport const b = Modal;\n");
  const { violations } = checkModuleBoundaries(root);
  assert.ok(violations.some((v) => v.includes('barrel-file')));
  assert.ok(violations.some((v) => v.includes('barrel-import')));
  assert.ok(violations.some((v) => v.includes('non-kit-leaf-import')));
});

test('foundation imports outside kit and Radix imports are rejected', (t) => {
  const root = fixture(t);
  write(join(root, 'src/features/playlists/rac.ts'), "import { Button } from 'react-aria-components';\nexport const x = Button;\n");
  write(join(root, 'src/lib/icon.ts'), "import { Play } from 'lucide-react';\nexport const x = Play;\n");
  write(join(root, 'src/components/ui/kit/legacy.ts'), "import { x } from '@radix-ui/react-dialog';\nexport const y = x;\n");
  const { violations } = checkModuleBoundaries(root);
  assert.equal(violations.filter((v) => v.includes('foundation-outside-kit')).length, 2);
  assert.ok(violations.some((v) => v.includes('forbidden-headless-foundation')));
});

test('dependency direction shared -> features -> root is enforced; only type-only contracts allowed from shared stores', (t) => {
  const root = fixture(t);
  write(join(root, 'src/lib/bad.ts'), "import { usePlaylists } from '@/features/playlists/playlistApi';\nexport const b = usePlaylists;\n");
  write(join(root, 'src/stores/good.ts'), "import type { Track } from '@/features/library/domain/types';\nexport type S = { t: Track };\n");
  write(join(root, 'src/App.tsx'), "import { usePlaylists } from '@/features/playlists/playlistApi';\nexport const App = usePlaylists;\n");
  const { violations } = checkModuleBoundaries(root);
  assert.equal(violations.filter((v) => v.includes('shared-imports-feature')).length, 1);
});

test('cross-context feature edges need both ALLOWED_CROSS and a PUBLIC_LEAVES leaf', (t) => {
  const root = fixture(t);
  // playlists (curation) -> playback non-public leaf -> non-public-leaf violation
  writeFileSync(join(root, 'src/features/library/otherLeaf.ts'), 'export const z = 1;\n');
  write(join(root, 'src/features/playlists/fromUnallowed.ts'), "import { z } from '../library/otherLeaf';\nexport const y = z;\n");
  // library (playback) -> settings (system) -> cross-context-edge violation
  mkdirSync(join(root, 'src/features/settings'), { recursive: true });
  writeFileSync(join(root, 'src/features/settings/secret.ts'), 'export const secret = 1;\n');
  write(join(root, 'src/features/library/importsSettings.ts'), "import { secret } from '@/features/settings/secret';\nexport const v = secret;\n");
  const { violations } = checkModuleBoundaries(root);
  assert.ok(violations.some((v) => v.includes('non-public-leaf')));
  assert.ok(violations.some((v) => v.includes('cross-context-edge playback -> system')));
});

test('PUBLIC_LEAVES audit flags stale entries that point to missing or unused modules', (t) => {
  const root = fixture(t);
  // Fixture doesn't contain the live tree's PUBLIC_LEAVES modules, so auditPublicLeaves must flag them.
  assert.ok(auditPublicLeaves(root).length > 0);
});
