// Couche « règles » : façade unique sur chess.js.
// Les autres couches (adversaires, interface, pédagogie, stockage) ne parlent
// jamais directement à chess.js : elles passent par ce module.
//
// Conventions :
// - les coups sont en notation anglaise (SAN) dans les données ;
// - la notation française (R, D, T, F, C) ne sert qu'à l'affichage (voir notation.js) ;
// - les nulles (répétition, 50 coups) sont déclarées automatiquement, sans
//   réclamation du joueur (décision consignée dans docs/decisions.md).

import { Chess } from '../../vendor/chess.js';

export const POSITION_INITIALE = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const RAISONS_FIN = Object.freeze({
  MAT: 'mat',
  PAT: 'pat',
  MATERIEL: 'materiel-insuffisant',
  CINQUANTE: 'cinquante-coups',
  REPETITION: 'triple-repetition',
  ABANDON: 'abandon',
  NULLE_ACCEPTEE: 'nulle-acceptee',
  FIN_EXERCICE: 'fin-exercice', // partie courte du module Fourchette arrêtée après son nombre de coups
});

/** Convertit un coup chess.js détaillé en objet simple et sérialisable. */
function coupSimple(m) {
  return {
    san: m.san,
    uci: m.from + m.to + (m.promotion || ''),
    de: m.from,
    vers: m.to,
    piece: m.piece,
    couleur: m.color,
    prise: m.captured || null,
    promotion: m.promotion || null,
    enPassant: m.isEnPassant(),
    roque: m.isKingsideCastle() ? 'petit' : m.isQueensideCastle() ? 'grand' : null,
    fenAvant: m.before,
    fenApres: m.after,
  };
}

/**
 * Une partie : position courante + historique.
 * Toutes les méthodes renvoient des données simples (pas d'objet chess.js).
 */
export class Partie {
  /**
   * @param {object} [options]
   * @param {string} [options.fen] position de départ (par défaut : position initiale)
   * @param {string[]} [options.coups] coups SAN à rejouer depuis cette position
   */
  constructor({ fen = POSITION_INITIALE, coups = [] } = {}) {
    this._fenDepart = fen;
    this._jeu = new Chess(fen);
    this._finForcee = null; // abandon ou nulle acceptée
    this._cacheFin = null; // état de fin calculé pour la position courante
    // Historique tenu ici : history() de chess.js rejoue toute la partie à chaque appel
    // (environ 3 ms pour 80 demi-coups sur ordinateur, 4 fois plus sur le téléphone).
    this._coups = [];
    for (const san of coups) this.jouer(san);
  }

  get fenDepart() { return this._fenDepart; }
  fen() { return this._jeu.fen(); }
  trait() { return this._jeu.turn(); } // 'w' ou 'b'
  enEchec() { return this._jeu.inCheck(); }
  numeroCoup() { return this._jeu.moveNumber(); }

  /** Pièce sur une case, ou null. Exemple : { type: 'n', couleur: 'w' } */
  piece(caseNom) {
    const p = this._jeu.get(caseNom);
    return p ? { type: p.type, couleur: p.color } : null;
  }

  /** Plateau 8×8 (rangée 8 en premier), chaque case : { type, couleur } ou null. */
  plateau() {
    return this._jeu.board().map((rangee) =>
      rangee.map((p) => (p ? { type: p.type, couleur: p.color } : null)));
  }

  /** Coups légaux (objets simples). Option : limiter à une case de départ. */
  coupsLegaux(caseDepart) {
    if (this.estTerminee()) return [];
    const opts = { verbose: true };
    if (caseDepart) opts.square = caseDepart;
    return this._jeu.moves(opts).map(coupSimple);
  }

  /** Coups légaux en SAN uniquement (plus rapide). */
  sanLegaux() {
    if (this.estTerminee()) return [];
    return this._jeu.moves();
  }

  /**
   * Joue un coup. Accepte du SAN ('Nf3'), de l'UCI ('g1f3', 'e7e8q')
   * ou un objet { de, vers, promotion }.
   * @returns l'objet coup joué
   * @throws Error si le coup est illégal ou si la partie est terminée
   */
  jouer(coup) {
    if (this.estTerminee()) throw new Error('Partie terminée : aucun coup possible.');
    let arg = coup;
    if (typeof coup === 'object' && coup !== null) {
      arg = { from: coup.de, to: coup.vers };
      if (coup.promotion) arg.promotion = coup.promotion;
    } else if (typeof coup === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(coup)) {
      arg = { from: coup.slice(0, 2), to: coup.slice(2, 4) };
      if (coup.length === 5) arg.promotion = coup[4];
    }
    let m;
    try {
      m = this._jeu.move(arg);
      this._cacheFin = null;
    } catch {
      throw new Error(`Coup illégal : ${typeof coup === 'string' ? coup : JSON.stringify(coup)}`);
    }
    const simple = coupSimple(m);
    this._coups.push(simple);
    return simple;
  }

  /** Annule le dernier demi-coup (usage interne : recherche, tests). Pas offert au joueur. */
  annulerInterne() {
    this._finForcee = null;
    this._cacheFin = null;
    const m = this._jeu.undo();
    if (m) this._coups.pop();
    return m ? coupSimple(m) : null;
  }

  /** Historique des coups en SAN. */
  historique() { return this._coups.map((c) => c.san); }

  /** Historique détaillé. */
  historiqueDetaille() { return this._coups.map((c) => ({ ...c })); }

