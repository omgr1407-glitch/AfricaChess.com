// Contrôleur de partie : sauvegarde à chaque demi-coup et reprise (A-05), nulle, abandon,
// répliques, journal, secours si l'adversaire ne répond pas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ControleurPartie, stockageMemoire, CLE_PARTIE, CLE_JOURNAL,
} from '../../web/js/interface/controleur-partie.js';
import { choisirCoup } from '../../web/js/adversaires/modele.js';
import { fournisseurA } from '../../web/js/adversaires/fournisseurs.js';
import { piecesEnPrise } from '../../web/js/regles/menaces.js';
import { Hasard } from '../../web/js/commun/hasard.js';

const profil = (id) => JSON.parse(readFileSync(new URL(`../../donnees/adversaires/${id}.json`, import.meta.url)));
const profils = { fatou: profil('fatou'), brou: profil('brou'), yao: profil('yao') };

/** Faux client : fait dans le même fil ce que fait le Worker des adversaires. */
function clientLocal({ bloquerB = false } = {}) {
  const evaluer = fournisseurA();
  return {
    appels: [],
    async jouer({ fen, historique, profil: p, approche, hasard }) {
      this.appels.push(approche);
      if (bloquerB && approche === 'B') return new Promise(() => {});
      const h = Hasard.importer(hasard);
      const victime = fen.split(' ')[1] === 'w' ? 'b' : 'w';
      const m = piecesEnPrise(fen, victime)[0];
      const decision = await choisirCoup({ fen, historique, profil: p, hasard: h, evaluer });
      return { decision, hasard: h.exporter(), dureeMs: 1, enPriseJoueur: m && m.gain >= 2 ? m : null };
    },
  };
}

/** Le « joueur » : coups légaux au hasard (graine fixe). */
function coupJoueur(c, h) {
  const legaux = c.partie.coupsLegaux();
  return legaux[h.entier(legaux.length)].uci;
}

const options = { delaiMinimalMs: 0 };

test('A-05 : 20 interruptions sur 20 reprennent la partie à l\'identique', async () => {
  const stockage = stockageMemoire();
  const client = clientLocal();
  const hJoueur = new Hasard('joueur-a05');
  const hCoupure = new Hasard('coupures');
  let partieNo = 0;
  const nouvelle = () => ControleurPartie.nouvelle({ profil: profils.brou, approche: 'A', couleurJoueur: partieNo % 2 ? 'w' : 'b', graine: `a05-${partieNo++}`, client, stockage, ...options });
  let c = nouvelle();
  let reprises = 0;
  while (reprises < 20) {
    if (c.estTerminee()) c = nouvelle();
    if (c.estAuJoueur()) c.jouerJoueur(coupJoueur(c, hJoueur)); else await c.tourAdversaire();
    if (c.estTerminee()) continue;
    if (hCoupure.chance(0.35)) {
      // « Onglet fermé » : on ne garde que le stockage.
      const avant = { fen: c.partie.fen(), journal: JSON.stringify(c.etat.journal), hasard: JSON.stringify(c.etat.hasardAdversaire) };
      c = await ControleurPartie.reprendre({ stockage, client, profils, ...options });
      assert.ok(c, 'partie reprise');
      assert.equal(c.partie.fen(), avant.fen);
      assert.equal(JSON.stringify(c.etat.journal), avant.journal);
      assert.equal(JSON.stringify(c.etat.hasardAdversaire), avant.hasard);
      reprises++;
    }
  }
  assert.equal(reprises, 20);
});

test('reprise : même suite de coups de l\'adversaire qu\'une partie sans interruption', async () => {
  const jouer = async (couper) => {
    const stockage = stockageMemoire();
    const client = clientLocal();
    const h = new Hasard('suite');
    let c = ControleurPartie.nouvelle({ profil: profils.fatou, approche: 'A', couleurJoueur: 'w', graine: 'suite', client, stockage, ...options });
    for (let i = 0; i < 30 && !c.estTerminee(); i++) {
      if (c.estAuJoueur()) c.jouerJoueur(coupJoueur(c, h)); else await c.tourAdversaire();
      if (couper) c = (await ControleurPartie.reprendre({ stockage, client, profils, ...options })) || c;
    }
    return c.partie.historique().join(' ');
  };
  assert.equal(await jouer(true), await jouer(false));
});

test('fin de partie : journal archivé, partie en cours effacée', async () => {
  const stockage = stockageMemoire();
  const c = ControleurPartie.nouvelle({ profil: profils.fatou, approche: 'A', couleurJoueur: 'w', graine: 'fin', client: clientLocal(), stockage, ...options });
  c.jouerJoueur('e4');
  await c.tourAdversaire();
  c.abandonner();
  assert.equal(c.resultatJoueur(), 'defaite');
  assert.equal(stockage.lire(CLE_PARTIE), null);
  const j = stockage.lire(CLE_JOURNAL);
  assert.equal(j.length, 1);
  assert.equal(j[0].resultat, '0-1');
  assert.equal(j[0].raison, 'abandon');
  assert.ok(j[0].coups[1].cause, 'cause simulée du coup de l\'adversaire');
  assert.match(j[0].pgn, /1\. e4 \S+ 0-1$/);
  assert.equal(await ControleurPartie.reprendre({ stockage, client: clientLocal(), profils }), null);
});

