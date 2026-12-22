#!/usr/bin/env node
/**
 * check-web-module-boundaries.mjs — web feature module-boundary gate.
 *
 * Groups web/src/features/* into three contexts measured from 90 days of
 * change coupling (docs/plan-monorepo-structure-audit.md):
 *
 *  1. Every features/<dir> belongs to exactly one context — an unassigned
 *     feature dir fails (assign it deliberately in MODULES).
 *  2. Imports within a context are free.
 *  3. Imports into the shell chrome feature (features/shell) are free.
 *  4. Any other cross-context edge (including shell -> other context, whose
 *     from-context is `system`) must be in ALLOWED_CROSS — the measured
 *     baseline ratchet. New edges fail until the map is amended deliberately.
 *  5. Files outside features/ (App.tsx, components/, hooks/, …) compose
 *     contexts freely and are not restricted by ALLOWED_CROSS.
 *
 * Scans static `from "..."` and dynamic `import("...")` specifiers in .ts/.tsx
 * (tests included). Exit 0 = clean, exit 1 = violations or unassigned dirs.
 * Self-tests: node --test scripts/gates/check-web-module-boundaries.test.mjs
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "../..");

export const MODULES = {
  playback: [
    "now-playing", "player", "songs", "tracks", "albums", "album-artists",
    "artists", "years", "genres", "composers", "labels", "home", "statistics",
    "search", "entities", "library-view",
  ],
  curation: ["playlists", "organize", "edit-entity", "ingest"],
  system: ["shell", "settings", "admin", "auth", "setup", "profile"],
};

/** Measured cross-context baseline (from-context -> to-context). */
export const ALLOWED_CROSS = [
  ["curation", "playback"],
  ["curation", "system"],
  ["playback", "curation"],
  ["system", "curation"],
  ["system", "playback"],
];

const ctxOf = (dir) => {
  for (const [ctx, dirs] of Object.entries(MODULES)) if (dirs.includes(dir)) return ctx;
  return null;
};

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
};

/** Returns { violations: string[], unassigned: string[] }. */
export function checkModuleBoundaries(root = rootDir) {
  const srcRoot = join(root, "web/src");
  const featuresRoot = join(srcRoot, "features");
  const violations = [];
  const unassigned = new Set();

  for (const dir of readdirSync(featuresRoot)) {
    if (!statSync(join(featuresRoot, dir)).isDirectory()) continue;
    if (ctxOf(dir) === null) unassigned.add(dir);
  }

  const files = walk(srcRoot);
  const allowed = new Set(ALLOWED_CROSS.map(([a, b]) => `${a}->${b}`));
  for (const file of files) {
    const rel = relative(srcRoot, file).split("\\").join("/");
    const fromMatch = rel.match(/^features\/([^/]+)\//);
    const fromDir = fromMatch ? fromMatch[1] : null;
    const fromCtx = fromDir ? ctxOf(fromDir) : null;
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/(?:from\s*|import\(\s*)["']([^"']+)["']/g)) {
      const spec = m[1];
      let target = null;
      if (spec.startsWith("@/")) target = normalize(join(srcRoot, spec.slice(2)));
      else if (spec.startsWith(".")) target = normalize(join(dirname(file), spec));
      if (target === null || !target.startsWith(featuresRoot + "/")) continue;
      const toDir = target.slice(featuresRoot.length + 1).split("/")[0];
      const toCtx = ctxOf(toDir);
      if (toCtx === null) {
        unassigned.add(toDir);
        continue;
      }
      if (fromCtx === null || fromCtx === toCtx || toDir === "shell") continue;
      if (!allowed.has(`${fromCtx}->${toCtx}`)) {
        const line = src.slice(0, m.index).split("\n").length;
        violations.push(`${rel}:${line} ${fromCtx} -> ${toCtx} (${spec})`);
      }
    }
  }
  return { violations, unassigned: [...unassigned].sort() };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { violations, unassigned } = checkModuleBoundaries();
  for (const dir of unassigned) {
    console.error(`UNASSIGNED features/${dir}: not in any context — add it to MODULES deliberately`);
  }
  for (const v of violations) console.error(`VIOLATION ${v}`);
  if (unassigned.length > 0 || violations.length > 0) {
    if (violations.length > 0) {
      console.error(`web module-boundary violations: ${violations.length} (new edges need an ALLOWED_CROSS entry with a reason)`);
    }
    process.exit(1);
  }
  console.log("web module boundaries: clean");
}
