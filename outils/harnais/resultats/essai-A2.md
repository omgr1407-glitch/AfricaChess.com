# Harnais — essai-A2

120 parties. Fins : mat 95, triple-repetition 13, materiel-insuffisant 12.

## A-08 Ordre de force
| Paire | Score | Seuil | Parties | |
|---|---|---|---|---|
| Mme Yao contre M. Brou | 100.0 % | ≥ 75 % | 40 | ✅ |
| Mme Yao contre Fatou | 100.0 % | ≥ 90 % | 40 | ✅ |
| M. Brou contre Fatou | 46.3 % | 55 à 80 % | 40 | ❌ |

## A-09 Signatures de style
| Signature | Mesure | Seuil | |
|---|---|---|---|
| M. Brou : dame sortie avant le coup 4 (Blancs) | 95.0 % (40 parties) | ≥ 80 % | ✅ |
| Mme Yao : structure de Londres (Blancs) | 97.5 % (40 parties) | ≥ 90 % | ✅ |
| Fatou : au moins une pièce laissée en prise | 98.8 % (80 parties) | ≥ 60 % | ✅ |

Pièces laissées en prise par partie (moyenne) : Fatou 5.01 ; M. Brou 4.94 ; Mme Yao 0.09

## A-11 Cohérence des erreurs
- Erreurs sans cause simulée : 0 ✅
- Mme Yao : 10 pertes de plus de 3 pions, dont 2 sans cause « menace non vue » ou « horizon » ❌ (A-fatou-yao-3 c3 (livre, −5.1) ; A-fatou-yao-25 c3 (livre, −5.5))

| Adversaire | Coups | Erreurs + gaffes | Causes des erreurs |
|---|---|---|---|
| Fatou | 3336 | 459 (13.8 %) | menace-non-vue 170, horizon 289 |
| M. Brou | 3262 | 452 (13.9 %) | horizon 301, menace-non-vue 145, livre 6 |
| Mme Yao | 1654 | 72 (4.4 %) | horizon 23, menace-non-vue 6, livre 43 |

## Causes de tous les coups
| Adversaire | Causes |
|---|---|
| Fatou | choix-normal 2928, menace-non-vue 374, preference-style 7, aucun-coup-sur 27 |
| M. Brou | livre 54, preference-style 627, menace-non-vue 356, choix-normal 2186, aucun-coup-sur 39 |
| Mme Yao | choix-normal 1176, preference-style 146, livre 325, menace-non-vue 6, aucun-coup-sur 1 |

## Temps de décision (machine de développement, pas le téléphone)
| Adversaire | Médiane | 95 % | Max |
|---|---|---|---|
| Fatou | 4.9 ms | 12.2 ms | 82.4 ms |
| M. Brou | 5.1 ms | 14.2 ms | 110.9 ms |
| Mme Yao | 9.0 ms | 30.0 ms | 87.7 ms |
