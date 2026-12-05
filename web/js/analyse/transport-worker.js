// Transport navigateur : le moteur UCI tourne dans un Web Worker (mono-thread).
// Aucun calcul du moteur n'a lieu sur le fil principal.

/**
 * @param {string} urlScript adresse du script du moteur (ex. 'vendor/stockfish.js')
 */
export function transportWorker(urlScript) {
  const worker = new Worker(urlScript);
  let rappel = () => {};
  worker.onmessage = (e) => rappel(typeof e.data === 'string' ? e.data : String(e.data));
  worker.onerror = (e) => rappel(`erreur-worker ${e.message || ''}`);
  return {
    envoyer: (ligne) => worker.postMessage(ligne),
    surLigne: (cb) => { rappel = cb; },
    fermer: () => worker.terminate(),
  };
}
