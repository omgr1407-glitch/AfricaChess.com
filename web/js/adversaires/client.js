// Client (fil principal) du Worker des adversaires.
// Interface documentée de la couche « adversaires » pour l'interface de jeu.

export class ClientAdversaires {
  constructor(url = new URL('../../workers/adversaire-worker.js', import.meta.url)) {
    this._worker = new Worker(url, { type: 'module' });
    this._attentes = new Map();
    this._id = 1;
    this._pret = new Promise((resoudre, rejeter) => {
      this._worker.onerror = (e) => rejeter(new Error(e.message || 'Worker des adversaires indisponible'));
      this._resoudrePret = resoudre;
    });
    this._worker.onmessage = (e) => {
      const m = e.data;
      if (m.pret) { this._resoudrePret(); return; }
      const a = this._attentes.get(m.id);
      if (!a) return;
      this._attentes.delete(m.id);
      if (m.erreur) a.rejeter(new Error(m.erreur)); else a.resoudre(m);
    };
  }

  pret() { return this._pret; }

  /**
   * Demande le coup de l'adversaire.
   * @param {{ fen: string, historique: string[], profil: object, approche: 'A'|'B', hasard: object }} demande
   *        hasard : état exporté du générateur à graine de ce joueur (Hasard#exporter)
   * @returns {Promise<{ decision: { uci, san, cause, details }, hasard: object, dureeMs: number, enPriseJoueur: object|null }>}
   */
  async jouer(demande) {
    await this._pret;
    const id = this._id++;
    return new Promise((resoudre, rejeter) => {
      this._attentes.set(id, { resoudre, rejeter });
      this._worker.postMessage({ id, ...demande });
    });
  }

  fermer() { this._worker.terminate(); }
}
