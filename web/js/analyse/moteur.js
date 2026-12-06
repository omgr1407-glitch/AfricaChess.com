// Couche « analyse » : pilotage d'un moteur UCI (Stockfish) par une file
// d'attente avec priorités et annulation.
//
// Le moteur tourne ailleurs que sur le fil principal : dans un Web Worker
// (navigateur) ou dans le module Node (harnais). Ce fichier ne connaît que
// un « transport » : { envoyer(ligne), surLigne(rappel), fermer() }.
//
// Règle du contrat (2.11, point 8) : toute analyse est limitée par un nombre
// de nœuds ou par un temps, jamais par une profondeur faible.

export const PRIORITE = Object.freeze({
  COUP_ADVERSAIRE: 0, // le joueur attend : passe avant tout
  REVUE: 1,           // revue après la partie
  FOND: 2,            // tâches sans urgence (banc d'essai, préchargement)
});

export class AnalyseAnnulee extends Error {
  constructor() {
    super('Analyse annulée');
    this.name = 'AnalyseAnnulee';
  }
}

/**
 * Analyse une ligne « info » UCI. Renvoie null si elle ne contient pas de score exploitable.
 * Un score qui n'est qu'une borne (lowerbound / upperbound) est gardé, marqué `borne: true` :
 * quand la recherche s'arrête sur sa limite de nœuds, la dernière sortie du moteur peut en
 * contenir une ; l'ignorer laisserait dans sa case MultiPV une ligne d'une itération plus ancienne.
 */
const COUP_UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export function lireInfo(ligne) {
  if (!ligne.startsWith('info ') || !ligne.includes(' pv ') || !ligne.includes(' score ')) return null;
  const mots = ligne.split(' ');
  const info = { multipv: 1, profondeur: 0, score: null, noeuds: 0, nps: 0, tempsMs: 0, pv: [], borne: false };
  for (let i = 1; i < mots.length; i++) {
    switch (mots[i]) {
      case 'depth': info.profondeur = Number(mots[++i]); break;
      case 'multipv': info.multipv = Number(mots[++i]); break;
      case 'nodes': info.noeuds = Number(mots[++i]); break;
      case 'nps': info.nps = Number(mots[++i]); break;
      case 'time': info.tempsMs = Number(mots[++i]); break;
      case 'score': {
        const type = mots[++i];
        const val = Number(mots[++i]);
        info.score = type === 'mate' ? { mat: val } : { cp: val };
        break;
      }
      case 'lowerbound': case 'upperbound': info.borne = true; break;
      case 'pv': // Stockfish.js ajoute parfois « bmc <x> » après la suite : on ne garde que les coups.
        while (i + 1 < mots.length && COUP_UCI.test(mots[i + 1])) info.pv.push(mots[++i]);
        break;
      default: break;
    }
  }
  return info.score ? info : null;
}

/**
 * Convertit un score UCI (point de vue du camp au trait) en pions,
 * point de vue des Blancs. Un mat vaut ±(100 − distance) pions.
 */
export function scoreEnPions(score, trait) {
  let v = score.mat !== undefined
    ? (score.mat > 0 ? 100 - score.mat : -100 - score.mat)
    : score.cp / 100;
  if (score.mat === 0) v = -100; // le camp au trait est mat
  return trait === 'w' ? v : -v;
}

export class MoteurUCI {
  /**
   * @param {{ envoyer(l: string): void, surLigne(cb: (l: string) => void): void, fermer?(): void }} transport
   * @param {{ hashMo?: number, nom?: string }} [options]
   */
  constructor(transport, { hashMo = 16, nom = 'moteur' } = {}) {
    this._t = transport;
    this.nom = nom;
    this._hashMo = hashMo;
    this._file = [];
    this._encours = null;
    this._attente = null; // { motif: RegExp, resoudre }
    this._prochainId = 1;
    this.identite = null;
    this._t.surLigne((l) => this._recevoir(l));
    this._pret = this._initialiser();
  }

  /** Promesse résolue quand le moteur est prêt. */
  pret() { return this._pret; }

  async _initialiser() {
    await this._commande('uci', /^uciok/);
    this._t.envoyer(`setoption name Hash value ${this._hashMo}`);
    // Pas de « setoption name Threads » : le build Stockfish.js 10 est mono-thread
    // (Threads fixé à 1) et cette commande le bloque indéfiniment.
    await this._commande('isready', /^readyok/);
  }

  _commande(texte, motif) {
    return new Promise((resoudre) => {
      this._attente = { motif, resoudre };
      this._t.envoyer(texte);
    });
  }

  _recevoir(ligne) {
    if (typeof ligne !== 'string') return;
    if (ligne.startsWith('id name ')) this.identite = ligne.slice(8);
    if (this._attente && this._attente.motif.test(ligne)) {
      const a = this._attente;
      this._attente = null;
      a.resoudre(ligne);
      return;
    }
    const tache = this._encours;
    if (!tache) return;
    if (ligne.startsWith('info ')) {
      const info = lireInfo(ligne);
      if (info) {
        // Une recherche coupée par sa limite de nœuds peut finir sur une suite tronquée :
        // on garde alors la suite plus longue de l'itération précédente si elle la prolonge
        // (ou si la nouvelle suite ne contient que le premier coup).
        const avant = tache.lignes.get(info.multipv);
        if (avant && avant.pv.length > info.pv.length && avant.pv[0] === info.pv[0]
          && (info.pv.length < 2 || info.pv.every((c, k) => avant.pv[k] === c))) info.pv = avant.pv;
        tache.lignes.set(info.multipv, info);
        tache.derniereInfo = info;
        if (tache.surProgres) tache.surProgres(info);
      }
    } else if (ligne.startsWith('bestmove')) {
      this._terminer(tache, ligne.split(' ')[1]);
    }
  }

