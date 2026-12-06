import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordreAveugle, noterDevinette, noterQuestion, lireTests, mesures, testsEnTexte } from '../../web/js/interface/tests-humains.js';
import { stockageMemoire } from '../../web/js/interface/controleur-partie.js';
import { journalEnTexte } from '../../web/js/interface/journal.js';

const partie = (id, adversaire, mode, resultat, chargement = 'p1', memoireMo = 50) => ({
  id, adversaire, mode, resultat, couleurJoueur: 'w', approche: 'A', graine: '1', raison: 'mat', date: '2026-12-06T10:00:00Z',
  pgn: '[Event "x"]', coups: [], chargement, memoireMo,
});

test('ordre à l\'aveugle : 2 parties par adversaire, tiré une seule fois', () => {
  const st = stockageMemoire();
  const o = ordreAveugle(st);
  assert.deepEqual(o.slice().sort(), ['brou', 'brou', 'fatou', 'fatou', 'yao', 'yao']);
  assert.deepEqual(ordreAveugle(st), o);
});

test('mesures A-10, A-12, A-17, A-18 et journal masqué', () => {
  const st = stockageMemoire();
  const j = [];
  ['fatou', 'brou', 'yao', 'fatou', 'brou', 'yao'].forEach((a, i) => {
    j.push(partie(`a${i}`, a, 'aveugle', '1-0'));
    noterDevinette(st, `a${i}`, i < 4 ? a : 'fatou'); // 4 justes, 2 faux
  });
  for (let i = 0; i < 5; i++) j.push(partie(`f${i}`, 'fatou', 'libre', i < 4 ? '1-0' : '0-1', 'p2'));
  for (let i = 0; i < 5; i++) j.push(partie(`b${i}`, 'brou', 'libre', i < 2 ? '1-0' : '0-1', 'p2'));
  for (let i = 0; i < 5; i++) j.push(partie(`y${i}`, 'yao', 'libre', i === 4 ? '1-0' : '0-1', 'p3'));
  noterQuestion(st, 'fluidite', 4);
  const m = mesures(j, lireTests(st));
  assert.equal(m.aveugle.justes, 4);
  assert.equal(m.aveugle.a10, true);
  assert.deepEqual(m.a12, { fatou: true, brou: false, yao: true });
  assert.equal(m.a17.serie, 10);
  assert.equal(m.a17.atteint, true);
  assert.equal(m.a18, true);
  assert.match(testsEnTexte(m), /A-10 Test à l'aveugle : 4/);
  const masque = journalEnTexte(j.slice(0, 1), { fatou: { nom: 'Fatou' } }, { masquerAveugle: true, devinettes: lireTests(st).devinettes });
  assert.match(masque, /Adversaire mystère/);
  assert.doesNotMatch(masque, /\(juste\)/);
});
