// Approche A : générateur de coups dédié (représentation 0x88), rapide et sans
// allocation d'objets par coup. Les règles du jeu restent gérées par chess.js
// (couche « regles ») ; ce générateur ne sert qu'à la recherche des adversaires.
// Il doit donner les mêmes comptages (perft) que chess.js (contrat 2.6).
//
// Codage d'une pièce : type (1 à 6) + couleur (0 = blancs, 8 = noirs). 0 = case vide.
// Codage d'un coup (entier) : de | vers << 7 | promotion << 14 | drapeaux << 17.

export const PION = 1, CAVALIER = 2, FOU = 3, TOUR = 4, DAME = 5, ROI = 6;
export const BLANC = 0, NOIR = 8;

export const D_PRISE = 1, D_DOUBLE = 2, D_EP = 4, D_PETIT_ROQUE = 8, D_GRAND_ROQUE = 16, D_PROMO = 32;

const LETTRES = { p: PION, n: CAVALIER, b: FOU, r: TOUR, q: DAME, k: ROI };
const VERS_LETTRE = ['', 'p', 'n', 'b', 'r', 'q', 'k'];

const DEP_CAVALIER = [-33, -31, -18, -14, 14, 18, 31, 33];
const DEP_ROI = [-17, -16, -15, -1, 1, 15, 16, 17];
const DEP_FOU = [-17, -15, 15, 17];
const DEP_TOUR = [-16, -1, 1, 16];

// Droits de roque : 1 = petit blanc, 2 = grand blanc, 4 = petit noir, 8 = grand noir.
// Masque à appliquer quand une pièce part de (ou arrive sur) une case.
const MASQUE_ROQUE = new Uint8Array(128).fill(15);
MASQUE_ROQUE[0x74] = 15 & ~3; // e1
MASQUE_ROQUE[0x77] = 15 & ~1; // h1
MASQUE_ROQUE[0x70] = 15 & ~2; // a1
MASQUE_ROQUE[0x04] = 15 & ~12; // e8
MASQUE_ROQUE[0x07] = 15 & ~4; // h8
MASQUE_ROQUE[0x00] = 15 & ~8; // a8

export const nomCase = (c) => 'abcdefgh'[c & 7] + (8 - (c >> 4));
export const caseDeNom = (n) => (8 - Number(n[1])) * 16 + (n.charCodeAt(0) - 97);

export const coupDe = (m) => m & 127;
export const coupVers = (m) => (m >> 7) & 127;
export const coupPromo = (m) => (m >> 14) & 7;
export const coupDrapeaux = (m) => m >> 17;

export class Plateau {
  constructor(fen) {
    this.cases = new Uint8Array(128);
    this.trait = BLANC;
    this.roque = 0;
    this.ep = -1;
    this.demiCoups = 0;
    this.numero = 1;
    this.rois = [0, 0]; // [blanc, noir]
    this._pile = []; // états à restaurer
    if (fen) this.charger(fen);
  }

  charger(fen) {
    const [pos, trait, roque, ep, dc, num] = fen.trim().split(/\s+/);
    this.cases.fill(0);
    let r = 0, f = 0;
    for (const ch of pos) {
      if (ch === '/') { r++; f = 0; continue; }
      if (ch >= '1' && ch <= '8') { f += Number(ch); continue; }
      const type = LETTRES[ch.toLowerCase()];
      const coul = ch === ch.toLowerCase() ? NOIR : BLANC;
      const c = r * 16 + f;
      this.cases[c] = type | coul;
      if (type === ROI) this.rois[coul >> 3] = c;
      f++;
    }
    this.trait = trait === 'b' ? NOIR : BLANC;
    this.roque = (roque.includes('K') ? 1 : 0) | (roque.includes('Q') ? 2 : 0) | (roque.includes('k') ? 4 : 0) | (roque.includes('q') ? 8 : 0);
    this.ep = ep && ep !== '-' ? caseDeNom(ep) : -1;
    this.demiCoups = Number(dc || 0);
    this.numero = Number(num || 1);
    this._pile = [];
  }

