// Modèle d'adversaire minimal, commun aux approches A et B (contrat 2.4).
//
// Ordre de décision pour chaque coup :
//  1. livre (lignes exactes ou système joué « dans l'ordre possible ») ;
//  2. évaluation des coups par le fournisseur (approche A : recherche maison ;
//     approche B : Stockfish MultiPV limité en nœuds) ;
//  3. parmi les coups à moins de 0,5 pion du meilleur : bonus de style + petit hasard ;
//  4. vigilance : avec la probabilité « vigilance », l'adversaire vérifie qu'aucune
//     de ses pièces n'est en prise après son coup ; sinon il passe au coup suivant.
//     C'est la seule source d'erreur aléatoire.
//
// Chaque décision renvoie sa cause simulée (journal, A-11) :
//  livre, choix-normal, preference-style, menace-non-vue, aucun-coup-sur.
//  (Le harnais requalifie en « horizon » une erreur jouée par choix normal ou de style :
//  le coup paraissait bon à la profondeur du personnage.)

import { Chess } from '../../vendor/chess.js';
import { piecesEnPrise, VALEURS } from '../regles/menaces.js';

export const FENETRE = 0.5; // pions : seuls les coups aussi proches du meilleur sont départagés
export const SEUIL_EN_PRISE = 2; // perte nette minimale (pions) pour qu'une pièce soit « en prise »
const MAX_COUPS_VERIFIES = 8; // au-delà, le meilleur coup brut est joué (cause « aucun-coup-sur »)

export const CAUSES = Object.freeze({
  LIVRE: 'livre',
  NORMAL: 'choix-normal',
  STYLE: 'preference-style',
  MENACE: 'menace-non-vue',
  AUCUN_SUR: 'aucun-coup-sur',
});

/** Vérifie qu'un profil contient les champs du modèle minimal. */
export function verifierProfil(p) {
  const erreurs = [];
  for (const champ of ['id', 'nom', 'niveau_indicatif', 'profondeur', 'vigilance', 'livre', 'profondeur_livre', 'style', 'hasard', 'repliques']) {
    if (!(champ in p)) erreurs.push(`champ manquant : ${champ}`);
  }
  if (p.vigilance < 0 || p.vigilance > 1) erreurs.push('vigilance hors de [0, 1]');
  if (!(p.profondeur >= 1)) erreurs.push('profondeur < 1');
  return erreurs;
}

/**
 * Perte nette (pions) si l'adversaire prend une pièce après notre coup :
 * meilleur gain adverse moins ce que notre coup vient de prendre.
 * Ne compte que les pièces (pas les pions seuls) au-dessus du seuil.
 */
export function perteNetteApres(fenApres, moi, valeurPrise) {
  const menaces = piecesEnPrise(fenApres, moi);
  if (!menaces.length) return { perte: 0, menace: null };
  const pire = menaces[0];
  return { perte: pire.gain - valeurPrise, menace: pire };
}

// ——— Livre ———

function cleLivre(couleur, historique) {
  if (couleur === 'w') return 'blancs';
  if (historique[0] === 'e4') return 'noirs_contre_e4';
  if (historique[0] === 'd4') return 'noirs_contre_d4';
  return null;
}

/**
 * Coups du livre possibles dans la position : [{ san, systeme: booléen }].
 * Lignes : coup suivant d'une ligne dont l'historique correspond exactement.
 * Systèmes : premier coup du système pas encore joué par ce camp et légal ;
 * un élément peut être une liste d'alternatives (ex. ["Qf6", "Qh4"]).
 */
