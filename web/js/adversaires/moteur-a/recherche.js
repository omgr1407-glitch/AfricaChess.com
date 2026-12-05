// Approche A : recherche alpha-bêta à la profondeur du personnage.
// Évaluation volontairement simple : matériel + tables de placement des pièces.
// Pas de recherche de calme (quiescence) aux profondeurs 1 et 2 : l'horizon
// court est voulu (contrat 2.6) ; elle est activée à partir de la profondeur 3.
//
// La recherche renvoie un score pour chaque coup de la racine : exact pour les
// coups proches du meilleur (fenêtre), borne haute pour les autres. Le modèle
// d'adversaire (modele.js) choisit ensuite parmi les coups proches.

import {
  Plateau, PION, CAVALIER, FOU, TOUR, DAME, ROI, NOIR, D_PRISE, D_PROMO, versUci,
} from './plateau.js';

const VAL = [0, 100, 320, 330, 500, 900, 0];
export const MAT = 100000;

// Tables de placement (centipions, point de vue des Blancs, rangée 8 en premier).
// Inspirées de la « Simplified Evaluation Function » (T. Michniewski).
const T_PION = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0];
const T_CAVALIER = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50];
const T_FOU = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20];
const T_TOUR = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0];
const T_DAME = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20];
const T_ROI_MILIEU = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20];
const T_ROI_FINALE = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50];
const TABLES = [null, T_PION, T_CAVALIER, T_FOU, T_TOUR, T_DAME, T_ROI_MILIEU];

/** Évaluation statique en centipions, du point de vue du camp au trait. */
export function evaluer(pl) {
  const cs = pl.cases;
  let score = 0;
  let pieces = 0; // matériel hors pions et rois, pour détecter la finale
  for (let c = 0; c < 128; c++) {
    if (c & 0x88) { c += 7; continue; }
    const p = cs[c];
    if (!p) continue;
    const t = p & 7;
    if (t >= CAVALIER && t <= DAME) pieces += VAL[t];
  }
  const finale = pieces <= 1300;
  for (let c = 0; c < 128; c++) {
    if (c & 0x88) { c += 7; continue; }
    const p = cs[c];
    if (!p) continue;
    const t = p & 7;
    const noir = p & NOIR;
    const idx = noir ? ((7 - (c >> 4)) * 8 + (c & 7)) : ((c >> 4) * 8 + (c & 7));
    const table = t === ROI && finale ? T_ROI_FINALE : TABLES[t];
    const v = VAL[t] + table[idx];
    score += noir ? -v : v;
  }
  return pl.trait === NOIR ? -score : score;
}

function valeurPrise(pl, m) {
  // Tri MVV-LVA : victime la plus chère, attaquant le moins cher.
  const vers = (m >> 7) & 127;
  const victime = pl.cases[vers] & 7 || PION; // en passant : pion
  const attaquant = pl.cases[m & 127] & 7;
  return VAL[victime] * 10 - VAL[attaquant] + ((m >> 17) & D_PROMO ? 9000 : 0);
}

function ordonner(pl, coups) {
  const cles = new Map();
  for (const m of coups) cles.set(m, (m >> 17) & (D_PRISE | D_PROMO) ? 100000 + valeurPrise(pl, m) : 0);
  return coups.sort((a, b) => cles.get(b) - cles.get(a));
}

class Recherche {
  constructor(pl, { calme, noeudsMax }) {
    this.pl = pl;
    this.calme = calme;
    this.noeuds = 0;
    this.noeudsMax = noeudsMax;
  }

  calmeRecherche(alpha, beta, ply) {
    this.noeuds++;
    const statique = evaluer(this.pl);
    if (statique >= beta) return beta;
    if (statique > alpha) alpha = statique;
    if (ply > 24) return alpha;
    const coups = ordonner(this.pl, this.pl.pseudoLegaux([], true));
    for (const m of coups) {
      if (!this.pl.jouer(m)) continue;
      const s = -this.calmeRecherche(-beta, -alpha, ply + 1);
      this.pl.annuler(m);
      if (s >= beta) return beta;
      if (s > alpha) alpha = s;
    }
    return alpha;
  }

