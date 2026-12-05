// Catégories de coups fondées sur la perte de chance de gain (reprise du prototype).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chanceGain, perteChance, precision, categoriePour } from '../../web/js/analyse/revue.js';

test('chance de gain : égalité, avantage, mat', () => {
  assert.equal(chanceGain(0), 50);
  assert.ok(Math.abs(chanceGain(1) - 59.1) < 0.1, String(chanceGain(1)));
  assert.ok(Math.abs(chanceGain(-1) - 40.9) < 0.1);
  assert.equal(chanceGain(98), 100);
  assert.equal(chanceGain(-99), 0);
});

test('la même perte en pions compte selon la situation', () => {
  // 2 pions perdus à +8 : « bon coup » ; à égalité : « erreur » ; 3 pions à égalité : « gaffe ».
  assert.equal(categoriePour(perteChance(8, 6, 'w'), false).id, 'bon');
  assert.equal(categoriePour(perteChance(0, -2, 'w'), false).id, 'erreur');
  assert.equal(categoriePour(perteChance(0, -3, 'w'), false).id, 'gaffe');
});

test('perte vue par les Noirs', () => {
  // Les Noirs passent de −1 (bien pour eux) à +1 : ils perdent environ 18 points.
  const p = perteChance(-1, 1, 'b');
  assert.ok(p > 17 && p < 19, String(p));
  assert.equal(perteChance(1, -1, 'b'), 0);
});

test('seuils des catégories et priorité du meilleur coup', () => {
  assert.equal(categoriePour(0, true).id, 'meilleur');
  assert.equal(categoriePour(30, true).id, 'meilleur');
  assert.equal(categoriePour(1.9, false).id, 'excellent');
  assert.equal(categoriePour(2, false).id, 'bon');
  assert.equal(categoriePour(5, false).id, 'imprecision');
  assert.equal(categoriePour(10, false).id, 'erreur');
  assert.equal(categoriePour(20, false).id, 'gaffe');
});

test('précision', () => {
  assert.equal(precision(12, true), 100);
  assert.ok(Math.abs(precision(0, false) - 100) < 0.01);
  assert.ok(precision(10, false) > 60 && precision(10, false) < 64);
  assert.equal(precision(200, false), 0);
});
