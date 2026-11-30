// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  APPELANTS,
  EXEMPTES_DU_RELEVE,
  MOTS_DE_QUALITE,
  SOURCE_DU_PROFIL,
  appelantsSansLAppel,
  ecritUneMediane,
  medianesDeQualiteHorsSource,
  parleDeQualite,
} from "../src/le-profil-du-document-est-unique.js";

/** Lot `0p` — **le profil d'un document ne s'écrit qu'une fois** (OUT-03).
 *
 *  La raison est écrite dans le module. Ce fichier éprouve que la règle tient aujourd'hui, que le
 *  relevé qui en juge **se contient lui-même**, et que ce qu'elle voit se vérifie sur des
 *  situations fabriquées. */

const RACINE = fileURLToPath(new URL("../../..", import.meta.url));

/** Le témoin : les quatre chemins que tout relevé honnête de ce dépôt porte — celui qui définit
 *  le profil, et les trois qui doivent l'appeler. Un plancher chiffré vieillit ; un témoin, non. */
const TEMOINS: readonly string[] = [SOURCE_DU_PROFIL, ...APPELANTS];

let liste: readonly (readonly [string, string])[] | undefined;
const sources = (): readonly (readonly [string, string])[] => {
  const tous = (liste ??= execFileSync("git", ["ls-files"], {
    cwd: RACINE,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  })
    .split("\n")
    .filter((chemin) => /\.(ts|tsx|mts|cts)$/u.test(chemin))
    .map((chemin) => [chemin, readFileSync(join(RACINE, chemin), "utf8")] as const));
  const absents = TEMOINS.filter((un) => !tous.some(([chemin]) => chemin === un));
  if (absents.length > 0)
    throw new Error(
      `Le relevé du dépôt ne se contient pas lui-même : ${absents.join(", ")} absent(s) de ` +
        `${tous.length} fichier(s) de code suivi(s). Aucun jugement n'est porté sur un tel relevé.`,
    );
  return tous;
};

describe("le profil d'un document se calcule à un seul endroit (OUT-03, lot 0p)", () => {
  it("n'est recopié par aucun autre fichier du dépôt", () => {
    expect(medianesDeQualiteHorsSource(sources())).toEqual([]);
  });

  it("est appelé par la production et par les deux bancs qui mesurent la règle", () => {
    expect(appelantsSansLAppel(sources())).toEqual([]);
  });

  it("ne juge rien d'un relevé qui ne se contient pas lui-même", () => {
    expect(sources().map(([chemin]) => chemin)).toEqual(expect.arrayContaining([...TEMOINS]));
  });

  describe("l'exception du relevé", () => {
    /** Deux fichiers, et deux seulement : celui-ci et le module qu'il éprouve. Tous deux citent
     *  les motifs cherchés, et s'accuseraient donc eux-mêmes. */
    it("ne porte que le garde-fou et son contrôle", () => {
      expect([...EXEMPTES_DU_RELEVE]).toEqual([
        "packages/banc/src/le-profil-du-document-est-unique.ts",
        "packages/banc/test/le-profil-du-document-est-unique.test.ts",
      ]);
    });

    it("ne nomme aucun fichier que le dépôt ne porte plus", () => {
      const chemins = new Set(sources().map(([chemin]) => chemin));
      expect(EXEMPTES_DU_RELEVE.filter((un) => !chemins.has(un))).toEqual([]);
    });
  });

  describe("ce que le garde-fou voit, éprouvé sur des situations fabriquées", () => {
    /** Le texte cherché, assemblé ici pour que les cas se lisent : ce fichier est exempté du
     *  relevé, mais rien n'oblige à écrire la médiane en clair dans chacun d'eux. */
    const MILIEU = `[Math.${"floor"}(triees.length / 2)]`;

    it("nomme un fichier qui parle de qualités et prend un milieu", () => {
      expect(
        medianesDeQualiteHorsSource([["outils/truc/src/un.ts", `const n = qualites${MILIEU};`]]),
      ).toEqual(["outils/truc/src/un.ts"]);
    });

    it("laisse passer une médiane qui ne porte pas sur des qualités", () => {
      expect(
        medianesDeQualiteHorsSource([["outils/truc/src/un.ts", `const l = largeurs${MILIEU};`]]),
      ).toEqual([]);
    });

    it("laisse passer un fichier qui parle de qualités sans prendre de milieu", () => {
      expect(
        medianesDeQualiteHorsSource([["outils/truc/src/un.ts", "const q = qualiteDeLecture(mots);"]]),
      ).toEqual([]);
    });

    it("n'accuse pas le fichier qui définit le profil", () => {
      expect(medianesDeQualiteHorsSource([[SOURCE_DU_PROFIL, `const n = qualites${MILIEU};`]])).toEqual(
        [],
      );
    });

    it("reconnaît chacun des mots de la qualité de lecture", () => {
      for (const mot of MOTS_DE_QUALITE) expect(parleDeQualite(`const x = ${mot};`), mot).toBe(true);
      expect(parleDeQualite("const x = largeurs;")).toBe(false);
    });

    it("reconnaît le milieu d'une longueur, gardé de côté comme indexé sur place", () => {
      expect(ecritUneMediane(`const t = valeurs${MILIEU};`)).toBe(true);
      expect(ecritUneMediane(`const milieu = Math.${"floor"}(triees.length / 2);`)).toBe(true);
      expect(ecritUneMediane("const moitie = total / 2;")).toBe(false);
    });

    it("nomme un appelant qui a cessé d'appeler", () => {
      const premier = APPELANTS[0]!;
      expect(appelantsSansLAppel([[premier, "rien du tout"]])).toEqual(expect.arrayContaining([premier]));
    });

    it("nomme un appelant que le relevé ne porte plus du tout", () => {
      expect(appelantsSansLAppel([])).toEqual([...APPELANTS]);
    });
  });
});
