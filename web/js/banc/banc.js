// Banc d'essai du moteur et de la fluidité (F-08 ; critères A-01 à A-04, A-17).
// Toutes les mesures sont faites sur l'appareil qui ouvre la page.
import { creerMoteurNavigateur } from '../analyse/creer-moteur.js';
import { PRIORITE } from '../analyse/moteur.js';
import { analyserPartie } from '../analyse/revue.js';
import { Partie, POSITION_INITIALE } from '../regles/regles.js';
import { Hasard } from '../commun/hasard.js';
import {
  observerLonguesTaches, enregistrerImages, observerInteractions, memoireMo,
  octetsCharges, appareil, quantile, attendre,
} from './mesures.js';

const VERSION_BANC = '3';
const $ = (s) => document.querySelector(s);
const longues = observerLonguesTaches();
const resultats = { version: VERSION_BANC, date: new Date().toLocaleString('fr-FR') };
let moteur = null;
// Le moteur démarre dès l'ouverture de la page, comme dans le jeu : le temps
// « utilisable » (A-01) ne doit pas compter le délai avant l'appui sur le bouton.
const debutMoteur = performance.now();
const moteurPret = creerMoteurNavigateur().then((m) => ({ m, pretA: performance.now() }));
moteurPret.catch(() => {});

