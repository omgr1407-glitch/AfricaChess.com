// Étape « Reconnaître » du module Fourchette (contrat 2.7) : 10 positions,
// 7 avec une fourchette gagnante, 3 distracteurs où la fourchette apparente perd.
//
// Les 7 positions gagnantes viennent de puzzles.json (champ reconnaissance, déjà vérifiés).
// Ce script ajoute, pour chacune, la liste de TOUTES les fourchettes gagnantes de la position
// (réponses acceptées), puis cherche 3 distracteurs dans les puzzles Lichess d'un autre thème :
//   - au moins une fourchette géométrique possible ;
//   - aucune fourchette gagnante (bilan < 2 pions pour toutes) ;
//   - la fourchette apparente perd : bilan matériel < 0 ET le moteur la juge au moins
//     1,5 pion moins bonne que le meilleur coup.
// Usage : node outils/contenu/selectionner-reconnaissance.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from '../../web/vendor/chess.js';
import { creerMoteurNode } from '../stockfish-node.mjs';
import { scoreEnPions } from '../../web/js/analyse/moteur.js';
import { evaluerFourchette, fourchettesPossibles } from '../../web/js/pedagogie/fourchette.js';
import { Hasard } from '../../web/js/commun/hasard.js';

const RACINE = new URL('../../', import.meta.url);
export const NOEUDS_FOURCHETTE = 200000;
export const NOEUDS_EVAL = 400000;

/** Analyse de toutes les fourchettes géométriques d'une position. */
export async function analyserFourchettes(moteur, fen) {
  const res = [];
  for (const u of fourchettesPossibles(fen)) {
    const e = await evaluerFourchette(moteur, fen, u, { noeuds: NOEUDS_FOURCHETTE });
    res.push({ uci: u, bilan: e.bilan, gagnante: e.gagnante, pv: e.pv.slice(0, 7) });
  }
  return res;
}

/** Évaluation (pions, point de vue du camp au trait) du meilleur coup et d'un coup donné. */
export async function ecartAuMeilleur(moteur, fen, uci) {
  const trait = fen.split(' ')[1];
  const pdv = (l) => { const v = scoreEnPions(l.score, trait); return trait === 'w' ? v : -v; };
  const best = await moteur.analyser({ fen, noeuds: NOEUDS_EVAL }).promesse;
  const joue = await moteur.analyser({ fen, noeuds: NOEUDS_EVAL, coupsCherches: [uci] }).promesse;
  const a = pdv(best.lignes[0]), b = pdv(joue.lignes[0]);
  return { meilleur: best.lignes[0].pv[0], scoreMeilleur: a, scoreCoup: b, ecart: Math.round((a - b) * 100) / 100 };
}

function lireCsv(nom) {
  const lignes = readFileSync(new URL(`outils/contenu/cache/${nom}`, RACINE), 'utf8').trim().split('\n');
  const entete = lignes.shift().split(',');
  return lignes.map((l) => { const v = l.split(','); return Object.fromEntries(entete.map((k, i) => [k, v[i]])); });
}

function apresPremierCoup(p) {
  const g = new Chess(p.FEN);
  const u = p.Moves.split(' ')[0];
  g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' });
  return g.fen();
}

if (process.argv[1] && process.argv[1].endsWith('selectionner-reconnaissance.mjs')) {
  const fichier = new URL('donnees/pedagogie/fourchette/puzzles.json', RACINE);
  const donnees = JSON.parse(readFileSync(fichier, 'utf8'));
  const moteur = creerMoteurNode();
  await moteur.pret();
  const positions = [];
  console.log('Positions gagnantes :');
  for (const p of donnees.reconnaissance) {
    const fen = apresPremierCoup({ FEN: p.fen, Moves: p.coups.join(' ') });
    await moteur.nouvellePartie();
    const f = await analyserFourchettes(moteur, fen);
    const acceptees = f.filter((x) => x.gagnante).map((x) => x.uci);
    if (!acceptees.includes(p.coups[1])) throw new Error(`${p.id} : la solution n'est pas une fourchette gagnante pour le détecteur`);
    console.log(`  ${p.id} ${p.coups[1]} acceptées : ${acceptees.join(' ')}`);
    positions.push({ id: p.id, source: p.source, licence: p.licence, classement: p.classement, fen, type: 'fourchette', solution: p.coups[1], acceptees, fourchettes: f });
  }
  console.log('Distracteurs :');
  const autres = new Hasard('distracteurs-phase0').melanger(lireCsv('autres.csv'));
  const utilises = new Set([...donnees.testAvant, ...donnees.testApres].map((p) => p.id));
  let essais = 0;
  const distracteurs = [];
  for (const p of autres) {
    if (distracteurs.length >= 3) break;
    if (utilises.has(p.PuzzleId)) continue;
    const fen = apresPremierCoup(p);
    if (!fourchettesPossibles(fen).length) continue;
    essais++;
    await moteur.nouvellePartie();
    const f = await analyserFourchettes(moteur, fen);
    if (f.some((x) => x.gagnante)) continue;
    // La fourchette « apparente » : celle dont les cibles valent le plus (roi compris) ; on garde la pire si plusieurs.
    const perdantes = f.filter((x) => x.bilan < 0);
    if (!perdantes.length) continue;
    const apparente = perdantes.sort((a, b) => a.bilan - b.bilan)[0];
    const e = await ecartAuMeilleur(moteur, fen, apparente.uci);
    // Pas de mat forcé dans la position : le distracteur porte sur la fourchette, pas sur un mat à voir.
    if (e.ecart < 1.5 || Math.abs(e.scoreMeilleur) >= 50) continue;
    distracteurs.push({ id: p.PuzzleId, source: p.GameUrl, licence: 'CC0 (base de puzzles Lichess)', classement: Number(p.Rating), fen, type: 'distracteur', solution: null, apparente: apparente.uci, verification: e, fourchettes: f });
    console.log(`  ${p.PuzzleId} apparente ${apparente.uci} bilan ${apparente.bilan}, écart ${e.ecart} (${essais} essais)`);
  }
  moteur.fermer();
  if (distracteurs.length < 3) throw new Error('distracteurs insuffisants');
  // Ordre de présentation fixe, distracteurs aux rangs 3, 6 et 9.
  const ordre = [...positions];
  ordre.splice(2, 0, distracteurs[0]);
  ordre.splice(5, 0, distracteurs[1]);
  ordre.splice(8, 0, distracteurs[2]);
  const sortie = {
    genere: new Date().toISOString(),
    regles: { noeudsFourchette: NOEUDS_FOURCHETTE, noeudsEval: NOEUDS_EVAL, gagnante: 'bilan matériel ≥ 2 pions sur 7 demi-coups de la ligne du moteur', distracteur: 'aucune fourchette gagnante ; la fourchette apparente perd du matériel et coûte au moins 1,5 pion ; pas de mat forcé' },
    positions: ordre,
  };
  writeFileSync(new URL('donnees/pedagogie/fourchette/reconnaissance.json', RACINE), JSON.stringify(sortie, null, 1) + '\n');
  process.exit(0);
}
