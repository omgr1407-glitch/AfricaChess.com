# Référence : prototype « Coach d'échecs »

Ce dossier contient le code du prototype « Coach d'échecs » (`prototype.html`), construit et testé avant la phase 0 dans un navigateur de bureau, **pas encore sur le Galaxy A05**.

**C'est une référence à lire, pas du code à copier.** Il utilise **chess.js 0.10.3**, alors que le projet utilise **chess.js 1.4.0** (API différente, voir plus bas). Rien de ce dossier ne doit être chargé par le jeu.

Le porteur de projet demande d'en reprendre **uniquement ce qui améliore le jeu**, dans le périmètre du contrat de phase 0. Chaque reprise doit être notée dans `docs/decisions.md`.

---

## 1. Ce qui mérite d'être repris

### 1.1 Catégories de coups fondées sur la chance de gain (étape 5, revue rapide)

Le prototype ne mesure pas la perte en pions. Il mesure la **perte de chance de gain** du joueur qui vient de jouer, ce qui tient compte de la situation : perdre 2 pions à +8 est sans conséquence, perdre 2 pions à égalité est une gaffe.

- Chance de gain des Blancs (formule utilisée par Lichess) : `wp = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`. Un mat vaut 100 ou 0.
- `perte = max(0, wp_avant - wp_après)`, calculée du point de vue du joueur qui a joué le coup.
- Seuils du prototype :

| Catégorie | Symbole | Règle |
|---|---|---|
| Meilleur | ★ | Le coup joué est le meilleur coup du moteur (prioritaire sur les autres règles) |
| Excellent | ! | perte < 2 |
| Bon | ✓ | perte < 5 |
| Imprécision | ?! | perte ≥ 5 |
| Erreur | ? | perte ≥ 10 |
| Gaffe | ?? | perte ≥ 20 |
| Occasion manquée | × | L'adversaire venait de faire une erreur ou une gaffe, et ce coup perd ≥ 7 (sauf gaffe ou meilleur coup) |
| Théorie | T | perte < 5 et séquence présente dans un petit dictionnaire d'ouvertures (10 premiers coups au plus) |
| Brillant | !! | perte < 2, pièce (ni pion ni roi) laissée en prise **volontairement**, d'une valeur supérieure à ce qu'elle a pris, avec un gain de matériel adverse possible ≥ 2, chance de gain après ≥ 45, et pas d'échec au roi adverse |

- Précision d'un coup (formule de Lichess) : `103.1668 * exp(-0.04354 * perte) - 3.1669`, bornée entre 0 et 100. Elle vaut 100 pour le meilleur coup.

À comparer avec les catégories provisoires notées dans `docs/decisions.md` (seuils en pions). Pour la phase 0, **Théorie, Brillant et Occasion manquée sont facultatives** : le contrat demande seulement « catégorie et commentaire ».

### 1.2 Détection d'une pièce en prise : fonction `threats(fen, victime)` (étapes 3 et 5)

C'est **la même définition** que la vigilance du contrat (2.4) : une pièce est en prise si elle est attaquée sans être défendue, ou attaquée par une pièce de moindre valeur.

Méthode du prototype :
1. On donne le trait à l'adversaire de la victime (« coup nul », prise en passant retirée).
2. Pour chaque capture adverse possible (hors roi) : on la joue, puis on regarde si la victime peut **reprendre légalement** sur la même case. Les clouages sont donc pris en compte.
3. Gain = valeur de la pièce prise si elle n'est pas défendue, sinon valeur prise − valeur de l'attaquant. On ne garde que les gains > 0.

Utilisations dans le prototype :
- l'alerte « pièce en prise » ;
- l'explication des gaffes (« Ton cavalier en f3 n'est pas assez protégé : Fxf3 le gagne ») ;
- la détection d'une prise gratuite manquée ;
- la condition de « Brillant ».

