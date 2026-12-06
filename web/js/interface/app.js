// Écran de test de la phase 0 (couche « interface ») : accueil, présentation,
// partie, revue. Les autres couches sont appelées par leurs interfaces :
//   règles      : Partie (regles.js)
//   adversaires : ClientAdversaires (Worker) via ControleurPartie
//   analyse     : MoteurUCI (Stockfish dans un Worker) pour la nulle et la revue
//   pédagogie   : commenter() pour la revue
// Aucun calcul lourd sur le fil principal (A-04).

import { Partie } from '../regles/regles.js';
import { sanVersFrancais } from '../regles/notation.js';
import { ClientAdversaires } from '../adversaires/client.js';
import { creerMoteurNavigateur } from '../analyse/creer-moteur.js';
import { PRIORITE, scoreEnPions } from '../analyse/moteur.js';
import { analyserPartie, CATEGORIES } from '../analyse/revue.js';
import { commenter } from '../pedagogie/commentaires.js';
import { Echiquier } from './echiquier.js';
import { ControleurPartie, stockageNavigateur, CLE_JOURNAL } from './controleur-partie.js';
import { journalEnTexte, moduleEnTexte } from './journal.js';
import { creerEcranFourchette } from './ecran-fourchette.js';
import { NOMS_ETAPES } from '../pedagogie/module-fourchette.js';
import {
  lireTests, ordreAveugle, noterDevinette, noterQuestion, mesures, testsEnTexte, QUESTIONS, ADVERSAIRES, PARTIES_LIBRES, SERIE_A17,
} from './tests-humains.js';

const $ = (s) => document.querySelector(s);
const DONNEES = new URL('../../data/', import.meta.url);
const CLE_PRESENTATIONS = 'africachess.presentations-vues';
const modeDev = new URLSearchParams(location.search).has('dev');
const stockage = stockageNavigateur();

let config, profils, textes, client;
let moteurAnalyse = null; // Stockfish pour la nulle et la revue, créé à la demande
let controleur = null;
let choix = { adversaire: null, couleur: 'w', approche: null };
let fourchette = null; // écran du module Fourchette
const CLE_RAPPORT_BANC = 'africachess.banc-rapport'; // écrit par le banc d'essai (banc.js)
// A-17 : identifiant de ce chargement de page et mémoire utilisée, notés à la fin de chaque partie.
const CHARGEMENT = Date.now().toString(36);
const complementJournal = () => ({
  chargement: CHARGEMENT,
  memoireMo: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 104857.6) / 10 : null,
});

// ——— Utilitaires ———
function montrer(id) {
  for (const s of document.querySelectorAll('.ecran')) s.hidden = s.id !== id;
  $('#chargement').hidden = true;
  window.scrollTo(0, 0);
}
async function lireJson(chemin) {
  const r = await fetch(new URL(chemin, DONNEES));
  if (!r.ok) throw new Error(`Fichier introuvable : ${chemin}`);
  return r.json();
}
function obtenirMoteur() {
  if (!moteurAnalyse) moteurAnalyse = creerMoteurNavigateur();
  return moteurAnalyse;
}
function initiales(el, profil) {
  el.textContent = profil.initiales;
  el.style.background = profil.couleur;
  el.setAttribute('aria-hidden', 'true');
}
const nomCategorie = (id) => CATEGORIES.find((c) => c.id === id);
function symbole(id) {
  const c = nomCategorie(id);
  const s = document.createElement('span');
  s.className = `symbole cat-${id}`;
  s.textContent = c.symbole;
  s.title = c.nom;
  return s;
}
function confirmer(texte) {
  return new Promise((resoudre) => {
    const d = $('#confirmation');
    $('#confirmation-texte').textContent = texte;
    const fin = (v) => { d.close(); resoudre(v); };
    $('#confirmation-oui').onclick = () => fin(true);
    $('#confirmation-non').onclick = () => fin(false);
    d.oncancel = () => resoudre(false);
    d.showModal();
  });
}
async function copierTexte(texte) {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch {
    return false;
  }
}

