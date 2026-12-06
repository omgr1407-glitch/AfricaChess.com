// Sélection et vérification des puzzles du module Fourchette (contrat 2.7).
// Entrée : outils/contenu/cache/fourchettes.csv et autres.csv (extraire-puzzles.py).
// Sortie : donnees/pedagogie/fourchette/puzzles.json
//
// Règles de vérification (toutes par script, avec Stockfish 10) :
//   - chaque coup du joueur (solution) est le meilleur coup du moteur, avec un écart d'au moins
//     1,5 pion sur le 2e meilleur coup, ou un mat (solution unique) ;
//   - puzzles « fourchette » : le 1er coup de la solution est une fourchette selon le détecteur
//     du jeu (web/js/pedagogie/fourchette.js) ;
//   - puzzles « autre thème » (distracteurs) : aucun coup de la solution n'est une fourchette.
// Usage : node outils/contenu/selectionner-puzzles.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Chess } from '../../web/vendor/chess.js';
import { creerMoteurNode } from '../stockfish-node.mjs';
import { scoreEnPions } from '../../web/js/analyse/moteur.js';
import { ciblesFourchette } from '../../web/js/pedagogie/fourchette.js';
import { Hasard } from '../../web/js/commun/hasard.js';

const RACINE = new URL('../../', import.meta.url);
export const NOEUDS_VERIFICATION = 400000;
export const ECART_MIN = 1.5;
const NB_FOURCHETTES = 12 + 7; // 6 test avant + 6 test après + 7 reconnaissance
const NB_AUTRES = 4; // 2 + 2 distracteurs dans les tests

function lireCsv(nom) {
  const lignes = readFileSync(new URL(`outils/contenu/cache/${nom}`, RACINE), 'utf8').trim().split('\n');
  const entete = lignes.shift().split(',');
  return lignes.map((l) => {
    const v = l.split(','); // aucun champ utile ne contient de virgule (URL et thèmes sans virgule)
    return Object.fromEntries(entete.map((k, i) => [k, v[i]]));
  });
}

/** Vérifie un coup du joueur : meilleur coup et écart ≥ 1,5 pion (ou mat). */
export async function verifierCoup(moteur, fen, solution) {
  const r = await moteur.analyser({ fen, noeuds: NOEUDS_VERIFICATION, multipv: 2 }).promesse;
  const trait = fen.split(' ')[1];
  const pdv = (l) => { const v = scoreEnPions(l.score, trait); return trait === 'w' ? v : -v; };
  const [l1, l2] = r.lignes;
  if (!l1 || l1.pv[0] !== solution) return { ok: false, raison: `moteur : ${l1 && l1.pv[0]}` };
  const s1 = pdv(l1);
  const s2 = l2 ? pdv(l2) : -100; // un seul coup légal
  const mat = l1.score.mat !== undefined && l1.score.mat > 0;
  const ecart = s1 - s2;
  return { ok: mat || ecart >= ECART_MIN, score: s1, second: s2, ecart: Math.round(ecart * 100) / 100, mat };
}

/** Vérifie un puzzle complet. coups[0] : coup de l'adversaire ; ensuite, alternance joueur / adversaire. */
export async function verifierPuzzle(moteur, p, { fourchette }) {
  const g = new Chess(p.FEN);
  const coups = p.Moves.split(' ');
  const details = [];
  for (let i = 0; i < coups.length; i++) {
    const u = coups[i];
    if (i % 2 === 1) {
      const fen = g.fen();
      const geo = ciblesFourchette(fen, u);
      if (i === 1 && fourchette && !(geo && geo.fourchette)) return { ok: false, raison: 'premier coup : pas une fourchette pour le détecteur' };
      if (!fourchette && geo && geo.fourchette) return { ok: false, raison: 'distracteur contenant une fourchette' };
      const v = await verifierCoup(moteur, fen, u);
      if (!v.ok) return { ok: false, raison: v.raison || `écart ${v.ecart}` };
      details.push({ fen, solution: u, ecart: v.ecart, mat: v.mat, score: v.score });
    }
    g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' });
  }
  return { ok: true, details };
}

