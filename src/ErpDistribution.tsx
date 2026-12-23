import { useEffect } from "react";
import {
  Card, QuestionList, SummaryAside, countIssues, createBuilder, useReport, useAnswers,
  type Question, type ReportItem,
} from "./coQuestions";

type YesNo = "yes" | "no";
export type DistribSectionId = "co23" | "co24" | "co24s" | "co25";
const DISTRIB_SECTIONS: DistribSectionId[] = ["co23", "co24", "co24s", "co25"];

export const DISTRIB_ARTICLES: Array<{ id: DistribSectionId; anchor: string; code: string; title: string }> = [
  { id: "co23", anchor: "co-23", code: "CO 23", title: "Généralités" },
  { id: "co24", anchor: "co-24", code: "CO 24 § 1", title: "Cloisonnement traditionnel" },
  { id: "co24s", anchor: "co-24s", code: "CO 24 § 2", title: "Secteurs" },
  { id: "co25", anchor: "co-25", code: "CO 25", title: "Compartiments" },
];

/** Degré écrit à la française : ¼ h, ½ h, 1 h, 1 h 30. */
const deg = (hours: number) =>
  hours === 0.25 ? "¼ h" : hours === 0.5 ? "½ h" : hours === 0.75 ? "¾ h" : hours === 1.5 ? "1 h 30" : `${hours} h`;

/** Tableau du CO 24 § 1 a), selon la stabilité au feu exigée pour la structure. */
function co24Table(sf: number) {
  if (sf === 0) return { degagement: "PF ¼ h", between: "PF ¼ h", sleeping: "CF ¼ h" };
  if (sf === 0.5) return { degagement: "CF ½ h", between: "PF ½ h", sleeping: "CF ½ h" };
  return { degagement: "CF 1 h", between: "PF ½ h", sleeping: "CF 1 h" };
}

/** Tableau du CO 25 § 2 b) : parois limitant les compartiments (en heures CF). */
const co25Wall = (sf: number) => (sf === 0 ? 0.5 : sf);

