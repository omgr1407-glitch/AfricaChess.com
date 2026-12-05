// Joue une partie entre deux adversaires simulés (même approche), avec graine.
// Enregistre pour chaque coup la décision du modèle (cause simulée comprise)
// et, si un moteur de référence est fourni, l'évaluation de référence de chaque position.
import { Partie } from '../../web/js/regles/regles.js';
import { Hasard } from '../../web/js/commun/hasard.js';
import { choisirCoup } from '../../web/js/adversaires/modele.js';
import { scoreEnPions } from '../../web/js/analyse/moteur.js';

export const MAX_DEMI_COUPS = 300;
export const NOEUDS_REFERENCE = 20000;

/**
 * @param {object} args
 * @param {object} args.blancs profil
 * @param {object} args.noirs profil
 * @param {(fen, profil) => Promise} args.evaluer fournisseur (A ou B)
 * @param {string|number} args.graine
 * @param {import('../../web/js/analyse/moteur.js').MoteurUCI} [args.reference] moteur de référence (évaluation des erreurs)
 */
export async function jouerPartie({ blancs, noirs, evaluer, graine, reference }) {
  const partie = new Partie();
  const hasards = { w: new Hasard(`${graine}-blancs`), b: new Hasard(`${graine}-noirs`) };
  const profils = { w: blancs, b: noirs };
  const coups = [];
  const evalRef = async (fen) => {
    if (!reference) return null;
    const fin = new Partie({ fen }).etatFin();
    if (fin.terminee) return fin.raison === 'mat' ? (fin.resultat === '1-0' ? 100 : -100) : 0;
    const r = await reference.analyser({ fen, noeuds: NOEUDS_REFERENCE }).promesse;
    return scoreEnPions(r.lignes[0].score, fen.split(' ')[1]);
  };
  let evalAvant = await evalRef(partie.fen());
  while (!partie.estTerminee() && partie.historique().length < MAX_DEMI_COUPS) {
    const trait = partie.trait();
    const fen = partie.fen();
    const t0 = performance.now();
    const d = await choisirCoup({ fen, historique: partie.historique(), profil: profils[trait], hasard: hasards[trait], evaluer });
    const dureeMs = performance.now() - t0;
    partie.jouer(d.uci);
    const evalApres = await evalRef(partie.fen());
    coups.push({ couleur: trait, joueur: profils[trait].id, san: d.san, uci: d.uci, cause: d.cause, dureeMs: Math.round(dureeMs * 10) / 10,
      valideParReflexion: d.details.valideParReflexion || undefined,
      perteNette: d.details.perteNette, verifie: d.details.verifie, menace: d.details.menace ? `${d.details.menace.piece}${d.details.menace.case}` : null,
      evalAvant, evalApres });
    evalAvant = evalApres;
  }
  let fin = partie.etatFin();
  if (!fin.terminee) {
    // Partie trop longue : arbitrage par l'évaluation de référence (sinon nulle).
    const v = evalAvant ?? 0;
    fin = { terminee: true, raison: 'arbitrage', resultat: v >= 3 ? '1-0' : v <= -3 ? '0-1' : '1/2-1/2' };
  }
  return { blancs: blancs.id, noirs: noirs.id, graine, resultat: fin.resultat, raison: fin.raison, coups, pgn: partie.pgn({ White: blancs.nom, Black: noirs.nom }) };
}