// ——— Accueil ———
function afficherAccueil() {
  const liste = $('#adversaires');
  liste.innerHTML = '';
  for (const id of config.adversaires) {
    const p = profils[id];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'adversaire';
    b.setAttribute('role', 'radio');
    b.dataset.id = id;
    const i = document.createElement('span');
    i.className = 'initiales';
    initiales(i, p);
    const texte = document.createElement('span');
    texte.innerHTML = '<strong></strong><span class="doux"></span>';
    texte.firstChild.textContent = p.nom;
    texte.lastChild.textContent = p.description;
    const niveau = document.createElement('span');
    niveau.className = 'niveau';
    niveau.textContent = `Niveau ${String(p.niveau_indicatif).replace('.', ',')}`;
    b.append(i, texte, niveau);
    b.onclick = () => { choix.adversaire = id; choix.approche = config.approche_par_defaut[id]; majChoix(); };
    liste.append(b);
  }
  $('#bloc-approche').hidden = !modeDev;
  for (const b of document.querySelectorAll('[data-couleur]')) b.onclick = () => { choix.couleur = b.dataset.couleur; majChoix(); };
  for (const b of document.querySelectorAll('[data-approche]')) b.onclick = () => { choix.approche = b.dataset.approche; majChoix(); };
  majChoix();
  montrer('ecran-accueil');
  majModule();
}
async function majModule() {
  try {
    const m = await fourchette.moduleEnCours();
    $('#fourchette-resume').textContent = !m ? '5 étapes, environ 30 minutes'
      : m.etape === 'termine' ? 'Terminé — touche pour voir ton résultat' : `Reprendre : ${NOMS_ETAPES[m.etape]}`;
    $('#recommencer-fourchette').hidden = !m;
  } catch { /* données du module absentes : le bouton ouvrira l'erreur */ }
}
function majChoix() {
  for (const b of document.querySelectorAll('.adversaire')) b.setAttribute('aria-checked', String(b.dataset.id === choix.adversaire));
  for (const b of document.querySelectorAll('[data-couleur]')) b.setAttribute('aria-checked', String(b.dataset.couleur === choix.couleur));
  for (const b of document.querySelectorAll('[data-approche]')) b.setAttribute('aria-checked', String(b.dataset.approche === choix.approche));
  $('#jouer').disabled = !choix.adversaire;
}

// ——— Présentation (au plus 4 bulles) ———
function presenter(profil) {
  const vues = stockage.lire(CLE_PRESENTATIONS) || [];
  const bulles = profil.repliques.presentation.slice(0, 4);
  if (vues.includes(profil.id) || !bulles.length) return Promise.resolve(); // « passer » par défaut quand la scène a déjà été vue
  initiales($('#pres-initiales'), profil);
  $('#pres-nom').textContent = profil.nom;
  $('#pres-description').textContent = profil.description;
  let i = 0;
  montrer('ecran-presentation');
  return new Promise((resoudre) => {
    const fin = () => { stockage.ecrire(CLE_PRESENTATIONS, [...vues, profil.id]); resoudre(); };
    const afficher = () => {
      const conseil = i >= bulles.length;
      $('#pres-bulle').hidden = conseil;
      $('#pres-conseil').hidden = !conseil;
      if (conseil) $('#pres-conseil').textContent = `Conseil du Maître : ${profil.conseil}`;
      else $('#pres-bulle').textContent = bulles[i];
      $('#pres-suivant').textContent = conseil || (i === bulles.length - 1 && !profil.conseil) ? 'Jouer' : 'Suivant';
    };
    $('#pres-suivant').onclick = () => {
      i++;
      if (i > bulles.length || (i === bulles.length && !profil.conseil)) fin(); else afficher();
    };
    $('#pres-passer').onclick = fin;
    afficher();
    $('#pres-suivant').focus();
  });
}

