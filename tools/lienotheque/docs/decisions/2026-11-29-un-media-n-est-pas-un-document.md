# Un média n'est pas un document, et les pages tournées partent avec lui

**Décidé par Christophe le 29 novembre 2026**, sur l'inventaire en lecture seule du 26 novembre
2026 et la proposition qui l'accompagnait. Porté par le lot `0z duodecies` ; lève la dette **D34**.

Trois tables de `base/` sont rangées par empreinte de document, et `retirer_document` n'en touchait
aucune. La décision donne à chacune sa réponse, et ce n'est pas la même.

## Ce qui est décidé

1. **Les pages tournées à la main partent avec le document.** `base/rotations-pages.json` est
   nettoyée au retrait : la table est **lue et recomposée avant la frontière**, écrite après, et un
   échec d'écriture devient un **reste nommé**, le sixième.
2. **Une empreinte qui n'est qu'un fichier d'accompagnement refuse**, avant toute écriture, avec un
   message qui nomme le fichier. La condition dit bien le média **seul** — ni pointeur, ni travail,
   ni classement, et l'inventaire le nomme —, parce qu'une même empreinte peut légitimement être les
   deux. L'inventaire n'est lu **que dans cette branche**.
3. **Retirer un média est une autre fonction, avec son propre lot.** Rien n'est écrit pour cela
   aujourd'hui.
4. **`base/medias.json` reste intacte**, et le compte rendu du retrait **nomme** les accompagnements
   que plus aucun groupe de dépôt ne revendique. C'est un champ neuf, `accompagnementsRestants`, et
   **non un reste**.
5. **`base/decisions.json` survit à dessein** (UX-03, SYN-07), et ce choix est désormais tenu par
   deux contrôles au lieu de deux phrases de prose.

## Pourquoi les rotations partent, là où les décisions restent

Une rotation n'est pas un jugement sur le contenu : c'est une correction d'affichage attachée à une
**pagination**. Or la table est rangée par empreinte **et par rang de page logique**, sans version ni
compte de pages. Au redépôt du même fichier avec une manière de lire qui découpe les doubles pages —
deux pages logiques par cliché, JOB-03 —, chaque quart de tour tomberait sur une autre page, **en
silence**, et rien dans la table ne permettrait de s'en apercevoir.

Les garder était donc un pari sur l'identité de la pagination que rien ne vérifiait. Les nettoyer
coûte une correction refaite d'un clic par page, sur un document qu'on vient de choisir de retirer.

On ne peut pas non plus clé la table par version : son propre commentaire dit pourquoi — « une
nouvelle reconnaissance automatique ne les écrase pas » — et un retraitement crée une nouvelle
version. **L'autre voie reste ouverte** : garder les rotations en inscrivant un témoin de pagination,
et mettre de côté celles qu'une autre pagination rendrait fausses. Elle est inscrite à la file
(`0z undevicies`) et **ne se traite que si Christophe le demande**.

Une décision humaine, elle, ne dépend d'aucune pagination : elle porte sur un cas, et un document
redéposé doit retrouver les siennes au lieu qu'on les redemande.

## Pourquoi un média refuse, et pourquoi son inventaire reste

Un média déposé reçoit une source et une entrée d'inventaire, **sans pointeur ni travail**. Passé à
`retirer_document`, il n'avait donc rien à perdre — sauf que l'étape de la source le retrouvait par
son nom de fichier et l'**envoyait à la corbeille**, pendant que l'inventaire continuait de le nommer
et que le serveur ANC-05 résolvait encore son chemin. L'écran annonçait « Document retiré ».

Mais l'inventaire, lui, reste : **un média n'appartient pas à un document**, il appartient à un
groupe de dépôt, parfois partagé entre plusieurs. L'effacer d'office retirerait la chose d'un autre.

Ce qui ne pouvait pas rester, c'est le **silence**. Les trois lecteurs de l'inventaire se bornent
tous par un groupe que les **travaux** réclament, et les travaux du document viennent de partir ; le
seul relevé qui cherche ce que plus rien ne nomme, `examples/retrait.rs`, écartait les médias en
bloc. Un fichier que rien ne nomme n'existe pour personne.

## Les mesures qui l'appuient

Relevées en lecture seule le 26 novembre 2026 sur `/Volumes/Macbook Pro/Bibliotheque Musique` :

| | |
|---|---|
| documents actifs | 250 |
| groupes de provenance | 115, dont **113 revendiqués par un seul document** |
| médias inventoriés | 1 868, **9,59 Go** |
| ce qu'un retrait laisserait | **85,0 Mo de médiane**, jusqu'à **183,1 Mo pour 25 fichiers** |
| restes aujourd'hui | **0** — personne n'a encore retiré de document |

Les rotations, dans la même bibliothèque : 3 documents en portent, **0 sans pointeur actif**.

## Ce que la décision ne décide pas

Quatre points en sont sortis, inscrits à la file sans être traités : `0z septdecies` (un document
réimporté seul revient sans ses médias, et rien ne le dit), `0z duodevicies` (retirer un média),
`0z undevicies` (le témoin de pagination, conditionnel), `0z vicies` (les groupes morts qui
s'accumulent dans `provenances`).
