#!/usr/bin/env node
// Standalone fragment-changelog generator, gate, and monolith migrator.
// Copy this file into a repository (e.g. scripts/changelog.mjs) and run it from
// the repo root with Node 22+ — zero npm dependencies.
//
//   node scripts/changelog.mjs                  # check fragments + generated sync (exit 1 on drift)
//   node scripts/changelog.mjs --write          # rebuild docs/changelog/YYYY-MM.md + README.md from fragments
//   node scripts/changelog.mjs --migrate        # migrate monolithic root CHANGELOG.md into fragments + pages,
//                                               # verify 100% item preservation, then write root pointer
//
// Flags: --root <dir> (default process.cwd()), --dir <relDir> (default docs/changelog),
//        --from <path> (monolith path for --migrate, default CHANGELOG.md),
//        --force-migrate (replace an existing non-empty entries/ tree during --migrate).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ENTRY_NAME = /^(\d{4})-(\d{2})-(\d{2})-(\d{4})-([a-z0-9][a-z0-9-]*)\.md$/;
const MONTH_FILE = /^\d{4}-\d{2}\.md$/;
const RECENT_COUNT = 15;
const DEFAULT_DIR = 'docs/changelog';

function isValidDate(y, m, d) {
  const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return dt.getUTCFullYear() === Number(y) && dt.getUTCMonth() === Number(m) - 1 && dt.getUTCDate() === Number(d);
}

export function validateFragment(relDir, fileName, content) {
  const problems = [];
  const match = ENTRY_NAME.exec(fileName);
  if (!match) return [`filename must match YYYY-MM-DD-NNNN-slug.md (lowercase slug): ${fileName}`];
  const [, y, m, d] = match;
  const date = `${y}-${m}-${d}`;
  const month = `${y}-${m}`;
  if (!isValidDate(y, m, d)) problems.push(`invalid calendar date ${date}`);
  if (path.basename(relDir) !== month || path.basename(path.dirname(relDir)) !== 'entries') {
    problems.push(`folder must be entries/${month} for date ${date}`);
  }
  if (content.includes('\r')) problems.push('contains CRLF line endings (use LF)');
  if (!content.startsWith('- ') && !content.startsWith('### ')) {
    problems.push('must start with `- ` (one Markdown bullet) or a `### ` group label followed by bullets');
  }
  if (!content.endsWith('\n')) problems.push('must end with a newline');
  if (content.split('\n').some((line) => /^#{1,2}\s/.test(line))) {
    problems.push('must not contain # or ## headings (month title and date headings are generated; ### group labels are allowed)');
  }
  return problems;
}

export function collectEntries(rootDir, relChangelogDir = DEFAULT_DIR) {
  const entriesDir = path.join(rootDir, relChangelogDir, 'entries');
  const entries = [];
  const errors = [];
  const seenSlots = new Set();
  if (!fs.existsSync(entriesDir)) return { entries, errors: [`missing entries directory: ${relChangelogDir}/entries/`] };
  const months = fs.readdirSync(entriesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const month of months) {
    const relDir = `${relChangelogDir}/entries/${month}`;
    const absDir = path.join(rootDir, relDir);
    for (const file of fs.readdirSync(absDir).filter((f) => !f.startsWith('.'))) {
      const absFile = path.join(absDir, file);
      if (!fs.statSync(absFile).isFile()) {
        errors.push(`unexpected non-file in entries folder: ${relDir}/${file}`);
        continue;
      }
      const content = fs.readFileSync(absFile, 'utf8');
      const fileErrors = validateFragment(relDir, file, content).map((msg) => `${relDir}/${file}: ${msg}`);
      errors.push(...fileErrors);
      if (fileErrors.length > 0) continue;
      const m = ENTRY_NAME.exec(file);
      const date = `${m[1]}-${m[2]}-${m[3]}`;
      const seq = m[4];
      const slot = `${date}#${seq}`;
      if (seenSlots.has(slot)) {
        errors.push(`${relDir}/${file}: duplicate date+sequence slot ${date}-${seq} (bump NNNN to a unique number)`);
        continue;
      }
      seenSlots.add(slot);
      entries.push({ fileName: file, date, month, seq, relPath: `${relDir}/${file}`, content: content.replace(/\n$/, '') });
    }
  }
  entries.sort((a, b) => a.month.localeCompare(b.month) || a.date.localeCompare(b.date) || a.seq.localeCompare(b.seq));
  return { entries, errors };
}

export function headlineOf(content, maxLen = 110) {
  const firstLine = content.split('\n')[0].replace(/^-\s+/, '');
  const bold = /\*\*([^*]+)\*\*/.exec(firstLine);
  let text = bold ? bold[1] : firstLine;
  text = text.replace(/`/g, '').replace(/\*\*/g, '').trim();
  if (text.length > maxLen) text = `${text.slice(0, maxLen - 1).trimEnd()}…`;
  return text;
}

export function renderMonthPage(month, entriesForMonth, relChangelogDir = DEFAULT_DIR, buildHint = 'node scripts/changelog.mjs --write') {
  const byDate = new Map();
  for (const e of entriesForMonth) {
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e.content);
  }
  const dates = [...byDate.keys()].sort().reverse();
  const blocks = dates.map((date) => {
    const items = byDate.get(date);
    let body = items[0];
    for (let i = 1; i < items.length; i++) {
      body += (items[i].startsWith('###') || items[i - 1].startsWith('###') ? '\n\n' : '\n') + items[i];
    }
    return `## ${date}\n\n${body}`;
  });
  return [
    `# Changelog — ${month}`,
    '',
    `Generated from \`${relChangelogDir}/entries/${month}/\` by \`${buildHint}\` — edit the fragment files, never this page.`,
    '',
    'Back to the [changelog index](README.md).',
    '',
    blocks.join('\n\n'),
    '',
  ].join('\n');
}

