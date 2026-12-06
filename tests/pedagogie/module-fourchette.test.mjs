import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ModuleFourchette, CLE_MODULE } from '../../web/js/pedagogie/module-fourchette.js';
import { stockageMemoire } from '../../web/js/interface/controleur-partie.js';
import { moduleEnTexte } from '../../web/js/interface/journal.js';

const lire = (n) => JSON.parse(readFileSync(new URL(`../../donnees/pedagogie/fourchette/${n}.json`, import.meta.url), 'utf8'));
const donnees = { puzzles: lire('puzzles'), lecon: lire('lecon'), reconnaissance: lire('reconnaissance'), application: lire('application') };

function resoudreTest(m, { rater = 0 } = {}) {
  let ratés = 0;
  const nom = m.etape;
  while (m.etape === nom) {
    const p = m.puzzleCourant();
    if (p.type === 'fourchette' && ratés < rater && p.pas === 1) { ratés++; assert.equal(m.jouerPuzzle('a1a1').resultat, 'echoue'); continue; }
    const r = m.jouerPuzzle(p.coups[p.pas]);
    if (r.resultat === 'continue') assert.equal(r.reponse, p.coups[p.pas + 1]);
  }
}

test('module complet : ordre des étapes, scores, critères', () => {
  const st = stockageMemoire();
  let m = ModuleFourchette.nouveau(donnees, st);
  assert.equal(m.etape, 'testAvant');
  resoudreTest(m, { rater: 3 });
  assert.deepEqual(m.scoreTest('testAvant'), { fourchette: 3, surFourchette: 6, autre: 2, surAutre: 2 });
  assert.equal(m.etape, 'lecon');
  for (let i = 0; i < 5; i++) { assert.equal(m.etapeLecon().numero, i + 1); m.leconSuivante(); }
  const q1 = m.questionCourante();
  assert.equal(m.repondreQuestion(q1.choix.find((c) => c !== q1.bonne)).correct, false);
  assert.equal(m.repondreQuestion(q1.bonne).correct, true);
  m.repondreQuestion(m.questionCourante().bonne);
  assert.equal(m.scoreQuestions(), 1); // premier essai raté à la question 1
  assert.equal(m.etape, 'reconnaissance');
  // Reprise au milieu d'une étape.
  m = ModuleFourchette.reprendre(donnees, st);
  for (let i = 0; i < 10; i++) {
    const p = m.positionCourante();
    m.repondreReconnaissance(p.type === 'fourchette' ? p.solution : null);
  }
  assert.equal(m.scoreReconnaissance(), 10);
  assert.equal(m.etape, 'application');
  const p1 = m.partieCourante();
  assert.equal(p1.adversaire, 'fatou');
  m.noterDetection({ san: 'Nxf7', uci: 'g5f7', jouee: true, evitee: false });
  m.terminerPartie('*');
  m.terminerPartie('*');
  m.terminerPartie('1-0');
  assert.equal(m.applicationReussie(), true);
  assert.equal(m.etape, 'testApres');
  resoudreTest(m);
  assert.equal(m.etape, 'termine');
  const b = m.bilan();
  assert.equal(b.a13, true); // 6 ≥ 3 + 2
  assert.equal(b.a14, true);
  assert.equal(b.a15, true);
  assert.equal(st.lire(CLE_MODULE).etape, 'termine');
  const t = moduleEnTexte(m);
  assert.match(t, /Test avant : 3 \/ 6/);
  assert.match(t, /Cxf7/);
});

test('reconnaissance : « pas de fourchette » juste sur un distracteur, faux ailleurs', () => {
  const st = stockageMemoire();
  const m = ModuleFourchette.nouveau(donnees, st);
  m.etat.etape = 'reconnaissance';
  const p = m.positionCourante();
  assert.equal(p.type, 'fourchette');
  assert.equal(m.repondreReconnaissance(null).correct, false);
  m.repondreReconnaissance('a1a1');
  assert.equal(m.positionCourante().type, 'distracteur');
  assert.equal(m.repondreReconnaissance(null).correct, true);
});

test('dernier coup d\'un puzzle : un autre mat est accepté', () => {
  const st = stockageMemoire();
  const m = ModuleFourchette.nouveau(donnees, st);
  const p = m.puzzleCourant();
  m.jouerPuzzle(p.coups[1]);
  assert.equal(m.jouerPuzzle('h1h2', { mat: true }).resultat, 'reussi');
});
