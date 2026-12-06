// Vérification par script de tout le contenu du module Fourchette (contrat 2.7 et 2.8.1, point 4).
//   - puzzles (tests avant / après) : légalité, solution unique (écart ≥ 1,5 pion ou mat) ;
//   - reconnaissance : fourchettes gagnantes / distracteurs ;
//   - leçon : légalité, coup = fourchette (gagnante si demandé), questions (bonne réponse unique) ;
//   - application : légalité, suite d'ouverture = position, équilibre selon le moteur,
//     et (option --simuler) apparition d'une fourchette gagnante dans les 10 coups en parties simulées.
// Usage : node outils/contenu/verifier-contenu.mjs [--simuler]   (écrit le résultat de la simulation)
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from '../../web/vendor/chess.js';
import { scoreEnPions } from '../../web/js/analyse/moteur.js';
import { ciblesFourchette, evaluerFourchette, fourchettesGagnantes, positionInversee } from '../../web/js/pedagogie/fourchette.js';
import { verifierPuzzle } from './selectionner-puzzles.mjs';
import { analyserFourchettes, ecartAuMeilleur } from './selectionner-reconnaissance.mjs';

const RACINE = new URL('../../', import.meta.url);
export const lire = (nom) => JSON.parse(readFileSync(new URL(`donnees/pedagogie/fourchette/${nom}`, RACINE), 'utf8'));
export const NOEUDS_LECON = 200000;
export const EQUILIBRE_MAX = 1.5; // pions : position de départ de l'application à peu près équilibrée

function legal(fen, uci) {
  const g = new Chess(fen);
  try { g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); return g; } catch { return null; }
}

async function evaluation(moteur, fen, noeuds = NOEUDS_LECON) {
  const r = await moteur.analyser({ fen, noeuds }).promesse;
  return { pions: scoreEnPions(r.lignes[0].score, fen.split(' ')[1]), meilleur: r.lignes[0].pv[0] };
}

/** @returns {Promise<string[]>} liste des erreurs (vide = tout est bon) */
export async function verifierPuzzles(moteur, donnees = lire('puzzles.json')) {
  const erreurs = [];
  for (const [nom, attendus] of [['testAvant', { fourchette: 6, autre: 2 }], ['testApres', { fourchette: 6, autre: 2 }]]) {
    const liste = donnees[nom];
    for (const t of ['fourchette', 'autre']) {
      const n = liste.filter((p) => p.type === t).length;
      if (n !== attendus[t]) erreurs.push(`${nom} : ${n} puzzles « ${t} » au lieu de ${attendus[t]}`);
    }
    for (const p of liste) {
      if (p.classement < 600 || p.classement > 1000) erreurs.push(`${p.id} : classement ${p.classement} hors de 600–1000`);
      await moteur.nouvellePartie();
      const v = await verifierPuzzle(moteur, { FEN: p.fen, Moves: p.coups.join(' ') }, { fourchette: p.type === 'fourchette' });
      if (!v.ok) erreurs.push(`${nom} ${p.id} : ${v.raison}`);
    }
  }
  const ids = [...donnees.testAvant, ...donnees.testApres].map((p) => p.id);
  if (new Set(ids).size !== ids.length) erreurs.push('un puzzle apparaît deux fois');
  return erreurs;
}

export async function verifierReconnaissance(moteur, donnees = lire('reconnaissance.json')) {
  const erreurs = [];
  const pos = donnees.positions;
  if (pos.length !== 10) erreurs.push(`${pos.length} positions au lieu de 10`);
  if (pos.filter((p) => p.type === 'distracteur').length !== 3) erreurs.push('il faut 3 distracteurs');
  for (const p of pos) {
    await moteur.nouvellePartie();
    const f = await analyserFourchettes(moteur, p.fen);
    const gagnantes = f.filter((x) => x.gagnante).map((x) => x.uci).sort();
    if (p.type === 'fourchette') {
      if (!gagnantes.includes(p.solution)) erreurs.push(`${p.id} : ${p.solution} n'est plus une fourchette gagnante`);
      if (gagnantes.join() !== p.acceptees.slice().sort().join()) erreurs.push(`${p.id} : réponses acceptées ${p.acceptees} ≠ ${gagnantes}`);
    } else {
      if (gagnantes.length) erreurs.push(`${p.id} : le distracteur contient une fourchette gagnante (${gagnantes})`);
      const a = f.find((x) => x.uci === p.apparente);
      if (!a || a.bilan >= 0) erreurs.push(`${p.id} : la fourchette apparente ${p.apparente} ne perd pas de matériel`);
      const e = await ecartAuMeilleur(moteur, p.fen, p.apparente);
      if (e.ecart < 1.5) erreurs.push(`${p.id} : la fourchette apparente ne coûte que ${e.ecart} pion`);
    }
  }
  return erreurs;
}

