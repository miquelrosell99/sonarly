import { spawn, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const supportDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(supportDir, '../..');
const repoRoot = path.resolve(webDir, '..');
const serverDir = path.join(repoRoot, 'server');
const scriptsDir = path.join(repoRoot, 'scripts', 'screenshots');

const port = Number(process.argv[2] ?? process.env.SONARLY_FULL_PORT ?? 3100);
const baseURL = `http://127.0.0.1:${port}`;
const statePath = `/tmp/sonarly-full-e2e-${port}-state.json`;

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  console.log('[full-server] building fresh web client into web/dist');
  execFileSync('npm', ['run', 'build'], { cwd: webDir, stdio: 'inherit', timeout: 240_000 });
  const webDist = path.join(webDir, 'dist');
  if (!existsSync(path.join(webDist, 'index.html'))) {
    throw new Error(`web/dist not built at ${webDist} after npm run build`);
  }

  const cacheDir = '/tmp/sonarly-e2e-seed-library-cache';
  const cacheMarker = path.join(cacheDir, '.complete');
  if (!existsSync(cacheMarker)) {
    const tmpCache = `${cacheDir}-tmp-${process.pid}`;
    rmSync(tmpCache, { recursive: true, force: true });
    mkdirSync(tmpCache, { recursive: true });
    console.log(`[full-server] seeding cached music library via seed-library.sh into ${tmpCache}`);
    execFileSync('bash', [path.join(scriptsDir, 'seed-library.sh'), tmpCache], { stdio: 'inherit', timeout: 240_000 });
    writeFileSync(path.join(tmpCache, '.complete'), new Date().toISOString());
    rmSync(cacheDir, { recursive: true, force: true });
    cpSync(tmpCache, cacheDir, { recursive: true });
    rmSync(tmpCache, { recursive: true, force: true });
  }

  const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'sonarly-full-e2e-'));
  const libraryPath = path.join(tempRoot, 'library');
  const secondLibraryPath = path.join(tempRoot, 'second-library');
  const dataDir = path.join(tempRoot, 'data');
  const ingestPath = path.join(tempRoot, 'ingest');
  mkdirSync(libraryPath, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(ingestPath, { recursive: true });

  for (const entry of readdirSync(cacheDir)) {
    if (entry.startsWith('.')) continue;
    cpSync(path.join(cacheDir, entry), path.join(libraryPath, entry), { recursive: true });
  }

  // A separate library with unique artist/album/song titles for non-admin scope tests.
  const scopedDir = path.join(secondLibraryPath, 'Hidden Scoped Artist', 'Hidden Scope Album');
  mkdirSync(scopedDir, { recursive: true });
  const firstCover = findFirstCover(cacheDir);
  if (firstCover) cpSync(firstCover, path.join(scopedDir, 'cover.png'));
  for (let i = 1; i <= 4; i++) {
    const freq = 220 + i * 90;
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `sine=frequency=${freq}:duration=4`,
      '-c:a', 'libmp3lame', '-b:a', '128k', '-id3v2_version', '3',
      '-metadata', `title=Scoped Secret ${i}`,
      '-metadata', 'artist=Hidden Scoped Artist',
      '-metadata', 'album=Hidden Scope Album',
      '-metadata', 'album_artist=Hidden Scoped Artist',
      '-metadata', `track=${i}`,
      '-metadata', 'genre=Ambient',
      path.join(scopedDir, `${String(i).padStart(2, '0')} - Scoped Secret ${i}.mp3`),
    ], { timeout: 60_000 });
  }

  const binaryPath = path.join(tempRoot, 'sonarly-server');
  console.log(`[full-server] building Go server into ${binaryPath}`);
  execFileSync('go', ['build', '-o', binaryPath, './cmd/sonarly'], { cwd: serverDir, stdio: 'inherit', timeout: 240_000 });

  const admin = {
    username: `e2e_admin_${randomBytes(3).toString('hex')}`,
    password: `E2eAdmin!${randomBytes(8).toString('hex')}`,
  };
  const sessionSecret = randomBytes(32).toString('hex');
  const dbPath = path.join(dataDir, 'sonarly.db');

  const env = {
    ...process.env,
    SONARLY_ADDR: `127.0.0.1:${port}`,
    SESSION_SECRET: sessionSecret,
    SONARLY_DB_PATH: dbPath,
    SONARLY_DATA_DIR: dataDir,
    SONARLY_LIBRARY_PATH: libraryPath,
    SONARLY_INGEST_PATH: ingestPath,
    SONARLY_WEB_DIST: webDist,
    SONARLY_SCAN_INTERVAL_MINUTES: '60',
    SONARLY_SIGNUP_ENABLED: 'false',
  };

  writeFileSync(statePath, JSON.stringify({
    port, baseURL, tempRoot, libraryPath, secondLibraryPath, dataDir, dbPath, ingestPath, admin,
  }, null, 2));

  let child = null;
  let cleaning = false;
  const cleanup = async (exitCode) => {
    if (cleaning) return;
    cleaning = true;
    try {
      if (child && !child.killed) {
        child.kill('SIGTERM');
        await Promise.race([
          new Promise((resolve) => child.once('exit', resolve)),
          sleep(4000).then(() => { if (child && !child.killed) child.kill('SIGKILL'); }),
        ]);
      }
    } catch { /* best-effort stop */ }
    rmSync(tempRoot, { recursive: true, force: true });
    try { unlinkSync(statePath); } catch { /* already gone */ }
    process.exit(exitCode);
  };

  process.on('SIGTERM', () => { void cleanup(0); });
  process.on('SIGINT', () => { void cleanup(0); });
  process.on('uncaughtException', (err) => {
    console.error('[full-server] uncaught error', err);
    void cleanup(1);
  });

  child = spawn(binaryPath, [], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => process.stdout.write(`[server] ${d}`));
  child.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
  child.on('exit', (code) => {
    if (!cleaning) {
      console.error(`[full-server] server exited unexpectedly with code ${code}`);
      void cleanup(code ?? 1);
    }
  });

  for (let i = 0; i < 240; i++) {
    try {
      const res = await fetch(`${baseURL}/healthz`);
      if (res.ok) {
        console.log(`[full-server] healthy at ${baseURL} (temp root ${tempRoot})`);
        return;
      }
    } catch { /* not up yet */ }
    await sleep(250);
  }
  console.error('[full-server] server did not become healthy within 60s');
  await cleanup(1);
}

function findFirstCover(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith('.')) continue;
    const p = path.join(dir, entry);
    try {
      for (const sub of readdirSync(p)) {
        const cover = path.join(p, sub, 'cover.png');
        if (existsSync(cover)) return cover;
      }
    } catch { /* not a directory */ }
  }
  return null;
}

void main();
