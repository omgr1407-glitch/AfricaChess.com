// Couche « pédagogie » : détection automatique d'une fourchette (contrat 2.7).
//
// Définition du contrat : un coup qui, une fois joué, attaque au moins deux pièces
// adverses (le roi compte) dont au moins deux valent plus que la pièce qui attaque
// ou ne sont pas défendues, ET qui ne perd pas de matériel selon l'évaluation du moteur.
//
// Mise en œuvre :
//   ciblesFourchette(fen, uci)  : partie géométrique, sans moteur (rapide, chess.js) ;
//   evaluerFourchette(moteur, fen, uci) : ajoute le moteur. « Ne perd pas de matériel » =
//     le bilan matériel le long de la ligne du moteur qui commence par ce coup (7 demi-coups)
//     est positif ou nul. Une fourchette est dite « gagnante » si ce bilan est d'au moins
//     2 pions (elle gagne au moins une pièce mineure contre un pion, par exemple).

import { Chess } from '../../vendor/chess.js';
import { VALEURS } from '../regles/menaces.js';
import { PRIORITE } from '../analyse/moteur.js';

export const DEMI_COUPS_BILAN = 7;
export const GAIN_GAGNANTE = 2;
const VALEUR_ROI = 100; // le roi « vaut plus » que toute pièce

function jouer(fen, uci) {
  const g = new Chess(fen);
  try {
    const m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
    return { g, m };
  } catch { return null; }
}

/**
 * Partie géométrique : pièces adverses attaquées par la pièce qui vient de jouer.
 * @returns {{ fourchette: boolean, attaquant: string, cibles: { case: string, piece: string, defendue: boolean, compte: boolean }[] } | null}
 *          null si le coup est illégal
 */
export function ciblesFourchette(fen, uci) {
  const j = jouer(fen, uci);
  if (!j) return null;
  const { g, m } = j;
  const moi = m.color;
  const lui = moi === 'w' ? 'b' : 'w';
  const type = m.promotion || m.piece;
  const valeurAttaquant = VALEURS[type];
  const cibles = [];
  for (const rangee of g.board()) {
    for (const p of rangee) {
      if (!p || p.color !== lui) continue;
      if (!g.attackers(p.square, moi).includes(m.to)) continue;
      const defendue = p.type !== 'k' && g.isAttacked(p.square, lui);
      const valeur = p.type === 'k' ? VALEUR_ROI : VALEURS[p.type];
      cibles.push({ case: p.square, piece: p.type, defendue, compte: valeur > valeurAttaquant || !defendue });
    }
  }
  const comptees = cibles.filter((c) => c.compte).length;
  return { fourchette: cibles.length >= 2 && comptees >= 2, attaquant: type, case: m.to, cibles };
}

/** Bilan matériel (pour le camp qui joue en premier) le long d'une suite UCI. */
export function bilanMateriel(fen, pv, n = DEMI_COUPS_BILAN) {
  const g = new Chess(fen);
  const moi = g.turn();
  const materiel = () => {
    let s = 0;
    for (const r of g.board()) for (const p of r) if (p) s += (p.color === moi ? 1 : -1) * VALEURS[p.type];
    return s;
  };
  const avant = materiel();
  for (const u of pv.slice(0, n)) {
    try { g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' }); } catch { break; }
  }
  return materiel() - avant;
}

/**
 * Détection complète (avec le moteur).
 * @param {import('../analyse/moteur.js').MoteurUCI} moteur
 * @returns {Promise<{ fourchette: boolean, gagnante: boolean, bilan: number, pv: string[], cibles: object[] }>}
 */
export async function evaluerFourchette(moteur, fen, uci, { noeuds = 50000, priorite = PRIORITE.FOND } = {}) {
  const geo = ciblesFourchette(fen, uci);
  if (!geo || !geo.fourchette) return { fourchette: false, gagnante: false, bilan: 0, pv: [], cibles: geo ? geo.cibles : [] };
  const r = await moteur.analyser({ fen, noeuds, coupsCherches: [uci], priorite }).promesse;
  let pv = r.lignes[0] && r.lignes[0].pv[0] === uci ? r.lignes[0].pv.slice() : [uci];
  // Suite trop courte (recherche coupée par sa limite de nœuds) : on la complète par de
  // nouvelles recherches depuis sa dernière position, pour que le bilan couvre 7 demi-coups.
  for (let essai = 0; pv.length < DEMI_COUPS_BILAN && essai < 3; essai++) {
    const g = new Chess(fen);
    for (const u of pv) g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' });
    if (g.isGameOver()) break;
    const suite = await moteur.analyser({ fen: g.fen(), noeuds: Math.ceil(noeuds / 2), priorite }).promesse;
    if (!suite.lignes[0] || !suite.lignes[0].pv.length) break;
    pv = pv.concat(suite.lignes[0].pv).slice(0, DEMI_COUPS_BILAN);
  }
  const bilan = bilanMateriel(fen, pv);
  return { fourchette: bilan >= 0, gagnante: bilan >= GAIN_GAGNANTE, bilan, pv, cibles: geo.cibles };
}

/** Coups légaux du camp au trait qui sont des fourchettes géométriques. */
export function fourchettesPossibles(fen) {
  const g = new Chess(fen);
  return g.moves({ verbose: true })
    .map((m) => m.from + m.to + (m.promotion || ''))
    .filter((u) => { const c = ciblesFourchette(fen, u); return c && c.fourchette; });
}

/** Même position, mais avec l'autre camp au trait (pas de prise en passant). null si le camp au trait est en échec. */
export function positionInversee(fen) {
  const g = new Chess(fen);
  if (g.inCheck()) return null;
  const c = fen.split(' ');
  c[1] = c[1] === 'w' ? 'b' : 'w';
  c[3] = '-';
  try { return new Chess(c.join(' ')).fen(); } catch { return null; }
}

/** Fourchettes gagnantes à la disposition du camp au trait (moteur). */
export async function fourchettesGagnantes(moteur, fen, options = {}) {
  const res = [];
  for (const u of fourchettesPossibles(fen)) {
    const e = await evaluerFourchette(moteur, fen, u, options);
    if (e.gagnante) res.push({ uci: u, bilan: e.bilan, pv: e.pv });
  }
  return res;
}

/**
 * Détection en partie (étape « Appliquer ») pour un coup du joueur.
 *   jouee  : le coup est une fourchette gagnante ;
 *   evitee : avant le coup, l'adversaire menaçait une fourchette gagnante (s'il avait eu le trait),
 *            et après le coup il n'en a plus aucune.
 * @returns {Promise<{ jouee: boolean, evitee: boolean, fourchette: object | null, menaces: string[] }>}
 */
export async function detecterEnPartie(moteur, fenAvant, uci, options = {}) {
  const e = await evaluerFourchette(moteur, fenAvant, uci, options);
  const inv = positionInversee(fenAvant);
  let menaces = [];
  if (inv) menaces = (await fourchettesGagnantes(moteur, inv, options)).map((m) => m.uci);
  let evitee = false;
  if (menaces.length) {
    const j = jouer(fenAvant, uci);
    evitee = !!j && !j.g.isGameOver() && (await fourchettesGagnantes(moteur, j.g.fen(), options)).length === 0;
  }
  return { jouee: e.gagnante, evitee, fourchette: e.fourchette ? e : null, menaces };
}
