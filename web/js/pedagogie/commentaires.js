// Couche « pédagogie » : commentaire d'un coup pour la revue rapide (F-07).
// Ordre des règles repris du prototype « Coach d'échecs » : mat permis, mat raté,
// pièce laissée en prise, prise gratuite manquée, perte de matériel dans la suite
// du moteur, message général, puis « Meilleur coup : X ». Conseils d'ouverture
// sur les 10 premiers coups. Les formulations sont dans
// donnees/pedagogie/commentaires.json (données séparées du code).
//
// Interface : commenter(entree, textes) → { lignes: string[], fleche: {de, vers}|null, raison }

import { Chess } from '../../vendor/chess.js';
import { piecesEnPrise, VALEURS } from '../regles/menaces.js';
import { sanVersFrancais } from '../regles/notation.js';

const remplir = (modele, valeurs) => modele.replace(/\{(\w+)\}/g, (_, k) => (valeurs[k] ?? `{${k}}`));
const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Coup UCI → objet chess.js joué depuis fen (ou null). */
function jouerUci(fen, uci) {
  if (!uci) return null;
  try {
    const g = new Chess(fen);
    return g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
  } catch { return null; }
}

/** Suite UCI → texte en notation française, au plus n demi-coups. */
export function suiteEnFrancais(fen, pv, n) {
  const g = new Chess(fen);
  const sortie = [];
  for (const u of (pv || []).slice(0, n)) {
    try { sortie.push(sanVersFrancais(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' }).san)); } catch { break; }
  }
  return sortie.join(' ');
}

function materielDe(g) {
  const s = { w: 0, b: 0 };
  for (const rangee of g.board()) for (const p of rangee) if (p) s[p.color] += VALEURS[p.type];
  return s;
}

/** Variation de matériel (pour `camp`) le long des n premiers demi-coups de la suite. */
function variationMateriel(fen, pv, n, camp) {
  const g = new Chess(fen);
  const avant = materielDe(g);
  for (const u of (pv || []).slice(0, n)) {
    try { g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' }); } catch { break; }
  }
  const apres = materielDe(g);
  const autre = camp === 'w' ? 'b' : 'w';
  return (apres[camp] - apres[autre]) - (avant[camp] - avant[autre]);
}

/** Mat en n pour `camp` d'après une évaluation en pions (convention ±(100 − n)), sinon null. */
export function matPour(evalPions, camp) {
  if (evalPions === null || evalPions === undefined || Math.abs(evalPions) < 50) return null;
  const gagnant = evalPions > 0 ? 'w' : 'b';
  const n = Math.round(100 - Math.abs(evalPions));
  return gagnant === camp && n > 0 ? n : null;
}

/** Conseil d'ouverture (10 premiers coups du joueur), ou null. */
export function conseilOuverture(coup, coupPrecedentMemeCamp, demiCoup, textes) {
  const n = Math.floor(demiCoup / 2) + 1;
  const c = textes.conseils_ouverture;
  if (n > 10) return null;
  if (coup.piece === 'q' && n <= 5 && !coup.prise) return c.dame_precoce;
  if (coup.piece === 'k' && !coup.roque && !coup.prise) return c.roi_bouge;
  if (coup.piece === 'n' && /^[ah]/.test(coup.vers)) return c.cavalier_bord;
  if (coup.piece === 'p' && (coup.de === 'f2' || coup.de === 'f7') && n <= 8) return c.pion_f;
  if (coupPrecedentMemeCamp && n <= 8 && coup.piece !== 'p' && coupPrecedentMemeCamp.vers === coup.de && !coup.prise
    && !new Chess(coup.fenAvant).inCheck()) return c.meme_piece;
  return null;
}

/**
 * Commentaire d'un coup.
 * @param {object} e
 * @param {object} e.coup coup détaillé (Partie#historiqueDetaille) : san, uci, piece, couleur, prise, roque, de, vers, fenAvant, fenApres
 * @param {object} [e.coupPrecedentMemeCamp] coup précédent du même camp
 * @param {number} e.demiCoup indice du demi-coup (0 = premier coup des Blancs)
 * @param {string} e.categorie id de catégorie (revue.js)
 * @param {number} e.evalAvant @param {number} e.evalApres évaluations (pions, point de vue des Blancs)
 * @param {string} e.meilleurUci @param {string[]} e.pvAvant @param {string[]} e.pvApres
 * @param {'w'|'b'} e.joueur couleur du joueur humain
 * @param {string} e.nomAdversaire
 * @param {object} textes contenu de donnees/pedagogie/commentaires.json
 */
export function commenter(e, textes) {
  const { coup } = e;
  const camp = coup.couleur;
  const autre = camp === 'w' ? 'b' : 'w';
  const meilleurCoup = jouerUci(coup.fenAvant, e.meilleurUci);
  const reponseCoup = jouerUci(coup.fenApres, e.pvApres && e.pvApres[0]);
  const meilleur = meilleurCoup ? sanVersFrancais(meilleurCoup.san) : null;
  const reponse = reponseCoup ? sanVersFrancais(reponseCoup.san) : null;
  const estMat = new Chess(coup.fenApres).isCheckmate();
  const mauvais = ['imprecision', 'erreur', 'gaffe'].includes(e.categorie);
  const lignes = [];
  let raison = null;
  let fleche = null;

  // ——— Coup de l'adversaire ———
  if (camp !== e.joueur) {
    const t = textes.adversaire;
    if (estMat) return { lignes: [remplir(t.mat_final, { nom: e.nomAdversaire })], fleche: null, raison: 'mat' };
    if (mauvais) {
      const leger = e.categorie === 'imprecision';
      if (reponse) {
        lignes.push(remplir(leger ? t.imprecision_punir : t.erreur_punir, { nom: e.nomAdversaire, reponse }));
        fleche = { de: reponseCoup.from, vers: reponseCoup.to };
      } else lignes.push(remplir(leger ? t.imprecision : t.erreur_generale, { nom: e.nomAdversaire }));
      raison = 'erreur-adversaire';
    } else lignes.push(remplir(t.bon, { nom: e.nomAdversaire }));
    return { lignes, fleche, raison };
  }

  // ——— Coup du joueur ———
  const t = textes.joueur;
  const P = textes.pieces;
  if (estMat) return { lignes: [t.mat_final], fleche: null, raison: 'mat' };
  const matAvant = matPour(e.evalAvant, camp);
  const matAdverse = matPour(e.evalApres, autre);
  if (meilleurCoup) fleche = { de: meilleurCoup.from, vers: meilleurCoup.to };

  if (mauvais) {
    const enPrise = piecesEnPrise(coup.fenApres, camp)[0];
    const gratuite = piecesEnPrise(coup.fenAvant, autre)[0];
    if (matAdverse) {
      lignes.push(remplir(t.mat_permis, { n: matAdverse, suite: suiteEnFrancais(coup.fenApres, e.pvApres, matAdverse * 2 - 1) }));
      raison = 'mat-permis';
    } else if (matAvant && !matPour(e.evalApres, camp)) {
      lignes.push(remplir(t.mat_rate, { n: matAvant, suite: suiteEnFrancais(coup.fenAvant, e.pvAvant, matAvant * 2 - 1) }));
      raison = 'mat-rate';
    } else if (enPrise && enPrise.gain >= 2 && reponseCoup && reponseCoup.to === enPrise.case) {
      const p = P[enPrise.piece];
      lignes.push(remplir(t.piece_en_prise, {
        piece: majuscule(p.ton), case: enPrise.case, protege: p.feminin ? 'protégée' : 'protégé', reponse, pronom: p.feminin ? 'la' : 'le',
      }));
      raison = 'piece-en-prise';
    } else if (gratuite && gratuite.gain >= 2 && meilleurCoup && meilleurCoup.to === gratuite.case) {
      const p = P[gratuite.piece];
      lignes.push(remplir(t.prise_gratuite_manquee, { meilleur, piece: p.un, case: gratuite.case, protege: p.feminin ? 'protégée' : 'protégé' }));
      raison = 'prise-gratuite-manquee';
    } else if (reponse && variationMateriel(coup.fenApres, e.pvApres, 4, camp) <= -2) {
      lignes.push(remplir(t.perte_materiel, { reponse }));
      raison = 'perte-materiel';
    } else if (meilleur && variationMateriel(coup.fenAvant, e.pvAvant, 4, camp) >= 2) {
      lignes.push(remplir(t.gain_manque, { meilleur }));
      raison = 'gain-manque';
    } else {
      lignes.push(e.categorie === 'imprecision' ? t.imprecision : t.erreur_generale);
      raison = 'general';
    }
    if (meilleur) {
      const suite = (e.pvAvant || []).length > 1 ? suiteEnFrancais(coup.fenAvant, e.pvAvant, 4) : '';
      lignes.push(remplir(suite ? t.meilleur_coup_suite : t.meilleur_coup, { meilleur, suite }));
    }
  } else if (e.categorie === 'meilleur') {
    fleche = null; // le coup joué est le meilleur : pas de flèche
    if (matAvant) lignes.push(remplir(t.meilleur_mat, { n: matAvant }));
    else if (coup.roque) lignes.push(t.meilleur_roque);
    else if (coup.prise) lignes.push(t.meilleur_prise);
    else if (coup.san.includes('+')) lignes.push(t.meilleur_echec);
    else lignes.push(t.meilleur_general);
  } else if (e.categorie === 'excellent') {
    lignes.push(meilleur ? remplir(t.excellent_avec, { meilleur }) : t.excellent);
  } else {
    lignes.push(meilleur ? remplir(t.bon_avec, { meilleur }) : t.bon);
  }

  const conseil = conseilOuverture(coup, e.coupPrecedentMemeCamp, e.demiCoup, textes);
  if (conseil) {
    lignes.push(remplir(textes.conseil, { texte: conseil }));
    if (!raison) raison = 'ouverture';
  }
  return { lignes, fleche, raison };
}
