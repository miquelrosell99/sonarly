// Keep a Changelog gate and retired-fragment archive folder.
// Copy into a repository as scripts/changelog.mjs and run from the repo root:
//   node scripts/changelog.mjs                         # check root CHANGELOG.md (Keep a Changelog)
//   node scripts/changelog.mjs --fold --write          # fold docs/changelog/ month pages into CHANGELOG.md
// Flags: --root <dir> (default process.cwd()), --dir <relDir> (default docs/changelog).
// Zero dependencies (Node 22+). --fold only writes CHANGELOG.md; remove docs/changelog/
// with your VCS (`git rm -r docs/changelog`) after reviewing the folded file.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHANGELOG_GROUPS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];
const GROUP_SET = new Set(CHANGELOG_GROUPS);
const VERSION_HEADING = /^## \[([^\]]+)\] - (\d{4}-\d{2}-\d{2})$/;
const DATE_HEADING = /^## (\d{4}-\d{2}-\d{2})$/;
const SEMVER = /^v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

function isCalendarDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [, y, mo, d] = m;
  const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  return dt.getUTCFullYear() === Number(y) && dt.getUTCMonth() === Number(mo) - 1 && dt.getUTCDate() === Number(d);
}

// Strip fenced code blocks and HTML comments so example headings/bullets inside
// entries never confuse section parsing.
function significantLines(text) {
  const out = [];
  let fence = null;
  let inComment = false;
  for (const line of text.split('\n')) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) fence = marker;
      else if (fence === marker) fence = null;
      out.push({ line: '', inCode: true });
      continue;
    }
    if (fence) {
      out.push({ line: '', inCode: true });
      continue;
    }
    let rest = line;
    if (inComment) {
      const end = rest.indexOf('-->');
      if (end === -1) { out.push({ line: '', inCode: false }); continue; }
      rest = rest.slice(end + 3);
      inComment = false;
    }
    while (rest.includes('<!--')) {
      const start = rest.indexOf('<!--');
      const end = rest.indexOf('-->', start + 4);
      if (end === -1) {
        rest = rest.slice(0, start);
        inComment = true;
        break;
      }
      rest = rest.slice(0, start) + rest.slice(end + 3);
    }
    out.push({ line: rest, inCode: false });
  }
  return out;
}

export function checkChangelog(rootDir, { relDir = 'docs/changelog' } = {}) {
  const problems = [];
  const fileAbs = path.join(rootDir, 'CHANGELOG.md');
  if (!fs.existsSync(fileAbs)) {
    return { ok: false, problems: ['missing root CHANGELOG.md'], versionCount: 0 };
  }
  const entriesDir = path.join(rootDir, relDir, 'entries');
  if (fs.existsSync(entriesDir)) {
    problems.push(`${relDir}/entries/ still exists — Keep a Changelog uses only root CHANGELOG.md (fold and remove ${relDir}/)`);
  }
  const raw = fs.readFileSync(fileAbs, 'utf8');
  const lines = significantLines(raw);
  const nonEmpty = lines.find((l) => l.line.trim() !== '');
  if (!nonEmpty || nonEmpty.line.trim() !== '# Changelog') {
    problems.push('first non-empty line of CHANGELOG.md must be "# Changelog"');
  }

  const sections = [];
  let current = null;
  let inGroup = false;
  for (const { line } of lines) {
    const h2 = /^## (.+?)\s*$/.exec(line);
    if (h2) {
      current = { title: h2[1], raw: `## ${h2[1]}`, groups: [], bulletsOutsideGroup: 0 };
      sections.push(current);
      inGroup = false;
      continue;
    }
    if (/^# /.test(line) || !current) continue;
    const h3 = /^### (.+?)\s*$/.exec(line);
    if (h3) {
      current.groups.push({ title: h3[1], bullets: 0 });
      inGroup = true;
      continue;
    }
    if (/^\[[^\]]+\]:\s*\S+/.test(line.trim())) continue; // link reference definition
    if (/^-\s+/.test(line)) {
      if (inGroup && current.groups.length > 0) current.groups[current.groups.length - 1].bullets += 1;
      else current.bulletsOutsideGroup += 1;
    }
  }

  const unreleased = sections.filter((s) => s.title === 'Unreleased' || s.title === '[Unreleased]');
  if (unreleased.length !== 1 || !sections.some((s) => s.raw === '## [Unreleased]')) {
    problems.push('CHANGELOG.md must contain exactly one "## [Unreleased]" heading');
  }

  const seenVersions = new Set();
  const seenDates = new Set();
  let versionCount = 0;

  for (const s of sections) {
    if (s.raw === '## [Unreleased]') {
      for (const g of s.groups) {
        if (!GROUP_SET.has(g.title)) problems.push(`[Unreleased]: non-standard group "### ${g.title}" (use ${CHANGELOG_GROUPS.join(', ')})`);
        if (g.bullets === 0) problems.push(`[Unreleased]: group "### ${g.title}" has no top-level "- " entries`);
      }
      if (s.bulletsOutsideGroup > 0) problems.push(`[Unreleased]: ${s.bulletsOutsideGroup} entry bullet(s) outside a "### Added/Changed/..." group`);
      continue;
    }
    const vm = VERSION_HEADING.exec(s.raw);
    if (vm) {
      const [, ver, date] = vm;
      versionCount += 1;
      if (!SEMVER.test(ver)) problems.push(`${s.raw}: "${ver}" is not a semantic version`);
      if (!isCalendarDate(date)) problems.push(`${s.raw}: "${date}" is not a real calendar date`);
      const key = ver.replace(/^v/, '');
      if (seenVersions.has(key)) problems.push(`duplicate version heading for ${ver}`);
      seenVersions.add(key);
      for (const g of s.groups) {
        if (!GROUP_SET.has(g.title)) problems.push(`${s.raw}: non-standard group "### ${g.title}"`);
        if (g.bullets === 0) problems.push(`${s.raw}: group "### ${g.title}" has no top-level "- " entries`);
      }
      if (s.bulletsOutsideGroup > 0) problems.push(`${s.raw}: entry bullets outside a "### Added/Changed/..." group`);
      continue;
    }
    const dm = DATE_HEADING.exec(s.raw);
    if (dm) {
      const date = dm[1];
      if (!isCalendarDate(date)) problems.push(`${s.raw}: "${date}" is not a real calendar date`);
      if (seenDates.has(date)) problems.push(`duplicate date-archive heading "${s.raw}"`);
      seenDates.add(date);
      continue;
    }
    problems.push(`unexpected '## ${s.title}' heading (expected [Unreleased], [X.Y.Z] - YYYY-MM-DD, or a folded YYYY-MM-DD archive date)`);
  }

  return { ok: problems.length === 0, problems, versionCount };
}

