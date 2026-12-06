// Couche « pédagogie » : déroulement du module Fourchette (contrat 2.7), sans DOM.
// Cinq étapes, dans l'ordre : test avant, leçon (Comprendre), reconnaissance, application, test après.
// L'état est sérialisable et sauvegardé après chaque action (reprise à l'identique après interruption).
//
// Interface :
//   const m = ModuleFourchette.nouveau(donnees, stockage)  ou  ModuleFourchette.reprendre(donnees, stockage)
//   donnees = { puzzles, lecon, reconnaissance, application } (fichiers de donnees/pedagogie/fourchette)
//   m.etape                    → 'testAvant' | 'lecon' | 'reconnaissance' | 'application' | 'testApres' | 'termine'
//   Tests     : m.puzzleCourant(), m.jouerPuzzle(uci, { mat })
//   Leçon     : m.etapeLecon(), m.leconSuivante(), m.questionCourante(), m.repondreQuestion(uci)
//   Reconnaître : m.positionCourante(), m.repondreReconnaissance(uci | null)
//   Appliquer : m.partieCourante(), m.noterDetection(d), m.terminerPartie(resultat)
//   m.signaler(texte), m.pause(), m.reprise(), m.bilan()

export const CLE_MODULE = 'africachess.fourchette';
export const ETAPES = Object.freeze(['testAvant', 'lecon', 'reconnaissance', 'application', 'testApres']);
export const NOMS_ETAPES = Object.freeze({
  testAvant: 'Test avant', lecon: 'Comprendre', reconnaissance: 'Reconnaître', application: 'Appliquer', testApres: 'Test après', termine: 'Terminé',
});
// Seuils du contrat (2.7 et A-13 à A-15).
export const SEUILS = Object.freeze({ questions: 2, reconnaissance: 8, dureeEtapeMs: 10 * 60000, dureeTotaleMs: 30 * 60000 });

const maintenant = () => Date.now();

export class ModuleFourchette {
  constructor(etat, donnees, stockage) {
    this.etat = etat;
    this.donnees = donnees;
    this.stockage = stockage;
  }

  static nouveau(donnees, stockage, { date = new Date().toISOString() } = {}) {
    const etat = {
      version: 1,
      debut: date,
      fin: null,
      etape: 'testAvant',
      index: 0, // élément courant dans l'étape
      pas: 1, // tests : indice du prochain coup attendu du joueur dans le puzzle
      resultats: Object.fromEntries(ETAPES.map((e) => [e, { dureeMs: 0, reponses: [] }])),
      signalements: [],
      chrono: { depuis: maintenant() },
    };
    const m = new ModuleFourchette(etat, donnees, stockage);
    m.sauvegarder();
    return m;
  }

  /** null si aucun module en cours (ou terminé). */
  static reprendre(donnees, stockage) {
    const etat = stockage.lire(CLE_MODULE);
    if (!etat || etat.version !== 1) return null;
    const m = new ModuleFourchette(etat, donnees, stockage);
    m.etat.chrono = { depuis: maintenant() };
    return m;
  }

  get etape() { return this.etat.etape; }
  get index() { return this.etat.index; }

  sauvegarder() { this.stockage.ecrire(CLE_MODULE, this.etat); }

  /** Ajoute au temps de l'étape courante le temps écoulé depuis la dernière mesure. */
  _tic() {
    const t = maintenant();
    if (this.etat.chrono.depuis !== null && this.etat.etape !== 'termine') {
      this.etat.resultats[this.etat.etape].dureeMs += t - this.etat.chrono.depuis;
    }
    this.etat.chrono.depuis = t;
  }
  /** Page cachée : le chronomètre s'arrête. */
  pause() { this._tic(); this.etat.chrono.depuis = null; this.sauvegarder(); }
  reprise() { if (this.etat.chrono.depuis === null) this.etat.chrono.depuis = maintenant(); }

  _etapeSuivante() {
    this._tic();
    const i = ETAPES.indexOf(this.etat.etape);
    this.etat.etape = i + 1 < ETAPES.length ? ETAPES[i + 1] : 'termine';
    this.etat.index = 0;
    this.etat.pas = 1;
    if (this.etat.etape === 'termine') this.etat.fin = new Date().toISOString();
  }