**Limites connues :** pas de calcul des échanges en chaîne (une seule reprise est examinée), pas de rayons X. C'est suffisant pour la vigilance d'adversaires faibles. À vérifier pour Mme Yao.

**Point à vérifier avec chess.js 1.4.0 :** la technique du « coup nul » (changer le trait dans la FEN) peut être refusée par la validation de FEN de chess.js 1.x si le roi du camp qui n'a plus le trait est en échec. Vérifier dans la documentation de chess.js 1.4.0 s'il existe une fonction d'attaque de case (par exemple `isAttacked` ou `attackers`) qui éviterait cette manipulation.

### 1.3 Commentaires en français (étape 5)

La fonction `comment()` contient des règles et des textes déjà rédigés. Pour les mauvais coups, les règles sont examinées dans cet ordre :
1. mat permis à l'adversaire (avec la suite) ;
2. mat raté (avec la suite) ;
3. pièce laissée en prise, si la meilleure réponse adverse la prend ;
4. prise gratuite manquée, si le meilleur coup la prend ;
5. perte de matériel dans la suite du moteur (4 demi-coups) ;
6. message général.

On termine par « Meilleur coup : X (suite : …) ».

La fonction `tip()` donne des conseils d'ouverture (10 premiers coups) : dame sortie trop tôt, roi bougé sans roquer, cavalier sur le bord, pion f avancé, même pièce jouée deux fois.

### 1.4 Leçons apprises (à retenir)

- **Une analyse limitée à une profondeur faible peut se tromper gravement.** À la profondeur 13, Stockfish 10 n'a pas vu la combinaison gagnante de Morphy dans l'« Opéra » (16.Db8+ !). L'analyse doit être limitée **par nœuds ou par temps**. C'est conforme au contrat et déjà appliqué dans le banc d'essai.
- **Le meilleur coup du moteur doit toujours être classé « Meilleur »**, même si l'évaluation varie entre deux analyses (bruit de profondeur). Sinon on obtient « Imprécision : … Meilleur coup : (le même coup) ».
- **Bug d'affichage rencontré :** une classe CSS de bouton (`.b`) entrait en conflit avec la classe des pièces noires (`.b`). Les pièces noires s'affichaient comme des boutons. Préfixer les classes des pièces.
- **Glyphes des pièces :** Unicode « plein » (♚♛♜♝♞♟) pour les deux couleurs, suivi de `︎` pour empêcher l'affichage en emoji sur Android. Police « Noto Sans Symbols 2 ». **Ne pas charger de police externe si cela dépasse le budget de A-01** ; à mesurer.

## 2. Correspondance de l'API chess.js 0.10.3 → 1.x

| 0.10.3 (prototype) | 1.x (projet) |
|---|---|
| `in_check()` | `isCheck()` |
| `in_checkmate()` | `isCheckmate()` |
| `in_stalemate()` | `isStalemate()` |
| `in_draw()` | `isDraw()` |
| `in_threefold_repetition()` | `isThreefoldRepetition()` |
| `insufficient_material()` | `isInsufficientMaterial()` |
| `game_over()` | `isGameOver()` |
| `load_pgn(pgn, {sloppy:true})` | `loadPgn(pgn)` (vérifier les options) |
| `move(...)` renvoie `null` si le coup est illégal | `move(...)` **lève une exception** si le coup est illégal : entourer d'un `try/catch` |
| `new Chess(fenInvalide)` | **lève une exception** : à prévoir pour le « coup nul » |

*(À vérifier dans la documentation de chess.js 1.4.0 avant usage.)*

## 3. Ce qu'il ne faut pas reprendre

- L'interface du prototype (onglets, réglages, mise en page) : hors contrat.
- Les niveaux du robot du prototype (Skill Level + coups au hasard) : c'est précisément le modèle abandonné par l'arbitrage (décision n° 4).
- L'analyse plafonnée à la profondeur 13 ou 22 avec un temps fixe : le projet utilise des nœuds.
