// Contrôleur d'une partie contre un adversaire (couche « interface », sans DOM).
// Il relie les règles (Partie), les adversaires (Worker, par un « client » injecté)
// et la sauvegarde. Testable sous Node avec un faux client et un faux stockage.
//
// Interface :
//   const c = ControleurPartie.nouvelle({ profil, approche, couleurJoueur, graine, client, stockage, evaluer })
//   const c = await ControleurPartie.reprendre({ stockage, client, profils, evaluer })   // null si rien à reprendre
//   c.jouerJoueur(coup)        → coup joué (lève une erreur si illégal) ; l'adversaire répond ensuite
//   await c.tourAdversaire()   → joue le coup de l'adversaire si c'est à lui
//   await c.proposerNulle()    → true si acceptée
//   c.abandonner()
//   c.arreterExercice()          → fin d'une partie courte du module Fourchette (résultat « * »)
//   Options : coupsDepart (coups SAN joués d'office avant la partie, hors journal),
//             cle (clé de sauvegarde, CLE_PARTIE par défaut).
//   c.surChangement = (c) => {}   c.surReplique = (texte, type) => {}
//
// Règles (contrat F-04, F-05, F-06, F-09) :
//   - aucune annulation de coup ;
//   - sauvegarde à chaque demi-coup ; une partie interrompue reprend à l'ouverture ;
//   - nulle acceptée si l'évaluation est dans [−0,3 ; +0,3] après le coup 25 ;
//   - une réplique au plus tous les 5 coups (prise d'une pièce majeure, échec subi, gaffe du joueur) ;
//   - journal : pour chaque coup de l'adversaire, sa cause simulée et son temps.

import { Partie, RAISONS_FIN } from '../regles/regles.js';
import { Hasard } from '../commun/hasard.js';