export function renderIndex(entries, relChangelogDir = DEFAULT_DIR, buildHint = 'node scripts/changelog.mjs --write') {
  const months = new Map();
  for (const e of entries) {
    if (!months.has(e.month)) months.set(e.month, { count: 0, dates: new Set() });
    const m = months.get(e.month);
    m.count += 1;
    m.dates.add(e.date);
  }
  const monthLinks = [...months.keys()].sort().reverse().map((ym) => {
    const info = months.get(ym);
    return `- [${ym}](${ym}.md) — ${info.count} ${info.count === 1 ? 'entry' : 'entries'} across ${info.dates.size} ${info.dates.size === 1 ? 'day' : 'days'}`;
  });
  const recent = [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.seq.localeCompare(a.seq))
    .slice(0, RECENT_COUNT)
    .map((e) => `- ${e.date} — [${headlineOf(e.content).replace(/([[\]])/g, '\\$1')}](${e.relPath.slice(`${relChangelogDir}/`.length)})`);

  return [
    '# Changelog',
    '',
    `The record of shipped work. One source file per change lives in \`entries/<YYYY-MM>/\`, and this index plus the monthly pages (\`YYYY-MM.md\`) are generated from those files by \`${buildHint}\`.`,
    '',
    'Record boundaries:',
    '',
    '- **Project changes only.** Never record private user data, personal workspace specifics, or machine-local secrets.',
    '- **State rules and facts directly.** No internal task or plan numbers, no links into transient plan folders, and no narrative calendar dates inside prose — the date rides the entry filename and generated date heading. Version identifiers (`v1.2.3`) are data.',
    '- **What shipped and why.** Lead with `- **type(scope): what changed.**`, then mechanism and impact; add a `  - Verification:` sub-bullet for test/gate evidence when applicable.',
    '',
    '## Adding an entry',
    '',
    `1. Create one file in \`${relChangelogDir}/entries/YYYY-MM/\` named \`YYYY-MM-DD-NNNN-short-slug.md\` (for example \`2026-01-15-0001-fix-sync-cursor.md\`). Use the next unused number for today (one above the day's current highest \`NNNN\`, or \`0001\` for the day's first entry); higher \`NNNN\` sorts higher within the day.`,
    '2. Write the entry as a single top-level `- ` bullet (continuation lines and `  - Verification:` sub-bullets indented by two spaces). Do not put `#` or `##` headings in a fragment.',
    `3. Run \`${buildHint}\` and stage your fragment together with the regenerated month page and index.`,
    '',
    '## Months',
    '',
    monthLinks.length > 0 ? monthLinks.join('\n') : '- No entries yet.',
    '',
    `## Latest ${RECENT_COUNT} entries`,
    '',
    recent.length > 0 ? recent.join('\n') : '- None yet.',
    '',
  ].join('\n');
}

export function expectedGeneratedFiles(entries, relChangelogDir = DEFAULT_DIR, buildHint) {
  const files = new Map();
  const months = [...new Set(entries.map((e) => e.month))].sort().reverse();
  for (const month of months) {
    const monthEntries = entries.filter((e) => e.month === month).sort((a, b) => b.seq.localeCompare(a.seq));
    files.set(`${relChangelogDir}/${month}.md`, renderMonthPage(month, monthEntries, relChangelogDir, buildHint));
  }
  files.set(`${relChangelogDir}/README.md`, renderIndex(entries, relChangelogDir, buildHint));
  return files;
}

