// Parties aléatoires sans erreur : 4 lots × 250 = 1 000 parties (contrat 2.8.1, point 1).
// Vérifie à chaque coup des invariants que chess.js doit respecter,
// et à la fin de chaque partie la cohérence de l'état de fin et du PGN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../web/vendor/chess.js';
import { Partie, RAISONS_FIN } from '../../web/js/regles/regles.js';
import { Hasard } from '../../web/js/commun/hasard.js';

const MAX_DEMI_COUPS = 400;

/**
 * Joue un lot de parties aléatoires. Les 1 000 parties sont réparties en
 * 4 lots de 250 (fichiers lot-1 à lot-4) que node:test exécute en parallèle.
 */
export function lotDeParties(numeroLot, NB_PARTIES = Number(process.env.NB_PARTIES || 250)) {
test(`lot ${numeroLot} : ${NB_PARTIES} parties aléatoires sans erreur`, () => {
  const h = new Hasard(`parties-aleatoires-${numeroLot}`);
  const fins = {};
  for (let n = 0; n < NB_PARTIES; n++) {
    const p = new Partie();
    let demiCoups = 0;
    while (!p.estTerminee() && demiCoups < MAX_DEMI_COUPS) {
      // SAN plutôt que coups détaillés : les objets détaillés de chess.js sont coûteux.
      const legaux = p.sanLegaux();
      assert.ok(legaux.length > 0, `partie ${n} : aucun coup légal mais partie non terminée`);
      const trait = p.trait();
      // Préférer parfois les prises et promotions pour atteindre des finales.
      const prises = legaux.filter((san) => san.includes('x') || san.includes('='));
      const san = prises.length && h.chance(0.5) ? h.choisir(prises) : h.choisir(legaux);
      const joue = p.jouer(san);
      assert.equal(joue.couleur, trait);
      demiCoups++;
      // Le camp qui vient de jouer ne doit jamais laisser son roi en prise.
      const adversaire = trait === 'w' ? 'b' : 'w';
      assert.equal(p.attaquants(p.caseRoi(trait), adversaire).length, 0, `partie ${n} : roi laissé en échec`);
      // Toutes les 10 demi-coups : la position rechargée depuis la FEN a les mêmes coups légaux.
      if (demiCoups % 10 === 0 && !p.estTerminee()) {
        const recharge = new Partie({ fen: p.fen() });
        assert.deepEqual(new Set(recharge.sanLegaux()), new Set(p.sanLegaux()));
      }
    }
    const fin = p.etatFin();
    if (fin.terminee) {
      fins[fin.raison] = (fins[fin.raison] || 0) + 1;
      if (fin.raison === RAISONS_FIN.MAT) {
        assert.ok(p.enEchec());
        assert.equal(fin.resultat, p.trait() === 'w' ? '0-1' : '1-0');
      }
      if (fin.raison === RAISONS_FIN.PAT) assert.ok(!p.enEchec());
      if (fin.raison === RAISONS_FIN.MAT || fin.raison === RAISONS_FIN.PAT) {
        assert.equal(new Chess(p.fen()).moves().length, 0);
      }
    } else {
      fins['limite'] = (fins['limite'] || 0) + 1;
    }
    // Aller-retour PGN et sauvegarde.
    const relu = new Chess();
    relu.loadPgn(p.pgn());
    assert.equal(relu.fen(), p.fen(), `partie ${n} : PGN relu différent`);
    assert.equal(Partie.importer(p.exporter()).fen(), p.fen());
  }
  console.log('Fins de partie :', JSON.stringify(fins));
  // Les parties aléatoires doivent couvrir plusieurs types de fin.
  for (const r of [RAISONS_FIN.MAT, RAISONS_FIN.MATERIEL]) assert.ok(fins[r] > 0, `aucune fin par ${r}`);
});
}
