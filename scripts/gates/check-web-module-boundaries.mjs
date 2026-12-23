#!/usr/bin/env node
/**
 * check-web-module-boundaries.mjs — web module-boundary and kit-sourcing gate.
 *
 * Rules:
 *  1. Every features/<dir> belongs to exactly one context in MODULES.
 *  2. Imports within a context are free; imports into features/shell are free.
 *  3. Other cross-context edges (including shell -> other context) require an
 *     ALLOWED_CROSS context pair AND must target an explicit PUBLIC_LEAVES entry.
 *  4. Feature index barrels are forbidden: no index.ts under features/ and no
 *     import specifier ending in `/index` or resolving to a directory index.
 *  5. React Aria and Lucide foundation packages may only be imported inside
 *     web/src/components/ui/kit/ (and nowhere else in web/src).
 *  6. All imports from components/ui must land inside components/ui/kit/ — no
 *     parallel primitive layer outside kit.
 *
 * Exit 0 = clean, exit 1 = violations or unassigned dirs.
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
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

export const ALLOWED_CROSS = [
  ["curation", "playback"],
  ["curation", "system"],
  ["playback", "curation"],
  ["system", "curation"],
  ["system", "playback"],
];

/** Public cross-context leaves (paths relative to web/src, with .js suffix). */
export const PUBLIC_LEAVES = [
  "features/admin/components/StatCard.js",
  "features/admin/components/StatusPill.js",
  "features/edit-entity/EditEntityModal.js",
  "features/edit-entity/FetchLyricsModal.js",
  "features/edit-entity/UploadModal.js",
  "features/edit-entity/UploadResultsModal.js",
  "features/entities/ArtistImage.js",
  "features/entities/Avatar.js",
  "features/entities/CoverArt.js",
  "features/entities/EntityActionsMenu.js",
  "features/entities/EntityDetail.js",
  "features/entities/FavoriteRatingGroup.js",
  "features/entities/FilterPanel.js",
  "features/entities/LibrarySelector.js",
  "features/library-view/LibraryView.js",
  "features/library-view/types.js",
  "features/now-playing/components/NowPlaying.js",
  "features/player/AudioController.js",
  "features/player/NowPlayingAnnouncer.js",
  "features/player/PlayButton.js",
  "features/player/PlayerBar.js",
  "features/playlists/components/CreatePlaylistModal.js",
  "features/playlists/components/SharePlaylistModal.js",
  "features/playlists/pages/GuestPlaylist.js",
  "features/playlists/pages/PlaylistDetail.js",
  "features/settings/components/RenameProgressModal.js",
  "features/songs/components/SongTable.js",
  "features/songs/components/SyncedLyricsEditor.js",
  "features/songs/songDragAdapter.js",
  "features/statistics/components/StatisticsView.js",
  "features/statistics/hooks/useStatistics.js",
];

const FOUNDATION_PKG_RE = /^(?:react-aria-components|react-aria|react-stately|lucide-react)(?:\/|$)/;
const BANNED_FOUNDATION_RE = /^(?:@radix-ui\/|@base-ui(?:-components)?\/|@dnd-kit\/|@mdi\/|tailwindcss-animate(?:\/|$))/;

const ctxOf = (dir) => {
  for (const [ctx, dirs] of Object.entries(MODULES)) if (dirs.includes(dir)) return ctx;
  return null;
};

const walk = (dir, out = []) => {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
};

const withJsExt = (relPath) => {
  const noExt = relPath.replace(/\.(ts|tsx|js)$/, "");
  return `${noExt}.js`;
};

/** Returns { violations: string[], unassigned: string[] }. */
export function checkModuleBoundaries(root = rootDir) {
  const srcRoot = join(root, "web/src");
  const featuresRoot = join(srcRoot, "features");
  const kitPrefix = "src/components/ui/kit/";
  const violations = [];
  const unassigned = new Set();

  if (existsSync(featuresRoot)) {
    for (const dir of readdirSync(featuresRoot)) {
      if (!statSync(join(featuresRoot, dir)).isDirectory()) continue;
      if (ctxOf(dir) === null) unassigned.add(dir);
    }
  }

  const files = walk(srcRoot);
  const allowed = new Set(ALLOWED_CROSS.map(([a, b]) => `${a}->${b}`));
  const publicLeaves = new Set(PUBLIC_LEAVES);

  for (const file of files) {
    const relSrc = relative(srcRoot, file).split("\\").join("/");
    const relRepo = `src/${relSrc}`;
    const isKit = relRepo.startsWith(kitPrefix);
    const line = (idx) => src.slice(0, idx).split("\n").length;

    if (relSrc.startsWith("features/") && /(^|\/)index\.tsx?$/.test(relSrc)) {
      violations.push(`${relRepo} feature-index-barrel (barrels are forbidden — import concrete leaves)`);
    }

    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/(?:from\s*|import\(\s*)["']([^"']+)["']/g)) {
      const spec = m[1];
      const ln = line(m.index);

      if (BANNED_FOUNDATION_RE.test(spec)) {
        violations.push(`${relRepo}:${ln} banned-foundation (${spec})`);
        continue;
      }
      if (FOUNDATION_PKG_RE.test(spec) && !isKit) {
        violations.push(`${relRepo}:${ln} foundation-outside-kit (${spec} — import kit primitives)`);
        continue;
      }

      if (spec === "@/components/ui" || spec.startsWith("@/components/ui/") || spec.includes("components/ui/")) {
        const uiIdx = spec.indexOf("components/ui");
        const tail = spec.slice(uiIdx + "components/ui".length);
        if (tail === "" || tail === "/kit" || (tail.startsWith("/") && !tail.startsWith("/kit/"))) {
          violations.push(`${relRepo}:${ln} non-kit-ui-import (${spec} — import kit leaves from components/ui/kit/)`);
        }
      }

      let target = null;
      if (spec.startsWith("@/")) target = normalize(join(srcRoot, spec.slice(2)));
      else if (spec.startsWith(".")) target = normalize(join(dirname(file), spec));

      const specBase = spec.split("/").pop() ?? "";
      const specStem = specBase.replace(/\.(js|ts|tsx)$/, "");
      if (target === null) continue;

      if (target.startsWith(featuresRoot + "/")) {
        const toDir = target.slice(featuresRoot.length + 1).split("/")[0];
        const toCtx = ctxOf(toDir);
        if (toCtx === null) {
          unassigned.add(toDir);
          continue;
        }

        const fromMatch = relSrc.match(/^features\/([^/]+)\//);
        const fromDir = fromMatch ? fromMatch[1] : null;
        const fromCtx = fromDir ? ctxOf(fromDir) : null;

        const isBarrelSpec = specStem === "index" || existsSync(join(target, "index.ts")) || existsSync(join(target, "index.tsx"));
        if (isBarrelSpec) {
          violations.push(`${relRepo}:${ln} barrel-import (${spec} — import a concrete leaf module)`);
          continue;
        }

        if (fromCtx === null || fromCtx === toCtx || toDir === "shell") continue;
        if (!allowed.has(`${fromCtx}->${toCtx}`)) {
          violations.push(`${relRepo}:${ln} ${fromCtx} -> ${toCtx} (${spec})`);
          continue;
        }
        const targetRel = withJsExt(relative(srcRoot, target).split("\\").join("/"));
        if (!publicLeaves.has(targetRel)) {
          violations.push(`${relRepo}:${ln} non-public-leaf ${fromCtx} -> ${toCtx} (${targetRel} not in PUBLIC_LEAVES)`);
        }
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
    process.exit(1);
  }
  console.log("web module boundaries: clean");
}
