// Transport Node.js : Stockfish 10 (même build WebAssembly que dans le navigateur)
// chargé comme module, pour le harnais de calibrage et les scripts de vérification.
import { createRequire } from 'node:module';
import { MoteurUCI } from '../web/js/analyse/moteur.js';

const require = createRequire(import.meta.url);

export function transportNode() {
  const charger = require('stockfish');
  const sf = charger();
  let rappel = () => {};
  sf.onmessage = (l) => { if (typeof l === 'string') rappel(l); };
  // Le module ne garde pas Node en vie à lui seul pendant une recherche.
  const maintien = setInterval(() => {}, 1 << 30);
  return {
    envoyer: (ligne) => sf.postMessage(ligne, true),
    surLigne: (cb) => { rappel = cb; },
    fermer: () => { clearInterval(maintien); try { sf.postMessage('quit', true); } catch { /* rien */ } },
  };
}

export function creerMoteurNode(options = {}) {
  return new MoteurUCI(transportNode(), { nom: 'stockfish-10-node', ...options });
}
