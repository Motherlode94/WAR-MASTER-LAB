# WAR-MASTER-LAB

Mesure la loudness d'un morceau avant diffusion : **loudness intégrée, maxima momentané et court terme, plage de loudness et crête vraie**, selon ITU-R BS.1770 et EBU R 128. Module JavaScript sans dépendance et outil en ligne de commande. Version 0.2.0.

Il mesure, il ne modifie rien : pas de mastering automatique, pas de limiteur.

## Mesurer un fichier

Node.js 22 ou plus récent, rien à installer.

```sh
node bin/war-master-lab.mjs morceau.wav
node bin/war-master-lab.mjs morceau.wav --cible -14 --plafond -1
node bin/war-master-lab.mjs morceau.wav --json
```

```
morceau.wav — stéréo, 48000 Hz, 24 bits, 212.4 s
  Loudness intégrée      -9.8 LUFS
  Court terme maximal    -7.1 LUFS
  Momentané maximal      -5.6 LUFS
  Plage de loudness      6.2 LU
  Crête vraie (estimée)  0.3 dBTP
  Crête échantillon      0.0 dBFS
  Cible -14 LUFS : gain de -4.2 dB, crête vraie ensuite -3.9 dBTP.
```

(Exemple de présentation ; les chiffres ne viennent pas d'un vrai morceau.)

`--cible` indique le gain qu'il faudrait pour atteindre une loudness, et prévient si ce gain ferait dépasser le plafond de crête vraie. Le fichier n'est jamais réécrit.

Fichiers lus : WAV mono ou stéréo, de 32 à 192 kHz, entiers 8, 16, 24 ou 32 bits, flottants 32 ou 64 bits, en-tête simple ou étendu.

## Dans du code

```js
import {measurePCM, againstTarget} from './src/measure.mjs';
import {decodeWav} from './src/wav.mjs';

const report = measurePCM(decodeWav(bytes));      // ou tout objet {sampleRate, numberOfChannels, length, getChannelData(i)}
const advice = againstTarget(report, -14, -1);    // gain, crête vraie après gain, dépassement du plafond
```

Un `AudioBuffer` du navigateur convient tel quel à `measurePCM`.

## Ce qui est vérifié

`npm test` fabrique les signaux d'essai décrits dans les spécifications EBU et exige les tolérances qu'elles fixent.

| Spécification | Cas couverts | Tolérance exigée |
| --- | --- | --- |
| EBU Tech 3341, loudness intégrée | 1 à 5 | ±0,1 LU |
| EBU Tech 3341, court terme | 9, 10 | ±0,1 LU |
| EBU Tech 3341, momentané | 12, 13 | ±0,1 LU |
| EBU Tech 3341, crête vraie | 15 à 23 | +0,2 / −0,4 dB |
| EBU Tech 3342, plage de loudness | 1 à 4 | ±1 LU |

S'y ajoutent le mono à pleine échelle (−3,01 LKFS, BS.1770), les fréquences de 44,1 et 96 kHz, le silence, et la lecture des WAV.

## Ce qui ne l'est pas

- **Pas de certification.** Les cas EBU qui demandent les enregistrements de programmes de l'EBU (3341 cas 7 et 8, 3342 cas 5 et 6) et l'audio 5.0 (3341 cas 6) ne sont pas couverts ; les rapports portent `normativeCertified: false`.
- **Les signaux d'essai sont synthétisés ici** d'après le tableau des spécifications, pas téléchargés depuis l'EBU.
- **La crête vraie est une estimation** par interpolation 4× ; les cas 15 à 23 la bornent, un signal quelconque peut s'en écarter davantage.
- **Aucun vrai morceau n'a servi de référence** : la comparaison avec un autre mesureur sur de la musique reste à faire.
- Mono et stéréo uniquement. Les cas pour appareils de mesure en direct (3341 cas 11 et 14) ne s'appliquent pas à un outil sur fichier.

## Origine

Le filtrage K et le fenêtrage viennent de `dist/audio-loudness.js` de WarLike-Studio (commit `6c59607`). Deux écarts depuis : les maxima momentané et court terme sont cherchés sur toutes les positions de fenêtre et non sur une grille de 100 ms (la grille faisait échouer le cas 13 de 0,45 LU), et la plage de loudness est ajoutée.