export function checkChangelog(rootDir, relChangelogDir = DEFAULT_DIR, { write = false, buildHint } = {}) {
  const { entries, errors } = collectEntries(rootDir, relChangelogDir);
  const expected = expectedGeneratedFiles(entries, relChangelogDir, buildHint);
  const changelogAbs = path.join(rootDir, relChangelogDir);
  const problems = [...errors];
  if (!fs.existsSync(changelogAbs)) {
    if (write) fs.mkdirSync(changelogAbs, { recursive: true });
    else problems.push(`missing changelog directory ${relChangelogDir}`);
  }
  if (fs.existsSync(changelogAbs)) {
    for (const name of fs.readdirSync(changelogAbs)) {
      if (!MONTH_FILE.test(name)) continue;
      const rel = `${relChangelogDir}/${name}`;
      if (!expected.has(rel)) {
        if (write) fs.rmSync(path.join(rootDir, rel));
        else problems.push(`stale month page with no fragments: ${rel}`);
      }
    }
  }
  for (const [rel, content] of expected) {
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) {
      if (write) fs.writeFileSync(abs, content, 'utf8');
      else problems.push(`missing generated file: ${rel}`);
    } else if (fs.readFileSync(abs, 'utf8') !== content) {
      if (write) fs.writeFileSync(abs, content, 'utf8');
      else problems.push(`generated file out of sync: ${rel}`);
    }
  }
  return { entries, problems };
}

export function parseMonolith(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const firstHeading = lines.findIndex((l) => l.startsWith('## '));
  if (firstHeading === -1) throw new Error('monolith has no `## YYYY-MM-DD` date headings — inspect format manually');
  const blocks = [];
  let cur = null;
  for (let i = firstHeading; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('## ')) {
      const m = /^## (\d{4})-(\d{2})-(\d{2})$/.exec(line);
      if (!m || !isValidDate(m[1], m[2], m[3])) {
        throw new Error(`non-date or invalid ## heading in monolith at line ${i + 1}: ${line} — resolve manually before migrating`);
      }
      cur = { date: line.slice(3), lines: [] };
      blocks.push(cur);
    } else if (cur) {
      cur.lines.push(line);
    }
  }
  const byDate = new Map();
  for (const b of blocks) {
    if (!byDate.has(b.date)) byDate.set(b.date, []);
    byDate.get(b.date).push(...b.lines);
  }

  const itemsByDate = new Map();
  for (const [date, rawLines] of byDate) {
    const ls = [...rawLines];
    while (ls.length && ls[ls.length - 1].trim() === '') ls.pop();
    while (ls.length && ls[0].trim() === '') ls.shift();
    const items = [];
    let curItem = null;
    const push = () => {
      if (!curItem) return;
      while (curItem.length && curItem[curItem.length - 1].trim() === '') curItem.pop();
      items.push(curItem);
      curItem = null;
    };
    for (const line of ls) {
      if (line.startsWith('### ')) {
        push();
        curItem = [line];
        continue;
      }
      if (line.startsWith('- ') && (!curItem || !curItem[0].startsWith('### '))) {
        push();
        curItem = [line];
        continue;
      }
      if (/^\*[a-z][a-z0-9-]*\(/.test(line)) {
        push();
        curItem = ['- ' + line];
        continue;
      }
      if (!curItem) {
        if (line.trim() === '') continue;
        throw new Error(`orphan non-blank line before first bullet on ${date}: ${line.slice(0, 80)}`);
      }
      curItem.push(line);
    }
    push();
    itemsByDate.set(date, items);
  }
  return itemsByDate;
}

