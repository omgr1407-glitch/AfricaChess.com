# Journal des décisions techniques

Format : date — décision — raison. Toute modification du contrat de phase 0 est aussi notée ici.

| Date | Décision | Raison |
|---|---|---|
| 2026-12-05 | Plan de phase 0 validé par le porteur de projet. | Contrat 2.11, point 2. |
| 2026-12-05 | Dépôt utilisé : `omgr1407-glitch/AfricaChess.com` (et non `route-des-rois`). | Le dépôt existait déjà ; F8 est ainsi rempli. |
| 2026-12-05 | JavaScript natif en modules ES, sans framework ni outil de compilation. Le dossier `web/` est servi tel quel. | Budget de téléchargement (A-01), simplicité, même code dans Node (harnais) et dans le navigateur. |
| 2026-12-05 | Bibliothèques : chess.js 1.4.0 (BSD-2) et Stockfish.js 10.0.2 (GPL v3, build WebAssembly de N. Rugg). Fichiers copiés dans `web/vendor/` par `npm run vendor` et versionnés. | F5 (Stockfish 10). Taille mesurée : stockfish.js 62 Ko + stockfish.wasm 367 Ko + chess.js 107 Ko (non compressés). |
| 2026-12-05 | Projet sous GPL v3 (`LICENSE`), textes des licences tierces dans `licences/`. | Contrat 2.11, point 11. |
| 2026-12-05 | Triple répétition et règle des 50 coups : la nulle est **déclarée automatiquement**, sans réclamation. | Simplicité pour un public débutant ; même comportement que la plupart des sites de jeu en ligne. |
| 2026-12-05 | Générateur aléatoire à graine : sfc32 initialisé par splitmix32 (`web/js/commun/hasard.js`), état exportable pour la sauvegarde. | Contrat 2.4 (paramètre `seed`) et 2.8.1, point 3. |
| 2026-12-05 | Tests automatiques avec `node:test` (aucune dépendance). Perft à la profondeur 3 dans `npm test`, profondeur 4 avec `npm run perft:complet`. | La profondeur 4 sur chess.js prend plusieurs dizaines de secondes. |
| 2026-12-05 | Hébergement : page hébergée sur Claude pour l'arrêt 1 (banc d'essai), GitHub Pages ensuite, après fusion dans la branche principale. | F1 ; permet au porteur de projet de mesurer sur le Galaxy A05 sans attendre la fusion. |
| 2026-12-05 | Puzzles du module Fourchette : base Lichess, après ouverture de l'accès réseau à `database.lichess.org` (option a), à l'étape 6. Repli : positions écrites à la main puis vérifiées par script. | Le site est bloqué par le réseau de l'environnement de développement. |
| 2026-12-05 | Navigateur de référence sur le Galaxy A05 : Chrome Android ; Samsung Internet testé en complément. | Valeur par défaut proposée, acceptée. |
| 2026-12-05 | Pas de commande UCI `setoption name Threads` envoyée au moteur. | Le build Stockfish.js 10 est mono-thread (Threads fixé à 1) et cette commande le bloque indéfiniment (constaté sous Node). La table de hachage est fixée à 16 Mo par ce build. |
| 2026-12-05 | Repli automatique sur Stockfish 10 asm.js (957 Ko) si WebAssembly ne démarre pas. Ce fichier n'est chargé qu'en cas d'échec. | Robustesse sur navigateurs anciens ou restreints. |
| 2026-12-05 | Stockfish 17.1 lite mono-thread (7,3 Mo) placé dans `web/vendor/optionnel/`, chargé seulement par un bouton du banc d'essai. | F5 : version récente « lite » mesurée seulement, jamais chargée par le jeu. |
| 2026-12-05 | Revue en 3 passes : passe rapide (30 000 nœuds par position), approfondissement des 3 moments clés, puis passe complète (150 000 nœuds). Évaluations bornées à ±10 pions pour calculer les pertes. | A-03 : moments clés en moins de 60 s, revue complète en moins de 2 min. Budgets à ajuster selon la mesure sur le Galaxy A05. |
| 2026-12-05 | Catégories de coups **provisoires** : meilleur (★, perte ≤ 0,15), bon (✓, ≤ 0,5), imprécision (?!, ≤ 1), erreur (?, ≤ 2,5), gaffe (??). | Le code du prototype « Coach d'échecs » n'a pas été fourni ; à aligner à l'étape 5. |
| 2026-12-05 | A-01 : le poids des fichiers du moteur (chargés par le Worker, invisibles pour la page) est ajouté à partir de leur taille réelle, non compressée (borne haute). | Les mesures de ressources de la page ne voient pas les fichiers chargés par un Worker. |
| 2026-12-05 | Constat : rejouer une partie de 80 demi-coups avec chess.js prend 60 à 90 ms avec un processeur ralenti ×4 (longue tâche). À traiter à l'étape 5 (reprise de partie, revue) : découpage ou calcul dans un Worker. | A-04 : aucune tâche de plus de 50 ms pendant une partie. |
