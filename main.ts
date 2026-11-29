// Tumbleworks — the hand-in program (Node 22, standard library only).
// It copies game/ and screenshots/ from beside this file to /output and
// writes /output/dossier.json with the vendored make.fun library.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

// The folder this file lives in, and where the hand-in goes.
const projectRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the dossier builder enforces on the hand-in.
const caps = {
  text_max_bytes: 163840, // prose budget for the dossier text
  screenshots: { max: 4, max_bytes: 262144 }, // at most four shots, each small
  game_max_files: 993, // the game folder stays well under a thousand files
  game_max_bytes: 50331648, // 48 MiB ceiling on the game folder
  game_path_max_bytes: 1000, // no single game path may be overlong
};

// Copy one hand-in entry (game/ or screenshots/) into the output folder.
// A missing entry is skipped, not an error — screenshots are optional.
function copyEntry(name: string): void {
  const src = join(projectRoot, name);
  if (!existsSync(src)) return;
  cpSync(src, join(outDir, name), { recursive: true });
}

// Build dossier.json from what was copied into the output folder.
function writeDossierFile(): void {
  try {
    writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: no dossier.json written: ${err.message}`);
      process.exitCode = 1;
    } else {
      throw err;
    }
  }
}

// The program is deterministic: same repository in, same bytes out. It
// writes no timestamps and reads nothing outside its own directory, so two
// runs over the same commit produce byte-identical output.
function handIn(): void {
  if (!existsSync(join(projectRoot, 'game'))) {
    console.error('main.ts: game/ is missing from the repository');
    process.exitCode = 1;
    return;
  }
  mkdirSync(outDir, { recursive: true });
  copyEntry('game');
  copyEntry('screenshots');
  writeDossierFile();
}

handIn();