  /** Nombre de demi-coups joués. */
  nombreDemiCoups() { return this._coups.length; }

  /** Termine la partie par abandon ou nulle acceptée. */
  terminer(raison, resultat) {
    if (![RAISONS_FIN.ABANDON, RAISONS_FIN.NULLE_ACCEPTEE, RAISONS_FIN.FIN_EXERCICE].includes(raison)) {
      throw new Error(`Raison de fin forcée inconnue : ${raison}`);
    }
    this._finForcee = { raison, resultat };
  }

  /**
   * État de fin de partie.
   * @returns {{ terminee: boolean, raison: string|null, resultat: '1-0'|'0-1'|'1/2-1/2'|'*' }}
   */
  etatFin() {
    if (this._finForcee) return { terminee: true, ...this._finForcee };
    if (this._cacheFin) return this._cacheFin;
    const j = this._jeu;
    let fin;
    if (j.moves().length === 0) {
      fin = j.inCheck()
        ? { terminee: true, raison: RAISONS_FIN.MAT, resultat: j.turn() === 'w' ? '0-1' : '1-0' }
        : { terminee: true, raison: RAISONS_FIN.PAT, resultat: '1/2-1/2' };
    } else if (j.isInsufficientMaterial()) fin = { terminee: true, raison: RAISONS_FIN.MATERIEL, resultat: '1/2-1/2' };
    else if (j.isDrawByFiftyMoves()) fin = { terminee: true, raison: RAISONS_FIN.CINQUANTE, resultat: '1/2-1/2' };
    else if (j.isThreefoldRepetition()) fin = { terminee: true, raison: RAISONS_FIN.REPETITION, resultat: '1/2-1/2' };
    else fin = { terminee: false, raison: null, resultat: '*' };
    this._cacheFin = Object.freeze(fin);
    return this._cacheFin;
  }

  estTerminee() { return this.etatFin().terminee; }

  /** Case du roi d'une couleur. */
  caseRoi(couleur) {
    const p = this._jeu.findPiece({ type: 'k', color: couleur });
    return p && p.length ? p[0] : null;
  }

  /** Cases d'où une couleur attaque une case donnée. */
  attaquants(caseNom, couleur) { return this._jeu.attackers(caseNom, couleur); }

  /**
   * PGN avec en-têtes optionnels. Construit à partir de l'historique, sans rejouer la partie
   * (pas de longue tâche à la fin d'une partie sur le téléphone).
   */
  pgn(entetes = {}) {
    // Les sept en-têtes obligatoires du PGN, dans l'ordre, puis les autres.
    const tous = { Event: '?', Site: '?', Date: '????.??.??', Round: '?', White: '?', Black: '?', ...entetes };
    if (this._fenDepart !== POSITION_INITIALE) { tous.SetUp = '1'; tous.FEN = this._fenDepart; }
    const resultat = this.etatFin().resultat;
    tous.Result = resultat;
    const lignes = Object.entries(tous).map(([k, v]) => `[${k} "${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`);
    const champs = this._fenDepart.split(' ');
    let numero = Number(champs[5]) || 1;
    let trait = champs[1];
    const morceaux = [];
    this._coups.forEach((c, i) => {
      if (trait === 'w') morceaux.push(`${numero}. ${c.san}`);
      else morceaux.push(i === 0 ? `${numero}... ${c.san}` : c.san);
      if (trait === 'b') numero++;
      trait = trait === 'w' ? 'b' : 'w';
    });
    morceaux.push(resultat);
    return `${lignes.join('\n')}\n\n${morceaux.join(' ')}`;
  }

  /** État sérialisable minimal (pour la sauvegarde). */
  exporter() {
    return { fenDepart: this._fenDepart, coups: this.historique(), finForcee: this._finForcee };
  }

  /** Reconstruit une partie depuis exporter(). */
  static importer(etat) {
    const p = new Partie({ fen: etat.fenDepart, coups: etat.coups });
    if (etat.finForcee) p._finForcee = { ...etat.finForcee };
    return p;
  }

  /**
   * Comme importer(), mais rejoue la partie par morceaux en rendant la main au navigateur
   * entre deux morceaux : aucune longue tâche (> 50 ms) sur le fil principal à la reprise.
   */
  static async importerProgressif(etat, { parMorceau = 8 } = {}) {
    const p = new Partie({ fen: etat.fenDepart });
    const coups = etat.coups || [];
    for (let i = 0; i < coups.length; i++) {
      p.jouer(coups[i]);
      if ((i + 1) % parMorceau === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (etat.finForcee) p._finForcee = { ...etat.finForcee };
    return p;
  }

  /** Copie indépendante. */
  cloner() { return Partie.importer(this.exporter()); }
}

/** Vérifie qu'une FEN est valide. @returns {{ ok: boolean, erreur?: string }} */
export function verifierFen(fen) {
  try {
    new Chess(fen);
    return { ok: true };
  } catch (e) {
    return { ok: false, erreur: e.message };
  }
}

/** Nombre de positions feuilles à une profondeur donnée (perft), via chess.js. */
export function perft(fen, profondeur) {
  const jeu = new Chess(fen);
  const rec = (d) => {
    if (d === 0) return 1;
    const coups = jeu.moves({ verbose: true });
    if (d === 1) return coups.length;
    let n = 0;
    for (const m of coups) {
      jeu.move(m);
      n += rec(d - 1);
      jeu.undo();
    }
    return n;
  };
  return rec(profondeur);
}