// ——— Partie ———
const echiquierPartie = { vue: null, selection: null, cibles: new Map() };
const NOMS_FIN = {
  mat: 'par mat', pat: 'par pat', 'materiel-insuffisant': 'matériel insuffisant', 'cinquante-coups': 'règle des 50 coups',
  'triple-repetition': 'triple répétition', abandon: 'par abandon', 'nulle-acceptee': 'nulle acceptée',
};

function evaluerNulle(fen) {
  return obtenirMoteur().then(async (m) => {
    const r = await m.analyser({ fen, noeuds: config.nulle.noeuds, priorite: PRIORITE.COUP_ADVERSAIRE }).promesse;
    return scoreEnPions(r.lignes[0].score, fen.split(' ')[1]);
  });
}

async function commencerPartie({ aveugle = null } = {}) {
  // Test à l'aveugle : adversaire imposé et caché, pas de présentation, couleur au hasard, approche par défaut.
  const profil = profils[aveugle || choix.adversaire];
  if (!aveugle) await presenter(profil);
  const pref = aveugle ? 'hasard' : choix.couleur;
  const couleur = pref === 'hasard' ? (crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'w' : 'b') : pref;
  const graine = crypto.getRandomValues(new Uint32Array(1))[0];
  controleur = ControleurPartie.nouvelle({
    profil, approche: aveugle ? config.approche_par_defaut[profil.id] : choix.approche || config.approche_par_defaut[profil.id],
    couleurJoueur: couleur, graine, client, stockage, evaluer: evaluerNulle, mode: aveugle ? 'aveugle' : 'libre', complementJournal,
  });
  ouvrirPartie();
}

function ouvrirPartie() {
  const c = controleur;
  const aveugle = c.etat.mode === 'aveugle';
  initiales($('#partie-initiales'), aveugle ? { initiales: '?', couleur: '#777' } : c.profil);
  $('#partie-nom').textContent = aveugle ? 'Adversaire mystère' : c.profil.nom + (modeDev ? ` (approche ${c.etat.approche})` : '');
  if (!echiquierPartie.vue) echiquierPartie.vue = new Echiquier($('#echiquier-partie'), { surCase: toucherCase });
  echiquierPartie.vue.retourner(c.etat.couleurJoueur === 'b');
  echiquierPartie.selection = null;
  echiquierPartie.cibles = new Map();
  $('#replique').hidden = true;
  c.surChangement = () => { if (controleur === c) dessinerPartie(); }; // une partie quittée ne redessine plus l'écran
  c.surReplique = (texte) => { if (!aveugle) montrerReplique(texte); }; // les répliques trahiraient l'adversaire
  montrer('ecran-partie');
  dessinerPartie({ animer: false });
  obtenirMoteur(); // préparé pendant la partie, pour la nulle et la revue
  if (!c.estAuJoueur() && !c.estTerminee()) c.tourAdversaire();
}

let minuterieReplique = null;
function montrerReplique(texte) {
  const el = $('#replique');
  el.textContent = `${controleur.profil.nom} : « ${texte} »`;
  el.hidden = false;
  clearTimeout(minuterieReplique);
  minuterieReplique = setTimeout(() => { el.hidden = true; }, 5000);
}

