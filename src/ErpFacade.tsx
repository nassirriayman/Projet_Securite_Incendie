import { useEffect } from "react";
import {
  Card, QuestionList, SummaryAside, countIssues, AlertNotes, createBuilder, useReport, fmt, useAnswers,
  type Question, type ReportItem, type ReportNote,
} from "./coQuestions";

type YesNo = "yes" | "no";
export type FacadeSectionId = "co19" | "co20" | "co21" | "co22";
const FACADE_SECTIONS: FacadeSectionId[] = ["co19", "co20", "co21", "co22"];

/** Ordre logique : le CO 21 (règle du C + D) décide d’une partie des exigences du CO 20. */
export const FACADE_ARTICLES: Array<{ id: FacadeSectionId; anchor: string; code: string; title: string }> = [
  { id: "co19", anchor: "co-19", code: "CO 19", title: "Objet et types de façades" },
  { id: "co21", anchor: "co-21", code: "CO 21", title: "Façades avec baies : règle du C + D" },
  { id: "co20", anchor: "co-20", code: "CO 20", title: "Réaction au feu des façades" },
  { id: "co22", anchor: "co-22", code: "CO 22", title: "Façades sans baie" },
];

export function ErpFacade({
  sharedCategory,
  sharedPublicHeight,
  sharedTopHeight,
  sharedDistribution,
  sharedSleeping,
  sharedStacked,
  sharedFacing,
  sharedOccupation,
  onIssuesChange,
  onReport,
}: {
  sharedCategory?: number;
  /** Plancher bas du dernier niveau accessible au public (partie 02). */
  sharedPublicHeight?: number;
  /** Plancher bas du dernier niveau du bâtiment, public ou non (partie 04). */
  sharedTopHeight?: number;
  /** Distribution intérieure : traditional, sectors ou compartments (partie 02). */
  sharedDistribution?: string;
  /** Locaux à sommeil au-dessus du 1er étage (partie 03). */
  sharedSleeping?: YesNo;
  /** Tiers au-dessus ou au-dessous (partie 03). */
  sharedStacked?: YesNo;
  /** Bâtiment tiers en vis-à-vis (partie 03). */
  sharedFacing?: YesNo;
  /** L’ERP occupe tout le bâtiment ou une partie (partie 04). */
  sharedOccupation?: "whole" | "part";
  onIssuesChange?: (issues: Record<FacadeSectionId, number>) => void;
  /** Bilan de la partie pour le rapport ERP. */
  onReport?: (items: ReportItem[]) => void;
}) {
  const [answers, onAnswer] = useAnswers("facade.answers");
  const builder = (section: FacadeSectionId) => createBuilder<FacadeSectionId>(section, answers);
  const notApplicable = sharedCategory === 5;

  /* ---------- CO 19 : objet, types de façades ---------- */
  const co19 = builder("co19");
  let kinds: string | undefined;
  let height: number | undefined;
  let heightConflict: string | undefined;
  if (!notApplicable) {
    kinds = co19.choice("kinds", "CO 19", "Quelles façades le bâtiment comporte-t-il ?", [
      { value: "with", label: "Avec baies" },
      { value: "blind", label: "Sans baie" },
      { value: "both", label: "Les deux" },
    ], { hint: "Baie = ouverture dans la façade (fenêtre, porte vitrée…). Les règles ne sont pas les mêmes pour les façades aveugles." });
    // Les CO 21 et CO 22 visent le dernier niveau du bâtiment, même s’il n’est pas ouvert au public.
    // Si le public est déjà à plus de 8 m, le bâtiment l’est forcément : inutile de demander.
    height = sharedTopHeight
      ?? (sharedPublicHeight !== undefined && sharedPublicHeight > 8 ? sharedPublicHeight : undefined);
    if (height === undefined) {
      const typed = co19.number("buildingHeight", "CO 21 · CO 22", "Hauteur du plancher bas du dernier niveau du bâtiment", "m", undefined, {
        hint: `Tous les niveaux comptent, même non ouverts au public (bureaux, logements…). Seuil clé : 8 m.${sharedPublicHeight !== undefined ? ` Dernier niveau du public : ${fmt(sharedPublicHeight)} m (partie 02).` : ""}`,
      });
      if (typed !== undefined && sharedPublicHeight !== undefined && typed < sharedPublicHeight) {
        heightConflict = `Hauteurs incohérentes : le dernier niveau du bâtiment (${fmt(typed)} m) serait plus bas que le dernier niveau du public (${fmt(sharedPublicHeight)} m, partie 02).`;
      } else height = typed;
    }
    co19.yesno("roofFacade", "CO 19 § 2", "Une partie de la toiture fait-elle façade (moins de 30° avec la verticale, sur plusieurs niveaux accessibles au public) ?", {
      infoYes: "Ces pans de toiture suivent aussi les règles des façades.",
    });
  }
  const withBaies = kinds === "with" || kinds === "both";
  const blind = kinds === "blind" || kinds === "both";
  const high = height !== undefined && height > 8;

  /* ---------- CO 21 : façades avec baies, règle du C + D ---------- */
  const co21 = builder("co21");
  let cdAll = false;
  let cdParts = false;
  let cdRequired = false;
  let cdKnown = false;
  let exempt = false;
  if (withBaies) {
    const sleeping = sharedSleeping ?? co21.yesno("sleeping", "CO 21 § 3", "Des locaux réservés au sommeil sont-ils situés au-dessus du 1ᵉʳ étage ?");
    let sectorised: YesNo | undefined;
    if (high) {
      sectorised = sharedDistribution === "sectors" || sharedDistribution === "compartments"
        ? "yes"
        : sharedDistribution === "traditional"
          ? "no"
          : co21.yesno("sectorised", "CO 21 § 3", "Le bâtiment est-il divisé en secteurs (CO 24 § 2) ou en compartiments (CO 25) ?");
    }
    const riskLocals = co21.yesno("riskLocals", "CO 21 § 3", "Y a-t-il des locaux à risques importants ?", {
      hint: "Si oui, la règle s’applique aux parties de façade au droit de leur plancher haut.",
    });
    const stacked = sharedStacked ?? co21.yesno("stacked", "CO 21 § 3", "Un tiers occupe-t-il un niveau au-dessus ou au-dessous de l’établissement ?", {
      hint: "Si oui, la règle s’applique aux parties de façade au droit du plancher d’isolement.",
    });
    cdAll = sleeping === "yes" || (high && sectorised === "yes");
    cdParts = !cdAll && (riskLocals === "yes" || stacked === "yes");
    cdKnown = cdAll || cdParts || (sleeping !== undefined && riskLocals !== undefined && stacked !== undefined && (!high || sectorised !== undefined) && height !== undefined);

    if (cdAll || cdParts) {
      const whole = sharedOccupation ?? (co21.choice("occupation", "CO 21 § 3", "L’établissement occupe-t-il tout le bâtiment ?", [
        { value: "whole", label: "Tout le bâtiment" }, { value: "part", label: "Une partie" },
      ]) as "whole" | "part" | undefined);
      if (whole === "whole") {
        exempt = co21.yesno("protected", "CO 21 § 3", "Est-il entièrement équipé d’un système d’extinction automatique (sprinkleur) ou d’un SSI de catégorie A ?", {
          infoYes: "Règle du C + D non exigée : l’ERP occupe tout le bâtiment et il est entièrement protégé.",
        }) === "yes";
      }
      cdRequired = !exempt;
    }

    if (cdRequired) {
      const mass = co21.number("mass", "CO 21 § 3 b", "Masse combustible mobilisable M de la façade", "MJ/m²", undefined, {
        hint: "Donnée par le fabricant ou le bureau d’études, selon l’instruction technique relative aux façades.",
      });
      co21.number("cd", "CO 21 § 3 b", "Valeur de C + D", "m", {
        test: (v) => v >= (mass !== undefined && mass > 130 ? 1.3 : 1),
        expected: mass === undefined ? "1 m si M ≤ 130 MJ/m², 1,30 m si M > 130 MJ/m²" : mass > 130 ? "1,30 m minimum (M > 130 MJ/m²)" : "1 m minimum (M ≤ 130 MJ/m²)",
        pending: mass === undefined,
      }, {
        hint: "C = hauteur de façade pleine entre le haut d’une baie et le bas de la baie du dessus. D = avancée d’un balcon ou d’un auvent devant la façade. Les entrées d’air de 200 cm² ou moins ne comptent pas.",
      });
    }

    const type = co21.choice("facadeType", "CO 21 § 1", "Comment la façade est-elle construite ?", [
      { value: "masonry", label: "Maçonnerie" },
      { value: "light", label: "Façade légère (panneaux, bardage, mur-rideau…)" },
    ]);
    if (cdRequired || type === "light") {
      co21.yesno("junction", "CO 21 § 1", "La jonction façade-plancher empêche-t-elle le passage du feu d’un étage à l’autre ?", {
        expect: "yes", nc: "Jonction façade-plancher à traiter : solution de l’instruction technique relative aux façades, sinon essai.",
        hint: "Conforme si elle suit l’instruction technique relative aux façades, sinon son efficacité doit être prouvée par un essai.",
      });
    }
    if (cdAll && co21.yesno("voids", "CO 21 § 2", "La façade comporte-t-elle des vides pouvant faire cheminée (lame d’air, bardage ventilé…) ?") === "yes") {
      co21.yesno("voidsM0", "CO 21 § 2", "Ces vides sont-ils recoupés tous les deux niveaux par des matériaux M0 ?", {
        nested: true, expect: "yes", nc: "Vides de façade à recouper tous les deux niveaux par des matériaux M0.",
      });
    }
  }

  const cdText = (() => {
    if (!withBaies) return undefined;
    if (cdRequired && cdAll) return "Règle du C + D exigée sur toute la façade.";
    if (cdRequired && cdParts) return "Règle du C + D exigée seulement au droit des planchers des locaux à risques importants ou du plancher d’isolement avec le tiers.";
    if (exempt) return "Règle du C + D non exigée (ERP dans tout le bâtiment, sprinkleur ou SSI A).";
    if (cdKnown) return "Règle du C + D non applicable à ce bâtiment.";
    return undefined;
  })();

  /* ---------- CO 20 : réaction au feu ---------- */
  const co20 = builder("co20");
  if (kinds) {
    co20.yesno("reactionM3", "CO 20 § 1", "Revêtements extérieurs, tableaux de baie, menuiseries, fermetures, stores, garde-corps et grilles d’aération sont-ils au moins M3 (D-s3, d0) ?", {
      expect: "yes", nc: "Composants de façade : M3 (D-s3, d0) au minimum.",
    });
    if (!(cdRequired && cdAll)) {
      co20.yesno("reactionM2", "CO 20 § 2", "Les revêtements extérieurs et les fermetures et occultations des baies sont-ils au moins M2 (C-s3, d0) ?", {
        expect: "yes", nc: "Sans règle du C + D sur toute la façade : revêtements et occultations M2 (C-s3, d0) au minimum.",
        hint: "Exigé parce que la règle du C + D n’est pas appliquée sur toute la façade.",
      });
    }
  }

  /* ---------- CO 22 : façades sans baie ---------- */
  const co22 = builder("co22");
  let co22Note: string | undefined;
  if (blind) {
    const simpleRdc = co22.yesno("simpleRdc", "CO 22 § 4", "Le bâtiment est-il à simple rez-de-chaussée ?", {
      infoYes: "Pas d’exigence pour ces façades (CO 22 § 4).",
    });
    if (simpleRdc === "no") {
      const masonry = co22.yesno("masonry", "CO 22 § 2", "Ces façades sans baie sont-elles en maçonnerie traditionnelle ?", {
        okYes: "Pas d’exigence de durée pour un mur en maçonnerie traditionnelle.",
      });
      if (masonry === "no") {
        const required = height === undefined ? undefined : height <= 8 ? 30 : 60;
        const inside = co22.number("inside", "CO 22 § 1", "Durée réelle d’essai, feu côté intérieur", "min", undefined, {
          hint: "Temps réels mesurés lors des essais, pas les temps de classement (exemple : 23 min et 42 min, et non ¼ h et ½ h).",
        });
        co22.number("outside", "CO 22 § 1", "Durée réelle d’essai, feu côté extérieur", "min", {
          test: (v) => required !== undefined && inside !== undefined && v + inside >= required,
          expected: required === undefined ? "somme de 30 min (H ≤ 8 m) ou 60 min (H > 8 m)" : `somme d’au moins ${required} min (H ${height !== undefined && height <= 8 ? "≤" : ">"} 8 m)`,
          pending: required === undefined || inside === undefined,
          failText: required !== undefined && inside !== undefined ? `Non conforme : somme insuffisante pour ${required} min exigées.` : undefined,
        });
        if (co22.yesno("panelsFront", "CO 22 § 3", "Les panneaux de façade sont-ils montés en avant des planchers ?") === "yes") {
          co22.yesno("junction22", "CO 21 § 1", "La jonction façade-plancher empêche-t-elle le passage du feu d’un étage à l’autre ?", {
            nested: true, expect: "yes", nc: "Jonction façade-plancher à traiter (instruction technique relative aux façades ou essai).",
          });
        }
        co22Note = "Les orifices d’entrée d’air de ventilation sont tolérés sur ces façades.";
      }
    }
  }

  /* ---------- Synthèse ---------- */
  const all: Question<FacadeSectionId>[] = [...co19.questions, ...co21.questions, ...co20.questions, ...co22.questions];
  const issuesKey = JSON.stringify(countIssues(FACADE_SECTIONS, all));
  const notes: ReportNote[] = [];
  if (heightConflict) notes.push({ article: "CO 21 · CO 22", status: "alert", text: heightConflict });
  if (cdText) notes.push({ article: "CO 21 § 3", status: "info", text: cdText });
  useReport(all, answers, onReport, { notes });
  useEffect(() => {
    onIssuesChange?.(JSON.parse(issuesKey));
  }, [issuesKey, onIssuesChange]);

  const sharedLines = [
    sharedTopHeight !== undefined
      ? `dernier niveau du bâtiment à ${fmt(sharedTopHeight)} m (partie 04)`
      : sharedPublicHeight !== undefined && sharedPublicHeight > 8 ? `bâtiment à plus de 8 m, car le public est à ${fmt(sharedPublicHeight)} m (partie 02)` : "",
    sharedDistribution ? `distribution ${sharedDistribution === "sectors" ? "par secteurs" : sharedDistribution === "compartments" ? "par compartiments" : "traditionnelle"} (partie 02)` : "",
    sharedSleeping ? `sommeil au-dessus du 1ᵉʳ étage : ${sharedSleeping === "yes" ? "oui" : "non"} (partie 03)` : "",
    sharedStacked ? `tiers au-dessus ou au-dessous : ${sharedStacked === "yes" ? "oui" : "non"} (partie 03)` : "",
    sharedOccupation ? `ERP dans ${sharedOccupation === "whole" ? "tout le bâtiment" : "une partie du bâtiment"} (partie 04)` : "",
  ].filter(Boolean);

  return (
    <section className="erp-builder co-module">
      <header className="erp-builder-heading">
        <span>Dispositions constructives · 1ᵉʳ groupe</span>
        <h1>Façades</h1>
        <p>Articles CO 19 à CO 22. But : empêcher le feu de monter d’un étage à l’autre par l’extérieur du bâtiment.</p>
      </header>

      <div className="erp-builder-layout">
        <div className="erp-builder-form">
          <Card id="co-19" step="CO 19" kicker="Généralités" title="Objet et types de façades">
            {notApplicable ? (
              <p className="co-line">5ᵉ catégorie : les articles CO ne s’appliquent pas. L’établissement relève des articles PE (petits établissements).</p>
            ) : (
              <>
                {sharedLines.length > 0 && <p className="co-line">Repris des autres parties : {sharedLines.join(" · ")}.</p>}
                <QuestionList questions={co19.questions} answers={answers} onAnswer={onAnswer} />
                <AlertNotes notes={notes} />
                <p className="co-line">L’instruction technique relative aux façades donne des solutions admises sans essai (CO 19 § 3).</p>
              </>
            )}
          </Card>

          <Card id="co-21" step="CO 21" kicker="Propagation verticale" title="Façades avec baies : règle du C + D">
            {withBaies ? (
              <>
                <QuestionList questions={co21.questions} answers={answers} onAnswer={onAnswer} />
                {cdText && <p className="co-line strong">{cdText}</p>}
              </>
            ) : <p className="co-line">{kinds ? "Sans objet : aucune façade avec baies." : "Répondez d’abord aux questions du CO 19."}</p>}
          </Card>

          <Card id="co-20" step="CO 20" kicker="Arrêté du 24 mai 2010" title="Réaction au feu des composants de façade">
            {kinds ? (
              <>
                <QuestionList questions={co20.questions} answers={answers} onAnswer={onAnswer} />
                <p className="co-line">Coffres de branchement, joints et garnitures de joint : pas d’exigence de réaction au feu (CO 20 § 3).</p>
                {sharedFacing === "yes" && <p className="co-line">Rappel : un tiers est en vis-à-vis (partie 03). À moins de 8 m, le CO 8 impose une façade PF 1 h.</p>}
              </>
            ) : <p className="co-line">Répondez d’abord aux questions du CO 19.</p>}
          </Card>

          <Card id="co-22" step="CO 22" kicker="Façades aveugles" title="Façades sans baie">
            {blind ? (
              <>
                <QuestionList questions={co22.questions} answers={answers} onAnswer={onAnswer} />
                {co22Note && <p className="co-line">{co22Note}</p>}
              </>
            ) : <p className="co-line">{kinds ? "Sans objet : aucune façade sans baie." : "Répondez d’abord aux questions du CO 19."}</p>}
          </Card>
        </div>

        <SummaryAside
          kicker="CO 19 à CO 22 · Synthèse"
          active={!notApplicable}
          questions={all}
          answers={answers}
          anchorOf={(section) => FACADE_ARTICLES.find((article) => article.id === section)?.anchor ?? "co-19"}
          rows={[
            ["Hauteur", height !== undefined ? `${fmt(height)} m` : "—"],
            ["Règle du C + D", !withBaies ? "—" : cdRequired ? (cdAll ? "Toute la façade" : "En partie") : exempt ? "Non exigée (protection)" : cdKnown ? "Non applicable" : "—"],
            ["Réaction au feu", !kinds ? "—" : cdRequired && cdAll ? "M3 (D-s3, d0)" : "M3 + M2 pour revêtements"],
          ]}
        />
      </div>
    </section>
  );
}
