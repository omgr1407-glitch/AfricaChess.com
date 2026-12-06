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

test('détection en partie : fourchette gagnante jouée, fourchette adverse évitée', { timeout: 60000 }, async () => {
  const { detecterEnPartie, positionInversee } = await import('../../web/js/pedagogie/fourchette.js');
  const m = creerMoteurNode();
  await m.pret();
  try {
    // Cc7 fourche les deux tours (le fou f4 protège c7).
    const a = await detecterEnPartie(m, 'r3r1k1/pp3ppp/8/1N6/5B2/8/PP3PPP/2R3K1 w - - 0 1', 'b5c7', { noeuds: 100000 });
    assert.equal(a.jouee, true);
    // Les Noirs menacent Cc2+ (roi + tour a1) ; Rd2 protège c2 : fourchette évitée. Tg1 ne l'évite pas.
    const fen = '4k3/ppp2ppp/8/8/1n6/8/PPP2PPP/R3K2R w - - 0 1';
    const b = await detecterEnPartie(m, fen, 'e1d2', { noeuds: 100000 });
    assert.deepEqual(b.menaces, ['b4c2']);
    assert.equal(b.evitee, true);
    assert.equal((await detecterEnPartie(m, fen, 'h1g1', { noeuds: 100000 })).evitee, false);
    // Pas d'inversion quand le camp au trait est en échec.
    assert.equal(positionInversee('4k3/8/8/8/8/8/8/4K2r w - - 0 1'), null);
  } finally { m.fermer(); }
});
