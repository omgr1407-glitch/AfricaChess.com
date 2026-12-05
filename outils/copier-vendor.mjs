// Copie les bibliothèques tierces de node_modules vers web/vendor.
// Les fichiers copiés sont versionnés : le dossier web/ est servi tel quel.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(racine, 'web', 'vendor');
mkdirSync(vendor, { recursive: true });

const copies = [
  ['node_modules/chess.js/dist/esm/chess.js', 'chess.js'],
  ['node_modules/stockfish/src/stockfish.js', 'stockfish.js'],
  ['node_modules/stockfish/src/stockfish.wasm', 'stockfish.wasm'],
];
for (const [src, dst] of copies) {
  copyFileSync(join(racine, src), join(vendor, dst));
  console.log(`copié : ${src} → web/vendor/${dst}`);
}