  // ——— Tests avant et après ———
  _listeTest() { return this.donnees.puzzles[this.etat.etape]; }
  /** Puzzle courant : position avant le coup de l'adversaire, coups de la solution, pas courant. */
  puzzleCourant() {
    if (this.etat.etape !== 'testAvant' && this.etat.etape !== 'testApres') return null;
    const p = this._listeTest()[this.etat.index];
    return p ? { ...p, pas: this.etat.pas, numero: this.etat.index + 1, total: this._listeTest().length } : null;
  }
  /**
   * Coup du joueur dans un puzzle. mat : le coup donne échec et mat (un autre mat que celui
   * de la solution est accepté au dernier coup, comme sur Lichess).
   * @returns {{ resultat: 'continue' | 'reussi' | 'echoue', reponse?: string, attendu?: string }}
   */
  jouerPuzzle(uci, { mat = false } = {}) {
    const p = this.puzzleCourant();
    if (!p) throw new Error('Pas de puzzle en cours.');
    const attendu = p.coups[p.pas];
    const dernier = p.pas === p.coups.length - 1;
    const bon = uci === attendu || (dernier && mat);
    this._tic();
    let r;
    if (!bon) r = { resultat: 'echoue', attendu };
    else if (dernier) r = { resultat: 'reussi' };
    else { this.etat.pas += 2; this.sauvegarder(); return { resultat: 'continue', reponse: p.coups[p.pas + 1] }; }
    this.etat.resultats[this.etat.etape].reponses.push({ id: p.id, type: p.type, reussi: r.resultat === 'reussi', coup: uci, attendu: r.attendu || null });
    this.etat.index++;
    this.etat.pas = 1;
    if (this.etat.index >= this._listeTest().length) this._etapeSuivante();
    this.sauvegarder();
    return r;
  }
  /** Score d'un test : puzzles « fourchette » réussis sur 6, et autres sur 2. */
  scoreTest(nom) {
    const rep = this.etat.resultats[nom].reponses;
    return {
      fourchette: rep.filter((x) => x.type === 'fourchette' && x.reussi).length,
      surFourchette: this.donnees.puzzles[nom].filter((p) => p.type === 'fourchette').length,
      autre: rep.filter((x) => x.type === 'autre' && x.reussi).length,
      surAutre: this.donnees.puzzles[nom].filter((p) => p.type === 'autre').length,
    };
  }

  // ——— Leçon : 5 étapes puis 2 questions ———
  etapeLecon() {
    if (this.etat.etape !== 'lecon') return null;
    const e = this.donnees.lecon.etapes[this.etat.index];
    return e ? { ...e, numero: this.etat.index + 1, total: this.donnees.lecon.etapes.length } : null;
  }
  leconSuivante() {
    this._tic();
    this.etat.index++;
    this.sauvegarder();
  }
  questionCourante() {
    if (this.etat.etape !== 'lecon') return null;
    const k = this.etat.index - this.donnees.lecon.etapes.length;
    const q = k >= 0 ? this.donnees.lecon.questions[k] : null;
    return q ? { ...q, numero: k + 1, total: this.donnees.lecon.questions.length } : null;
  }
  /** Réponse à une question : on recommence jusqu'à la bonne réponse ; seul le premier essai compte. */
  repondreQuestion(uci) {
    const q = this.questionCourante();
    if (!q) throw new Error('Pas de question en cours.');
    this._tic();
    const rep = this.etat.resultats.lecon.reponses;
    let r = rep.find((x) => x.id === q.id);
    if (!r) { r = { id: q.id, premierEssai: uci === q.bonne, essais: 0 }; rep.push(r); }
    r.essais++;
    const correct = uci === q.bonne;
    if (correct) {
      this.etat.index++;
      if (!this.questionCourante()) this._etapeSuivante();
    }
    this.sauvegarder();
    return { correct, explication: q.explication, bonne: q.bonne };
  }
  scoreQuestions() { return this.etat.resultats.lecon.reponses.filter((x) => x.premierEssai).length; }