  _aUnCoup() {
    for (const m of this.pl.pseudoLegaux()) {
      if (this.pl.jouer(m)) { this.pl.annuler(m); return true; }
    }
    return false;
  }

  negamax(prof, alpha, beta, ply) {
    if (this.pl.demiCoups >= 100) return 0;
    if (prof === 0) {
      // Un mat se voit à l'horizon : si le camp au trait est en échec et n'a aucun coup, c'est mat.
      if (this.pl.enEchec() && !this._aUnCoup()) { this.noeuds++; return -MAT + ply; }
      if (this.calme) return this.calmeRecherche(alpha, beta, ply);
      this.noeuds++;
      return evaluer(this.pl);
    }
    this.noeuds++;
    const coups = ordonner(this.pl, this.pl.pseudoLegaux());
    let legaux = 0;
    for (const m of coups) {
      if (!this.pl.jouer(m)) continue;
      legaux++;
      const s = -this.negamax(prof - 1, -beta, -alpha, ply + 1);
      this.pl.annuler(m);
      if (s >= beta) return beta;
      if (s > alpha) alpha = s;
    }
    if (!legaux) return this.pl.enEchec() ? -MAT + ply : 0;
    return alpha;
  }
}

/** Centipions (mats compris) → pions, convention de scoreEnPions : un mat vaut ±(100 − distance en coups). */
export function centipionsEnPions(s) {
  if (s > MAT - 1000) return 100 - Math.ceil((MAT - s) / 2);
  if (s < -MAT + 1000) return -100 + Math.ceil((MAT + s) / 2);
  return s / 100;
}

/**
 * Évalue les coups de la racine.
 * @param {string} fen
 * @param {object} options
 * @param {number} options.profondeur demi-coups (≥ 1)
 * @param {number} [options.fenetre=0.5] écart (pions) sous le meilleur pour lequel le score est exact
 * @param {boolean} [options.calme] recherche de calme (par défaut : profondeur ≥ 3)
 * @param {string[]} [options.exacts] coups UCI dont le score exact est demandé, même hors fenêtre
 * @returns {{ coups: { uci: string, score: number, exact: boolean }[], noeuds: number }}
 *          coups triés par score décroissant ; score en pions, point de vue du camp au trait
 */
export function evaluerCoupsRacine(fen, { profondeur, fenetre = 0.5, calme = profondeur >= 3, noeudsMax = Infinity, exacts = [] } = {}) {
  const pl = new Plateau(fen);
  const r = new Recherche(pl, { calme, noeudsMax });
  const coups = ordonner(pl, pl.legaux());
  const marge = Math.round(fenetre * 100) + 1;
  const resultats = [];
  let meilleur = -Infinity;
  for (const m of coups) {
    pl.jouer(m);
    // Score exact (fenêtre complète) pour le premier coup et pour les coups demandés.
    const alpha = meilleur === -Infinity || exacts.includes(versUci(m)) ? -MAT - 1 : meilleur - marge;
    const s = -r.negamax(profondeur - 1, -(MAT + 1), -alpha, 1);
    pl.annuler(m);
    const exact = s > alpha;
    if (s > meilleur) meilleur = s;
    resultats.push({ uci: versUci(m), cp: s, exact });
  }
  // Un coup exact au moment de sa recherche peut être sorti de la fenêtre ensuite.
  for (const x of resultats) if (x.cp < meilleur - marge && !exacts.includes(x.uci)) x.exact = false;
  resultats.sort((a, b) => b.cp - a.cp);
  return {
    coups: resultats.map((x) => ({ uci: x.uci, score: centipionsEnPions(x.cp), exact: x.exact })),
    noeuds: r.noeuds,
  };
}