  fen() {
    let s = '';
    for (let r = 0; r < 8; r++) {
      let vide = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.cases[r * 16 + f];
        if (!p) { vide++; continue; }
        if (vide) { s += vide; vide = 0; }
        const l = VERS_LETTRE[p & 7];
        s += p & NOIR ? l : l.toUpperCase();
      }
      if (vide) s += vide;
      if (r < 7) s += '/';
    }
    const ro = (this.roque & 1 ? 'K' : '') + (this.roque & 2 ? 'Q' : '') + (this.roque & 4 ? 'k' : '') + (this.roque & 8 ? 'q' : '');
    return `${s} ${this.trait ? 'b' : 'w'} ${ro || '-'} ${this.ep >= 0 ? nomCase(this.ep) : '-'} ${this.demiCoups} ${this.numero}`;
  }

  /** La case c est-elle attaquée par la couleur `par` ? */
  attaquee(c, par) {
    const cs = this.cases;
    // Pions
    const pion = PION | par;
    if (par === BLANC) {
      if (!((c + 15) & 0x88) && cs[c + 15] === pion) return true;
      if (!((c + 17) & 0x88) && cs[c + 17] === pion) return true;
    } else {
      if (!((c - 15) & 0x88) && cs[c - 15] === pion) return true;
      if (!((c - 17) & 0x88) && cs[c - 17] === pion) return true;
    }
    const cav = CAVALIER | par;
    for (let i = 0; i < 8; i++) {
      const t = c + DEP_CAVALIER[i];
      if (!(t & 0x88) && cs[t] === cav) return true;
    }
    const roi = ROI | par;
    for (let i = 0; i < 8; i++) {
      const t = c + DEP_ROI[i];
      if (!(t & 0x88) && cs[t] === roi) return true;
    }
    const fou = FOU | par, tour = TOUR | par, dame = DAME | par;
    for (let i = 0; i < 4; i++) {
      const d = DEP_FOU[i];
      for (let t = c + d; !(t & 0x88); t += d) {
        const p = cs[t];
        if (p) { if (p === fou || p === dame) return true; break; }
      }
    }
    for (let i = 0; i < 4; i++) {
      const d = DEP_TOUR[i];
      for (let t = c + d; !(t & 0x88); t += d) {
        const p = cs[t];
        if (p) { if (p === tour || p === dame) return true; break; }
      }
    }
    return false;
  }

  enEchec(couleur = this.trait) {
    return this.attaquee(this.rois[couleur >> 3], couleur ^ NOIR);
  }

  /**
   * Coups pseudo-légaux ajoutés au tableau `liste`.
   * @param {boolean} prisesSeulement ne générer que les prises et promotions (recherche de calme)
   */
  pseudoLegaux(liste = [], prisesSeulement = false) {
    const cs = this.cases, moi = this.trait, lui = moi ^ NOIR;
    const avance = moi === BLANC ? -16 : 16;
    const rangDepart = moi === BLANC ? 6 : 1;
    const rangPromo = moi === BLANC ? 0 : 7;
    const ajouterPion = (de, vers, drap) => {
      if ((vers >> 4) === rangPromo) {
        for (let pr = DAME; pr >= CAVALIER; pr--) liste.push(de | (vers << 7) | (pr << 14) | ((drap | D_PROMO) << 17));
      } else liste.push(de | (vers << 7) | (drap << 17));
    };
    for (let c = 0; c < 128; c++) {
      if (c & 0x88) { c += 7; continue; }
      const p = cs[c];
      if (!p || (p & NOIR) !== moi) continue;
      const type = p & 7;
      if (type === PION) {
        const t = c + avance;
        if (!cs[t]) {
          if (!prisesSeulement || (t >> 4) === rangPromo) ajouterPion(c, t, 0);
          if (!prisesSeulement && (c >> 4) === rangDepart && !cs[t + avance]) liste.push(c | ((t + avance) << 7) | (D_DOUBLE << 17));
        }
        for (const dx of [-1, 1]) {
          const x = t + dx;
          if (x & 0x88) continue;
          if (cs[x] && (cs[x] & NOIR) === lui) ajouterPion(c, x, D_PRISE);
          else if (x === this.ep) liste.push(c | (x << 7) | ((D_PRISE | D_EP) << 17));
        }
      } else if (type === CAVALIER || type === ROI) {
        const deps = type === CAVALIER ? DEP_CAVALIER : DEP_ROI;
        for (let i = 0; i < 8; i++) {
          const t = c + deps[i];
          if (t & 0x88) continue;
          const q = cs[t];
          if (!q) { if (!prisesSeulement) liste.push(c | (t << 7)); } else if ((q & NOIR) === lui) liste.push(c | (t << 7) | (D_PRISE << 17));
        }
        if (type === ROI && !prisesSeulement) this._roques(c, liste);
      } else {
        const diag = type === FOU || type === DAME, droit = type === TOUR || type === DAME;
        if (diag) this._glisser(c, DEP_FOU, liste, lui, prisesSeulement);
        if (droit) this._glisser(c, DEP_TOUR, liste, lui, prisesSeulement);
      }
    }
    return liste;
  }

  _glisser(c, deps, liste, lui, prisesSeulement) {
    const cs = this.cases;
    for (let i = 0; i < 4; i++) {
      const d = deps[i];
      for (let t = c + d; !(t & 0x88); t += d) {
        const q = cs[t];
        if (!q) { if (!prisesSeulement) liste.push(c | (t << 7)); continue; }
        if ((q & NOIR) === lui) liste.push(c | (t << 7) | (D_PRISE << 17));
        break;
      }
    }
  }

  _roques(c, liste) {
    const cs = this.cases, moi = this.trait, lui = moi ^ NOIR;
    const base = moi === BLANC ? 0x70 : 0x00;
    if (c !== base + 4) return;
    const petit = moi === BLANC ? 1 : 4, grand = moi === BLANC ? 2 : 8;
    if ((this.roque & petit) && !cs[base + 5] && !cs[base + 6] && cs[base + 7] === (TOUR | moi)
      && !this.attaquee(base + 4, lui) && !this.attaquee(base + 5, lui) && !this.attaquee(base + 6, lui)) {
      liste.push(c | ((base + 6) << 7) | (D_PETIT_ROQUE << 17));
    }
    if ((this.roque & grand) && !cs[base + 3] && !cs[base + 2] && !cs[base + 1] && cs[base] === (TOUR | moi)
      && !this.attaquee(base + 4, lui) && !this.attaquee(base + 3, lui) && !this.attaquee(base + 2, lui)) {
      liste.push(c | ((base + 2) << 7) | (D_GRAND_ROQUE << 17));
    }
  }

  /** Joue un coup pseudo-légal. Renvoie false (et annule) s'il laisse le roi en échec. */
  jouer(m) {
    const cs = this.cases;
    const de = m & 127, vers = (m >> 7) & 127, promo = (m >> 14) & 7, drap = m >> 17;
    const p = cs[de], moi = this.trait;
    let prise = cs[vers], casePrise = vers;
    if (drap & D_EP) {
      casePrise = moi === BLANC ? vers + 16 : vers - 16;
      prise = cs[casePrise];
    }
    this._pile.push(this.roque | (this.ep + 1) << 4 | this.demiCoups << 12, prise, casePrise);
    if (drap & D_EP) cs[casePrise] = 0;
    cs[vers] = promo ? (promo | moi) : p;
    cs[de] = 0;
    if ((p & 7) === ROI) {
      this.rois[moi >> 3] = vers;
      if (drap & D_PETIT_ROQUE) { cs[vers - 1] = cs[vers + 1]; cs[vers + 1] = 0; }
      if (drap & D_GRAND_ROQUE) { cs[vers + 1] = cs[vers - 2]; cs[vers - 2] = 0; }
    }
    this.roque &= MASQUE_ROQUE[de] & MASQUE_ROQUE[vers];
    this.ep = drap & D_DOUBLE ? (de + vers) >> 1 : -1;
    this.demiCoups = (p & 7) === PION || prise ? 0 : this.demiCoups + 1;
    if (moi === NOIR) this.numero++;
    this.trait = moi ^ NOIR;
    if (this.attaquee(this.rois[moi >> 3], this.trait)) {
      this.annuler(m);
      return false;
    }
    return true;
  }

  annuler(m) {
    const cs = this.cases;
    const de = m & 127, vers = (m >> 7) & 127, promo = (m >> 14) & 7, drap = m >> 17;
    const casePrise = this._pile.pop(), prise = this._pile.pop(), etat = this._pile.pop();
    this.trait ^= NOIR;
    const moi = this.trait;
    if (moi === NOIR) this.numero--;
    const p = promo ? (PION | moi) : cs[vers];
    cs[de] = p;
    cs[vers] = 0;
    cs[casePrise] = prise;
    if ((p & 7) === ROI) {
      this.rois[moi >> 3] = de;
      if (drap & D_PETIT_ROQUE) { cs[vers + 1] = cs[vers - 1]; cs[vers - 1] = 0; }
      if (drap & D_GRAND_ROQUE) { cs[vers - 2] = cs[vers + 1]; cs[vers + 1] = 0; }
    }
    this.roque = etat & 15;
    this.ep = ((etat >> 4) & 255) - 1;
    this.demiCoups = etat >> 12;
  }

  /** Coups légaux (entiers). */
  legaux() {
    const out = [];
    for (const m of this.pseudoLegaux()) {
      if (this.jouer(m)) { this.annuler(m); out.push(m); }
    }
    return out;
  }

  perft(prof) {
    if (prof === 0) return 1;
    let n = 0;
    for (const m of this.pseudoLegaux()) {
      if (!this.jouer(m)) continue;
      n += prof === 1 ? 1 : this.perft(prof - 1);
      this.annuler(m);
    }
    return n;
  }
}

/** Coup entier → UCI ('e7e8q'). */
export function versUci(m) {
  const pr = coupPromo(m);
  return nomCase(coupDe(m)) + nomCase(coupVers(m)) + (pr ? VERS_LETTRE[pr] : '');
}