const POSITIONS_NPS = [
  { nom: 'ouverture', fen: POSITION_INITIALE },
  { nom: 'milieu de partie', fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1' },
  { nom: 'finale', fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1' },
];
const BUDGETS_NOEUDS = [1000, 5000, 20000, 50000, 150000];

// ——— Affichage ———
function journal(texte) {
  const li = document.createElement('li');
  li.textContent = texte;
  $('#etapes').append(li);
  li.scrollIntoView({ block: 'nearest' });
}
const reperes = [];
function etat(texte) { $('#etat').textContent = texte; }
/** Début d'une étape du banc : affichée et notée comme repère dans le temps. */
function etape(texte) {
  etat(texte);
  reperes.push({ nom: texte.replace(/…$/, ''), t: performance.now() });
  memoriser(`en cours : ${texte}`);
}
// Le rapport (même partiel) est gardé pour « Copier le journal » de l'écran de jeu :
// si une mesure bloque sur le téléphone, ce qui a été mesuré avant n'est pas perdu.
export const CLE_RAPPORT_BANC = 'africachess.banc-rapport';
function memoriser(statut) {
  try {
    localStorage.setItem(CLE_RAPPORT_BANC, JSON.stringify({ date: new Date().toISOString(), statut, texte: rapport() }));
  } catch { /* stockage refusé ou rapport incomplet : rien à garder */ }
}
const ms = (x) => (Number.isFinite(x) ? `${Math.round(x)} ms` : 'non mesuré');
const s = (x) => (Number.isFinite(x) ? `${(x / 1000).toFixed(1)} s` : 'non mesuré');
const mo = (octets) => `${(octets / 1048576).toFixed(2)} Mo`;
const verdict = (ok) => (ok === null ? 'à vérifier' : ok ? 'ATTEINT' : 'NON ATTEINT');

// ——— Mesures ———
async function mesurerChargement() {
  const t0 = debutMoteur;
  const charge = await moteurPret;
  moteur = charge.m;
  const pretA = charge.pretA;
  const dom = performance.getEntriesByType('navigation')[0];
  const domPretA = dom ? dom.domContentLoadedEventEnd : NaN;
  await attendre(300); // laisser les entrées de ressources s'enregistrer
  const o = octetsCharges();
  // Les fichiers du moteur sont chargés par le Worker : ils n'apparaissent pas
  // dans les mesures de la page. Leur taille est lue directement (borne haute,
  // car le serveur peut les compresser).
  const fichiersMoteur = moteur.variante === 'asm' ? ['stockfish.asm.js'] : ['stockfish.js', 'stockfish.wasm'];
  let octetsMoteur = 0;
  for (const f of fichiersMoteur) {
    const rep = await fetch(new URL(`../../vendor/${f}`, import.meta.url));
    octetsMoteur += (await rep.arrayBuffer()).byteLength;
  }
  resultats.chargement = {
    octetsMoteur,
    variante: moteur.variante,
    identite: moteur.identite,
    moteurPretMs: pretA - t0,
    utilisableMs: Math.max(pretA, Number.isFinite(domPretA) ? domPretA : 0), // depuis le début de la navigation
    pageAfficheeMs: domPretA,
    octetsTransferes: o.transfere,
    octetsCompresses: o.compresse,
    fichiers: o.fichiers,
  };
  journal(`Moteur prêt (${moteur.variante}) en ${ms(pretA - t0)} ; page utilisable à ${ms(pretA)}.`);
}

async function mesurerNps() {
  const lignes = [];
  for (const p of POSITIONS_NPS) {
    const r = await moteur.analyser({ fen: p.fen, noeuds: 300000, priorite: PRIORITE.FOND }).promesse;
    lignes.push({ position: p.nom, noeuds: r.noeuds, dureeMs: r.dureeMs, nps: Math.round((r.noeuds / r.dureeMs) * 1000) });
    journal(`Vitesse (${p.nom}) : ${lignes.at(-1).nps.toLocaleString('fr-FR')} nœuds/s.`);
  }
  resultats.nps = { lignes, mediane: quantile(lignes.map((l) => l.nps), 0.5) };
}

async function mesurerProfondeur() {
  const lignes = [];
  for (const p of POSITIONS_NPS) {
    const r = await moteur.analyser({ fen: p.fen, tempsMs: 1000, priorite: PRIORITE.FOND }).promesse;
    lignes.push({ position: p.nom, profondeur: r.profondeur, noeuds: r.noeuds });
    journal(`Profondeur en 1 s (${p.nom}) : ${r.profondeur}.`);
  }
  resultats.profondeur1s = lignes;
}

async function positionsDeReference() {
  const ref = await (await fetch(new URL('../../data/banc/partie-reference.json', import.meta.url))).json();
  const p = new Partie();
  const fens = [];
  ref.coups.forEach((san, i) => {
    p.jouer(san);
    if (i % 6 === 5) fens.push(p.fen());
  });
  return { ref, fens };
}

// Temps de décision de chaque adversaire (étape 3/4), mesuré par le fil principal
// autour de l'appel au Worker des adversaires : c'est l'attente réelle du joueur.
async function mesurerAdversaires(ref) {
  const { ClientAdversaires } = await import('../adversaires/client.js');
  const client = new ClientAdversaires();
  // Délai de garde : un Worker qui ne répond pas doit donner une erreur lisible, pas une attente sans fin.
  const garde = (promesse, quoi) => Promise.race([promesse, attendre(30000).then(() => {
    throw new Error(`${quoi} : pas de réponse après 30 s`);
  })]);
  await garde(client.pret(), 'Démarrage du Worker des adversaires');
  // Positions de la partie de référence (hors ouverture), avec leur historique : 1 sur 4 à partir du demi-coup 8.
  const p = new Partie();
  const demandes = [];
  ref.coups.forEach((san, i) => {
    p.jouer(san);
    if (i >= 7 && i % 4 === 3 && !p.estTerminee()) demandes.push({ fen: p.fen(), historique: ref.coups.slice(0, i + 1) });
  });
  const lignes = [];
  const debutLongues = performance.now();
  for (const id of ['fatou', 'brou', 'yao']) {
    const profil = await (await fetch(new URL(`../../data/adversaires/${id}.json`, import.meta.url))).json();
    for (const approche of ['A', 'B']) {
      // Un coup d'échauffement non mesuré : le démarrage du moteur B n'est pas un temps de coup.
      if (id === 'fatou') await garde(client.jouer({ ...demandes[0], profil, approche, hasard: new Hasard('echauffement').exporter() }), `${profil.nom}, approche ${approche}, premier coup`);
      const durees = [];
      for (const [k, d] of demandes.entries()) {
        const hasard = new Hasard(`banc-${id}-${approche}-${k}`).exporter();
        const t0 = performance.now();
        await garde(client.jouer({ ...d, profil, approche, hasard }), `${profil.nom}, approche ${approche}`);
        durees.push(performance.now() - t0);
      }
      const l = { id, nom: profil.nom, approche, positions: durees.length, medianeMs: quantile(durees, 0.5), p95Ms: quantile(durees, 0.95), maxMs: Math.max(...durees), noeudsB: profil.noeuds_b, profondeur: profil.profondeur };
      l.a02 = l.medianeMs <= 1000 && l.p95Ms <= 1500 && l.maxMs <= 3000;
      lignes.push(l);
      journal(`${profil.nom}, approche ${approche} : médiane ${ms(l.medianeMs)}, max ${ms(l.maxMs)}.`);
    }
  }
  client.fermer();
  resultats.adversaires = { lignes, longuesTaches: longues.supporte ? longues.depuis(debutLongues).nombre : null };
}

async function mesurerTempsCoup(fens) {
  // Approche B (Stockfish filtré) : temps d'une recherche MultiPV 5 limitée en nœuds.
  // L'approche A (moteur maison) sera mesurée quand elle existera (étape 3).
  const lignes = [];
  for (const noeuds of BUDGETS_NOEUDS) {
    const durees = [];
    for (const fen of fens) {
      const r = await moteur.analyser({ fen, noeuds, multipv: 5, priorite: PRIORITE.COUP_ADVERSAIRE }).promesse;
      durees.push(r.dureeMs);
    }
    const l = { noeuds, positions: durees.length, medianeMs: quantile(durees, 0.5), p95Ms: quantile(durees, 0.95), maxMs: Math.max(...durees) };
    l.a02 = l.medianeMs <= 1000 && l.p95Ms <= 1500 && l.maxMs <= 3000;
    lignes.push(l);
    journal(`Coup en ${noeuds.toLocaleString('fr-FR')} nœuds (MultiPV 5) : médiane ${ms(l.medianeMs)}, max ${ms(l.maxMs)}.`);
  }
  resultats.tempsCoupB = lignes;
}

async function mesurerRevue(ref) {
  const t = performance.now();
  const images = enregistrerImages();
  const r = await analyserPartie(moteur, { fenDepart: POSITION_INITIALE, coups: ref.coups }, {
    surProgres: (e) => {
      if (e.passe === 1) etat(`Revue : passe rapide ${e.fait}/${e.total}`);
      else if (e.passe === 2) etat(`Revue : passe complète ${e.fait}/${e.total}`);
      else if (e.passe === 'moments') journal(`Revue : 3 moments clés trouvés en ${s(e.tempsMs)}.`);
    },
  });
  const img = images.arreter();
  const lt = longues.depuis(t);
  resultats.revue = {
    demiCoups: ref.coups.length,
    momentsMs: r.tempsMomentsMs,
    completMs: r.tempsCompletMs,
    moments: r.moments.map((m) => `${Math.floor(m.demiCoup / 2) + 1}${m.coup.couleur === 'w' ? '.' : '…'} ${m.coup.san} (${m.categorie.nom}, −${m.perte.toFixed(0)} % de chance de gain)`),
    pendantRevue: { ips: img.ips, pireImageMs: img.pireMs, longuesTaches: lt.nombre, pireTacheMs: lt.max },
  };
  journal(`Revue complète en ${s(r.tempsCompletMs)} ; interface pendant la revue : ${img.ips.toFixed(0)} images/s.`);
}

// Échiquier de test pour la fluidité : 64 cases, mises à jour case par case,
// animation sur transform uniquement (150 ms), comme le jeu.
function construireEchiquier() {
  const e = $('#echiquier');
  e.innerHTML = '';
  const cases = [];
  for (let i = 0; i < 64; i++) {
    const c = document.createElement('div');
    c.className = `case ${((i >> 3) + i) % 2 ? 'sombre' : 'claire'}`;
    e.append(c);
    cases.push(c);
  }
  return cases;
}
const GLYPHES = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

async function mesurerFluidite() {
  const cases = construireEchiquier();
  const p = new Partie();
  const poser = () => {
    p.plateau().flat().forEach((pc, i) => {
      cases[i].textContent = pc ? GLYPHES[pc.type] : '';
      cases[i].dataset.c = pc ? pc.couleur : '';
    });
  };
  poser();
  const ref = (await positionsDeReference()).ref;
  const t = performance.now();
  const images = enregistrerImages();
  const reactions = [];
  const idx = (sq) => (8 - Number(sq[1])) * 8 + (sq.charCodeAt(0) - 97);
  for (const san of ref.coups.slice(0, 40)) {
    const coup = p.coupsLegaux().find((c) => c.san === san);
    const depart = cases[idx(coup.de)];
    const arrivee = cases[idx(coup.vers)];
    // « Toucher » : sélection de la pièce, puis mesure jusqu'à l'image suivante.
    const t0 = performance.now();
    depart.classList.add('choisie');
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    reactions.push(performance.now() - t0);
    // Animation du coup (transform), puis mise à jour des seules cases touchées.
    const dx = (arrivee.offsetLeft - depart.offsetLeft);
    const dy = (arrivee.offsetTop - depart.offsetTop);
    depart.style.transition = 'transform 150ms ease-out';
    depart.style.transform = `translate(${dx}px, ${dy}px)`;
    depart.style.zIndex = 2;
    await attendre(160);
    p.jouer(san);
    depart.style.transition = '';
    depart.style.transform = '';
    depart.style.zIndex = '';
    depart.classList.remove('choisie');
    poser(); // le jeu ne mettra à jour que les cases modifiées ; ici, test du pire cas
    await attendre(60);
  }
  const img = images.arreter();
  const lt = longues.depuis(t);
  resultats.fluidite = {
    coups: 40,
    reactionMedianeMs: quantile(reactions, 0.5),
    reactionMaxMs: Math.max(...reactions),
    ips: img.ips,
    partImagesLentes: img.partLentes,
    pireImageMs: img.pireMs,
    longuesTaches: lt.nombre,
    pireTacheMs: lt.max,
    longuesTachesSupportees: longues.supporte,
  };
  journal(`Fluidité : ${img.ips.toFixed(0)} images/s, réaction médiane ${ms(quantile(reactions, 0.5))}, ${lt.nombre} longue(s) tâche(s).`);
}

// ——— Rapport ———
function rapport() {
  const r = resultats;
  const a = r.appareil || {};
  const L = [];
  L.push(`# Banc d'essai AfricaChess — version ${r.version}`, `Date : ${r.date}`, '');
  L.push('## Appareil');
  L.push(`- Navigateur : ${a.navigateur}`, `- Cœurs : ${a.coeurs ?? 'non mesuré'} ; mémoire annoncée : ${a.memoireGo ?? 'non mesuré'} Go`);
  L.push(`- Écran : ${a.ecran} ; fenêtre : ${a.fenetre} ; densité : ${a.densite} ; connexion : ${a.connexion ?? 'non mesuré'}`, '');
  if (r.chargement) {
    const c = r.chargement;
    L.push('## A-01 Chargement');
    L.push(`- Moteur : ${c.identite} (${c.variante})`);
    const total = c.octetsTransferes + c.octetsMoteur;
    L.push(`- Page : ${mo(c.octetsTransferes)} transférés ; moteur (Worker) : ${mo(c.octetsMoteur)} non compressés ; total au plus ${mo(total)}`);
    L.push(`- Page affichée à ${ms(c.pageAfficheeMs)} ; moteur prêt ${ms(c.moteurPretMs)} après le démarrage du script ; page utilisable à ${ms(c.utilisableMs)} après le début du chargement`);
    L.push(`- Verdict (moins de 3 Mo) : ${verdict(c.octetsTransferes > 0 ? total < 3 * 1048576 : null)} ${c.octetsTransferes === 0 ? '(page servie depuis le cache : recharger sans cache pour mesurer)' : ''}`);
    L.push(`- Verdict (utilisable en moins de 5 s) : ${verdict(c.utilisableMs < 5000)} (réseau de ce test : ${a.connexion ?? 'inconnu'})`, '');
  }
  if (r.nps) {
    L.push('## Vitesse du moteur');
    for (const l of r.nps.lignes) L.push(`- ${l.position} : ${l.nps.toLocaleString('fr-FR')} nœuds/s`);
    L.push(`- Médiane : ${Math.round(r.nps.mediane).toLocaleString('fr-FR')} nœuds/s`);
  }
  if (r.profondeur1s) L.push(`- Profondeur atteinte en 1 s : ${r.profondeur1s.map((l) => `${l.position} ${l.profondeur}`).join(' ; ')}`, '');
  if (r.tempsCoupB) {
    L.push('## A-02 Temps d\'un coup (approche B provisoire : Stockfish MultiPV 5)');
    L.push('| Nœuds | Médiane | 95 % | Max | A-02 |', '|---|---|---|---|---|');
    for (const l of r.tempsCoupB) L.push(`| ${l.noeuds} | ${ms(l.medianeMs)} | ${ms(l.p95Ms)} | ${ms(l.maxMs)} | ${l.a02 ? 'oui' : 'non'} |`);
    L.push('');
  }
  if (r.adversaires) {
    L.push('## A-02 Temps d\'un coup de chaque adversaire (Worker des adversaires)');
    L.push('| Adversaire | Approche | Réglage | Médiane | 95 % | Max | A-02 |', '|---|---|---|---|---|---|---|');
    for (const l of r.adversaires.lignes) {
      const reglage = l.approche === 'A' ? `profondeur ${l.profondeur}` : `${l.noeudsB} nœuds`;
      L.push(`| ${l.nom} | ${l.approche} | ${reglage} | ${ms(l.medianeMs)} | ${ms(l.p95Ms)} | ${ms(l.maxMs)} | ${l.a02 ? 'oui' : 'non'} |`);
    }
    L.push(`- ${r.adversaires.lignes[0]?.positions ?? 0} positions de la partie de référence par mesure ; longues tâches sur le fil principal pendant ces mesures : ${r.adversaires.longuesTaches ?? 'non mesuré'}`, '');
  }
  if (r.revue) {
    const v = r.revue;
    L.push(`## A-03 Revue d'une partie de ${v.demiCoups / 2} coups`);
    L.push(`- 3 moments clés : ${s(v.momentsMs)} — ${verdict(v.momentsMs < 60000)} (seuil 60 s)`);
    L.push(`- Revue complète : ${s(v.completMs)} — ${verdict(v.completMs < 120000)} (seuil 2 min)`);
    L.push(`- Interface pendant la revue : ${v.pendantRevue.ips.toFixed(0)} images/s, pire image ${ms(v.pendantRevue.pireImageMs)}, ${v.pendantRevue.longuesTaches} longue(s) tâche(s)`);
    L.push(`- Moments trouvés : ${v.moments.join(' ; ')}`, '');
  }
  if (r.fluidite) {
    const f = r.fluidite;
    L.push('## A-04 Fluidité (échiquier de test, 40 coups animés)');
    L.push(`- Réaction simulée : médiane ${ms(f.reactionMedianeMs)}, max ${ms(f.reactionMaxMs)} — ${verdict(f.reactionMaxMs < 100)} (seuil 100 ms)`);
    L.push(`- Images : ${f.ips.toFixed(0)} images/s, ${(f.partImagesLentes * 100).toFixed(1)} % d'images lentes, pire ${ms(f.pireImageMs)}`);
    L.push(`- Longues tâches (> 50 ms) : ${f.longuesTachesSupportees ? `${f.longuesTaches}, pire ${ms(f.pireTacheMs)} — ${verdict(f.longuesTaches === 0)}` : 'non mesuré (API non disponible)'}`, '');
  }
  if (r.toucher) {
    L.push('## A-04 Réaction au toucher réel');
    L.push(r.toucher.supporte
      ? `- ${r.toucher.nombre} évènements mesurés (toucher → affichage, seuls ceux de 16 ms et plus sont enregistrés) ; médiane ${ms(r.toucher.medianeMs)}, max ${ms(r.toucher.maxMs)} — ${verdict(r.toucher.nombre === 0 || r.toucher.maxMs < 100)}`
      : '- non mesuré (API Event Timing non disponible)', '');
  }
  if (r.memoire) {
    L.push('## A-17 Mémoire de la page');
    L.push(r.memoire.avant
      ? `- Mémoire JavaScript : ${r.memoire.avant.utilisee.toFixed(1)} Mo au début, ${r.memoire.apres.utilisee.toFixed(1)} Mo à la fin (hors moteur WebAssembly)`
      : '- non mesuré (API non disponible dans ce navigateur)', '');
  }
  if (r.sf17) {
    L.push('## Stockfish 17.1 lite (mesure seulement, F5)');
    L.push(r.sf17.erreur ? `- Échec : ${r.sf17.erreur}` : `- Chargement : ${ms(r.sf17.chargementMs)} ; vitesse médiane : ${Math.round(r.sf17.npsMediane).toLocaleString('fr-FR')} nœuds/s ; profondeur en 1 s : ${r.sf17.profondeurs.join(' / ')}`, '');
  }
  if (longues.supporte) {
    const lt = longues.depuis(0);
    L.push(`Longues tâches pendant toute la visite : ${lt.nombre}${lt.nombre ? ` (à ${lt.liste.map((x) => `${(x.debut / 1000).toFixed(1)} s : ${Math.round(x.duree)} ms`).join(', ')})` : ''}`);
    L.push(`Repères : ${reperes.map((x) => `${x.nom} ${(x.t / 1000).toFixed(1)} s`).join(' ; ')}`);
  } else L.push('Longues tâches : non mesuré (API non disponible)');
  return L.join('\n');
}

function afficherRapport() {
  $('#rapport').textContent = rapport();
  $('#copier').disabled = false;
  memoriser('terminé');
}

// ——— Déroulement ———
async function verrouEcran() {
  try { return await navigator.wakeLock.request('screen'); } catch { return null; }
}

async function lancerTout() {
  $('#lancer').disabled = true;
  $('#etapes').innerHTML = '';
  const verrou = await verrouEcran();
  const debut = performance.now();
  try {
    resultats.appareil = appareil();
    resultats.memoire = { avant: memoireMo() };
    etape('Chargement du moteur…');
    if (!moteur) await mesurerChargement();
    etape('Vitesse du moteur…');
    await mesurerNps();
    etape('Profondeur en 1 seconde…');
    await mesurerProfondeur();
    const { ref, fens } = await positionsDeReference();
    etape('Temps d\'un coup…');
    await mesurerTempsCoup(fens);
    etape('Temps d\'un coup de chaque adversaire…');
    await mesurerAdversaires(ref);
    etape('Revue d\'une partie de 40 coups…');
    await mesurerRevue(ref);
    etape('Fluidité de l\'échiquier…');
    await mesurerFluidite();
    resultats.memoire.apres = memoireMo();
    if (!resultats.memoire.avant) resultats.memoire = {};
    etape(`Terminé en ${s(performance.now() - debut)}. Copiez les résultats ci-dessous.`);
  } catch (e) {
    etat(`Erreur : ${e.message}`);
    journal(`Erreur : ${e.stack || e.message}`);
  } finally {
    if (verrou) verrou.release().catch(() => {});
    $('#lancer').disabled = false;
    afficherRapport();
  }
}

let interactions = null;
function testToucher() {
  const b = $('#toucher');
  if (!interactions) {
    interactions = observerInteractions();
    construireEchiquier();
    let n = 0;
    $('#echiquier').onpointerdown = (ev) => {
      const c = ev.target.closest('.case');
      if (!c) return;
      document.querySelectorAll('#echiquier .choisie').forEach((x) => x.classList.remove('choisie'));
      c.classList.add('choisie');
      n++;
      b.textContent = `Terminer le test (${n} touchers)`;
    };
    b.textContent = 'Terminer le test (0 toucher)';
    etat('Touchez une vingtaine de cases de l\'échiquier, puis « Terminer le test ».');
    return;
  }
  const d = interactions.lire().map((x) => x.duree);
  resultats.toucher = { supporte: interactions.supporte, nombre: d.length, medianeMs: quantile(d, 0.5), maxMs: d.length ? Math.max(...d) : 0 };
  interactions.arreter();
  interactions = null;
  $('#echiquier').onpointerdown = null;
  b.textContent = 'Test du toucher réel';
  etat('Test du toucher terminé.');
  afficherRapport();
}

async function testSf17() {
  const b = $('#sf17');
  b.disabled = true;
  etat('Téléchargement de Stockfish 17.1 lite (7 Mo)…');
  const t0 = performance.now();
  let m = null;
  try {
    m = await creerMoteurNavigateur({ variante: 'sf17-lite', delaiMs: 120000 });
    const chargementMs = performance.now() - t0;
    const nps = [];
    const profondeurs = [];
    for (const p of POSITIONS_NPS) {
      const r = await m.analyser({ fen: p.fen, noeuds: 300000 }).promesse;
      nps.push((r.noeuds / r.dureeMs) * 1000);
      const r2 = await m.analyser({ fen: p.fen, tempsMs: 1000 }).promesse;
      profondeurs.push(r2.profondeur);
    }
    resultats.sf17 = { chargementMs, npsMediane: quantile(nps, 0.5), profondeurs };
    etat('Mesure de Stockfish 17.1 lite terminée.');
  } catch (e) {
    resultats.sf17 = { erreur: e.message };
    etat(`Stockfish 17.1 lite : ${e.message}`);
  } finally {
    if (m) m.fermer();
    b.disabled = false;
    afficherRapport();
  }
}

async function copier() {
  const texte = $('#rapport').textContent;
  try {
    await navigator.clipboard.writeText(texte);
    etat('Résultats copiés. Collez-les dans la conversation.');
  } catch {
    const sel = getSelection();
    const r = document.createRange();
    r.selectNodeContents($('#rapport'));
    sel.removeAllRanges();
    sel.addRange(r);
    etat('Copie automatique refusée : le texte est sélectionné, utilisez « Copier » du téléphone.');
  }
}

$('#lancer').addEventListener('click', lancerTout);
$('#toucher').addEventListener('click', testToucher);
$('#sf17').addEventListener('click', testSf17);
$('#copier').addEventListener('click', copier);
construireEchiquier();
resultats.appareil = appareil();
// Pas de rapport ni de bouton « Copier » avant une mesure : un rapport vide pourrait être envoyé par erreur.
$('#rapport').textContent = 'Aucune mesure pour l\'instant : appuyez sur « Lancer le banc d\'essai » (quelques minutes ; gardez l\'écran allumé).';
etat('Prêt. Branchez le téléphone si possible, fermez les autres applications, puis appuyez sur « Lancer le banc d\'essai ».');
