// Contrat 2.8.1, point 4 : légalité et vérification par moteur de toutes les positions
// et solutions du module Fourchette (mêmes règles que outils/contenu/verifier-contenu.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { creerMoteurNode } from '../../outils/stockfish-node.mjs';
import { verifierPuzzles, verifierReconnaissance, verifierLecon, verifierApplication } from '../../outils/contenu/verifier-contenu.mjs';

const moteur = creerMoteurNode();
await moteur.pret();
after(() => moteur.fermer());

test('puzzles des tests avant et après : solution unique vérifiée', { timeout: 120000 }, async () => {
  assert.deepEqual(await verifierPuzzles(moteur), []);
});
test('reconnaissance : 7 fourchettes gagnantes, 3 distracteurs perdants', { timeout: 120000 }, async () => {
  assert.deepEqual(await verifierReconnaissance(moteur), []);
});
test('leçon et questions', { timeout: 120000 }, async () => {
  assert.deepEqual(await verifierLecon(moteur), []);
});
test('positions de départ de l\'application', { timeout: 120000 }, async () => {
  assert.deepEqual(await verifierApplication(moteur), []);
});
