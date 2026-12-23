#!/usr/bin/env node
// Post-build bundle budget gate (FF2). Wired as the final step of
// `pnpm build` — fails the build with a readable report when a limit is
// exceeded so bundle growth can never ship silently.
//
// Limits (raw bytes, KiB = 1024 bytes):
//   entry      — the chunk index.html loads first (app shell + chrome)
//   lazyChunk  — any single non-vendor route/shared chunk
//   total      — every .js asset in dist/assets together
// The vendor chunks (react-*, tanstack-*, dnd-kit-*, wouter-*, zustand-*)
// are excluded from the per-chunk rule: they are bounded by the total.
import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const LIMITS = {
  // 250 → 260 KiB (2026-10-19, shadcn catalog adoption): the normalized
  // catalog Button now serves the shell (AddToPlaylistModal via App, the
  // SponsorButton in the TopBar, the boot-error retry), bringing
  // @radix-ui/react-slot + cva into the entry. Deliberate, ~4 KiB; revisit
  // by lazy-loading the playlist modal, not by de-cataloging the shell.
  // 260 → 380 KiB (2026-10-19, menu/select catalog migration): the Radix
  // dropdown-menu (TopBar user menu, player-bar track/sleep menus) and the
  // Radix select (UploadModal via the TopBar) are shell chrome now — the
  // runtime cost of retiring usePopoverMenu and the native selects, ordered
  // by the owner. ~+100 KiB is the radix menu/select/popover runtime plus
  // the migrated call sites; revisit by lazy-loading the upload flow, not
  // by de-cataloging the shell.
  entry: 380 * 1024,
  lazyChunk: 350 * 1024,
  // 900 → 940 KiB (same migration): the catalog runtime lands in both the
  // entry and the lazy route chunks that host the migrated modals/pages.
  // 940 → 960 KiB (account self-service): baseline sat at 939.3 KiB (0.7 KiB
  // headroom). Self-service API key list/create/reveal/copy/revoke + confirm
  // modal and password form on profile settings plus the playback transcode
  // card add ~10 KiB of lazy route JS (entry and lazyChunk limits unchanged).
  // 960 → 970 KiB (ReplayGain slice 5.1): Web Audio GainNode math/graph in the
  // entry player controller + lazy ReplayGain settings card push baseline
  // 960.5 KiB over the 960 KiB ceiling by 0.5 KiB. Entry/lazy limits unchanged.
  // 970 → 990 KiB (Web Audio sample-exact clock engine): scheduler/cache engine
  // ships as its own lazy async chunk (~16.6 KiB) and controller glue adds
  // ~4.8 KiB to entry (377.7 KiB < 380 KiB entry limit), taking total JS from
  // 962.7 KiB to 984.1 KiB. Entry (380) and lazyChunk (350) limits unchanged.
  total: 990 * 1024,
};

const VENDOR_RE = /^(react|tanstack|dnd-kit|wouter|zustand)-.+\.js$/;
const DND_VENDOR_RE = /^dnd-kit-.+\.js$/;
// Static import specifiers in a built chunk (`from"./x.js"`, `import"./x.js"`).
// Dynamic `import("./x.js")` has no `from` and is intentionally not matched —
// lazy chunks load through it.
const STATIC_IMPORT_RE = /(?:\bfrom\s*|\bimport\s*)(["'])(\.\/[^"']+)\1/g;
const KIB = 1024;

const fmt = (bytes) => `${(bytes / KIB).toFixed(1)} KiB`;

// The entry chunk is the script index.html executes; Rollup names every
// unnamed chunk `index-*.js`, so the HTML reference is the only reliable
// way to tell the entry apart from the other index chunks.
function findEntryChunk(assetsDir) {
  const htmlPath = join(assetsDir, '..', 'index.html');
  if (!existsSync(htmlPath)) return null;
  const html = readFileSync(htmlPath, 'utf8');
  const match = html.match(/<script[^>]+src="[^"]*assets\/([^"]+\.js)"/);
  return match ? match[1] : null;
}

export function checkBudget(assetsDir, limits = LIMITS) {
  const dir = resolve(assetsDir);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  if (files.length === 0) {
    throw new Error(`bundle-budget: no JS assets found in ${dir}`);
  }

  const entryName = findEntryChunk(dir);
  const chunks = files
    .map((name) => ({ name, bytes: statSync(join(dir, name)).size }))
    .sort((a, b) => b.bytes - a.bytes);

  const offenders = [];
  const entry = chunks.find((c) => c.name === entryName);
  if (!entry) {
    offenders.push({ name: '(entry chunk)', bytes: 0, limit: limits.entry, note: 'not found in index.html' });
  } else if (entry.bytes > limits.entry) {
    offenders.push({ ...entry, limit: limits.entry });
  }

  // Audit F19 (plan P8): QueueModal/QueuePanel are lazy, so the entry chunk
  // must never *statically* import the dnd-kit vendor chunk. A static edge
  // means drag-and-drop shipped on first paint again (e.g. /login).
  let entryImports = [];
  if (entryName) {
    const entrySource = readFileSync(join(dir, entryName), 'utf8');
    entryImports = [...entrySource.matchAll(STATIC_IMPORT_RE)].map((m) => m[2].slice(2));
  }
  const forbiddenImports = entryImports.filter((name) => DND_VENDOR_RE.test(name));

  let total = 0;
  for (const chunk of chunks) {
    total += chunk.bytes;
    if (chunk.name === entryName || VENDOR_RE.test(chunk.name)) continue;
    if (chunk.bytes > limits.lazyChunk) {
      offenders.push({ ...chunk, limit: limits.lazyChunk });
    }
  }
  if (total > limits.total) {
    offenders.push({ name: '(total JS)', bytes: total, limit: limits.total });
  }

  return {
    ok: offenders.length === 0 && forbiddenImports.length === 0,
    chunks,
    entryName,
    total,
    offenders,
    entryImports,
    forbiddenImports,
    limits,
  };
}

export function formatReport(result) {
  const lines = [];
  lines.push('Bundle budget:');
  const entryBytes = result.chunks.find((c) => c.name === result.entryName)?.bytes ?? 0;
  lines.push(`  entry ${result.entryName ?? '(none)'} — ${fmt(entryBytes)} / ${fmt(result.limits.entry)}`);
  lines.push(`  total JS — ${fmt(result.total)} / ${fmt(result.limits.total)}`);
  for (const chunk of result.chunks) {
    const tag = chunk.name === result.entryName ? ' [entry]' : VENDOR_RE.test(chunk.name) ? ' [vendor]' : '';
    lines.push(`    ${fmt(chunk.bytes).padStart(10)}  ${chunk.name}${tag}`);
  }
  if (result.offenders.length > 0) {
    lines.push('');
    lines.push('Bundle budget exceeded:');
    for (const o of result.offenders) {
      lines.push(`  ✗ ${o.name}: ${fmt(o.bytes)} over the ${fmt(o.limit)} limit${o.note ? ` (${o.note})` : ''}`);
    }
  }
  if (result.forbiddenImports.length > 0) {
    lines.push('');
    lines.push('Chunk-graph violation:');
    for (const name of result.forbiddenImports) {
      lines.push(`  ✗ entry chunk statically imports ${name} — dnd-kit must stay out of the entry chunk (QueueModal/QueuePanel are lazy, audit F19)`);
    }
  }
  return lines.join('\n');
}

const invokedDirectly =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  const assetsDir = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'assets');
  try {
    const result = checkBudget(assetsDir);
    console.log(formatReport(result));
    if (!result.ok) {
      console.error('\nbundle-budget: build rejected.');
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(`bundle-budget: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  }
}
