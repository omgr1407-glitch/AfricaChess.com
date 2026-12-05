// Revue rapide d'une partie (F-07) : évaluation de chaque position,
// 3 moments clés (plus grosses pertes), puis catégorie de chaque coup.
// Analyse limitée par nœuds, en arrière-plan (Web Worker), interruptible.
//
// Catégories : reprises du prototype « Coach d'échecs » (docs/decisions.md).
// On mesure la perte de CHANCE DE GAIN (0 à 100) du joueur qui vient de jouer,
// pas la perte en pions : perdre 2 pions à +8 est sans conséquence, à égalité
// c'est une gaffe. Le meilleur coup du moteur est toujours « Meilleur ».
// Théorie, Brillant et Occasion manquée (facultatives) ne sont pas reprises en phase 0.
import { Partie } from '../regles/regles.js';
import { PRIORITE, scoreEnPions } from './moteur.js';

export const CATEGORIES = [
  { id: 'meilleur', nom: 'Meilleur coup', symbole: '★', perteMax: 0 },
  { id: 'excellent', nom: 'Excellent', symbole: '!', perteMax: 2 },
  { id: 'bon', nom: 'Bon coup', symbole: '✓', perteMax: 5 },
  { id: 'imprecision', nom: 'Imprécision', symbole: '?!', perteMax: 10 },
  { id: 'erreur', nom: 'Erreur', symbole: '?', perteMax: 20 },
  { id: 'gaffe', nom: 'Gaffe', symbole: '??', perteMax: Infinity },
];

/**
 * Chance de gain des Blancs (0 à 100) à partir d'une évaluation en pions
 * (point de vue des Blancs ; un mat vaut ±(100 − distance), voir scoreEnPions).
 * Formule de Lichess, reprise du prototype.
 */
export function chanceGain(evalPions) {
  if (evalPions >= 50) return 100;
  if (evalPions <= -50) return 0;
  const cp = evalPions * 100;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Perte de chance de gain (≥ 0) du joueur `couleur` entre deux évaluations. */
export function perteChance(evalAvant, evalApres, couleur) {
  const pdv = (x) => (couleur === 'w' ? x : 100 - x);
  return Math.max(0, pdv(chanceGain(evalAvant)) - pdv(chanceGain(evalApres)));
}

/** Précision d'un coup (0 à 100), formule de Lichess ; 100 pour le meilleur coup. */
export function precision(perte, estMeilleur) {
  if (estMeilleur) return 100;
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * perte) - 3.1669));
}

/** Catégorie d'un coup. Seuils : excellent < 2, bon < 5, imprécision < 10, erreur < 20, gaffe ≥ 20. */
export function categoriePour(perte, estMeilleur) {
  if (estMeilleur) return CATEGORIES[0];
  return CATEGORIES.slice(1).find((c) => perte < c.perteMax);
}

/** Positions successives d'une partie : [{ fen, trait, terminale, evalFixe }] et coups UCI. */
export function positionsDe({ fenDepart, coups }) {
  const p = new Partie({ fen: fenDepart });
  const positions = [];
  const detail = [];
  const noter = () => {
    const fin = p.etatFin();
    let evalFixe = null;
    if (fin.terminee && fin.raison === 'mat') evalFixe = fin.resultat === '1-0' ? 100 : -100;
    else if (fin.terminee) evalFixe = 0;
    positions.push({ fen: p.fen(), trait: p.trait(), evalFixe });
  };
  noter();
  for (const san of coups) {
    detail.push(p.jouer(san));
    noter();
  }
  return { positions, coups: detail };
}

/**
 * Positions d'une partie à partir des coups détaillés (Partie#historiqueDetaille, avec fenAvant
 * et fenApres) : rien n'est rejoué, donc aucune longue tâche sur le fil principal.
 * @param {object[]} detail coups détaillés
 * @param {{ raison: string|null, resultat: string }} fin état de fin de la partie
 */
export function positionsDepuisCoups(fenDepart, detail, fin) {
  const traitDe = (fen) => fen.split(' ')[1];
  const positions = [{ fen: fenDepart, trait: traitDe(fenDepart), evalFixe: null }];
  for (const c of detail) positions.push({ fen: c.fenApres, trait: traitDe(c.fenApres), evalFixe: null });
  // Seule la dernière position peut être une fin sur l'échiquier (pas l'abandon ni la nulle acceptée).
  const derniere = positions[positions.length - 1];
  if (fin && fin.raison === 'mat') derniere.evalFixe = fin.resultat === '1-0' ? 100 : -100;
  else if (fin && ['pat', 'materiel-insuffisant', 'cinquante-coups', 'triple-repetition'].includes(fin.raison)) derniere.evalFixe = 0;
  return { positions, coups: detail };
}

/**
 * Analyse une partie.
 * @param {import('./moteur.js').MoteurUCI} moteur
 * @param {{ fenDepart: string, coups: string[], detail?: object[], fin?: object }} partie coups en SAN ;
 *        avec `detail` (coups détaillés) et `fin`, les positions sont prises telles quelles (positionsDepuisCoups)
 * @param {object} [options]
 * @param {number} [options.noeudsRapide=30000] nœuds par position, première passe
 * @param {number} [options.noeudsComplet=150000] nœuds par position, passe complète
 * @param {(etape: object) => void} [options.surProgres]
 * @param {{ annule: boolean }} [options.jeton] mettre annule à true pour arrêter
 */
