// Écran du module Fourchette (couche « interface »). Toute la logique (ordre des étapes,
// scores, durées, sauvegarde) est dans pedagogie/module-fourchette.js ; ici, seulement
// l'affichage et les gestes. La détection en partie passe par Stockfish dans un Worker.

import { Partie } from '../regles/regles.js';
import { sanVersFrancais, nomPiece } from '../regles/notation.js';
import { PRIORITE } from '../analyse/moteur.js';
import { ModuleFourchette, NOMS_ETAPES, ETAPES, CLE_MODULE } from '../pedagogie/module-fourchette.js';
import { ciblesFourchette, detecterEnPartie } from '../pedagogie/fourchette.js';
import { suiteEnFrancais } from '../pedagogie/commentaires.js';
import { Echiquier } from './echiquier.js';
import { ControleurPartie } from './controleur-partie.js';

export const CLE_PARTIE_MODULE = 'africachess.fourchette-partie';
export const CLE_ARCHIVES = 'africachess.fourchette-archives'; // modules recommencés : gardés pour le journal
const NOEUDS_DETECTION = 50000;
const VERT = '#2f9e6e';
const ROUGE = '#c8321f';
const ORANGE = '#d4711a';
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);

/**
 * @param {object} ctx { stockage, client, profils, lireJson, obtenirMoteur, montrer, confirmer, accueil }
 */
