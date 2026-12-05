// Outils de mesure du navigateur : longues tâches, images par seconde,
// réactivité au toucher, mémoire, chargement. Utilisés par le banc d'essai
// et, plus tard, par le journal du jeu (A-04, A-17).

/** Observe les longues tâches (> 50 ms) du fil principal. */
export function observerLonguesTaches() {
  const taches = [];
  let obs = null;
  const supporte = typeof PerformanceObserver !== 'undefined'
    && (PerformanceObserver.supportedEntryTypes || []).includes('longtask');
  if (supporte) {
    obs = new PerformanceObserver((liste) => {
      for (const e of liste.getEntries()) taches.push({ debut: e.startTime, duree: e.duration });
    });
    obs.observe({ type: 'longtask', buffered: true });
  }
  return {
    supporte,
    /** Longues tâches depuis l'instant t (ms, horloge performance.now). */
    depuis(t) {
      const l = taches.filter((x) => x.debut >= t);
      return { nombre: l.length, max: l.reduce((m, x) => Math.max(m, x.duree), 0), liste: l };
    },
    arreter() { if (obs) obs.disconnect(); },
  };
}

/**
 * Enregistre la durée entre images pendant une période.
 * @returns {{ arreter: () => object }} arreter() renvoie les statistiques
 */
export function enregistrerImages() {
  const intervalles = [];
  let precedent = null;
  let actif = true;
  const boucle = (t) => {
    if (!actif) return;
    if (precedent !== null) intervalles.push(t - precedent);
    precedent = t;
    requestAnimationFrame(boucle);
  };
  requestAnimationFrame(boucle);
  return {
    arreter() {
      actif = false;
      return statsImages(intervalles);
    },
  };
}

export function statsImages(intervalles) {
  if (!intervalles.length) return { images: 0, ips: 0, pireMs: 0, lentes: 0, partLentes: 0 };
  const total = intervalles.reduce((a, b) => a + b, 0);
  const lentes = intervalles.filter((x) => x > 20).length; // image ratée à 60 Hz
  return {
    images: intervalles.length,
    ips: (intervalles.length / total) * 1000,
    pireMs: Math.max(...intervalles),
    mediane: quantile(intervalles, 0.5),
    lentes,
    partLentes: lentes / intervalles.length,
  };
}

/** Observe la durée des interactions réelles (toucher, clic) via l'API Event Timing. */
export function observerInteractions() {
  const durees = [];
  let obs = null;
  const supporte = typeof PerformanceObserver !== 'undefined'
    && (PerformanceObserver.supportedEntryTypes || []).includes('event');
  if (supporte) {
    obs = new PerformanceObserver((liste) => {
      for (const e of liste.getEntries()) {
        if (['pointerdown', 'pointerup', 'click'].includes(e.name)) {
          durees.push({ type: e.name, duree: e.duration, traitement: e.processingEnd - e.processingStart });
        }
      }
    });
    obs.observe({ type: 'event', durationThreshold: 16, buffered: false });
  }
  return {
    supporte,
    lire: () => durees.slice(),
    arreter() { if (obs) obs.disconnect(); },
  };
}

/** Mémoire JavaScript de la page (Chrome uniquement), en Mo, ou null. */
export function memoireMo() {
  const m = typeof performance !== 'undefined' && performance.memory;
  if (!m) return null;
  return { utilisee: m.usedJSHeapSize / 1048576, totale: m.totalJSHeapSize / 1048576, limite: m.jsHeapSizeLimit / 1048576 };
}

/** Octets transférés pour charger la page et ses ressources (A-01). */
export function octetsCharges() {
  const entrees = [
    ...performance.getEntriesByType('navigation'),
    ...performance.getEntriesByType('resource'),
  ];
  let transfere = 0;
  let decode = 0;
  let compresse = 0;
  const fichiers = [];
  for (const e of entrees) {
    transfere += e.transferSize || 0;
    compresse += e.encodedBodySize || 0;
    decode += e.decodedBodySize || 0;
    fichiers.push({ nom: e.name.split('/').pop() || e.name, transfere: e.transferSize || 0, compresse: e.encodedBodySize || 0 });
  }
  return { transfere, compresse, decode, fichiers };
}

/** Informations sur l'appareil. */
export function appareil() {
  const n = typeof navigator !== 'undefined' ? navigator : {};
  return {
    navigateur: n.userAgent || 'inconnu',
    coeurs: n.hardwareConcurrency || null,
    memoireGo: n.deviceMemory || null,
    ecran: typeof screen !== 'undefined' ? `${screen.width} × ${screen.height}` : null,
    fenetre: typeof innerWidth !== 'undefined' ? `${innerWidth} × ${innerHeight}` : null,
    densite: typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : null,
    connexion: n.connection ? `${n.connection.effectiveType || '?'} (${n.connection.downlink || '?'} Mb/s)` : null,
  };
}

export function quantile(valeurs, q) {
  if (!valeurs.length) return NaN;
  const t = valeurs.slice().sort((a, b) => a - b);
  const pos = (t.length - 1) * q;
  const bas = Math.floor(pos);
  const haut = Math.ceil(pos);
  return t[bas] + (t[haut] - t[bas]) * (pos - bas);
}

export const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
