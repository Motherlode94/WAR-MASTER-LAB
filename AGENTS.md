# Règles du dépôt — WAR MASTER LAB

## Ce dépôt

La mesure d'un fichier audio avant diffusion : loudness intégrée, momentanée, courte durée, plage de loudness, crête vraie, et l'écart à une cible. Une bibliothèque et une ligne de commande, sans dépendance. Il mesure ; il ne modifie pas l'audio.

## Avant de proposer un changement

```sh
npm test     # signaux d'essai EBU Tech 3341 et 3342, lecture WAV, rapport
```

## Interdit ici

- Présenter la mesure comme certifiée : le rapport porte `normativeCertified: false`, et ce champ ne passe à `true` qu'avec une vérification sur les fichiers officiels de l'EBU, citée dans le README (WL-HONEST-001). Les signaux des tests sont synthétisés d'après la spécification.
- Élargir une tolérance pour faire passer un test : les tolérances sont celles de la spécification (WL-TEST-003).
- Changer le schéma du rapport (`warlike.master.report.v2`) sans changer son numéro.
- Fichiers audio dans le dépôt : les tests fabriquent leurs signaux.
- Dépendance d'exécution sans raison écrite (WL-LOCAL-001).

## Autorisations

- Travail sur branche dédiée ; cinq pull requests ouvertes au plus (WL-PR-005).
- Ouvrir une PR, fusionner, modifier `main`, déployer : autorisation explicite du propriétaire (WL-PR-006).

## Règles communes

Ce dépôt suit la bible de production WarLike (dépôt `WarLike-Bible-`). Quand les capacités changent, le README et la version changent dans la même PR (WL-WORK-004).
