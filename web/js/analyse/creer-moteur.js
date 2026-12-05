// Création du moteur dans le navigateur.
// Stockfish 10 en WebAssembly dans un Web Worker ; si WebAssembly n'est pas
// disponible ou ne démarre pas, repli sur la version asm.js (plus lente).
import { MoteurUCI } from './moteur.js';
import { transportWorker } from './transport-worker.js';

function avecDelai(promesse, ms, message) {
  return Promise.race([promesse, new Promise((_, rej) => setTimeout(() => rej(new Error(message)), ms))]);
}

/**
 * @param {{ base?: string, delaiMs?: number, variante?: 'wasm'|'asm'|'sf17-lite' }} [options]
 * @returns {Promise<MoteurUCI>} moteur prêt ; moteur.variante indique la version chargée
 */
export async function creerMoteurNavigateur({ base = new URL('../../vendor/', import.meta.url).href, delaiMs = 20000, variante } = {}) {
  const essais = variante ? [variante] : (typeof WebAssembly === 'object' ? ['wasm', 'asm'] : ['asm']);
  const fichiers = { wasm: 'stockfish.js', asm: 'stockfish.asm.js', 'sf17-lite': 'optionnel/sf17-lite.js' };
  let derniereErreur = null;
  for (const v of essais) {
    const transport = transportWorker(base + fichiers[v]);
    const moteur = new MoteurUCI(transport, { nom: `stockfish-${v}` });
    try {
      await avecDelai(moteur.pret(), delaiMs, `Le moteur (${v}) ne répond pas.`);
      moteur.variante = v;
      return moteur;
    } catch (e) {
      derniereErreur = e;
      moteur.fermer();
    }
  }
  throw derniereErreur;
}
