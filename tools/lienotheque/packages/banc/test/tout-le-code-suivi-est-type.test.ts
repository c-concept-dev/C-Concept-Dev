// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  EXEMPTES,
  estDuCode,
  horsDuTypage,
  paquetsTypes,
} from "../src/tout-le-code-suivi-est-type.js";

/** Lot `0p` — **tout fichier de code suivi est sous l'`include` de son paquet**.
 *
 *  La raison du garde-fou est écrite dans son module. Ce fichier éprouve trois choses : qu'aucun
 *  fichier n'échappe aujourd'hui, que le relevé qui en juge **se contient lui-même** — sans quoi
 *  il ne juge rien —, et que l'exemption des bancs de mesure reste celle qui est écrite. */

const RACINE = fileURLToPath(new URL("../../..", import.meta.url));

/** Le témoin : deux chemins que tout relevé honnête du dépôt porte.
 *
 *  Le premier est la source du garde-fou lui-même ; le second est l'un des quatre fichiers que
 *  rien ne lisait avant ce lot, et qui est une porte. Un plancher **chiffré** vieillit — « au
 *  moins tant de fichiers » devient faux le jour où le dépôt maigrit ; un témoin, non. */
const TEMOINS: readonly string[] = [
  "packages/banc/src/tout-le-code-suivi-est-type.ts",
  "packages/banc/scripts/avant-commit.ts",
];

let liste: readonly string[] | undefined;
const suivis = (): readonly string[] => {
  const tous = (liste ??= execFileSync("git", ["ls-files"], {
    cwd: RACINE,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  })
    .split("\n")
    .filter((chemin) => chemin !== ""));
  const absents = TEMOINS.filter((un) => !tous.includes(un));
  if (absents.length > 0)
    throw new Error(
      `Le relevé du dépôt ne se contient pas lui-même : ${absents.join(", ")} absent(s) de ` +
        `${tous.length} fichier(s) suivi(s). Aucun jugement n'est porté sur un tel relevé.`,
    );
  return tous;
};

const configs = (): readonly (readonly [string, string])[] =>
  suivis()
    .filter((chemin) => chemin.endsWith("/tsconfig.json"))
    .map((chemin) => [chemin, readFileSync(join(RACINE, chemin), "utf8")] as const);

describe("tout le code suivi est lu par un typage (lot 0p)", () => {
  it("ne laisse aucun fichier de code hors de l'« include » de son paquet", () => {
    expect(horsDuTypage(suivis(), paquetsTypes(configs()))).toEqual([]);
  });

  it("ne juge rien d'un relevé qui ne se contient pas lui-même", () => {
    expect(() => horsDuTypage([], paquetsTypes([]))).not.toThrow();
    expect(suivis()).toEqual(expect.arrayContaining([...TEMOINS]));
  });

  /** Le relevé lit bien les dix-sept paquets, et non le seul qui se trouve en tête. */
  it("lit les dix-sept paquets du dépôt", () => {
    const paquets = paquetsTypes(configs());
    expect(paquets).toHaveLength(17);
    expect(paquets.map((un) => un.dossier)).toEqual(expect.arrayContaining(["packages/banc"]));
  });

  describe("l'exemption des bancs de mesure, retirée le 30 novembre 2026", () => {
    /** Les quatre dossiers de bancs, nommés : le contrôle d'ensemble ci-dessus les couvre, mais
     *  il ne les nomme pas, et c'est pour eux que ce garde-fou est né. */
    const BANCS: readonly string[] = [
      "outils/ingestion/mesures",
      "outils/recettes/mesures",
      "outils/redresseur/mesures",
      "outils/vision/mesures",
    ];

    it("est vide : plus un fichier de code suivi n'échappe à un typage", () => {
      expect([...EXEMPTES]).toEqual([]);
    });

    it("et les quatre dossiers de bancs sont bien là, chacun sous l'« include » de son paquet", () => {
      const paquets = paquetsTypes(configs());
      for (const dossier of BANCS) {
        const bancs = suivis().filter((chemin) => chemin.startsWith(`${dossier}/`) && estDuCode(chemin));
        expect(bancs.length, dossier).toBeGreaterThan(0);
        expect(horsDuTypage(bancs, paquets), dossier).toEqual([]);
      }
    });

    /** Le mécanisme reste éprouvé, sur une situation fabriquée : le jour où quelqu'un voudra
     *  soustraire un dossier au typage, la place où l'écrire existe, et le contrôle ci-dessus
     *  l'obligera à dire pourquoi. Un dossier `mesures` hors `include` est désormais **nommé**. */
    it("ne cache plus un banc : un dossier de bancs hors « include » est relevé", () => {
      const paquets = paquetsTypes([
        ['outils/ailleurs/tsconfig.json', JSON.stringify({ include: ["src"] })],
      ]);
      expect(horsDuTypage(["outils/ailleurs/mesures/un-banc.ts"], paquets)).toEqual([
        "outils/ailleurs/mesures/un-banc.ts",
      ]);
    });
  });

  describe("ce que le garde-fou voit, éprouvé sur des situations fabriquées", () => {
    const unPaquet = (include: readonly string[]) =>
      paquetsTypes([["outils/truc/tsconfig.json", JSON.stringify({ include })]]);

    it("nomme un fichier qu'aucune entrée de l'« include » ne couvre", () => {
      expect(horsDuTypage(["outils/truc/scripts/un.ts"], unPaquet(["src", "test"]))).toEqual([
        "outils/truc/scripts/un.ts",
      ]);
      expect(horsDuTypage(["outils/truc/scripts/un.ts"], unPaquet(["src", "scripts"]))).toEqual([]);
    });

    it("compte une entrée qui nomme un fichier, et non un dossier", () => {
      expect(horsDuTypage(["outils/truc/vitest.config.ts"], unPaquet(["vitest.config.ts"]))).toEqual(
        [],
      );
    });

    it("ne prend pas un dossier dont le nom commence pareil pour celui qui est nommé", () => {
      expect(horsDuTypage(["outils/truc/source/un.ts"], unPaquet(["src"]))).toEqual([
        "outils/truc/source/un.ts",
      ]);
    });

    it("nomme un fichier de code qui n'appartient à aucun paquet", () => {
      expect(horsDuTypage(["outils/autre/src/un.ts"], unPaquet(["src"]))).toEqual([
        "outils/autre/src/un.ts",
      ]);
    });

    it("ne juge pas un fichier qui n'est pas du code", () => {
      expect(horsDuTypage(["outils/truc/scripts/un.sh"], unPaquet(["src"]))).toEqual([]);
    });

    it("refuse un « include » qui porte un motif, au lieu de passer au vert", () => {
      expect(() => unPaquet(["**/*"])).toThrow(/motif/u);
    });

    it("refuse un tsconfig sans « include », au lieu de le tenir pour vide", () => {
      expect(() =>
        paquetsTypes([["outils/truc/tsconfig.json", JSON.stringify({ compilerOptions: {} })]]),
      ).toThrow(/include/u);
    });
  });
});