export async function analyserPartie(moteur, partie, { noeudsRapide = 30000, noeudsComplet = 150000, surProgres = () => {}, jeton = { annule: false } } = {}) {
  const debut = maintenant();
  const { positions, coups } = partie.detail ? positionsDepuisCoups(partie.fenDepart, partie.detail, partie.fin) : positionsDe(partie);
  // Par position : évaluation, meilleur coup et ligne du moteur, pour chaque budget.
  const res = { [noeudsRapide]: new Array(positions.length), [noeudsComplet]: new Array(positions.length) };
  // Par coup : score du coup joué, mesuré dans la même recherche limitée à ce coup (searchmoves).
  const joue = { [noeudsRapide]: new Array(coups.length), [noeudsComplet]: new Array(coups.length) };
  const enCours = new Set();

  const chercher = async (fen, trait, noeuds, coupsCherches) => {
    const tache = moteur.analyser({ fen, noeuds, priorite: PRIORITE.REVUE, coupsCherches });
    enCours.add(tache);
    try {
      const r = await tache.promesse;
      return { eval: scoreEnPions(r.lignes[0].score, trait), meilleur: r.meilleur, pv: r.lignes[0].pv };
    } finally {
      enCours.delete(tache);
    }
  };
  const verifierAnnulation = () => {
    if (jeton.annule) {
      for (const t of enCours) t.annuler();
      throw new Error('Revue annulée');
    }
  };
  const position = async (i, noeuds) => {
    verifierAnnulation();
    if (res[noeuds][i] === undefined) {
      const pos = positions[i];
      res[noeuds][i] = pos.evalFixe !== null ? { eval: pos.evalFixe, meilleur: null, pv: [] } : await chercher(pos.fen, pos.trait, noeuds);
    }
    return res[noeuds][i];
  };
  /**
   * Perte de chance de gain d'un coup : meilleur coup et coup joué comparés dans des
   * recherches de même budget depuis la même position. Comparer deux positions
   * successives donne des écarts trompeurs avec peu de nœuds (Stockfish 10 note la
   * position initiale +1,0 puis +0,0 après 1.e4 à 150 000 nœuds).
   */
  const perteDe = async (i, noeuds) => {
    const avant = await position(i, noeuds);
    const c = coups[i];
    if (joue[noeuds][i] === undefined) {
      verifierAnnulation();
      joue[noeuds][i] = avant.meilleur === c.uci ? avant.eval : (await chercher(positions[i].fen, positions[i].trait, noeuds, [c.uci])).eval;
    }
    const estMeilleur = avant.meilleur === c.uci;
    const perte = estMeilleur ? 0 : perteChance(avant.eval, joue[noeuds][i], c.couleur);
    return { perte, estMeilleur };
  };
  const fiche = async (i) => {
    const { perte, estMeilleur } = await perteDe(i, noeudsComplet);
    const avant = res[noeudsComplet][i];
    const apres = await position(i + 1, noeudsComplet);
    return {
      demiCoup: i, coup: coups[i], san: coups[i].san, uci: coups[i].uci, couleur: coups[i].couleur,
      perte, categorie: categoriePour(perte, estMeilleur), precision: precision(perte, estMeilleur),
      meilleurUci: avant.meilleur, evalAvant: avant.eval, evalApres: apres.eval, evalJoue: joue[noeudsComplet][i],
      pvAvant: avant.pv || [], pvApres: apres.pv || [],
    };
  };

  // Passe 1 : tous les coups, peu de nœuds.
  const pertesRapides = [];
  for (let i = 0; i < coups.length; i++) {
    pertesRapides.push((await perteDe(i, noeudsRapide)).perte);
    surProgres({ passe: 1, fait: i + 1, total: coups.length });
  }
  const indicesMoments = pertesRapides
    .map((perte, i) => ({ perte, i }))
    .sort((a, b) => b.perte - a.perte)
    .slice(0, 3)
    .map((m) => m.i)
    .sort((a, b) => a - b);

  // Passe 1 bis : les 3 moments clés, approfondis.
  const moments = [];
  for (const i of indicesMoments) moments.push(await fiche(i));
  const tempsMomentsMs = maintenant() - debut;
  surProgres({ passe: 'moments', moments, tempsMs: tempsMomentsMs });

  // Passe 2 : revue complète.
  const detailCoups = [];
  for (let i = 0; i < coups.length; i++) {
    detailCoups.push(await fiche(i));
    surProgres({ passe: 2, fait: i + 1, total: coups.length });
  }
  const evaluations = positions.map((_, i) => res[noeudsComplet][i] && res[noeudsComplet][i].eval);
  return { moments, coups: detailCoups, evaluations, tempsMomentsMs, tempsCompletMs: maintenant() - debut };
}

function maintenant() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
