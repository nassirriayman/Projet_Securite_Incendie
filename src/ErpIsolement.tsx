import { useEffect } from "react";
import {
  Card, QuestionList, SummaryAside, countIssues, createBuilder, useReport, fmt, useAnswers,
  type Question, type ReportItem,
} from "./coQuestions";

type YesNo = "yes" | "no";
export type IsoSectionId = "co6" | "co7" | "co8" | "co9" | "co10";
const ISO_SECTIONS: IsoSectionId[] = ["co6", "co7", "co8", "co9", "co10"];

export const ISO_ARTICLES: Array<{ id: IsoSectionId; anchor: string; code: string; title: string }> = [
  { id: "co6", anchor: "co-6", code: "CO 6", title: "Situation vis-à-vis des tiers" },
  { id: "co7", anchor: "co-7", code: "CO 7", title: "Isolement latéral (tiers contigus)" },
  { id: "co8", anchor: "co-8", code: "CO 8", title: "Bâtiments en vis-à-vis" },
  { id: "co9", anchor: "co-9", code: "CO 9", title: "Tiers superposés" },
  { id: "co10", anchor: "co-10", code: "CO 10", title: "Franchissement de l’isolement" },
];

export function ErpIsolement({
  sharedHeight,
  sharedCategory,
  onIssuesChange,
  onReport,
  onStackedChange,
}: {
  /** Hauteur saisie dans la partie 02 (CO 1) : reprise automatiquement. */
  sharedHeight?: number;
  /** Catégorie (1 à 5) retenue dans la partie 02 : reprise automatiquement. */
  sharedCategory?: number;
  onIssuesChange?: (issues: Record<IsoSectionId, number>) => void;
  /** Bilan de la partie pour le rapport ERP. */
  onReport?: (items: ReportItem[]) => void;
  /** Tiers superposé et degré du plancher d’isolement (CO 9), transmis à la partie 04. */
  onStackedChange?: (info: { stacked?: YesNo; floorHours?: number; lateral?: YesNo; facing?: YesNo; sleeping?: YesNo }) => void;
}) {
  const [answers, onAnswer] = useAnswers("isolement.answers");
  const notApplicable = sharedCategory === 5;
  const builder = (section: IsoSectionId) => createBuilder<IsoSectionId>(section, answers);

  /* ---------- CO 6 : situation de l’établissement ---------- */
  const co6 = builder("co6");
  const height = sharedHeight ?? co6.number("h", "CO 7 · CO 8 · CO 9", "Hauteur du plancher bas du niveau le plus haut accessible au public", "m", undefined, {
    hint: "Même donnée que dans la partie 02 (CO 1). Seuil clé : 8 m.",
  });
  const lateral = co6.yesno("lateral", "CO 6 § 1 · CO 7", "Un bâtiment ou un local occupé par un tiers est-il accolé à l’établissement ?", {
    hint: "Tiers : tout occupant autre que l’exploitant de l’ERP (logements, bureaux, autre commerce…), séparé par un mur mitoyen.",
  });
  const facing = co6.yesno("facing", "CO 6 § 1 · CO 8", "Un bâtiment tiers fait-il face à l’établissement, de l’autre côté d’une aire libre ?");
  const stacked = co6.yesno("stacked", "CO 6 § 1 · CO 9", "Un tiers occupe-t-il un niveau au-dessus ou au-dessous de l’établissement, dans le même bâtiment ?");

  let riskParticular: "yes" | "no" | undefined;
  if (lateral === "yes" || stacked === "yes") {
    riskParticular = co6.yesno("rp", "CO 6 § 2", "L’établissement ou un tiers voisin est-il à risques particuliers ?", {
      hint: "Oui si le règlement le classe ainsi (par exemple : magasins M et salles d’exposition T sans sprinkleurs, bibliothèques S), s’il abrite une installation classée (ICPE) à risque d’incendie ou d’explosion, ou si la commission de sécurité l’a décidé (fort potentiel calorifique, matières très inflammables).",
      infoYes: "Risques particuliers : les degrés d’isolement exigés sont augmentés.",
      infoNo: "Risques courants.",
    });
  }
  const needSleeping = facing === "yes" || (lateral === "yes" && height !== undefined && height < 8);
  let sleeping: "yes" | "no" | undefined;
  if (needSleeping) {
    sleeping = co6.yesno("sleep", "CO 7 § 4 · CO 8", "L’établissement comporte-t-il des locaux réservés au sommeil au-dessus du premier étage ?", {
      hint: "Hôtel, internat, hôpital… Ces locaux rendent l’isolement plus exigeant.",
    });
  }
  const isolated = lateral === "no" && facing === "no" && stacked === "no";
  const rp = riskParticular === "yes";

  /* ---------- CO 7 : tiers contigus ---------- */
  const co7 = builder("co7");
  let co7DihedralNote: string | undefined;
  // Le degré exigé (2 h ou 3 h) dépend des risques particuliers : on attend la réponse du CO 6.
  if (lateral === "yes" && riskParticular !== undefined) {
    const wallHours = rp ? 3 : 2;
    co7.yesno(`wall${wallHours}`, "CO 7 § 1", `La paroi d’isolement avec le tiers est-elle coupe-feu ${wallHours} h ?`, {
      expect: "yes", nc: `Paroi d’isolement latéral CF ${wallHours} h exigée.`,
      hint: `${rp ? "3 h car un des bâtiments est à risques particuliers. " : ""}Équivalent européen : EI ${wallHours * 60} (REI ${wallHours * 60} si la paroi est porteuse).`,
    });
    if (co7.yesno("independent", "CO 7 § 1", "Les structures des deux bâtiments sont-elles indépendantes ?", {
      hint: "L’effondrement de l’un ne doit pas entraîner celui de l’autre.",
      okYes: "Conforme : structures indépendantes.",
    }) === "no") {
      co7.yesno(`stability${wallHours}`, "CO 7 § 1", `Les structures principales sont-elles stables au feu ${wallHours} h ?`, {
        nested: true, expect: "yes",
        nc: `Structures liées : leur stabilité au feu doit être de ${wallHours} h, comme la paroi d’isolement.`,
      });
    }

    const roofs = co7.choice("roofs", "CO 7 §§ 2 et 3", "Comment se situent les toitures des deux bâtiments ?", [
      { value: "dominates", label: "La façade de l’un domine la toiture de l’autre" },
      { value: "same", label: "Toitures au même niveau" },
    ]);
    if (roofs === "dominates") {
      const solution = co7.choice("domSolution", "CO 7 § 2", "Quelle disposition est réalisée ?", [
        { value: "facade", label: "Façade dominante traitée" },
        { value: "roof", label: "Toiture basse traitée" },
        { value: "none", label: "Aucune" },
      ], {
        nested: true,
        hint: "Il en faut au moins une des deux.",
        results: { none: { status: "nc", text: "Une des deux dispositions du § 2 doit être réalisée." } },
      });
      if (solution === "facade") {
        co7.number("domFacadeHeight", "CO 7 § 2", "Hauteur de façade CF 2 h au-dessus de la ligne d’héberge", "m", { test: (v) => v >= 8, expected: "8 m minimum" }, {
          nested: true, hint: "Ligne d’héberge : ligne où la toiture la plus basse rencontre la façade du bâtiment le plus haut.",
        });
        co7.yesno("domFacadeBaies", "CO 7 § 2", "Les baies de cette zone sont-elles fermées par des éléments PF 2 h ?", {
          nested: true, expect: "yes", nc: "Baies de la façade dominante : éléments pare-flammes 2 h exigés.",
        });
      }
      if (solution === "roof") {
        co7.number("domRoofWidth", "CO 7 § 2", `Largeur de toiture basse réalisée PF ${rp ? "1 h" : "½ h"}, mesurée depuis la façade`, "m",
          { test: (v) => v >= (rp ? 8 : 4), expected: `${rp ? 8 : 4} m minimum` },
          { nested: true, hint: rp ? "Valeurs portées à PF 1 h et 8 m car un des bâtiments est à risques particuliers." : undefined });
      }
    }
    if (roofs === "same") {
      const solution = co7.choice("sameSolution", "CO 7 § 3", "Quelle disposition est réalisée ?", [
        { value: "wall", label: "Paroi prolongée hors toiture" },
        { value: "roof", label: "Une toiture traitée" },
        { value: "none", label: "Aucune" },
      ], {
        nested: true,
        hint: "Il en faut au moins une des deux.",
        results: { none: { status: "nc", text: "Une des deux dispositions du § 3 doit être réalisée." } },
      });
      if (solution === "wall") {
        co7.number("sameWallHeight", "CO 7 § 3", "Hauteur de la paroi PF 1 h au-dessus des toitures", "m", { test: (v) => v >= 1, expected: "1 m minimum" }, { nested: true });
      }
      if (solution === "roof") {
        co7.number("sameRoofWidth", "CO 7 § 3", "Largeur de toiture réalisée PF ½ h, mesurée depuis la couverture voisine", "m", { test: (v) => v >= 4, expected: "4 m minimum" }, { nested: true });
      }
    }

    /* § 4 : façades en angle rentrant */
    if (height === undefined) {
      co7DihedralNote = "CO 7 § 4 : renseignez la hauteur du plancher bas pour savoir si le paragraphe s’applique.";
    } else if (height < 8 && sleeping === undefined) {
      co7DihedralNote = "CO 7 § 4 : répondez à la question sur les locaux à sommeil (CO 6) pour savoir si le paragraphe s’applique.";
    } else if (height < 8 && sleeping === "no") {
      co7DihedralNote = "CO 7 § 4 non applicable : plancher bas à moins de 8 m et pas de locaux à sommeil au-dessus du 1ᵉʳ étage.";
    } else if (co7.yesno("dihedral", "CO 7 § 4", "Les façades de l’établissement et du tiers forment-elles un angle rentrant de moins de 135° ?", {
      hint: "Par exemple deux façades en L à 90° : le feu peut passer d’une fenêtre à l’autre.",
    }) === "yes") {
      const existing = co7.yesno("dihedralTiers", "CO 7 § 4", "Un isolement de ce type existe-t-il déjà sur le tiers ?", { nested: true });
      co7.number("bandWidth", "CO 7 § 4", "Largeur de la bande verticale PF ½ h le long de l’arête", "m", {
        test: (v) => v >= (existing === "yes" ? 1 : 2),
        expected: existing === "yes" ? "1 m minimum (isolement déjà présent sur le tiers)" : existing === "no" ? "2 m minimum" : "2 m minimum, ou 1 m si le tiers est déjà isolé",
        pending: existing === undefined,
      }, { nested: true });
    }
  }

  /* ---------- CO 8 : bâtiments en vis-à-vis ---------- */
  const co8 = builder("co8");
  let co8Note: { text: string; tone?: "warning" | "strong" } | undefined;
  if (facing === "yes") {
    const gap = co8.number("gap", "CO 8 § 1", "Largeur de l’aire libre entre les deux façades", "m");
    if (gap !== undefined) {
      if (gap >= 8) {
        co8Note = { text: "Aire libre de 8 m ou plus : l’article CO 8 n’impose rien.", tone: "strong" };
      } else if (height === undefined || sleeping === undefined) {
        co8Note = { text: "Renseignez la hauteur et la question sur les locaux à sommeil (CO 6) pour connaître l’exigence.", tone: "warning" };
      } else if (gap >= 4 && height < 8 && sleeping === "no") {
        co8Note = { text: "CO 8 § 2 : aire libre d’au moins 4 m, plancher bas à moins de 8 m et pas de sommeil au-dessus du 1ᵉʳ étage. Les dispositions du § 1 ne sont pas exigées.", tone: "strong" };
      } else {
        const rating = sleeping === "yes" ? "CF 1 h" : "PF 1 h";
        co8.yesno(`facade${rating}`, "CO 8 § 1", `L’une des deux façades est-elle ${rating} ?`, {
          expect: "yes", nc: `Une des façades doit être ${rating}.`,
          hint: sleeping === "yes"
            ? "Aggravation : locaux à sommeil au-dessus du 1ᵉʳ étage, donc coupe-feu (EI 60) et pas seulement pare-flammes."
            : "Pare-flammes 1 h : équivalent européen E 60.",
        });
        co8.yesno("baies", "CO 8 § 1", "Les baies de cette façade sont-elles obturées par des éléments PF ½ h ?", {
          expect: "yes", nc: "Baies à obturer par des éléments pare-flammes ½ h.",
        });
        co8Note = { text: "CO 8 § 3 : les parois de façade qui limitent un escalier protégé ne suivent pas ce paragraphe, mais l’article CO 53." };
      }
    }
  }

  /* ---------- CO 9 : tiers superposés ---------- */
  const co9 = builder("co9");
  let co9Note: string | undefined;
  let co9Hours: number | undefined;
  if (stacked === "yes") {
    const lowerRisk = rp
      ? co9.yesno("lowerRp", "CO 9", "Celui qui est en partie inférieure (l’établissement ou le tiers) est-il à risques particuliers ?")
      : riskParticular === "no" ? "no" : undefined;
    if (height === undefined) {
      co9Note = "Renseignez la hauteur du plancher bas pour connaître l’exigence.";
    } else if (lowerRisk === undefined) {
      co9Note = riskParticular === undefined ? "Répondez d’abord à la question sur les risques particuliers (CO 6)." : undefined;
    } else {
      const hours = height <= 8 ? (lowerRisk === "yes" ? 2 : 1) : (lowerRisk === "yes" ? 3 : 2);
      co9Hours = hours;
      co9Note = `Plancher bas ${height <= 8 ? "à 8 m ou moins" : "à plus de 8 m"}, partie inférieure à risques ${lowerRisk === "yes" ? "particuliers" : "courants"} : plancher séparatif CF ${hours} h exigé.`;
      co9.yesno(`floor${hours}`, "CO 9", `Le plancher séparatif est-il coupe-feu ${hours} h ?`, {
        expect: "yes", nc: `Plancher séparatif CF ${hours} h exigé.`,
        hint: `Équivalent européen : REI ${hours * 60}.`,
      });
    }
  }

  /* ---------- CO 10 : franchissement ---------- */
  const co10 = builder("co10");
  if (lateral === "yes") {
    if (co10.yesno("crossWall", "CO 10 § 1", "La paroi d’isolement avec le tiers est-elle franchie (porte, sas, intercommunication) ?", {
      hint: "Si oui, indiquez ensuite à quoi sert chaque franchissement : les règles dépendent de l’usage.",
    }) === "yes") {
      /* Usage 1 : évacuation du public par un dégagement commun (CO 35 § 5 et CO 41 § 2) */
      const evac = co10.yesno("crossEvac", "CO 35 § 5", "Le public évacue-t-il par ce franchissement, dans un dégagement commun avec le tiers ?", {
        hint: "Exemple : une sortie qui donne dans le couloir ou l’escalier de l’immeuble voisin.",
      });
      if (evac === "yes") {
        const localCategory = sharedCategory === undefined
          ? co10.choice("evacCategory", "CO 35 § 5", "Catégorie de l’établissement", [
            { value: "1", label: "1ʳᵉ" }, { value: "2", label: "2ᵉ" }, { value: "3", label: "3ᵉ" }, { value: "4", label: "4ᵉ" },
          ], { nested: true, hint: "Non reprise de la partie 02 : à préciser ici." })
          : undefined;
        const category = sharedCategory ?? (localCategory ? Number(localCategory) : undefined);
        let accessory: "yes" | "no" | undefined;
        if (category !== undefined && category <= 3) {
          accessory = co10.yesno("evacAccessory", "CO 35 § 5", "Ce dégagement est-il un dégagement accessoire ?", {
            nested: true, expect: "yes",
            nc: "En 1ʳᵉ, 2ᵉ et 3ᵉ catégorie, seul un dégagement accessoire peut être commun avec un tiers.",
            hint: "Dégagement accessoire : sortie ou escalier demandé par la commission de sécurité en plus des dégagements normaux, quand ceux-ci ne peuvent pas être bien répartis (CO 41 § 1).",
          });
        }
        if (category === 4) {
          co10.yesno("evacRisk", "CO 35 § 5", "Le dégagement commun dessert-il des locaux du tiers à risques particuliers ?", {
            nested: true, expect: "no",
            nc: "En 4ᵉ catégorie, le dégagement commun ne doit pas desservir de locaux tiers à risques particuliers.",
          });
        }
        if (category !== undefined) {
          co10.yesno("evacDoor", category <= 3 ? "CO 35 § 5 · CO 41 § 2" : "CO 35 § 5", "La traversée de la paroi se fait-elle par un bloc-porte CF ½ h muni d’un ferme-porte ?", {
            nested: true, expect: "yes", nc: "Bloc-porte CF ½ h muni d’un ferme-porte exigé.",
          });
        }
        if (accessory === "yes" && co10.yesno("evacProperty", "CO 41 § 2", "Ce dégagement passe-t-il sur une propriété appartenant au tiers ?", { nested: true }) === "yes") {
          co10.yesno("evacDeed", "CO 41 § 2", "L’exploitant a-t-il un accord contractuel sous forme d’acte authentique (signé devant notaire) ?", {
            nested: true, expect: "yes", nc: "L’exploitant doit justifier d’un accord contractuel sous forme d’acte authentique.",
          });
        }
      }

      /* Usage 2 : logements du personnel (CO 29 § 2) */
      const staff = co10.yesno("crossStaff", "CO 29 § 2", "Le franchissement dessert-il des logements du personnel, par des dégagements communs avec le tiers ?", {
        hint: "Exemple : le logement du gardien, accessible par la cage d’escalier de l’immeuble.",
      });
      if (staff === "yes") {
        co10.yesno("staffDoor", "CO 29 § 2", "Le bloc-porte est-il CF ½ h et muni d’un ferme-porte ?", {
          nested: true, expect: "yes",
          nc: "Bloc-porte CF ½ h muni d’un ferme-porte exigé (atténuations possibles seulement après avis de la commission de sécurité).",
        });
      }

      /* Usage 3 : toute autre communication (règle générale du CO 10 § 1) */
      const other = co10.yesno("crossOther", "CO 10 § 1", "Existe-t-il une autre communication avec le tiers (accès de service, livraisons, local technique…) ?");
      if (other === "yes") {
        co10.yesno("otherAllowed", "CO 10 § 1", "Est-elle prévue par le règlement, ou autorisée après avis de la commission de sécurité ?", {
          nested: true, expect: "yes", nc: "Franchissement interdit sans base réglementaire ni avis de la commission.",
        });
        co10.yesno("otherRating", "CO 10 § 1", "Le dispositif de franchissement est-il coupe-feu 2 h ?", {
          nested: true, expect: "yes", nc: "Dispositif de franchissement CF 2 h exigé.", hint: "Équivalent européen : EI 120.",
        });
        co10.yesno("otherCloser", "CO 10 § 1", "Ses portes ont-elles un ferme-porte ou une fermeture automatique ?", {
          nested: true, expect: "yes", nc: "Ferme-porte ou fermeture automatique exigés.",
        });
        co10.yesno("otherEvac", "CO 10 § 1", "Cette communication sert-elle aussi à l’évacuation du public ?", {
          nested: true, expect: "no",
          nc: "Interdit : seul un dégagement commun prévu par CO 35 § 5 ou CO 41 § 2 peut servir à l’évacuation. Répondez alors Oui à la première question d’usage.",
        });
      }

      if (evac === "yes" || staff === "yes" || other === "yes") {
        co10.yesno("wallMaintenance", "CO 10 § 1", "La maintenance des dispositifs de franchissement est-elle à la charge de l’exploitant de l’ERP ?", {
          expect: "yes", nc: "La maintenance doit relever de l’exploitant de l’ERP.",
        });
      }
    }
  }
  if (facing === "yes") {
    if (co10.yesno("crossGap", "CO 10 § 2", "L’aire libre d’isolement est-elle franchie par un passage (souterrain, rez-de-chaussée ou passerelle) ?") === "yes") {
      if (co10.yesno("gapOpen", "CO 10 § 2", "Le passage est-il ouvert à l’air libre ?", { nested: true }) === "no") {
        co10.yesno("gapSmoke", "CO 10 § 2", "Est-il désenfumable ?", { nested: true, expect: "yes", nc: "Passage fermé : il doit être désenfumable." });
        co10.yesno("gapDoors", "CO 10 § 2", "Est-il fermé au droit des façades par des parois PF ½ h et des blocs-portes PF ½ h avec ferme-porte ?", {
          nested: true, expect: "yes", nc: "Parois et blocs-portes PF ½ h avec ferme-porte exigés au droit des façades.",
        });
      }
      co10.yesno("gapEmpty", "CO 10 § 2", "Le passage est-il libre de tout local, aménagement, dépôt ou matériau à potentiel calorifique appréciable ?", {
        nested: true, expect: "yes", nc: "Le passage ne doit contenir ni local, ni aménagement, ni dépôt combustible.",
      });
      co10.yesno("gapMaintenance", "CO 10 § 2", "Sa maintenance est-elle à la charge de l’exploitant de l’ERP ?", {
        nested: true, expect: "yes", nc: "La maintenance doit relever de l’exploitant de l’ERP.",
      });
      if (co10.yesno("gapEvac", "CO 10 § 2", "Le passage sert-il de cheminement d’évacuation ?", { nested: true }) === "yes") {
        co10.yesno("gapEvacOut", "CO 10 § 2", "Débouche-t-il sur l’extérieur, directement ou par un dégagement protégé ?", {
          nested: true, expect: "yes", nc: "Un passage d’évacuation doit déboucher sur l’extérieur, directement ou par un dégagement protégé.",
        });
      }
    }
  }

  /* ---------- Synthèse ---------- */
  const all: Question<IsoSectionId>[] = notApplicable ? [] : [...co6.questions, ...co7.questions, ...co8.questions, ...co9.questions, ...co10.questions];
  const issuesKey = JSON.stringify(countIssues(ISO_SECTIONS, all));
  useReport(all, answers, onReport, {
    notes: [!notApplicable && co8Note?.tone === "strong" && { article: "CO 8", status: "info", text: co8Note.text }],
  });
  useEffect(() => {
    onIssuesChange?.(JSON.parse(issuesKey));
  }, [issuesKey, onIssuesChange]);
  const stackedKey = JSON.stringify({ stacked: stacked ?? null, floorHours: co9Hours ?? null, lateral: lateral ?? null, facing: facing ?? null, sleeping: sleeping ?? null });
  useEffect(() => {
    type Raw = { stacked: YesNo | null; floorHours: number | null; lateral: YesNo | null; facing: YesNo | null; sleeping: YesNo | null };
    const info = JSON.parse(stackedKey) as Raw;
    onStackedChange?.({
      stacked: info.stacked ?? undefined, floorHours: info.floorHours ?? undefined, lateral: info.lateral ?? undefined,
      facing: info.facing ?? undefined, sleeping: info.sleeping ?? undefined,
    });
  }, [stackedKey, onStackedChange]);

  const notConcerned = (text: string) => <p className="co-line">{text}</p>;

  return (
    <section className="erp-builder co-module">
      <header className="erp-builder-heading">
        <span>Dispositions constructives · 1ᵉʳ groupe</span>
        <h1>Isolement par rapport aux tiers</h1>
        <p>Articles CO 6 à CO 10. Décrivez d’abord le voisinage de l’établissement : seules les questions qui le concernent s’affichent ensuite.</p>
      </header>

      <div className="erp-builder-layout">
        <div className="erp-builder-form">
          {notApplicable ? (
            <Card id="co-6" step="CO 6" kicker="Objet" title="Situation vis-à-vis des tiers">
              <p className="co-line">5ᵉ catégorie : les articles CO ne s’appliquent pas. L’établissement relève des articles PE (petits établissements).</p>
            </Card>
          ) : <>
          <Card id="co-6" step="CO 6" kicker="Objet" title="Situation vis-à-vis des tiers">
            {sharedHeight !== undefined && (
              <p className="co-line">Hauteur du plancher bas reprise de la partie 02 : <b>{fmt(sharedHeight)} m</b></p>
            )}
            <QuestionList questions={co6.questions} answers={answers} onAnswer={onAnswer} />
            {isolated && <p className="co-line strong">L’établissement n’a aucun tiers à proximité : <b>les articles CO 7 à CO 10 sont sans objet.</b></p>}
          </Card>

          <Card id="co-7" step="CO 7" kicker="Arrêté du 22 novembre 2004" title="Isolement latéral avec les tiers contigus">
            {lateral === "yes" ? (
              <>
                {riskParticular === undefined && <p className="co-line warning">Répondez d’abord à la question sur les risques particuliers (CO 6) : elle fixe le degré exigé (2 h ou 3 h).</p>}
                <QuestionList questions={co7.questions} answers={answers} onAnswer={onAnswer} />
                {co7DihedralNote && <p className="co-line">{co7DihedralNote}</p>}
              </>
            ) : notConcerned(lateral === "no" ? "Sans objet : aucun tiers accolé à l’établissement." : "Répondez d’abord aux questions du CO 6.")}
          </Card>

          <Card id="co-8" step="CO 8" kicker="Aire libre" title="Bâtiments en vis-à-vis">
            {facing === "yes" ? (
              <>
                <QuestionList questions={co8.questions} answers={answers} onAnswer={onAnswer} />
                {co8Note && <p className={`co-line ${co8Note.tone ?? ""}`}>{co8Note.text}</p>}
              </>
            ) : notConcerned(facing === "no" ? "Sans objet : aucun bâtiment tiers en vis-à-vis." : "Répondez d’abord aux questions du CO 6.")}
          </Card>

          <Card id="co-9" step="CO 9" kicker="Arrêté du 12 décembre 1984" title="Tiers superposés dans le même bâtiment">
            {stacked === "yes" ? (
              <>
                {co9Note && <p className="co-line strong">{co9Note}</p>}
                {co9.questions.length > 0 && <QuestionList questions={co9.questions} answers={answers} onAnswer={onAnswer} />}
              </>
            ) : notConcerned(stacked === "no" ? "Sans objet : aucun tiers au-dessus ou au-dessous." : "Répondez d’abord aux questions du CO 6.")}
          </Card>

          <Card id="co-10" step="CO 10" kicker="Parois et aires libres d’isolement" title="Franchissement de l’isolement">
            {lateral === "yes" || facing === "yes" ? (
              <QuestionList questions={co10.questions} answers={answers} onAnswer={onAnswer} />
            ) : notConcerned(lateral === "no" && facing === "no" ? "Sans objet : ni paroi verticale ni aire libre d’isolement à franchir." : "Répondez d’abord aux questions du CO 6.")}
          </Card>
          </>}
        </div>

        <SummaryAside
          kicker="CO 6 à CO 10 · Synthèse"
          active={!notApplicable}
          questions={all}
          answers={answers}
          anchorOf={(section) => ISO_ARTICLES.find((article) => article.id === section)?.anchor ?? "co-6"}
          rows={[
            ["Plancher bas du niveau le plus haut", height !== undefined ? `${fmt(height)} m` : "—"],
            ["Risques", riskParticular === "yes" ? "Particuliers" : riskParticular === "no" ? "Courants" : "—"],
            ["Tiers", [lateral === "yes" && "accolé", facing === "yes" && "en vis-à-vis", stacked === "yes" && "superposé"].filter(Boolean).join(", ") || (isolated ? "aucun" : "—")],
          ]}
        />
      </div>
    </section>
  );
}
