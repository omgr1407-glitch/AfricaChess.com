// Modèle d'adversaire : profils, livre, style, vigilance, causes, déterminisme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from '../../web/vendor/chess.js';
import { Hasard } from '../../web/js/commun/hasard.js';
import { choisirCoup, coupsDuLivre, verifierProfil, bonusStyle, CAUSES, SEUIL_EN_PRISE } from '../../web/js/adversaires/modele.js';
import { fournisseurA } from '../../web/js/adversaires/fournisseurs.js';
import { evaluerCoupsRacine } from '../../web/js/adversaires/moteur-a/recherche.js';
import { jouerPartie } from '../../outils/harnais/jouer-partie.mjs';

const profil = (id) => JSON.parse(readFileSync(new URL(`../../donnees/adversaires/${id}.json`, import.meta.url)));
const evaluer = fournisseurA();

test('les trois profils respectent le modèle minimal', () => {
  for (const id of ['fatou', 'brou', 'yao']) assert.deepEqual(verifierProfil(profil(id)), [], id);
  const n = ['fatou', 'brou', 'yao'].map((id) => profil(id).niveau_indicatif);
  assert.ok(n[0] < n[1] && n[1] < n[2], 'niveaux indicatifs ordonnés');
});

test('livre : lignes exactes de M. Brou', () => {
  const brou = profil('brou');
  const j = new Chess();
  ['e4', 'e5'].forEach((s) => j.move(s));
  // Deux lignes commencent par e4 e5 : Dh5 tout de suite, ou Fc4 d'abord.
  assert.deepEqual(coupsDuLivre(brou, 'w', ['e4', 'e5'], j.moves()).map((x) => x.san).sort(), ['Bc4', 'Qh5']);
  ['Bc4', 'Nc6'].forEach((s) => j.move(s));
  const apres = coupsDuLivre(brou, 'w', ['e4', 'e5', 'Bc4', 'Nc6'], j.moves()).map((x) => x.san).sort();
  assert.deepEqual(apres, ['Qf3', 'Qh5']);
});

test('livre : système de Londres joué « dans l\'ordre possible »', () => {
  const yao = profil('yao');
  const j = new Chess();
  const h = ['d4', 'Nf6'];
  h.forEach((s) => j.move(s));
  assert.deepEqual(coupsDuLivre(yao, 'w', h, j.moves()).map((x) => x.san), ['Bf4']);
  // Si Ff4 est impossible (fou bloqué par un pion e3 déjà joué ? non : case f4 inaccessible),
  // on passe au coup suivant jouable du système : ici e3.
  const j2 = new Chess('rnbqkb1r/pppppppp/8/8/3P1n2/8/PPP1PPPP/RNBQKBNR w KQkq - 0 3');
  const l2 = coupsDuLivre(yao, 'w', ['d4', 'Nf6', 'Nf3', 'Nh5', 'Ng1', 'Nf4'], j2.moves()).map((x) => x.san);
  assert.ok(!l2.includes('Bf4') && l2.length === 1, JSON.stringify(l2));
});

test('livre : Mme Yao contre 1.e4 et 1.d4, rien contre 1.c4 ; profondeur de livre respectée', () => {
  const yao = profil('yao');
  const j = new Chess(); j.move('e4');
  assert.deepEqual(coupsDuLivre(yao, 'b', ['e4'], j.moves()).map((x) => x.san), ['c6']);
  const k = new Chess(); k.move('c4');
  assert.deepEqual(coupsDuLivre(yao, 'b', ['c4'], k.moves()), []);
  const court = { ...yao, profondeur_livre: 0 };
  assert.deepEqual(coupsDuLivre(court, 'b', ['e4'], j.moves()), []);
});

test('style : bonus de dame précoce, captures, roque', () => {
  const j = new Chess();
  ['e4', 'e5'].forEach((s) => j.move(s));
  const qh5 = j.moves({ verbose: true }).find((m) => m.san === 'Qh5');
  assert.equal(bonusStyle(profil('brou').style, qh5, { numeroCoup: 2, meilleurScore: 0, attaqueF7: false }), 0.9);
  assert.equal(bonusStyle(profil('fatou').style, qh5, { numeroCoup: 2, meilleurScore: 0, attaqueF7: false }), 0);
});

test('recherche A : mat en 1 vu dès la profondeur 1 ; dame offerte prise', () => {
  assert.equal(evaluerCoupsRacine('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { profondeur: 1 }).coups[0].uci, 'a1a8');
  assert.equal(evaluerCoupsRacine('rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1', { profondeur: 1 }).coups[0].uci, 'f3h4');
  const r = evaluerCoupsRacine('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', { profondeur: 2, exacts: ['a2a3'] });
  assert.equal(r.coups.find((c) => c.uci === 'a2a3').exact, true);
});

test('vigilance 1 : aucune pièce laissée en prise quand un coup sûr existe', async () => {
  // Position où le meilleur coup « naïf » de Fatou laisse une pièce en prise.
  const fatouVigilante = { ...profil('fatou'), vigilance: 1, hasard: 0 };
  const h = new Hasard(3);
  const historique = [];
  const j = new Chess();
  for (let i = 0; i < 30 && !j.isGameOver(); i++) {
    const d = await choisirCoup({ fen: j.fen(), historique, profil: fatouVigilante, hasard: h, evaluer });
    assert.ok(Object.values(CAUSES).includes(d.cause));
    if (d.cause !== CAUSES.AUCUN_SUR && j.turn() === 'w') {
      assert.ok(d.details.perteNette < SEUIL_EN_PRISE, `${d.san} laisse une pièce en prise`);
    }
    j.move(d.san);
    historique.push(d.san);
  }
});

test('vigilance 0 : les coups qui laissent une pièce en prise ont la cause « menace non vue »', async () => {
  const fatouDistraite = { ...profil('fatou'), vigilance: 0 };
  const h = new Hasard(5);
  const j = new Chess();
  const historique = [];
  let vus = 0;
  for (let i = 0; i < 60 && !j.isGameOver(); i++) {
    const d = await choisirCoup({ fen: j.fen(), historique, profil: fatouDistraite, hasard: h, evaluer });
    if (d.details.perteNette >= SEUIL_EN_PRISE) { assert.equal(d.cause, CAUSES.MENACE); vus++; }
    j.move(d.san);
    historique.push(d.san);
  }
  assert.ok(vus > 0, 'au moins une pièce laissée en prise en 60 demi-coups');
});

test('déterminisme : même graine = même partie ; graine différente = partie différente', async () => {
  const args = { blancs: profil('brou'), noirs: profil('yao'), evaluer };
  const a = await jouerPartie({ ...args, graine: 'det-1' });
  const b = await jouerPartie({ ...args, graine: 'det-1' });
  const c = await jouerPartie({ ...args, graine: 'det-2' });
  assert.equal(a.pgn, b.pgn);
  assert.deepEqual(a.coups.map((x) => x.cause), b.coups.map((x) => x.cause));
  assert.notEqual(a.pgn, c.pgn);
});