export function foldFragmentArchive(rootDir, { relDir = 'docs/changelog', write = false } = {}) {
  const problems = [];
  const baseAbs = path.join(rootDir, relDir);
  if (!fs.existsSync(baseAbs)) {
    return { ok: false, problems: [`missing ${relDir}/ directory to fold`], fragmentCount: 0, dateCount: 0, content: '' };
  }
  const monthFiles = fs.readdirSync(baseAbs)
    .filter((f) => /^\d{4}-\d{2}\.md$/.test(f))
    .sort()
    .reverse();

  const fragments = [];
  const entriesAbs = path.join(baseAbs, 'entries');
  if (fs.existsSync(entriesAbs)) {
    for (const month of fs.readdirSync(entriesAbs).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort()) {
      const dirAbs = path.join(entriesAbs, month);
      if (!fs.statSync(dirAbs).isDirectory()) continue;
      for (const f of fs.readdirSync(dirAbs).filter((x) => x.endsWith('.md')).sort()) {
        fragments.push(fs.readFileSync(path.join(dirAbs, f), 'utf8').replace(/\n+$/, ''));
      }
    }
  }

  const chunks = [];
  for (const mf of monthFiles) {
    const raw = fs.readFileSync(path.join(baseAbs, mf), 'utf8');
    const kept = raw.split('\n').filter((line) =>
      !/^# Changelog — /.test(line)
      && !/^Generated (from|by) /.test(line)
      && line.trim() !== 'Back to the [changelog index](README.md).'
    );
    chunks.push(kept.join('\n').replace(/^\n+|\n+$/g, ''));
  }
  const archiveBody = chunks.filter(Boolean).join('\n\n');

  const missing = fragments.filter((body) => !archiveBody.includes(body));
  if (missing.length > 0) {
    problems.push(`${missing.length} fragment(s) not found verbatim in compiled month pages (e.g. "${missing[0].split('\n')[0].slice(0, 80)}") — rebuild month pages before folding`);
  }

  const content = [
    '# Changelog',
    '',
    'The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).',
    'All notable changes to this project are documented in this file. Add new entries under `## [Unreleased]` using `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, or `Security` subsections; move them into a versioned section when cutting a release.',
    '',
    '## [Unreleased]',
    '',
    '---',
    '',
    '*Entries below are the date-ordered archive folded verbatim from the retired `docs/changelog/` monthly pages; historical headings and layout are preserved as recorded.*',
    '',
    archiveBody,
    '',
  ].join('\n');

  const dateCount = (archiveBody.match(/^## \d{4}-\d{2}-\d{2}$/gm) || []).length;
  if (write && problems.length === 0) fs.writeFileSync(path.join(rootDir, 'CHANGELOG.md'), content);
  return { ok: problems.length === 0, problems, fragmentCount: fragments.length, dateCount, content };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const flag = (name) => {
    const i = args.indexOf(name);
    return i !== -1 ? args[i + 1] : null;
  };
  const root = path.resolve(flag('--root') || process.cwd());
  const relDir = flag('--dir') || 'docs/changelog';
  if (args.includes('--fold')) {
    const res = foldFragmentArchive(root, { relDir, write: args.includes('--write') });
    if (!res.ok) {
      for (const p of res.problems) console.error(`error: ${p}`);
      process.exit(1);
    }
    console.log(`changelog fold: OK (${res.fragmentCount} fragments across ${res.dateCount} date sections${args.includes('--write') ? ', wrote CHANGELOG.md' : ', dry run'} — remove ${relDir}/ with git rm -r next)`);
  } else {
    const res = checkChangelog(root, { relDir });
    if (!res.ok) {
      for (const p of res.problems) console.error(`error: ${p}`);
      process.exit(1);
    }
    console.log(`changelog gate: OK (Keep a Changelog, ${res.versionCount} released versions)`);
  }
}
