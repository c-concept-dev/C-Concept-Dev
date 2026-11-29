# Le lot `0w bis` est fermé sans être fait, et `0w ter` prend sa place

**Décidé par Christophe le 29 novembre 2026**, sur l'inventaire en lecture seule du même jour. Ses
mots :

> « `0w bis` : décision de Christophe. Le lot est fermé sans être fait. Sa raison (le plafond de la
> course à ×1,40) a disparu sur deux courses, sans changement de code, et le levier présente un
> risque pour le détecteur que tu as mesuré. Écris-le dans sa rangée avec tes chiffres, et la
> condition pour le rouvrir : s'il repasse sous ×2 sur une course. »

## Ce qui est décidé

1. **`0w bis` est fermé sans être fait.** Sa rangée reste dans la file, avec ses chiffres et sa
   condition de réouverture : **s'il repasse sous ×2 sur une course**.
2. **Un lot neuf, `0w ter`, prend sa place** : raccourcir le corps du contrôle « n'accuse aucun
   contrôle du dépôt » (lot `0q`), `packages/banc/test/garde-tesseract.test.ts:511`, sans toucher à
   son délai. Inscrit sans être traité, avec son inventaire.

## Pourquoi `0w bis` tombe

**Sa raison était un seul relevé.** Le ×1,40 du 18 novembre 2026 — 3 567 ms de corps pour un délai
de 5 000, sur le coureur macOS — faisait de ce contrôle le plafond de la course. Les deux courses
suivantes, sur le même contrôle :

| course | coureur macOS | coureur Ubuntu |
|---|---|---|
| 18 novembre | **×1,40** — 3 567 ms | — |
| 25 novembre, `45686191359` | **×2,57** — 1 943 ms | **×4,55** — 1 099 ms |
| 29 novembre, `46292520488` | **×4,33** — 1 156 ms | **×3,53** — 1 418 ms |

**Jamais sous ×2** : la règle de placement que la rangée portait — « en tête si la prochaine course
le remet sous ×2, sinon ici » — n'a pas été remplie, deux fois de suite.

**Et rien du code n'a changé** : `outils/ingestion/src/voie-oracle.ts` date du 15 novembre
(`3d2f566c`), son fichier de contrôle du 8 novembre (`653b2770`),
`outils/images/src/pixels.ts` du 29 octobre. Le corps n'a pas été raccourci ; **c'est le coureur
qui a varié d'un facteur 3,1 sur le même code**, là où le § 4.5 documentait ×1,6.

En local, le corps a même **grandi** : ×8,87 (564 ms) le 18 novembre, **×7,79 (642 ms)** le
29 novembre. Il reste la 20ᵉ marge la plus serrée sur 1 398 contrôles chronométrés, et **0,116 %**
du corps de la course : le raccourcir ne gagnerait pas une seconde de mur.

## Et pourquoi son levier ne se prend pas à la légère

Baisser le papier de la fixture de 595 × 842 à 595 × 200 divise par 4,2 la surface rendue, et la
mesure du 18 novembre montrait les assertions intactes. Mais l'inventaire du 29 novembre a trouvé
deux risques que la rangée ne nommait pas :

- **les bornes du détecteur sont relatives.** Les formes sont normalisées par la taille de l'image
  (`voie-oracle.ts:991-994`) et `COTE_MINIMAL = 0,004` / `COTE_MAXIMAL = 0,15`
  (`packages/noyau/src/marques-recurrentes.ts:73`) portent sur une fraction du côté. Diviser la
  hauteur du papier par 4,2 **multiplie par 4,2** la hauteur relative de tout ce qui est dessiné :
  une ligne de prose passe de 0,0143 à 0,060. Elle reste sous le plafond, mais ce qui tranche est
  la granularité de `formesSombres`, qui n'a pas été mesurée ;
- **`prose(700)` tombe hors d'une page de 200 de haut.** Dix pages blanches, et le contrôle
  cesserait de prouver qu'une prose ordinaire ne devient pas une marque.

## Ce que `0w ter` vise, et ce qui le justifie

Deux faits, et non un relevé :

- sur le coureur Ubuntu du 29 novembre, **×2,91** (1 716 ms) et **×2,94** (1 702 ms) — les deux
  seules marges sous ×3 de la course ;
- en local, un corps qui grandit **de façon régulière** : 1 119 ms (21 novembre), 1 154 ms
  (25 novembre), 1 192 ms (29 novembre), pour un délai inchangé de 5 000.

La différence avec `0w bis` est là, et elle est de méthode : la décision du 11 novembre 2026 veut
qu'**un lot inscrit sur un chiffre non confirmé soit un lot inventé**. `0w bis` reposait sur un
chiffre unique, que deux courses ont démenti. `0w ter` repose sur **trois relevés locaux de même
sens**, que la pente — non le franchissement d'un seuil — rend lisibles.

## Ce que cette décision ne tranche pas

L'inventaire de `0w ter` a établi que **la croissance du corps n'est pas celle du dépôt** : entre
le 25 et le 29 novembre, l'entrée du contrôle n'a pas bougé d'un fichier, d'un import ni d'une
définition, et le corps a tout de même grandi de 3,3 %. Trois relevés espacés de 35 et 38 ms
roulent sous un bruit de charge mesuré à **1,73** (entrée 71 du registre : 1 868 ms sous charge
contre 1 082 ms lancé seul). La date où la marge passerait sous ×3 — **mi-janvier 2027** par trois
extrapolations convergentes — est donc **une arithmétique, et non une prévision**. Ce que le lot
devra trancher avant tout geste : si la pente est celle du code ou celle de la machine.
