// Transport Node.js : Stockfish 10 (même build WebAssembly que dans le navigateur)
// chargé comme module, pour le harnais de calibrage et les scripts de vérification.
import { Worker } from 'node:worker_threads';
import { MoteurUCI } from '../web/js/analyse/moteur.js';

export function transportNode() {
  // Chaque moteur dans son propre fil : instances indépendantes (tables de hachage séparées).
  const fil = new Worker(new URL('./stockfish-fil.cjs', import.meta.url));
  let rappel = () => {};
  fil.on('message', (l) => rappel(l));
  return {
    envoyer: (ligne) => fil.postMessage(ligne),
    surLigne: (cb) => { rappel = cb; },
    fermer: () => { fil.postMessage('quit'); fil.terminate(); },
  };
}

export function creerMoteurNode(options = {}) {
  return new MoteurUCI(transportNode(), { nom: 'stockfish-10-node', ...options });
}