function dessinerPartie({ animer = true } = {}) {
  const c = controleur;
  const p = c.partie;
  const detail = p.nombreDemiCoups() ? p.historiqueDetaille().at(-1) : null;
  const echec = p.enEchec() ? p.caseRoi(p.trait()) : null;
  echiquierPartie.vue.afficher({
    plateau: p.plateau(), selection: echiquierPartie.selection, cibles: new Set(echiquierPartie.cibles.keys()),
    dernier: detail ? { de: detail.de, vers: detail.vers } : null, echec,
  }, { animer });

  // État et liste des coups.
  const fin = p.etatFin();
  let etat;
  if (fin.terminee) etat = 'Partie terminée';
  else if (c.reflexionAdversaire) etat = `${c.etat.mode === 'aveugle' ? 'L\'adversaire' : c.profil.nom} réfléchit…`;
  else if (c.estAuJoueur()) etat = p.enEchec() ? 'Échec ! À toi de jouer.' : 'À toi de jouer.';
  else etat = '';
  $('#partie-etat').textContent = etat;
  const ol = $('#coups');
  const sans = p.historique();
  ol.innerHTML = '';
  for (let i = 0; i < sans.length; i += 2) {
    const li = document.createElement('li');
    li.innerHTML = `${i / 2 + 1}. <b></b> <b></b>`;
    li.children[0].textContent = sanVersFrancais(sans[i]);
    if (sans[i + 1]) li.children[1].textContent = sanVersFrancais(sans[i + 1]);
    ol.append(li);
  }
  $('#nulle').disabled = fin.terminee || c.reflexionAdversaire;
  $('#abandon').disabled = fin.terminee;
  $('#actions-partie').hidden = fin.terminee;
  $('#fin-partie').hidden = !fin.terminee;
  if (fin.terminee) {
    const r = c.resultatJoueur();
    const nomFin = c.etat.mode === 'aveugle' ? 'L\'adversaire' : c.profil.nom;
    const titre = r === 'victoire' ? 'Victoire !' : r === 'defaite' ? `${nomFin} gagne.` : 'Partie nulle.';
    $('#fin-texte').textContent = `${titre} (${NOMS_FIN[fin.raison] || fin.raison})`;
  }
  majDevinette(c, fin.terminee);
}

async function toucherCase(nom) {
  const c = controleur;
  if (!c || !c.estAuJoueur() || c.reflexionAdversaire) return;
  const coups = echiquierPartie.cibles.get(nom);
  if (coups) {
    let coup = coups[0];
    if (coups.length > 1) { // promotion : choix de la pièce
      const piece = await choisirPromotion(c.etat.couleurJoueur);
      if (!piece) return;
      coup = coups.find((m) => m.promotion === piece);
    }
    echiquierPartie.selection = null;
    echiquierPartie.cibles = new Map();
    c.jouerJoueur(coup.uci);
    if (!c.estTerminee()) await c.tourAdversaire();
    return;
  }
  const piece = c.partie.piece(nom);
  if (piece && piece.couleur === c.etat.couleurJoueur && echiquierPartie.selection !== nom) {
    echiquierPartie.selection = nom;
    echiquierPartie.cibles = new Map();
    for (const m of c.partie.coupsLegaux(nom)) {
      if (!echiquierPartie.cibles.has(m.vers)) echiquierPartie.cibles.set(m.vers, []);
      echiquierPartie.cibles.get(m.vers).push(m);
    }
  } else {
    echiquierPartie.selection = null;
    echiquierPartie.cibles = new Map();
  }
  dessinerPartie({ animer: false });
}

function choisirPromotion(couleur) {
  const d = $('#promotion');
  const glyphes = { q: '♛', r: '♜', b: '♝', n: '♞' };
  return new Promise((resoudre) => {
    for (const b of d.querySelectorAll('[data-piece]')) {
      b.textContent = glyphes[b.dataset.piece] + String.fromCharCode(0xFE0E);
      b.className = `glyphe ${couleur === 'w' ? 'blanche' : 'noire'}`;
      b.onclick = () => { d.close(); resoudre(b.dataset.piece); };
    }
    d.oncancel = () => resoudre(null);
    d.showModal();
  });
}

// ——— Revue rapide (F-07) ———
const revue = { vue: null, jeton: null, resultat: null, moments: null, detail: null, choisi: null };