  // ——— Reconnaître : 10 positions ———
  positionCourante() {
    if (this.etat.etape !== 'reconnaissance') return null;
    const l = this.donnees.reconnaissance.positions;
    const p = l[this.etat.index];
    return p ? { ...p, numero: this.etat.index + 1, total: l.length } : null;
  }
  /** uci : coup joué ; null : « pas de fourchette ici ». */
  repondreReconnaissance(uci) {
    const p = this.positionCourante();
    if (!p) throw new Error('Pas de position en cours.');
    this._tic();
    const correct = p.type === 'fourchette' ? uci !== null && p.acceptees.includes(uci) : uci === null;
    this.etat.resultats.reconnaissance.reponses.push({ id: p.id, type: p.type, reponse: uci, correct });
    this.etat.index++;
    if (!this.positionCourante()) this._etapeSuivante();
    this.sauvegarder();
    return { correct, position: p };
  }
  scoreReconnaissance() { return this.etat.resultats.reconnaissance.reponses.filter((x) => x.correct).length; }

  // ——— Appliquer : 3 parties courtes contre Fatou ———
  partieCourante() {
    if (this.etat.etape !== 'application') return null;
    const l = this.donnees.application.parties;
    const p = l[this.etat.index];
    if (!p) return null;
    const rep = this.etat.resultats.application.reponses;
    if (!rep[this.etat.index]) {
      rep[this.etat.index] = { id: p.id, graine: `${this.etat.debut}-${p.id}`, jouees: [], evitees: [], resultat: null };
      this.sauvegarder();
    }
    return { ...p, numero: this.etat.index + 1, total: l.length, suivi: rep[this.etat.index], coupsMax: this.donnees.application.coupsMax, adversaire: this.donnees.application.adversaire, couleurJoueur: this.donnees.application.couleurJoueur };
  }
  /** Résultat de detecterEnPartie pour un coup du joueur (san pour le journal). */
  noterDetection({ san, uci, jouee, evitee, menaces = [] }) {
    const p = this.partieCourante();
    if (!p) return;
    this._tic();
    if (jouee) p.suivi.jouees.push({ san, uci });
    if (evitee) p.suivi.evitees.push({ san, uci, menaces });
    this.sauvegarder();
  }
  terminerPartie(resultat) {
    const p = this.partieCourante();
    if (!p) return;
    this._tic();
    p.suivi.resultat = resultat;
    this.etat.index++;
    if (!this.partieCourante()) this._etapeSuivante();
    this.sauvegarder();
  }
  applicationReussie() {
    return this.etat.resultats.application.reponses.some((r) => r && (r.jouees.length || r.evitees.length));
  }

  // ——— Divers ———
  /** « Signaler une erreur » (A-16) : rattaché à l'élément affiché. */
  signaler(texte = '') {
    const element = this.puzzleCourant() || this.etapeLecon() || this.questionCourante() || this.positionCourante() || this.partieCourante();
    this.etat.signalements.push({ date: new Date().toISOString(), etape: this.etat.etape, id: element ? element.id : null, texte });
    this.sauvegarder();
  }

  /** Mesures du module (A-13 à A-16). */
  bilan() {
    if (this.etat.etape !== 'termine') this._tic();
    const avant = this.scoreTest('testAvant');
    const apres = this.scoreTest('testApres');
    const durees = Object.fromEntries(ETAPES.map((e) => [e, this.etat.resultats[e].dureeMs]));
    const total = Object.values(durees).reduce((a, b) => a + b, 0);
    return {
      termine: this.etat.etape === 'termine',
      testAvant: avant, testApres: apres,
      a13: this.etat.resultats.testApres.reponses.length === apres.surFourchette + apres.surAutre
        ? apres.fourchette >= avant.fourchette + 2 || apres.fourchette >= 5 : null,
      questions: this.scoreQuestions(),
      reconnaissance: this.scoreReconnaissance(),
      a14: this.etat.resultats.reconnaissance.reponses.length === this.donnees.reconnaissance.positions.length
        ? this.scoreReconnaissance() >= SEUILS.reconnaissance : null,
      application: this.applicationReussie(),
      durees, total,
      a15: this.etat.etape === 'termine' ? total < SEUILS.dureeTotaleMs && Object.values(durees).every((d) => d < SEUILS.dureeEtapeMs) : null,
      signalements: this.etat.signalements.length,
    };
  }
}
