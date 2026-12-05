// Web Worker des adversaires (module) : toute la décision d'un coup tourne ici,
// jamais sur le fil principal (règle du Galaxy A05) — livre, recherche de
// l'approche A, filtre (style, hasard, vigilance) et, pour l'approche B, le
// pilotage de Stockfish dans un second Worker.
//
// Message reçu : { id, fen, historique, profil, approche: 'A'|'B', hasard: état exporté }
// Réponse : { id, decision, hasard: nouvel état, dureeMs } ou { id, erreur }
import { choisirCoup } from '../js/adversaires/modele.js';
import { fournisseurA, fournisseurB } from '../js/adversaires/fournisseurs.js';
import { Hasard } from '../js/commun/hasard.js';
import { MoteurUCI } from '../js/analyse/moteur.js';
import { transportWorker } from '../js/analyse/transport-worker.js';

const evaluerA = fournisseurA();
let evaluerB = null;

function moteurB() {
  if (!evaluerB) {
    const moteur = new MoteurUCI(transportWorker(new URL('../vendor/stockfish.js', import.meta.url).href), { nom: 'stockfish-adversaire' });
    evaluerB = fournisseurB(moteur);
  }
  return evaluerB;
}

self.onmessage = async (e) => {
  const { id, fen, historique, profil, approche, hasard } = e.data;
  const t0 = performance.now();
  try {
    const h = Hasard.importer(hasard);
    const evaluer = approche === 'B' ? moteurB() : evaluerA;
    const decision = await choisirCoup({ fen, historique, profil, hasard: h, evaluer });
    self.postMessage({ id, decision, hasard: h.exporter(), dureeMs: performance.now() - t0 });
  } catch (err) {
    self.postMessage({ id, erreur: String(err && err.stack || err) });
  }
};
self.postMessage({ pret: true });
