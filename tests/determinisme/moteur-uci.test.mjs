// Couche analyse : file d'attente, priorités, annulation, limites (avec Stockfish 10 sous Node).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creerMoteurNode } from '../../outils/stockfish-node.mjs';
import { PRIORITE, AnalyseAnnulee, lireInfo, scoreEnPions } from '../../web/js/analyse/moteur.js';

const DEPART = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('lecture des lignes info', () => {
  const i = lireInfo('info depth 15 seldepth 20 multipv 2 score cp -70 nodes 300029 nps 1304473 time 230 pv e2e4 e7e5');
  assert.deepEqual(i, { multipv: 2, profondeur: 15, score: { cp: -70 }, noeuds: 300029, nps: 1304473, tempsMs: 230, pv: ['e2e4', 'e7e5'], borne: false });
  // Une borne est gardée et marquée (dernière sortie d'une recherche arrêtée sur sa limite de nœuds).
  assert.equal(lireInfo('info depth 3 score cp 10 lowerbound nodes 5 pv e2e4').borne, true);
  assert.equal(lireInfo('info depth 3 nodes 5 pv e2e4'), null);
  // Stockfish.js ajoute parfois « bmc » après la suite principale.
  assert.deepEqual(lireInfo('info depth 9 score cp 300 nodes 9 pv d3e1 c2d1 e1f3 bmc 0.5').pv, ['d3e1', 'c2d1', 'e1f3']);
  assert.equal(scoreEnPions({ cp: 150 }, 'b'), -1.5);
  assert.equal(scoreEnPions({ mat: 2 }, 'w'), 98);
  assert.equal(scoreEnPions({ mat: -1 }, 'w'), -99);
});

test('moteur : analyse limitée, MultiPV, file à priorités et annulation', async (t) => {
  const m = creerMoteurNode();
  t.after(() => m.fermer());
  await m.pret();
  assert.match(m.identite, /Stockfish/);

  assert.throws(() => m.analyser({ fen: DEPART }), /nœuds ou par temps/);

  const r = await m.analyser({ fen: DEPART, noeuds: 20000, multipv: 5 }).promesse;
  assert.equal(r.lignes.length, 5);
  assert.ok(r.meilleur);
  assert.ok(r.noeuds >= 20000 && r.noeuds < 40000, `nœuds : ${r.noeuds}`);

  // Mat en 1 trouvé.
  const mat = await m.analyser({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', noeuds: 5000 }).promesse;
  assert.equal(mat.meilleur, 'a1a8');
  assert.deepEqual(mat.lignes[0].score, { mat: 1 });

  // Priorités : une longue tâche de fond est interrompue par un coup d'adversaire, puis relancée.
  const ordre = [];
  const fond = m.analyser({ fen: DEPART, noeuds: 400000, priorite: PRIORITE.FOND });
  fond.promesse.then(() => ordre.push('fond'));
  await new Promise((r2) => setTimeout(r2, 30));
  const urgent = m.analyser({ fen: DEPART, noeuds: 5000, priorite: PRIORITE.COUP_ADVERSAIRE });
  urgent.promesse.then(() => ordre.push('urgent'));
  await Promise.all([fond.promesse, urgent.promesse]);
  assert.deepEqual(ordre, ['urgent', 'fond']);

  // Annulation d'une tâche en cours et d'une tâche en attente.
  const a = m.analyser({ fen: DEPART, noeuds: 5000000 });
  const b = m.analyser({ fen: DEPART, noeuds: 5000 });
  b.annuler();
  await new Promise((r2) => setTimeout(r2, 30));
  a.annuler();
  await assert.rejects(a.promesse, AnalyseAnnulee);
  await assert.rejects(b.promesse, AnalyseAnnulee);
  // Le moteur reste utilisable.
  const c = await m.analyser({ fen: DEPART, coups: ['e2e4'], noeuds: 5000 }).promesse;
  assert.ok(c.meilleur);
});

test('revue : coups notés dans la même recherche (mat du berger)', async () => {
  const { analyserPartie } = await import('../../web/js/analyse/revue.js');
  const { Partie } = await import('../../web/js/regles/regles.js');
  const coups = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
  const p = new Partie({ coups });
  const moteur = creerMoteurNode();
  try {
    await moteur.pret();
    const r = await analyserPartie(moteur, { fenDepart: p.fenDepart, coups, detail: p.historiqueDetaille(), fin: p.etatFin() }, { noeudsRapide: 20000, noeudsComplet: 50000 });
    assert.equal(r.coups.length, 7);
    assert.equal(r.moments.length, 3);
    assert.equal(r.coups[5].categorie.id, 'gaffe', '3... Cf6 permet le mat');
    assert.equal(r.coups[6].categorie.id, 'meilleur', '4. Dxf7#');
    assert.ok(r.moments.some((m) => m.demiCoup === 5));
    assert.equal(r.evaluations.at(-1), 100);
  } finally {
    moteur.fermer();
  }
});
