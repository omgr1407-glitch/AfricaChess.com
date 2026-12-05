// Générateur maison de l'approche A : perft identique à chess.js (contrat 2.8.1, point 2),
// et mêmes coups légaux que chess.js sur des positions tirées de parties aléatoires.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Plateau, versUci } from '../../web/js/adversaires/moteur-a/plateau.js';
import { POSITIONS_PERFT } from './positions-perft.mjs';
import { Chess } from '../../web/vendor/chess.js';
import { Hasard } from '../../web/js/commun/hasard.js';

for (const { nom, fen, attendus } of POSITIONS_PERFT) {
  test(`perft générateur A : ${nom}, profondeurs 1 à 4`, () => {
    const p = new Plateau(fen);
    for (let d = 1; d <= 4; d++) assert.equal(p.perft(d), attendus[d - 1], `profondeur ${d}`);
    assert.equal(p.fen(), new Chess(fen).fen(), 'position restaurée après perft');
  });
}

test('mêmes coups légaux que chess.js sur 3 000 positions de parties aléatoires', () => {
  const h = new Hasard('generateur-a');
  let positions = 0;
  for (let partie = 0; partie < 60 && positions < 3000; partie++) {
    const jeu = new Chess();
    for (let i = 0; i < 150 && !jeu.isGameOver(); i++) {
      const p = new Plateau(jeu.fen());
      const attendus = jeu.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || '')).sort();
      const obtenus = p.legaux().map(versUci).sort();
      assert.deepEqual(obtenus, attendus, jeu.fen());
      assert.equal(p.enEchec(), jeu.inCheck(), jeu.fen());
      positions++;
      const coups = jeu.moves();
      const prises = coups.filter((s) => s.includes('x') || s.includes('='));
      jeu.move(prises.length && h.chance(0.4) ? h.choisir(prises) : h.choisir(coups));
    }
  }
  assert.ok(positions >= 3000);
});
