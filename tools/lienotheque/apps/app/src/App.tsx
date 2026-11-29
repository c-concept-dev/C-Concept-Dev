import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import type {
  CasDouteux,
  ArriveeDeFichiers,
  AccompagnementRestant,
  ApercuDocument,
  ClassementLocal,
  DescriptionBibliotheque,
  DocumentSuspect,
  Doublons as DoublonsTrouves,
  FichierRefuse,
  Passage,
  ResteDeRetrait,
  Rotation,
  SchemaBibliotheque,
  Travail,
  TypeDeContenu,
  VueBibliotheque,
} from "@lienotheque/contrats";
import { BROUILLON_NEUF, bilanDEssai, depuisRecette, enRecette, memeFile, type Brouillon } from "@lienotheque/noyau";
import { EnTete } from "./EnTete.js";
import { chargerBibliothequeDemonstration, chargerDonnees, rechercheDemandee } from "./donnees/chargement.js";
import { chargerPassages, chargerVue } from "./donnees/vue.js";
import { fusionnerAccompagnements } from "./donnees/arrivee.js";
import { ACCUEIL, ecrireRoute, lireRoute, type Route } from "./navigation.js";
import { journaliser, observerDepotsDeFichiers } from "./pont/bureau.js";
import { ACCUEIL_VIDE, type DonneesAccueil } from "./donnees/modele.js";
import { compteursDeBibliotheque, pourLAccueil } from "./donnees/accueil.js";
import { Accueil } from "./pages/Accueil.js";
import { Catalogue } from "./pages/Catalogue.js";
import { Entrer } from "./pages/Entrer.js";
import { Lecteur } from "./pages/Lecteur.js";
import { LectureDuTexte } from "./pages/LectureDuTexte.js";
import { parOuLire, quelquesImagesSeulement } from "./lire-ou-montrer.js";
import { PremierLancement } from "./pages/PremierLancement.js";
import { RienAMontrer } from "./pages/RienAMontrer.js";
import { Reglages } from "./pages/Reglages.js";
import { Verifier, type Decision } from "./pages/Verifier.js";
import { Creer } from "./pages/Creer.js";
import { Retirer } from "./pages/Retirer.js";
import { Doublons } from "./pages/Doublons.js";
import { Organisation } from "./pages/Organisation.js";
import { Depot, type ActionTravail } from "./pages/Depot.js";
import { Recherche } from "./pages/Recherche.js";
import { ManiereDeLire, type Essai } from "./pages/ManiereDeLire.js";
import { Prototype } from "./pages/Prototype.js";
import { chargerModeles } from "./donnees/modeles.js";
import { causeDeLEchec } from "./donnees/echec-de-lecture.js";
import { pontDAdministration, pontDeLecture } from "./pont/choix.js";
import type { EtatApplicationEmbarquee } from "./pont/port.js";
import { PasIdentifie } from "./pont/ligne.js";
import { useTheme } from "./theme/useTheme.js";
import {
  bibliothequesPourSession,
  choisirBibliothequeConnue,
  ouvrirBibliothequeDepuisDisque,
  type ModeOuverture,
} from "./ouverture-bibliotheque.js";

/** La bibliothèque que le service sert, quand c'est lui qui répond.
 *
 *  Elle n'a pas de dossier, et ce n'est pas un trou à combler : le pont en ligne reçoit `racine`
 *  et ne s'en sert pas — il n'y a qu'une bibliothèque derrière la façade, celle que le Worker a
 *  en liaison. Une constante de module plutôt qu'un objet refait à chaque rendu : les effets de
 *  lecture ont `courante` en dépendance, et un nouvel objet à chaque passage les relancerait
 *  sans fin.
 *
 *  Sans elle, `creees` restait vide en ligne — rien n'y crée de bibliothèque, puisque créer est
 *  un geste de bureau — donc `courante` restait indéfinie, **rien n'était jamais demandé au
 *  service**, et tous les écrans retombaient sur le premier lancement. C'est exactement ce qu'on
 *  voyait le 20 octobre 2026 en ouvrant `#catalogue` en ligne. */
const SERVIE_EN_LIGNE = { racine: "" } as const;

/** Les écrans qui tiennent dans la fenêtre au lieu de la faire défiler (correction 3). */
const PLEINE_HAUTEUR: ReadonlySet<Route["ecran"]> = new Set(["lecteur", "catalogue"]);

/** Navigation entre les écrans du lot C (B4). Chaque écran a son adresse : on y revient, on la
 *  partage, et le clavier y arrive comme la souris puisque ce sont des liens.
 *
 *  La coque `.ln-application` est une colonne de la hauteur de la fenêtre ; un écran qui doit y
 *  tenir — le Lecteur — le demande par `.ln-application--pleine` et fait défiler son contenu à
 *  l'intérieur (correction 3). */
