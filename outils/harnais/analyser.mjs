// Analyse d'un tournoi du harnais : critères A-08 (ordre de force), A-09 (signatures
// de style), A-11 (cohérence des erreurs), plus les statistiques demandées en 2.8.2.
// Usage : node outils/harnais/analyser.mjs <nom> [<nom2> …]
// Sortie : outils/harnais/resultats/<nom>.md et <nom>.json
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { perteChance, categoriePour } from '../../web/js/analyse/revue.js';
import { SEUIL_EN_PRISE } from '../../web/js/adversaires/modele.js';

const RACINE = new URL('../../', import.meta.url);
const NOMS = { fatou: 'Fatou', brou: 'M. Brou', yao: 'Mme Yao' };
const pct = (x) => `${(100 * x).toFixed(1)} %`;

export function analyser(parties) {
  const ids = ['fatou', 'brou', 'yao'];
  // ——— A-08 : scores par paire ———
  const score = {}; // score[a][b] = points de a contre b
  const nb = {};
  for (const a of ids) { score[a] = {}; nb[a] = {}; for (const b of ids) { score[a][b] = 0; nb[a][b] = 0; } }
  for (const p of parties) {
    const pts = p.resultat === '1-0' ? [1, 0] : p.resultat === '0-1' ? [0, 1] : [0.5, 0.5];
    score[p.blancs][p.noirs] += pts[0]; nb[p.blancs][p.noirs]++;
    score[p.noirs][p.blancs] += pts[1]; nb[p.noirs][p.blancs]++;
  }
  const taux = (a, b) => (nb[a][b] ? score[a][b] / nb[a][b] : NaN);
  const a08 = {
    yaoBrou: taux('yao', 'brou'), yaoFatou: taux('yao', 'fatou'), brouFatou: taux('brou', 'fatou'),
    parties: { yaoBrou: nb.yao.brou, yaoFatou: nb.yao.fatou, brouFatou: nb.brou.fatou },
  };
  a08.ok = { yaoBrou: a08.yaoBrou >= 0.75, yaoFatou: a08.yaoFatou >= 0.90, brouFatou: a08.brouFatou >= 0.55 && a08.brouFatou <= 0.80 };

  // ——— A-09 : signatures ———
  let brouBlancs = 0, brouDame = 0, yaoBlancs = 0, yaoLondres = 0, fatouParties = 0, fatouEnPrise = 0;
  const enPriseParPartie = { fatou: [], brou: [], yao: [] };
  const fins = {};
  for (const p of parties) {
    fins[p.raison] = (fins[p.raison] || 0) + 1;
    const coupsDe = (couleur) => p.coups.filter((c) => c.couleur === couleur);
    if (p.blancs === 'brou') {
      brouBlancs++;
      if (coupsDe('w').slice(0, 3).some((c) => /^Q/.test(c.san))) brouDame++;
    }
    if (p.blancs === 'yao') {
      yaoBlancs++;
      // Structure de Londres : d4, Ff4 et e3 parmi les 12 premiers coups, Ff4 joué avant e3.
      const sans = coupsDe('w').slice(0, 12).map((c) => c.san.replace(/[+#]$/, ''));
      const iF4 = sans.indexOf('Bf4'), iE3 = sans.indexOf('e3');
      if (sans.includes('d4') && iF4 >= 0 && iE3 > iF4) yaoLondres++;
    }
    for (const id of ids) {
      const couleur = p.blancs === id ? 'w' : p.noirs === id ? 'b' : null;
      if (!couleur) continue;
      const n = coupsDe(couleur).filter((c) => c.perteNette >= SEUIL_EN_PRISE && c.menace && !c.menace.startsWith('p')).length;
      enPriseParPartie[id].push(n);
      if (id === 'fatou') { fatouParties++; if (n > 0) fatouEnPrise++; }
    }
  }
  const a09 = {
    brouDameAvant4: brouBlancs ? brouDame / brouBlancs : NaN,
    yaoLondres: yaoBlancs ? yaoLondres / yaoBlancs : NaN,
    fatouEnPrise: fatouParties ? fatouEnPrise / fatouParties : NaN,
    parties: { brouBlancs, yaoBlancs, fatouParties },
  };
  a09.ok = { brou: a09.brouDameAvant4 >= 0.8, yao: a09.yaoLondres >= 0.9, fatou: a09.fatouEnPrise >= 0.6 };
  const moyEnPrise = Object.fromEntries(ids.map((id) => [id, enPriseParPartie[id].reduce((a, b) => a + b, 0) / (enPriseParPartie[id].length || 1)]));

  // ——— Causes, erreurs (A-11) et temps ———
  const causes = {}, erreurs = {}, temps = {};
  let erreursSansCause = 0, yaoGrossesPertesHorsCause = 0, yaoGrossesPertes = 0;
  const exemplesHorsCause = [];
  for (const id of ids) { causes[id] = {}; erreurs[id] = { total: 0, coups: 0, causes: {} }; temps[id] = []; }
  for (const p of parties) {
    for (const c of p.coups) {
      const id = c.joueur;
      causes[id][c.cause] = (causes[id][c.cause] || 0) + 1;
      temps[id].push(c.dureeMs);
      erreurs[id].coups++;
      if (c.evalAvant === null || c.evalApres === null) continue;
      const perte = perteChance(c.evalAvant, c.evalApres, c.couleur);
      const cat = categoriePour(perte, false).id;
      // Perte en pions avec évaluations bornées à ±10 : au-delà, l'avantage est décisif.
      const borne = (x) => Math.max(-10, Math.min(10, x));
      const pertePions = (c.couleur === 'w' ? 1 : -1) * (borne(c.evalAvant) - borne(c.evalApres));
      // Une erreur jouée par choix normal, de style ou faute de coup sûr vient de l'horizon du personnage.
      // Un coup de système validé par la réflexion du personnage relève aussi de l'horizon.
      const causeErreur = ['choix-normal', 'preference-style', 'aucun-coup-sur'].includes(c.cause) || (c.cause === 'livre' && c.valideParReflexion) ? 'horizon' : c.cause;
      if (cat === 'erreur' || cat === 'gaffe') {
        erreurs[id].total++;
        erreurs[id].causes[causeErreur] = (erreurs[id].causes[causeErreur] || 0) + 1;
        if (!c.cause) erreursSansCause++;
      }
      if (id === 'yao' && pertePions > 3) {
        yaoGrossesPertes++;
        if (!['menace-non-vue', 'horizon'].includes(causeErreur)) {
          yaoGrossesPertesHorsCause++;
          if (exemplesHorsCause.length < 5) exemplesHorsCause.push(`${p.graine} ${c.san} (${c.cause}, −${pertePions.toFixed(1)})`);
        }
      }
    }
  }
  const q = (t, x) => { const s = t.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(x * s.length))]; };
  const tempsStats = Object.fromEntries(ids.filter((id) => temps[id].length).map((id) => [id, { mediane: q(temps[id], 0.5), p95: q(temps[id], 0.95), max: Math.max(...temps[id]) }]));
  const a11 = {
    erreursSansCause, yaoGrossesPertes, yaoGrossesPertesHorsCause, exemplesHorsCause,
    ok: erreursSansCause === 0 && yaoGrossesPertesHorsCause === 0,
  };
  return { nbParties: parties.length, a08, a09, a11, moyEnPrise, causes, erreurs, tempsStats, fins, score, nb };
}

export function enMarkdown(nom, r) {
  const L = [];
  const v = (ok) => (ok ? '✅' : '❌');
  L.push(`# Harnais — ${nom}`, '', `${r.nbParties} parties. Fins : ${Object.entries(r.fins).map(([k, n]) => `${k} ${n}`).join(', ')}.`, '');
  L.push('## A-08 Ordre de force', '| Paire | Score | Seuil | Parties | |', '|---|---|---|---|---|');
  L.push(`| Mme Yao contre M. Brou | ${pct(r.a08.yaoBrou)} | ≥ 75 % | ${r.a08.parties.yaoBrou} | ${v(r.a08.ok.yaoBrou)} |`);
  L.push(`| Mme Yao contre Fatou | ${pct(r.a08.yaoFatou)} | ≥ 90 % | ${r.a08.parties.yaoFatou} | ${v(r.a08.ok.yaoFatou)} |`);
  L.push(`| M. Brou contre Fatou | ${pct(r.a08.brouFatou)} | 55 à 80 % | ${r.a08.parties.brouFatou} | ${v(r.a08.ok.brouFatou)} |`, '');
  L.push('## A-09 Signatures de style', '| Signature | Mesure | Seuil | |', '|---|---|---|---|');
  L.push(`| M. Brou : dame sortie avant le coup 4 (Blancs) | ${pct(r.a09.brouDameAvant4)} (${r.a09.parties.brouBlancs} parties) | ≥ 80 % | ${v(r.a09.ok.brou)} |`);
  L.push(`| Mme Yao : structure de Londres (Blancs) | ${pct(r.a09.yaoLondres)} (${r.a09.parties.yaoBlancs} parties) | ≥ 90 % | ${v(r.a09.ok.yao)} |`);
  L.push(`| Fatou : au moins une pièce laissée en prise | ${pct(r.a09.fatouEnPrise)} (${r.a09.parties.fatouParties} parties) | ≥ 60 % | ${v(r.a09.ok.fatou)} |`, '');
  L.push(`Pièces laissées en prise par partie (moyenne) : ${Object.entries(r.moyEnPrise).map(([k, x]) => `${NOMS[k]} ${x.toFixed(2)}`).join(' ; ')}`, '');
  L.push('## A-11 Cohérence des erreurs');
  L.push(`- Erreurs sans cause simulée : ${r.a11.erreursSansCause} ${v(r.a11.erreursSansCause === 0)}`);
  L.push(`- Mme Yao : ${r.a11.yaoGrossesPertes} pertes de plus de 3 pions, dont ${r.a11.yaoGrossesPertesHorsCause} sans cause « menace non vue » ou « horizon » ${v(r.a11.yaoGrossesPertesHorsCause === 0)}${r.a11.exemplesHorsCause.length ? ` (${r.a11.exemplesHorsCause.join(' ; ')})` : ''}`, '');
  L.push('| Adversaire | Coups | Erreurs + gaffes | Causes des erreurs |', '|---|---|---|---|');
  for (const [id, e] of Object.entries(r.erreurs)) {
    L.push(`| ${NOMS[id]} | ${e.coups} | ${e.total} (${pct(e.total / (e.coups || 1))}) | ${Object.entries(e.causes).map(([k, n]) => `${k} ${n}`).join(', ')} |`);
  }
  L.push('', '## Causes de tous les coups', '| Adversaire | Causes |', '|---|---|');
  for (const [id, c] of Object.entries(r.causes)) L.push(`| ${NOMS[id]} | ${Object.entries(c).map(([k, n]) => `${k} ${n}`).join(', ')} |`);
  L.push('', '## Temps de décision (machine de développement, pas le téléphone)', '| Adversaire | Médiane | 95 % | Max |', '|---|---|---|---|');
  for (const [id, t] of Object.entries(r.tempsStats)) L.push(`| ${NOMS[id]} | ${t.mediane.toFixed(1)} ms | ${t.p95.toFixed(1)} ms | ${t.max.toFixed(1)} ms |`);
  return L.join('\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const nom of process.argv.slice(2)) {
    const lignes = readFileSync(new URL(`outils/harnais/resultats/brut/${nom}.jsonl`, RACINE), 'utf8').trim().split('\n');
    const r = analyser(lignes.map((l) => JSON.parse(l)));
    const md = enMarkdown(nom, r);
    writeFileSync(new URL(`outils/harnais/resultats/${nom}.md`, RACINE), md);
    writeFileSync(new URL(`outils/harnais/resultats/${nom}.json`, RACINE), JSON.stringify(r, null, 2));
    console.log(md);
  }
}
