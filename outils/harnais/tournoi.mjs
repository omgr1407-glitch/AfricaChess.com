// Harnais de calibrage (contrat 2.8.2) : tournoi automatique entre les adversaires,
// pour une approche donnée. Chaque paire joue N parties, couleurs alternées,
// graines enregistrées. Parties réparties sur plusieurs fils d'exécution.
//
// Usage : node outils/harnais/tournoi.mjs --approche A --parties 200 [--fils 4] [--nom essai]
// Sortie : outils/harnais/resultats/brut/<nom>.jsonl (une partie par ligne)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

const RACINE = new URL('../../', import.meta.url);
export const PAIRES = [['fatou', 'brou'], ['fatou', 'yao'], ['brou', 'yao']];
const lireProfil = (id) => JSON.parse(readFileSync(new URL(`donnees/adversaires/${id}.json`, RACINE)));

function args() {
  const a = process.argv.slice(2);
  const val = (n, d) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : d; };
  const approche = val('approche', 'A');
  const parties = Number(val('parties', 200));
  return {
    approche, parties, fils: Number(val('fils', availableParallelism())), nom: val('nom', `${approche}-${parties}`), paires: val('paires', null),
    // Surcharge de paramètres pour le réglage, ex. --surcharge '{"brou":{"vigilance":0.7}}'
    surcharge: JSON.parse(val('surcharge', '{}')),
  };
}

if (isMainThread) {
  const { approche, parties, fils, nom, paires, surcharge } = args();
  const choisies = paires ? PAIRES.filter((p) => paires.split(',').includes(p.join('-'))) : PAIRES;
  const taches = [];
  for (const [x, y] of choisies) {
    for (let i = 0; i < parties; i++) {
      const [blancs, noirs] = i % 2 === 0 ? [x, y] : [y, x]; // couleurs alternées
      taches.push({ blancs, noirs, graine: `${approche}-${x}-${y}-${i}` });
    }
  }
  const sortie = fileURLToPath(new URL(`outils/harnais/resultats/brut/${nom}.jsonl`, RACINE));
  mkdirSync(fileURLToPath(new URL('outils/harnais/resultats/brut/', RACINE)), { recursive: true });
  writeFileSync(sortie, '');
  const profils = Object.fromEntries(['fatou', 'brou', 'yao'].map((id) => [id, { ...lireProfil(id), ...(surcharge[id] || {}) }]));
  writeFileSync(sortie.replace(/\.jsonl$/, '.profils.json'), JSON.stringify(profils, null, 2));
  let suivante = 0, finies = 0;
  const debut = Date.now();
  console.log(`Tournoi ${nom} : approche ${approche}, ${taches.length} parties, ${fils} fils.`);
  await Promise.all(Array.from({ length: Math.min(fils, taches.length) }, () => new Promise((resoudre, rejeter) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { approche, profils } });
    const donner = () => {
      if (suivante < taches.length) w.postMessage(taches[suivante++]);
      else { w.postMessage(null); }
    };
    w.on('message', (r) => {
      if (r.pret) return donner();
      appendFileSync(sortie, JSON.stringify(r) + '\n');
      finies++;
      if (finies % 20 === 0 || finies === taches.length) {
        const s = (Date.now() - debut) / 1000;
        console.log(`${finies}/${taches.length} parties (${s.toFixed(0)} s)`);
      }
      donner();
    });
    w.on('error', rejeter);
    w.on('exit', resoudre);
  })));
  console.log(`Terminé : ${sortie}`);
  process.exit(0);
} else {
  const { approche, profils } = workerData;
  const { jouerPartie } = await import('./jouer-partie.mjs');
  const { fournisseurA, fournisseurB } = await import('../../web/js/adversaires/fournisseurs.js');
  const { creerMoteurNode } = await import('../stockfish-node.mjs');
  const reference = creerMoteurNode();
  await reference.pret();
  let moteurB = null;
  if (approche === 'B') { moteurB = creerMoteurNode(); await moteurB.pret(); }
  const evaluer = approche === 'A' ? fournisseurA() : fournisseurB(moteurB);
  parentPort.on('message', async (t) => {
    if (!t) { reference.fermer(); if (moteurB) moteurB.fermer(); process.exit(0); }
    // Tables de hachage vidées à chaque partie : une graine donne toujours la même partie.
    await reference.nouvellePartie();
    if (moteurB) await moteurB.nouvellePartie();
    const r = await jouerPartie({ blancs: profils[t.blancs], noirs: profils[t.noirs], evaluer, graine: t.graine, reference });
    parentPort.postMessage({ approche, ...r });
  });
  parentPort.postMessage({ pret: true });
}