export function coupsDuLivre(profil, couleur, historique, legauxSan) {
  const cle = cleLivre(couleur, historique);
  const entree = cle && profil.livre ? profil.livre[cle] : null;
  if (!entree) return [];
  const mesCoups = historique.filter((_, i) => (i % 2 === 0) === (couleur === 'w'));
  if (mesCoups.length >= profil.profondeur_livre) return [];
  const legaux = new Set(legauxSan);
  const sansSigne = (s) => s.replace(/[+#]$/, '');
  const legal = (san) => [...legaux].find((l) => sansSigne(l) === san);
  const out = [];
  for (const ligne of entree.lignes || []) {
    if (ligne.length > historique.length && historique.every((s, i) => sansSigne(s) === ligne[i])) {
      const l = legal(ligne[historique.length]);
      if (l && !out.some((x) => x.san === l)) out.push({ san: l, systeme: false });
    }
  }
  if (out.length) return out;
  const joues = new Set(mesCoups.map(sansSigne));
  for (const systeme of entree.systemes || []) {
    for (const element of systeme) {
      const alternatives = Array.isArray(element) ? element : [element];
      if (alternatives.some((a) => joues.has(a))) continue; // étape déjà jouée
      const possibles = alternatives.map(legal).filter(Boolean);
      if (possibles.length) {
        for (const san of possibles) out.push({ san, systeme: true });
        break; // un seul élément à la fois, dans l'ordre possible
      }
      // élément pas encore jouable : on passe au suivant (« dans l'ordre possible »)
    }
  }
  return out;
}

// ——— Style ———

/** Bonus de style (pions) d'un coup chess.js détaillé. */
export function bonusStyle(style, m, { numeroCoup, meilleurScore, attaqueF7 }) {
  let b = 0;
  if (style.dame_precoce && m.piece === 'q' && numeroCoup <= 8) b += style.dame_precoce;
  if (style.captures && m.captured) b += style.captures;
  if (style.echanges && m.captured && VALEURS[m.captured] === VALEURS[m.piece] && m.piece !== 'p') {
    b += meilleurScore >= 1 ? style.echanges : style.echanges / 3; // surtout quand on est mieux
  }
  if (style.securite_roi) {
    if (m.isKingsideCastle() || m.isQueensideCastle()) b += style.securite_roi;
    else if (m.piece === 'k' && numeroCoup <= 20) b -= style.securite_roi / 2;
  }
  if (style.poussees_pions && m.piece === 'p') b += style.poussees_pions;
  if (style.attaque_f7 && attaqueF7) b += style.attaque_f7;
  return b;
}

// ——— Décision ———

/**
 * Choisit le coup de l'adversaire.
 * @param {object} args
 * @param {string} args.fen position courante
 * @param {string[]} args.historique coups SAN depuis la position initiale
 * @param {object} args.profil profil JSON (modèle minimal)
 * @param {import('../commun/hasard.js').Hasard} args.hasard générateur à graine propre à ce joueur
 * @param {(fen: string, profil: object, options?: { fenetre?: number, verifier?: string }) => Promise<{ coups: { uci: string, score: number, exact: boolean }[] }>} args.evaluer
 *        fournisseur d'évaluations (approche A ou B) ; scores en pions, point de vue du camp au trait.
 *        options.fenetre : écart sous le meilleur pour lequel les scores sont exacts ;
 *        options.verifier : coup UCI dont le score exact est demandé en plus.
 * @returns {Promise<{ uci: string, san: string, cause: string, details: object }>}
 */
export async function choisirCoup({ fen, historique, profil, hasard, evaluer }) {
  const jeu = new Chess(fen);
  const moi = jeu.turn();
  const coups = jeu.moves({ verbose: true });
  const parUci = new Map(coups.map((m) => [m.from + m.to + (m.promotion || ''), m]));
  const parSan = new Map(coups.map((m) => [m.san, m]));
  // Un seul tirage de vigilance par décision : la suite aléatoire reste reproductible.
  const verifie = hasard.chance(profil.vigilance);

  const perteDe = (m) => perteNetteApres(m.after, moi, m.captured ? VALEURS[m.captured] : 0);
  const resultat = (m, cause, details) => ({ uci: m.from + m.to + (m.promotion || ''), san: m.san, cause, details: { verifie, ...details } });

  // 1. Livre. Avant un coup de système, l'adversaire regarde d'abord s'il y a une prise
  // gratuite à faire ou une pièce à sauver ; dans ce cas il réfléchit normalement.
  const livre = coupsDuLivre(profil, moi, historique, coups.map((m) => m.san));
  let evalPrealable = null;
  if (livre.length) {
    const choix = hasard.choisir(livre);
    const m = parSan.get(choix.san);
    const situationCalme = !choix.systeme || (
      !jeu.inCheck()
      && !piecesEnPrise(fen, moi === 'w' ? 'b' : 'w').some((x) => x.gain >= SEUIL_EN_PRISE)
      && !piecesEnPrise(fen, moi).some((x) => x.gain >= SEUIL_EN_PRISE));
    // Un coup de système doit aussi être jugé correct par la réflexion du personnage
    // (à moins de `tolerance_livre` pions de son meilleur coup ; par défaut FENETRE).
    let accepteParReflexion = true;
    if (choix.systeme && situationCalme) {
      const tolerance = profil.tolerance_livre ?? FENETRE;
      const uciLivre = m.from + m.to + (m.promotion || '');
      // Fenêtre élargie à la tolérance, et score exact demandé pour le coup du livre.
      evalPrealable = await evaluer(fen, profil, { fenetre: Math.max(FENETRE, tolerance), verifier: uciLivre });
      const eb = evalPrealable.coups.find((c) => c.uci === uciLivre);
      accepteParReflexion = !!eb && eb.exact !== false && eb.score >= evalPrealable.coups[0].score - tolerance;
    }
    if (situationCalme && accepteParReflexion) {
      const { perte, menace } = perteDe(m);
      const sur = perte < SEUIL_EN_PRISE;
      if (!choix.systeme || sur || !verifie) {
        return resultat(m, sur ? CAUSES.LIVRE : CAUSES.MENACE, {
          livre: true, valideParReflexion: !!(choix.systeme && evalPrealable), perteNette: perte, menace,
        });
      }
    }
    // Coup de système non sûr, ou situation tactique : on réfléchit normalement.
  }

  // 2. Évaluations.
  const ev = evalPrealable || await evaluer(fen, profil);
  const evalues = ev.coups.filter((c) => parUci.has(c.uci));
  if (!evalues.length) throw new Error(`Aucun coup évalué pour ${fen}`);
  const meilleur = evalues[0].score;

  // 3. Candidats proches : style + hasard.
  const numeroCoup = jeu.moveNumber();
  const cibleF7 = moi === 'w' ? 'f7' : 'f2';
  const candidats = evalues.filter((c) => c.exact !== false && c.score >= meilleur - FENETRE).map((c) => {
    const m = parUci.get(c.uci);
    let attaqueF7 = false;
    if (profil.style.attaque_f7) attaqueF7 = new Chess(m.after).attackers(cibleF7, moi).includes(m.to);
    const style = bonusStyle(profil.style, m, { numeroCoup, meilleurScore: meilleur, attaqueF7 });
    const bruit = profil.hasard ? hasard.uniforme(-profil.hasard, profil.hasard) : 0;
    return { ...c, m, style, bruit, ajuste: c.score + style + bruit };
  });
  candidats.sort((a, b) => b.ajuste - a.ajuste);
  const sansStyle = candidats.slice().sort((a, b) => (b.score + b.bruit) - (a.score + a.bruit))[0];

  // Ordre d'examen : candidats ajustés, puis les autres coups par score brut.
  const dejaVus = new Set(candidats.map((c) => c.uci));
  const ordre = [...candidats, ...evalues.filter((c) => !dejaVus.has(c.uci)).map((c) => ({ ...c, m: parUci.get(c.uci), style: 0, bruit: 0 }))];

  const detailsDe = (c, extra) => ({
    score: c.score, meilleurScore: meilleur, style: c.style, bruit: c.bruit,
    nbCandidats: candidats.length, ...extra,
  });
  const causeChoix = (c) => (c.style && sansStyle && sansStyle.uci !== c.uci ? CAUSES.STYLE : CAUSES.NORMAL);

  // 4. Vigilance.
  if (!verifie) {
    const c = ordre[0];
    const { perte, menace } = perteDe(c.m);
    const enPrise = perte >= SEUIL_EN_PRISE;
    return resultat(c.m, enPrise ? CAUSES.MENACE : causeChoix(c), detailsDe(c, { perteNette: perte, menace }));
  }
  const rejetes = [];
  for (const c of ordre.slice(0, MAX_COUPS_VERIFIES)) {
    const { perte, menace } = perteDe(c.m);
    if (perte < SEUIL_EN_PRISE) {
      return resultat(c.m, causeChoix(c), detailsDe(c, { perteNette: perte, menace, rejetes }));
    }
    rejetes.push(c.m.san);
  }
  const c = ordre.find((x) => x.uci === evalues[0].uci);
  const { perte, menace } = perteDe(c.m);
  return resultat(c.m, CAUSES.AUCUN_SUR, detailsDe(c, { perteNette: perte, menace, rejetes }));
}