export function ErpDistribution({
  sharedCategory,
  sharedDistribution,
  sharedStability,
  sharedSleeping,
  onIssuesChange,
  onReport,
}: {
  sharedCategory?: number;
  /** traditional, sectors ou compartments (partie 02, déjà corrigé si non autorisé). */
  sharedDistribution?: string;
  /** Stabilité au feu exigée pour la structure, en heures (0 = aucune exigence) — partie 04. */
  sharedStability?: number;
  /** « oui » si la partie 03 a déjà relevé des locaux à sommeil. */
  sharedSleeping?: YesNo;
  onIssuesChange?: (issues: Record<DistribSectionId, number>) => void;
  /** Bilan de la partie pour le rapport ERP. */
  onReport?: (items: ReportItem[]) => void;
}) {
  const [answers, onAnswer] = useAnswers("distribution.answers");
  const builder = (section: DistribSectionId) => createBuilder<DistribSectionId>(section, answers);
  const notApplicable = sharedCategory === 5;

  /* ---------- CO 23 : généralités, choix du mode de distribution ---------- */
  const co23 = builder("co23");
  let mode: string | undefined;
  let sf: number | undefined;
  if (!notApplicable) {
    mode = sharedDistribution ?? co23.choice("mode", "CO 23 § 2", "Comment la distribution intérieure est-elle conçue ?", [
      { value: "traditional", label: "Cloisonnement traditionnel" },
      { value: "sectors", label: "Secteurs (CO 5)" },
      { value: "compartments", label: "Compartiments" },
    ], {
      hint: "Secteurs : liés aux espaces libres pour l’échelle aérienne des pompiers. Compartiments : grands volumes ouverts, seulement si le type d’établissement les autorise.",
    });
    if (mode === "compartments" && sharedDistribution === undefined) {
      const allowed = co23.yesno("compAllowed", "CO 23 § 2", "Les dispositions particulières du type d’établissement autorisent-elles les compartiments ?", {
        nested: true, expect: "yes",
        nc: "Compartiments non autorisés : appliquer le cloisonnement traditionnel (CO 24).",
      });
      if (allowed === "no") mode = "traditional";
    }
    if (sharedStability !== undefined) {
      sf = sharedStability;
    } else {
      const raw = co23.choice("sf", "CO 24 · CO 25", "Stabilité au feu exigée pour la structure (CO 12)", [
        { value: "0", label: "Aucune" },
        { value: "0.5", label: "½ h" },
        { value: "1", label: "1 h" },
        { value: "1.5", label: "1 h 30" },
      ], { hint: "C’est le résultat de la partie 04 (CO 12). Elle fixe le degré des parois." });
      sf = raw === undefined ? undefined : Number(raw);
    }
  }
  const traditional = mode === "traditional" || mode === "sectors";
  const sectors = mode === "sectors";
  const compartments = mode === "compartments";

  /* ---------- CO 24 § 1 : cloisonnement traditionnel (s’applique aussi avec les secteurs) ---------- */
  const co24 = builder("co24");
  let sleeping: YesNo | undefined;
  if (traditional && sf !== undefined) {
    const table = co24Table(sf);
    co24.yesno(`degag${sf}`, "CO 24 § 1 a", `Les parois entre les locaux et les dégagements accessibles au public sont-elles ${table.degagement} ?`, {
      expect: "yes", nc: `Parois des dégagements : ${table.degagement} exigé.`,
      hint: "Dégagement = couloir, hall ou circulation qui sert à évacuer.",
    });
    sleeping = sharedSleeping === "yes" ? "yes" : co24.yesno("sleeping", "CO 24 § 1 a", "Des locaux sont-ils réservés au sommeil ?", {
      hint: "Chambres d’hôtel, d’internat, d’hôpital… Leurs parois sont plus exigeantes.",
    });
    if (sleeping === "yes") {
      co24.yesno(`sleepWalls${sf}`, "CO 24 § 1 a", `Les parois des locaux réservés au sommeil sont-elles ${table.sleeping} ?`, {
        nested: true, expect: "yes", nc: `Parois des locaux à sommeil : ${table.sleeping} exigé.`,
        hint: "Entre ces locaux, et entre eux et les locaux non accessibles au public à risques courants.",
      });
    }
    const small = co24.yesno("small300", "CO 24 § 1 a (1)", "Les autres locaux forment-ils des ensembles contigus de 300 m² au plus sur un même niveau ?", {
      infoYes: "Pas d’exigence pour les parois entre ces locaux (note 1 du tableau).",
      hint: "Locaux contigus = qui se touchent. Si l’ensemble dépasse 300 m², les parois entre eux sont réglementées.",
    });
    if (small === "no") {
      co24.yesno(`between${sf}`, "CO 24 § 1 a", `Les parois entre locaux (publics entre eux, ou publics / non publics à risques courants) sont-elles ${table.between} ?`, {
        nested: true, expect: "yes", nc: `Parois entre locaux non réservés au sommeil : ${table.between} exigé.`,
      });
    }
    const doorReq = sf === 0 ? "PF ¼ h" : "PF ½ h";
    co24.yesno(`doors${doorReq}`, "CO 24 § 1 b", `Les blocs-portes et les vitrages de ces parois sont-ils ${doorReq} ?`, {
      expect: "yes", nc: `Blocs-portes et vitrages : ${doorReq} exigé.`,
      hint: "Exception : pas d’exigence pour un vitrage donnant sur une circulation à l’air libre, s’il est au-dessus d’une allège d’au moins 1 m elle-même au bon degré.",
    });
    if (co24.yesno("longCorridor", "CO 24 § 1 c", "Y a-t-il de longues circulations horizontales encloisonnées (couloirs fermés) ?") === "yes") {
      co24.number("corridorStep", "CO 24 § 1 c", "Plus grande distance entre deux recoupements du couloir", "m", {
        test: (v) => v > 0 && v <= 30, expected: "recoupement tous les 25 à 30 m",
      }, { nested: true });
      co24.yesno("corridorDoors", "CO 24 § 1 c", "Les recoupements sont-ils faits par des parois et blocs-portes PF ½ h munis d’un ferme-porte ?", {
        nested: true, expect: "yes", nc: "Recoupements : parois et blocs-portes PF ½ h avec ferme-porte.",
      });
    }
  }

  /* ---------- CO 24 § 2 : secteurs ---------- */
  const co24s = builder("co24s");
  if (sectors) {
    const stairs = co24s.number("stairs", "CO 24 § 2", "Nombre d’escaliers normaux par niveau (CO 34)", "");
    co24s.number("sectorCount", "CO 24 § 2", "Nombre de secteurs par niveau", "", {
      test: (v) => stairs !== undefined && v >= 1 && v === stairs,
      expected: stairs === undefined || stairs < 1 ? "autant de secteurs que d’escaliers normaux" : `${stairs} secteur(s), un par escalier normal`,
      pending: stairs === undefined,
    });
    co24s.yesno("sameCapacity", "CO 24 § 2", "Les secteurs ont-ils une capacité d’accueil du même ordre ?", {
      expect: "yes", nc: "Secteurs à rééquilibrer : capacités d’accueil du même ordre exigées.",
    });
    co24s.yesno("sectorWalls", "CO 24 § 2", "Les secteurs sont-ils séparés par une paroi CF 1 h avec un seul bloc-porte va-et-vient PF ½ h ?", {
      expect: "yes", nc: "Séparation des secteurs : paroi CF 1 h, un seul bloc-porte va-et-vient PF ½ h.",
    });
    co24s.number("sectorArea", "CO 24 § 2", "Surface du plus grand secteur", "m²", {
      test: (v) => v > 0 && v <= 800, expected: "800 m² maximum",
    });
    co24s.number("sectorFront", "CO 24 § 2", "Longueur du secteur en façade accessible", "m", {
      test: (v) => v > 0 && v <= 20, expected: "20 m maximum (mesure prise en œuvre)",
    });
    co24s.number("sectorDepth", "CO 24 § 2", "Autre dimension du secteur (profondeur)", "m", {
      test: (v) => v > 0 && v <= 40, expected: "40 m maximum",
    });
    if (co24s.yesno("rp", "CO 24 § 2 · CO 6 § 2", "L’établissement est-il à risques particuliers (CO 6 § 2) ?") === "yes") {
      co24s.yesno("sprinkler", "CO 24 § 2", "Est-il entièrement équipé d’une extinction automatique à eau (sprinkleur) ?", {
        nested: true, expect: "yes", nc: "Secteurs + risques particuliers : sprinkleurs dans tout l’établissement.",
      });
    }
    const sleepSectors = sleeping ?? (sharedSleeping === "yes" ? "yes" : undefined);
    if (sleepSectors === "yes") {
      co24s.yesno("ssiA", "CO 24 § 2", "L’établissement a des locaux à sommeil : est-il entièrement équipé d’un SSI de catégorie A ?", {
        expect: "yes", nc: "Secteurs + locaux à sommeil : SSI de catégorie A dans tout l’établissement.",
      });
    }
  }

  /* ---------- CO 25 : compartiments ---------- */
  const co25 = builder("co25");
  if (compartments) {
    co25.number("compCount", "CO 25 § 2 a", "Nombre de compartiments par niveau", "", {
      test: (v) => v >= 2, expected: "au moins 2 par niveau",
    });
    co25.yesno("compSame", "CO 25 § 2 a", "Les compartiments ont-ils une capacité d’accueil du même ordre ?", {
      expect: "yes", nc: "Compartiments à rééquilibrer : capacités du même ordre exigées.",
    });
    if (co25.yesno("twoLevels", "CO 25 § 2 a", "Un compartiment s’étend-il sur deux niveaux ?") === "yes") {
      co25.yesno("twoLevelsArea", "CO 25 § 2 a", "Sa surface totale reste-t-elle inférieure ou égale à la surface moyenne d’un compartiment ?", {
        nested: true, expect: "yes", nc: "Compartiment sur deux niveaux trop grand : surface moyenne d’un compartiment à ne pas dépasser.",
      });
    }
    co25.yesno("compLimit", "CO 25 § 2 a", "La surface ou l’effectif maximal fixé par les dispositions particulières du type est-il respecté ?", {
      expect: "yes", nc: "Surface ou effectif d’un compartiment supérieur au maximum du type.",
    });
    const wall = sf === undefined ? undefined : co25Wall(sf);
    if (wall !== undefined) {
      co25.yesno(`compWalls${wall}`, "CO 25 § 2 b", `Les parois qui limitent les compartiments (hors façades) sont-elles CF ${deg(wall)} ?`, {
        expect: "yes", nc: `Parois entre compartiments : CF ${deg(wall)} exigé.`,
      });
    }
    co25.yesno("compExit", "CO 25 § 2 c", "Chaque compartiment a-t-il une issue qui débouche à l’extérieur, ou sur un dégagement protégé par un bloc-porte PF ½ h avec ferme-porte ?", {
      expect: "yes", nc: "Issue de compartiment à prévoir vers l’extérieur ou un dégagement protégé.",
      hint: "Les autres issues suivent le calcul du CO 38 (nombre et largeur selon l’effectif).",
    });
    const compEffectif = co25.number("compEffectif", "CO 25 § 2 c", "Effectif du plus grand compartiment", "pers.");
    if (compEffectif !== undefined && compEffectif > 100) {
      co25.yesno("compExit2up", "CO 25 § 2 c", "Cette issue fait-elle au moins 2 unités de passage (UP) ?", {
        nested: true, expect: "yes", nc: "Plus de 100 personnes : l’issue du compartiment doit faire au moins 2 UP.",
      });
    }
    co25.number("compLinks", "CO 25 § 2 c", "Nombre de passages entre deux compartiments voisins", "", {
      test: (v) => v <= 2, expected: "2 dispositifs de communication au plus",
    });
    co25.yesno("compLinksMain", "CO 25 § 2 c", "Ces passages sont-ils situés sur les circulations principales ?", {
      expect: "yes", nc: "Passages entre compartiments à placer sur les circulations principales.",
    });
    if (wall !== undefined) {
      const link = co25.choice("linkType", "CO 25 § 2 d", "Comment se fait le passage entre deux compartiments ?", [
        { value: "door", label: "Un bloc-porte" },
        { value: "sas", label: "Un sas" },
      ]);
      const doorDeg = link === "sas" ? wall / 2 : wall;
      if (link) {
        co25.yesno(`linkDoor${link}${doorDeg}`, "CO 25 § 2 d",
          link === "sas"
            ? `Les blocs-portes du sas sont-ils va-et-vient et PF ${deg(doorDeg)} (moitié de la paroi) ?`
            : `Le bloc-porte est-il va-et-vient et PF ${deg(doorDeg)} (même degré que la paroi) ?`, {
            nested: true, expect: "yes", nc: `Passage entre compartiments : bloc(s)-porte(s) va-et-vient PF ${deg(doorDeg)} exigé(s).`,
            hint: "Les portes peuvent être à fermeture automatique.",
          });
      }
    }
    co25.yesno("compMarked", "CO 25 § 2 e", "Les circulations intérieures sont-elles parfaitement matérialisées ?", {
      expect: "yes", nc: "Circulations à matérialiser (et conformes à la section IX, CO 34 à CO 52).",
      hint: "Dans un grand volume ouvert, le chemin vers les sorties doit se voir : marquage au sol, mobilier fixe…",
    });
    co25.yesno("compSmoke", "CO 25 § 2 f", "Chaque compartiment est-il désenfumé ?", {
      expect: "yes", nc: "Désenfumage à prévoir pour chaque compartiment (instruction technique DF).",
    });
  }

  /* ---------- Synthèse ---------- */
  const all: Question<DistribSectionId>[] = [...co23.questions, ...co24.questions, ...co24s.questions, ...co25.questions];
  const issuesKey = JSON.stringify(countIssues(DISTRIB_SECTIONS, all));
  useReport(all, answers, onReport);
  useEffect(() => {
    onIssuesChange?.(JSON.parse(issuesKey));
  }, [issuesKey, onIssuesChange]);

  const modeLabel = mode === "traditional" ? "Cloisonnement traditionnel" : mode === "sectors" ? "Secteurs" : mode === "compartments" ? "Compartiments" : "—";
  const sharedLines = [
    sharedDistribution ? `distribution : ${modeLabel.toLowerCase()} (partie 02)` : "",
    sharedStability !== undefined ? `stabilité au feu de la structure : ${sharedStability === 0 ? "aucune exigence" : deg(sharedStability)} (partie 04)` : "",
  ].filter(Boolean);
  const pending = !mode ? "Répondez d’abord aux questions du CO 23." : sf === undefined ? "Indiquez d’abord la stabilité au feu exigée (CO 23)." : undefined;

  return (
    <section className="erp-builder co-module">
      <header className="erp-builder-heading">
        <span>Dispositions constructives · 1ᵉʳ groupe</span>
        <h1>Distribution intérieure</h1>
        <p>Articles CO 23 à CO 25. But : empêcher le feu et les fumées de passer d’un local à l’autre à l’intérieur du bâtiment.</p>
      </header>

      <div className="erp-builder-layout">
        <div className="erp-builder-form">
          <Card id="co-23" step="CO 23" kicker="Généralités" title="Les trois façons de cloisonner">
            {notApplicable ? (
              <p className="co-line">5ᵉ catégorie : les articles CO ne s’appliquent pas. L’établissement relève des articles PE (petits établissements).</p>
            ) : (
              <>
                {sharedLines.length > 0 && <p className="co-line">Repris des autres parties : {sharedLines.join(" · ")}.</p>}
                <QuestionList questions={co23.questions} answers={answers} onAnswer={onAnswer} />
                {mode && <p className="co-line strong">{compartments ? "Parois vérifiées avec le CO 25 (compartiments)." : sectors ? "Parois vérifiées avec le CO 24 § 1, puis les secteurs avec le CO 24 § 2." : "Parois vérifiées avec le CO 24 § 1."}</p>}
                <p className="co-line">Secteurs et compartiments ne peuvent pas être mélangés dans un même bâtiment (CO 23 § 3).</p>
                <p className="co-line">Locaux à risques particuliers (CO 28), escaliers protégés (CO 52, CO 53) et espaces d’attente sécurisés (CO 59) : règles à part, dans tous les cas.</p>
              </>
            )}
          </Card>

          <Card id="co-24" step="CO 24 § 1" kicker="Cas général" title="Cloisonnement traditionnel">
            {traditional && sf !== undefined
              ? <QuestionList questions={co24.questions} answers={answers} onAnswer={onAnswer} />
              : <p className="co-line">{compartments ? "Sans objet : distribution par compartiments (CO 25)." : pending ?? ""}</p>}
          </Card>

          <Card id="co-24s" step="CO 24 § 2" kicker="Avec le CO 5" title="Secteurs">
            {sectors
              ? <QuestionList questions={co24s.questions} answers={answers} onAnswer={onAnswer} />
              : <p className="co-line">{mode ? "Sans objet : pas de distribution par secteurs." : pending}</p>}
          </Card>

          <Card id="co-25" step="CO 25" kicker="Si le type l’autorise" title="Compartiments">
            {compartments ? (
              <>
                <p className="co-line">À l’intérieur d’un compartiment, les parois du CO 24 § 1 ne sont pas exigées : c’est un grand volume ouvert.</p>
                <QuestionList questions={co25.questions} answers={answers} onAnswer={onAnswer} />
              </>
            ) : <p className="co-line">{mode ? "Sans objet : pas de distribution par compartiments." : pending}</p>}
          </Card>
        </div>

        <SummaryAside
          kicker="CO 23 à CO 25 · Synthèse"
          active={!notApplicable}
          questions={all}
          answers={answers}
          anchorOf={(section) => DISTRIB_ARTICLES.find((article) => article.id === section)?.anchor ?? "co-23"}
          rows={[
            ["Distribution", modeLabel],
            ["Structure", sf === undefined ? "—" : sf === 0 ? "Aucune SF" : `SF ${deg(sf)}`],
            ["Parois des dégagements", traditional && sf !== undefined ? co24Table(sf).degagement : "—"],
            ["Parois des compartiments", compartments && sf !== undefined ? `CF ${deg(co25Wall(sf))}` : "—"],
          ]}
        />
      </div>
    </section>
  );
}

