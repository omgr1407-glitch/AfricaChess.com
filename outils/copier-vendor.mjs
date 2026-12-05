// Copie les bibliothèques tierces vers web/vendor et les données vers web/data.
// Les fichiers copiés sont versionnés : le dossier web/ est servi tel quel.
// Stockfish 17.1 « lite » (7 Mo) n'est utilisé que par le banc d'essai, à la
// demande ; il n'est jamais chargé par le jeu (contrat, décision F5).
import { copyFileSync, cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(racine, 'web', 'vendor');
mkdirSync(join(vendor, 'optionnel'), { recursive: true });

const copies = [
  ['node_modules/chess.js/dist/esm/chess.js', 'chess.js'],
  ['node_modules/stockfish/src/stockfish.js', 'stockfish.js'],
  ['node_modules/stockfish/src/stockfish.wasm', 'stockfish.wasm'],
  ['node_modules/stockfish/src/stockfish.asm.js', 'stockfish.asm.js'],
];
for (const [src, dst] of copies) {
  copyFileSync(join(racine, src), join(vendor, dst));
  console.log(`copié : ${src} → web/vendor/${dst}`);
}

// Stockfish 17.1 lite mono-thread : téléchargé depuis npm seulement s'il manque.
const sf17js = join(vendor, 'optionnel', 'sf17-lite.js');
if (!existsSync(sf17js)) {
  const tmp = join(tmpdir(), 'sf17-' + Date.now());
  mkdirSync(tmp, { recursive: true });
  execFileSync('npm', ['pack', 'stockfish@17.1.0', '--pack-destination', tmp], { stdio: 'inherit' });
  execFileSync('tar', ['xzf', join(tmp, 'stockfish-17.1.0.tgz'), '-C', tmp]);
  const src = join(tmp, 'package', 'src');
  copyFileSync(join(src, 'stockfish-17.1-lite-single-03e3232.js'), sf17js);
  copyFileSync(join(src, 'stockfish-17.1-lite-single-03e3232.wasm'), join(vendor, 'optionnel', 'sf17-lite.wasm'));
  console.log('copié : Stockfish 17.1 lite mono-thread → web/vendor/optionnel/');
}

// Données (adversaires, contenu pédagogique, partie de référence du banc).
cpSync(join(racine, 'donnees'), join(racine, 'web', 'data'), { recursive: true });
console.log('copié : donnees/ → web/data/');
