// Notation française pour l'affichage uniquement.
// Les données restent en SAN anglaise (K, Q, R, B, N).

const VERS_FRANCAIS = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
const NOMS_PIECES = { k: 'roi', q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion' };

/** 'Nf3' → 'Cf3', 'exd8=Q+' → 'exd8=D+', 'O-O' → 'O-O'. */
export function sanVersFrancais(san) {
  return san.replace(/[KQRBN]/g, (l) => VERS_FRANCAIS[l]);
}

/** Nom français d'une pièce à partir de sa lettre chess.js ('n' → 'cavalier'). */
export function nomPiece(type) {
  return NOMS_PIECES[type] || type;
}

/** Liste de coups SAN → texte numéroté en français : « 1. e4 e5 2. Cf3 ». */
export function listeEnFrancais(sans, { premierNumero = 1, traitAuxNoirs = false } = {}) {
  const morceaux = [];
  let num = premierNumero;
  let i = 0;
  if (traitAuxNoirs && sans.length) {
    morceaux.push(`${num}… ${sanVersFrancais(sans[0])}`);
    num++;
    i = 1;
  }
  for (; i < sans.length; i += 2) {
    const blanc = sanVersFrancais(sans[i]);
    const noir = i + 1 < sans.length ? ' ' + sanVersFrancais(sans[i + 1]) : '';
    morceaux.push(`${num}. ${blanc}${noir}`);
    num++;
  }
  return morceaux.join(' ');
}
