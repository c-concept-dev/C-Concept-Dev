import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DocumentSuspect, Doublons as DoublonsTrouves } from "@lienotheque/contrats";
import { Doublons } from "../src/pages/Doublons.js";

/** Ce qui se trouve deux fois : décrit, et jamais effacé d'office (HER-07, HER-08).
 *
 *  Ces épreuves tiennent la promesse qui fait l'écran : il **propose**, et c'est la personne qui
 *  retire. Un écran qui se mettrait à supprimer de lui-même emporterait des documents qu'on
 *  voulait garder — un même ouvrage en deux formats se ressemble autant qu'une vraie copie — et
 *  aucune mesure ne l'en empêcherait. D'où ce qu'on éprouve ici : aucun bouton de retrait en lot,
 *  un retrait qui s'arme, et des faits assez précis pour choisir. */

afterEach(cleanup);

const suspect = (empreinte: string, nom: string, trop: Partial<DocumentSuspect> = {}): DocumentSuspect => ({
  empreinte: empreinte.padEnd(64, "0"),
  nom,
  pages: 158,
  passages: 158,
  mots: 51_469,
  octets: 124_000_000,
  ...trop,
});

const deuxQuiSeRessemblent: DoublonsTrouves = {
  groupes: [
    {
      documents: [
        suspect("aa", "Un ouvrage numérisé.pdf"),
        suspect("bb", "Le même, mieux numérisé.pdf", { octets: 345_000_000, mots: 51_627 }),
      ],
      ressemblance: 0.959,
    },
  ],
  tropPeuDeTexte: [],
};

const monter = (trouves?: DoublonsTrouves) => {
  const onChercher = vi.fn();
  const onRetirer = vi.fn();
  const onRetour = vi.fn();
  render(
    <Doublons
      nom="Ma bibliothèque"
      onChercher={onChercher}
      onRetirer={onRetirer}
      onRetour={onRetour}
      {...(trouves === undefined ? {} : { trouves })}
    />,
  );
  return { onChercher, onRetirer, onRetour };
};

