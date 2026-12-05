// Tests des règles sur des positions spéciales (contrat 2.8.1, point 1).
// Chaque cas : position de départ, coups éventuels, puis une attente vérifiée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Partie, RAISONS_FIN } from '../../web/js/regles/regles.js';
import { sanVersFrancais, listeEnFrancais } from '../../web/js/regles/notation.js';

const ROQUES = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';

/**
 * Types d'attentes :
 *  contient: [san…]   les coups doivent être légaux
 *  absent:   [san…]   les coups doivent être illégaux
 *  fin: { raison, resultat }  ou fin: null (partie non terminée)
 *  echec: booléen
 *  champFen: { index, valeur }  (champ n° index de la FEN)
 *  piece: { case, type, couleur } ou { case, vide: true }
 *  nbCoups: { de?, n }
 */
const CAS = [
  // ——— Roque (12) ———
  { nom: 'roque : les deux roques blancs possibles', fen: ROQUES, contient: ['O-O', 'O-O-O'] },
  { nom: 'roque : les deux roques noirs possibles', fen: ROQUES.replace(' w ', ' b '), contient: ['O-O', 'O-O-O'] },
  { nom: 'roque : sans droits, aucun roque', fen: 'r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1', absent: ['O-O', 'O-O-O'] },
  { nom: 'roque : interdit en échec', fen: 'r3k2r/8/8/8/4r3/8/8/R3K2R w KQkq - 0 1', absent: ['O-O', 'O-O-O'], echec: true },
  { nom: 'roque : interdit si le roi traverse une case attaquée (f1)', fen: 'r3k2r/8/8/8/8/5r2/8/R3K2R w KQkq - 0 1', absent: ['O-O'], contient: ['O-O-O'] },
  { nom: 'roque : interdit si le roi arrive sur une case attaquée (g1)', fen: 'r3k2r/8/8/8/8/6r1/8/R3K2R w KQkq - 0 1', absent: ['O-O'], contient: ['O-O-O'] },
  { nom: 'roque : grand roque permis même si b1 est attaquée', fen: 'r3k2r/8/8/8/8/1r6/8/R3K2R w KQkq - 0 1', contient: ['O-O-O', 'O-O'] },
  { nom: 'roque : interdit si une pièce est entre le roi et la tour', fen: 'r3k2r/8/8/8/8/8/8/RN2K1NR w KQkq - 0 1', absent: ['O-O', 'O-O-O'] },
  { nom: 'roque : le déplacement du roi supprime les deux droits', fen: ROQUES, coups: ['Kf1', 'Kf8', 'Ke1', 'Ke8'], absent: ['O-O', 'O-O-O'], champFen: { index: 2, valeur: '-' } },
  { nom: 'roque : le déplacement d\'une tour supprime ce côté seulement', fen: ROQUES, coups: ['Rh2', 'Rh7', 'Rh1', 'Rh8'], absent: ['O-O'], contient: ['O-O-O'], champFen: { index: 2, valeur: 'Qq' } },
  { nom: 'roque : la prise d\'une tour supprime le droit correspondant', fen: 'r3k2r/8/8/8/8/8/6b1/R3K2R b KQkq - 0 1', coups: ['Bxh1'], champFen: { index: 2, valeur: 'Qkq' } },
  { nom: 'roque : le petit roque place le roi en g1 et la tour en f1', fen: ROQUES, coups: ['O-O'], piece: [{ case: 'g1', type: 'k', couleur: 'w' }, { case: 'f1', type: 'r', couleur: 'w' }, { case: 'h1', vide: true }] },
  { nom: 'roque : le grand roque noir place le roi en c8 et la tour en d8', fen: ROQUES.replace(' w ', ' b '), coups: ['O-O-O'], piece: [{ case: 'c8', type: 'k', couleur: 'b' }, { case: 'd8', type: 'r', couleur: 'b' }, { case: 'a8', vide: true }] },

  // ——— Prise en passant (8) ———
  { nom: 'en passant : possible juste après la double avance', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', contient: ['exd6'] },
  { nom: 'en passant : le pion pris disparaît', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', coups: ['exd6'], piece: [{ case: 'd5', vide: true }, { case: 'd6', type: 'p', couleur: 'w' }] },
  { nom: 'en passant : impossible sans case de prise en passant', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - - 0 2', absent: ['exd6'] },
  { nom: 'en passant : créé par une double avance jouée', fen: '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', coups: ['d5'], contient: ['exd6'] },
  { nom: 'en passant : expire au coup suivant', fen: '4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1', coups: ['d5', 'Kd2', 'Ke7'], absent: ['exd6'] },
  { nom: 'en passant : interdit s\'il découvre le roi (clouage horizontal)', fen: '8/8/8/K2pP2r/8/8/8/4k3 w - d6 0 1', absent: ['exd6'] },
  { nom: 'en passant : deux pions peuvent prendre', fen: '4k3/8/8/2PpP3/8/8/8/4K3 w - d6 0 1', contient: ['cxd6', 'exd6'] },
  { nom: 'en passant : côté noir', fen: '4k3/8/8/8/3Pp3/8/8/4K3 b - d3 0 1', contient: ['exd3'] },
  { nom: 'en passant : pare un échec donné par le pion', fen: '8/8/8/2k5/3Pp3/8/8/4K3 b - d3 0 1', echec: true, contient: ['exd3'] },

  // ——— Promotion (8) ———
  { nom: 'promotion : quatre choix de pièce', fen: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1', contient: ['e8=Q', 'e8=R', 'e8=B', 'e8=N'], nbCoups: { de: 'e7', n: 4 } },
  { nom: 'promotion : avec prise, huit coups de pion', fen: '3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1', nbCoups: { de: 'e7', n: 8 }, contient: ['exd8=Q', 'exd8=N'] },
  { nom: 'promotion : sous-promotion en cavalier avec échec', fen: '8/4P1k1/8/8/8/8/8/K7 w - - 0 1', coups: ['e8=N+'], echec: true, piece: [{ case: 'e8', type: 'n', couleur: 'w' }] },
  { nom: 'promotion : côté noir avec échec', fen: '4k3/8/8/8/8/8/p7/4K3 b - - 0 1', contient: ['a1=Q+'] },
  { nom: 'promotion : bloquée par une pièce', fen: '4r3/4P3/8/8/8/8/k7/4K3 w - - 0 1', nbCoups: { de: 'e7', n: 0 } },
  { nom: 'promotion : la pièce choisie est bien posée (tour)', fen: '8/4P3/8/8/8/8/k7/4K3 w - - 0 1', coupsObjet: [{ de: 'e7', vers: 'e8', promotion: 'r' }], piece: [{ case: 'e8', type: 'r', couleur: 'w' }] },
  { nom: 'promotion : en dame donnant mat', fen: 'k7/2P5/1K6/8/8/8/8/8 w - - 0 1', coups: ['c8=Q#'], fin: { raison: RAISONS_FIN.MAT, resultat: '1-0' } },
  { nom: 'promotion : en tour donnant mat', fen: 'k7/2P5/1K6/8/8/8/8/8 w - - 0 1', coups: ['c8=R#'], fin: { raison: RAISONS_FIN.MAT, resultat: '1-0' } },

  // ——— Mat (7) ———
  { nom: 'mat : mat du lion (le plus rapide)', coups: ['f3', 'e5', 'g4', 'Qh4#'], fin: { raison: RAISONS_FIN.MAT, resultat: '0-1' } },
  { nom: 'mat : mat du berger', coups: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'], fin: { raison: RAISONS_FIN.MAT, resultat: '1-0' } },
  { nom: 'mat : mat du couloir', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', coups: ['Ra8#'], fin: { raison: RAISONS_FIN.MAT, resultat: '1-0' } },
  { nom: 'mat : mat à l\'étouffée', fen: '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', coups: ['Nf7#'], fin: { raison: RAISONS_FIN.MAT, resultat: '1-0' } },
  { nom: 'mat : échec parable n\'est pas mat', fen: '6k1/5ppp/8/3b4/8/8/8/R5K1 w - - 0 1', coups: ['Ra8+'], echec: true, fin: null, contient: ['Bxa8'] },
  { nom: 'mat : position de mat donnée directement', fen: '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', fin: { raison: RAISONS_FIN.MAT, resultat: '1-0' } },
  { nom: 'mat : aucun coup légal après le mat', fen: '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', nbCoups: { n: 0 } },

  // ——— Pat (5) ———
  { nom: 'pat : roi en h8 bloqué par dame et roi', fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', fin: { raison: RAISONS_FIN.PAT, resultat: '1/2-1/2' }, echec: false },
  { nom: 'pat : roi en a8 bloqué par la dame', fen: 'k7/8/1Q6/8/8/8/8/7K b - - 0 1', fin: { raison: RAISONS_FIN.PAT, resultat: '1/2-1/2' } },
  { nom: 'pat : provoqué par un coup', fen: 'k7/8/2Q5/8/8/8/8/K7 w - - 0 1', coups: ['Qb6'], fin: { raison: RAISONS_FIN.PAT, resultat: '1/2-1/2' } },
  { nom: 'pat : roi blanc bloqué par roi et pion', fen: '8/8/8/8/8/5k2/5p2/5K2 w - - 0 1', fin: { raison: RAISONS_FIN.PAT, resultat: '1/2-1/2' } },
  { nom: 'pat : pas de pat si un pion peut bouger', fen: '7k/5Q2/6K1/8/8/8/p7/8 b - - 0 1', fin: null, contient: ['a1=Q'] },

  // ——— Répétition (4) ———
  { nom: 'répétition : deux fois ne suffit pas', coups: ['Nf3', 'Nf6', 'Ng1', 'Ng8'], fin: null },
  { nom: 'répétition : triple répétition', coups: ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8'], fin: { raison: RAISONS_FIN.REPETITION, resultat: '1/2-1/2' } },
  { nom: 'répétition : positions avec droits de roque différents non comptées', fen: ROQUES, coups: ['Kd1', 'Kd8', 'Ke1', 'Ke8', 'Kd1', 'Kd8', 'Ke1', 'Ke8'], fin: null },
  // Après Kd1 Kd8, plus aucun droit de roque : la position après le 2e, le 6e et le 10e demi-coup est la même.
  { nom: 'répétition : troisième occurrence après perte des droits', fen: ROQUES, coups: ['Kd1', 'Kd8', 'Ke1', 'Ke8', 'Kd1', 'Kd8', 'Ke1', 'Ke8', 'Kd1', 'Kd8'], fin: { raison: RAISONS_FIN.REPETITION, resultat: '1/2-1/2' } },

  // ——— Règle des 50 coups (3) ———
  { nom: '50 coups : atteinte au 100e demi-coup', fen: '4k3/8/8/8/8/8/8/R3K3 w - - 99 80', coups: ['Ra2'], fin: { raison: RAISONS_FIN.CINQUANTE, resultat: '1/2-1/2' } },
  { nom: '50 coups : pas encore au 99e demi-coup', fen: '4k3/8/8/8/8/8/8/R3K3 w - - 98 80', coups: ['Ra2'], fin: null },
  { nom: '50 coups : un coup de pion remet le compteur à zéro', fen: '4k3/8/8/8/8/8/P7/R3K3 w - - 99 80', coups: ['a3'], fin: null, champFen: { index: 4, valeur: '0' } },
  { nom: '50 coups : une prise remet le compteur à zéro', fen: '4k3/8/8/8/8/8/r7/R3K3 w - - 99 80', coups: ['Rxa2'], fin: null, champFen: { index: 4, valeur: '0' } },

  // ——— Matériel insuffisant (7) ———
  { nom: 'matériel : roi contre roi', fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1', fin: { raison: RAISONS_FIN.MATERIEL, resultat: '1/2-1/2' } },
  { nom: 'matériel : roi et fou contre roi', fen: '4k3/8/8/8/8/8/8/2B1K3 w - - 0 1', fin: { raison: RAISONS_FIN.MATERIEL, resultat: '1/2-1/2' } },
  { nom: 'matériel : roi et cavalier contre roi', fen: '4k3/8/8/8/8/8/8/1N2K3 w - - 0 1', fin: { raison: RAISONS_FIN.MATERIEL, resultat: '1/2-1/2' } },
  { nom: 'matériel : fous de même couleur', fen: '4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1', fin: { raison: RAISONS_FIN.MATERIEL, resultat: '1/2-1/2' } },
  { nom: 'matériel : roi et tour contre roi suffit', fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', fin: null },
  { nom: 'matériel : deux cavaliers ne sont pas déclarés nuls', fen: '4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1', fin: null },
  { nom: 'matériel : roi et pion contre roi suffit', fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', fin: null },

  // ——— Clouages et échecs (3) ———
  { nom: 'clouage : un fou cloué ne peut pas bouger', fen: '4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1', nbCoups: { de: 'e2', n: 0 } },
  { nom: 'échec double : seul le roi peut bouger', fen: '4k3/8/8/8/1b6/8/2N5/r3K3 w - - 0 1', echec: true, seulRoi: true },
  { nom: 'roi : ne peut pas aller sur une case attaquée', fen: '4k3/8/8/8/8/8/3r4/4K3 w - - 0 1', absent: ['Kd1', 'Ke2', 'Kf2'], contient: ['Kxd2', 'Kf1'] },
];

function appliquer(cas) {
  const p = new Partie({ fen: cas.fen });
  for (const san of cas.coups || []) p.jouer(san);
  for (const c of cas.coupsObjet || []) p.jouer(c);
  return p;
}

test(`au moins 50 positions spéciales (${CAS.length})`, () => {
  assert.ok(CAS.length >= 50);
});

for (const cas of CAS) {
  test(cas.nom, () => {
    const p = appliquer(cas);
    const legaux = new Set(p.sanLegaux());
    for (const san of cas.contient || []) assert.ok(legaux.has(san), `${san} devrait être légal ; légaux : ${[...legaux].join(' ')}`);
    for (const san of cas.absent || []) assert.ok(!legaux.has(san), `${san} ne devrait pas être légal`);
    if ('echec' in cas) assert.equal(p.enEchec(), cas.echec);
    if ('fin' in cas) {
      const f = p.etatFin();
      if (cas.fin === null) assert.equal(f.terminee, false, `partie terminée à tort (${f.raison})`);
      else assert.deepEqual({ raison: f.raison, resultat: f.resultat }, cas.fin);
    }
    if (cas.champFen) assert.equal(p.fen().split(' ')[cas.champFen.index], cas.champFen.valeur);
    for (const attendu of cas.piece || []) {
      const reel = p.piece(attendu.case);
      if (attendu.vide) assert.equal(reel, null, `${attendu.case} devrait être vide`);
      else assert.deepEqual(reel, { type: attendu.type, couleur: attendu.couleur });
    }
    if (cas.nbCoups) assert.equal(p.coupsLegaux(cas.nbCoups.de).length, cas.nbCoups.n);
    if (cas.seulRoi) {
      const roi = p.caseRoi(p.trait());
      assert.ok(p.coupsLegaux().every((c) => c.de === roi));
    }
  });
}

test('notation française', () => {
  assert.equal(sanVersFrancais('Nf3'), 'Cf3');
  assert.equal(sanVersFrancais('Bxe5+'), 'Fxe5+');
  assert.equal(sanVersFrancais('Qh4#'), 'Dh4#');
  assert.equal(sanVersFrancais('Rae1'), 'Tae1');
  assert.equal(sanVersFrancais('Kxf2'), 'Rxf2');
  assert.equal(sanVersFrancais('exd8=Q+'), 'exd8=D+');
  assert.equal(sanVersFrancais('e8=N'), 'e8=C');
  assert.equal(sanVersFrancais('O-O-O'), 'O-O-O');
  assert.equal(sanVersFrancais('b4'), 'b4');
  assert.equal(listeEnFrancais(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']), '1. e4 e5 2. Cf3 Cc6 3. Fb5');
  assert.equal(listeEnFrancais(['Nf6', 'Bg5'], { premierNumero: 4, traitAuxNoirs: true }), '4… Cf6 5. Fg5');
});

test('abandon et nulle acceptée', () => {
  const p = new Partie();
  p.jouer('e4');
  p.terminer('abandon', '0-1');
  assert.deepEqual(p.etatFin(), { terminee: true, raison: 'abandon', resultat: '0-1' });
  assert.throws(() => p.jouer('e5'));
  const q = Partie.importer(p.exporter());
  assert.deepEqual(q.etatFin(), p.etatFin());
});

test('coup illégal refusé sans modifier la position', () => {
  const p = new Partie();
  const avant = p.fen();
  assert.throws(() => p.jouer('e5'), /illégal/);
  assert.throws(() => p.jouer('e2e5'), /illégal/);
  assert.equal(p.fen(), avant);
});

test('coups en UCI et en objet', () => {
  const p = new Partie();
  assert.equal(p.jouer('g1f3').san, 'Nf3');
  assert.equal(p.jouer({ de: 'e7', vers: 'e5' }).san, 'e5');
});

test('PGN avec position de départ personnalisée', () => {
  const p = new Partie({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1' });
  p.jouer('Ra8#');
  const pgn = p.pgn({ Event: 'Test' });
  assert.match(pgn, /\[FEN "6k1\/5ppp\/8\/8\/8\/8\/8\/R5K1 w - - 0 1"\]/);
  assert.match(pgn, /1\. Ra8# 1-0/);
});
