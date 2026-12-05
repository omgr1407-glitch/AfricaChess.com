// Fil (worker_thread) qui héberge une instance de Stockfish 10 pour Node.
// Le module « stockfish » ne crée qu'une instance par fil : un fil par moteur.
const { parentPort } = require('node:worker_threads');
const sf = require('stockfish')();
sf.onmessage = (l) => { if (typeof l === 'string') parentPort.postMessage(l); };
parentPort.on('message', (l) => sf.postMessage(l, true));