async function ouvrirRevue() {
  const c = controleur;
  const p = c.partie;
  revue.detail = p.historiqueDetaille();
  revue.resultat = null;
  revue.moments = null;
  revue.choisi = null;
  revue.controleur = c;
  if (!revue.vue) revue.vue = new Echiquier($('#echiquier-revue'));
  revue.vue.retourner(c.etat.couleurJoueur === 'b');
  revue.vue.afficher({ plateau: p.plateau() }, { animer: false });
  $('#revue-moments').innerHTML = '';
  $('#revue-coups').innerHTML = '';
  $('#revue-titre-coups').hidden = true;
  $('#revue-commentaire').textContent = '';
  $('#revue-arreter').hidden = false;
  montrer('ecran-revue');
  if (!revue.detail.length) { $('#revue-etat').textContent = 'Aucun coup à revoir.'; return; }
  $('#revue-etat').textContent = 'Démarrage de l\'analyse…';
  const jeton = { annule: false };
  revue.jeton = jeton;
  try {
    const moteur = await obtenirMoteur();
    const r = await analyserPartie(moteur, { fenDepart: p.fenDepart, coups: p.historique(), detail: revue.detail, fin: p.etatFin() }, {
      noeudsRapide: config.revue.noeuds_rapide, noeudsComplet: config.revue.noeuds_complet, jeton,
      surProgres: (e) => {
        if (jeton.annule) return;
        if (e.passe === 1) $('#revue-etat').textContent = `Recherche des moments clés… ${e.fait} / ${e.total}`;
        else if (e.passe === 'moments') { revue.moments = e.moments; afficherMoments(); }
        else if (e.passe === 2) $('#revue-etat').textContent = `Moments clés prêts. Analyse complète… ${e.fait} / ${e.total}`;
      },
    });
    if (jeton.annule) return;
    revue.resultat = r;
    $('#revue-etat').textContent = 'Analyse terminée.';
    $('#revue-arreter').hidden = true;
    afficherTousLesCoups();
  } catch (e) {
    if (!jeton.annule) $('#revue-etat').textContent = `Analyse impossible : ${e.message}`;
  }
}

function arreterRevue() {
  if (revue.jeton) revue.jeton.annule = true;
  $('#revue-arreter').hidden = true;
  $('#revue-etat').textContent = revue.moments ? 'Analyse arrêtée. Les moments clés restent disponibles.' : 'Analyse arrêtée.';
}

function afficherMoments() {
  const conteneur = $('#revue-moments');
  conteneur.innerHTML = '';
  revue.moments.forEach((m, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'moment';
    b.setAttribute('aria-pressed', 'false');
    const qui = m.coup.couleur === revue.controleur.etat.couleurJoueur ? 'toi' : revue.controleur.profil.nom;
    b.append(symbole(m.categorie.id), document.createTextNode(` ${Math.floor(m.demiCoup / 2) + 1}${m.coup.couleur === 'w' ? '.' : '...'} ${sanVersFrancais(m.coup.san)} — ${qui} — ${m.categorie.nom}`));
    b.onclick = () => montrerCoup({ ...m, categorie: m.categorie.id }, b);
    conteneur.append(b);
    if (k === 0) montrerCoup({ ...m, categorie: m.categorie.id }, b);
  });
}

function afficherTousLesCoups() {
  const ol = $('#revue-coups');
  ol.innerHTML = '';
  $('#revue-titre-coups').hidden = false;
  revue.resultat.coups.forEach((x, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.append(document.createTextNode(`${Math.floor(i / 2) + 1}${x.couleur === 'w' ? '.' : '...'} ${sanVersFrancais(x.san)} `), symbole(x.categorie.id));
    b.setAttribute('aria-label', `${sanVersFrancais(x.san)} : ${x.categorie.nom}`);
    b.onclick = () => montrerCoup({ ...x, coup: revue.detail[i], categorie: x.categorie.id }, b);
    li.append(b);
    ol.append(li);
  });
}

