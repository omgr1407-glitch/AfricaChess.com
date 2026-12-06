// Tests humains (contrat 2.8.3), sans DOM : ordre du test à l'aveugle, réponses,
// questionnaire, et calcul des critères A-10, A-12, A-17, A-18 à partir du journal.

export const CLE_TESTS = 'africachess.tests';
export const ADVERSAIRES = ['fatou', 'brou', 'yao'];
export const PARTIES_LIBRES = 5; // au moins 5 parties contre chaque adversaire
export const SERIE_A17 = 10;
export const QUESTIONS = Object.freeze([
  { id: 'rejouer', texte: 'As-tu envie de rejouer ?' },
  { id: 'credibilite', texte: 'Les trois adversaires sont-ils crédibles (on croit à leur personnage) ?' },
  { id: 'lecon', texte: 'La leçon sur la fourchette t\'a-t-elle été utile ?' },
  { id: 'clarte', texte: 'L\'interface est-elle claire ?' },
  { id: 'progres', texte: 'As-tu la sensation d\'avoir progressé ?' },
  { id: 'fluidite', texte: 'Le jeu est-il fluide ? (A-18)' },
]);

export function lireTests(stockage) {
  return stockage.lire(CLE_TESTS) || { ordreAveugle: null, devinettes: {}, questionnaire: {} };
}

/** Ordre aléatoire des 6 parties à l'aveugle (2 par adversaire), tiré une fois puis gardé. */
export function ordreAveugle(stockage, aleatoire = Math.random) {
  const t = lireTests(stockage);
  if (!t.ordreAveugle) {
    const l = [...ADVERSAIRES, ...ADVERSAIRES];
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(aleatoire() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    t.ordreAveugle = l;
    stockage.ecrire(CLE_TESTS, t);
  }
  return t.ordreAveugle;
}

export function noterDevinette(stockage, partieId, adversaire) {
  const t = lireTests(stockage);
  t.devinettes[partieId] = adversaire;
  stockage.ecrire(CLE_TESTS, t);
}

export function noterQuestion(stockage, id, note) {
  const t = lireTests(stockage);
  t.questionnaire[id] = note;
  stockage.ecrire(CLE_TESTS, t);
}

const resultatJoueur = (e) => (e.resultat === '1/2-1/2' ? 'nulle' : (e.resultat === '1-0') === (e.couleurJoueur === 'w') ? 'victoire' : 'defaite');

/** Toutes les mesures des tests humains, à partir du journal des parties. */
export function mesures(journal, tests) {
  const aveugles = journal.filter((e) => e.mode === 'aveugle');
  const devinees = aveugles.filter((e) => tests.devinettes[e.id]);
  const justes = devinees.filter((e) => tests.devinettes[e.id] === e.adversaire).length;
  const libres = Object.fromEntries(ADVERSAIRES.map((a) => [a, journal.filter((e) => e.mode === 'libre' && e.adversaire === a && e.resultat !== '*')]));
  const v = (l, n) => l.slice(0, n).filter((e) => resultatJoueur(e) === 'victoire').length;
  const d = (l, n) => l.slice(0, n).filter((e) => resultatJoueur(e) === 'defaite').length;
  const a12 = {
    fatou: libres.fatou.length >= 5 ? v(libres.fatou, 5) >= 4 : null,
    brou: libres.brou.length >= 5 ? v(libres.brou, 5) >= 3 : null,
    yao: libres.yao.length >= 5 ? d(libres.yao, 5) >= 3 && (v(libres.yao, 10) >= 1 || (libres.yao.length >= 10 ? false : null)) : null,
  };
  // A-17 : plus longue suite de parties jouées sans recharger la page, et mémoire à la fin de chaque partie.
  const parChargement = new Map();
  for (const e of journal) if (e.chargement) parChargement.set(e.chargement, [...(parChargement.get(e.chargement) || []), e]);
  let serie = [];
  for (const l of parChargement.values()) if (l.length > serie.length) serie = l;
  return {
    aveugle: { jouees: aveugles.length, devinees: devinees.length, justes, a10: devinees.length >= 6 ? justes >= 4 : null },
    libres: Object.fromEntries(ADVERSAIRES.map((a) => [a, { jouees: libres[a].length, victoires: v(libres[a], Infinity), defaites: d(libres[a], Infinity) }])),
    a12,
    a17: { serie: serie.length, memoireMo: serie.map((e) => e.memoireMo).filter((x) => x != null), atteint: serie.length >= SERIE_A17 ? true : null },
    questionnaire: tests.questionnaire,
    a18: tests.questionnaire.fluidite != null ? tests.questionnaire.fluidite >= 4 : null,
  };
}

const etat = (x) => (x === null || x === undefined ? 'non mesuré' : x ? 'atteint' : 'non atteint');

/** Résumé texte des tests humains, en tête du journal copié. */
export function testsEnTexte(m, profils = {}) {
  const nom = (a) => (profils[a] && profils[a].nom) || a;
  const L = ['=== Tests humains (contrat 2.8.3) ==='];
  L.push(`A-10 Test à l'aveugle : ${m.aveugle.justes} identification(s) correcte(s) sur ${m.aveugle.devinees} réponse(s) (${m.aveugle.jouees} partie(s) jouée(s)) — seuil 4 sur 6 : ${etat(m.aveugle.a10)}`);
  for (const a of ADVERSAIRES) L.push(`Série libre contre ${nom(a)} : ${m.libres[a].jouees} partie(s), ${m.libres[a].victoires} victoire(s) du joueur, ${m.libres[a].defaites} défaite(s)`);
  L.push(`A-12 Niveau : Fatou ${etat(m.a12.fatou)} ; M. Brou ${etat(m.a12.brou)} ; Mme Yao ${etat(m.a12.yao)}`);
  const mem = m.a17.memoireMo;
  L.push(`A-17 Stabilité : plus longue série sans rechargement : ${m.a17.serie} partie(s) (seuil ${SERIE_A17}) — ${etat(m.a17.atteint)} ; mémoire de la page : ${mem.length ? mem.map((x) => `${x} Mo`).join(' → ') : 'non mesuré (navigateur sans performance.memory)'}`);
  L.push(`Questionnaire (1 à 5) : ${QUESTIONS.map((q) => `${q.id} ${m.questionnaire[q.id] ?? 'non répondu'}`).join(' ; ')}`);
  L.push(`A-18 Fluidité (au moins 4) : ${etat(m.a18)}`);
  return L.join('\n');
}
