// Pièces en prise : définition de la vigilance (contrat 2.4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { piecesEnPrise, materiel } from '../../web/js/regles/menaces.js';

const cases = (liste) => Object.fromEntries(liste.map((e) => [e.case, e]));

test('pièce non défendue attaquée : en prise pour toute sa valeur', () => {
  // Cavalier blanc en e5 attaqué par le pion d6, sans défenseur.
  const r = cases(piecesEnPrise('4k3/8/3p4/4N3/8/8/8/4K3 b - - 0 1', 'w'));
  assert.deepEqual(r.e5, { case: 'e5', piece: 'n', par: 'p', gain: 3, defendue: false });
});

test('pièce défendue attaquée par une pièce de moindre valeur : en prise', () => {
  // Cavalier e5 défendu par le pion d4, attaqué par le pion d6 : gain 3 − 1 = 2.
  const r = cases(piecesEnPrise('4k3/8/3p4/4N3/3P4/8/8/4K3 b - - 0 1', 'w'));
  assert.equal(r.e5.gain, 2);
  assert.equal(r.e5.defendue, true);
});

test('pièce défendue attaquée par une pièce de plus grande valeur : pas en prise', () => {
  // Cavalier e5 défendu par d4, attaqué seulement par la tour e8.
  assert.deepEqual(piecesEnPrise('4r1k1/8/8/4N3/3P4/8/8/6K1 b - - 0 1', 'w'), []);
});

test('pion défendu attaqué par un pion : pas en prise', () => {
  assert.deepEqual(piecesEnPrise('4k3/8/3p4/4P3/3P4/8/8/4K3 b - - 0 1', 'w'), []);
});

test('un défenseur cloué ne défend pas', () => {
  // Cd4 défendu par Fc3, mais Fc3 est cloué par Fa5 contre le roi e1 : Txd4 gagne le cavalier.
  const r = cases(piecesEnPrise('3rk3/8/8/b7/3N4/2B5/8/4K3 b - - 0 1', 'w'));
  assert.equal(r.d4.gain, 3);
  assert.equal(r.d4.defendue, false);
  // Sans le clouage, la tour qui prend le cavalier défendu perd au change : pas en prise.
  const sansClouage = cases(piecesEnPrise('3rk3/8/8/8/3N4/2B5/8/4K3 b - - 0 1', 'w'));
  assert.equal(sansClouage.d4, undefined);
});

test('coup nul : la victime a le trait, on examine quand même les prises adverses', () => {
  const r = cases(piecesEnPrise('4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1', 'w'));
  assert.equal(r.e5.gain, 3);
});

test('tri par gain décroissant et meilleure prise par case', () => {
  // Dame d5 (non défendue) et cavalier b5 (défendu par la dame) attaqués par le pion c6.
  const r = piecesEnPrise('4k3/8/2p5/1N1Q4/8/8/8/4K3 b - - 0 1', 'w');
  assert.deepEqual(r.map((e) => [e.case, e.gain]), [['d5', 9], ['b5', 2]]);
});

test('matériel', () => {
  assert.deepEqual(materiel('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), { w: 39, b: 39 });
});
