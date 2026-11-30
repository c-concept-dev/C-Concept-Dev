/** Lot `0p` — **tout fichier de code suivi par Git est lu par un typage**.
 *
 *  ## Le défaut que ce garde-fou existe pour empêcher
 *
 *  Le 12 novembre 2026, une faute de type posée volontairement dans un banc de `mesures/` n'a
 *  produit **aucune** erreur : aucun des dix-sept `tsconfig.json` des paquets ne nommait ce
 *  dossier, et rien ne l'importait. Mesuré le 30 novembre 2026, le trou était plus large que le
 *  dossier qui l'avait révélé : sur **660** fichiers de code suivis, **150** n'étaient lus par
 *  aucun typage, et quatre d'entre eux étaient des portes —
 *  `packages/banc/scripts/avant-commit.ts` et `avant-poussee.ts`, les deux crochets ;
 *  `controle-epingles.ts`, que `pnpm check` lance lui-même ; `src/coureur-des-marges.ts`,
 *  l'instrument qui mesure toutes les marges.
 *
 *  ## Pourquoi la couverture, et non « le fichier est-il lu »
 *
 *  On pourrait demander à `tsc --listFiles` quels fichiers il a ouverts, et comparer. Cette mesure
 *  est la bonne pour **constater** — c'est elle qui a trouvé les 150 —, mais elle juge mal :
 *  un fichier y passe pour tenu dès qu'un fichier typé l'**importe**, et il redevient aveugle le
 *  jour où ce dernier import disparaît, sans que personne ait touché au fichier. Dix-sept appels à
 *  `tsc` coûtent en plus douze secondes.
 *
 *  Ce garde-fou juge donc sur ce qui ne dépend de personne : le fichier est-il **sous un
 *  `include`** de son paquet. C'est plus strict que d'être lu, et c'est voulu — un module n'est
 *  pas tenu par le hasard de ses importateurs.
 *
 *  ## Un motif est refusé
 *
 *  Un `include` qui porte `*` couvrirait tout sans rien dire, et ce garde-fou deviendrait vide en
 *  passant au vert. Les `include` de ce dépôt nomment des dossiers ; un motif se refuse. */
import { dirname } from "node:path";

/** Un paquet et les chemins que son `tsconfig.json` déclare lire. */
export interface PaquetType {
  /** Dossier du paquet, relatif à la racine du dépôt. */
  readonly dossier: string;
  /** Les entrées de son `include`, relatives à ce dossier. */
  readonly include: readonly string[];
}

/** Ce qui échappe à la couverture, **figé**, avec sa raison.
 *
 *  Les quatre dossiers de bancs de mesure. Leurs 122 fichiers lèvent **55 erreurs de type**
 *  mesurées le 30 novembre 2026 — dont une dérive de sens qui fait qu'un banc parcourt tout un
 *  document au lieu de la fenêtre demandée. Ils entreront dans le typage au commit final du lot
 *  `0p`, les 55 réglées, et **cette liste sera alors vide**.
 *
 *  Les dossiers sont nommés un à un, et non par un motif : un cinquième dossier de bancs ne
 *  s'exempterait pas tout seul. */
export const EXEMPTES: readonly string[] = Object.freeze([
  "outils/ingestion/mesures",
  "outils/recettes/mesures",
  "outils/redresseur/mesures",
  "outils/vision/mesures",
]);

/** Un fichier de code, au sens du typage. */
export function estDuCode(chemin: string): boolean {
  return /\.(ts|tsx|mts|cts)$/u.test(chemin);
}

/** Les paquets, lus depuis les `tsconfig.json` suivis. `tsconfig.base.json` n'en est pas un : il
 *  ne porte pas d'`include`, et son dossier est la racine. */
export function paquetsTypes(
  configs: readonly (readonly [chemin: string, texte: string])[],
): readonly PaquetType[] {
  const paquets: PaquetType[] = [];
  for (const [chemin, texte] of configs) {
    if (!chemin.endsWith("/tsconfig.json")) continue;
    const declare: unknown = JSON.parse(texte);
    const include =
      typeof declare === "object" && declare !== null && "include" in declare
        ? (declare as { include: unknown }).include
        : undefined;
    if (!Array.isArray(include))
      throw new Error(`« ${chemin} » ne déclare pas d'« include » : rien ne dit ce qu'il type.`);
    const entrees = include.map(String);
    const motif = entrees.find((une) => une.includes("*"));
    if (motif !== undefined)
      throw new Error(
        `« ${chemin} » déclare le motif « ${motif} » dans son « include ». Un motif couvre tout ` +
          `sans rien dire, et rendrait ce garde-fou vide en le laissant vert. Nommez les dossiers.`,
      );
    paquets.push({ dossier: dirname(chemin), include: entrees });
  }
  return paquets;
}

/** Le paquet d'un fichier : celui dont le dossier est le préfixe le plus long. */
function paquetDe(chemin: string, paquets: readonly PaquetType[]): PaquetType | undefined {
  let trouve: PaquetType | undefined;
  for (const paquet of paquets)
    if (
      chemin.startsWith(`${paquet.dossier}/`) &&
      (trouve === undefined || paquet.dossier.length > trouve.dossier.length)
    )
      trouve = paquet;
  return trouve;
}

/** Vrai quand le chemin est sous l'une des entrées données, dossier ou fichier. */
function sousUne(chemin: string, dossier: string, entrees: readonly string[]): boolean {
  return entrees.some(
    (une) => chemin === `${dossier}/${une}` || chemin.startsWith(`${dossier}/${une}/`),
  );
}

/** Les fichiers de code suivis que l'`include` de leur paquet ne couvre pas, **hors exemptés**.
 *
 *  Un fichier qui n'appartient à aucun paquet est rendu lui aussi : personne ne le type. */
export function horsDuTypage(
  suivis: readonly string[],
  paquets: readonly PaquetType[],
): readonly string[] {
  const dehors: string[] = [];
  for (const chemin of suivis) {
    if (!estDuCode(chemin)) continue;
    if (EXEMPTES.some((une) => chemin.startsWith(`${une}/`))) continue;
    const paquet = paquetDe(chemin, paquets);
    if (paquet === undefined || !sousUne(chemin, paquet.dossier, paquet.include))
      dehors.push(chemin);
  }
  return dehors;
}
