/** Lot `0p` — **le profil d'un document se calcule à un seul endroit** (OUT-03).
 *
 *  ## Le défaut que ce garde-fou existe pour empêcher
 *
 *  Les qualités de lecture d'un document, les pages qui s'y détachent, leurs voisines et la norme
 *  de fiabilité formaient un calcul **écrit dans le chemin du texte**. Les deux bancs qui mesurent
 *  cette règle en portaient chacun une copie, l'un jusqu'à recopier la médiane mot pour mot.
 *
 *  Mesuré le 30 novembre 2026 : les deux copies passaient au juge une **suite de nombres** là où
 *  il attend des pages. En JavaScript, `essai.mots >= mediane([undefined])` est faux pour tous les
 *  essais : les deux bancs ne déclenchaient donc **jamais** rien, et leur « zéro page déclenchée »
 *  n'était pas un résultat mais l'ombre de leur copie. Rien ne le disait — `mesures/` n'était lu
 *  par aucun typage.
 *
 *  **Un banc qui recopie la production finit par mesurer sa copie.** Mot de Christophe, le
 *  30 novembre 2026, et c'est la raison de ce contrôle.
 *
 *  ## Ce qu'il vérifie, et pourquoi ainsi
 *
 *  Deux choses, parce qu'une seule laisserait la porte ouverte :
 *
 *  1. **les appelants appellent.** Le chemin du texte et les deux bancs nomment
 *     `profilDuDocument`. Un banc qui cesserait de l'appeler recommencerait son calcul ailleurs ;
 *  2. **personne d'autre n'écrit une médiane de qualités.** Un fichier qui parle de qualités de
 *     lecture et qui prend le milieu d'une suite triée refait la norme du document.
 *
 *  La seconde est volontairement large : elle n'exige pas de reconnaître une copie exacte, mais
 *  interdit le **geste**. Le vocabulaire de la qualité de lecture est nommé, et la médiane se
 *  reconnaît à son idiome — le milieu d'une longueur. Les deux doivent se trouver dans le même
 *  fichier : le dépôt prend par ailleurs des médianes de largeurs, de hauteurs, de poids et de
 *  durées, qui ne sont pas en cause et qu'une règle sur le seul idiome aurait toutes accusées. */

/** Le seul fichier où une médiane de qualités a sa place. */
export const SOURCE_DU_PROFIL = "packages/noyau/src/pages-mal-tournees.ts";

/** Ceux qui doivent appeler le profil plutôt que de le refaire : la production, et les deux
 *  bancs qui mesurent cette règle. Nommés un à un — une liste déduite d'un motif se serait
 *  vidée le jour où un banc change de nom, et le garde-fou serait resté vert. */
export const APPELANTS: readonly string[] = Object.freeze([
  "outils/ingestion/src/texte.ts",
  "outils/ingestion/mesures/ce-que-le-redressement-coute.ts",
  "outils/ingestion/mesures/la-norme-de-fiabilite.ts",
]);

/** Ce garde-fou et son contrôle, qui citent forcément les deux motifs qu'ils cherchent.
 *
 *  Nommés, et deux seulement : sans cette exception, le contrôle s'accuserait lui-même dès qu'il
 *  fabrique une situation à éprouver. Un contrôle vérifie que cette liste est exactement celle-ci. */
export const EXEMPTES_DU_RELEVE: readonly string[] = Object.freeze([
  "packages/banc/src/le-profil-du-document-est-unique.ts",
  "packages/banc/test/le-profil-du-document-est-unique.test.ts",
]);

/** Le vocabulaire qui dit qu'un fichier raisonne sur la **qualité de lecture** des pages. */
export const MOTS_DE_QUALITE: readonly string[] = Object.freeze([
  "qualiteDeLecture",
  "pagesQuiLisentMal",
  "qualites",
  "profilDuDocument",
  "norme",
]);

const vocabulaire = new RegExp(`\\b(${MOTS_DE_QUALITE.join("|")})\\b`, "u");

/** L'idiome de la médiane : le milieu d'une longueur, indexé sur place ou gardé de côté. */
const milieuDUneLongueur = /Math\.floor\(\s*[A-Za-z_$][\w$]*\.length \/ 2\s*\)/u;

/** Le fichier raisonne-t-il sur la qualité de lecture des pages ? */
export function parleDeQualite(texte: string): boolean {
  return vocabulaire.test(texte);
}

/** Le fichier prend-il le milieu d'une suite ? */
export function ecritUneMediane(texte: string): boolean {
  return milieuDUneLongueur.test(texte);
}

/** Les fichiers qui refont une médiane de qualités, hors de celui qui la définit. */
export function medianesDeQualiteHorsSource(
  fichiers: readonly (readonly [chemin: string, texte: string])[],
): readonly string[] {
  return fichiers
    .filter(([chemin]) => chemin !== SOURCE_DU_PROFIL && !EXEMPTES_DU_RELEVE.includes(chemin))
    .filter(([, texte]) => parleDeQualite(texte) && ecritUneMediane(texte))
    .map(([chemin]) => chemin);
}

/** Ceux qui devaient appeler le profil et ne le nomment pas. Un appelant absent du relevé est
 *  rendu lui aussi : un fichier renommé ou supprimé n'éteint pas la règle en silence. */
export function appelantsSansLAppel(
  fichiers: readonly (readonly [chemin: string, texte: string])[],
): readonly string[] {
  const parChemin = new Map(fichiers);
  return APPELANTS.filter((chemin) => !(parChemin.get(chemin) ?? "").includes("profilDuDocument("));
}