/** Répartit des puzzles triés par classement en deux groupes de même difficulté (alternance). */
export function repartir(puzzles) {
  const tries = puzzles.slice().sort((a, b) => a.classement - b.classement);
  const a = [], b = [];
  tries.forEach((p, i) => ((Math.floor(i / 2) + i) % 2 === 0 ? a : b).push(p));
  return [a, b];
}

async function choisir(moteur, candidats, n, options, graine) {
  const h = new Hasard(graine);
  const ordre = h.melanger(candidats.slice());
  const retenus = [];
  let essais = 0;
  for (const p of ordre) {
    if (retenus.length >= n) break;
    essais++;
    await moteur.nouvellePartie();
    const v = await verifierPuzzle(moteur, p, options);
    if (!v.ok) continue;
    retenus.push({
      id: p.PuzzleId, source: p.GameUrl, licence: 'CC0 (base de puzzles Lichess)',
      classement: Number(p.Rating), popularite: Number(p.Popularity), parties: Number(p.NbPlays), themes: p.Themes.split(' '),
      fen: p.FEN, coups: p.Moves.split(' '), verification: v.details,
    });
    process.stdout.write(`  ${retenus.length}/${n} (${essais} essais)\r`);
  }
  console.log(`  ${retenus.length}/${n} retenus après ${essais} essais.`);
  return retenus;
}

if (process.argv[1] && process.argv[1].endsWith('selectionner-puzzles.mjs')) {
  // Puzzles courts : 2 coups du joueur (thème « short », 4 coups en tout), pour tenir 4 min par test.
  const court = (p) => p.Moves.split(' ').length === 4;
  const fourchettes = lireCsv('fourchettes.csv').filter(court);
  const autres = lireCsv('autres.csv').filter(court);
  console.log(`Candidats : ${fourchettes.length} fourchettes, ${autres.length} autres (puzzles courts).`);
  const moteur = creerMoteurNode();
  await moteur.pret();
  console.log('Fourchettes :');
  const f = await choisir(moteur, fourchettes, NB_FOURCHETTES, { fourchette: true }, 'fourchette-phase0');
  console.log('Autres thèmes :');
  const a = await choisir(moteur, autres, NB_AUTRES, { fourchette: false }, 'autres-phase0');
  moteur.fermer();
  // Reconnaissance : 7 fourchettes ; tests : 12 fourchettes réparties en deux groupes de même difficulté.
  const reconnaissance = f.slice(0, 7);
  const [avantF, apresF] = repartir(f.slice(7));
  const [avantA, apresA] = repartir(a);
  const sortie = {
    genere: new Date().toISOString(),
    regles: { noeuds: NOEUDS_VERIFICATION, ecartMin: ECART_MIN, moteur: 'Stockfish 10 (WebAssembly, Node)', filtres: 'thème fork, classement 600 à 1000, popularité ≥ 80, parties ≥ 500, 2 coups à trouver' },
    testAvant: [...avantF.map((p) => ({ ...p, type: 'fourchette' })), ...avantA.map((p) => ({ ...p, type: 'autre' }))],
    testApres: [...apresF.map((p) => ({ ...p, type: 'fourchette' })), ...apresA.map((p) => ({ ...p, type: 'autre' }))],
    reconnaissance: reconnaissance.map((p) => ({ ...p, type: 'fourchette' })),
  };
  const moy = (l) => Math.round(l.reduce((s, p) => s + p.classement, 0) / l.length);
  console.log(`Classement moyen : test avant ${moy(sortie.testAvant)}, test après ${moy(sortie.testApres)}, reconnaissance ${moy(sortie.reconnaissance)}.`);
  mkdirSync(new URL('donnees/pedagogie/fourchette/', RACINE), { recursive: true });
  writeFileSync(new URL('donnees/pedagogie/fourchette/puzzles.json', RACINE), JSON.stringify(sortie, null, 1) + '\n');
  process.exit(0);
}
