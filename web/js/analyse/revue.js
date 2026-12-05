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
  const pvComplet = new Array(positions.length);
  const evalRapide = new Array(positions.length);
  const evalComplet = new Array(positions.length);
  const meilleurComplet = new Array(positions.length);
  const enCours = new Set();

  const analyser = async (i, noeuds) => {
    const pos = positions[i];
    if (pos.evalFixe !== null) return { eval: pos.evalFixe, meilleur: null, pv: [] };
    const tache = moteur.analyser({ fen: pos.fen, noeuds, priorite: PRIORITE.REVUE });
    enCours.add(tache);
    try {
      const r = await tache.promesse;
      return { eval: scoreEnPions(r.lignes[0].score, pos.trait), meilleur: r.meilleur, pv: r.lignes[0].pv };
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
  const pertes = (evals) => coups.map((c, i) => perteChance(evals[i], evals[i + 1], c.couleur));

  // Passe 1 : toutes les positions, peu de nœuds.
  for (let i = 0; i < positions.length; i++) {
    verifierAnnulation();
    evalRapide[i] = (await analyser(i, noeudsRapide)).eval;
    surProgres({ passe: 1, fait: i + 1, total: positions.length });
  }
  const pertesRapides = pertes(evalRapide);
  const indicesMoments = pertesRapides
    .map((perte, i) => ({ perte, i }))
    .sort((a, b) => b.perte - a.perte)
    .slice(0, 3)
    .map((m) => m.i)
    .sort((a, b) => a - b);

  // Passe 1 bis : les 3 moments clés, approfondis.
  for (const i of indicesMoments) {
    for (const j of [i, i + 1]) {
      verifierAnnulation();
      if (evalComplet[j] === undefined) {
        const r = await analyser(j, noeudsComplet);
        evalComplet[j] = r.eval;
        meilleurComplet[j] = r.meilleur;
        pvComplet[j] = r.pv;
      }
    }
  }
  const moments = indicesMoments.map((i) => {
    const perte = perteChance(evalComplet[i], evalComplet[i + 1], coups[i].couleur);
    const estMeilleur = meilleurComplet[i] === coups[i].uci;
    return {
      demiCoup: i, coup: coups[i], perte, categorie: categoriePour(perte, estMeilleur), precision: precision(perte, estMeilleur),
      meilleurUci: meilleurComplet[i], evalAvant: evalComplet[i], evalApres: evalComplet[i + 1],
      pvAvant: pvComplet[i] || [], pvApres: pvComplet[i + 1] || [],
    };
  });
  const tempsMomentsMs = maintenant() - debut;
  surProgres({ passe: 'moments', moments, tempsMs: tempsMomentsMs });

  // Passe 2 : revue complète.
  for (let i = 0; i < positions.length; i++) {
    verifierAnnulation();
    if (evalComplet[i] === undefined) {
      const r = await analyser(i, noeudsComplet);
      evalComplet[i] = r.eval;
      meilleurComplet[i] = r.meilleur;
      pvComplet[i] = r.pv;
    }
    surProgres({ passe: 2, fait: i + 1, total: positions.length });
  }
  const pertesCompletes = pertes(evalComplet);
  const detailCoups = coups.map((c, i) => ({
    demiCoup: i, san: c.san, uci: c.uci, couleur: c.couleur, perte: pertesCompletes[i],
    categorie: categoriePour(pertesCompletes[i], meilleurComplet[i] === c.uci),
    precision: precision(pertesCompletes[i], meilleurComplet[i] === c.uci),
    meilleurUci: meilleurComplet[i], evalAvant: evalComplet[i], evalApres: evalComplet[i + 1],
    pvAvant: pvComplet[i] || [], pvApres: pvComplet[i + 1] || [],
  }));
  return { moments, coups: detailCoups, evaluations: evalComplet, tempsMomentsMs, tempsCompletMs: maintenant() - debut };
}

function maintenant() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