export function App(): JSX.Element {
  // Qui répond, ici. Les écrans demandaient dix-sept fois « sommes-nous sur le bureau ? » —
  // la mauvaise question : ce qui les intéresse est de savoir si la capacité qu'ils veulent
  // est là. Une lecture n'a pas à être bloquée parce qu'une écriture est impossible.
  // Les ponts sont sans état, mais leur **identité** compte pour React : les reconstruire à
  // chaque rendu relançait les effets qui les ont en dépendance. Avec un document publié, le
  // chargement posait l'aperçu, provoquait un rendu, annulait la lecture du document en cours et
  // en lançait une nouvelle — indéfiniment. Safari recevait bien toutes les réponses 200, mais
  // l'écran restait sur « rien à montrer ». Une instance par montage tient la boucle fermée.
  const lecture = useMemo(() => pontDeLecture(), []);
  const administration = useMemo(() => pontDAdministration(), []);

  const [theme, changerTheme] = useTheme();
  const [donnees, setDonnees] = useState<DonneesAccueil>(ACCUEIL_VIDE);
  /** Le document dont les écrans montrent la version active. Un seul à la fois aujourd'hui. */
  const [regarde, setRegarde] = useState<string | undefined>(undefined);
  const [vue, setVue] = useState<VueBibliotheque | undefined>(undefined);
  /** Les noms durables des grandes images, séparés de leurs adresses éphémères.
   *
   *  En ligne, un laissez-passer ne vaut que trois minutes. Le recopier dans la vue de cent
   *  cinquante pages au chargement faisait donc disparaître les pages que l'on ouvrait plus
   *  tard, tandis que leurs vignettes déjà chargées restaient visibles. Le nom du dérivé reste
   *  ici ; l'adresse, elle, est redemandée pour la seule page effectivement ouverte. */
  const [imagesDePages, setImagesDePages] = useState<ReadonlyMap<number, string>>(new Map());
  const [versionRegardee, setVersionRegardee] = useState<string | undefined>(undefined);
  const [rotationsManuelles, setRotationsManuelles] = useState<ReadonlyMap<number, Rotation>>(new Map());
  // Le texte du document regardé, lu à part de sa vue et jamais recopié dedans.
  const [passages, setPassages] = useState<readonly Passage[]>([]);
  /** Document demandé mais pas encore reçu : l'ancienne vue est masquée pendant cette attente. */
  const [chargementDocument, setChargementDocument] = useState<string | undefined>(undefined);
  /** Pourquoi la vue du document regardé n'a pas pu être lue (lot 0x). Séparé de
   *  `echecOuverture`, qui parle de la bibliothèque : une version illisible n'empêche pas la
   *  bibliothèque de s'ouvrir, et confondre les deux ferait disparaître l'écran entier. */
  const [echecDeLecture, setEchecDeLecture] = useState<string | undefined>(undefined);
  // Le classement de chaque document de la bibliothèque, lu d'un coup : les filtres
  // comptent dessus, et les demander un par un vaudrait autant d'allers-retours.
  const [classements, setClassements] = useState<ReadonlyMap<string, ClassementLocal>>(new Map());
  const [documents, setDocuments] = useState<readonly ApercuDocument[]>([]);
  const [, setDepots] = useState<readonly string[]>([]);
  /** Chemins natifs retenus à l'accueil, mais encore sans bibliothèque de destination. */
  const [depotAccueil, setDepotAccueil] = useState<readonly string[]>([]);
  const [echecDepotAccueil, setEchecDepotAccueil] = useState<string | undefined>(undefined);
  const [route, setRoute] = useState<Route>(() => lireRoute(globalThis.location?.hash ?? ""));
  const [decisions, setDecisions] = useState<readonly { cas: CasDouteux; decision: Decision }[]>([]);
  /** Les bibliothèques que cette session a créées, avec le dossier qui les porte. */
  const [creees, setCreees] = useState<readonly { racine: string; description: DescriptionBibliotheque }[]>([]);
  /** Trois éléments à montrer sous l'organisation. Vides tant que la bibliothèque n'a rien :
   *  on ne montre pas ce qu'elle donnera en l'inventant. */
  const [exemples, setExemples] = useState<Parameters<typeof Organisation>[0]["exemples"]>(undefined);
  const modeles = useMemo(() => chargerModeles(), []);
  /** Ce qui s'est passé à la dernière tentative d'ouverture, quand elle n'a mené à rien. */
  const [echecOuverture, setEchecOuverture] = useState<string | undefined>(undefined);
  /** Copie ouverte seulement pour cette session. Jamais écrite dans les réglages de l'hôte. */
  const [racineTemporaire, setRacineTemporaire] = useState<string | undefined>(undefined);
  const [applicationEmbarquee, setApplicationEmbarquee] = useState<EtatApplicationEmbarquee | undefined>(undefined);
  /** Le service nous connaît-il ? **La page ne peut pas le savoir seule.**
   *
   *  Le témoin de session est `HttpOnly` par conception (LIV-04) : aucun script ne le lit, pas
   *  même le nôtre. On l'apprend donc de la seule façon possible — en demandant, et en voyant si
   *  l'on est reçu. Tant qu'on n'a pas demandé, on ne prétend ni l'un ni l'autre. */
  const [recuEnLigne, setRecuEnLigne] = useState<"on ne sait pas" | "oui" | "non">("on ne sait pas");
  /** La file de la bibliothèque ouverte, relue régulièrement : c'est l'hôte qui la tient. */
  const [file, setFile] = useState<readonly Travail[]>([]);
  /** Les fichiers de la file que l'hôte n'a pas su relire. Presque toujours vide — un seul dans
   *  toutes les bibliothèques mesurées le 16 novembre 2026 —, et c'est pour ce cas qu'elle existe :
   *  avant le lot 0t, l'hôte les récoltait puis les jetait, et l'écran n'en savait rien (JOB-05). */
  const [refusesDeLaFile, setRefusesDeLaFile] = useState<readonly FichierRefuse[]>([]);
  const [accompagnements, setAccompagnements] = useState<readonly { nom: string; contenu: TypeDeContenu }[]>([]);
  const [refuses, setRefuses] = useState<readonly { nom: string; raison: string }[]>([]);
  /** La recherche est un voile par-dessus l'écran courant, pas un écran de plus : on revient
   *  exactement là où l'on était en la fermant. */
  const requeteDeLAdresse = useMemo(() => rechercheDemandee(globalThis.location?.search ?? ""), []);
  const [cherche, setCherche] = useState(requeteDeLAdresse !== undefined);
  const [requeteRecherche, setRequeteRecherche] = useState(requeteDeLAdresse ?? "");
  /** L'éditeur de manière de lire : le document regardé, ses pages, le brouillon, l'essai. */
  const [maniere, setManiere] = useState<{
    document: string;
    /** L'empreinte du document montré : c'est par elle qu'on en demande d'autres pages, et c'est
     *  elle qui le range dans la bibliothèque. */
    empreinte: string;
    pages: readonly { rang: number; image: string }[];
    brouillon: Brouillon;
    essai?: Essai | undefined;
    occupe?: boolean | undefined;
    echec?: string | undefined;
  }>({ document: "", empreinte: "", pages: [], brouillon: BROUILLON_NEUF });

  // ⌘K ouvre la recherche depuis n'importe quel écran (UX-02). Ctrl+K pour les claviers qui
  // n'ont pas de touche Commande.
  useEffect(() => {
    const auClavier = (evenement: KeyboardEvent): void => {
      if ((evenement.metaKey || evenement.ctrlKey) && evenement.key.toLowerCase() === "k") {
        evenement.preventDefault();
        setCherche(true);
      }
    };
    globalThis.addEventListener?.("keydown", auClavier);
    return () => globalThis.removeEventListener?.("keydown", auClavier);
  }, []);

  // Ce que l'application montre, porté au journal de l'hôte à chaque changement d'écran. Sans
  // cela, un écran qui ne s'affiche pas dans le paquet ne laisse aucune trace.
  useEffect(() => {
    journaliser(`écran ${route.ecran} · adresse ${globalThis.location?.hash ?? "(aucune)"}`);
  }, [route]);

  useEffect(() => {
    const suivre = (): void => setRoute(lireRoute(globalThis.location?.hash ?? ""));
    globalThis.addEventListener?.("hashchange", suivre);
    return () => globalThis.removeEventListener?.("hashchange", suivre);
  }, []);

  const aller = useCallback((suivante: Route): void => {
    if (globalThis.location !== undefined) globalThis.location.hash = ecrireRoute(suivante);
    setRoute(suivante);
  }, []);

  // L'accueil part toujours vide ; seul le développement peut y verser un jeu de démonstration.
  useEffect(() => {
    let vivant = true;
    void chargerDonnees(globalThis.location?.search ?? "").then((chargees) => {
      if (vivant) setDonnees(chargees);
    });
    void chargerVue().then((chargee) => {
      if (vivant) setVue(chargee);
    });
    // Hors démonstration, ceci rend un tableau vide : les passages viennent alors du pont, avec
    // le document qu'on ouvre.
    void chargerPassages().then((charges) => {
      if (vivant && charges.length > 0) setPassages(charges);
    });
    // Les bibliothèques que l'hôte a retenues : sans elles, il faudrait repointer l'application
    // vers son dossier à chaque lancement.
    if (administration !== undefined)
      void administration.bibliothequesRetenues().then((retenues) => {
        if (vivant && retenues.length > 0) setCreees(bibliothequesPourSession(retenues));
      });
    void chargerBibliothequeDemonstration(globalThis.location?.search ?? "").then((bibliotheque) => {
      if (!vivant || bibliotheque === undefined) return;
      setCreees([{ racine: bibliotheque.racine, description: bibliotheque.description }]);
      setExemples(bibliotheque.exemples);
      setFile(bibliotheque.file);
      setAccompagnements(bibliotheque.accompagnements);
      setManiere((avant) => ({
        ...avant,
        document: bibliotheque.documentATracer,
        pages: bibliotheque.pagesATracer,
        brouillon: { ...avant.brouillon, zones: bibliotheque.zonesTracees, exempleDeNumero: "2.1" },
      }));
    });
    return () => {
      vivant = false;
    };
  }, []);

  const deposer = (fichiers: readonly File[]): void => setDepots(fichiers.map((fichier) => fichier.name));

  const [retrait, setRetrait] = useState<{ readonly occupe: boolean; readonly echec?: string }>({ occupe: false });

  /** Ce qu'on dit quand la bibliothèque choisie n'est plus à son emplacement. */
  const [absente, setAbsente] = useState<string | undefined>(undefined);

  /** Ouvrir une bibliothèque donnée, et non « la dernière de la liste ».
   *
   *  `derniere` est le dernier élément de `creees` : c'est ainsi que l'application désigne celle
   *  où l'on est. Choisir une bibliothèque revient donc à la mettre en queue. Sans ce geste,
   *  toutes les cartes menaient au même écran, qui montrait toujours la même — on se croyait dans
   *  une bibliothèque en lisant les documents d'une autre.
   *
   *  Mettre en queue ne suffisait pourtant pas : la liste n'est filtrée qu'au lancement, et un
   *  dossier parti depuis ne s'y voit pas. On relit donc le dossier au moment du clic. S'il n'y
   *  a plus rien à lire, la bibliothèque sort de la session en le disant, au lieu d'ouvrir un
   *  écran qui aurait porté son nom au-dessus des documents de la précédente. */
  const choisirBibliotheque = async (id: string): Promise<void> => {
    const choisie = creees.find((autre) => autre.description.id === id);
    if (choisie === undefined) return;
    setAbsente(undefined);
    // Hors du bureau il n'y a pas de dossier à relire : on s'en tient à ce que la session sait.
    const choix =
      administration === undefined
        ? ({ etat: "ouverte", description: choisie.description } as const)
        : await choisirBibliothequeConnue(administration, choisie.racine);
    if (choix.etat === "absente") {
      setCreees((anciennes) => anciennes.filter((autre) => autre !== choisie));
      setAbsente(
        `« ${choisie.description.nom} » n'est plus à son emplacement. Elle revient d'elle-même si vous remettez son dossier en place ou rebranchez son volume.`,
      );
      return;
    }
    setRacineTemporaire(undefined);
    setAccompagnements([]);
    setRefuses([]);
    setCreees((anciennes) => [
      ...anciennes.filter((autre) => autre !== choisie),
      { racine: choisie.racine, description: choix.description },
    ]);
  };

  /** Renomme sans déplacer ni réidentifier : les liens et les sources continuent donc de viser
   *  exactement la même bibliothèque. Le nom du schéma suit le nom affiché pour ne pas montrer
   *  deux intitulés différents selon l'écran. */
  const renommerBibliotheque = async (id: string, nom: string): Promise<void> => {
    if (administration === undefined) return;
    const cible = creees.find((autre) => autre.description.id === id);
    if (cible === undefined) return;
    const description = {
      ...cible.description,
      nom,
      schema: { ...cible.description.schema, nom },
    };
    await administration.ecrireBibliotheque(cible.racine, description);
    setCreees((anciennes) => anciennes.map((autre) => (autre.description.id === id ? { ...autre, description } : autre)));
  };

  /** Ce que la recherche de doublons a trouvé, et où elle en est (HER-08).
   *
   *  `trouves` absent **n'est pas** « rien trouvé » : c'est « pas encore cherché ». L'écran dit
   *  l'un et l'autre, et les confondre lui ferait annoncer une bibliothèque propre avant de
   *  l'avoir lue. */
  const [doublons, setDoublons] = useState<{
    readonly trouves?: DoublonsTrouves;
    readonly occupe: boolean;
    readonly echec?: string;
    readonly retire?: string;
    /** Ce qu'un retrait n'a pas pu emporter. Vide n'est pas la même chose qu'absent : absent veut
     *  dire qu'aucun retrait n'a eu lieu. */
    readonly restes?: readonly ResteDeRetrait[];
    /** Ce que le retrait a laissé exprès : les fichiers d'accompagnement que plus aucun groupe de
     *  dépôt ne revendique (lot `0z duodecies`). */
    readonly accompagnements?: readonly AccompagnementRestant[];
    /** Pourquoi leur inventaire n'a pas pu être lu, quand c'est arrivé. */
    readonly inventaireIllisible?: string;
  }>({ occupe: false });

  /** Combien de fois on a demandé à relire la bibliothèque pour une raison qui n'est pas un
   *  traitement achevé — un retrait de document, par exemple. Un compteur, et non un drapeau :
   *  deux retraits de suite doivent faire deux relectures. */
  const [relectures, setRelectures] = useState(0);

  /** Retirer une bibliothèque, d'une des deux façons.
   *
   *  L'oubli ne touche à rien ; la suppression met le dossier à la corbeille, d'où il se ressort.
   *  Dans les deux cas la bibliothèque sort de la liste, et l'on revient à l'accueil : rester sur
   *  l'écran d'une bibliothèque qu'on vient de retirer n'aurait aucun sens. */
  const retirer = async (racine: string, comment: "oublier" | "supprimer"): Promise<void> => {
    if (administration === undefined) return;
    setRetrait({ occupe: true });
    try {
      if (comment === "supprimer") await administration.supprimerBibliotheque(racine);
      else await administration.oublierBibliotheque(racine);
      setCreees((anciennes) => anciennes.filter((autre) => autre.racine !== racine));
      setRetrait({ occupe: false });
      aller(ACCUEIL);
    } catch (souci) {
      setRetrait({ occupe: false, echec: souci instanceof Error ? souci.message : String(souci) });
    }
  };

  /** Chercher les documents qui disent la même chose. Elle ne retire rien (HER-08).
   *
   *  Mesuré à dix secondes sur deux cent quarante-trois documents : c'est long, donc on le dit
   *  pendant que ça dure, et le bouton ne se représente pas comme disponible. */
  const chercherLesDoublons = async (): Promise<void> => {
    if (administration === undefined || courante === undefined) return;
    setDoublons({ occupe: true });
    try {
      const trouves = await administration.doublonsDeBibliotheque(courante.racine);
      setDoublons({ occupe: false, trouves });
    } catch (souci) {
      setDoublons({ occupe: false, echec: souci instanceof Error ? souci.message : String(souci) });
    }
  };

  /** Retirer un document de la bibliothèque (HER-07).
   *
   *  On retire **de la liste affichée** ce qui vient de partir, et l'on redemande la bibliothèque :
   *  sans quoi l'écran garderait un document qui n'est plus là, et le catalogue aussi. */
  const retirerUnDocument = async (empreinte: string): Promise<void> => {
    if (administration === undefined || courante === undefined) return;
    setDoublons((avant) => ({ ...avant, occupe: true }));
    try {
      const compte = await administration.retirerDocument(courante.racine, empreinte);
      // Le contrat rend des tableaux mutables : les reconstruire en lecture seule les rendrait
      // inassignables à ce qu'on vient d'en lire, pour aucun gain.
      const sansLui = (documents: DocumentSuspect[]): DocumentSuspect[] =>
        documents.filter((document) => document.empreinte !== empreinte);
      // **La phrase dit ce qui a été fait, et rien de plus** (lot `0z decies`). Une source
      // absente du compte rendu voulait dire trois choses à la fois : qu'il n'y en avait pas,
      // qu'un dossier illisible l'avait cachée, ou qu'elle avait refusé de partir. L'hôte refuse
      // désormais les deux premiers cas avant d'écrire quoi que ce soit, et nomme le troisième
      // dans ses restes — alors la phrase redevient vraie.
      const sourceRestee = compte.restes.some((reste) => reste.quoi === "la source");
      const dit =
        compte.source !== undefined
          ? "Document retiré. Sa source est à la corbeille, d’où vous pouvez la ressortir."
          : sourceRestee
            ? "Document retiré de la bibliothèque."
            : "Document retiré de la bibliothèque. Il n’avait pas de source déposée.";
      setDoublons((avant) => ({
        occupe: false,
        retire: dit,
        restes: compte.restes,
        accompagnements: compte.accompagnementsRestants,
        ...(compte.inventaireIllisible === undefined ? {} : { inventaireIllisible: compte.inventaireIllisible }),
        ...(avant.trouves === undefined
          ? {}
          : {
              trouves: {
                // Un groupe qui tombe à un seul membre n'est plus un groupe : il ne double plus rien.
                groupes: avant.trouves.groupes
                  .map((groupe) => ({ ...groupe, documents: sansLui(groupe.documents) }))
                  .filter((groupe) => groupe.documents.length > 1),
                tropPeuDeTexte: sansLui(avant.trouves.tropPeuDeTexte),
              },
            }),
      }));
      setRegarde((avant) => (avant === empreinte ? undefined : avant));
      setRelectures((avant) => avant + 1);
    } catch (souci) {
      setDoublons((avant) => ({
        ...avant,
        occupe: false,
        echec: souci instanceof Error ? souci.message : String(souci),
      }));
    }
  };

  /** Les cas restants : ceux sur lesquels aucune décision n'a encore été prise. */
  const restants = useMemo(() => {
    if (vue === undefined) return undefined;
    const decides = new Set(decisions.map((prise) => prise.cas.id));
    return { ...vue, douteux: vue.douteux.filter((cas) => !decides.has(cas.id)) };
  }, [vue, decisions]);

  const enregistrerDecision = (cas: CasDouteux, decision: Decision): void => {
    if (administration === undefined || courante === undefined || regarde === undefined) {
      setDecisions((avant) => [...avant, { cas, decision }]);
      return;
    }
    void administration
      .enregistrerDecision(courante.racine, regarde, cas.id, decision)
      .then(() => setDecisions((avant) => [...avant, { cas, decision }]))
      .catch((souci: unknown) => setEchecOuverture(souci instanceof Error ? souci.message : String(souci)));
  };

  const annulerDerniereDecision = (): void => {
    const derniere = decisions[decisions.length - 1];
    if (derniere === undefined) return;
    if (administration === undefined || courante === undefined || regarde === undefined) {
      setDecisions((avant) => avant.slice(0, -1));
      return;
    }
    void administration
      .annulerDecision(courante.racine, regarde, derniere.cas.id)
      .then(() => setDecisions((avant) => avant.slice(0, -1)))
      .catch((souci: unknown) => setEchecOuverture(souci instanceof Error ? souci.message : String(souci)));
  };

  /** Créer une bibliothèque : l'hôte écrit, jamais la page. Sans hôte — sur le web — on le dit
   *  plutôt que de faire semblant d'avoir créé quelque chose. */
  const creer = async (description: DescriptionBibliotheque, dossier: string): Promise<void> => {
    if (administration === undefined)
      throw new Error("La création d’une bibliothèque demande l’application de bureau : elle seule écrit sur votre disque.");
    await administration.creerBibliotheque(dossier, description);
    await administration.retenirBibliotheque(dossier);
    setRacineTemporaire(undefined);
    setAccompagnements([]);
    setRefuses([]);
    setCreees((anciennes) => [...anciennes, { racine: dossier, description }]);
    aller({ ecran: "organisation" });
  };

  /** La bibliothèque ouverte. C'est elle dont on montre la file, et dont les écrans lisent.
   *
   *  Sur le bureau, la dernière ouverte, avec son dossier. **En ligne, celle que le service
   *  sert** — il n'y en a qu'une, et elle n'a pas de dossier. La condition dit la capacité et
   *  non l'hôte, comme `pont/choix.ts` : on lit sans pouvoir administrer, donc c'est le service
   *  qui répond. */
  const courante: { readonly racine: string } | undefined =
    creees[creees.length - 1] ?? (lecture !== undefined && administration === undefined ? SERVIE_EN_LIGNE : undefined);

  useEffect(() => {
    let vivant = true;
    if (administration === undefined || courante === undefined) {
      setApplicationEmbarquee(undefined);
      return () => {
        vivant = false;
      };
    }
    void administration
      .etatApplicationEmbarquee(courante.racine)
      .then((etat) => {
        if (vivant) setApplicationEmbarquee(etat);
      })
      .catch(() => {
        if (vivant) setApplicationEmbarquee(undefined);
      });
    return () => {
      vivant = false;
    };
  }, [administration, courante?.racine]);

  const mettreAJourApplication = useCallback(async (): Promise<void> => {
    if (administration === undefined || courante === undefined || applicationEmbarquee?.actionDisponible !== true) return;
    const confirme = globalThis.confirm(
      "Remplacer uniquement l’application sous applications/ ? Les sources, dérivés, index et la base ne seront pas modifiés.",
    );
    if (!confirme) return;
    const etat = await administration.mettreAJourApplicationEmbarquee(courante.racine);
    setApplicationEmbarquee(etat);
  }, [administration, applicationEmbarquee?.actionDisponible, courante?.racine]);

  const rechercherPartout = useCallback((requete: string) => {
    if (courante === undefined || lecture === undefined) return Promise.resolve([]);
    return lecture.rechercherBibliotheque(courante.racine, requete, 50);
  }, [courante?.racine, lecture]);

  const chargerImage = useCallback(async (adresse: string): Promise<string | undefined> => {
    const fichier = adresse.split("/").pop();
    if (courante === undefined || lecture === undefined || versionRegardee === undefined || fichier === undefined)
      return undefined;
    // Le NOM NU, sans séparateur. Le préfixe `pages/` appartient au port en ligne, le seul dont
    // la clé d'objet en a besoin : les trois portes du bureau le refusent (lot `0z nonies`).
    return lecture.imageDePage(courante.racine, versionRegardee, fichier);
  }, [courante?.racine, lecture, versionRegardee]);

  const tournerPageManuellement = useCallback((page: number, rotation: Rotation): void => {
    if (administration === undefined || courante === undefined || regarde === undefined) return;
    setRotationsManuelles((avant) => {
      const apres = new Map(avant);
      if (rotation === 0) apres.delete(page);
      else apres.set(page, rotation);
      return apres;
    });
    void administration.tournerPage(courante.racine, regarde, page, rotation).catch(() => {
      // Le disque tranche : si l'écriture échoue, on relit plutôt que de laisser l'écran
      // promettre une correction qui ne survivrait pas à la réouverture.
      void administration.rotationsManuelles(courante.racine, regarde).then(setRotationsManuelles);
    });
  }, [administration, courante?.racine, regarde]);

  // La relecture OCR fine reste un geste du bureau. Les images, elles, gardent ici leur nom
  // durable : `ImageSure` demande une adresse fraîche au voisinage de l'écran et sait réessayer
  // sans jamais révéler une image cassée.
  useEffect(() => {
    if (courante === undefined || lecture === undefined || administration === undefined || route.ecran !== "lecteur")
      return undefined;
    // Par le **rang** : c'est lui que les écrans passent, et le numéro imprimé manque sur
    // tout ouvrage qui ne numérote rien.
    const adresseDurable = imagesDePages.get(route.page);
    if (adresseDurable === undefined) return undefined;
    const fichier = adresseDurable.split("/").pop();
    if (fichier === undefined) return undefined;

    let vivant = true;
    if (regarde === undefined) return undefined;
    const passageOcr = passages.find((passage) => passage.page === route.page && passage.source === "ocr");
    if (passageOcr === undefined) return undefined;
    void lecture.versionActive(courante.racine, regarde)
      .then(async (version) => {
        if (version === undefined) return undefined;
        const langue = creees[creees.length - 1]?.description.schema?.langue ?? "fr";
        return administration.relireTexteDePage(courante.racine, version, fichier, langue).catch(() => undefined);
      })
      .then((texte) => {
        if (!vivant || texte === undefined || texte === passageOcr.texte) return;
        setVue((avant) =>
          avant === undefined
            ? avant
            : {
                ...avant,
                pages: avant.pages.map((autre) =>
                  autre.index === route.page
                    ? { ...autre, texte: [texte] }
                    : autre,
                ),
              },
        );
        setPassages((avant) =>
          avant.map((passage) => passage.rang === passageOcr.rang ? { ...passage, texte } : passage),
        );
      })
      .catch(() => {
        // Une image qui manque n'empêche pas de lire : l'écran le dit déjà à sa façon.
      });
    return () => {
      vivant = false;
    };
  }, [courante, route, imagesDePages, passages, administration, lecture, creees]);

  /** Ce qui, dans la file, justifie de relire la bibliothèque.
   *
   *  **Un traitement qui s'achève, et lui seul** : c'est lui qui pose une nouvelle version active
   *  (JOB-06). Une progression qui avance, un bail qui se renouvelle, un travail qui échoue ne
   *  changent rien à ce que les écrans lisent.
   *
   *  Mesuré le 22 octobre 2026 sur la bibliothèque réimportée : l'effet dépendait de `file`
   *  entière, que la veille réécrit toutes les deux secondes. Il relisait donc **70,2 Mo de
   *  versions toutes les deux secondes**, soit 35 Mo/s en continu depuis un volume externe, pour
   *  n'en tirer aucune différence. Un nombre stable à la place d'un tableau neuf suffit à
   *  l'arrêter. */
  const travauxAcheves = file.filter((travail) => travail.etat === "termine").length;

  // Ce que les écrans lisent vient de la bibliothèque ouverte, et non d'un instantané de
  // développement : sur le bureau, c'est le dépôt qui fait foi. On la relit après chaque
  // traitement, puisque c'est lui qui pose une nouvelle version active (JOB-06).
  useEffect(() => {
    if (courante === undefined || lecture === undefined) return undefined;
    let vivant = true;
    void Promise.all([lecture.apercuDeBibliotheque(courante.racine), lecture.classementsDeBibliotheque(courante.racine)])
      .then(([apercus, ranges]) => {
        if (!vivant) return;
        setDocuments(apercus);
        setClassements(ranges);
        // Au premier chargement on ouvre le plus récemment activé. Ensuite c'est la personne
        // qui choisit, et l'on ne lui reprend pas son choix : cet effet se rejoue à chaque
        // relecture de la file, toutes les deux secondes.
        setRegarde((avant) => avant ?? [...apercus].sort((a, b) => b.activeeLe - a.activeeLe)[0]?.empreinte);
        setRecuEnLigne("oui");
      })
      .catch((erreur: unknown) => {
        if (!vivant) return;
        // Ne pas être entré n'est pas une panne, et ce n'est pas une bibliothèque vide : c'est
        // l'état de tout le monde avant la cérémonie. On y conduit au lieu de se taire — le
        // silence menait au premier lancement, qui ne propose que des gestes de bureau.
        if (erreur instanceof PasIdentifie) {
          setRecuEnLigne("non");
          return;
        }
        // Une bibliothèque qui n'a rien traité n'a rien à montrer : les écrans le disent déjà.
      });
    return () => {
      vivant = false;
    };
  }, [courante, travauxAcheves, relectures]);

  /** Ce qu'on regardait, le temps qu'on le regardait : lu sans le remettre dans les dépendances
   *  de l'effet qui suit, sans quoi il se rejouerait à chaque document ouvert. */
  const regardeAlors = useRef(regarde);
  regardeAlors.current = regarde;

  // Changer de bibliothèque repart de zéro : garder le document d'une autre ferait lire une vue
  // qui n'appartient pas à celle qu'on vient d'ouvrir.
  //
  // **Mais seulement si l'on regardait un document.** Cet effet effaçait la vue en toutes
  // circonstances, y compris au démarrage, quand `courante` passe d'absente à présente — et la
  // vue chargée à ce moment-là est celle du jeu de démonstration, la seule qu'il y ait. Le
  // Lecteur était donc inatteignable en démonstration : on y naviguait, et l'on retombait sur
  // l'accueil, faute de vue. Sans document ouvert, il n'y a de toute façon rien à oublier.
  //
  // **Les passages suivent la vue, et pour la même raison.** Ils appartiennent au document
  // regardé, pas à la bibliothèque : les effacer en toutes circonstances effaçait au démarrage
  // ceux du jeu de démonstration, et l'écran de lecture du texte retombait sur « rien à
  // montrer » alors que le texte était là. La vue avait exactement ce défaut la veille ; il
  // vivait deux fois, à deux lignes d'écart.
  useEffect(() => {
    setRegarde(undefined);
    if (regardeAlors.current !== undefined) {
      setVue(undefined);
      setPassages([]);
    }
    setDocuments([]);
    setClassements(new Map());
    setRotationsManuelles(new Map());
  }, [courante?.racine]);

  // Le document regardé : sa vue et son texte. À part de la bibliothèque, parce qu'ils changent
  // pour une autre raison — on change de document sans que la bibliothèque bouge.
  useEffect(() => {
    if (courante === undefined || regarde === undefined || lecture === undefined) return undefined;
    let vivant = true;
    setDecisions([]);
    setPassages([]);
    setImagesDePages(new Map());
    setVersionRegardee(undefined);
    setRotationsManuelles(new Map());
    setEchecDeLecture(undefined);
    setChargementDocument(documents.find((document) => document.empreinte === regarde)?.nom ?? "ce document");
    // Les deux ensemble, mais pas mêlées : la vue porte les repères, les passages portent le
    // texte. La recherche les reçoit séparément et n'en recopie aucun dans l'autre.
    const decisionsLues = administration?.lireDecisions(courante.racine, regarde) ?? Promise.resolve(new Map());
    const rotationsLues = administration?.rotationsManuelles(courante.racine, regarde) ?? Promise.resolve(new Map<number, Rotation>());
    void Promise.all([
      lecture.vueDeDocument(courante.racine, regarde),
      lecture.passagesDeDocument(courante.racine, regarde),
      decisionsLues,
      rotationsLues,
    ])
      .then(async ([lue, lus, dejaPrises, rotations]) => {
        if (!vivant) return;
        setPassages(lus);
        setRotationsManuelles(rotations);
        if (lue !== undefined) {
          setImagesDePages(new Map(
            lue.pages.flatMap((page) => (page.image === undefined ? [] : [[page.index, page.image] as const])),
          ));
          // Les chemins `/donnees/pages/….webp` sont des repères de dépôt, pas des URL. Le même
          // port les résout au bureau (adresse locale éphémère) et en ligne (laissez-passer signé).
          // La condition sur `administration` qui vivait ici empêchait précisément la version en
          // ligne d'emprunter cette porte ; la grande page n'était par ailleurs jamais résolue.
          let visible = lue;
          const version = await lecture.versionActive(courante.racine, regarde);
          setVersionRegardee(version);
          if (version !== undefined) {
            visible = {
              ...lue,
              // Les deux noms restent durables. La grande page est signée au moment de son
              // ouverture ; chaque vignette l'est seulement lorsqu'elle approche de l'écran.
              pages: lue.pages,
            };
          }
          if (!vivant) return;
          setVue(visible);
          setDecisions(
            visible.douteux.flatMap((cas) => {
              const decision = dejaPrises.get(cas.id);
              return decision === undefined ? [] : [{ cas, decision }];
            }),
          );
        } else setVue(undefined);
        setChargementDocument(undefined);
      })
      .catch((souci: unknown) => {
        // Un document sans version active est traité plus haut, par `lue === undefined` : ce
        // n'est pas une panne, et ce n'est donc pas ici. Ce qui arrive ici EST une panne, et la
        // taire est ce qui a rendu une bibliothèque entière invisible le 14 novembre 2026 : le
        // paquet du 10 refusait un état écrit le 12, et l'écran montrait le vide sans un mot.
        // On nomme donc la cause, et on ne la confond pas avec « ce document n'a rien ».
        if (!vivant) return;
        setVue(undefined);
        setPassages([]);
        setChargementDocument(undefined);
        setEchecDeLecture(causeDeLEchec(souci));
      });
    return () => {
      vivant = false;
    };
  }, [courante, regarde, lecture, administration, documents]);

  // La file est à l'hôte : on la relit, on ne la devine pas. Toutes les deux secondes suffisent —
  // un traitement se compte en minutes, et un écran qui se redessine sans cesse fatigue.
  useEffect(() => {
    if (courante === undefined || administration === undefined) return undefined;
    let vivant = true;
    void administration.faireTourner(courante.racine).catch((erreur: unknown) => {
      setEchecOuverture(erreur instanceof Error ? erreur.message : String(erreur));
    });
    const relire = (): void => {
      void administration.travauxDe(courante.racine).then(({ travaux, refuses }) => {
        if (!vivant) return;
        // Même discipline que pour les travaux : ne republier que ce qui a changé. La file se relit
        // toutes les deux secondes, et republier un relevé identique rejoue toute la cascade —
        // c'est la version d'écran du refus répété à chaque tour dans le journal.
        setRefusesDeLaFile((anciens) =>
          anciens.length === refuses.length &&
          anciens.every((un, rang) => un.nom === refuses[rang]?.nom && un.raison === refuses[rang]?.raison)
            ? anciens
            : refuses,
        );
        // **Ne republier que ce qui a changé.** Relire est peu coûteux — 249 travaux font 137 Ko
        // et se lisent en 6 ms —, mais republier un relevé identique rejoue tout ce qui en
        // dépend, et l'un de ces dépendants relit la bibliothèque entière. En gardant la
        // référence précédente quand rien n'a bougé, la cascade s'arrête à sa source, pour tous
        // les dépendants d'aujourd'hui et ceux qu'on écrira.
        setFile((avant) => (memeFile(avant, travaux) ? avant : travaux));
      });
    };
    relire();
    const battement = globalThis.setInterval(relire, 2000);
    return () => {
      vivant = false;
      globalThis.clearInterval(battement);
    };
  }, [courante]);

  /** Ouvre une bibliothèque qui existe déjà. L'hôte la retient, pour la retrouver au prochain
   *  lancement ; un dossier qui n'en porte pas le dit, au lieu d'ouvrir un écran vide. */
  const ouvrir = async (mode: ModeOuverture = "durable"): Promise<void> => {
    if (administration === undefined) return;
    setEchecOuverture(undefined);
    try {
      const ouverte = await ouvrirBibliothequeDepuisDisque(administration, mode);
      if (ouverte === undefined) return;
      const { racine, description, temporaire } = ouverte;
      // En queue, jamais en tête : `derniere` est le dernier élément, et une bibliothèque
      // qu'on vient d'ouvrir est celle où l'on veut être.
      setAccompagnements([]);
      setRefuses([]);
      setCreees((anciennes) => [...anciennes.filter((autre) => autre.racine !== racine), { racine, description }]);
      setRacineTemporaire(temporaire ? racine : undefined);
      aller({ ecran: "organisation" });
    } catch (erreur) {
      setEchecOuverture(erreur instanceof Error ? erreur.message : String(erreur));
    }
  };

  /** La dernière bibliothèque créée : celle qu'on organise au sortir de l'assistant.
   *
   *  Elle n'est plus `courante`, qui peut désormais être la bibliothèque servie en ligne — et
   *  celle-là n'a pas de description à organiser. Les écrans de construction demandent la
   *  description ; ils ne s'ouvrent que sur ce que cette session a créé. */
  const derniere = creees[creees.length - 1];
  /** Le catalogue appartient à la bibliothèque, pas à son premier document.
   *
   *  Une bibliothèque vide n'a, par définition, aucune `vueDeDocument` à charger. La traiter
   *  comme une vue absente renvoyait pourtant `#catalogue` vers l'accueil : le lien changeait
   *  bien l'adresse, mais l'écran mentait sur la destination. Cette vue vide ne prétend rien
   *  avoir lu ; elle porte seulement les mots et le nom réels de la bibliothèque ouverte.
   *
   *  **Le bureau seul.** `derniere` ne vaut que pour une bibliothèque ouverte dans cette session,
   *  et la version en ligne n'en ouvre aucune : `courante` y désigne celle que le service sert,
   *  qui ne porte qu'une racine, sans nom ni mots. En ligne, une bibliothèque sans rien à montrer
   *  retombe donc encore sur l'accueil depuis `#catalogue`. Y remédier demande une description
   *  servie par le service, c'est-à-dire une donnée de plus, pas une réparation d'ici. */
  const vueDuCatalogue: VueBibliotheque | undefined =
    vue ??
    (route.ecran === "catalogue" && derniere !== undefined
      ? {
          id: derniere.description.id,
          nom: derniere.description.nom,
          mots: derniere.description.mots,
          compteurs: [],
          aVerifier: 0,
          filtres: [],
          pages: [],
          douteux: [],
        }
      : undefined);

  /** Dépose des fichiers : l'hôte copie les originaux et met la file à jour. */
  const montrerArrivee = (arrivee: ArriveeDeFichiers): void => {
    setFile(arrivee.travaux);
    setAccompagnements((anciens) => fusionnerAccompagnements(anciens, arrivee.accompagnements));
    setRefuses(arrivee.refuses);
  };

  const proposerDepotDepuisAccueil = (chemins: readonly string[]): void => {
    if (chemins.length === 0) return;
    setEchecDepotAccueil(undefined);
    setDepotAccueil(chemins);
  };

  const deposerDepuisAccueil = async (id: string): Promise<void> => {
    if (administration === undefined || depotAccueil.length === 0) return;
    const cible = creees.find((bibliotheque) => bibliotheque.description.id === id);
    if (cible === undefined) {
      setEchecDepotAccueil("Cette bibliothèque n’est plus disponible.");
      return;
    }
    try {
      setAccompagnements([]);
      setRefuses([]);
      montrerArrivee(await administration.deposer(cible.racine, depotAccueil));
      setDepotAccueil([]);
      setEchecDepotAccueil(undefined);
      setRacineTemporaire(undefined);
      setCreees((anciennes) => [...anciennes.filter((autre) => autre.racine !== cible.racine), cible]);
      aller({ ecran: "depot" });
    } catch (erreur) {
      setEchecDepotAccueil(erreur instanceof Error ? erreur.message : String(erreur));
    }
  };

  /** Le paquet reçoit les chemins réels déposés, fichiers comme dossiers récursifs.
   * La version web garde son dépôt HTML habituel ; aucun faux chemin local n'y est inventé. */
  useEffect(() => {
    if (administration === undefined) return;
    let arreter: (() => void) | undefined;
    let abandonne = false;
    void observerDepotsDeFichiers((chemins) => {
      if (route.ecran === "accueil") {
        proposerDepotDepuisAccueil(chemins);
        return;
      }
      if (courante === undefined) return;
      void administration
        .deposer(courante.racine, chemins)
        .then(montrerArrivee)
        .catch((erreur: unknown) => setEchecOuverture(erreur instanceof Error ? erreur.message : String(erreur)));
    })
      .then((retirerEcoute) => {
        if (abandonne) retirerEcoute();
        else arreter = retirerEcoute;
      })
      .catch((erreur: unknown) =>
        setEchecOuverture(erreur instanceof Error ? erreur.message : String(erreur)),
      );
    return () => {
      abandonne = true;
      arreter?.();
    };
  }, [administration, courante?.racine, route.ecran]);

  const choisirFichiersDepuisAccueil = async (): Promise<void> => {
    if (administration === undefined) return;
    const chemins = await administration.choisirFichiers("Quels fichiers ajouter ?");
    proposerDepotDepuisAccueil(chemins);
  };

  const deposerDesFichiers = async (racine: string): Promise<void> => {
    if (administration === undefined) return;
    const chemins = await administration.choisirFichiers("Quels fichiers ajouter ?");
    if (chemins.length === 0) return;
    montrerArrivee(await administration.deposer(racine, chemins));
  };

  const importerArchive = async (racine: string): Promise<void> => {
    if (administration === undefined) return;
    const chemins = await administration.choisirFichiers("Quel ZIP importer ?");
    if (chemins.length === 0) return;
    montrerArrivee(await administration.deposer(racine, chemins));
  };

  const analyserDesFichiers = async () => {
    if (administration === undefined) return undefined;
    const chemins = await administration.choisirFichiers("Quels documents et médias réunir ?");
    return chemins.length === 0 ? undefined : administration.analyserDepot(chemins);
  };

  const analyserUnDossier = async () => {
    if (administration === undefined) return undefined;
    const chemin = await administration.choisirDossier("Quel dossier analyser récursivement ?");
    return chemin === undefined ? undefined : administration.analyserDepot([chemin]);
  };

  const creerArchivePreparee = async (
    racine: string,
    analyse: import("@lienotheque/contrats").AnalyseDepot,
    principal: string,
    nom: string,
    deposerApres: boolean,
  ) => {
    if (administration === undefined) return undefined;
    const destination = await administration.choisirDossier("Où enregistrer le ZIP ?");
    if (destination === undefined) return undefined;
    const archive = await administration.creerArchive(
      analyse.fichiers.map((fichier) => fichier.chemin),
      principal,
      destination,
      nom,
    );
    if (deposerApres) montrerArrivee(await administration.deposer(racine, [archive.chemin]));
    return archive;
  };

  /** Met un travail en pause, le reprend, ou l'annule. L'hôte décide, l'écran demande. */
  const agir = async (racine: string, id: string, action: ActionTravail): Promise<void> => {
    if (administration === undefined) return;
    const apres = await administration.agirSurTravail(racine, id, action);
    setFile((anciens) => anciens.map((travail) => (travail.id === apres.id ? apres : travail)));
  };

  /** Montre quelques pages d'un document : c'est la première chose dont l'éditeur a besoin. */
  const montrerLesPages = async (racine: string, empreinte: string, nom: string, depuis: number): Promise<void> => {
    if (administration === undefined) return;
    setManiere((avant) => ({ ...avant, document: nom, empreinte, occupe: true, echec: undefined }));
    journaliser(`aperçu demandé · racine « ${racine} » · empreinte « ${empreinte} » · nom « ${nom} »`);
    try {
      const pages = await administration.apercuDePages(racine, empreinte, nom, depuis, 8);
      const connue = await administration.lireManiere(racine);
      setManiere((avant) => ({
        ...avant,
        document: nom,
        pages,
        // Une manière de lire déjà enregistrée se rouvre telle quelle : on la corrige, on ne la
        // retape pas (REC-06).
        brouillon: connue === undefined ? avant.brouillon : depuisRecette(connue),
        occupe: false,
      }));
    } catch (erreur) {
      journaliser(`aperçu refusé · ${erreur instanceof Error ? erreur.message : String(erreur)}`);
      setManiere((avant) => ({ ...avant, occupe: false, echec: erreur instanceof Error ? erreur.message : String(erreur) }));
    }
  };

  /** Essaie la manière de lire sur dix pages, sans rien enregistrer (REC-07). */
  const essayer = async (racine: string): Promise<void> => {
    if (administration === undefined) return;
    setManiere((avant) => ({ ...avant, occupe: true, echec: undefined }));
    try {
      // On essaie là où l'on regarde : les dix premières pages d'un document n'ont souvent rien
      // à lire, et un essai qui ne lit rien ne dit rien.
      const vue = await administration.essayerManiere(
        racine,
        maniere.empreinte,
        maniere.document,
        enRecette(maniere.brouillon),
        maniere.pages[0]?.rang ?? 0,
        10,
      );
      const bilan = bilanDEssai(vue);
      setManiere((avant) => ({
        ...avant,
        occupe: false,
        essai: { pages: bilan.pages, lus: bilan.lus, attendus: bilan.pages.length },
      }));
    } catch (erreur) {
      setManiere((avant) => ({ ...avant, occupe: false, echec: erreur instanceof Error ? erreur.message : String(erreur) }));
    }
  };

  /** Enregistre la manière de lire. C'est elle que les traitements emploieront ensuite. */
  const enregistrer = async (racine: string, brouillon: Brouillon): Promise<void> => {
    if (administration === undefined) return;
    setManiere((avant) => ({ ...avant, occupe: true, echec: undefined }));
    try {
      await administration.enregistrerManiere(racine, enRecette(brouillon));
      setManiere((avant) => ({ ...avant, brouillon, occupe: false }));
      // On revient au traitement : c'est de là qu'on venait, et c'est là qu'on reprend les
      // travaux que l'absence de manière de lire avait arrêtés.
      aller({ ecran: "depot" });
    } catch (erreur) {
      setManiere((avant) => ({ ...avant, occupe: false, echec: erreur instanceof Error ? erreur.message : String(erreur) }));
    }
  };

  /** Ranger un document à la main, depuis le Catalogue.
   *
   *  La table de la bibliothèque fait foi ; celle que l'écran tient n'est que ce qu'on vient
   *  d'en lire. On l'avance tout de suite pour que le geste se voie, et si l'hôte refuse on
   *  relit plutôt que de garder à l'écran un classement qui n'existe pas sur le disque. */
  const classer = (classement: ClassementLocal): void => {
    if (courante === undefined) return;
    setClassements((avant) => new Map(avant).set(classement.empreinte, classement));
    if (lecture === undefined) return;
    void lecture.classerDocument(courante.racine, classement).catch(() => {
      void lecture.classementsDeBibliotheque(courante.racine)
        .then(setClassements)
        .catch(() => undefined);
    });
  };

  /** Une version de plus du schéma. L'hôte réécrit la description : la page n'écrit jamais. */
  const organiser = async (schema: SchemaBibliotheque): Promise<void> => {
    if (derniere === undefined) return;
    const description = { ...derniere.description, schema };
    if (administration !== undefined) await administration.ecrireBibliotheque(derniere.racine, description);
    setCreees((anciennes) => anciennes.map((creee) => (creee === derniere ? { ...creee, description } : creee)));
  };

  // L'accueil montre les bibliothèques ouvertes. Sans cela, l'administrateur qui vient d'en
  // créer une retombe sur le premier lancement, comme s'il n'avait rien fait.
  const aLAccueil: DonneesAccueil =
    administration === undefined && lecture !== undefined && documents.length > 0
      ? {
          ...donnees,
          reprises: [],
          bibliotheques: [
            {
              id: "bibliotheque-en-ligne",
              // **Son nom, et non un mot écrit ici.** La vue d'un document porte `nom` et `mots`
              // de la bibliothèque, construits à l'ingestion et publiés tels quels : le service
              // expose donc son identité depuis toujours, et il suffisait de la lire. Tant
              // qu'aucune vue n'est arrivée, on la **désigne** sans prétendre la nommer.
              nom: vue?.nom ?? "Bibliothèque en ligne",
              href: "#catalogue",
              collection: "research",
              icones: ["livre"],
              compteurs: compteursDeBibliotheque(documents),
              ...(vue === undefined || vue.aVerifier === 0 ? {} : { aVerifier: vue.aVerifier }),
              hebergement: { libelle: "En ligne", icones: ["nuage"] },
              etat: { libelle: "Prêt", icone: "valide" },
              ouverte: "à l’instant",
            },
          ],
        }
      : creees.length === 0
        ? donnees
      : {
          ...donnees,
          bibliotheques: creees.map((creee) =>
            pourLAccueil(
              creee.description,
              creee === courante ? vue : undefined,
              "Sur cet ordinateur",
              creee === courante && documents.length > 0 ? compteursDeBibliotheque(documents) : undefined,
            ),
          ),
        };

  /** Ce qu'on montre quand il n'y a rien à montrer — **et qui dépend de qui répond**.
   *
   *  Sur le bureau : le premier lancement, qui propose de créer ou d'ouvrir. En ligne, ces deux
   *  gestes n'existent pas — `creer` lève, `ouvrir` n'est même pas passé — et les proposer
   *  disait à quelqu'un d'identifié qu'il n'avait rien, alors que sa bibliothèque existait et
   *  était simplement vide. Deux écrans honnêtes à la place : la cérémonie quand le service
   *  nous a refusés, l'attente quand il nous a reçus et n'a rien.
   *
   *  Tant qu'on ne sait pas encore — la première demande n'est pas revenue — on montre une
   *  vérification explicite plutôt que la cérémonie. Une fois reçu, l'écran vide confirme
   *  l'entrée : employer le même texte dans les deux états a fait croire à un blocage réel dans
   *  Safari le 24 octobre 2026. */
  const sansRienAMontrer = (): JSX.Element => {
    if (administration === undefined && lecture !== undefined) {
      if (recuEnLigne === "non") return <Entrer onEntre={() => aller({ ecran: "catalogue" })} />;
      if (recuEnLigne !== "oui") return <RienAMontrer theme={theme} etat="verification" />;
      return aLAccueil.bibliotheques.length === 0 ? (
        <RienAMontrer theme={theme} etat="vide" />
      ) : (
        <Accueil
          donnees={aLAccueil}
          onOuvrir={() => {
            // L'Accueil ne suppose pas qu'un document soit encore sélectionné : une relance ou
            // un retour depuis une adresse vide peut avoir effacé ce choix. Ouvrir la carte
            // choisit donc explicitement le premier document publié avant d'ouvrir le Catalogue.
            // Changer seulement le fragment laissait sinon l'adresse sur `#catalogue` tandis
            // que l'écran, faute de vue active, restait visuellement sur l'Accueil.
            const premier = documents[0]?.empreinte;
            if (premier !== undefined) setRegarde(premier);
            aller({ ecran: "catalogue" });
          }}
        />
      );
    }
    return aLAccueil.bibliotheques.length === 0 ? (
      <PremierLancement
        theme={theme}
        onCreer={() => aller({ ecran: "creer" })}
        onFichiers={deposer}
        onOuvrir={administration !== undefined ? () => void ouvrir() : undefined}
        onTesterCopie={administration !== undefined ? () => void ouvrir("temporaire") : undefined}
        echec={echecOuverture}
      />
    ) : (
      <Accueil
        donnees={aLAccueil}
        onFichiers={deposer}
        onParcourir={administration !== undefined ? () => void choisirFichiersDepuisAccueil() : undefined}
        depotEnAttente={depotAccueil.map((chemin) => chemin.split(/[\\/]/).at(-1) ?? chemin)}
        onChoisirBibliothequePourDepot={(id) => void deposerDepuisAccueil(id)}
        onAnnulerDepot={() => {
          setDepotAccueil([]);
          setEchecDepotAccueil(undefined);
        }}
        echecDepot={echecDepotAccueil}
        onCreer={() => aller({ ecran: "creer" })}
        onOuvrir={(id) => void choisirBibliotheque(id)}
        {...(absente === undefined ? {} : { bibliothequeAbsente: absente })}
        onOuvrirUnDossier={administration !== undefined ? () => void ouvrir() : undefined}
        onTesterCopie={administration !== undefined ? () => void ouvrir("temporaire") : undefined}
        onRenommer={renommerBibliotheque}
        applicationEmbarquee={applicationEmbarquee}
        onMettreAJourApplication={() => void mettreAJourApplication()}
      />
    );
  };

  const ecran = ((): JSX.Element | null => {
    // Avant tout le reste : cet écran doit s'afficher **sans session**, donc sans rien attendre
    // du pont ni d'une bibliothèque. Le placer plus bas l'aurait mis derrière des gardes qui
    // supposent une bibliothèque ouverte.
    if (route.ecran === "entrer")
      return (
        <Entrer
          {...(route.invitation === undefined ? {} : { invitation: route.invitation })}
          // **Sans cette ligne, enrôler une clé de plus était impossible**, et c'est resté vrai
          // tant que personne n'a essayé : `Entrer` ne propose l'enrôlement que si on lui dit
          // qu'une session est ouverte, et personne ne le lui disait. Les boutons existaient,
          // partaient dans le paquet, et aucun écran ne les rendait jamais. Trouvé le 29 octobre
          // 2026, en cherchant par où cliquer.
          //
          // `recuEnLigne` est la seule réponse honnête à « y a-t-il une session ? » : le témoin
          // est `HttpOnly`, aucun script ne le lit, et l'on ne l'apprend qu'en demandant au
          // service et en voyant si l'on est reçu. « oui » veut dire reçu.
          //
          // L'autre rendu d'`Entrer`, plus haut, reste sans cette propriété : c'est la branche de
          // qui n'est pas entré, et lui proposer d'enrôler n'aurait aucun sens.
          identifie={recuEnLigne === "oui"}
          onEntre={() => aller({ ecran: "catalogue" })}
        />
      );
    if (route.ecran === "reglages") return <Reglages theme={theme} onThemeChange={changerTheme} />;
    if (route.ecran === "maniere")
      return derniere === undefined ? (
        <PremierLancement
          theme={theme}
          onCreer={() => aller({ ecran: "creer" })}
          onFichiers={deposer}
          onOuvrir={administration !== undefined ? () => void ouvrir() : undefined}
          onTesterCopie={administration !== undefined ? () => void ouvrir("temporaire") : undefined}
          echec={echecOuverture}
        />
      ) : (
        <ManiereDeLire
          description={derniere.description}
          document={maniere.document}
          pages={maniere.pages}
          brouillon={maniere.brouillon}
          onBrouillon={(brouillon) => setManiere((avant) => ({ ...avant, brouillon }))}
          onEssayer={() => void essayer(derniere.racine)}
          onEnregistrer={(brouillon) => void enregistrer(derniere.racine, brouillon)}
          onAutresPages={(depuis) => void montrerLesPages(derniere.racine, maniere.empreinte, maniere.document, depuis)}
          {...(maniere.essai === undefined ? {} : { essai: maniere.essai })}
          {...(maniere.occupe === undefined ? {} : { occupe: maniere.occupe })}
          {...(maniere.echec === undefined ? {} : { echec: maniere.echec })}
        />
      );
    if (route.ecran === "depot")
      return derniere === undefined ? (
        <PremierLancement
          theme={theme}
          onCreer={() => aller({ ecran: "creer" })}
          onFichiers={deposer}
          onOuvrir={administration !== undefined ? () => void ouvrir() : undefined}
          onTesterCopie={administration !== undefined ? () => void ouvrir("temporaire") : undefined}
          echec={echecOuverture}
        />
      ) : (
        <Depot
          description={derniere.description}
          travaux={file}
          accompagnements={accompagnements}
          refuses={refuses}
          refusesDeLaFile={refusesDeLaFile}
          onParcourir={administration !== undefined ? () => void deposerDesFichiers(derniere.racine) : undefined}
          onImporterArchive={administration !== undefined ? () => void importerArchive(derniere.racine) : undefined}
          onAnalyserFichiers={administration !== undefined ? analyserDesFichiers : undefined}
          onAnalyserDossier={administration !== undefined ? analyserUnDossier : undefined}
          onCreerArchive={
            administration !== undefined
              ? (analyse, principal, nom, deposerApres) => creerArchivePreparee(derniere.racine, analyse, principal, nom, deposerApres)
              : undefined
          }
          onFichiers={deposer}
          onAction={(id, action) => void agir(derniere.racine, id, action)}
          onVerifier={() => aller({ ecran: "verifier" })}
          onCatalogue={() => aller({ ecran: "catalogue" })}
          onOrganisation={() => aller({ ecran: "organisation" })}
          {...(administration === undefined ? {} : { onRetirer: () => aller({ ecran: "retirer" }) })}
          {...(administration === undefined ? {} : { onDoublons: () => aller({ ecran: "doublons" }) })}
          onManiere={
            administration !== undefined
              ? (empreinte, nom) => {
                  aller({ ecran: "maniere" });
                  void montrerLesPages(derniere.racine, empreinte, nom, 0);
                }
              : undefined
          }
        />
      );
    if (route.ecran === "organisation")
      return derniere === undefined ? (
        <PremierLancement
          theme={theme}
          onCreer={() => aller({ ecran: "creer" })}
          onFichiers={deposer}
          onOuvrir={administration !== undefined ? () => void ouvrir() : undefined}
          onTesterCopie={administration !== undefined ? () => void ouvrir("temporaire") : undefined}
          echec={echecOuverture}
        />
      ) : (
        <Organisation
          description={derniere.description}
          onSchema={organiser}
          onValider={() => aller({ ecran: "depot" })}
          exemples={exemples}
        />
      );
    if (route.ecran === "retirer")
      return derniere === undefined ? (
        sansRienAMontrer()
      ) : (
        <Retirer
          nom={derniere.description.nom}
          racine={derniere.racine}
          onOublier={() => void retirer(derniere.racine, "oublier")}
          onSupprimer={() => void retirer(derniere.racine, "supprimer")}
          onAnnuler={() => aller({ ecran: "depot" })}
          {...(retrait.echec === undefined ? {} : { echec: retrait.echec })}
          occupe={retrait.occupe}
        />
      );
    if (route.ecran === "doublons")
      return derniere === undefined || administration === undefined ? (
        sansRienAMontrer()
      ) : (
        <Doublons
          nom={derniere.description.nom}
          onChercher={() => void chercherLesDoublons()}
          onRetirer={(empreinte) => void retirerUnDocument(empreinte)}
          onRetour={() => aller({ ecran: "catalogue" })}
          {...(doublons.trouves === undefined ? {} : { trouves: doublons.trouves })}
          {...(doublons.echec === undefined ? {} : { echec: doublons.echec })}
          {...(doublons.retire === undefined ? {} : { retire: doublons.retire })}
          {...(doublons.restes === undefined ? {} : { restes: doublons.restes })}
          {...(doublons.accompagnements === undefined ? {} : { accompagnements: doublons.accompagnements })}
          {...(doublons.inventaireIllisible === undefined ? {} : { inventaireIllisible: doublons.inventaireIllisible })}
          occupe={doublons.occupe}
        />
      );
    if (route.ecran === "creer")
      return (
        <Creer
          modeles={modeles}
          prises={creees.map((creee) => creee.description.id)}
          onCreer={creer}
          onAnnuler={() => aller(ACCUEIL)}
          onChoisirDossier={
            administration !== undefined ? () => administration.choisirDossier("Où vivra cette bibliothèque ?") : undefined
          }
        />
      );
    if (route.ecran === "catalogue")
      // Le catalogue d'une bibliothèque dont on connaît les documents mais pas encore la vue
      // n'est pas « rien à montrer » : c'est « pas encore montré ». L'application sélectionne
      // d'elle-même le document le plus récemment activé dès que l'aperçu arrive, et la vue suit
      // — mais entre les deux, `sansRienAMontrer` rendait l'**accueil**. Un écran juste, et pas
      // celui qu'on avait demandé : qui tape `#catalogue` se retrouvait à l'accueil sans qu'un
      // mot l'explique.
      return vueDuCatalogue === undefined ? (
        // Une lecture qui a échoué n'est pas une ouverture en cours : sans ce premier test, elle
        // s'affichait comme « Ouverture de la bibliothèque… », c'est-à-dire comme une attente
        // qui ne finit jamais. C'est l'autre moitié du silence du 14 novembre 2026 — la vue de
        // repli du catalogue n'existe qu'au bureau, donc en ligne le message n'avait aucun
        // chemin par lequel paraître.
        echecDeLecture !== undefined ? (
          <RienAMontrer theme={theme} etat="illisible" cause={echecDeLecture} />
        ) : documents.length > 0 ? (
          <RienAMontrer theme={theme} etat="ouverture" />
        ) : (
          sansRienAMontrer()
        )
      ) : (
        <Catalogue
          vue={vueDuCatalogue}
          chargerImage={chargerImage}
          texteLu={passages.length > 0}
          {...(passages[0] === undefined ? {} : { premierePageTexte: passages[0].page })}
          {...(chargementDocument === undefined ? {} : { chargementDocument })}
          {...(echecDeLecture === undefined ? {} : { echecDeLecture })}
          {...(derniere?.description.schema === undefined ? {} : { schema: derniere.description.schema })}
          {...(regarde === undefined ? {} : { empreinte: regarde })}
          {...(regarde === undefined || classements.get(regarde) === undefined
            ? {}
            : { classement: classements.get(regarde) })}
          onClasser={classer}
          documents={documents}
          classements={classements}
          onDocument={setRegarde}
          {...(route.page === undefined ? {} : { page: route.page })}
          onPage={(page) => aller({ ecran: "catalogue", page })}
          onLecteur={(page, element) => aller({ ecran: "lecteur", page, element })}
          {...(administration === undefined ? {} : { onDoublons: () => aller({ ecran: "doublons" }) })}
          {...(administration === undefined ? {} : { onAjouter: () => aller(ACCUEIL) })}
        />
      );
    if (vue === undefined || restants === undefined) return sansRienAMontrer();
    if (route.ecran === "verifier")
      return (
        <Verifier
          vue={restants}
          onDecision={enregistrerDecision}
          onAnnuler={annulerDerniereDecision}
          {...(decisions.length === 0 ? {} : { derniere: decisions[decisions.length - 1]! })}
        />
      );
    // Un document composé en texte n'a aucune image, donc aucune page dans sa vue — mais son
    // texte, lui, a été lu entièrement. Le Lecteur ne saurait qu'en dire « rien à montrer » ;
    // cet écran-ci le montre. Le choix se fait sur ce qu'on a, jamais sur le format : c'est le
    // même fait qui vaut pour un PDF composé en texte et pour un EPUB.
    if (route.ecran === "lecteur" && parOuLire(vue.pages.length, passages.length) === "texte")
      return (
        <LectureDuTexte
          vue={vue}
          {...(documents.find((document) => document.empreinte === regarde)?.nom === undefined
            ? {}
            : { document: documents.find((document) => document.empreinte === regarde)!.nom })}
          passages={passages}
          page={route.page}
          {...(route.cibleRecherche === undefined ? {} : { cibleRecherche: route.cibleRecherche })}
          imagesPartielles={quelquesImagesSeulement(vue.pages.length, passages.length)}
          onPage={(page) => aller({ ecran: "lecteur", page })}
        />
      );
    if (route.ecran === "lecteur")
      return (
        <Lecteur
          vue={vue}
          {...(documents.find((document) => document.empreinte === regarde)?.nom === undefined
            ? {}
            : { document: documents.find((document) => document.empreinte === regarde)!.nom })}
          page={route.page}
          element={route.element ?? ""}
          // La vue porte les repères, les passages portent le texte : sans ce témoin, un
          // document sans page renverrait à une recherche qui ne rendrait rien.
          texteLu={passages.length > 0}
          passagesPage={passages.filter((passage) => passage.page === route.page)}
          chargerImage={chargerImage}
          rotation={rotationsManuelles.get(route.page) ?? 0}
          {...(administration === undefined ? {} : { onTourner: tournerPageManuellement })}
          {...(route.cibleRecherche === undefined ? {} : { cibleRecherche: route.cibleRecherche })}
          {...(lecture === undefined || lecture.traduirePage === undefined || courante === undefined || regarde === undefined
            ? {}
            : {
                onTraduire: async (page: number) => {
                  const version = await lecture.versionActive(courante.racine, regarde);
                  if (version === undefined) throw new Error("Aucune version active ne peut être traduite.");
                  return lecture.traduirePage!(courante.racine, version, page);
                },
              })}
          onPage={(page) => aller({ ecran: "lecteur", page })}
          onElement={(element) => aller({ ecran: "lecteur", page: route.page, element })}
        />
      );
    return sansRienAMontrer();
  })();

  return (
    <div className={`ln-application${PLEINE_HAUTEUR.has(route.ecran) ? " ln-application--pleine" : ""}`}>
      <a className="ln-skip" href="#contenu">
        Aller au contenu
      </a>
      <EnTete
        theme={theme}
        onThemeChange={changerTheme}
        onRecherche={(texte) => {
          setRequeteRecherche(texte);
          setCherche(true);
        }}
        requeteRecherche={requeteRecherche}
        onRequeteRecherche={setRequeteRecherche}
        donnees={aLAccueil}
        nomRecherche={derniere?.description.nom ?? vue?.nom}
        enTraitement={file.filter((travail) => travail.etat === "en_cours" || travail.etat === "verrouille").length}
        // Les deux états d'échec, et non le seul définitif : un échec reprenable attend lui aussi
        // qu'on le regarde, et le distinguer ici obligerait à expliquer la nuance dans un badge.
        enEchec={
          file.filter((travail) => travail.etat === "en_echec_definitif" || travail.etat === "en_echec_recuperable")
            .length
        }
      />
      {racineTemporaire === undefined ? null : (
        <p className="ln-ouverture-temporaire" role="status">
          <strong>Copie ouverte temporairement.</strong> Ce chemin ne sera pas mémorisé au prochain lancement.
        </p>
      )}
      <div className="ln-application__vue">{ecran}</div>
      {cherche && vue !== undefined ? (
        <Recherche
          vue={vue}
          passages={passages}
          actions={
            derniere === undefined
              ? undefined
              : [
                  { cle: "organisation", titre: "Revoir l’organisation", source: derniere.description.nom, aussi: ["axes", "valeurs", "ranger"] },
                  { cle: "depot", titre: "Ajouter des fichiers", source: derniere.description.nom, aussi: ["déposer", "traitement", "file"] },
                  { cle: "verifier", titre: "Vérifier ce qui attend un œil", source: derniere.description.nom, aussi: ["doutes", "cas"] },
                  { cle: "maniere", titre: "Revoir la manière de lire", source: derniere.description.nom, aussi: ["recette", "zones", "lecture"] },
                ]
          }
          requeteInitiale={requeteRecherche}
          rechercherBibliotheque={rechercherPartout}
          // Rien à mettre quand on ne sait pas : `Recherche` retombe sur `vue.nom`, qui est le
          // nom réel. Lui donner un mot de remplacement l'empêchait de le trouver.
          {...(derniere === undefined ? {} : { nomBibliotheque: derniere.description.nom })}
          onFermer={() => {
            setCherche(false);
            setRequeteRecherche("");
          }}
          onOuvrir={(resultat) => {
            setCherche(false);
            setRequeteRecherche("");
            if (resultat.document !== undefined) setRegarde(resultat.document);
            if (resultat.page !== undefined)
              aller(
                resultat.element === undefined
                  ? { ecran: "lecteur", page: resultat.page, ...(resultat.cibleRecherche === undefined ? {} : { cibleRecherche: resultat.cibleRecherche }) }
                  : { ecran: "lecteur", page: resultat.page, element: resultat.element, ...(resultat.cibleRecherche === undefined ? {} : { cibleRecherche: resultat.cibleRecherche }) },
              );
          }}
          onEcouter={(resultat) => {
            setCherche(false);
            setRequeteRecherche("");
            if (resultat.page !== undefined && resultat.element !== undefined)
              aller({ ecran: "lecteur", page: resultat.page, element: resultat.element });
          }}
          onAction={(cle) => {
            setCherche(false);
            setRequeteRecherche("");
            if (cle === "organisation") aller({ ecran: "organisation" });
            else if (cle === "depot") aller({ ecran: "depot" });
            else if (cle === "verifier") aller({ ecran: "verifier" });
            else if (cle === "maniere") aller({ ecran: "maniere" });
          }}
        />
      ) : null}
      {/* Les mesures du lot 0 n'apparaissent **que sur une bibliothèque d'essai**.
          Ce bloc s'affichait dès qu'un hôte répondait, donc sous une vraie bibliothèque de 243
          documents, où il n'a rien à faire : « quatre capacités à éprouver avant de décider du
          socle » s'adresse à nous, pas à qui veut lire ses livres. */}
      {administration !== undefined && courante === undefined ? (
        <div className="ln-layout">
          <Prototype />
        </div>
      ) : null}
    </div>
  );
}
