// Générateur pseudo-aléatoire à graine (sfc32 initialisé par splitmix32).
// Toute source de hasard du jeu (adversaires, mélange des exercices, tests)
// passe par ce générateur, pour qu'une partie puisse être rejouée à l'identique.

function splitmix32(a) {
  return function () {
    a |= 0;
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    t ^= t >>> 15;
    return t >>> 0;
  };
}

/** Transforme une graine (nombre ou texte) en entier 32 bits. */
export function grainePourTexte(graine) {
  if (typeof graine === 'number') return graine >>> 0;
  let h = 2166136261;
  for (const c of String(graine)) {
    h ^= c.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class Hasard {
  constructor(graine = 1) {
    this.graine = grainePourTexte(graine);
    const init = splitmix32(this.graine);
    this._s = [init(), init(), init(), init()];
    this.tirages = 0;
  }

  /** Nombre dans [0, 1). */
  suivant() {
    let [a, b, c, d] = this._s;
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    this._s = [a, b, c, d];
    this.tirages++;
    return (t >>> 0) / 4294967296;
  }

  /** Vrai avec la probabilité p. */
  chance(p) { return this.suivant() < p; }

  /** Entier dans [0, n). */
  entier(n) { return Math.floor(this.suivant() * n); }

  /** Réel uniforme dans [min, max). */
  uniforme(min, max) { return min + (max - min) * this.suivant(); }

  /** Élément au hasard d'un tableau. */
  choisir(tableau) { return tableau[this.entier(tableau.length)]; }

  /** Mélange (Fisher-Yates) d'une copie du tableau. */
  melanger(tableau) {
    const t = tableau.slice();
    for (let i = t.length - 1; i > 0; i--) {
      const j = this.entier(i + 1);
      [t[i], t[j]] = [t[j], t[i]];
    }
    return t;
  }

  /** État exportable, pour reprendre exactement la même suite après une sauvegarde. */
  exporter() { return { graine: this.graine, s: this._s.slice(), tirages: this.tirages }; }

  static importer(etat) {
    const h = new Hasard(etat.graine);
    h._s = etat.s.slice();
    h.tirages = etat.tirages;
    return h;
  }
}
