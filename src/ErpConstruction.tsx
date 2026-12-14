import { useEffect, useState, type ReactNode } from "react";
import type { ErpClassification } from "./ErpWorkspace";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type Category = 1 | 2 | 3 | 4 | 5;
type Status = "ok" | "nc" | "todo" | "info";
type Answer = number | string | undefined;
type Option = { value: string; label: string };
export type CoSectionId = "co1" | "co2" | "co3" | "co4" | "co5";

type Question = {
  id: string;
  section: CoSectionId;
  article: string;
  label: string;
  hint?: string;
  kind: "number" | "yesno" | "choice" | "select";
  unit?: string;
  options?: Option[];
  nested?: boolean;
  result?: { status: Status; text: string };
};

type NumberRule = {
  test: (value: number) => boolean;
  expected: string;
  /** Statut affiché si la règle n’est pas respectée (par défaut : non conforme). */
  failStatus?: Status;
  failText?: string;
  /** Force l’état « en attente » quand une donnée liée manque. */
  pending?: boolean;
};

type QuestionOptions = { hint?: string; nested?: boolean; section?: CoSectionId };

/** Ordre logique du contrôle : le CO 4 fixe le nombre de façades à contrôler au CO 2. */
export const CO_ARTICLES: Array<{ id: CoSectionId; anchor: string; code: string; title: string }> = [
  { id: "co1", anchor: "co-1", code: "CO 1", title: "Conception et desserte" },
  { id: "co4", anchor: "co-4", code: "CO 4", title: "Nombre de façades accessibles" },
  { id: "co2", anchor: "co-2", code: "CO 2", title: "Desserte de chaque façade" },
  { id: "co3", anchor: "co-3", code: "CO 3", title: "Façades et baies accessibles" },
  { id: "co5", anchor: "co-5", code: "CO 5", title: "Espaces libres et secteurs" },
];

const fmt = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const catLabel = (category: Category) => (category === 1 ? "1ʳᵉ catégorie" : `${category}ᵉ catégorie`);

/* ------------------------------------------------------------------ */
/*  Constructeur de questions                                          */
/* ------------------------------------------------------------------ */

function createBuilder(section: CoSectionId, answers: Record<string, Answer>) {
  const questions: Question[] = [];
  const num = (id: string) => (typeof answers[id] === "number" ? (answers[id] as number) : undefined);
  const str = (id: string) => (typeof answers[id] === "string" ? (answers[id] as string) : undefined);

  const number = (id: string, article: string, label: string, unit: string, rule?: NumberRule, opts: QuestionOptions = {}) => {
    const value = num(id);
    let result: Question["result"];
    if (rule) {
      if (value === undefined || rule.pending) {
        result = { status: "todo", text: `Exigence : ${rule.expected}` };
      } else if (rule.test(value)) {
        result = { status: "ok", text: `Conforme — exigence : ${rule.expected}` };
      } else {
        result = {
          status: rule.failStatus ?? "nc",
          text: rule.failText ?? `Non conforme : ${fmt(value)} ${unit} pour une exigence de ${rule.expected}`,
        };
      }
    }
    questions.push({ id, section: opts.section ?? section, article, label, hint: opts.hint, kind: "number", unit, nested: opts.nested, result });
    return value;
  };

  const yesno = (
    id: string, article: string, label: string,
    opts: QuestionOptions & { expect?: "yes" | "no"; nc?: string; ok?: string; infoYes?: string; infoNo?: string } = {},
  ) => {
    const value = str(id) as "yes" | "no" | undefined;
    let result: Question["result"];
    if (value && opts.expect) {
      result = value === opts.expect ? { status: "ok", text: opts.ok ?? "Conforme" } : { status: "nc", text: opts.nc ?? "Non conforme" };
    } else if (value === "yes" && opts.infoYes) {
      result = { status: "info", text: opts.infoYes };
    } else if (value === "no" && opts.infoNo) {
      result = { status: "info", text: opts.infoNo };
    }
    questions.push({ id, section: opts.section ?? section, article, label, hint: opts.hint, kind: "yesno", nested: opts.nested, result });
    return value;
  };

  const choice = (
    id: string, article: string, label: string, options: Option[],
    opts: QuestionOptions & { select?: boolean; results?: Record<string, { status: Status; text: string }> } = {},
  ) => {
    const value = str(id);
    questions.push({
      id, section: opts.section ?? section, article, label, hint: opts.hint,
      kind: opts.select ? "select" : "choice", options, nested: opts.nested,
      result: value ? opts.results?.[value] : undefined,
    });
    return value;
  };

  return { questions, number, yesno, choice, num, str };
}

