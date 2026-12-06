import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ciblesFourchette, bilanMateriel, evaluerFourchette, fourchettesPossibles } from '../../web/js/pedagogie/fourchette.js';
import { creerMoteurNode } from '../../outils/stockfish-node.mjs';

test('fourchette de cavalier roi + tour', () => {
  // Cavalier blanc e5 → f7+ attaque le roi h8 et la tour d8.
  const fen = '3r3k/6pp/8/4N3/8/8/6PP/6K1 w - - 0 1';
  const r = ciblesFourchette(fen, 'e5f7');
  assert.equal(r.fourchette, true);
  assert.deepEqual(r.cibles.map((c) => c.piece).sort(), ['k', 'r']);
});

test('fourchette de pion sur deux pièces défendues', () => {
  // e4-e5 attaque cavalier d6 et fou f6, tous deux de plus grande valeur que le pion.
  const fen = '6k1/5ppp/3n1b2/8/4P3/8/5PPP/6K1 w - - 0 1';
  assert.equal(ciblesFourchette(fen, 'e4e5').fourchette, true);
});

test('pas de fourchette : une seule cible qui compte', () => {
  // Dame d1-d5 attaque un pion défendu (moins cher) et un cavalier défendu (moins cher).
  const fen = '6k1/1p3p2/2n1p3/8/8/8/6PP/3Q2K1 w - - 0 1'; // c6 défendu par b7, e6 par f7
  const r = ciblesFourchette(fen, 'd1d5');
  assert.equal(r.fourchette, false);
});

test('bilan matériel le long d\'une suite', () => {
  const fen = '3r3k/6pp/8/4N3/8/8/6PP/6K1 w - - 0 1';
  assert.equal(bilanMateriel(fen, ['e5f7', 'h8g8', 'f7d8']), 5);
});

test('fourchettes possibles dans une position', () => {
  assert.deepEqual(fourchettesPossibles('3r3k/6pp/8/4N3/8/8/6PP/6K1 w - - 0 1'), ['e5f7']);
});

test('avec le moteur : gagnante, puis fourchette apparente qui perd', async () => {
  const moteur = creerMoteurNode();
  try {
    await moteur.pret();
    const g = await evaluerFourchette(moteur, '3r3k/6pp/8/4N3/8/8/6PP/6K1 w - - 0 1', 'e5f7', { noeuds: 30000 });
    assert.equal(g.gagnante, true, JSON.stringify(g));
    // Même fourchette, mais f7 est gardée par la dame noire e7 : le cavalier est pris.
    const p = await evaluerFourchette(moteur, '3r3k/4q1pp/8/4N3/8/8/6PP/6K1 w - - 0 1', 'e5f7', { noeuds: 30000 });
    assert.equal(p.fourchette, false, JSON.stringify(p));
  } finally { moteur.fermer(); }
});