function montrerCoup(m, bouton) {
  for (const b of document.querySelectorAll('.moment, #revue-coups button')) b.setAttribute('aria-pressed', String(b === bouton));
  const c = revue.controleur;
  const i = m.demiCoup;
  const coup = revue.detail[i];
  const r = commenter({
    coup, coupPrecedentMemeCamp: revue.detail[i - 2], demiCoup: i, categorie: m.categorie,
    evalAvant: m.evalAvant, evalApres: m.evalApres, meilleurUci: m.meilleurUci, pvAvant: m.pvAvant, pvApres: m.pvApres,
    joueur: c.etat.couleurJoueur, nomAdversaire: c.profil.nom,
  }, textes);
  const duJoueur = coup.couleur === c.etat.couleurJoueur;
  // Coup du joueur : position avant le coup, flèche du coup joué et du meilleur coup.
  // Coup de l'adversaire : position après le coup, flèche de la bonne réponse.
  const fen = duJoueur ? coup.fenAvant : coup.fenApres;
  const fleches = [];
  if (duJoueur) fleches.push({ de: coup.de, vers: coup.vers, couleur: '#d4711a' });
  if (r.fleche) fleches.push({ ...r.fleche, couleur: '#2f9e6e' });
  revue.vue.afficher({ plateau: new Partie({ fen }).plateau(), dernier: duJoueur ? null : { de: coup.de, vers: coup.vers }, fleches }, { animer: false });
  const el = $('#revue-commentaire');
  el.innerHTML = '';
  const titre = document.createElement('p');
  const cat = nomCategorie(m.categorie);
  titre.append(symbole(m.categorie), document.createTextNode(` ${Math.floor(i / 2) + 1}${coup.couleur === 'w' ? '.' : '...'} ${sanVersFrancais(coup.san)} : ${cat.nom}`));
  el.append(titre);
  for (const ligne of r.lignes) {
    const p = document.createElement('p');
    p.textContent = ligne;
    el.append(p);
  }
}

// ——— Test à l'aveugle : réponse après la partie ———
function majDevinette(c, terminee) {
  const aveugle = c.etat.mode === 'aveugle';
  const repondu = !!lireTests(stockage).devinettes[c.etat.id];
  $('#devinette').hidden = !(aveugle && terminee && !repondu);
  $('#revoir').hidden = aveugle; // la revue nomme l'adversaire
  $('#nouvelle').textContent = aveugle ? 'Retour aux tests' : 'Nouvelle partie';
  $('#nouvelle').disabled = aveugle && terminee && !repondu;
  if (!aveugle || !terminee || repondu) return;
  const z = $('#devinette-choix');
  z.innerHTML = '';
  for (const id of ADVERSAIRES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = profils[id].nom;
    b.onclick = () => { noterDevinette(stockage, c.etat.id, id); $('#fin-texte').textContent += ' Réponse enregistrée.'; majDevinette(c, true); };
    z.append(b);
  }
}

