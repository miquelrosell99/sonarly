#!/usr/bin/env node
/**
 * check-go-rings.mjs — Go internal package ring gate.
 *
 * Rings (docs/plan-monorepo-structure-audit.md §4.1):
 *   - platform: server/internal/* packages outside modules/ (audio, config,
 *     db, httpserver, staticfs, buildinfo, contractcheck, …). May import other
 *     platform packages only — NEVER internal/modules/*.
 *   - domain modules: server/internal/modules/<m> (m != opensubsonic). May
 *     import platform packages and sibling domain modules — NEVER
 *     modules/opensubsonic.
 *   - adapter: server/internal/modules/opensubsonic. May import platform and
 *     domain modules inward (the outer HTTP/Subsonic adapter).
 *   - composition roots outside internal/ (cmd/...) may import any ring.
 *
 * All .go files under server/ are scanned, _test.go included. Both single-line
 * `import "x"` and grouped `import ( … )` specs (with aliases, `_`, `.`) are
 * parsed. Dependency-free (Node stdlib only).
 * Self-tests: node --test scripts/gates/check-go-rings.test.mjs
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const rootDir = join(dirname(fileURLToPath(import.meta.url)), "../..");

function walkGo(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walkGo(p, out);
    else if (e.endsWith(".go")) out.push(p);
  }
  return out;
}

/** Extracts import path strings from Go source (handles comments, aliases, blocks). */
export function extractGoImports(src) {
  const clean = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
  const specs = [];
  for (const m of clean.matchAll(/\bimport\s*\(([\s\S]*?)\)/g)) {
    for (const s of m[1].matchAll(/"([^"]+)"/g)) specs.push(s[1]);
  }
  const withoutBlocks = clean.replace(/\bimport\s*\([\s\S]*?\)/g, "");
  for (const m of withoutBlocks.matchAll(/\bimport\s+(?:[\w.]+\s+)?"([^"]+)"/g)) {
    specs.push(m[1]);
  }
  return specs;
}

function importerRing(relFile) {
  // relFile uses forward slashes, relative to server/.
  const m = relFile.match(/^internal\/modules\/([^/]+)\//);
  if (m) return m[1] === "opensubsonic" ? "adapter" : "domain";
  if (relFile.startsWith("internal/")) return "platform";
  return "outside";
}

function targetRing(spec, modulePath) {
  const prefix = modulePath + "/internal/";
  if (!spec.startsWith(prefix)) return null;
  const rest = spec.slice(prefix.length);
  if (rest === "modules/opensubsonic" || rest.startsWith("modules/opensubsonic/")) return "adapter";
  if (rest.startsWith("modules/")) return "domain";
  return "platform";
}

/** Returns { violations: string[], checkedFiles: number }. */
export function checkGoRings(root = rootDir) {
  const serverRoot = join(root, "server");
  const goMod = readFileSync(join(serverRoot, "go.mod"), "utf8");
  const modulePath = goMod.match(/^module\s+(\S+)/m)?.[1];
  if (!modulePath) throw new Error(`module directive not found in ${serverRoot}/go.mod`);

  const files = walkGo(serverRoot);
  const violations = [];
  for (const file of files) {
    const rel = relative(serverRoot, file).split("\\").join("/");
    const from = importerRing(rel);
    if (from === "outside") continue;
    const src = readFileSync(file, "utf8");
    for (const spec of extractGoImports(src)) {
      const to = targetRing(spec, modulePath);
      if (!to) continue;
      if (from === "platform" && (to === "domain" || to === "adapter")) {
        violations.push(`${rel}: platform must not import ${to} (${spec})`);
      } else if (from === "domain" && to === "adapter") {
        violations.push(`${rel}: domain module must not import opensubsonic (${spec})`);
      }
    }
  }
  return { violations, checkedFiles: files.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { violations, checkedFiles } = checkGoRings();
  for (const v of violations) console.error(`VIOLATION ${v}`);
  if (violations.length > 0) {
    console.error(`go ring violations: ${violations.length}`);
    process.exit(1);
  }
  console.log(`go rings: clean (${checkedFiles} Go files scanned)`);
}
