// Journal des parties (F-09) : texte copiable, sans DOM.
// Pour chaque partie : PGN, adversaire, approche, temps par coup et, pour chaque coup
// de l'adversaire, la cause simulée (livre, choix normal, menace non vue, préférence
// de style, aucun coup sûr ; « secours » si l'approche A a joué à la place de B).

import { sanVersFrancais } from '../regles/notation.js';

export const NOMS_CAUSES = Object.freeze({
  livre: 'livre',
  'choix-normal': 'choix normal (horizon)',
  'preference-style': 'préférence de style',
  'menace-non-vue': 'menace non vue',
  'aucun-coup-sur': 'aucun coup sûr (horizon)',
});

const NOMS_RAISONS = {
  mat: 'mat', pat: 'pat', 'materiel-insuffisant': 'matériel insuffisant', 'cinquante-coups': 'règle des 50 coups',
  'triple-repetition': 'triple répétition', abandon: 'abandon', 'nulle-acceptee': 'nulle acceptée',
};

/**
 * @param {object[]} entrees entrées du journal (ControleurPartie#entreeJournal), de la plus ancienne à la plus récente
 * @param {Record<string, { nom: string }>} profils
 */
export function journalEnTexte(entrees, profils = {}) {
  if (!entrees.length) return 'Journal AfricaChess : aucune partie terminée.';
  const L = [`Journal AfricaChess — ${entrees.length} partie(s)`, ''];
  entrees.forEach((e, n) => {
    const nom = (profils[e.adversaire] && profils[e.adversaire].nom) || e.adversaire;
    const date = new Date(e.date).toLocaleString('fr-FR');
    L.push(`=== Partie ${n + 1} — ${date} — ${nom}, approche ${e.approche}${e.mode === 'aveugle' ? ', test à l\'aveugle' : ''} — joueur avec les ${e.couleurJoueur === 'w' ? 'Blancs' : 'Noirs'} — ${e.resultat} (${NOMS_RAISONS[e.raison] || e.raison}) — graine ${e.graine} ===`);
    L.push(e.pgn, '');
    L.push('Coup | Qui | Temps | Cause simulée');
    e.coups.forEach((c, i) => {
      const num = `${Math.floor(i / 2) + 1}${c.couleur === 'w' ? '.' : '...'}`;
      const qui = c.joueur === 'adversaire' ? nom : 'joueur';
      const cause = c.joueur === 'adversaire' ? `${NOMS_CAUSES[c.cause] || c.cause}${c.secours ? ' — secours : approche A' : ''}` : '';
      const temps = c.joueur === 'adversaire' ? `${c.dureeMs} ms (attente ${c.attenteMs} ms)` : `${(c.dureeMs / 1000).toFixed(1)} s`;
      L.push(`${num} ${sanVersFrancais(c.san)} | ${qui} | ${temps} | ${cause}`);
    });
    L.push('');
  });
  return L.join('\n');
}