// ——— Écran « Tests » (contrat 2.8.3) ———
async function afficherTests() {
  const journal = stockage.lire(CLE_JOURNAL) || [];
  const tests = lireTests(stockage);
  const m = mesures(journal, tests);
  const banc = stockage.lire(CLE_RAPPORT_BANC);
  const mod = await fourchette.moduleEnCours();
  const ordre = ordreAveugle(stockage);
  const libresFaites = ADVERSAIRES.every((a) => m.libres[a].jouees >= PARTIES_LIBRES);
  const etapes = [
    {
      titre: 'Banc d\'essai', duree: '10 min',
      detail: 'Mesure la vitesse du jeu sur le téléphone (A-01 à A-04). Branche le téléphone, ferme les autres applications, garde l\'écran allumé. Si une mesure bloque plus de 5 minutes, reviens ici : ce qui a été mesuré est gardé.',
      statut: banc ? `Dernier passage : ${new Date(banc.date).toLocaleString('fr-FR')} (${banc.statut})` : 'Pas encore fait', fait: banc && banc.statut === 'terminé',
      bouton: 'Ouvrir le banc d\'essai', action: () => { location.href = 'banc.html'; },
    },
    {
      titre: 'Test à l\'aveugle', duree: '6 parties, environ 1 h',
      detail: 'Tu joues 6 parties contre un adversaire caché (2 fois chacun, dans un ordre tiré au hasard). Après chaque partie, dis contre qui tu penses avoir joué. Fais ce test AVANT la série libre.',
      statut: `${m.aveugle.devinees} sur 6 terminées`, fait: m.aveugle.devinees >= 6,
      bouton: m.aveugle.devinees < 6 ? `Jouer la partie ${m.aveugle.devinees + 1} sur 6` : null,
      action: () => commencerPartie({ aveugle: ordre[m.aveugle.devinees] }),
    },
    {
      titre: 'Série libre', duree: '15 parties, environ 2 h 30 (en plusieurs fois)',
      detail: `Au moins ${PARTIES_LIBRES} parties contre chaque adversaire, depuis l'accueil. Une fois dans la série, joue ${SERIE_A17} parties d'affilée sans fermer ni recharger la page (test de stabilité A-17).`,
      statut: ADVERSAIRES.map((a) => `${profils[a].nom} ${Math.min(m.libres[a].jouees, PARTIES_LIBRES)}/${PARTIES_LIBRES}`).join(' · ') + ` — série sans rechargement : ${m.a17.serie}/${SERIE_A17}`,
      fait: libresFaites && m.a17.serie >= SERIE_A17,
      bouton: 'Choisir un adversaire', action: () => afficherAccueil(),
    },
    {
      titre: 'Module « La fourchette »', duree: 'environ 30 min, d\'une traite si possible',
      detail: 'Les 5 étapes dans l\'ordre. Si une position te semble fausse, touche « Signaler une erreur ».',
      statut: !mod ? 'Pas commencé' : mod.etape === 'termine' ? 'Terminé' : `En cours : ${NOMS_ETAPES[mod.etape]}`, fait: !!mod && mod.etape === 'termine',
      bouton: mod && mod.etape === 'termine' ? null : 'Ouvrir le module', action: () => fourchette.ouvrir(),
    },
    {
      titre: 'Questionnaire', duree: '2 min',
      detail: 'Réponds aux 6 questions ci-dessous (1 = pas du tout, 5 = tout à fait), à la fin de tous les tests.',
      statut: `${QUESTIONS.filter((q) => tests.questionnaire[q.id] != null).length} sur ${QUESTIONS.length} réponses`,
      fait: QUESTIONS.every((q) => tests.questionnaire[q.id] != null),
    },
    {
      titre: 'Envoyer les résultats', duree: '1 min',
      detail: 'Touche « Copier le journal » (en bas) et colle le texte dans la conversation. Tous les résultats y sont : banc d\'essai, parties, test à l\'aveugle, module, questionnaire.',
      statut: '', fait: false,
    },
  ];
  const ol = $('#t-etapes');
  ol.innerHTML = '';
  for (const e of etapes) {
    const li = document.createElement('li');
    if (e.fait) li.className = 'fait';
    li.innerHTML = '<h3></h3><p class="doux"></p><p></p><p class="statut"></p>';
    li.children[0].textContent = e.titre;
    li.children[1].textContent = `Durée : ${e.duree}`;
    li.children[2].textContent = e.detail;
    li.children[3].textContent = e.fait ? `✓ ${e.statut || 'Fait'}` : e.statut;
    if (e.bouton) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'principal';
      b.textContent = e.bouton;
      b.onclick = e.action;
      li.append(b);
    }
    ol.append(li);
  }
  const q = $('#t-questionnaire');
  q.innerHTML = '<h3>Questionnaire</h3>';
  for (const x of QUESTIONS) {
    const p = document.createElement('p');
    p.textContent = x.texte;
    const notes = document.createElement('div');
    notes.className = 'note';
    notes.setAttribute('role', 'group');
    notes.setAttribute('aria-label', x.texte);
    for (let n = 1; n <= 5; n++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = String(n);
      b.setAttribute('aria-pressed', String(tests.questionnaire[x.id] === n));
      b.onclick = () => { noterQuestion(stockage, x.id, n); afficherTests(); };
      notes.append(b);
    }
    q.append(p, notes);
  }
  $('#t-message').textContent = '';
  if ($('#ecran-tests').hidden) montrer('ecran-tests');
}