  /**
   * Demande une analyse.
   * @param {object} demande
   * @param {string} demande.fen position (ou position de départ si coups est fourni)
   * @param {string[]} [demande.coups] coups UCI joués depuis fen
   * @param {number} [demande.noeuds] limite en nœuds
   * @param {number} [demande.tempsMs] limite en temps
   * @param {number} [demande.multipv=1]
   * @param {number} [demande.priorite=PRIORITE.FOND]
   * @param {string[]} [demande.coupsCherches] limiter la recherche à ces coups UCI (searchmoves)
   * @param {(info) => void} [demande.surProgres]
   * @returns {{ id: number, promesse: Promise<object>, annuler: () => void }}
   */
  analyser({ fen, coups = [], noeuds, tempsMs, multipv = 1, priorite = PRIORITE.FOND, surProgres, coupsCherches = [] } = {}) {
    if (!noeuds && !tempsMs) throw new Error('Une analyse doit être limitée par nœuds ou par temps.');
    const tache = {
      id: this._prochainId++, fen, coups, noeuds, tempsMs, multipv, priorite, surProgres, coupsCherches,
      lignes: new Map(), derniereInfo: null, etat: 'en-attente',
    };
    tache.promesse = new Promise((resoudre, rejeter) => { tache.resoudre = resoudre; tache.rejeter = rejeter; });
    // Une annulation que l'appelant n'écoute pas ne doit pas devenir une erreur non gérée.
    tache.promesse.catch(() => {});
    this._file.push(tache);
    // Ordre : priorité, puis ordre d'arrivée.
    this._file.sort((a, b) => a.priorite - b.priorite || a.id - b.id);
    // Une tâche plus urgente interrompt une tâche moins urgente (qui sera relancée).
    if (this._encours && this._encours.priorite > priorite && this._encours.etat === 'en-cours') {
      this._encours.relancer = true;
      this._t.envoyer('stop');
    }
    this._pret.then(() => this._suivante());
    return { id: tache.id, promesse: tache.promesse, annuler: () => this.annuler(tache.id) };
  }

  /** Annule une tâche (en attente ou en cours). */
  annuler(id) {
    const i = this._file.findIndex((t) => t.id === id);
    if (i >= 0) {
      const [t] = this._file.splice(i, 1);
      t.etat = 'annulee';
      t.rejeter(new AnalyseAnnulee());
      return;
    }
    if (this._encours && this._encours.id === id && this._encours.etat === 'en-cours') {
      this._encours.annulee = true;
      this._t.envoyer('stop');
    }
  }

  /** Annule tout ce qui est en attente ou en cours. */
  toutAnnuler() {
    for (const t of this._file.splice(0)) { t.etat = 'annulee'; t.rejeter(new AnalyseAnnulee()); }
    if (this._encours) { this._encours.annulee = true; this._t.envoyer('stop'); }
  }

  _suivante() {
    if (this._encours || this._attente || !this._file.length) return;
    const t = this._file.shift();
    this._encours = t;
    t.etat = 'en-cours';
    t.lignes = new Map();
    t.debut = maintenant();
    this._t.envoyer(`setoption name MultiPV value ${t.multipv}`);
    const pos = t.fen === 'startpos' ? 'position startpos' : `position fen ${t.fen}`;
    this._t.envoyer(t.coups.length ? `${pos} moves ${t.coups.join(' ')}` : pos);
    const limites = [];
    if (t.noeuds) limites.push(`nodes ${t.noeuds}`);
    if (t.tempsMs) limites.push(`movetime ${t.tempsMs}`);
    if (t.coupsCherches.length) limites.push(`searchmoves ${t.coupsCherches.join(' ')}`);
    this._t.envoyer(`go ${limites.join(' ')}`);
  }

  _terminer(t, meilleur) {
    this._encours = null;
    const dureeMs = maintenant() - t.debut;
    if (t.annulee) {
      t.etat = 'annulee';
      t.rejeter(new AnalyseAnnulee());
    } else if (t.relancer) {
      // Interrompue par une tâche plus urgente : remise dans la file.
      t.relancer = false;
      t.etat = 'en-attente';
      this._file.push(t);
      this._file.sort((a, b) => a.priorite - b.priorite || a.id - b.id);
    } else {
      t.etat = 'terminee';
      const lignes = [...t.lignes.values()].sort((a, b) => a.multipv - b.multipv);
      const d = t.derniereInfo || {};
      t.resoudre({
        meilleur: meilleur && meilleur !== '(none)' ? meilleur : null,
        lignes,
        profondeur: d.profondeur || 0,
        noeuds: d.noeuds || 0,
        nps: d.nps || 0,
        dureeMs,
      });
    }
    this._suivante();
  }

  /** Vide la table de hachage (nouvelle partie). */
  async nouvellePartie() {
    await this._pret;
    this._t.envoyer('ucinewgame');
    await this._commande('isready', /^readyok/);
  }

  fermer() {
    this.toutAnnuler();
    if (this._t.fermer) this._t.fermer();
  }
}

function maintenant() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