export async function verifierLecon(moteur, donnees = lire('lecon.json')) {
  const erreurs = [];
  if (donnees.etapes.length !== 5) erreurs.push(`${donnees.etapes.length} étapes au lieu de 5`);
  if (donnees.questions.length !== 2) erreurs.push(`${donnees.questions.length} questions au lieu de 2`);
  for (const e of donnees.etapes) {
    if (!legal(e.fen, e.coup)) { erreurs.push(`${e.id} : coup ${e.coup} illégal`); continue; }
    await moteur.nouvellePartie();
    const f = await evaluerFourchette(moteur, e.fen, e.coup, { noeuds: NOEUDS_LECON });
    if (!f.fourchette) erreurs.push(`${e.id} : ${e.coup} n'est pas une fourchette (bilan ${f.bilan})`);
    if (e.attendu === 'gagnante' && !f.gagnante) erreurs.push(`${e.id} : ${e.coup} n'est pas gagnante (bilan ${f.bilan})`);
    const best = await evaluation(moteur, e.fen);
    const ec = await ecartAuMeilleur(moteur, e.fen, e.coup);
    if (ec.ecart > 0.5) erreurs.push(`${e.id} : ${e.coup} est à ${ec.ecart} pion du meilleur coup (${best.meilleur})`);
  }
  const [q1, q2] = donnees.questions;
  // Question 1 : seule la bonne réponse est une fourchette gagnante.
  await moteur.nouvellePartie();
  for (const c of q1.choix) {
    if (!legal(q1.fen, c)) { erreurs.push(`q1 : ${c} illégal`); continue; }
    const f = await evaluerFourchette(moteur, q1.fen, c, { noeuds: NOEUDS_LECON });
    if ((c === q1.bonne) !== f.gagnante) erreurs.push(`q1 : ${c} ${f.gagnante ? 'est' : "n'est pas"} une fourchette gagnante`);
  }
  // Question 2 : l'adversaire menace une fourchette gagnante ; seule la bonne réponse la supprime.
  const inv = positionInversee(q2.fen);
  if (!inv || !(await fourchettesGagnantes(moteur, inv, { noeuds: NOEUDS_LECON })).length) erreurs.push('q2 : aucune menace de fourchette');
  for (const c of q2.choix) {
    const g = legal(q2.fen, c);
    if (!g) { erreurs.push(`q2 : ${c} illégal`); continue; }
    const reste = await fourchettesGagnantes(moteur, g.fen(), { noeuds: NOEUDS_LECON });
    if ((c === q2.bonne) !== (reste.length === 0)) erreurs.push(`q2 : après ${c}, ${reste.length} fourchette(s) gagnante(s) pour l'adversaire`);
  }
  return erreurs;
}

export async function verifierApplication(moteur, donnees = lire('application.json')) {
  const erreurs = [];
  if (donnees.parties.length !== 3) erreurs.push(`${donnees.parties.length} parties au lieu de 3`);
  for (const p of donnees.parties) {
    const g = new Chess();
    try { for (const s of p.coups) g.move(s); } catch { erreurs.push(`${p.id} : suite illégale`); continue; }
    if (g.fen() !== p.fen) erreurs.push(`${p.id} : la suite ne donne pas la position (${g.fen()})`);
    if (g.turn() !== donnees.couleurJoueur) erreurs.push(`${p.id} : ce n'est pas au joueur de jouer`);
    await moteur.nouvellePartie();
    const e = await evaluation(moteur, p.fen);
    if (Math.abs(e.pions) > EQUILIBRE_MAX) erreurs.push(`${p.id} : position déséquilibrée (${e.pions})`);
    if (!p.verification || p.verification.taux < 0.5) erreurs.push(`${p.id} : simulation absente ou taux d'apparition < 50 %`);
  }
  return erreurs;
}

