// Génère la partie de référence de 40 coups (80 demi-coups) utilisée par le banc
// d'essai pour mesurer la durée de la revue (critère A-03).
// Stockfish 10 joue contre lui-même avec peu de nœuds et un choix au hasard
// (graine fixe) parmi les coups proches du meilleur : la partie contient ainsi
// des imprécisions, comme une vraie partie de club.
// Usage : node outils/banc/generer-partie-reference.mjs
import { writeFileSync } from 'node:fs';
import { creerMoteurNode } from '../stockfish-node.mjs';
import { Partie } from '../../web/js/regles/regles.js';
import { Hasard } from '../../web/js/commun/hasard.js';
import { scoreEnPions } from '../../web/js/analyse/moteur.js';

const DEMI_COUPS = 80;
const moteur = creerMoteurNode();
await moteur.pret();

for (let graine = 1; graine < 50; graine++) {
  const h = new Hasard(`partie-reference-${graine}`);
  const p = new Partie();
  while (!p.estTerminee() && p.historique().length < DEMI_COUPS) {
    const r = await moteur.analyser({ fen: p.fen(), noeuds: 3000, multipv: 4 }).promesse;
    const trait = p.trait();
    const signe = trait === 'w' ? 1 : -1;
    const meilleur = signe * scoreEnPions(r.lignes[0].score, trait);
    // Coups à moins de 0,8 pion du meilleur, et parfois (8 %) une vraie erreur.
    const proches = r.lignes.filter((l) => meilleur - signe * scoreEnPions(l.score, trait) <= 0.8);
    const choix = h.chance(0.08) ? h.choisir(r.lignes) : h.choisir(proches);
    p.jouer(choix.pv[0]);
  }
  if (p.historique().length === DEMI_COUPS && !p.estTerminee()) {
    const donnees = {
      description: 'Partie de référence de 40 coups pour le banc d\'essai (revue, critère A-03). Générée par outils/banc/generer-partie-reference.mjs.',
      graine,
      coups: p.historique(),
      fenFinale: p.fen(),
      pgn: p.pgn({ Event: 'Partie de référence du banc d\'essai', White: 'Stockfish 10 (3 000 nœuds)', Black: 'Stockfish 10 (3 000 nœuds)' }),
    };
    writeFileSync(new URL('../../donnees/banc/partie-reference.json', import.meta.url), JSON.stringify(donnees, null, 2) + '\n');
    console.log(`Partie générée (graine ${graine}) :\n${donnees.pgn}`);
    break;
  }
}
moteur.fermer();
process.exit(0);
