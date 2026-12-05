# Comparaison des approches A et B (étape 4)

Harnais : 200 parties par paire, 600 parties par approche, couleurs alternées,
graines enregistrées. Résultats complets : `outils/harnais/resultats/A-200.md`
et `B-200.md` ; journaux bruts (non versionnés) : `outils/harnais/resultats/brut/`.

- **Approche A** : moteur maison (alpha-bêta à la profondeur du personnage).
- **Approche B** : Stockfish 10 en MultiPV 5, limité en nœuds.
- Les deux passent par le **même** modèle d'adversaire (livre, style, hasard, vigilance).

## Réglages utilisés

| Adversaire | A : profondeur | B : nœuds | Vigilance | Hasard | Livre |
|---|---|---|---|---|---|
| Fatou | 1 | 300 | 0,35 | 0,6 | aucun |
| M. Brou | 1 | 1 500 | 0,8 | 0,3 | 4 coups, tolérance 2,0 |
| Mme Yao | 3 | 5 000 | 0,92 | 0,15 | 10 coups, tolérance 1,0 |

## A-08 Ordre de force

| Paire | Seuil | A | B |
|---|---|---|---|
| Mme Yao contre M. Brou | ≥ 75 % | 100,0 % ✅ | 94,8 % ✅ |
| Mme Yao contre Fatou | ≥ 90 % | 100,0 % ✅ | 96,5 % ✅ |
| M. Brou contre Fatou | 55 à 80 % | 59,3 % ✅ | 73,5 % ✅ |

## A-09 Signatures de style

| Signature | Seuil | A | B |
|---|---|---|---|
| M. Brou : dame sortie avant son 4e coup (Blancs) | ≥ 80 % | 99,5 % ✅ | 100,0 % ✅ |
| Mme Yao : structure de Londres (Blancs) | ≥ 90 % | 93,0 % ✅ | 100,0 % ✅ |
| Fatou : au moins une pièce laissée en prise | ≥ 60 % | 98,8 % ✅ | 95,3 % ✅ |
| Pièces laissées en prise par partie (Fatou / M. Brou / Mme Yao) | — | 4,47 / 3,31 / 0,06 | 4,59 / 2,40 / 0,63 |

## A-11 Cohérence des erreurs

| Mesure | A | B |
|---|---|---|
| Erreurs sans cause simulée | 0 ✅ | 0 ✅ |
| Mme Yao : pertes de plus de 3 pions | 50 | 352 |
| … dont sans cause « menace non vue » ou « horizon » | 0 ✅ | 0 ✅ |
| Part d'erreurs et de gaffes (Fatou / M. Brou / Mme Yao) | 13,2 % / 12,1 % / 4,6 % | 17,1 % / 15,6 % / 10,7 % |

## A-02 Temps d'un coup

| Adversaire | Machine de dév., harnais A (médiane / max) | Machine de dév., harnais B (médiane / max) | Galaxy A05 |
|---|---|---|---|
| Fatou | 5,0 ms / 117 ms | 14,5 ms / 129 ms | non mesuré |
| M. Brou | 5,5 ms / 158 ms | 18,0 ms / 189 ms | non mesuré |
| Mme Yao | 10,4 ms / 143 ms | 22,7 ms / 172 ms | non mesuré |

**Galaxy A05 : non mesuré.** Le 5 décembre 2026, le banc v3 a tourné plus de 30 minutes sur le
téléphone sans donner de résultat (cause inconnue : aucune erreur affichée). Le porteur de projet a
choisi de passer à la suite. Le banc a depuis un délai de garde de 30 s par coup, pour afficher une
erreur au lieu d'attendre sans fin. Mesure à refaire avant le test humain (étape 7).

Le temps sur le Galaxy A05 se mesure avec le banc v3 (section « Temps d'un coup de
chaque adversaire »). Dans la visionneuse Claude, sur la machine de développement,
le banc v3 donne une médiane de 7 à 25 ms et un maximum de 116 ms, sans aucune
longue tâche sur le fil principal.

## Lecture honnête

1. **Les deux approches atteignent A-08, A-09 et A-11** avec ces réglages.
2. **A-08 : l'approche A écrase les écarts.** Mme Yao gagne 100 % de ses parties
   contre les deux autres : l'écart de force entre la profondeur 1 et la profondeur 3
   est très grand. L'approche B donne un ordre de force plus nuancé.
3. **A-11 passe dans les deux cas, mais le critère est peu exigeant.** Toute erreur
   jouée par choix normal est classée « horizon ». Avec l'approche B, Mme Yao fait
   7 fois plus de grosses pertes que dans l'approche A (352 contre 50 ; 3,5 fois plus par coup joué, car ses parties sont plus longues) : à 5 000 nœuds,
   les scores de Stockfish sont instables, et la référence (Stockfish à 20 000 nœuds)
   n'est pas d'accord avec eux. Ces erreurs ont toutes une cause enregistrée, mais un
   joueur humain les verra peut-être comme des coups « bizarres » plutôt que comme les
   erreurs d'une professeure prudente. Seul le test humain (A-10) peut le dire.
4. **Tous ces chiffres viennent de parties entre personnages**, pas contre des
   humains. La force réelle face à un débutant n'est pas mesurée.
5. Les réglages de M. Brou (vigilance, hasard, nœuds) ont été choisis sur des essais
   de 60 parties, puis confirmés sur 200 parties par paire.