/**
 * Simulation (hors des tests, trop longue) : parties du joueur simulé contre Fatou depuis chaque position.
 * Le joueur est simulé par le profil de M. Brou sans son livre (débutant qui voit les prises simples).
 * On compte les parties où une fourchette gagnante est disponible pour le joueur, ou menacée
 * par Fatou, dans les `coupsMax` premiers coups du joueur.
 */
async function simuler(moteur, donnees, n) {
  const { choisirCoup } = await import('../../web/js/adversaires/modele.js');
  const { fournisseurA } = await import('../../web/js/adversaires/fournisseurs.js');
  const { Hasard } = await import('../../web/js/commun/hasard.js');
  const charger = (id) => JSON.parse(readFileSync(new URL(`donnees/adversaires/${id}.json`, RACINE), 'utf8'));
  const fatou = charger('fatou');
  const joueur = { ...charger('brou'), id: 'joueur-simule', livre: { blancs: [], noirs_contre_e4: [], noirs_contre_d4: [] } };
  const evaluer = fournisseurA();
  for (const p of donnees.parties) {
    let avec = 0, pour = 0, contre = 0;
    for (let i = 0; i < n; i++) {
      const g = new Chess(p.fen);
      const hJ = new Hasard(`app-${p.id}-${i}-j`), hF = new Hasard(`app-${p.id}-${i}-f`);
      let vue = false;
      for (let c = 0; c < donnees.coupsMax && !g.isGameOver(); c++) {
        const fen = g.fen();
        const opt = { noeuds: 50000 };
        const mesF = await fourchettesGagnantes(moteur, fen, opt);
        const inv = positionInversee(fen);
        const sesF = inv ? await fourchettesGagnantes(moteur, inv, opt) : [];
        if (mesF.length) pour++;
        if (sesF.length) contre++;
        if (mesF.length || sesF.length) { vue = true; break; }
        const dj = await choisirCoup({ fen, historique: [], profil: joueur, hasard: hJ, evaluer });
        g.move(dj.san);
        if (g.isGameOver()) break;
        const df = await choisirCoup({ fen: g.fen(), historique: [], profil: fatou, hasard: hF, evaluer });
        g.move(df.san);
      }
      if (vue) avec++;
    }
    p.verification = { parties: n, taux: Math.round((avec / n) * 100) / 100, pourLeJoueur: pour, menacesDeFatou: contre, joueurSimule: 'profil de M. Brou sans livre, approche A', graines: `app-${p.id}-<i>-j / -f` };
    console.log(`${p.id} : fourchette gagnante apparue dans ${avec}/${n} parties (pour le joueur ${pour}, menace de Fatou ${contre}).`);
  }
}

if (process.argv[1] && process.argv[1].endsWith('verifier-contenu.mjs')) {
  const { creerMoteurNode } = await import('../stockfish-node.mjs');
  const moteur = creerMoteurNode();
  await moteur.pret();
  if (process.argv.includes('--simuler')) {
    const app = lire('application.json');
    await simuler(moteur, app, 40);
    writeFileSync(new URL('donnees/pedagogie/fourchette/application.json', RACINE), JSON.stringify(app, null, 1) + '\n');
  }
  let total = 0;
  for (const [nom, f] of [['puzzles', verifierPuzzles], ['reconnaissance', verifierReconnaissance], ['leçon', verifierLecon], ['application', verifierApplication]]) {
    const err = await f(moteur);
    total += err.length;
    console.log(`${nom} : ${err.length ? err.join('\n  ') : 'tout est vérifié'}`);
  }
  moteur.fermer();
  process.exit(total ? 1 : 0);
}
