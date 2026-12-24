import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: { out: { type: 'string' } },
});
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const reportPath = values.out ? join(root, values.out) : join(root, 'artifacts', 'design-audit.md');
mkdirSync(dirname(reportPath), { recursive: true });

execFileSync(
  process.execPath,
  [
    join(root, 'scripts', 'idl', 'audit.mjs'),
    '--root', root,
    '--tokens', 'src/styles/generated/variables.css,src/styles/generated/accent-swatches.css,src/styles/app-tokens.css,src/styles/index.css,src/styles/page-layout.css',
    '--register', '.agents/design-overrides.md',
    '--out', reportPath,
  ],
  { stdio: 'inherit' },
);