export const CLE_PARTIE = 'africachess.partie-en-cours';
export const CLE_JOURNAL = 'africachess.journal';
export const MAX_PARTIES_JOURNAL = 50;
export const DELAI_MINIMAL_MS = 400; // A-02 : un coup trop rapide paraît instantané
export const ECART_REPLIQUES = 5; // coups complets entre deux répliques
export const NULLE_APRES_COUP = 25;
export const NULLE_SEUIL = 0.3;
export const DELAI_SECOURS_MS = 15000; // sans réponse de l'adversaire, l'approche A joue à sa place

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const maintenant = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class ControleurPartie {
  constructor(etat, { partie, client, stockage, evaluer, profil, delaiMinimalMs = DELAI_MINIMAL_MS, delaiSecoursMs = DELAI_SECOURS_MS, cle = CLE_PARTIE, complementJournal = () => ({}) }) {
    this.cle = cle;
    this.complementJournal = complementJournal; // champs ajoutés à l'entrée du journal (mémoire, chargement de page)
    this.delaiMinimalMs = delaiMinimalMs;
    this.delaiSecoursMs = delaiSecoursMs;
    this.etat = etat; // données sérialisables (voir nouvelle())
    this.partie = partie;
    this.client = client;
    this.stockage = stockage;
    this.evaluer = evaluer;
    this.profil = profil;
    this.reflexionAdversaire = false;
    this.surChangement = () => {};
    this.surReplique = () => {};
    this._debutTourJoueur = maintenant();
  }

  /** Nouvelle partie. graine : texte ou nombre ; elle fixe le hasard de l'adversaire et des répliques. */
  static nouvelle({ profil, approche, couleurJoueur, graine, client, stockage, evaluer, mode = 'libre', coupsDepart = [], ...options }) {
    const partie = new Partie();
    for (const c of coupsDepart) partie.jouer(c);
    const id = `${Date.now().toString(36)}-${String(graine)}`;
    const etat = {
      version: 1,
      id,
      mode, // 'libre' ou 'aveugle' (préparé pour l'étape 7)
      date: new Date().toISOString(),
      adversaire: profil.id,
      approche,
      couleurJoueur,
      graine: String(graine),
      hasardAdversaire: new Hasard(`${graine}-adversaire`).exporter(),
      hasardRepliques: new Hasard(`${graine}-repliques`).exporter(),
      partie: { fenDepart: partie.fenDepart, coups: [], finForcee: null },
      debut: coupsDepart.length, // demi-coups joués d'office (absents du journal)
      journal: [], // un élément par demi-coup : { san, uci, couleur, dureeMs, cause?, details? }
      derniereRepliqueCoup: -Infinity,
      nullesProposees: 0,
    };
    const c = new ControleurPartie(etat, { partie, client, stockage, evaluer, profil, ...options });
    c.sauvegarder();
    return c;
  }

  /** Reprend la partie sauvegardée, si elle existe et n'est pas terminée. */
  static async reprendre({ stockage, client, profils, evaluer, cle = CLE_PARTIE, ...options }) {
    const etat = stockage.lire(cle);
    if (!etat || etat.version !== 1) return null;
    const profil = profils[etat.adversaire];
    if (!profil) return null;
    const partie = await Partie.importerProgressif(etat.partie);
    if (partie.estTerminee()) { stockage.effacer(cle); return null; }
    return new ControleurPartie(etat, { partie, client, stockage, evaluer, profil, cle, ...options });
  }

  get couleurAdversaire() { return this.etat.couleurJoueur === 'w' ? 'b' : 'w'; }
  estAuJoueur() { return !this.partie.estTerminee() && this.partie.trait() === this.etat.couleurJoueur; }
  estTerminee() { return this.partie.estTerminee(); }

  sauvegarder() {
    // Coups en UCI : rejouables sans ambiguïté.
    this.etat.partie = {
      fenDepart: this.partie.fenDepart,
      coups: this.partie.historiqueDetaille().map((c) => c.uci),
      finForcee: this.partie.estTerminee() && [RAISONS_FIN.ABANDON, RAISONS_FIN.NULLE_ACCEPTEE, RAISONS_FIN.FIN_EXERCICE].includes(this.partie.etatFin().raison)
        ? { raison: this.partie.etatFin().raison, resultat: this.partie.etatFin().resultat } : null,
    };
    if (this.partie.estTerminee()) {
      this._archiver();
      this.stockage.effacer(this.cle);
    } else {
      this.stockage.ecrire(this.cle, this.etat);
    }
  }

  /** Coup du joueur. coup : SAN, UCI ou { de, vers, promotion }. */
  jouerJoueur(coup) {
    if (!this.estAuJoueur()) throw new Error("Ce n'est pas au joueur de jouer.");
    const dureeMs = maintenant() - this._debutTourJoueur;
    const joue = this.partie.jouer(coup);
    this.etat.journal.push({ san: joue.san, uci: joue.uci, couleur: joue.couleur, dureeMs: Math.round(dureeMs), joueur: 'humain' });
    // Réplique « échec subi » : le joueur met l'adversaire en échec.
    if (this.partie.enEchec() && !this.partie.estTerminee()) this._replique('echec_subi');
    this.sauvegarder();
    this.surChangement(this);
    return joue;
  }

  /** Joue le coup de l'adversaire si c'est à lui. */
  async tourAdversaire() {
    if (this.partie.estTerminee() || this.partie.trait() !== this.couleurAdversaire || this.reflexionAdversaire) return null;
    this.reflexionAdversaire = true;
    this.surChangement(this);
    const t0 = maintenant();
    try {
      const demande = {
        fen: this.partie.fen(),
        historique: this.partie.historique(),
        profil: this.profil,
        approche: this.etat.approche,
        hasard: this.etat.hasardAdversaire,
      };
      let secours = false;
      let rep = await Promise.race([this.client.jouer(demande), attendre(this.delaiSecoursMs).then(() => null)]);
      if (!rep) {
        // Pas de réponse (moteur B bloqué, par exemple) : l'approche A joue ce coup. Noté dans le journal.
        secours = true;
        rep = await this.client.jouer({ ...demande, approche: 'A' });
      }
      const reste = this.delaiMinimalMs - (maintenant() - t0);
      if (reste > 0) await attendre(reste);
      if (this.partie.estTerminee()) return null; // abandon pendant la réflexion de l'adversaire
      const joue = this.partie.jouer(rep.decision.uci);
      this.etat.hasardAdversaire = rep.hasard;
      this.etat.journal.push({
        san: joue.san, uci: joue.uci, couleur: joue.couleur, joueur: 'adversaire',
        dureeMs: Math.round(rep.dureeMs), attenteMs: Math.round(maintenant() - t0),
        cause: rep.decision.cause, details: rep.decision.details, ...(secours ? { secours: true } : {}),
      });
      // Répliques : gaffe du joueur (pièce laissée en prise avant ce coup), puis prise d'une pièce majeure.
      if (rep.enPriseJoueur && joue.vers === rep.enPriseJoueur.case) this._replique('gaffe_joueur');
      else if (joue.prise === 'q' || joue.prise === 'r') this._replique('prise');
      this.sauvegarder();
      return joue;
    } finally {
      this.reflexionAdversaire = false;
      this._debutTourJoueur = maintenant();
      this.surChangement(this);
    }
  }

  /** Proposition de nulle : acceptée si l'évaluation est dans [−0,3 ; +0,3] après le coup 25. */
  async proposerNulle() {
    if (this.partie.estTerminee()) return false;
    this.etat.nullesProposees++;
    let accepte = false;
    if (this.partie.numeroCoup() > NULLE_APRES_COUP && this.evaluer) {
      const e = await this.evaluer(this.partie.fen());
      accepte = Math.abs(e) <= NULLE_SEUIL;
    }
    if (accepte) this.partie.terminer(RAISONS_FIN.NULLE_ACCEPTEE, '1/2-1/2');
    this.sauvegarder();
    this.surChangement(this);
    return accepte;
  }

  abandonner() {
    if (this.partie.estTerminee()) return;
    this.partie.terminer(RAISONS_FIN.ABANDON, this.etat.couleurJoueur === 'w' ? '0-1' : '1-0');
    this.sauvegarder();
    this.surChangement(this);
  }

  arreterExercice() {
    if (this.partie.estTerminee()) return;
    this.partie.terminer(RAISONS_FIN.FIN_EXERCICE, '*');
    this.sauvegarder();
    this.surChangement(this);
  }

  /** Résultat vu du joueur : 'victoire' | 'defaite' | 'nulle' | 'exercice' | null. */
  resultatJoueur() {
    const f = this.partie.etatFin();
    if (!f.terminee) return null;
    if (f.resultat === '*') return 'exercice';
    if (f.resultat === '1/2-1/2') return 'nulle';
    return (f.resultat === '1-0') === (this.etat.couleurJoueur === 'w') ? 'victoire' : 'defaite';
  }

  _replique(type) {
    const n = this.partie.numeroCoup();
    if (n - this.etat.derniereRepliqueCoup < ECART_REPLIQUES) return;
    const liste = (this.profil.repliques && this.profil.repliques[type]) || [];
    if (!liste.length) return;
    const h = Hasard.importer(this.etat.hasardRepliques);
    const texte = h.choisir(liste);
    this.etat.hasardRepliques = h.exporter();
    this.etat.derniereRepliqueCoup = n;
    this.surReplique(texte, type);
  }

  /** Entrée du journal (F-09) pour cette partie. */
  entreeJournal() {
    const f = this.partie.etatFin();
    const nomAdversaire = this.etat.mode === 'aveugle' ? 'Adversaire mystère' : this.profil.nom;
    const blancs = this.etat.couleurJoueur === 'w' ? 'Joueur' : nomAdversaire;
    const noirs = this.etat.couleurJoueur === 'w' ? nomAdversaire : 'Joueur';
    return {
      id: this.etat.id, date: this.etat.date, mode: this.etat.mode, adversaire: this.etat.adversaire, approche: this.etat.approche,
      couleurJoueur: this.etat.couleurJoueur, graine: this.etat.graine, resultat: f.resultat, raison: f.raison,
      pgn: this.partie.pgn({ Event: 'AfricaChess phase 0', White: blancs, Black: noirs, Date: this.etat.date.slice(0, 10).replace(/-/g, '.') }),
      coups: this.etat.journal, nullesProposees: this.etat.nullesProposees, debut: this.etat.debut || 0,
      ...this.complementJournal(),
    };
  }

  _archiver() {
    const journal = this.stockage.lire(CLE_JOURNAL) || [];
    if (journal.some((e) => e.id === this.etat.id)) return;
    journal.push(this.entreeJournal());
    while (journal.length > MAX_PARTIES_JOURNAL) journal.shift();
    this.stockage.ecrire(CLE_JOURNAL, journal);
  }
}

/** Stockage du navigateur (localStorage), avec repli en mémoire si l'accès est refusé. */
export function stockageNavigateur() {
  const memoire = new Map();
  const ls = (() => { try { const s = globalThis.localStorage; s.setItem('africachess.test', '1'); s.removeItem('africachess.test'); return s; } catch { return null; } })();
  return {
    persistant: !!ls,
    lire: (cle) => { try { const v = ls ? ls.getItem(cle) : memoire.get(cle); return v ? JSON.parse(v) : null; } catch { return null; } },
    ecrire: (cle, val) => { const t = JSON.stringify(val); if (ls) ls.setItem(cle, t); else memoire.set(cle, t); },
    effacer: (cle) => { if (ls) ls.removeItem(cle); else memoire.delete(cle); },
  };
}

/** Stockage en mémoire (tests). */
export function stockageMemoire() {
  const m = new Map();
  return {
    persistant: false,
    lire: (cle) => (m.has(cle) ? JSON.parse(m.get(cle)) : null),
    ecrire: (cle, val) => m.set(cle, JSON.stringify(val)),
    effacer: (cle) => m.delete(cle),
  };
}
