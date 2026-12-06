# Coût de production d'une notion : la fourchette

Temps réel passé sur la production et la vérification du module Fourchette (contrat 2.7).
Mesure : horodatage du journal de travail de Claude Code (session du 5 au 6 décembre 2026).
Seul le temps de travail effectif est compté : les pauses de plus de 10 minutes sans aucune action sont exclues.

| Tâche | Début (UTC) | Fin (UTC) | Durée | Remarques |
|---|---|---|---|---|
| Lancement de l'étape, accès réseau à database.lichess.org | 05/12 22:20 | 05/12 22:21 | 1 min | Puis interruption de la session (environ 8 h, aucune action). |
| Extraction des puzzles (flux de la base Lichess, filtres) et détecteur de fourchette | 06/12 06:19 | 06/12 06:25 | 6 min | Le téléchargement et le filtrage de la base (≈ 270 Mo compressés) sont inclus. |
| Sélection et vérification des puzzles (tests avant/après, reconnaissance), correctifs du moteur | 06/12 06:25 | 06/12 06:31 | 6 min | 2 défauts de lecture des suites de Stockfish trouvés et corrigés. |
| Leçon, questions, positions de l'application, script de vérification et simulation | 06/12 06:31 | 06/12 06:37 | 6 min | 4 positions écrites à la main refusées par le script, puis corrigées. |
| Logique du module, sauvegarde, journal, tests | 06/12 06:37 | 06/12 06:40 | 3 min | |
| Écran du module, parcours complet dans Chromium (360 px), publication, documentation | 06/12 06:40 | 06/12 06:48 | 8 min | |

**Total : environ 30 minutes de travail effectif de Claude Code** (temps écoulé entre le début et la fin : 8 h 27, dont environ 8 h d'interruption).

**Non compté :** le temps du porteur de projet (relecture, tests sur téléphone) — non mesuré ; le calcul machine
(vérification par Stockfish : environ 15 s pour tout le contenu ; simulation de 120 parties : environ 1 min).

**Pour planifier l'Académie :** une notion du même format coûte donc de l'ordre d'une demi-heure de production
automatique une fois les outils écrits (extraction, détecteur, vérification, écran). Pour une nouvelle notion, il
faudra réécrire le détecteur du motif (ici la fourchette) et la leçon ; les scripts de sélection, de vérification et
l'écran se réutilisent presque tels quels. La relecture humaine de la leçon reste à prévoir et n'est pas comptée ici.
