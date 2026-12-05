// Déterminisme du générateur aléatoire (contrat 2.4 et 2.8.1, point 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hasard } from '../../web/js/commun/hasard.js';

const suite = (h, n) => Array.from({ length: n }, () => h.suivant());

test('même graine = même suite', () => {
  assert.deepEqual(suite(new Hasard(42), 1000), suite(new Hasard(42), 1000));
  assert.deepEqual(suite(new Hasard('fatou'), 100), suite(new Hasard('fatou'), 100));
});

test('graines différentes = suites différentes', () => {
  assert.notDeepEqual(suite(new Hasard(1), 10), suite(new Hasard(2), 10));
});

test('export puis import : la suite continue à l\'identique', () => {
  const a = new Hasard(7);
  suite(a, 37);
  const b = Hasard.importer(JSON.parse(JSON.stringify(a.exporter())));
  assert.deepEqual(suite(a, 50), suite(b, 50));
});

test('valeurs dans [0, 1) et répartition grossièrement uniforme', () => {
  const h = new Hasard(123);
  const cases = new Array(10).fill(0);
  for (let i = 0; i < 100000; i++) {
    const x = h.suivant();
    assert.ok(x >= 0 && x < 1);
    cases[Math.floor(x * 10)]++;
  }
  for (const c of cases) assert.ok(c > 9500 && c < 10500, `répartition : ${cases}`);
});
