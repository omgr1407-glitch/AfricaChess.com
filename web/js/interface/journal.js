// Journal des parties (F-09) : texte copiable, sans DOM.
// Pour chaque partie : PGN, adversaire, approche, temps par coup et, pour chaque coup
// de l'adversaire, la cause simulée (livre, choix normal, menace non vue, préférence
// de style, aucun coup sûr ; « secours » si l'approche A a joué à la place de B).

import { sanVersFrancais } from '../regles/notation.js';
import { NOMS_ETAPES } from '../pedagogie/module-fourchette.js';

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
  'fin-exercice': 'fin de la partie courte',
};
const NOMS_MODES = { aveugle: ", test à l'aveugle", fourchette: ', module Fourchette (partie courte)' };

/**
 * @param {object[]} entrees entrées du journal (ControleurPartie#entreeJournal), de la plus ancienne à la plus récente
 * @param {Record<string, { nom: string }>} profils
 */
export function journalEnTexte(entrees, profils = {}, { masquerAveugle = false, devinettes = {} } = {}) {
  if (!entrees.length) return 'Journal AfricaChess : aucune partie terminée.';
  const L = [`Journal AfricaChess — ${entrees.length} partie(s)`, ''];
  entrees.forEach((e, n) => {
    const vrai = (profils[e.adversaire] && profils[e.adversaire].nom) || e.adversaire;
    // Test à l'aveugle : l'adversaire reste caché tant que les 6 réponses ne sont pas données.
    const nom = e.mode === 'aveugle' && masquerAveugle ? 'Adversaire mystère' : vrai;
    const date = new Date(e.date).toLocaleString('fr-FR');
    L.push(`=== Partie ${n + 1} — ${date} — ${nom}, approche ${e.approche}${NOMS_MODES[e.mode] || ''} — joueur avec les ${e.couleurJoueur === 'w' ? 'Blancs' : 'Noirs'} — ${e.resultat} (${NOMS_RAISONS[e.raison] || e.raison}) — graine ${e.graine} ===`);
    if (e.mode === 'aveugle') {
      const r = devinettes[e.id];
      const nr = r ? (profils[r] && profils[r].nom) || r : null;
      L.push(`Réponse du joueur : ${nr || 'pas encore donnée'}${r && !masquerAveugle ? (r === e.adversaire ? ' (juste)' : ' (faux)') : ''}`);
    }
    if (e.memoireMo != null) L.push(`Mémoire de la page à la fin : ${e.memoireMo} Mo`);
    L.push(e.pgn, '');
    L.push('Coup | Qui | Temps | Cause simulée');
    e.coups.forEach((c, i) => {
      const k = i + (e.debut || 0); // demi-coups joués d'office avant la partie (module Fourchette)
      const num = `${Math.floor(k / 2) + 1}${c.couleur === 'w' ? '.' : '...'}`;
      const qui = c.joueur === 'adversaire' ? nom : 'joueur';
      const cause = c.joueur === 'adversaire' ? `${NOMS_CAUSES[c.cause] || c.cause}${c.secours ? ' — secours : approche A' : ''}` : '';
      const temps = c.joueur === 'adversaire' ? `${c.dureeMs} ms (attente ${c.attenteMs} ms)` : `${(c.dureeMs / 1000).toFixed(1)} s`;
      L.push(`${num} ${sanVersFrancais(c.san)} | ${qui} | ${temps} | ${cause}`);
    });
    L.push('');
  });
  return L.join('\n');
}

const minutes = (ms) => `${(ms / 60000).toFixed(1).replace('.', ',')} min`;
const ouiNon = (v) => (v === null ? 'non mesuré (étape non terminée)' : v ? 'atteint' : 'non atteint');

/**
 * Résultats du module Fourchette (A-13 à A-16), à la suite du journal des parties.
 * @param {import('../pedagogie/module-fourchette.js').ModuleFourchette | null} module
 */
export function moduleEnTexte(module) {
  if (!module) return 'Module Fourchette : pas commencé.';
  const b = module.bilan();
  const e = module.etat;
  const L = [`=== Module Fourchette — commencé le ${new Date(e.debut).toLocaleString('fr-FR')} — ${b.termine ? 'terminé' : `en cours (étape : ${e.etape})`} ===`];
  const test = (nom, s) => `${nom} : ${s.fourchette} / ${s.surFourchette} puzzles fourchette, ${s.autre} / ${s.surAutre} autres`;
  if (e.resultats.testAvant.reponses.length) L.push(test('Test avant', b.testAvant));
  if (e.resultats.testApres.reponses.length) L.push(test('Test après', b.testApres));
  L.push(`A-13 (progrès : après ≥ avant + 2, ou après ≥ 5 sur 6) : ${ouiNon(b.a13)}`);
  L.push(`Questions de la leçon (premier essai) : ${b.questions} / 2`);
  L.push(`Reconnaissance : ${b.reconnaissance} / 10 — A-14 (au moins 8) : ${ouiNon(b.a14)}`);
  const parties = e.resultats.application.reponses.filter(Boolean);
  parties.forEach((p, i) => {
    const j = p.jouees.map((x) => sanVersFrancais(x.san)).join(', ') || 'aucune';
    const v = p.evitees.map((x) => sanVersFrancais(x.san)).join(', ') || 'aucune';
    L.push(`Application, partie ${i + 1} (${p.id}) : fourchettes gagnantes jouées : ${j} ; fourchettes adverses évitées : ${v}${p.resultat ? '' : ' (en cours)'}`);
  });
  L.push(`Application validée (au moins une fourchette jouée ou évitée) : ${b.application ? 'oui' : 'non'}`);
  L.push(`Durées : ${Object.entries(b.durees).map(([k, d]) => `${NOMS_ETAPES[k]} ${minutes(d)}`).join(', ')} — total ${minutes(b.total)}`);
  L.push(`A-15 (moins de 30 min au total, moins de 10 min par étape) : ${ouiNon(b.a15)}`);
  L.push(`Erreurs signalées par le joueur : ${b.signalements}${e.signalements.length ? ' — ' + e.signalements.map((s) => `${s.etape}/${s.id}${s.texte ? ` « ${s.texte} »` : ''}`).join(' ; ') : ''}`);
  const det = (nom) => e.resultats[nom].reponses.map((r) => `${r.id}:${r.reussi ? 'réussi' : `raté (${r.coup}, attendu ${r.attendu})`}`).join(' ');
  if (e.resultats.testAvant.reponses.length) L.push(`Détail test avant : ${det('testAvant')}`);
  if (e.resultats.testApres.reponses.length) L.push(`Détail test après : ${det('testApres')}`);
  const rec = e.resultats.reconnaissance.reponses.map((r) => `${r.id}:${r.correct ? 'juste' : `faux (${r.reponse || 'pas de fourchette'})`}`).join(' ');
  if (rec) L.push(`Détail reconnaissance : ${rec}`);
  return L.join('\n');
}
