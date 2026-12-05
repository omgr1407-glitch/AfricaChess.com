import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Partie } from '../../web/js/regles/regles.js';
import { commenter, matPour, suiteEnFrancais } from '../../web/js/pedagogie/commentaires.js';

const textes = JSON.parse(readFileSync(new URL('../../donnees/pedagogie/commentaires.json', import.meta.url)));
const dernier = (coups) => { const p = new Partie({ coups }); const d = p.historiqueDetaille(); return { coup: d.at(-1), precedent: d.at(-3), demiCoup: d.length - 1 }; };

test('mat pour un camp', () => {
  assert.equal(matPour(98, 'w'), 2);
  assert.equal(matPour(98, 'b'), null);
  assert.equal(matPour(-99, 'b'), 1);
  assert.equal(matPour(3.5, 'w'), null);
});

test('pièce laissée en prise : la dame', () => {
  const { coup, precedent, demiCoup } = dernier(['e4', 'e5', 'Qh5', 'Nc6', 'Qxe5+']);
  const r = commenter({ coup, coupPrecedentMemeCamp: precedent, demiCoup, categorie: 'gaffe', evalAvant: 0.3, evalApres: -8,
    meilleurUci: 'f1c4', pvAvant: ['f1c4', 'g7g6'], pvApres: ['c6e5'], joueur: 'w', nomAdversaire: 'Fatou' }, textes);
  assert.equal(r.raison, 'piece-en-prise');
  assert.match(r.lignes[0], /^Ta dame en e5 n'est pas assez protégée : Cxe5 la gagne\.$/);
  assert.match(r.lignes[1], /^Meilleur coup : Fc4 \(suite : Fc4 g6\)\.$/);
  assert.deepEqual(r.fleche, { de: 'f1', vers: 'c4' });
});

test('mat raté', () => {
  // Blancs : Dxf7# possible (berger), le joueur joue a3.
  const { coup, precedent, demiCoup } = dernier(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'a3']);
  const r = commenter({ coup, coupPrecedentMemeCamp: precedent, demiCoup, categorie: 'gaffe', evalAvant: 99, evalApres: -0.5,
    meilleurUci: 'h5f7', pvAvant: ['h5f7'], pvApres: ['f6h5'], joueur: 'w', nomAdversaire: 'Fatou' }, textes);
  assert.equal(r.raison, 'mat-rate');
  assert.equal(r.lignes[0], 'Tu avais un mat en 1 : Dxf7#.');
});

test('meilleur coup : roque, sans flèche', () => {
  const { coup, precedent, demiCoup } = dernier(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']);
  const r = commenter({ coup, coupPrecedentMemeCamp: precedent, demiCoup, categorie: 'meilleur', evalAvant: 0.4, evalApres: 0.4,
    meilleurUci: 'e1g1', pvAvant: ['e1g1'], pvApres: [], joueur: 'w', nomAdversaire: 'Fatou' }, textes);
  assert.equal(r.lignes[0], textes.joueur.meilleur_roque);
  assert.equal(r.fleche, null);
});

test("conseil d'ouverture : dame sortie tôt", () => {
  const { coup, precedent, demiCoup } = dernier(['e4', 'e5', 'Qh5']);
  const r = commenter({ coup, coupPrecedentMemeCamp: precedent, demiCoup, categorie: 'imprecision', evalAvant: 0.4, evalApres: 0,
    meilleurUci: 'g1f3', pvAvant: ['g1f3'], pvApres: ['b8c6'], joueur: 'w', nomAdversaire: 'Fatou' }, textes);
  assert.ok(r.lignes.at(-1).startsWith('Conseil : Sortir la dame trop tôt'), r.lignes.join(' | '));
});

test("erreur de l'adversaire : la punition est montrée", () => {
  const { coup, precedent, demiCoup } = dernier(['e4', 'e5', 'Nf3', 'Qh4']);
  const r = commenter({ coup, coupPrecedentMemeCamp: precedent, demiCoup, categorie: 'gaffe', evalAvant: -0.3, evalApres: 8,
    meilleurUci: 'b8c6', pvAvant: ['b8c6'], pvApres: ['f3h4'], joueur: 'w', nomAdversaire: 'M. Brou' }, textes);
  assert.equal(r.lignes[0], 'M. Brou se trompe ici. Tu pouvais en profiter avec Cxh4.');
  assert.deepEqual(r.fleche, { de: 'f3', vers: 'h4' });
});

test('suite en notation française', () => {
  assert.equal(suiteEnFrancais('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['g1f3', 'b8c6', 'f1c4'], 2), 'Cf3 Cc6');
});

test("imprécision de l'adversaire : formulation plus douce", () => {
  const { coup, precedent, demiCoup } = dernier(['e4', 'Nf6']);
  const r = commenter({ coup, coupPrecedentMemeCamp: precedent, demiCoup, categorie: 'imprecision', evalAvant: 0.3, evalApres: 0.9,
    meilleurUci: 'e7e5', pvAvant: ['e7e5'], pvApres: ['e4e5'], joueur: 'w', nomAdversaire: 'Fatou' }, textes);
  assert.equal(r.lignes[0], 'Coup imprécis de Fatou : e5 en profitait.');
});