test('nulle : refusée avant le coup 25, puis selon l\'évaluation', async () => {
  const stockage = stockageMemoire();
  let evaluation = 0.1;
  const c = ControleurPartie.nouvelle({ profil: profils.fatou, approche: 'A', couleurJoueur: 'w', graine: 'nulle', client: clientLocal(), stockage, evaluer: async () => evaluation, ...options });
  assert.equal(await c.proposerNulle(), false); // coup 1
  // Position du coup 30 (roi et tour contre roi : pas une nulle automatique).
  const { Partie } = await import('../../web/js/regles/regles.js');
  c.partie = new Partie({ fen: '4k3/8/8/8/8/8/8/4K2R w K - 0 30' });
  assert.ok(!c.estTerminee());
  evaluation = 0.5;
  assert.equal(await c.proposerNulle(), false);
  evaluation = -0.3;
  assert.equal(await c.proposerNulle(), true);
  assert.equal(c.resultatJoueur(), 'nulle');
});

test('secours : sans réponse de l\'approche B, l\'approche A joue et le journal le note', async () => {
  const client = clientLocal({ bloquerB: true });
  const c = ControleurPartie.nouvelle({ profil: profils.yao, approche: 'B', couleurJoueur: 'b', graine: 'secours', client, stockage: stockageMemoire(), delaiMinimalMs: 0, delaiSecoursMs: 50 });
  const joue = await c.tourAdversaire();
  assert.ok(joue);
  assert.deepEqual(client.appels, ['B', 'A']);
  assert.equal(c.etat.journal[0].secours, true);
});

test('répliques : au plus une tous les 5 coups', async () => {
  const c = ControleurPartie.nouvelle({ profil: profils.fatou, approche: 'A', couleurJoueur: 'w', graine: 'rep', client: clientLocal(), stockage: stockageMemoire(), ...options });
  const vues = [];
  c.surReplique = (texte, type) => vues.push({ type, coup: c.partie.numeroCoup() });
  c._replique('echec_subi');
  c._replique('prise');
  assert.equal(vues.length, 1);
  assert.equal(vues[0].type, 'echec_subi');
});

test('journal en texte : PGN, temps et cause de chaque coup de l\'adversaire', async () => {
  const { journalEnTexte } = await import('../../web/js/interface/journal.js');
  const stockage = stockageMemoire();
  const c = ControleurPartie.nouvelle({ profil: profils.brou, approche: 'A', couleurJoueur: 'b', graine: 'journal', client: clientLocal(), stockage, ...options });
  await c.tourAdversaire();
  c.jouerJoueur('e5');
  await c.tourAdversaire();
  c.abandonner();
  const texte = journalEnTexte(stockage.lire(CLE_JOURNAL), profils);
  assert.match(texte, /M\. Brou, approche A — joueur avec les Noirs — 1-0 \(abandon\)/);
  assert.match(texte, /1\. e4 \| M\. Brou \| \d+ ms \(attente \d+ ms\) \| livre/);
  assert.match(texte, /1\.\.\. e5 \| joueur \| [\d.]+ s \|/);
  assert.match(texte, /\[Result "1-0"\]/);
});

test('partie courte du module Fourchette : coups de départ, clé propre, arrêt, journal', async () => {
  const stockage = stockageMemoire();
  const cle = 'africachess.fourchette-partie';
  const c = ControleurPartie.nouvelle({
    profil: profils.fatou, approche: 'A', couleurJoueur: 'w', graine: 'f1', client: clientLocal(), stockage, mode: 'fourchette',
    coupsDepart: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'], cle, ...options,
  });
  assert.equal(c.partie.fen(), 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4');
  assert.equal(stockage.lire(CLE_PARTIE), null);
  c.jouerJoueur('Ng5');
  await c.tourAdversaire();
  const r = await ControleurPartie.reprendre({ stockage, client: clientLocal(), profils, cle, ...options });
  assert.equal(r.partie.fen(), c.partie.fen());
  r.arreterExercice();
  assert.equal(r.resultatJoueur(), 'exercice');
  assert.equal(stockage.lire(cle), null);
  const j = stockage.lire(CLE_JOURNAL).at(-1);
  assert.equal(j.mode, 'fourchette');
  assert.equal(j.debut, 6);
  assert.equal(j.coups.length, 2);
  assert.match(j.pgn, /4\. Ng5/);
});
