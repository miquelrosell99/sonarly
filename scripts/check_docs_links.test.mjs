// Self-tests for reusable check_links.mjs (run: node --test scripts/check_links.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkLinks } from './check_docs_links.mjs';

function tempRepo(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-generator-links-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'README.md'), '# App\n', 'utf8');
  fs.mkdirSync(path.join(root, 'docs'));
  fs.writeFileSync(path.join(root, 'docs/guide.md'), '# Guide\n\n## Config & setup\n## Config & setup\n', 'utf8');
  return root;
}

test('missing files, missing anchors, and transient .plans links fail with line numbers (catches broken front doors)', (t) => {
  const root = tempRepo(t);
  fs.mkdirSync(path.join(root, '.plans/x'), { recursive: true });
  fs.writeFileSync(path.join(root, '.plans/x/plan.md'), '# p\n', 'utf8');
  fs.writeFileSync(path.join(root, 'docs/index.md'), [
    '[missing](missing.md)',
    '[bad anchor](guide.md#config)',
    '[ok anchor](guide.md#config--setup)',
    '[dup](guide.md#config--setup-1)',
    '[plan](../.plans/x/plan.md)',
  ].join('\n'), 'utf8');
  const { problems } = checkLinks(root);
  assert.equal(problems.length, 3);
  assert.ok(problems.some((p) => p.startsWith('docs/index.md:1 ')));
  assert.ok(problems.some((p) => p.startsWith('docs/index.md:2 ')));
  assert.ok(problems.some((p) => p.startsWith('docs/index.md:5 ')));
});

test('code spans, fenced blocks, HTML comments, external links, and /api links never false-positive', (t) => {
  const root = tempRepo(t);
  fs.writeFileSync(path.join(root, 'docs/index.md'), [
    '`[x](fake)` and ``[y](fake2)``',
    '<!-- [z](fake3.md) -->',
    '```md',
    '[q](fake4.md)',
    '```',
    '[site](https://example.com) [api](/api/v1) [mail](mailto:a@b.c)',
  ].join('\n'), 'utf8');
  assert.deepEqual(checkLinks(root).problems, []);
});

test('HTML img/srcset paths and reference-style links are checked (catches broken screenshots and ref links)', (t) => {
  const root = tempRepo(t);
  fs.writeFileSync(path.join(root, 'docs/index.md'), [
    '<img src="missing.png" alt="x">',
    '[guide][g]',
    '',
    '[g]: guide.md',
  ].join('\n'), 'utf8');
  const { problems } = checkLinks(root);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].includes('missing.png'));
});

test('unclosed code fence fails with opening line number (catches a mermaid or code block swallowing page prose)', (t) => {
  const root = tempRepo(t);
  fs.writeFileSync(path.join(root, 'docs/broken-fence.md'), 'line one\n```mermaid\nflowchart LR\n  A --> B\n**Prose swallowed**\n', 'utf8');
  const { problems } = checkLinks(root);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].startsWith('docs/broken-fence.md:2 unclosed code fence'));
});
