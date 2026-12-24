// Keep a Changelog gate and legacy fragment-archive summarizer.
// Copy into a repository as scripts/changelog.mjs and run from the repo root:
//   node scripts/changelog.mjs                                      # check root CHANGELOG.md (Keep a Changelog)
//   node scripts/changelog.mjs --fold --write --from <pre-fold-sha>  # summarize legacy docs/changelog/ fragments into CHANGELOG.md
// Flags: --root <dir> (default process.cwd()), --dir <relDir> (default docs/changelog),
//        --from <gitRef> (read fragments from git ref instead of working tree).
// --fold preserves the existing CHANGELOG.md "## [Unreleased]" section, writes condensed
// "## YYYY-MM" monthly sections (Added/Changed/Fixed/Removed/Security/Deprecated groups),
// and verifies every parsed source bullet is summarized before writing. Full pre-summary
// detail remains in git history — it never writes separate .archive files.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const CHANGELOG_GROUPS = ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security'];
const GROUP_SET = new Set(CHANGELOG_GROUPS);
const GROUP_ORDER = ['Added', 'Changed', 'Fixed', 'Removed', 'Security', 'Deprecated'];
const VERSION_HEADING = /^## \[([^\]]+)\] - (\d{4}-\d{2}-\d{2})$/;
const MONTH_HEADING = /^## (\d{4})-(\d{2})$/;
const SEMVER = /^(?:[a-z][a-z0-9-]*-)?v?\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

function isCalendarDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [, y, mo, d] = m;
  const dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  return dt.getUTCFullYear() === Number(y) && dt.getUTCMonth() === Number(mo) - 1 && dt.getUTCDate() === Number(d);
}

function isMonth(value) {
  const m = MONTH_HEADING.exec(value);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12;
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
      if (/^(Verification|Files)$/i.test(h3[1])) problems.push(`${current?.raw || 'CHANGELOG.md'}: per-change "${h3[1]}" sections belong in PRs/CI, not the changelog`);
      current.groups.push({ title: h3[1], bullets: 0 });
      inGroup = true;
      continue;
    }
    if (/\b(?:Verification|Files):/i.test(line)) {
      problems.push(`${current?.raw || 'CHANGELOG.md'}: per-change "${line.trim()}" belongs in PRs/CI, not the changelog`);
      continue;
    }
    if (/^\[[^\]]+\]:\s*\S+/.test(line.trim())) continue; // link reference definition
    if (/^-\s+/.test(line)) {
      if (inGroup && current.groups.length > 0) current.groups[current.groups.length - 1].bullets += 1;
      else current.bulletsOutsideGroup += 1;
    }
  }

  const unreleased = sections.filter((s) => s.raw === '## [Unreleased]');
  if (unreleased.length !== 1) {
    problems.push('CHANGELOG.md must contain exactly one "## [Unreleased]" heading');
  }

  const seenVersions = new Set();
  const seenMonths = new Set();
  let versionCount = 0;

  const validateCategorized = (s, label) => {
    for (const g of s.groups) {
      if (!GROUP_SET.has(g.title)) problems.push(`${label}: non-standard group "### ${g.title}" (use ${CHANGELOG_GROUPS.join(', ')})`);
      if (g.bullets === 0) problems.push(`${label}: group "### ${g.title}" has no top-level "- " entries`);
    }
    if (s.bulletsOutsideGroup > 0) problems.push(`${label}: ${s.bulletsOutsideGroup} entry bullet(s) outside a "### Added/Changed/..." group`);
  };

  for (const s of sections) {
    if (s.raw === '## [Unreleased]') {
      validateCategorized(s, '[Unreleased]');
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
      validateCategorized(s, s.raw);
      continue;
    }
    if (isMonth(s.raw)) {
      const ym = s.raw.slice(3);
      if (seenMonths.has(ym)) problems.push(`duplicate month-summary heading "${s.raw}"`);
      seenMonths.add(ym);
      validateCategorized(s, s.raw);
      continue;
    }
    problems.push(`unexpected '## ${s.title}' heading (expected [Unreleased], [X.Y.Z] - YYYY-MM-DD, or a YYYY-MM legacy summary section)`);
  }

  return { ok: problems.length === 0, problems, versionCount };
}

