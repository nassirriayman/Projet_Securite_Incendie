import { useEffect } from "react";
import {
  Card, QuestionList, SummaryAside, countIssues, createBuilder, useReport, fmt, useAnswers,
  type Question, type ReportItem,
} from "./coQuestions";

export type RoofSectionId = "co16" | "co17" | "co18";
const ROOF_SECTIONS: RoofSectionId[] = ["co16", "co17", "co18"];

export const ROOF_ARTICLES: Array<{ id: RoofSectionId; anchor: string; code: string; title: string }> = [
  { id: "co16", anchor: "co-16", code: "CO 16", title: "Objet et tiers contigus" },
  { id: "co17", anchor: "co-17", code: "CO 17", title: "Couverture face à un feu extérieur" },
  { id: "co18", anchor: "co-18", code: "CO 18", title: "Éclairages et vitrages en toiture" },
];

export function ErpCouverture({
  sharedCategory,
  sharedLateral,
  onIssuesChange,
  onReport,
}: {
  /** Catégorie retenue dans la partie 02 (1 à 5). */
  sharedCategory?: number;
  /** Tiers accolé, repris de la partie 03 (CO 6). */
  sharedLateral?: "yes" | "no";
  onIssuesChange?: (issues: Record<RoofSectionId, number>) => void;
  /** Bilan de la partie pour le rapport ERP. */
  onReport?: (items: ReportItem[]) => void;
}) {
  const [answers, onAnswer] = useAnswers("couverture.answers");
  const builder = (section: RoofSectionId) => createBuilder<RoofSectionId>(section, answers);

  /* ---------- CO 16 : objet, tiers contigus ---------- */
  const co16 = builder("co16");
  const localCategory = sharedCategory === undefined
    ? co16.choice("category", "CO 17 § 2", "Catégorie de l’établissement", [
      { value: "1", label: "1ʳᵉ" }, { value: "2", label: "2ᵉ" }, { value: "3", label: "3ᵉ" }, { value: "4", label: "4ᵉ" }, { value: "5", label: "5ᵉ" },
    ], { hint: "Non reprise de la partie 02 : à préciser ici." })
    : undefined;
  const category = sharedCategory ?? (localCategory ? Number(localCategory) : undefined);
  const notApplicable = category === 5;

  const lateral = sharedLateral ?? (notApplicable ? undefined : co16.yesno("lateral", "CO 16 § 2", "Un bâtiment occupé par un tiers est-il accolé à l’établissement ?", {
    infoYes: "La couverture doit aussi respecter le CO 7 §§ 2 et 3 (partie 03 : toiture dominée ou au même niveau).",
  }));

  /* ---------- CO 17 : protection contre un feu extérieur ---------- */
  const co17 = builder("co17");
  let distance: number | undefined;
  let roofIsCeiling: string | undefined;
  if (!notApplicable) {
    distance = co17.number("distance", "CO 17 § 1", "Distance entre l’établissement et le bâtiment voisin (à défaut, la limite de parcelle)", "m", undefined, {
      hint: "Le danger vient du feu d’à côté : plus le voisin est proche, plus la couverture doit résister.",
    });
    if (distance !== undefined && distance <= 12) {
      const solution = co17.choice("solution", "CO 17 § 2", "Comment la couverture est-elle réalisée ?", [
        { value: "m0", label: "Matériaux M0" },
        { value: "support", label: "M1 à M3 sur support continu" },
        { value: "other", label: "Autre (M1 à M3 sans ce support, ou M4)" },
      ], {
        hint: "Support continu : en M0, en bois, en agglomérés de fibres ou de particules de bois, ou équivalent reconnu par le CECMI.",
        results: {
          m0: { status: "ok", text: "Conforme : couverture en M0." },
          support: { status: "ok", text: "Conforme : M1 à M3 posés sur support continu." },
        },
      });
      if (solution === "other") {
        const firstGroupSleeping = category === 1
          ? "yes"
          : co17.yesno("sleeping", "CO 17 § 2", "L’établissement comporte-t-il, par destination, des locaux réservés au sommeil ?", { nested: true });
        if (firstGroupSleeping && category !== undefined) {
          const near = distance <= 8;
          const classe = near ? "T 30" : "T 15";
          const indice = firstGroupSleeping === "yes" ? 1 : 2;
          co17.yesno(`classe${classe}-${indice}`, "CO 17 § 2", `Le procès-verbal d’essai de la couverture indique-t-il au moins ${classe} indice ${indice} ?`, {
            nested: true, expect: "yes",
            nc: `Couverture à justifier : ${classe} indice ${indice} au minimum (d ${near ? "≤ 8 m" : "entre 8 et 12 m"}).`,
            hint: "Essai de couverture de l’arrêté du 10 septembre 1970. T 30 est plus exigeant que T 15, l’indice 1 plus que l’indice 2.",
          });
        }
      }
    }
    roofIsCeiling = co17.yesno("ceiling", "CO 17 § 3", "La couverture forme-t-elle aussi le plafond (coques, coupoles, bandes en matière plastique…) ?", {
      hint: "Cette règle s’applique quelle que soit la distance au voisin, même si la couverture descend jusqu’au sol.",
    });
    if (roofIsCeiling === "yes") {
      co17.yesno("ceilingM2", "CO 17 § 3", "Est-elle en matériaux M2 (ou mieux : M0 ou M1) ?", {
        nested: true, expect: "yes", nc: "Couverture formant plafond : matériaux M2 au minimum.",
      });
    }
  }

  /* ---------- CO 18 : éclairages et vitrages ---------- */
  const co18 = builder("co18");
  let co18Note: string | undefined;
  if (!notApplicable) {
    const lightsExempt = distance !== undefined && distance > 12 && roofIsCeiling !== "yes";
    if (lightsExempt) {
      co18Note = "Plus de 12 m du voisin et couverture ne formant pas plafond : pas d’exigence pour les dispositifs d’éclairage en toiture (CO 17 § 1).";
    } else if (co18.yesno("lights", "CO 18 § 1", "La toiture comporte-t-elle des dispositifs d’éclairage (dômes, lanterneaux de désenfumage ou de ventilation, bandes d’éclairage…) ?") === "yes") {
      const material = co18.choice("lightsMaterial", "CO 18 § 1", "Quel est leur classement de réaction au feu ?", [
        { value: "m0m2", label: "M0 à M2" },
        { value: "m3", label: "M3" },
        { value: "m4", label: "M4" },
      ], {
        nested: true,
        results: { m0m2: { status: "info", text: "Ils suivent alors les règles de la couverture (CO 17)." } },
      });
      if (material === "m3" || material === "m4") {
        const limit = material === "m3" ? 25 : 10;
        co18.number("lightsShare", "CO 18 § 1", "Part de la surface de toiture occupée par ces dispositifs", "%", {
          test: (v) => v < limit,
          expected: `moins de ${limit} % de la surface totale`,
        }, { nested: true, hint: "Une répartition en bandes sur toute la longueur de la toiture est admise, si ce pourcentage est respecté." });
      }
      if (material === "m3" && roofIsCeiling === "yes") {
        co18Note = "Couverture formant plafond (CO 17 § 3) : les dispositifs d’éclairage sont admis en M4 s’ils occupent moins de 10 % de la couverture.";
      }
      if (material === "m4" && roofIsCeiling !== "yes") {
        const drops = co18.yesno("lightsDrops", "CO 18 § 1", "Produisent-ils des gouttes enflammant l’ouate de cellulose (essai complémentaire des matériaux fusibles) ?", { nested: true });
        if (drops === "yes") {
          if (distance !== undefined) {
            co18.number("lightsDistance", "CO 18 § 1", "Distance de ces dispositifs au bâtiment voisin (ou à la limite de parcelle)", "m", {
              test: (v) => v > 8, expected: "plus de 8 m",
            }, { nested: true });
          }
          co18.yesno("lightsStairs", "CO 18 § 1", "Certains sont-ils placés en partie haute d’un escalier ?", {
            nested: true, expect: "no", nc: "En partie haute des escaliers, les dispositifs M4 à gouttes enflammées sont interdits.",
          });
        }
      }
    }

    if (co18.yesno("glass", "CO 18 § 2", "Y a-t-il des éléments vitrés en couverture au-dessus du public ?") === "yes") {
      const protection = co18.choice("glassProtection", "CO 18 § 2", "Comment la chute du verre sur le public est-elle évitée ?", [
        { value: "safety", label: "Verre armé, trempé ou feuilleté" },
        { value: "mesh", label: "Grillage sous le verre" },
        { value: "none", label: "Rien de prévu" },
      ], {
        nested: true,
        results: { none: { status: "nc", text: "Des dispositions doivent empêcher la chute d’éléments verriers sur le public en cas d’incendie." } },
      });
      if (protection === "safety") {
        co18.yesno("glassStandard", "CO 18 § 2", "Le vitrage est-il conforme à la norme NF B 32-500 et posé selon le DTU 39 pour rester en place pendant l’évacuation ?", {
          nested: true, expect: "yes", nc: "Vitrage de sécurité conforme à la NF B 32-500 et posé selon le DTU 39-1/39-4 exigé.",
        });
      }
      if (protection === "mesh") {
        co18.number("glassMesh", "CO 18 § 2", "Taille des mailles du grillage métallique", "mm", { test: (v) => v <= 30, expected: "30 mm au maximum" }, {
          nested: true, hint: "Solution prévue pour les vitrages en verre mince.",
        });
      }
    }
  }

  /* ---------- Synthèse ---------- */
  const all: Question<RoofSectionId>[] = [...co16.questions, ...co17.questions, ...co18.questions];
  const issuesKey = JSON.stringify(countIssues(ROOF_SECTIONS, all));
  useReport(all, answers, onReport, {
    notes: [
      !notApplicable && sharedLateral === "yes" && { article: "CO 16 § 2", status: "info", text: "Tiers accolé : la couverture doit aussi respecter le CO 7 §§ 2 et 3 (voir partie 03)." },
      !notApplicable && distance !== undefined && distance > 12 && { article: "CO 17 § 1", status: "info", text: `Voisin à ${fmt(distance)} m, donc à plus de 12 m : aucune exigence pour la toiture face à un feu extérieur.` },
    ],
  });
  useEffect(() => {
    onIssuesChange?.(JSON.parse(issuesKey));
  }, [issuesKey, onIssuesChange]);

  return (
    <section className="erp-builder co-module">
      <header className="erp-builder-heading">
        <span>Dispositions constructives · 1ᵉʳ groupe</span>
        <h1>Couvertures</h1>
        <p>Articles CO 16 à CO 18. But : que la toiture de l’ERP ne prenne pas feu à cause d’un incendie chez le voisin.</p>
      </header>

      <div className="erp-builder-layout">
        <div className="erp-builder-form">
          <Card id="co-16" step="CO 16" kicker="Généralités" title="Objet et tiers contigus">
            {sharedCategory !== undefined && (
              <p className="co-line">Catégorie reprise de la partie 02 : <b>{sharedCategory === 1 ? "1ʳᵉ" : `${sharedCategory}ᵉ`} catégorie</b></p>
            )}
            {notApplicable && co16.questions.length > 0 && <QuestionList questions={co16.questions} answers={answers} onAnswer={onAnswer} />}
            {notApplicable ? (
              <p className="co-line">5ᵉ catégorie : les articles CO ne s’appliquent pas. L’établissement relève des articles PE (petits établissements).</p>
            ) : (
              <>
                {co16.questions.length > 0 && <QuestionList questions={co16.questions} answers={answers} onAnswer={onAnswer} />}
                {sharedLateral !== undefined && (
                  <p className={`co-line ${sharedLateral === "yes" ? "strong" : ""}`}>
                    {sharedLateral === "yes"
                      ? <>Tiers accolé (repris de la partie 03) : <b>la couverture doit aussi respecter le CO 7 §§ 2 et 3</b> (toiture dominée ou au même niveau).</>
                      : "Aucun tiers accolé (repris de la partie 03) : le CO 16 § 2 ne s’applique pas."}
                  </p>
                )}
              </>
            )}
          </Card>

          <Card id="co-17" step="CO 17" kicker="Arrêté du 10 juillet 1987" title="Couverture face à un feu extérieur">
            {notApplicable ? <p className="co-line">Sans objet en 5ᵉ catégorie.</p> : (
              <>
                <QuestionList questions={co17.questions} answers={answers} onAnswer={onAnswer} />
                {distance !== undefined && distance > 12 && (
                  <p className="co-line strong">Plus de 12 m : <b>aucune exigence pour la toiture face à un feu extérieur</b> (CO 17 § 1). Seule la règle des couvertures formant plafond (§ 3) reste à vérifier.</p>
                )}
                {distance !== undefined && distance <= 12 && (
                  <p className="co-line">Rappel du tableau : {fmt(distance)} m, donc {distance <= 8 ? "T 30" : "T 15"} si la couverture n’est ni en M0 ni posée sur support continu. Indice 1 pour la 1ʳᵉ catégorie ou avec sommeil, indice 2 sinon.</p>
                )}
              </>
            )}
          </Card>

          <Card id="co-18" step="CO 18" kicker="Cas particuliers" title="Éclairages et vitrages en toiture">
            {notApplicable ? <p className="co-line">Sans objet en 5ᵉ catégorie.</p> : (
              <>
                <QuestionList questions={co18.questions} answers={answers} onAnswer={onAnswer} />
                {co18Note && <p className="co-line">{co18Note}</p>}
              </>
            )}
          </Card>
        </div>

        <SummaryAside
          kicker="CO 16 à CO 18 · Synthèse"
          active={!notApplicable}
          questions={all}
          answers={answers}
          anchorOf={(section) => ROOF_ARTICLES.find((article) => article.id === section)?.anchor ?? "co-16"}
          rows={[
            ["Catégorie", category ? (category === 1 ? "1ʳᵉ" : `${category}ᵉ`) : "—"],
            ["Distance au voisin", distance !== undefined ? `${fmt(distance)} m` : "—"],
            ["Exigence toiture", distance === undefined ? "—" : distance > 12 ? "Aucune (> 12 m)" : distance <= 8 ? "d ≤ 8 m" : "8 < d ≤ 12 m"],
            ["Tiers accolé", lateral === "yes" ? "Oui : voir CO 7" : lateral === "no" ? "Non" : "—"],
          ]}
        />
      </div>
    </section>
  );
}