function slugifyHeadline(arr) {
  const first = arr.find((l) => l.startsWith('- ')) || arr[0];
  const clean = first.replace(/^-\s+/, '');
  const bold = /\*\*([^*]+)\*\*/.exec(clean);
  const base = (bold ? bold[1] : clean).toLowerCase().replace(/`/g, '');
  let slug = base.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '');
  if (slug.length < 3) slug = 'entry';
  return slug;
}

export function migrateMonolith(rootDir, { relChangelogDir = DEFAULT_DIR, from = 'CHANGELOG.md', force = false, buildHint } = {}) {
  const fromAbs = path.join(rootDir, from);
  if (!fs.existsSync(fromAbs)) throw new Error(`source changelog not found: ${from}`);
  const raw = fs.readFileSync(fromAbs, 'utf8');
  const itemsByDate = parseMonolith(raw);
  const entriesDir = path.join(rootDir, relChangelogDir, 'entries');
  if (fs.existsSync(entriesDir) && fs.readdirSync(entriesDir).length > 0 && !force) {
    throw new Error(`${relChangelogDir}/entries already has content — pass --force-migrate to replace it`);
  }
  fs.rmSync(entriesDir, { recursive: true, force: true });
  for (const [date, items] of itemsByDate) {
    const month = date.slice(0, 7);
    const dir = path.join(entriesDir, month);
    fs.mkdirSync(dir, { recursive: true });
    const n = items.length;
    items.forEach((arr, i) => {
      const seq = String(n - i).padStart(4, '0');
      const fileName = `${date}-${seq}-${slugifyHeadline(arr)}.md`;
      fs.writeFileSync(path.join(dir, fileName), arr.join('\n') + '\n', 'utf8');
    });
  }
  const built = checkChangelog(rootDir, relChangelogDir, { write: true, buildHint });
  if (built.problems.length) throw new Error('build after migration reported problems: ' + built.problems.join('; '));

  // Byte-preservation proof: compare re-collected fragment contents (seq descending, original
  // encounter order) against parsed items for every date BEFORE replacing source CHANGELOG.md.
  const { entries, errors } = collectEntries(rootDir, relChangelogDir);
  if (errors.length) throw new Error('collected entries failed validation after migration: ' + errors.slice(0, 5).join('; '));
  for (const [date, origArrays] of itemsByDate) {
    const frag = entries.filter((e) => e.date === date).sort((a, b) => b.seq.localeCompare(a.seq));
    const expected = origArrays.map((arr) => arr.join('\n'));
    if (JSON.stringify(frag.map((f) => f.content)) !== JSON.stringify(expected)) {
      throw new Error(`round-trip mismatch on date ${date} — source ${from} left untouched`);
    }
    const page = fs.readFileSync(path.join(rootDir, relChangelogDir, `${date.slice(0, 7)}.md`), 'utf8');
    for (const f of frag) {
      if (!page.includes(f.content)) throw new Error(`fragment missing verbatim from month page (${f.relPath}) — source ${from} left untouched`);
    }
  }

  if (from === 'CHANGELOG.md') {
    const pointer = [
      '# Changelog',
      '',
      'This project records shipped work **one file per change** under `' + `${relChangelogDir}/entries/` + '`, compiled into readable monthly pages.',
      '',
      `- **Read:** [changelog index](${relChangelogDir}/README.md) — links to every monthly page and the latest entries.`,
      `- **Write:** add one fragment in \`${relChangelogDir}/entries/YYYY-MM/\` and run \`${buildHint || 'node scripts/changelog.mjs --write'}\`. Rules and the entry template are in [Adding an entry](${relChangelogDir}/README.md#adding-an-entry).`,
      '- Never edit generated month pages directly; edit fragment files and rebuild.',
      '',
    ].join('\n');
    fs.writeFileSync(fromAbs, pointer, 'utf8');
  }
  return { fragmentCount: entries.length, dates: itemsByDate.size };
}

function parseArgs(argv) {
  const opts = { write: false, migrate: false, forceMigrate: false, root: process.cwd(), dir: DEFAULT_DIR, from: 'CHANGELOG.md' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--write') opts.write = true;
    else if (argv[i] === '--migrate') opts.migrate = true;
    else if (argv[i] === '--force-migrate') opts.forceMigrate = true;
    else if (argv[i] === '--root') opts.root = path.resolve(argv[++i]);
    else if (argv[i] === '--dir') opts.dir = argv[++i];
    else if (argv[i] === '--from') opts.from = argv[++i];
    else throw new Error(`unknown argument: ${argv[i]}`);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.migrate) {
    const res = migrateMonolith(opts.root, { relChangelogDir: opts.dir, from: opts.from, force: opts.forceMigrate });
    console.log(`changelog migration: OK (${res.fragmentCount} fragments across ${res.dates} dates, byte-preservation verified)`);
    return;
  }
  const { entries, problems } = checkChangelog(opts.root, opts.dir, { write: opts.write });
  if (problems.length > 0) {
    for (const p of problems) console.error(`  ${p}`);
    console.error(`changelog gate: FAIL (${problems.length} problem(s))`);
    process.exit(1);
  }
  console.log(`changelog gate: OK (${entries.length} fragments${opts.write ? ', rebuilt' : ''})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
