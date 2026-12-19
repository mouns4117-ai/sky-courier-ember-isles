// Sky Courier — Ember Isles: hand-in program (Node 22, standard library only).
//
// The game lives in game/ as plain static files and its screenshots in
// screenshots/. This program copies both to the output directory (/output in
// the grader, MAKEFUN_OUTPUT_DIR locally) and writes dossier.json with the
// kit's buildDossier, exactly as the gate rebuilds it.
//
// The output directory may be a mounted directory, so it is emptied by
// removing each entry inside it, never by removing the directory itself.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) {
  rmSync(join(out, entry), { recursive: true, force: true });
}

cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

// The scorer's caps for this bounty: dossier text, screenshot count and size,
// and the game/ tree limits that share /output's own entry and byte caps.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
  console.log("Sky Courier handed in: game/, screenshots/ and dossier.json written.");
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier refused: ${err.message}`);
    console.error("Fix the named file or cap, then run again.");
    process.exitCode = 1;
  } else {
    throw err;
  }
}
