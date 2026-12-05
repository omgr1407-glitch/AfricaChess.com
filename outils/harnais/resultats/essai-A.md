# Harnais — essai-A

60 parties. Fins : mat 47, triple-repetition 5, materiel-insuffisant 8.

## A-08 Ordre de force
| Paire | Score | Seuil | Parties | |
|---|---|---|---|---|
| Mme Yao contre M. Brou | 100.0 % | ≥ 75 % | 20 | ✅ |
| Mme Yao contre Fatou | 100.0 % | ≥ 90 % | 20 | ✅ |
| M. Brou contre Fatou | 42.5 % | 55 à 80 % | 20 | ❌ |

## A-09 Signatures de style
| Signature | Mesure | Seuil | |
|---|---|---|---|
| M. Brou : dame sortie avant le coup 4 (Blancs) | 100.0 % (20 parties) | ≥ 80 % | ✅ |
| Mme Yao : structure de Londres (Blancs) | 100.0 % (20 parties) | ≥ 90 % | ✅ |
| Fatou : au moins une pièce laissée en prise | 100.0 % (40 parties) | ≥ 60 % | ✅ |

Pièces laissées en prise par partie (moyenne) : Fatou 5.63 ; M. Brou 5.17 ; Mme Yao 0.13

## A-11 Cohérence des erreurs
- Erreurs sans cause simulée : 0 ✅
- Mme Yao : 93 pertes de plus de 3 pions, dont 36 sans cause « menace non vue » ou « horizon » ❌ (A-fatou-yao-3 c3 (livre, −4.9) ; A-fatou-yao-1 Nbd2 (livre, −5.9) ; A-fatou-yao-1 Bd3 (livre, −6.1) ; A-fatou-yao-5 Nf3 (livre, −3.8) ; A-fatou-yao-7 Nf3 (livre, −8.2))

| Adversaire | Coups | Erreurs + gaffes | Causes des erreurs |
|---|---|---|---|
| Fatou | 1658 | 238 (14.4 %) | menace-non-vue 95, horizon 143 |
| M. Brou | 1621 | 229 (14.1 %) | horizon 147, menace-non-vue 79, livre 3 |
| Mme Yao | 958 | 86 (9.0 %) | menace-non-vue 5, livre 58, horizon 23 |

## Causes de tous les coups
| Adversaire | Causes |
|---|---|
| Fatou | choix-normal 1430, menace-non-vue 205, preference-style 3, aucun-coup-sur 20 |
| M. Brou | livre 26, preference-style 297, menace-non-vue 183, choix-normal 1091, aucun-coup-sur 24 |
| Mme Yao | choix-normal 692, preference-style 94, livre 167, menace-non-vue 5 |

## Temps de décision (machine de développement, pas le téléphone)
| Adversaire | Médiane | 95 % | Max |
|---|---|---|---|
| Fatou | 4.8 ms | 13.1 ms | 99.0 ms |
| M. Brou | 4.9 ms | 15.1 ms | 121.2 ms |
| Mme Yao | 7.6 ms | 24.8 ms | 77.2 ms |
