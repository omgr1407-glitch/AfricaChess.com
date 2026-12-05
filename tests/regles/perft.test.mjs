// Comptage de coups (perft) sur les 6 positions de référence
// (valeurs publiées sur chessprogramming.org, « Perft Results »).
// Sert de référence pour chess.js, puis pour tout générateur maison
// (contrat 2.6 et 2.8.1, point 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { perft } from '../../web/js/regles/regles.js';
import { POSITIONS_PERFT } from '../perft/positions-perft.mjs';

const PROFONDEUR_MAX = Number(process.env.PERFT_PROFONDEUR || 3);

for (const { nom, fen, attendus } of POSITIONS_PERFT) {
  test(`perft chess.js : ${nom} jusqu'à la profondeur ${PROFONDEUR_MAX}`, () => {
    for (let d = 1; d <= PROFONDEUR_MAX; d++) assert.equal(perft(fen, d), attendus[d - 1], `profondeur ${d}`);
  });
}
