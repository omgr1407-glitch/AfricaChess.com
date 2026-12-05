# Harnais — essai-A3

120 parties. Fins : mat 114, triple-repetition 6.

## A-08 Ordre de force
| Paire | Score | Seuil | Parties | |
|---|---|---|---|---|
| Mme Yao contre M. Brou | 97.5 % | ≥ 75 % | 40 | ✅ |
| Mme Yao contre Fatou | 100.0 % | ≥ 90 % | 40 | ✅ |
| M. Brou contre Fatou | 95.0 % | 55 à 80 % | 40 | ❌ |

## A-09 Signatures de style
| Signature | Mesure | Seuil | |
|---|---|---|---|
| M. Brou : dame sortie avant le coup 4 (Blancs) | 75.0 % (40 parties) | ≥ 80 % | ❌ |
| Mme Yao : structure de Londres (Blancs) | 100.0 % (40 parties) | ≥ 90 % | ✅ |
| Fatou : au moins une pièce laissée en prise | 98.8 % (80 parties) | ≥ 60 % | ✅ |

Pièces laissées en prise par partie (moyenne) : Fatou 4.83 ; M. Brou 1.96 ; Mme Yao 0.06

## A-11 Cohérence des erreurs
- Erreurs sans cause simulée : 0 ✅
- Mme Yao : 56 pertes de plus de 3 pions, dont 6 sans cause « menace non vue » ou « horizon » ❌ (A-fatou-yao-3 e3 (livre, −3.1) ; A-brou-yao-0 Bf5 (livre, −3.3) ; A-brou-yao-14 Bf5 (livre, −4.3) ; A-brou-yao-16 Bf5 (livre, −3.9) ; A-brou-yao-26 Bf5 (livre, −3.3))

| Adversaire | Coups | Erreurs + gaffes | Causes des erreurs |
|---|---|---|---|
| Fatou | 1898 | 333 (17.5 %) | horizon 212, menace-non-vue 121 |
| M. Brou | 2409 | 425 (17.6 %) | livre 8, horizon 410, menace-non-vue 7 |
| Mme Yao | 2084 | 198 (9.5 %) | horizon 159, livre 39 |

## Causes de tous les coups
| Adversaire | Causes |
|---|---|
| Fatou | choix-normal 1509, menace-non-vue 346, aucun-coup-sur 40, preference-style 3 |
| M. Brou | choix-normal 1633, preference-style 563, livre 56, menace-non-vue 88, aucun-coup-sur 69 |
| Mme Yao | choix-normal 1569, preference-style 239, livre 271, aucun-coup-sur 5 |

## Temps de décision (machine de développement, pas le téléphone)
| Adversaire | Médiane | 95 % | Max |
|---|---|---|---|
| Fatou | 4.9 ms | 14.5 ms | 69.9 ms |
| M. Brou | 4.6 ms | 11.4 ms | 75.4 ms |
| Mme Yao | 11.1 ms | 49.2 ms | 156.1 ms |