export function classifyGroup(groupLabel, headline) {
  const gl = (groupLabel || '').toLowerCase();
  for (const g of CHANGELOG_GROUPS) {
    if (gl.includes(g.toLowerCase())) return g;
  }
  const text = headline.trim().toLowerCase();
  const prefix = /^([a-z]+)(?:\([^)]*\))?!?:/.exec(text);
  const type = prefix ? prefix[1] : '';
  if (type === 'feat' || type === 'feature' || type === 'add') return 'Added';
  if (type === 'fix' || type === 'bugfix' || type === 'hotfix') return 'Fixed';
  if (type === 'sec' || type === 'security') return 'Security';
  if (type === 'remove' || type === 'rm') return 'Removed';
  if (!type && /(crash|broken|fixed|fix for|no longer (fails|crashes|loses|drops)|regression)/.test(text)) return 'Fixed';
  if (!type && /^(remove|drop|delete)\b/.test(text)) return 'Removed';
  return 'Changed';
}

export function parseFragmentBullets(content) {
  const items = [];
  let group = '';
  let buf = null;
  const flush = () => {
    if (!buf) return;
    const body = buf.join(' ').replace(/\s+/g, ' ').trim();
    if (body) items.push({ group, body });
    buf = null;
  };
  for (const line of content.replace(/\r\n/g, '\n').split('\n')) {
    const h3 = /^###\s+(.+?)\s*$/.exec(line);
    if (h3) { flush(); group = h3[1]; continue; }
    if (/^#{1,2}\s+/.test(line)) { flush(); continue; }
    if (/^-\s+/.test(line)) {
      flush();
      buf = [line.replace(/^-\s+/, '').trim()];
      continue;
    }
    if (buf && line.trim() !== '' && !/^\s{0,1}\S/.test(line)) {
      // Skip `- Verification:` / `- Files:` sub-bullets in condensed summaries — full detail stays in git history.
      if (/^\s+-\s+(Verification|Files):/i.test(line)) continue;
      buf.push(line.trim());
    }
  }
  flush();
  if (items.length === 0) {
    // Legacy migrated fragments can lack "- " bullet dashes: summarize each paragraph block.
    let para = [];
    const flushPara = () => {
      if (!para.length) return;
      const text = para.join(' ').replace(/\s+/g, ' ').trim();
      para = [];
      if (text) items.push({ group, body: text });
    };
    for (const rawLine of content.replace(/\r\n/g, '\n').split('\n')) {
      const line = rawLine.trim();
      if (!line || /^#/.test(line) || /^-\s+(Verification|Files):/i.test(line)) { flushPara(); continue; }
      para.push(line);
    }
    flushPara();
  }
  return items;
}

export function summarizeBody(body) {
  const clean = body.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  let text = clean;
  if (body.trim().startsWith('**')) {
    const bold = /\*\*([^*]+)\*\*/.exec(body);
    if (bold) text = bold[1].trim();
  }
  if (text.length > 200) {
    const dot = text.indexOf('. ');
    if (dot >= 40 && dot < 240) text = text.slice(0, dot + 1);
  }
  if (text.length > 200) {
    const dot = text.indexOf('. ');
    if (dot >= 40 && dot < 240) text = text.slice(0, dot + 1);
  }
  if (text.endsWith(':')) text = text.slice(0, -1) + '.';
  else if (!text.endsWith('.') && !text.endsWith('!') && !text.endsWith('?')) text += '.';
  return text;
}

export function extractUnreleasedSection(markdown) {
  if (!markdown) return '';
  const m = /^## \[Unreleased\]\s*$/m.exec(markdown);
  if (!m) return '';
  const rest = markdown.slice(m.index + m[0].length);
  const next = /^## /m.exec(rest);
  const body = (next ? rest.slice(0, next.index) : rest).trim();
  return body;
}

function readGitFragments(rootDir, gitRef, relDir) {
  const out = [];
  let listing = '';
  try {
    listing = execFileSync('git', ['ls-tree', '-r', '--name-only', gitRef, '--', `${relDir}/entries`], { cwd: rootDir, encoding: 'utf8' });
  } catch (err) {
    return { entries: [], problems: [`git ls-tree failed for ref "${gitRef}" under ${relDir}/entries: ${err.message}`] };
  }
  const files = listing.split('\n').map((s) => s.trim()).filter((s) => /\/\d{4}-\d{2}\/[^/]+\.md$/.test(s));
  for (const f of files) {
    const content = execFileSync('git', ['show', `${gitRef}:${f}`], { cwd: rootDir, encoding: 'utf8' });
    const m = /\/entries\/(\d{4}-\d{2})\/(\d{4}-\d{2}-\d{2})-(\d{4})-[^/]*\.md$/.exec(f);
    const month = m ? m[1] : f.slice(relDir.length + 9, relDir.length + 16);
    const date = m ? m[2] : month + '-01';
    const seq = m ? m[3] : '0000';
    out.push({ relPath: f, month, date, seq, content: content.replace(/\r\n/g, '\n') });
  }
  return { entries: out, problems: [] };
}

function readFsFragments(rootDir, relDir) {
  const entries = [];
  const baseAbs = path.join(rootDir, relDir);
  const entriesAbs = path.join(baseAbs, 'entries');
  if (!fs.existsSync(entriesAbs)) return { entries, problems: [] };
  for (const month of fs.readdirSync(entriesAbs).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort()) {
    const dirAbs = path.join(entriesAbs, month);
    if (!fs.statSync(dirAbs).isDirectory()) continue;
    for (const f of fs.readdirSync(dirAbs).filter((x) => x.endsWith('.md')).sort()) {
      const dm = /^(\d{4}-\d{2}-\d{2})-(\d{4})-/.exec(f);
      entries.push({
        relPath: `${relDir}/entries/${month}/${f}`,
        month,
        date: dm ? dm[1] : `${month}-01`,
        seq: dm ? dm[2] : '0000',
        content: fs.readFileSync(path.join(dirAbs, f), 'utf8'),
      });
    }
  }
  return { entries, problems: [] };
}

export function foldFragmentArchive(rootDir, { relDir = 'docs/changelog', write = false, gitRef = null } = {}) {
  const { entries: fragments, problems } = gitRef
    ? readGitFragments(rootDir, gitRef, relDir)
    : readFsFragments(rootDir, relDir);

  if (fragments.length === 0 && problems.length === 0) {
    problems.push(gitRef
      ? `no fragments found at git ref "${gitRef}" under ${relDir}/entries/`
      : `missing or empty fragment folder ${relDir}/entries/ to fold`);
  }

  const byMonth = new Map();
  let sourceBulletCount = 0;
  for (const frag of fragments) {
    const bullets = parseFragmentBullets(frag.content);
    if (bullets.length === 0) problems.push(`no top-level bullets parsed from fragment ${frag.relPath}`);
    for (const b of bullets) {
      sourceBulletCount += 1;
      const headline = summarizeBody(b.body);
      const group = classifyGroup(b.group, headline);
      if (!byMonth.has(frag.month)) byMonth.set(frag.month, new Map());
      const groups = byMonth.get(frag.month);
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push({ sortKey: `${frag.date}#${frag.seq}#${b.body}`, line: `- ${headline}` });
    }
  }

  const existing = fs.existsSync(path.join(rootDir, 'CHANGELOG.md'))
    ? fs.readFileSync(path.join(rootDir, 'CHANGELOG.md'), 'utf8')
    : '';
  const unreleasedBody = extractUnreleasedSection(existing);

  const parts = [
    '# Changelog',
    '',
    'The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).',
    'All notable changes to this project are documented in this file. Add new entries under `## [Unreleased]` using `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, or `Security` subsections; move them into a versioned section when cutting a release. Monthly sections below are condensed historical summaries folded from the retired fragment archive; full original detail for those entries lives in git history.',
    '',
    '## [Unreleased]',
    '',
  ];
  if (unreleasedBody) parts.push(unreleasedBody, '');

  const months = [...byMonth.keys()].sort().reverse();
  let summaryBulletCount = 0;
  for (const month of months) {
    parts.push(`## ${month}`, '');
    const groups = byMonth.get(month);
    for (const group of GROUP_ORDER) {
      const items = groups.get(group);
      if (!items || items.length === 0) continue;
      items.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
      parts.push(`### ${group}`, '');
      for (const it of items) parts.push(it.line);
      parts.push('');
      summaryBulletCount += items.length;
    }
  }

  if (summaryBulletCount !== sourceBulletCount) {
    problems.push(`summary bullet count (${summaryBulletCount}) != source bullet count (${sourceBulletCount})`);
  }

  const content = parts.join('\n');
  if (write && problems.length === 0) fs.writeFileSync(path.join(rootDir, 'CHANGELOG.md'), content);
  return { ok: problems.length === 0, problems, fragmentCount: fragments.length, bulletCount: summaryBulletCount, monthCount: months.length, content };
}

export function initChangelog(rootDir) {
  const file = path.join(rootDir, 'CHANGELOG.md');
  if (fs.existsSync(file)) throw new Error('CHANGELOG.md already exists');
  const content = `# Changelog\n\nThe format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).\nAll notable changes to this project are documented in this file.\n\n## [Unreleased]\n`;
  fs.writeFileSync(file, content);
  return content;
}

export function addChangelogEntry(rootDir, { group, text }) {
  const entry = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!entry) throw new Error('entry text is required');
  if (/^(Verification|Files):/i.test(entry)) throw new Error('Verification/Files entries belong in PRs/CI, not the changelog');
  const selectedGroup = group || classifyGroup('', entry);
  if (!GROUP_SET.has(selectedGroup)) throw new Error(`unknown group ${selectedGroup}`);
  const file = path.join(rootDir, 'CHANGELOG.md');
  if (!fs.existsSync(file)) initChangelog(rootDir);
  const content = fs.readFileSync(file, 'utf8');
  const marker = /^## \[Unreleased\][ \t]*$/m.exec(content);
  if (!marker) throw new Error('missing ## [Unreleased]');
  const bodyStart = marker.index + marker[0].length;
  const rest = content.slice(bodyStart);
  const nextVersion = /^## /m.exec(rest);
  const unreleasedBody = nextVersion ? rest.slice(0, nextVersion.index) : rest;
  const tail = nextVersion ? rest.slice(nextVersion.index) : '';
  const heading = `### ${selectedGroup}`;
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let updatedBody;
  if (new RegExp(`^${escaped}[ \t]*$`, 'm').test(unreleasedBody)) {
    updatedBody = unreleasedBody.replace(new RegExp(`(${escaped}[ \t]*\n)`), `$1\n- ${entry}\n`);
  } else {
    updatedBody = `${unreleasedBody.replace(/\s*$/, '')}\n\n${heading}\n\n- ${entry}\n\n`;
  }
  const updated = `${content.slice(0, bodyStart)}${updatedBody}${tail}`;
  fs.writeFileSync(file, updated);
  return updated;
}

export function releaseChangelog(rootDir, { version, date }) {
  if (!SEMVER.test(version)) throw new Error(`invalid semantic version: ${version}`);
  const releaseDate = date || new Date().toISOString().slice(0, 10);
  if (!isCalendarDate(releaseDate)) throw new Error(`invalid calendar date: ${releaseDate}`);
  const file = path.join(rootDir, 'CHANGELOG.md');
  if (!fs.existsSync(file)) throw new Error('missing CHANGELOG.md');
  const content = fs.readFileSync(file, 'utf8');
  if (new RegExp(`^## \\[${version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]`, 'm').test(content)) {
    throw new Error(`${version} already has a release heading`);
  }
  const marker = /^## \[Unreleased\][ \t]*$/m.exec(content);
  if (!marker) throw new Error('missing ## [Unreleased]');
  const rest = content.slice(marker.index + marker[0].length);
  const next = /^## /m.exec(rest);
  const body = (next ? rest.slice(0, next.index) : rest).trim();
  if (!body) throw new Error('Unreleased has no changes to release');
  const tail = next ? rest.slice(next.index) : rest;
  const before = content.slice(0, marker.index);
  const updated = `${before}## [Unreleased]\n\n## [${version}] - ${releaseDate}\n\n${body}\n\n${tail.replace(/^\s+/, '')}`;
  fs.writeFileSync(file, updated);
  return updated;
}

export function normalizeChangelog(rootDir, { write = false } = {}) {
  const file = path.join(rootDir, 'CHANGELOG.md');
  if (!fs.existsSync(file)) throw new Error('missing CHANGELOG.md');
  const source = fs.readFileSync(file, 'utf8');
  const kept = [];
  let fence = null;
  let removed = 0;
  let skipContinuation = false;
  for (const line of source.replace(/\r\n/g, '\n').split('\n')) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (marker) {
      const char = marker[1][0];
      if (!fence) fence = char;
      else if (fence === char) fence = null;
      kept.push(line);
      continue;
    }
    if (fence) {
      kept.push(line);
      continue;
    }
    if (/^#{1,6}\s+(Verification|Files)\b/i.test(line)) {
      removed += 1;
      skipContinuation = true;
      continue;
    }
    if (skipContinuation && line.trim() !== '' && !/^\s*#{1,6}\s+/.test(line) && !/^-\s+/.test(line)) {
      removed += 1;
      continue;
    }
    skipContinuation = false;
    if (/^\s*-\s+(Verification|Files):/i.test(line)) {
      removed += 1;
      skipContinuation = true;
      continue;
    }
    const inline = line.match(/\s+(?:\*\*)?(?:Verification|Files)(?:\*\*)?:\s*/i);
    if (inline) {
      const prefix = line.slice(0, inline.index).trimEnd();
      if (prefix) kept.push(prefix);
      removed += 1;
      skipContinuation = true;
      continue;
    }
    kept.push(line);
  }
  const content = kept.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/g, '') + '\n';
  if (write) fs.writeFileSync(file, content);
  return { content, removed };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const command = args.includes('--fold') ? 'fold' : (args[0]?.startsWith('--') ? 'check' : (args[0] || 'check'));
  const commandArgs = command === 'check' ? args : args.slice(1);
  const flag = (name) => {
    const i = commandArgs.indexOf(name);
    return i !== -1 ? commandArgs[i + 1] : null;
  };
  const root = path.resolve(flag('--root') || process.cwd());
  try {
    if (command === 'init') {
      initChangelog(root);
      console.log('changelog init: OK (created CHANGELOG.md)');
    } else if (command === 'add') {
      addChangelogEntry(root, { group: flag('--group'), text: flag('--text') });
      console.log('changelog add: OK');
    } else if (command === 'release') {
      const version = flag('--version');
      if (!version) throw new Error('--version is required');
      releaseChangelog(root, { version, date: flag('--date') });
      console.log(`changelog release: OK (${version})`);
    } else if (command === 'normalize') {
      const write = commandArgs.includes('--write');
      const result = normalizeChangelog(root, { write });
      console.log(`changelog normalize: OK (${result.removed} Verification/Files bullets removed${write ? ', wrote CHANGELOG.md' : ', dry run'})`);
    } else if (command === 'fold') {
      const relDir = flag('--dir') || 'docs/changelog';
      const res = foldFragmentArchive(root, { relDir, write: commandArgs.includes('--write'), gitRef: flag('--from') });
      if (!res.ok) throw new Error(res.problems.join('\n'));
      console.log(`changelog fold: OK (${res.fragmentCount} fragments summarized into ${res.bulletCount} bullets across ${res.monthCount} months${commandArgs.includes('--write') ? ', wrote CHANGELOG.md' : ', dry run'} — remove ${relDir}/ with git rm -r next)`);
    } else if (command === 'check') {
      const res = checkChangelog(root, { relDir: flag('--dir') || 'docs/changelog' });
      if (!res.ok) throw new Error(res.problems.join('\n'));
      console.log(`changelog gate: OK (Keep a Changelog, ${res.versionCount} released versions)`);
    } else {
      throw new Error(`unknown command ${command}; use init, add, release, normalize, fold, or check`);
    }
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
