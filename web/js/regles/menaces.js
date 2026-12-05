// Pièces en prise (contrat 2.4, définition de la vigilance) :
// une pièce est en prise si elle est attaquée sans être défendue,
// ou attaquée par une pièce de moindre valeur.
//
// Méthode reprise du prototype « Coach d'échecs » (fonction threats), adaptée
// à chess.js 1.4 : pour chaque prise adverse légale, on la joue, puis on
// regarde si le camp de la victime peut reprendre légalement sur la même case.
// Les clouages sont donc pris en compte. Limites connues : une seule reprise
// examinée (pas d'échanges en chaîne), pas de rayons X.

import { Chess } from '../../vendor/chess.js';

export const VALEURS = Object.freeze({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 });

/**
 * Pièces du camp `victime` que l'adversaire peut gagner dans la position `fen`.
 * Si c'est au camp victime de jouer, on donne le trait à l'adversaire
 * (« coup nul », prise en passant retirée).
 * @param {string} fen
 * @param {'w'|'b'} victime
 * @returns {{ case: string, piece: string, par: string, gain: number, defendue: boolean }[]}
 *          une entrée par case, la meilleure prise, triées par gain décroissant
 */
export function piecesEnPrise(fen, victime) {
  const adversaire = victime === 'w' ? 'b' : 'w';
  const champs = fen.split(' ');
  if (champs[1] !== adversaire) {
    champs[1] = adversaire;
    champs[3] = '-';
  }
  let jeu;
  try {
    jeu = new Chess(champs.join(' '));
  } catch {
    return []; // position impossible après le coup nul : rien à signaler
  }
  const parCase = new Map();
  for (const m of jeu.moves({ verbose: true })) {
    if (!m.captured || m.captured === 'k') continue;
    jeu.move(m);
    const defendue = jeu.moves({ verbose: true }).some((x) => x.to === m.to);
    jeu.undo();
    const gain = defendue ? VALEURS[m.captured] - VALEURS[m.piece] : VALEURS[m.captured];
    if (gain <= 0) continue;
    const actuel = parCase.get(m.to);
    if (!actuel || actuel.gain < gain) {
      parCase.set(m.to, { case: m.to, piece: m.captured, par: m.piece, gain, defendue });
    }
  }
  return [...parCase.values()].sort((a, b) => b.gain - a.gain);
}

/** Valeur matérielle de chaque camp. */
export function materiel(fen) {
  const s = { w: 0, b: 0 };
  for (const rangee of new Chess(fen).board()) {
    for (const p of rangee) if (p) s[p.color] += VALEURS[p.type];
  }
  return s;
}