export function creerEcranFourchette(ctx) {
  let donnees = null;
  let m = null; // ModuleFourchette
  let vue = null;
  const plateau = { partie: null, selection: null, cibles: new Map(), actif: false, surCoup: null, fleches: [], dernier: null };
  let controleur = null; // partie de l'étape « Appliquer »
  let detections = [];

  async function charger() {
    if (donnees) return donnees;
    const [puzzles, lecon, reconnaissance, application] = await Promise.all(
      ['puzzles', 'lecon', 'reconnaissance', 'application'].map((n) => ctx.lireJson(`pedagogie/fourchette/${n}.json`)),
    );
    donnees = { puzzles, lecon, reconnaissance, application };
    return donnees;
  }

  /** Module en cours, pour l'accueil (null si aucun). */
  async function moduleEnCours() {
    if (!ctx.stockage.lire(CLE_MODULE)) return null;
    await charger();
    return ModuleFourchette.reprendre(donnees, ctx.stockage);
  }

  async function ouvrir({ recommencer = false } = {}) {
    await charger();
    if (recommencer) {
      const ancien = ctx.stockage.lire(CLE_MODULE);
      if (ancien) ctx.stockage.ecrire(CLE_ARCHIVES, [...(ctx.stockage.lire(CLE_ARCHIVES) || []), { ...ancien, chrono: { depuis: null } }]);
    }
    m = recommencer ? null : ModuleFourchette.reprendre(donnees, ctx.stockage);
    if (!m) m = ModuleFourchette.nouveau(donnees, ctx.stockage);
    if (recommencer) ctx.stockage.effacer(CLE_PARTIE_MODULE);
    if (!vue) vue = new Echiquier($('#echiquier-fourchette'), { surCase: toucher });
    ctx.montrer('ecran-fourchette');
    afficherEtape();
  }

  // ——— Échiquier commun à toutes les étapes ———
  function poser(fen, { orientation, actif = false, surCoup = null, fleches = [], dernier = null, animer = false } = {}) {
    plateau.partie = new Partie({ fen });
    plateau.selection = null;
    plateau.cibles = new Map();
    plateau.actif = actif;
    plateau.surCoup = surCoup;
    plateau.fleches = fleches;
    plateau.dernier = dernier;
    if (orientation) vue.retourner(orientation === 'b');
    dessiner({ animer });
  }
  function dessiner({ animer = false } = {}) {
    const p = plateau.partie;
    vue.afficher({
      plateau: p.plateau(), selection: plateau.selection, cibles: new Set(plateau.cibles.keys()),
      dernier: plateau.dernier, echec: p.enEchec() ? p.caseRoi(p.trait()) : null, fleches: plateau.fleches,
    }, { animer });
  }
  /** Joue un coup sur l'échiquier affiché (animation), renvoie le coup détaillé. */
  function jouerSurPlateau(uci, { fleches = [] } = {}) {
    const j = plateau.partie.jouer(uci);
    plateau.dernier = { de: j.de, vers: j.vers };
    plateau.fleches = fleches;
    plateau.selection = null;
    plateau.cibles = new Map();
    dessiner({ animer: true });
    return j;
  }
  async function toucher(nom) {
    if (controleur) return toucherPartie(nom);
    if (!plateau.actif) return;
    const p = plateau.partie;
    const coups = plateau.cibles.get(nom);
    if (coups) {
      let coup = coups[0];
      if (coups.length > 1) {
        const piece = await ctx.choisirPromotion(p.trait());
        if (!piece) return;
        coup = coups.find((c) => c.promotion === piece);
      }
      plateau.actif = false;
      const fenAvant = p.fen();
      const j = jouerSurPlateau(coup.uci);
      plateau.surCoup && plateau.surCoup(coup.uci, j, fenAvant);
      return;
    }
    const piece = p.piece(nom);
    if (piece && piece.couleur === p.trait() && plateau.selection !== nom) {
      plateau.selection = nom;
      plateau.cibles = new Map();
      for (const c of p.coupsLegaux(nom)) {
        if (!plateau.cibles.has(c.vers)) plateau.cibles.set(c.vers, []);
        plateau.cibles.get(c.vers).push(c);
      }
    } else {
      plateau.selection = null;
      plateau.cibles = new Map();
    }
    dessiner();
  }

  // ——— Zone de texte et boutons ———
  function entete(detail) {
    const n = ETAPES.indexOf(m.etape) + 1;
    $('#f-progres').textContent = m.etape === 'termine' ? 'Module terminé' : `Étape ${n} sur 5 : ${NOMS_ETAPES[m.etape]}${detail ? ` — ${detail}` : ''}`;
  }
  function consigne(t) { $('#f-consigne').textContent = t; }
  function texte(lignes = [], classe = '') {
    const el = $('#f-texte');
    el.innerHTML = '';
    el.className = `commentaire ${classe}`;
    el.hidden = !lignes.length;
    for (const l of lignes) {
      const p = document.createElement('p');
      p.textContent = l;
      el.append(p);
    }
  }
  function choix(liste = []) {
    const el = $('#f-choix');
    el.innerHTML = '';
    el.hidden = !liste.length;
    for (const { libelle, action, principal } of liste) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = libelle;
      if (principal) b.className = 'principal';
      b.onclick = action;
      el.append(b);
    }
  }
  function suivant(libelle, action) {
    const b = $('#f-suivant');
    b.hidden = !libelle;
    b.textContent = libelle || '';
    b.onclick = action;
    if (libelle) b.focus({ preventScroll: true });
  }
  const sanDe = (fen, uci) => { try { return new Partie({ fen }).jouer(uci).san; } catch { return uci; } };
  const fr = (fen, uci) => sanVersFrancais(sanDe(fen, uci));
  /** Flèches de la pièce qui fourche vers ses cibles. */
  function flechesFourchette(fen, uci, couleur = VERT) {
    const c = ciblesFourchette(fen, uci);
    if (!c) return [];
    return [{ de: uci.slice(0, 2), vers: uci.slice(2, 4), couleur: ORANGE },
      ...c.cibles.filter((x) => x.compte).map((x) => ({ de: c.case, vers: x.case, couleur }))];
  }
  function descriptionFourchette(fen, uci) {
    const c = ciblesFourchette(fen, uci);
    if (!c) return '';
    const cibles = c.cibles.filter((x) => x.compte).map((x) => `${x.piece === 'k' ? 'le roi' : `${['r', 'q'].includes(x.piece) ? 'la' : 'le'} ${nomPiece(x.piece)}`} en ${x.case}`);
    return `${fr(fen, uci)} attaque ${cibles.slice(0, -1).join(', ')} et ${cibles.at(-1)}.`;
  }

  // ——— Aiguillage ———
  function afficherEtape() {
    $('#echiquier-fourchette').hidden = m.etape === 'termine';
    $('#f-tour').textContent = '';
    texte();
    choix();
    suivant(null);
    $('#f-etat').textContent = '';
    switch (m.etape) {
      case 'testAvant': case 'testApres': return afficherPuzzle();
      case 'lecon': return m.etapeLecon() ? afficherLecon() : afficherQuestion();
      case 'reconnaissance': return afficherReconnaissance();
      case 'application': return afficherApplication();
      default: return afficherFin();
    }
  }

  // ——— Tests avant / après ———
  async function afficherPuzzle() {
    const p = m.puzzleCourant();
    entete(`puzzle ${p.numero} sur ${p.total}`);
    consigne(m.etape === 'testAvant'
      ? 'Trouve le meilleur coup. Aucune aide : ce test mesure ton point de départ.'
      : 'Trouve le meilleur coup. Compare avec ton test du début !');
    // Position avant le coup de l'adversaire, puis ce coup ; au milieu d'un puzzle repris, on rejoue la solution.
    const solveur = p.fen.split(' ')[1] === 'w' ? 'b' : 'w';
    poser(p.fen, { orientation: solveur });
    await attendre(500);
    jouerSurPlateau(p.coups[0]);
    for (let k = 1; k < p.pas; k++) jouerSurPlateau(p.coups[k]);
    $('#f-etat').textContent = `Les ${solveur === 'w' ? 'Blancs' : 'Noirs'} jouent.`;
    plateau.actif = true;
    plateau.surCoup = async (uci) => {
      const mat = plateau.partie.etatFin().raison === 'mat';
      const r = m.jouerPuzzle(uci, { mat });
      if (r.resultat === 'continue') {
        await attendre(450);
        jouerSurPlateau(r.reponse);
        plateau.actif = true;
        return;
      }
      $('#f-etat').textContent = '';
      if (r.resultat === 'reussi') texte(['Réussi !'], 'juste');
      else {
        plateau.partie.annulerInterne();
        plateau.fleches = [{ de: r.attendu.slice(0, 2), vers: r.attendu.slice(2, 4), couleur: VERT }];
        plateau.dernier = null;
        dessiner();
        texte([`Raté. Le bon coup était ${fr(plateau.partie.fen(), r.attendu)}.`], 'faux');
      }
      suivant(m.etape === 'lecon' ? 'Passer à la leçon' : m.etape === 'termine' ? 'Voir le résultat' : 'Puzzle suivant', afficherEtape);
    };
  }

  // ——— Leçon ———
  function afficherLecon() {
    const e = m.etapeLecon();
    entete(`leçon ${e.numero} sur ${e.total}`);
    consigne(e.titre);
    poser(e.fen, { orientation: e.fen.split(' ')[1] === 'w' ? 'w' : 'b' });
    texte([e.avant]);
    suivant('Montrer le coup', () => {
      jouerSurPlateau(e.coup, { fleches: flechesFourchette(e.fen, e.coup) });
      texte([e.avant, e.apres]);
      suivant(e.numero < e.total ? 'Suivant' : 'Aux questions', () => { m.leconSuivante(); afficherEtape(); });
    });
  }
  function afficherQuestion() {
    const q = m.questionCourante();
    entete(`question ${q.numero} sur ${q.total}`);
    consigne(q.question);
    poser(q.fen, { orientation: 'w' });
    const repondre = (uci) => {
      const r = m.repondreQuestion(uci);
      if (r.correct) {
        choix();
        plateau.fleches = q.numero === 1 ? flechesFourchette(q.fen, uci) : [{ de: uci.slice(0, 2), vers: uci.slice(2, 4), couleur: VERT }];
        dessiner();
        texte(['Exact !', r.explication], 'juste');
        suivant(m.etape === 'lecon' ? 'Question suivante' : 'Passer à « Reconnaître »', afficherEtape);
      } else {
        texte(['Pas tout à fait. Regarde encore et choisis un autre coup.'], 'faux');
      }
    };
    choix(q.choix.map((u) => ({ libelle: fr(q.fen, u), action: () => repondre(u) })));
  }

  // ——— Reconnaître ———
  function afficherReconnaissance() {
    const p = m.positionCourante();
    entete(`position ${p.numero} sur ${p.total}`);
    const camp = p.fen.split(' ')[1] === 'w' ? 'Blancs' : 'Noirs';
    consigne(`Les ${camp} jouent. Joue la fourchette gagnante… ou réponds « Pas de fourchette ici » s'il n'y en a pas.`);
    poser(p.fen, { orientation: p.fen.split(' ')[1] });
    const corriger = (uci) => {
      choix();
      const r = m.repondreReconnaissance(uci);
      if (uci) plateau.partie.annulerInterne();
      plateau.dernier = null;
      const lignes = [r.correct ? 'Juste !' : 'Faux.'];
      if (p.type === 'fourchette') {
        plateau.fleches = flechesFourchette(p.fen, p.solution);
        lignes.push(`La fourchette gagnante : ${descriptionFourchette(p.fen, p.solution)}`);
      } else {
        plateau.fleches = flechesFourchette(p.fen, p.apparente, ROUGE);
        const f = p.fourchettes.find((x) => x.uci === p.apparente);
        lignes.push(`Pas de fourchette gagnante ici. ${descriptionFourchette(p.fen, p.apparente)} Mais elle perd : ${suiteEnFrancais(p.fen, f.pv, 6)}.`);
      }
      dessiner();
      texte(lignes, r.correct ? 'juste' : 'faux');
      suivant(m.etape === 'reconnaissance' ? 'Position suivante' : 'Passer à « Appliquer »', afficherEtape);
    };
    plateau.actif = true;
    plateau.surCoup = (uci) => corriger(uci);
    choix([{ libelle: 'Pas de fourchette ici', action: () => { plateau.actif = false; corriger(null); } }]);
  }

  // ——— Appliquer : parties courtes contre Fatou ———
  async function afficherApplication() {
    const p = m.partieCourante();
    entete(`partie ${p.numero} sur ${p.total}`);
    consigne(`${p.titre}. Tu as les Blancs, ${ctx.profils[p.adversaire].nom} les Noirs. Cherche une fourchette, et surveille les siennes. ${p.coupsMax} coups.`);
    texte([`Indice : ${p.indice}`]);
    detections = [];
    controleur = await ControleurPartie.reprendre({ stockage: ctx.stockage, client: ctx.client, profils: ctx.profils, cle: CLE_PARTIE_MODULE, complementJournal: ctx.complementJournal });
    if (!controleur) {
      controleur = ControleurPartie.nouvelle({
        profil: ctx.profils[p.adversaire], approche: 'A', couleurJoueur: p.couleurJoueur, graine: p.suivi.graine,
        client: ctx.client, stockage: ctx.stockage, mode: 'fourchette', coupsDepart: p.coups, cle: CLE_PARTIE_MODULE, complementJournal: ctx.complementJournal,
      });
    }
    controleur.surChangement = () => dessinerPartie();
    controleur.surReplique = (t) => { $('#f-etat').textContent = `${controleur.profil.nom} : « ${t} »`; };
    vue.retourner(p.couleurJoueur === 'b');
    plateau.selection = null;
    plateau.cibles = new Map();
    plateau.fleches = [];
    dessinerPartie({ animer: false });
    if (!controleur.estAuJoueur() && !controleur.estTerminee()) await tourAdversaire();
    verifierFin();
  }
  const coupsJoueur = () => controleur.etat.journal.filter((c) => c.joueur === 'humain').length;
  function dessinerPartie({ animer = true } = {}) {
    const c = controleur;
    if (!c) return;
    const p = c.partie;
    const d = p.nombreDemiCoups() ? p.historiqueDetaille().at(-1) : null;
    vue.afficher({
      plateau: p.plateau(), selection: plateau.selection, cibles: new Set(plateau.cibles.keys()),
      dernier: d ? { de: d.de, vers: d.vers } : null, echec: p.enEchec() ? p.caseRoi(p.trait()) : null, fleches: plateau.fleches,
    }, { animer });
    const reste = m.partieCourante() ? m.partieCourante().coupsMax - coupsJoueur() : 0;
    let t = '';
    if (!p.estTerminee() && reste > 0) t = c.reflexionAdversaire ? `${c.profil.nom} réfléchit…` : `À toi de jouer (${reste} coup${reste > 1 ? 's' : ''} restant${reste > 1 ? 's' : ''}).`;
    $('#f-tour').textContent = t;
  }
  async function toucherPartie(nom) {
    const c = controleur;
    if (!c.estAuJoueur() || c.reflexionAdversaire) return;
    const coups = plateau.cibles.get(nom);
    if (coups) {
      let coup = coups[0];
      if (coups.length > 1) {
        const piece = await ctx.choisirPromotion(c.etat.couleurJoueur);
        if (!piece) return;
        coup = coups.find((x) => x.promotion === piece);
      }
      plateau.selection = null;
      plateau.cibles = new Map();
      plateau.fleches = [];
      const fenAvant = c.partie.fen();
      const j = c.jouerJoueur(coup.uci);
      detections.push(detecter(fenAvant, j));
      if (!c.estTerminee() && coupsJoueur() < m.partieCourante().coupsMax) await tourAdversaire();
      verifierFin();
      return;
    }
    const piece = c.partie.piece(nom);
    if (piece && piece.couleur === c.etat.couleurJoueur && plateau.selection !== nom) {
      plateau.selection = nom;
      plateau.cibles = new Map();
      for (const x of c.partie.coupsLegaux(nom)) {
        if (!plateau.cibles.has(x.vers)) plateau.cibles.set(x.vers, []);
        plateau.cibles.get(x.vers).push(x);
      }
    } else {
      plateau.selection = null;
      plateau.cibles = new Map();
    }
    dessinerPartie({ animer: false });
  }
  async function tourAdversaire() {
    await controleur.tourAdversaire();
  }
  /** Détection automatique (Stockfish, en arrière-plan) après chaque coup du joueur. */
  async function detecter(fenAvant, j) {
    try {
      const moteur = await ctx.obtenirMoteur();
      const d = await detecterEnPartie(moteur, fenAvant, j.uci, { noeuds: NOEUDS_DETECTION, priorite: PRIORITE.FOND });
      if (!m || m.etape !== 'application') return;
      m.noterDetection({ san: j.san, uci: j.uci, jouee: d.jouee, evitee: d.evitee, menaces: d.menaces });
      if (d.jouee) annoncer(`Fourchette gagnante ! ${descriptionFourchette(fenAvant, j.uci)}`);
      else if (d.evitee) annoncer(`Bien vu : tu as évité la fourchette ${d.menaces.map((u) => sanVersFrancais(sanDe(inverser(fenAvant), u))).join(', ')} de ${controleur ? controleur.profil.nom : 'Fatou'}.`);
    } catch (e) {
      // Détection impossible (moteur indisponible) : notée comme telle, la partie continue.
      m.noterDetection({ san: j.san, uci: j.uci, jouee: false, evitee: false });
      annoncer(`Détection automatique impossible : ${e.message}`);
    }
  }
  function inverser(fen) { const c = fen.split(' '); c[1] = c[1] === 'w' ? 'b' : 'w'; c[3] = '-'; return c.join(' '); }
  function annoncer(t) {
    const el = $('#f-texte');
    el.hidden = false;
    el.className = 'commentaire juste';
    const p = document.createElement('p');
    p.textContent = t;
    el.prepend(p);
  }
  async function verifierFin() {
    const c = controleur;
    const p = m.partieCourante();
    if (!c || !p) return;
    if (!c.estTerminee() && coupsJoueur() < p.coupsMax) return;
    if (!c.estTerminee()) c.arreterExercice();
    $('#f-tour').textContent = '';
    $('#f-etat').textContent = 'Partie terminée. Vérification des derniers coups…';
    await Promise.all(detections);
    const resultat = c.partie.etatFin().resultat;
    const s = p.suivi;
    const bilan = [];
    bilan.push(s.jouees.length ? `Fourchette(s) gagnante(s) jouée(s) : ${s.jouees.map((x) => sanVersFrancais(x.san)).join(', ')}.` : 'Pas de fourchette gagnante jouée dans cette partie.');
    if (s.evitees.length) bilan.push(`Fourchette(s) de Fatou évitée(s) : ${s.evitees.length}.`);
    controleur = null;
    m.terminerPartie(resultat);
    $('#f-etat').textContent = resultat === '*' ? `Fin de la partie courte (${p.coupsMax} coups).` : `Partie terminée : ${resultat}.`;
    texte(bilan, s.jouees.length || s.evitees.length ? 'juste' : '');
    suivant(m.etape === 'application' ? 'Partie suivante' : 'Passer au test final', afficherEtape);
  }

  // ——— Fin ———
  function afficherFin() {
    entete();
    consigne('Bravo, tu as terminé le module « La fourchette » !');
    const b = m.bilan();
    const min = (ms) => `${Math.round(ms / 60000 * 10) / 10} min`.replace('.', ',');
    texte([
      `Test avant : ${b.testAvant.fourchette} sur ${b.testAvant.surFourchette}. Test après : ${b.testApres.fourchette} sur ${b.testApres.surFourchette}.`,
      `Reconnaissance : ${b.reconnaissance} sur 10. Questions : ${b.questions} sur 2.`,
      `Application : ${b.application ? 'fourchette jouée ou évitée — validé' : 'aucune fourchette jouée ni évitée'}.`,
      `Temps passé : ${min(b.total)}.`,
      'Retourne à l\'accueil et touche « Copier le journal » pour envoyer ces résultats.',
    ], 'juste');
    suivant('Retour à l\'accueil', () => { fermer(); ctx.accueil(); });
  }

  function fermer() {
    if (m) m.pause();
    controleur = null;
  }

  // Le chronomètre du module s'arrête quand la page est cachée.
  document.addEventListener('visibilitychange', () => {
    if (!m || $('#ecran-fourchette').hidden) return;
    if (document.hidden) m.pause(); else m.reprise();
  });

  function signaler() {
    const d = $('#signalement');
    $('#signalement-texte').value = '';
    $('#signalement-envoyer').onclick = () => { m.signaler($('#signalement-texte').value.trim()); d.close(); $('#f-etat').textContent = 'Merci : l\'erreur est notée dans le journal.'; };
    $('#signalement-annuler').onclick = () => d.close();
    d.showModal();
  }

  $('#f-retour').onclick = () => { fermer(); ctx.accueil(); };
  $('#f-signaler').onclick = signaler;

  /** Modules recommencés (pour le journal). */
  async function modulesArchives() {
    await charger();
    return (ctx.stockage.lire(CLE_ARCHIVES) || []).map((e) => new ModuleFourchette(e, donnees, ctx.stockage));
  }

  return { ouvrir, moduleEnCours, modulesArchives, fermer, get module() { return m; } };
}
