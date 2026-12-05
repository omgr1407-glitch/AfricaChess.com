# AfricaChess.com — La Route des Rois

Phase 0 (preuve de valeur) : trois adversaires, une notion pédagogique (la fourchette), mesurés sur téléphone.
Le contrat de travail de la phase 0 fait référence ; les décisions techniques sont dans `docs/decisions.md`.

## Démarrer

```sh
npm install
npm run vendor     # copie chess.js et Stockfish dans web/vendor (déjà versionnés)
npm test           # tests automatiques (à réussir avant chaque livraison)
npm run servir     # jeu sur http://localhost:8080
```

## Organisation

- `web/` : le jeu (dossier statique). Couches : `regles`, `analyse`, `adversaires`, `pedagogie`, `interface`, `stockage`, `journal`, `banc`.
- `donnees/` : adversaires, répliques et contenu pédagogique (JSON).
- `outils/` : harnais de calibrage et vérification du contenu (Node.js, hors du jeu).
- `tests/` : tests automatiques.
- `docs/` : décisions, idées reportées, coût de la notion, protocoles et rapport.

## Licence

GPL v3 (voir `LICENSE`). Stockfish est sous GPL v3, chess.js sous licence BSD à 2 clauses : textes dans `licences/`.