// ——— Journal ———
async function copierJournal() {
  const journal = stockage.lire(CLE_JOURNAL) || [];
  const tests = lireTests(stockage);
  const m = mesures(journal, tests);
  const banc = stockage.lire(CLE_RAPPORT_BANC);
  const archives = (await fourchette.modulesArchives()).map((x) => `${moduleEnTexte(x)} (module recommencé ensuite)`);
  const texte = [
    testsEnTexte(m, profils),
    banc ? `=== Banc d'essai (${new Date(banc.date).toLocaleString('fr-FR')}, ${banc.statut}) ===\n${banc.texte}` : '=== Banc d\'essai : pas encore fait ===',
    moduleEnTexte(await fourchette.moduleEnCours()), ...archives,
    journalEnTexte(journal, profils, { masquerAveugle: m.aveugle.devinees < 6, devinettes: tests.devinettes }),
  ].join('\n\n');
  const ok = await copierTexte(texte);
  const cible = $('#ecran-tests').hidden ? $('#message-accueil') : $('#t-message');
  cible.textContent = ok
    ? 'Journal copié. Collez-le dans la conversation.'
    : 'Copie automatique refusée : sélectionnez le texte ci-dessous et copiez-le.';
  if (!ok) {
    const zone = document.createElement('textarea');
    zone.value = texte;
    zone.rows = 8;
    zone.style.width = '100%';
    cible.append(zone);
    zone.select();
  }
}

// ——— Démarrage ———
async function demarrer() {
  try {
    [config, textes] = await Promise.all([lireJson('configuration.json'), lireJson('pedagogie/commentaires.json')]);
    profils = Object.fromEntries(await Promise.all(config.adversaires.map(async (id) => [id, await lireJson(`adversaires/${id}.json`)])));
    client = new ClientAdversaires();
  } catch (e) {
    $('#chargement').textContent = `Le jeu n'a pas pu démarrer : ${e.message}`;
    return;
  }
  fourchette = creerEcranFourchette({
    stockage, client, profils, lireJson, obtenirMoteur, montrer, choisirPromotion, accueil: () => afficherAccueil(), complementJournal,
  });
  $('#ouvrir-fourchette').onclick = () => fourchette.ouvrir().catch((e) => { $('#message-accueil').textContent = `Module indisponible : ${e.message}`; });
  $('#recommencer-fourchette').onclick = async () => {
    if (await confirmer('Recommencer le module « La fourchette » depuis le début ? Tes résultats actuels restent dans le journal.')) fourchette.ouvrir({ recommencer: true });
  };
  $('#jouer').onclick = () => commencerPartie();
  $('#ouvrir-tests').onclick = () => afficherTests();
  $('#t-retour').onclick = () => afficherAccueil();
  $('#t-copier').onclick = copierJournal;
  $('#copier-journal').onclick = copierJournal;
  $('#retourner').onclick = () => { echiquierPartie.vue.retourner(); dessinerPartie({ animer: false }); };
  $('#abandon').onclick = async () => { if (await confirmer('Abandonner la partie ?')) controleur.abandonner(); };
  $('#nulle').onclick = async () => {
    $('#nulle').disabled = true;
    const ok = await controleur.proposerNulle();
    dessinerPartie({ animer: false });
    if (!ok) $('#partie-etat').textContent = `${controleur.profil.nom} refuse la nulle. À toi de jouer.`;
  };
  $('#revoir').onclick = () => ouvrirRevue();
  $('#nouvelle').onclick = () => {
    const aveugle = controleur && controleur.etat.mode === 'aveugle';
    controleur = null;
    if (aveugle) afficherTests(); else afficherAccueil();
  };
  $('#revue-arreter').onclick = arreterRevue;
  $('#revue-retour').onclick = () => { arreterRevue(); controleur = null; afficherAccueil(); };
  if (!stockage.persistant) $('#message-accueil').textContent = 'Attention : ce navigateur ne permet pas de sauvegarder la partie.';

  // F-05 : une partie interrompue reprend à l'ouverture.
  controleur = await ControleurPartie.reprendre({ stockage, client, profils, evaluer: evaluerNulle, complementJournal });
  if (controleur) ouvrirPartie(); else afficherAccueil();
}

demarrer();
