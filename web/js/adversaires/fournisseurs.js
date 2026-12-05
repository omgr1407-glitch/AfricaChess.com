// Fournisseurs d'évaluations pour le modèle d'adversaire.
// Approche A : recherche maison (synchrone ; dans le navigateur, elle tourne dans un Web Worker).
// Approche B : Stockfish en MultiPV 5, limité en nœuds (moteur UCI dans un Web Worker ou sous Node).
import { evaluerCoupsRacine } from './moteur-a/recherche.js';
import { FENETRE } from './modele.js';
import { PRIORITE, scoreEnPions } from '../analyse/moteur.js';

/** Approche A. */
export function fournisseurA() {
  return async (fen, profil, { fenetre = FENETRE, verifier } = {}) => {
    const r = evaluerCoupsRacine(fen, { profondeur: profil.profondeur, fenetre, exacts: verifier ? [verifier] : [] });
    return { coups: r.coups, noeuds: r.noeuds, source: 'A' };
  };
}

/**
 * Approche B.
 * @param {import('../analyse/moteur.js').MoteurUCI} moteur
 */
export function fournisseurB(moteur) {
  return async (fen, profil, { verifier } = {}) => {
    const trait = fen.split(' ')[1];
    const r = await moteur.analyser({ fen, noeuds: profil.noeuds_b, multipv: 5, priorite: PRIORITE.COUP_ADVERSAIRE }).promesse;
    // Coup dont le score exact est demandé (coup du livre) mais absent des 5 lignes :
    // recherche limitée à ce coup, avec le même budget.
    if (verifier && !r.lignes.some((l) => l.pv[0] === verifier)) {
      const r2 = await moteur.analyser({ fen, noeuds: profil.noeuds_b, coupsCherches: [verifier], priorite: PRIORITE.COUP_ADVERSAIRE }).promesse;
      if (r2.lignes[0]) r.lignes.push({ ...r2.lignes[0], multipv: 99 });
    }
    const pdv = (score) => {
      const v = scoreEnPions(score, trait); // point de vue des Blancs
      return trait === 'w' ? v : -v;
    };
    // Un seul score par coup : celui de la ligne la plus profonde (la plus récente).
    const parCoup = new Map();
    for (const l of r.lignes) {
      if (!l.pv.length) continue;
      const deja = parCoup.get(l.pv[0]);
      if (!deja || l.profondeur > deja.profondeur) parCoup.set(l.pv[0], l);
    }
    const coups = [...parCoup.values()]
      .map((l) => ({ uci: l.pv[0], score: pdv(l.score), exact: !l.borne }))
      .sort((a, b) => b.score - a.score);
    return { coups, noeuds: r.noeuds, source: 'B' };
  };
}
