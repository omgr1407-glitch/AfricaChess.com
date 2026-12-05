import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Partie } from '../../web/js/regles/regles.js';

const ref = JSON.parse(readFileSync(new URL('../../donnees/banc/partie-reference.json', import.meta.url)));

test('historique tenu par Partie identique à celui de chess.js', () => {
  const p = new Partie({ coups: ref.coups });
  assert.deepEqual(p.historique(), p._jeu.history());
  assert.equal(p.nombreDemiCoups(), ref.coups.length);
  p.annulerInterne();
  assert.deepEqual(p.historique(), p._jeu.history());
  const d = p.historiqueDetaille();
  assert.equal(d[0].fenAvant, new Partie().fen());
  assert.equal(d.at(-1).fenApres, p.fen());
});

test('reprise progressive identique à la reprise directe', async () => {
  const etat = new Partie({ coups: ref.coups.slice(0, 41) }).exporter();
  const a = Partie.importer(etat);
  const b = await Partie.importerProgressif(etat, { parMorceau: 5 });
  assert.equal(b.fen(), a.fen());
  assert.deepEqual(b.historique(), a.historique());
  const fin = Partie.importer({ ...etat, finForcee: { raison: 'abandon', resultat: '0-1' } });
  const finB = await Partie.importerProgressif({ ...etat, finForcee: { raison: 'abandon', resultat: '0-1' } });
  assert.deepEqual(finB.etatFin(), fin.etatFin());
});
