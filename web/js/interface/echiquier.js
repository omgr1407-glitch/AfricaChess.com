// Échiquier tactile (F-01). Les 64 cases sont créées une fois, puis mises à jour sur place
// (pas de reconstruction du DOM à chaque coup : réaction en moins de 100 ms, A-04).
// Glyphes Unicode pleins suivis du sélecteur U+FE0E : pas d'emoji sur Android (reprise du prototype).

const COLONNES = 'abcdefgh';
const GLYPHES = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const TEXTE = String.fromCharCode(0xFE0E); // sélecteur de variante « texte »
const NOMS = { k: 'roi', q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion' };

export class Echiquier {
  /**
   * @param {HTMLElement} el conteneur
   * @param {{ surCase?: (nomCase: string) => void }} [options]
   */
  constructor(el, { surCase } = {}) {
    this.el = el;
    this.surCase = surCase || (() => {});
    this.retourne = false;
    this.cases = new Map();
    el.classList.add('echiquier');
    el.setAttribute('role', 'grid');
    for (let i = 0; i < 64; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'case';
      const piece = document.createElement('span');
      piece.className = 'piece';
      const rangee = document.createElement('span');
      rangee.className = 'coord rangee';
      rangee.setAttribute('aria-hidden', 'true');
      const colonne = document.createElement('span');
      colonne.className = 'coord colonne';
      colonne.setAttribute('aria-hidden', 'true');
      b.append(piece, rangee, colonne);
      el.append(b);
    }
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'fleches');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    this.svg.setAttribute('aria-hidden', 'true');
    el.append(this.svg);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('.case');
      if (b && b.dataset.case) this.surCase(b.dataset.case);
    });
    this._placer();
  }

  /** Associe chaque bouton à sa case selon le sens de l'échiquier. */
  _placer() {
    const boutons = [...this.el.querySelectorAll('.case')];
    this.cases.clear();
    boutons.forEach((b, i) => {
      const x = i % 8, y = Math.floor(i / 8);
      const col = this.retourne ? 7 - x : x;
      const rang = this.retourne ? y + 1 : 8 - y;
      const nom = COLONNES[col] + rang;
      b.dataset.case = nom;
      b.classList.toggle('claire', (col + rang) % 2 === 1);
      b.classList.toggle('foncee', (col + rang) % 2 === 0);
      // Coordonnées : chiffres sur la colonne de gauche, lettres sur la rangée du bas.
      b.children[1].textContent = x === 0 ? String(rang) : '';
      b.children[2].textContent = y === 7 ? COLONNES[col] : '';
      this.cases.set(nom, b);
    });
  }

  retourner(valeur = !this.retourne) {
    if (valeur === this.retourne) return;
    this.retourne = valeur;
    this._placer();
    if (this._dernier) this.afficher(this._dernier, { animer: false });
  }

  /**
   * @param {object} e
   * @param {({type, couleur}|null)[][]} e.plateau Partie#plateau() (rangée 8 en premier)
   * @param {string} [e.selection] case choisie
   * @param {Set<string>} [e.cibles] cases possibles
   * @param {{de: string, vers: string}} [e.dernier] dernier coup
   * @param {string} [e.echec] case du roi en échec
   * @param {{de: string, vers: string, couleur: string}[]} [e.fleches]
   * @param {{ animer?: boolean }} [options]
   */
  afficher(e, { animer = true } = {}) {
    const cibles = e.cibles || new Set();
    for (const [nom, b] of this.cases) {
      const col = COLONNES.indexOf(nom[0]);
      const rang = Number(nom[1]);
      const p = e.plateau[8 - rang][col];
      const span = b.firstChild;
      const texte = p ? GLYPHES[p.type] + TEXTE : '';
      if (span.textContent !== texte) span.textContent = texte;
      span.className = p ? `piece ${p.couleur === 'w' ? 'blanche' : 'noire'}` : 'piece';
      b.classList.toggle('selection', e.selection === nom);
      b.classList.toggle('cible', cibles.has(nom) && !p);
      b.classList.toggle('cible-prise', cibles.has(nom) && !!p);
      b.classList.toggle('dernier', !!e.dernier && (e.dernier.de === nom || e.dernier.vers === nom));
      b.classList.toggle('echec', e.echec === nom);
      b.setAttribute('aria-label', `${nom}${p ? ` ${NOMS[p.type]} ${p.couleur === 'w' ? 'blanc' : 'noir'}` : ''}${cibles.has(nom) ? ', coup possible' : ''}`);
    }
    this._fleches(e.fleches || []);
    if (animer && e.dernier && (!this._dernier || !this._dernier.dernier || this._dernier.dernier.vers !== e.dernier.vers || this._dernier.dernier.de !== e.dernier.de)) {
      this._animer(e.dernier);
    }
    this._dernier = e;
  }

  /** Glissement de la pièce jouée (transformation CSS seulement : rendu par le processeur graphique). */
  _animer({ de, vers }) {
    const b = this.cases.get(vers);
    const a = this.cases.get(de);
    if (!a || !b) return;
    const span = b.firstChild;
    const ia = [...this.el.children].indexOf(a), ib = [...this.el.children].indexOf(b);
    const dx = (ia % 8) - (ib % 8), dy = Math.floor(ia / 8) - Math.floor(ib / 8);
    span.style.transition = 'none';
    span.style.transform = `translate(${dx * 100}%, ${dy * 100}%)`;
    span.getBoundingClientRect(); // applique la position de départ
    span.style.transition = 'transform 160ms ease-out';
    span.style.transform = '';
  }

  _fleches(fleches) {
    const centre = (nom) => {
      const col = COLONNES.indexOf(nom[0]), rang = Number(nom[1]);
      return [(this.retourne ? 7 - col : col) + 0.5, (this.retourne ? rang - 1 : 8 - rang) + 0.5];
    };
    let h = '';
    fleches.forEach((f, k) => {
      const [x1, y1] = centre(f.de), [x2, y2] = centre(f.vers);
      const d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
      const ex = x2 - ux * 0.32, ey = y2 - uy * 0.32;
      h += `<defs><marker id="pointe${k}" markerWidth="3" markerHeight="3" refX="1.2" refY="1.5" orient="auto"><path d="M0,0 L3,1.5 L0,3z" fill="${f.couleur}"/></marker></defs>`
        + `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${f.couleur}" stroke-width=".18" stroke-linecap="round" opacity=".85" marker-end="url(#pointe${k})"/>`;
    });
    this.svg.innerHTML = h;
  }
}
