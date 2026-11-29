// Tumbleworks — the hand-in program (Node 22, standard library only).
// It copies game/ and screenshots/ from beside this file to /output and
// writes /output/dossier.json with the vendored make.fun library.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The program is deterministic: same repository in, same bytes out. It
// writes no timestamps and reads nothing outside its own directory, so two
// runs over the same commit produce byte-identical output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Copy one entry directory (game/ or screenshots/) into /output. */
function copyEntry(name) {
  const src = join(here, name);
  if (!existsSync(src)) return;
  cpSync(src, join(out, name), { recursive: true });
}

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

if (!existsSync(join(here, 'game'))) {
  console.error('main.ts: game/ is missing from the repository');
  process.exitCode = 1;
} else {
  mkdirSync(out, { recursive: true });
  copyEntry('game');
  copyEntry('screenshots');
  writeDossier();
}

/** Build dossier.json from what was copied into /output. */
function writeDossier() {
  try {
    writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`main.ts: no dossier.json written: ${err.message}`);
      process.exitCode = 1;
    } else {
      throw err;
    }
  }
}
