// Aurora Canyon — Polar Night Slalom: hand-in program.
//
// The game itself is a folder of static files (game/): a canvas flight
// game split into ES modules for the world layout, the renderer, the
// HUD, procedural audio and the flight model. It runs offline in a
// desktop browser and asks the network for nothing. This file only
// couriers that folder, plus the screenshots, into the output
// directory and asks the vendored make.fun library to describe the
// result in dossier.json — so what gets judged is exactly what sits
// in this repository.
//
// Try it locally (Node 22 or newer):
//   MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync } from 'node:fs';
import { openSync, readdirSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const destination = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Mirror game/ and screenshots/ into the output tree, byte for byte.
mkdirSync(destination, { recursive: true });
cpSync(join(repoRoot, 'game'), join(destination, 'game'), { recursive: true });
mkdirSync(join(destination, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(destination, 'screenshots'), {
    recursive: true,
  });
}

// Caps the scorer applies: 160 KiB of dossier text, no more than four
// screenshots at 256 KiB apiece, and a game tree small enough that
// screenshots/ and dossier.json still fit under the output cap.
const scorerCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(destination, scorerCaps);
  writeFileSync(join(destination, 'dossier.json'), dossier);
} catch (problem) {
  if (!(problem instanceof DossierError)) throw problem;
  // buildDossier bails on the first refusal it meets; walk the tree
  // ourselves so a local run prints the complete list in one go.
  console.error(explainRefusal(destination, scorerCaps, problem));
  process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// Refusal reporting. Every make.fun game/app kit ships this walk; here it is
// written as small single-purpose helpers so each check reads on its own.
// It only ever looks at directory listings and the first eight bytes of
// each screenshot — enough to mirror what buildDossier would refuse.
// ---------------------------------------------------------------------------

const fmt = (value: number): string => value.toLocaleString('en-US');

function isPlainDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function explainRefusal(dir: string, caps: DossierCaps, err: Error): string {
  let reasons: string[] = [];
  try {
    reasons = [...gameTreeProblems(dir, caps), ...screenshotProblems(dir, caps)];
  } catch {
    // Something vanished mid-walk; buildDossier's own message still
    // names the refusal, so fall through to it.
  }
  if (reasons.length === 0) {
    return `main.ts: no dossier.json written: ${err.message}`;
  }
  const count = reasons.length === 1 ? '1 reason' : `${reasons.length} reasons`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${count}):`,
    ...reasons.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

interface TreeEntry {
  relPath: string;
  bytes: number;
  kind: 'file' | 'directory' | 'other';
}

function walkGameTree(gameDir: string, problems: string[]): TreeEntry[] {
  const entries: TreeEntry[] = [];
  const queue: string[] = [''];
  while (queue.length > 0) {
    const rel = queue.pop()!;
    let children;
    try {
      children = readdirSync(rel === '' ? gameDir : join(gameDir, rel), {
        withFileTypes: true,
      });
    } catch {
      problems.push(`dossier: game/${rel === '' ? '' : `${rel}/`} cannot be read`);
      continue;
    }
    for (const child of children) {
      const relPath = rel === '' ? child.name : `${rel}/${child.name}`;
      const stat = lstatSync(join(gameDir, relPath));
      if (stat.isDirectory()) {
        entries.push({ relPath, bytes: 0, kind: 'directory' });
        queue.push(relPath);
      } else if (stat.isFile()) {
        entries.push({ relPath, bytes: stat.size, kind: 'file' });
      } else {
        entries.push({ relPath, bytes: 0, kind: 'other' });
        problems.push(
          `dossier: game/${relPath} is a symbolic link or special file (game/ holds plain files and directories only)`,
        );
      }
    }
  }
  return entries;
}

function gameTreeProblems(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const gameDir = join(dir, 'game');
  if (!isPlainDirectory(gameDir)) {
    problems.push(
      'dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)',
    );
    return problems;
  }

  const entries = walkGameTree(gameDir, problems);
  const files = entries.filter((e) => e.kind === 'file');
  const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  const tooLong = entries.filter((e) => Buffer.byteLength(e.relPath) > maxPath);
  for (const e of tooLong.slice(0, 5)) {
    problems.push(
      `dossier cap: game/${e.relPath} is a path of ${fmt(Buffer.byteLength(e.relPath))} bytes (max ${fmt(maxPath)})`,
    );
  }
  if (tooLong.length > 5) {
    problems.push(
      `dossier cap: ... and ${fmt(tooLong.length - 5)} more paths under game/ over ${fmt(maxPath)} bytes`,
    );
  }

  const maxEntries = caps.game_max_files ?? Infinity;
  if (entries.length > maxEntries) {
    const perTop = new Map<string, number>();
    for (const e of entries) {
      const [top, ...rest] = e.relPath.split('/');
      if (rest.length > 0) perTop.set(top!, (perTop.get(top!) ?? 0) + 1);
    }
    const busiest = [...perTop]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([top, count]) => `game/${top}/ (${fmt(count)})`);
    problems.push(
      `dossier cap: game/ has ${fmt(entries.length)} files and directories (max ${fmt(maxEntries)})` +
        (busiest.length > 0 ? `; the most in ${busiest.join(', ')}` : ''),
    );
  }

  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  const maxTreeBytes = caps.game_max_bytes ?? Infinity;
  if (totalBytes > maxTreeBytes) {
    const heaviest = [...files]
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((f) => `game/${f.relPath} (${fmt(f.bytes)} bytes)`);
    problems.push(
      `dossier cap: game/'s files come to ${fmt(totalBytes)} bytes (max ${fmt(maxTreeBytes)}); the largest: ${heaviest.join(', ')}`,
    );
  }

  const indexFile = files.find((f) => f.relPath === 'index.html');
  const indexIsDir = entries.some(
    (e) => e.relPath === 'index.html' && e.kind === 'directory',
  );
  if (indexIsDir) {
    problems.push('dossier: game/index.html is a directory, not the page');
  } else if (indexFile === undefined) {
    problems.push(
      "dossier: game/index.html is missing (the page a browser opens, at game's root)",
    );
  } else if (indexFile.bytes > INDEX_HTML_MAX_BYTES) {
    problems.push(
      `dossier cap: game/index.html is ${fmt(indexFile.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`,
    );
  }
  return problems;
}

function screenshotProblems(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const shotsDir = join(dir, 'screenshots');
  if (!isPlainDirectory(shotsDir)) {
    problems.push(
      'dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)',
    );
    return problems;
  }

  let names: string[] = [];
  try {
    names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch {
    problems.push('dossier: screenshots/ cannot be read');
    return problems;
  }

  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(
    caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES,
    DOSSIER_MAX_BYTES,
  );
  if (names.length === 0) {
    problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  }
  if (names.length > maxShots) {
    problems.push(
      `dossier cap: screenshots/ has ${fmt(names.length)} files (max ${fmt(maxShots)}): ${names.join(', ')}`,
    );
  }

  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of names) {
    const path = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      problems.push(
        `dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`,
      );
    }
    const size = lstatSync(path).size;
    if (size > maxShotBytes) {
      problems.push(
        `dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`,
      );
    }
    const head = Buffer.alloc(8);
    const fd = openSync(path, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const looksPng = head.equals(pngMagic);
    const looksJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!looksPng && !looksJpeg) {
      problems.push(
        `dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`,
      );
    }
  }
  return problems;
}