/* ------------------------------------------------------------------ */
/*  Affichage                                                          */
/* ------------------------------------------------------------------ */

function QuestionList({
  questions,
  answers,
  onAnswer,
}: {
  questions: Question[];
  answers: Record<string, Answer>;
  onAnswer: (id: string, value: Answer) => void;
}) {
  let index = 0;
  return (
    <div className="co-questions">
      {questions.map((question) => {
        if (!question.nested) index += 1;
        const value = answers[question.id];
        return (
          <div className={`co-q ${question.nested ? "nested" : ""}`} key={question.id}>
            <span className="co-q-index">{question.nested ? "↳" : String(index).padStart(2, "0")}</span>
            <div className="co-q-copy">
              <h3>{question.label}</h3>
              {question.hint && <p>{question.hint}</p>}
            </div>
            <div className="co-q-input">
              {question.kind === "number" && (
                <label className="co-num">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={typeof value === "number" ? value : ""}
                    placeholder="—"
                    aria-label={question.label}
                    onChange={(event) =>
                      onAnswer(question.id, event.target.value === "" ? undefined : Math.max(0, Number(event.target.value)))
                    }
                  />
                  <span>{question.unit}</span>
                </label>
              )}
              {question.kind === "yesno" && (
                <div className="choices">
                  {(["yes", "no"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`choice ${value === option ? "selected" : ""}`}
                      onClick={() => onAnswer(question.id, value === option ? undefined : option)}
                    >
                      <span className="choice-dot" />
                      {option === "yes" ? "Oui" : "Non"}
                    </button>
                  ))}
                </div>
              )}
              {question.kind === "choice" && (
                <div className="choices co-choices">
                  {question.options?.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`choice ${value === option.value ? "selected" : ""}`}
                      onClick={() => onAnswer(question.id, value === option.value ? undefined : option.value)}
                    >
                      <span className="choice-dot" />
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
              {question.kind === "select" && (
                <select className="co-select" aria-label={question.label} value={typeof value === "string" ? value : ""} onChange={(event) => onAnswer(question.id, event.target.value)}>
                  {question.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              )}
            </div>
            {question.result && (
              <p className={`co-q-result ${question.result.status}`}>
                <small>{question.article}</small>
                {question.result.text}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Card({
  id, step, kicker, title, children,
}: {
  id: string; step: string; kicker: string; title: string; children: ReactNode;
}) {
  return (
    <section className="erp-question-card co-anchor co-card" id={id}>
      <span className="erp-step">{step}</span>
      <div className="erp-type-title">
        <small>{kicker}</small>
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Module principal                                                   */
/* ------------------------------------------------------------------ */

export function ErpConstruction({
  classification,
  onIssuesChange,
}: {
  classification: ErpClassification | null;
  onIssuesChange?: (issues: Record<CoSectionId, number>) => void;
}) {
  const [answers, setAnswers] = useState<Record<string, Answer>>({ cat: "auto" });
  const onAnswer = (id: string, value: Answer) =>
    setAnswers((current) => {
      const next = { ...current };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return next;
    });

  /* ---------- 00 · Catégorie ---------- */
  const base = createBuilder("co1", answers);
  const autoCategory = classification?.category ?? null;
  base.choice("cat", "Classement", "Catégorie de l’établissement", [
    {
      value: "auto",
      label: autoCategory ? `Reprise du classement : ${catLabel(autoCategory)} (type ${classification?.type})` : "Reprise du classement : non disponible pour ce type",
    },
    { value: "1", label: "1ʳᵉ catégorie (plus de 1 500 personnes)" },
    { value: "2", label: "2ᵉ catégorie (701 à 1 500 personnes)" },
    { value: "3", label: "3ᵉ catégorie (301 à 700 personnes)" },
    { value: "4", label: "4ᵉ catégorie (300 personnes et moins, 1ᵉʳ groupe)" },
    { value: "5", label: "5ᵉ catégorie (2ᵉ groupe)" },
  ], { select: true });
  const catAnswer = base.str("cat") ?? "auto";
  const category: Category | null = catAnswer === "auto" ? autoCategory : (Number(catAnswer) as Category);
  const effectifAuto = catAnswer === "auto" && autoCategory === 1 && classification ? classification.total : undefined;
  const effectif = category === 1
    ? effectifAuto ?? base.number("effectif", "CO 4", "Effectif total retenu pour le classement", "pers.", undefined, { hint: "En 1ʳᵉ catégorie, il fixe le nombre de façades accessibles." })
    : undefined;
  const applicable = category !== null && category !== 5;

  /* ---------- CO 1 ---------- */
  const co1 = createBuilder("co1", answers);
  const height = co1.number("h", "CO 1 § 3", "Hauteur du plancher bas du dernier niveau accessible au public", "m", undefined, {
    hint: "Mesurée depuis le sol accessible aux engins de secours. Seuil clé : 8 m.",
  });
  const distribution = co1.choice("dist", "CO 1 § 2", "Comment la distribution intérieure est-elle conçue ?", [
    { value: "traditional", label: "Cloisonnement traditionnel" },
    { value: "sectors", label: "Secteurs" },
    { value: "compartments", label: "Compartiments" },
  ], {
    results: {
      traditional: { status: "info", text: "Cloisonnement à vérifier avec les articles CO 24, CO 28, CO 52 et CO 53." },
      sectors: { status: "info", text: "Secteurs à vérifier avec les articles CO 5 et CO 24 (§ 2)." },
      compartments: { status: "info", text: "Compartiments à vérifier avec l’article CO 25." },
    },
  });
  if (distribution === "sectors" || distribution === "compartments") {
    co1.yesno("distAllowed", "CO 1 § 2", "Les dispositions particulières du type d’établissement autorisent-elles ce choix ?", {
      nested: true, expect: "yes",
      nc: "Non autorisé : la distribution doit être réalisée par cloisonnement traditionnel.",
    });
  }
  const high = height !== undefined && height > 8;
  const sectorsHigh = distribution === "sectors" && high;
  const co1Requirement =
    height === undefined || !distribution
      ? undefined
      : high
        ? distribution === "sectors"
          ? "voies échelles, remplaçables nombre pour nombre par des espaces libres (CO 5)."
          : "voies échelles (CO 2 § 2)."
        : "voies engins (CO 2 § 1) ou espaces libres (CO 2 § 3).";

  /* ---------- CO 4 ---------- */
  const co4 = createBuilder("co4", answers);
  let groundFloor: "yes" | "no" | undefined;
  let conditionsFail = false;
  let solution: string | undefined;
  if (applicable && category === 4) {
    groundFloor = co4.yesno("rdc", "CO 4 e", "L’établissement est-il entièrement en rez-de-chaussée ?", {
      infoYes: "Les sorties peuvent aussi donner sur un passage de 1,80 m relié à des voies engins à ses deux extrémités.",
    });
  }
  if (applicable && category === 1 && effectif !== undefined && effectif > 3500) {
    solution = co4.choice("solution", "CO 4 a", "Quelle solution le concepteur a-t-il retenue ?", [
      { value: "two", label: "2 façades opposées" },
      { value: "three", label: "3 façades réparties" },
      { value: "four", label: "4 façades" },
    ]);
    if (solution === "two") {
      co4.yesno("opposite", "CO 4 a", "Les deux façades accessibles sont-elles opposées ?", { nested: true, expect: "yes", nc: "Solution non valable : les deux façades doivent être opposées." });
    }
    if (solution === "three") {
      co4.yesno("spread", "CO 4 a", "Les trois façades sont-elles judicieusement réparties ?", { nested: true, expect: "yes", nc: "Solution non valable : les trois façades doivent être réparties autour du bâtiment." });
    }
    if (solution === "two" || solution === "three") {
      const perimeter = co4.number("perimeter", "CO 4 a", "Périmètre du bâtiment", "m", undefined, { nested: true });
      const length = co4.number("facadeLength", "CO 4 a", "Longueur cumulée des façades accessibles", "m", {
        test: (value) => perimeter !== undefined && value > perimeter / 2,
        expected: perimeter !== undefined ? `plus de ${fmt(perimeter / 2)} m (moitié du périmètre)` : "plus de la moitié du périmètre",
        pending: perimeter === undefined,
        failStatus: "info",
        failText: "Condition 1 non remplie : quatre façades accessibles sont exigées.",
      }, { nested: true });
      const condition2 = co4.yesno("cond2", "CO 4 a", "Tous les locaux du public en étage sont-ils sur les façades accessibles, ou séparés d’elles seulement par de larges dégagements ?", {
        nested: true, infoNo: "Condition 2 non remplie : quatre façades accessibles sont exigées.",
      });
      conditionsFail = (perimeter !== undefined && length !== undefined && length <= perimeter / 2) || condition2 === "no";
    }
  }
  let condition2Between: string | undefined;
  if (applicable && category === 1 && effectif !== undefined && effectif > 2500 && effectif <= 3500) {
    condition2Between = co4.yesno("cond2b", "CO 4 b", "Tous les locaux du public en étage sont-ils sur les façades accessibles, ou séparés d’elles seulement par de larges dégagements ?", {
      infoNo: "Condition non remplie : une troisième façade accessible, desservie par une voie de 8 m, est exigée.",
    });
  }

  /** Largeur de voie exigée pour chaque façade (null : dérogation de la 4ᵉ catégorie). */
  const facadeWidths: Array<12 | 8 | null> = (() => {
    if (!applicable) return [];
    if (category === 4) return [null];
    if (category === 2 || category === 3) return [8];
    if (effectif === undefined || effectif <= 1500) return [];
    if (effectif <= 2500) return [8, 8];
    if (effectif <= 3500) return condition2Between === "no" ? [12, 8, 8] : [12, 8];
    if (solution === "four" || conditionsFail) return [12, 12, 8, 8];
    if (solution === "three") return [12, 12, 8];
    return [12, 12];
  })();

  const co4Requirement = (() => {
    if (!applicable) return undefined;
    if (category === 4) return "1 façade accessible. Par dérogation à CO 2, elle peut être desservie par une voie de 6 m (chaussée libre de 4 m) ou une impasse de 8 m (chaussée libre de 7 m).";
    if (!facadeWidths.length) return "renseignez l’effectif : en 1ʳᵉ catégorie, il fixe le nombre de façades accessibles.";
    const n12 = facadeWidths.filter((w) => w === 12).length;
    const n8 = facadeWidths.filter((w) => w === 8).length;
    const voies = [n12 ? `${n12} voie${n12 > 1 ? "s" : ""} de 12 m` : "", n8 ? `${n8} voie${n8 > 1 ? "s" : ""} de 8 m` : ""].filter(Boolean).join(" et ");
    const n = facadeWidths.length;
    return `${n} façade${n > 1 ? "s" : ""} accessible${n > 1 ? "s" : ""}, desservie${n > 1 ? "s" : ""} par ${voies}.`;
  })();

  /* ---------- CO 2 (et CO 5) : une série de questions par façade ---------- */
  const facades = facadeWidths.map((requiredWidth, index) => {
    const f = createBuilder("co2", answers);
    const p = `f${index + 1}.`;
    let mode: string | undefined;

    if (height !== undefined && distribution) {
      const options: Option[] = [];
      if (!high) {
        options.push({ value: "engins", label: "Voie engins" }, { value: "espaceLibre", label: "Espace libre" });
      } else {
        options.push({ value: "echelle", label: "Voie échelle" });
        if (distribution === "sectors") options.push({ value: "espaceLibre", label: "Espace libre (CO 5)" });
      }
      if (category === 4) {
        options.push({ value: "voie6", label: "Voie de 6 m" }, { value: "impasse8", label: "Impasse de 8 m" });
        if (groundFloor === "yes" && !high) options.push({ value: "passage", label: "Passage de 1,80 m" });
      }

      if (options.length === 1) {
        const ladder = f.yesno(`${p}ladder`, "CO 1 § 3", "Cette façade est-elle desservie par une voie échelle ?", {
          expect: "yes",
          nc: "Plancher bas à plus de 8 m : la façade doit être desservie par une voie échelle.",
          hint: "Au-dessus de 8 m, c’est le seul mode de desserte admis.",
        });
        mode = ladder === "yes" ? "echelle" : undefined;
      } else {
        mode = f.choice(`${p}mode`, "CO 1 § 3", "Comment cette façade est-elle desservie ?", [...options, { value: "none", label: "Non desservie" }], {
          hint: "Seuls les modes admis pour ce bâtiment sont proposés.",
          results: { none: { status: "nc", text: "Façade accessible exigée mais non desservie." } },
        });
        if (mode === "none") mode = undefined;
      }
    }

    /* Voie engins et voies dérogatoires de la 4ᵉ catégorie */
    if (mode === "engins" || mode === "voie6" || mode === "impasse8") {
      const isEngins = mode === "engins";
      const article = isEngins ? "CO 2 § 1" : "CO 4 e";
      const widthReq = mode === "voie6" ? 6 : mode === "impasse8" ? 8 : requiredWidth ?? 8;
      const width = f.num(`${p}width`);
      const narrow = isEngins && width !== undefined && width < widthReq;
      const shortSection = narrow && f.str(`${p}short`) === "yes";
      f.number(`${p}width`, isEngins && requiredWidth ? "CO 2 § 1 · CO 4" : article, "Largeur de la voie", "m", shortSection
        ? { test: (v) => v >= 3, expected: "3 m minimum sur un tronçon de moins de 20 m" }
        : { test: (v) => v >= widthReq, expected: `${fmt(widthReq)} m minimum` });
      if (narrow) {
        f.yesno(`${p}short`, "CO 2 § 1", "Ce rétrécissement fait-il moins de 20 m de long ?", {
          nested: true, hint: "Sur moins de 20 m, la voie peut être réduite à 3 m (accotements supprimés).",
        });
      }
      const roadwayMin = isEngins ? (shortSection ? 3 : widthReq >= 12 ? 6 : 3) : mode === "voie6" ? 4 : 7;
      f.number(`${p}roadway`, article, isEngins ? "Largeur de la chaussée, bandes de stationnement exclues" : "Largeur de la chaussée libre de stationnement", "m",
        { test: (v) => v >= roadwayMin, expected: `${fmt(roadwayMin)} m minimum` });
      f.yesno(`${p}structure`, "CO 2 § 1", "La voie supporte-t-elle un engin de 160 kN et 80 N/cm² au poinçonnement ?", {
        expect: "yes", nc: "Force portante ou résistance au poinçonnement non justifiée.",
        hint: "90 kN au plus par essieu, essieux distants de 3,60 m ; poinçonnement sur 0,20 m². À demander au bureau d’études VRD.",
      });
      if (f.yesno(`${p}bends`, "CO 2 § 1", "La voie comporte-t-elle des virages ?") === "yes") {
        const radius = f.number(`${p}radius`, "CO 2 § 1", "Rayon intérieur du virage le plus serré", "m", { test: (v) => v >= 11, expected: "11 m minimum" }, { nested: true });
        if (radius !== undefined && radius > 0 && radius < 50) {
          const required = 15 / radius;
          f.number(`${p}widening`, "CO 2 § 1", "Surlargeur prévue dans ce virage", "m",
            { test: (v) => v >= required - 0.005, expected: `${fmt(required)} m (S = 15 / R)` },
            { nested: true, hint: "Exigée quand le rayon intérieur est inférieur à 50 m." });
        }
      }
      if (f.yesno(`${p}under`, "CO 2 § 1", "Les engins passent-ils sous un ouvrage (porche, passerelle, auvent…) ?") === "yes") {
        f.number(`${p}clearHeight`, "CO 2 § 1", "Hauteur libre sous l’ouvrage", "m", { test: (v) => v >= 3.5, expected: "3,50 m minimum" }, { nested: true });
      }
      f.number(`${p}slope`, "CO 2 § 1", "Pente maximale de la voie", "%", { test: (v) => v < 15, expected: "moins de 15 %" });
      if (!isEngins && high) {
        f.yesno(`${p}station`, "CO 1 § 3", "Une échelle aérienne peut-elle être mise en station au droit de la façade ?", { expect: "yes", nc: "Plancher bas à plus de 8 m : la mise en station d’une échelle aérienne est nécessaire." });
      }
      f.yesno(`${p}sign`, "CO 2 § 4", "Un panneau indique-t-il en permanence le tonnage limite autorisé ?", { expect: "yes", nc: "Panneau de signalisation du tonnage à prévoir." });
    }

    /* Voie échelle */
    if (mode === "echelle") {
      const impasse = f.yesno(`${p}impasse`, "CO 2 § 2", "La section de voie échelle est-elle en impasse ?");
      const widthMin = Math.max(impasse === "yes" ? 10 : 8, requiredWidth ?? 8);
      f.number(`${p}width`, requiredWidth ? "CO 2 § 2 · CO 4" : "CO 2 § 2", "Largeur de la voie", "m", { test: (v) => v >= widthMin, expected: `${fmt(widthMin)} m minimum` });
      const roadwayMin = impasse === "yes" ? 7 : 4;
      f.number(`${p}roadway`, "CO 2 § 2", impasse === "yes" ? "Largeur de la chaussée libre de stationnement" : "Largeur libre de la chaussée", "m", { test: (v) => v >= roadwayMin, expected: `${roadwayMin} m minimum` });
      f.number(`${p}length`, "CO 2 § 2", "Longueur de la section", "m", { test: (v) => v >= 10, expected: "10 m minimum" });
      f.number(`${p}slope`, "CO 2 § 2", "Pente maximale de la section", "%", { test: (v) => v <= 10, expected: "10 % maximum" });
      f.number(`${p}spacing`, "CO 2 § 2", "Plus grande distance entre deux points d’accès voisins", "m", { test: (v) => v <= 20, expected: "20 m maximum" }, {
        hint: "Points d’accès : balcons, coursives… d’où les pompiers atteignent les baies.",
      });
      f.yesno(`${p}reach`, "CO 2 § 2", "Depuis la voie, les échelles atteignent-elles un point d’accès à chaque niveau ?", { expect: "yes", nc: "La position de la voie ne permet pas d’atteindre toutes les baies de la façade." });
      if (f.yesno(`${p}public`, "CO 2 § 2", "La section est-elle située sur la voie publique ?") === "no") {
        f.yesno(`${p}link`, "CO 2 § 2", "Est-elle raccordée à une voie engins ?", { nested: true, expect: "yes", nc: "Une section hors voie publique doit être raccordée à une voie engins." });
      }
      f.yesno(`${p}structure`, "CO 2 § 1", "La voie supporte-t-elle un engin de 160 kN et 80 N/cm² au poinçonnement ?", {
        expect: "yes", nc: "Force portante ou résistance au poinçonnement non justifiée.",
        hint: "90 kN au plus par essieu, essieux distants de 3,60 m ; poinçonnement sur 0,20 m².",
      });
      f.yesno(`${p}sign`, "CO 2 § 4", "Un panneau indique-t-il en permanence le tonnage limite autorisé ?", { expect: "yes", nc: "Panneau de signalisation du tonnage à prévoir." });
    }

    /* Espace libre */
    if (mode === "espaceLibre") {
      if (requiredWidth) {
        f.number(`${p}roadWidth`, "CO 4", "Largeur de la voie engins qui dessert cet espace libre", "m",
          { test: (v) => v >= requiredWidth, expected: `${requiredWidth} m minimum` });
      }
      f.number(`${p}distance`, "CO 2 § 3", "Distance entre les issues sur cet espace et la voie engins", "m", { test: (v) => v < 60, expected: "moins de 60 m" });
      const exits = f.number(`${p}exits`, "CO 2 § 3", "Largeur totale des sorties donnant sur l’espace", "m");
      const need = Math.max(8, exits ?? 0);
      f.number(`${p}smallest`, "CO 2 § 3", "Plus petite dimension de l’espace libre", "m", {
        test: (v) => v >= need,
        expected: exits !== undefined ? `${fmt(need)} m minimum` : "8 m minimum et au moins la largeur totale des sorties",
        pending: exits === undefined,
      });
      f.number(`${p}access`, "CO 2 § 3", "Largeur de l’accès à l’espace depuis la voie engins", "m",
        { test: (v) => v >= (high ? 3 : 1.8), expected: high ? "3 m minimum (plancher bas > 8 m)" : "1,80 m minimum" });
      f.yesno(`${p}clear`, "CO 2 § 3", "L’espace est-il libre de tout obstacle, pour l’écoulement du public et le matériel des secours ?", { expect: "yes", nc: "L’espace libre doit rester dégagé." });
      if (sectorsHigh) {
        if (f.yesno(`${p}co5Station`, "CO 5", "Une échelle aérienne peut-elle s’y mettre en station pour atteindre, à chaque niveau, une baie de chaque secteur ?", {
          section: "co5", expect: "yes", nc: "L’espace libre ne peut pas remplacer la voie échelle.",
        }) === "yes") {
          f.yesno(`${p}co5Baie`, "CO 5", "Ces baies ouvrent-elles sur un dégagement ou un local accessible au public ?", {
            section: "co5", nested: true, expect: "yes", nc: "La baie doit ouvrir sur un dégagement ou un local accessible au public.",
          });
        }
      }
    }

    /* Passage de la 4ᵉ catégorie en rez-de-chaussée */
    if (mode === "passage") {
      f.number(`${p}width`, "CO 4 e", "Largeur du passage", "m", { test: (v) => v >= 1.8, expected: "1,80 m minimum" });
      f.yesno(`${p}ends`, "CO 4 e", "Le passage aboutit-il à ses deux extrémités sur des voies engins ?", { expect: "yes", nc: "Les deux extrémités doivent donner sur des voies utilisables par les engins." });
      const covered = f.yesno(`${p}covered`, "CO 4 e", "Le passage est-il couvert et non désenfumé ?");
      if (covered) {
        const limit = covered === "yes" ? 50 : 100;
        f.number(`${p}passageDistance`, "CO 4 e", "Distance de tout point de l’établissement à une extrémité du passage", "m",
          { test: (v) => v < limit, expected: `moins de ${limit} m` }, { nested: true });
      }
    }

    return {
      title: `Façade ${index + 1}`,
      requirement: requiredWidth ? `voie de ${requiredWidth} m exigée` : "dérogation 4ᵉ catégorie possible",
      questions: f.questions,
    };
  });

  /* ---------- CO 3 ---------- */
  const co3 = createBuilder("co3", answers);
  co3.yesno("exit", "CO 3 § 2", "Chaque façade accessible a-t-elle une sortie normale au niveau d’accès ?", { expect: "yes", nc: "Une sortie normale est exigée au niveau d’accès de chaque façade accessible." });
  if (co3.yesno("baies", "CO 3 § 2", "Y a-t-il des baies accessibles à chaque niveau recevant du public ?", { expect: "yes", nc: "Chaque niveau recevant du public doit avoir des baies accessibles." }) === "yes") {
    co3.number("baieH", "CO 3 § 3", "Hauteur de la plus petite baie accessible", "m", { test: (v) => v >= 1.3, expected: "1,30 m minimum" }, { nested: true });
    co3.number("baieW", "CO 3 § 3", "Largeur de la plus petite baie accessible", "m", { test: (v) => v >= 0.9, expected: "0,90 m minimum" }, { nested: true });
  }
  if (co3.yesno("blind", "CO 3 § 3", "Une des façades accessibles est-elle aveugle ou à châssis fixes ?") === "yes") {
    co3.number("blindH", "CO 3 § 3", "Hauteur des baies accessibles créées", "m", { test: (v) => v >= 1.8, expected: "1,80 m minimum" }, { nested: true });
    co3.number("blindW", "CO 3 § 3", "Largeur des baies accessibles créées", "m", { test: (v) => v >= 0.9, expected: "0,90 m minimum" }, { nested: true });
    co3.number("blindMin", "CO 3 § 3", "Plus petit écart entre deux baies d’un même niveau", "m", { test: (v) => v >= 10, expected: "10 m minimum" }, { nested: true });
    co3.number("blindMax", "CO 3 § 3", "Plus grand écart entre deux baies d’un même niveau", "m", { test: (v) => v <= 20, expected: "20 m maximum" }, { nested: true });
    co3.number("blindOffset", "CO 3 § 3", "Décalage horizontal avec les baies des niveaux voisins", "m", { test: (v) => v >= 4, expected: "4 m minimum" }, { nested: true });
    co3.yesno("blindOpen", "CO 3 § 3", "Les panneaux s’ouvrent-ils des deux côtés et sont-ils repérables de l’extérieur ?", { nested: true, expect: "yes", nc: "Panneaux d’obturation à rendre ouvrants et repérables par les secours." });
  }

  /* ---------- Synthèse ---------- */
  const all: Question[] = [
    ...base.questions,
    ...(applicable ? [...co1.questions, ...co4.questions, ...facades.flatMap((facade) => facade.questions), ...co3.questions] : []),
  ];
  const nonConformities = all.filter((q) => q.result?.status === "nc");
  const conformCount = all.filter((q) => q.result?.status === "ok").length;
  const remaining = all.filter((q) => answers[q.id] === undefined && q.kind !== "select").length;

  const issuesBySection: Record<CoSectionId, number> = { co1: 0, co2: 0, co3: 0, co4: 0, co5: 0 };
  nonConformities.forEach((q) => { issuesBySection[q.section] += 1; });
  const issuesKey = JSON.stringify(issuesBySection);
  useEffect(() => {
    onIssuesChange?.(JSON.parse(issuesKey));
  }, [issuesKey, onIssuesChange]);

  const facadeOf = (id: string) => {
    const match = /^f(\d+)\./.exec(id);
    return match ? `Façade ${match[1]}` : "";
  };
  const co5Questions = facades.flatMap((facade) => facade.questions.filter((q) => q.section === "co5"));

  /* ------------------------------------------------------------------ */
  /*  Rendu                                                              */
  /* ------------------------------------------------------------------ */

  return (
    <section className="erp-builder co-module">
      <header className="erp-builder-heading">
        <span>Dispositions constructives · 1ᵉʳ groupe</span>
        <h1>Desserte et façades</h1>
        <p>Articles CO 1 à CO 5. Répondez dans l’ordre : les questions suivantes s’adaptent à vos réponses.</p>
      </header>

      <div className="erp-builder-layout">
        <div className="erp-builder-form">
          <Card id="co-classement" step="00" kicker="Établissement" title="Catégorie">
            <QuestionList questions={base.questions} answers={answers} onAnswer={onAnswer} />
            {effectifAuto !== undefined && <p className="co-line">Effectif repris du classement : <b>{fmt(effectifAuto)} personnes</b></p>}
            {category === null && <p className="co-line warning">Le classement automatique existe pour les types J et L. Pour les autres types, choisissez la catégorie.</p>}
            {category === 5 && <p className="co-line">5ᵉ catégorie : les articles CO ne s’appliquent pas. L’établissement relève des articles PE (petits établissements).</p>}
          </Card>

          {applicable && (
            <>
              <Card id="co-1" step="CO 1" kicker="Arrêté du 24 septembre 2009" title="Conception et desserte">
                <QuestionList questions={co1.questions} answers={answers} onAnswer={onAnswer} />
                {co1Requirement && <p className="co-line strong">Desserte exigée : <b>{co1Requirement}</b></p>}
              </Card>

              <Card id="co-4" step="CO 4" kicker={category ? catLabel(category) : ""} title="Nombre de façades accessibles">
                {co4Requirement && <p className="co-line strong">Exigence : <b>{co4Requirement}</b></p>}
                {co4.questions.length > 0 && <QuestionList questions={co4.questions} answers={answers} onAnswer={onAnswer} />}
              </Card>

              <Card id="co-2" step="CO 2" kicker="Arrêté du 23 janvier 2004" title="Desserte de chaque façade">
                {height === undefined || !distribution ? (
                  <p className="co-line warning">Répondez d’abord aux questions du CO 1 (hauteur et distribution intérieure).</p>
                ) : !facades.length ? (
                  <p className="co-line warning">Répondez d’abord au CO 4 pour connaître le nombre de façades à contrôler.</p>
                ) : (
                  facades.map((facade) => (
                    <div className="co-facade" key={facade.title}>
                      <h3>{facade.title} <span>{facade.requirement}</span></h3>
                      <QuestionList questions={facade.questions} answers={answers} onAnswer={onAnswer} />
                    </div>
                  ))
                )}
              </Card>

              <Card id="co-3" step="CO 3" kicker="Arrêté du 12 juin 1995" title="Façades et baies accessibles">
                <QuestionList questions={co3.questions} answers={answers} onAnswer={onAnswer} />
              </Card>

              <Card id="co-5" step="CO 5" kicker="Distribution par secteurs" title="Espaces libres et secteurs">
                {sectorsHigh ? (
                  <p className="co-line">
                    Applicable : une voie échelle peut être remplacée par un espace libre. Les questions s’affichent dans la façade concernée quand vous choisissez « Espace libre (CO 5) ».
                    {co5Questions.length ? ` ${co5Questions.filter((q) => q.result?.status === "ok").length} / ${co5Questions.length} point(s) conforme(s).` : ""}
                  </p>
                ) : (
                  <p className="co-line">Non applicable : l’article ne vise que les bâtiments distribués par secteurs dont le plancher bas du dernier niveau est à plus de 8 m.</p>
                )}
              </Card>
            </>
          )}
        </div>

        <aside className="erp-calculation co-summary">
          <small>CO 1 à CO 5 · Synthèse</small>
          <h2>Non-conformités</h2>
          <strong>{applicable ? nonConformities.length : "—"}</strong>
          <span>{applicable ? `${conformCount} conforme(s) · ${remaining} question(s) sans réponse` : "Analyse en attente"}</span>

          <div className="erp-calculation-rows">
            <div><span>Catégorie</span><b>{category ? catLabel(category) : "À préciser"}</b></div>
            {category === 1 && <div><span>Effectif</span><b>{effectif !== undefined ? `${fmt(effectif)} pers.` : "—"}</b></div>}
            <div><span>Plancher bas du dernier niveau</span><b>{height !== undefined ? `${fmt(height)} m` : "—"}</b></div>
            {applicable && facadeWidths.length > 0 && <div><span>Façades accessibles exigées</span><b>{facadeWidths.length}</b></div>}
          </div>

          {applicable && (
            <div className="co-summary-list">
              {nonConformities.length ? (
                nonConformities.map((q) => (
                  <a key={q.id} href={`#${CO_ARTICLES.find((a) => a.id === q.section)?.anchor ?? "co-1"}`}>
                    <small>{q.article}{facadeOf(q.id) ? ` · ${facadeOf(q.id)}` : ""}</small>
                    <span>{q.result?.text}</span>
                  </a>
                ))
              ) : (
                <p>Aucune non-conformité relevée pour l’instant.</p>
              )}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