describe("ce qui se trouve deux fois (HER-08)", () => {
  /** « Pas encore cherché » et « rien trouvé » ne sont pas la même chose, et le dire à la place
   *  de l'autre est un mensonge : annoncer une bibliothèque propre avant de l'avoir lue. */
  it("HER-08 : avant toute recherche, il ne prétend pas que la bibliothèque est propre", () => {
    monter();
    expect(screen.queryByText(/Aucun document n’en double un autre/)).toBeNull();
    expect(screen.getByRole("button", { name: /Chercher les doublons/ })).toBeTruthy();
  });

  it("HER-08 : une recherche qui n’a rien trouvé le dit", () => {
    monter({ groupes: [], tropPeuDeTexte: [] });
    expect(screen.getByText(/Aucun document n’en double un autre/)).toBeTruthy();
  });

  it("nomme factuellement les textes insuffisants sans présenter les documents comme défectueux", () => {
    monter({
      groupes: [],
      tropPeuDeTexte: [suspect("cc", "Une fiche volontairement courte.pdf", { mots: 141, pages: 2 })],
    });
    expect(screen.getByText(/texte insuffisant pour comparer les doublons/i)).toBeTruthy();
    expect(screen.queryByText(/n.a presque rien lu/i)).toBeNull();
    expect(screen.queryByText(/numérisés sans avoir été relus/i)).toBeNull();
  });

  /** Les faits qui distinguent deux documents sont ce qui permet de choisir. Sans le poids, deux
   *  numérisations du même livre sont indiscernables à l'écran — et c'est justement le cas
   *  mesuré le 22 octobre : 118 Mo contre 329 Mo pour le même nombre de pages. */
  it("HER-08 : chaque document montre de quoi le distinguer de son jumeau", () => {
    monter(deuxQuiSeRessemblent);
    expect(screen.getByText("Un ouvrage numérisé.pdf")).toBeTruthy();
    expect(screen.getByText("Le même, mieux numérisé.pdf")).toBeTruthy();
    // Le poids, en mégaoctets lisibles : c'est lui qui sépare les deux.
    expect(screen.getByText(/118 Mo/)).toBeTruthy();
    expect(screen.getByText(/329 Mo/)).toBeTruthy();
    expect(screen.getByText(/96\s*%/)).toBeTruthy();
  });

  /** **Le cœur de l'écran.** Aucun bouton ne doit proposer de retirer un groupe, « les doublons »,
   *  ou quoi que ce soit en lot : c'est précisément le geste qu'aucune mesure ne justifie. */
  it("HER-08 : il ne propose aucun retrait en lot, seulement document par document", () => {
    monter(deuxQuiSeRessemblent);
    const boutons = screen.getAllByRole("button").map((bouton) => bouton.textContent ?? "");
    const enLot = boutons.filter((libelle) => /tout|doublons|groupe|lot/i.test(libelle) && /[Rr]etir|[Ss]upprim/.test(libelle));
    expect(enLot, `un retrait en lot est proposé : ${enLot.join(", ")}`).toEqual([]);
    // Un bouton de retrait par document, et pas un de plus.
    expect(screen.getAllByRole("button", { name: "Retirer" })).toHaveLength(2);
  });

  /** Un premier clic arme, un second retire. Deux documents qui se ressemblent se confondent :
   *  un retrait qui part au premier clic emporterait le mauvais. */
  it("HER-07 : le retrait s’arme avant de partir, et n’appelle rien au premier clic", async () => {
    const { onRetirer } = monter(deuxQuiSeRessemblent);
    await userEvent.click(screen.getAllByRole("button", { name: "Retirer" })[0]!);
    expect(onRetirer).not.toHaveBeenCalled();

    const confirmer = screen.getByRole("button", { name: /Confirmer le retrait/ });
    await userEvent.click(confirmer);
    expect(onRetirer).toHaveBeenCalledWith("aa".padEnd(64, "0"));
  });

  /** Un seul document armé à la fois : deux boutons « Confirmer » côte à côte invitent à se
   *  tromper, et ce sont justement des documents qui se ressemblent. */
  it("HER-07 : un seul document peut être armé à la fois", async () => {
    monter(deuxQuiSeRessemblent);
    await userEvent.click(screen.getAllByRole("button", { name: "Retirer" })[0]!);
    await userEvent.click(screen.getByRole("button", { name: "Retirer" }));
    expect(screen.getAllByRole("button", { name: /Confirmer le retrait/ })).toHaveLength(1);
  });

  /** Ce qui part va à la corbeille, et c'est écrit : une personne qui sait son geste réversible
   *  le fait sans angoisse, et une qui l'ignore hésite devant un bouton dont elle a besoin. */
  it("HER-07 : l’écran dit que ce qui part va à la corbeille", () => {
    monter(deuxQuiSeRessemblent);
    expect(screen.getByText(/à la corbeille/)).toBeTruthy();
  });

  /** Les documents dont on n'a presque rien lu ne sont pas comparés — et ne sont pas tus.
   *  Les taire les ferait passer pour comparés, donc pour uniques. */
  it("HER-08 : les documents trop courts pour comparer sont montrés à part, sans diagnostic inventé", () => {
    monter({
      groupes: [],
      tropPeuDeTexte: [suspect("cc", "Des feuilles numérisées.pdf", { mots: 141, pages: 96 })],
    });
    expect(screen.getByText(/texte insuffisant pour comparer les doublons/i)).toBeTruthy();
    expect(screen.getByText(/peuvent légitimement contenir peu de texte/i)).toBeTruthy();
    expect(screen.getByText("Des feuilles numérisées.pdf")).toBeTruthy();
  });

  /** **Ce qu'un retrait n'a pas pu emporter est nommé à l'écran** (HER-07, lot `0z decies`).
   *
   *  C'est le seul endroit où ces éléments existent. Les écrans lisent la table des versions
   *  actives, et le document vient d'en sortir : ce qui est resté sur le disque est invisible par
   *  construction, et personne ne pourrait le réparer sans son chemin. Les comptes ne suffisent
   *  pas — ils disent combien, jamais lequel ni où. */
  it("HER-07 : il nomme ce que le retrait n’a pas pu effacer, avec son chemin et sa cause", () => {
    render(
      <Doublons
        nom="Ma bibliothèque"
        onChercher={vi.fn()}
        onRetirer={vi.fn()}
        onRetour={vi.fn()}
        retire="Document retiré. Sa source est à la corbeille, d’où vous pouvez la ressortir."
        restes={[
          {
            quoi: "les images de page",
            chemin: "/Volumes/Disque/Ma bibliothèque/derives/v3",
            cause: "Permission denied (os error 13)",
          },
        ]}
      />,
    );
    const alerte = screen.getByRole("alert");
    expect(alerte, "un seul élément se dit au singulier").toHaveTextContent(/Un élément n’a pas pu être effacé/);
    expect(screen.getByText("les images de page")).toBeTruthy();
    expect(screen.getByText("/Volumes/Disque/Ma bibliothèque/derives/v3")).toBeTruthy();
    expect(screen.getByText("Permission denied (os error 13)")).toBeTruthy();
  });

  it("HER-07 : plusieurs restes se comptent, et chacun garde son chemin", () => {
    render(
      <Doublons
        nom="Ma bibliothèque"
        onChercher={vi.fn()}
        onRetirer={vi.fn()}
        onRetour={vi.fn()}
        retire="Document retiré de la bibliothèque."
        restes={[
          { quoi: "les images de page", chemin: "/B/derives/v3", cause: "Permission denied" },
          { quoi: "la source", chemin: "/B/sources/ab/abc.pdf", cause: "Permission denied" },
        ]}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/2 éléments n’ont pas pu être effacés/);
    expect(screen.getByText("/B/derives/v3")).toBeTruthy();
    expect(screen.getByText("/B/sources/ab/abc.pdf")).toBeTruthy();
  });

  /** Un retrait complet ne doit pas ouvrir un bloc vide : « rien ne reste » se dit en ne disant
   *  rien, et une alerte sans contenu apprendrait à ignorer les alertes. */
  it("HER-07 : un retrait qui n’a rien laissé derrière lui n’annonce aucun reste", () => {
    render(
      <Doublons
        nom="Ma bibliothèque"
        onChercher={vi.fn()}
        onRetirer={vi.fn()}
        onRetour={vi.fn()}
        retire="Document retiré. Sa source est à la corbeille, d’où vous pouvez la ressortir."
        restes={[]}
      />,
    );
    expect(screen.queryByRole("alert"), "aucune alerte quand tout est parti").toBeNull();
    expect(screen.queryByText(/n’a pas pu être effacé/)).toBeNull();
  });

  /** La phrase du document absent vient de l'hôte et s'affiche **telle quelle**.
   *
   *  L'écran annonçait « Document retiré de la bibliothèque. Sa source n’y était plus » d'une
   *  empreinte que la bibliothèque n'avait jamais connue : le compte rendu tout à zéro était
   *  exact, et la phrase fausse. C'est la phrase qui se lit. */
  it("HER-07 : une empreinte inconnue se dit, et ne s’annonce jamais comme un retrait", () => {
    render(
      <Doublons
        nom="Ma bibliothèque"
        onChercher={vi.fn()}
        onRetirer={vi.fn()}
        onRetour={vi.fn()}
        echec="Ce document n’est pas dans la bibliothèque."
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Ce document n’est pas dans la bibliothèque.");
    expect(screen.queryByText(/Document retiré/), "rien n’a été retiré : ne pas le dire").toBeNull();
  });

  /** **Ce qu'un retrait laisse exprès est nommé, et ce n'est pas un reste** (HER-07, lot
   *  `0z duodecies`).
   *
   *  Un média n'appartient pas à un document mais à un groupe de dépôt, parfois partagé :
   *  l'effacer d'office retirerait la chose d'un autre. Mais c'est par ce groupe, que les travaux
   *  du document réclamaient, que les lecteurs de l'inventaire le retrouvent — et ces travaux
   *  viennent de partir. Cet écran est le seul endroit d'où il se nomme encore. */
  it("HER-07 : il nomme les fichiers d’accompagnement restés, avec leurs noms et leurs chemins", () => {
    render(
      <Doublons
        nom="Ma bibliothèque"
        onChercher={vi.fn()}
        onRetirer={vi.fn()}
        onRetour={vi.fn()}
        retire="Document retiré. Sa source est à la corbeille, d’où vous pouvez la ressortir."
        accompagnements={[
          { nom: "Piste 01.mp3", chemin: "/B/sources/aa/aaa.mp3" },
          { nom: "Piste 02.mp3", chemin: "/B/sources/bb/bbb.mp3" },
        ]}
      />,
    );
    expect(screen.getByText(/2 fichiers d’accompagnement restent dans la bibliothèque/)).toBeTruthy();
    expect(screen.getByText("Piste 01.mp3")).toBeTruthy();
    expect(screen.getByText("/B/sources/bb/bbb.mp3")).toBeTruthy();
    // **Ce n'est pas une panne** : rien n'a échoué, et l'annoncer comme une alerte apprendrait à
    // ignorer les alertes. Le bloc des restes, lui, en est une.
    expect(screen.queryByRole("alert"), "un accompagnement resté n’est pas un échec").toBeNull();
    expect(screen.queryByText(/n’a pas pu être effacé/)).toBeNull();
  });

  it("HER-07 : un seul accompagnement resté se dit au singulier", () => {
    render(
      <Doublons
        nom="Ma bibliothèque"
        onChercher={vi.fn()}
        onRetirer={vi.fn()}
        onRetour={vi.fn()}
        retire="Document retiré de la bibliothèque."
        accompagnements={[{ nom: "Piste unique.mp3", chemin: "/B/sources/aa/aaa.mp3" }]}
      />,
    );
    expect(screen.getByText(/Un fichier d’accompagnement reste dans la bibliothèque/)).toBeTruthy();
  });

  /** Un retrait qui n'a rien laissé derrière lui n'ouvre pas un bloc vide — même raison que pour
   *  les restes : « rien ne reste » se dit en ne disant rien. */
  it("HER-07 : un retrait qui n’a laissé aucun accompagnement n’en annonce aucun", () => {
    render(
      <Doublons
        nom="Ma bibliothèque"
        onChercher={vi.fn()}
        onRetirer={vi.fn()}
        onRetour={vi.fn()}
        retire="Document retiré de la bibliothèque."
        accompagnements={[]}
      />,
    );
    expect(screen.queryByText(/accompagnement/)).toBeNull();
  });

  /** **« Je ne sais pas » n'est pas « rien n'est resté ».** L'inventaire illisible se dit, et
   *  celui-là est bien une alerte : la personne ne peut pas savoir ce qui est resté. */
  it("HER-07 : un inventaire illisible se dit, au lieu de passer pour une liste vide", () => {
    render(
      <Doublons
        nom="Ma bibliothèque"
        onChercher={vi.fn()}
        onRetirer={vi.fn()}
        onRetour={vi.fn()}
        retire="Document retiré de la bibliothèque."
        inventaireIllisible="expected value at line 1 column 3"
      />,
    );
    const alerte = screen.getByRole("alert");
    expect(alerte).toHaveTextContent(/leur inventaire n’a pas pu être lu/);
    expect(alerte).toHaveTextContent("expected value at line 1 column 3");
  });

  /** Pendant une recherche de dix secondes, le bouton ne doit pas se représenter comme prêt. */
  it("HER-08 : pendant la recherche, le bouton dit ce qui se passe et ne se represse pas", () => {
    render(
      <Doublons nom="Ma bibliothèque" onChercher={vi.fn()} onRetirer={vi.fn()} onRetour={vi.fn()} occupe={true} />,
    );
    const bouton = screen.getByRole("button", { name: /Je lis la bibliothèque/ });
    expect((bouton as HTMLButtonElement).disabled).toBe(true);
  });
});
