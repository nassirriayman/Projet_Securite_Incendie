import { useEffect, useState, type ReactNode } from "react";
import type { ErpClassification } from "./ErpWorkspace";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

type Category = 1 | 2 | 3 | 4 | 5;
type CategoryMode = "auto" | "1" | "2" | "3" | "4" | "5";
type Distribution = "traditional" | "sectors" | "compartments";
type YesNo = "yes" | "no" | undefined;
type Status = "ok" | "nc" | "todo" | "na";
type ManualAnswer = "ok" | "nc" | "na";
export type CoSectionId = "co1" | "co2" | "co3" | "co4" | "co5";
type Variant3500 = "twoOpposite" | "three" | "four";

type DesserteKind = "engins" | "echelle" | "espaceLibre" | "voie6" | "impasse8" | "passage";
type MeasureKey =
  | "width" | "roadway" | "radius" | "widening" | "clearHeight" | "slope"
  | "length" | "accessSpacing" | "smallest" | "exitsWidth" | "distanceToRoad"
  | "accessWidth" | "passageDistance";

type Desserte = {
  id: number;
  facade: string;
  kind: DesserteKind;
  values: Partial<Record<MeasureKey, number>>;
  shortSection: boolean;
  impasse: boolean;
  straight: boolean;
  passageMode: "covered" | "open";
};

type Check = {
  id: string;
  section: CoSectionId;
  article: string;
  label: string;
  status: Status;
  detail?: string;
  manual?: boolean;
  allowNa?: boolean;
  owner?: string;
};

export const CO_ARTICLES: Array<{ id: CoSectionId; anchor: string; code: string; title: string }> = [
  { id: "co1", anchor: "co-1", code: "CO 1", title: "Conception et desserte" },
  { id: "co2", anchor: "co-2", code: "CO 2", title: "Voies engins, voies échelles, espaces libres" },
  { id: "co3", anchor: "co-3", code: "CO 3", title: "Façades et baies accessibles" },
  { id: "co4", anchor: "co-4", code: "CO 4", title: "Nombre de façades accessibles" },
  { id: "co5", anchor: "co-5", code: "CO 5", title: "Espaces libres et secteurs" },
];

const KIND_LABELS: Record<DesserteKind, string> = {
  engins: "Voie engins (CO 2 § 1)",
  echelle: "Voie échelle (CO 2 § 2)",
  espaceLibre: "Espace libre (CO 2 § 3)",
  voie6: "4ᵉ cat. — Voie de 6 m (CO 4 e)",
  impasse8: "4ᵉ cat. — Impasse de 8 m (CO 4 e)",
  passage: "4ᵉ cat. en RDC — Passage de 1,80 m (CO 4 e)",
};

const KIND_HELP: Record<DesserteKind, string> = {
  engins: "Voie sur laquelle les camions de pompiers peuvent rouler et manœuvrer.",
  echelle: "Morceau de voie engins renforcé et élargi où le camion échelle se met en station au pied de la façade.",
  espaceLibre: "Zone dégagée devant la façade, où les secours accèdent à pied avec leur matériel.",
  voie6: "Dérogation de la 4ᵉ catégorie : voie plus étroite. Les autres caractéristiques de la voie engins (force portante, hauteur libre, pente, virages) restent à vérifier, car les engins doivent pouvoir y circuler.",
  impasse8: "Dérogation de la 4ᵉ catégorie : impasse de 8 m. Les autres caractéristiques de la voie engins restent à vérifier.",
  passage: "Établissement de 4ᵉ catégorie en rez-de-chaussée : les sorties peuvent donner sur un passage piéton qui rejoint des voies engins à ses deux extrémités.",
};

const DISTRIBUTION_LABELS: Record<Distribution, string> = {
  traditional: "Cloisonnement traditionnel",
  sectors: "Secteurs",
  compartments: "Compartiments",
};

const STATUS_LABELS: Record<Status, string> = {
  ok: "Conforme",
  nc: "Non conforme",
  todo: "À vérifier",
  na: "Sans objet",
};

const fmt = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const catLabel = (category: Category) => (category === 1 ? "1ʳᵉ catégorie" : `${category}ᵉ catégorie`);
const isVoie = (kind: DesserteKind) => kind === "engins" || kind === "echelle" || kind === "voie6" || kind === "impasse8";

const newDesserte = (id: number): Desserte => ({
  id,
  facade: `Façade ${id}`,
  kind: "engins",
  values: {},
  shortSection: false,
  impasse: false,
  straight: false,
  passageMode: "covered",
});

/* ------------------------------------------------------------------ */
/*  Petits composants de saisie                                        */
/* ------------------------------------------------------------------ */

function MeasureField({
  label,
  value,
  onChange,
  unit,
  hint,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  unit: string;
  hint?: string;
}) {
  return (
    <label className="erp-number-field">
      <span>{label}</span>
      <div>
        <input
          type="number"
          min="0"
          step="any"
          value={value ?? ""}
          placeholder="—"
          onChange={(event) =>
            onChange(event.target.value === "" ? undefined : Math.max(0, Number(event.target.value)))
          }
        />
        <small>{unit}</small>
      </div>
      {hint && <em>{hint}</em>}
    </label>
  );
}

function YesNoRow({ label, value, onChange }: { label: string; value: YesNo; onChange: (value: YesNo) => void }) {
  return (
    <div className="erp-choice-row">
      <span>{label}</span>
      <button type="button" className={value === "yes" ? "active" : ""} onClick={() => onChange(value === "yes" ? undefined : "yes")}>Oui</button>
      <button type="button" className={value === "no" ? "active" : ""} onClick={() => onChange(value === "no" ? undefined : "no")}>Non</button>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="co-toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function CheckRow({ check, onManual }: { check: Check; onManual: (id: string, answer: ManualAnswer) => void }) {
  return (
    <div className={`co-check ${check.status}`}>
      <span className="co-check-status">{STATUS_LABELS[check.status]}</span>
      <div className="co-check-copy">
        <small>{check.article}</small>
        <p>{check.label}</p>
        {check.detail && <em>{check.detail}</em>}
      </div>
      {check.manual && (
        <div className="co-check-actions">
          <button type="button" className={check.status === "ok" ? "active ok" : ""} onClick={() => onManual(check.id, "ok")}>Conforme</button>
          <button type="button" className={check.status === "nc" ? "active nc" : ""} onClick={() => onManual(check.id, "nc")}>Non conforme</button>
          {check.allowNa && (
            <button type="button" className={check.status === "na" ? "active na" : ""} onClick={() => onManual(check.id, "na")}>Sans objet</button>
          )}
        </div>
      )}
    </div>
  );
}

function CheckList({ checks, onManual }: { checks: Check[]; onManual: (id: string, answer: ManualAnswer) => void }) {
  if (!checks.length) return null;
  return <div className="co-check-list">{checks.map((check) => <CheckRow key={check.id} check={check} onManual={onManual} />)}</div>;
}

function Learn({ children }: { children: ReactNode }) {
  return (
    <div className="co-learn">
      <strong>Pour comprendre</strong>
      <p>{children}</p>
    </div>
  );
}

function Requirement({ title, children, tone = "neutral" }: { title: string; children: ReactNode; tone?: "neutral" | "warning" }) {
  return (
    <div className={`co-requirement ${tone}`}>
      <small>{title}</small>
      <div>{children}</div>
    </div>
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
  const [categoryMode, setCategoryMode] = useState<CategoryMode>("auto");
  const [manualEffectif, setManualEffectif] = useState<number | undefined>();
  const [height, setHeight] = useState<number | undefined>();
  const [distribution, setDistribution] = useState<Distribution>("traditional");
  const [groundFloorOnly, setGroundFloorOnly] = useState<YesNo>();
  const [dessertes, setDessertes] = useState<Desserte[]>([newDesserte(1)]);
  const [manual, setManual] = useState<Record<string, ManualAnswer>>({});
  const [variant3500, setVariant3500] = useState<Variant3500>("twoOpposite");
  const [perimeter, setPerimeter] = useState<number | undefined>();
  const [accessibleLength, setAccessibleLength] = useState<number | undefined>();
  const [upperRoomsOnFacades, setUpperRoomsOnFacades] = useState<YesNo>();
  const [baieHeight, setBaieHeight] = useState<number | undefined>();
  const [baieWidth, setBaieWidth] = useState<number | undefined>();
  const [blindFacades, setBlindFacades] = useState<YesNo>();
  const [blindBaieHeight, setBlindBaieHeight] = useState<number | undefined>();
  const [blindBaieWidth, setBlindBaieWidth] = useState<number | undefined>();
  const [blindSpacingMin, setBlindSpacingMin] = useState<number | undefined>();
  const [blindSpacingMax, setBlindSpacingMax] = useState<number | undefined>();
  const [blindVerticalOffset, setBlindVerticalOffset] = useState<number | undefined>();

  /* ---------- Données de base ---------- */

  const autoCategory = classification?.category ?? null;
  const category: Category | null = categoryMode === "auto" ? autoCategory : (Number(categoryMode) as Category);
  const effectifFromClassement = categoryMode === "auto" && autoCategory === 1 && classification ? classification.total : undefined;
  const effectif = effectifFromClassement ?? manualEffectif;
  const high = height !== undefined && height > 8;
  const sectorsHigh = distribution === "sectors" && high;
  const applicable = category !== null && category !== 5;

  const answerManual = (id: string, answer: ManualAnswer) =>
    setManual((current) => {
      const next = { ...current };
      if (next[id] === answer) delete next[id];
      else next[id] = answer;
      return next;
    });

  const updateDesserte = (id: number, changes: Partial<Omit<Desserte, "id">>) =>
    setDessertes((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  const updateMeasure = (id: number, key: MeasureKey, value: number | undefined) =>
    setDessertes((current) =>
      current.map((item) => (item.id === id ? { ...item, values: { ...item.values, [key]: value } } : item)),
    );
  const addDesserte = () =>
    setDessertes((current) => [...current, newDesserte(Math.max(0, ...current.map((item) => item.id)) + 1)]);
  const removeDesserte = (id: number) => setDessertes((current) => current.filter((item) => item.id !== id));

  /* ---------- CO 1 : mode de desserte exigé ---------- */

  const co1Requirement = (() => {
    if (height === undefined) return "Renseignez la hauteur du plancher bas du dernier niveau accessible au public pour déterminer le mode de desserte.";
    if (distribution === "sectors") {
      return high
        ? "Plancher bas à plus de 8 m, distribution par secteurs : desserte dans les conditions de l’article CO 5. Les voies échelles peuvent être remplacées, nombre pour nombre, par des espaces libres permettant la mise en station d’une échelle aérienne."
        : "Plancher bas à 8 m au plus : le § 3 b ne vise que les bâtiments de plus de 8 m. Par cohérence, on applique les conditions du a) : desserte par des espaces libres (CO 2 § 3) ou par des voies engins (CO 2 § 1).";
    }
    return high
      ? "Plancher bas à plus de 8 m : les façades accessibles doivent être desservies par des voies échelles (CO 2 § 2)."
      : "Plancher bas à 8 m au plus : desserte par des espaces libres (CO 2 § 3) ou par des voies engins (CO 2 § 1).";
  })();

  const distributionNote =
    distribution === "traditional"
      ? "Cloisonnement traditionnel conforme aux articles CO 24, CO 28, CO 52 et CO 53."
      : distribution === "sectors"
        ? "Secteurs conformes aux articles CO 5 et CO 24 (§ 2), avec les espaces libres et le cloisonnement complémentaires. Uniquement si les dispositions particulières du type d’établissement l’autorisent."
        : "Compartiments conformes à l’article CO 25. Uniquement si les dispositions particulières du type d’établissement l’autorisent.";

  const allowance = (kind: DesserteKind): { status: Status; detail: string } => {
    if (kind === "passage") {
      if (category !== 4) return { status: "nc", detail: "Le passage de 1,80 m est réservé aux établissements de 4ᵉ catégorie (CO 4 e)." };
      if (groundFloorOnly === undefined) return { status: "todo", detail: "Indiquez si l’établissement est entièrement en rez-de-chaussée." };
      return groundFloorOnly === "yes"
        ? { status: "ok", detail: "4ᵉ catégorie en rez-de-chaussée : les sorties peuvent donner sur un passage (CO 4 e)." }
        : { status: "nc", detail: "Le passage n’est admis que si l’établissement est en rez-de-chaussée (CO 4 e)." };
    }
    if (kind === "voie6" || kind === "impasse8") {
      return category === 4
        ? { status: "ok", detail: "Dérogation de l’article CO 4 e applicable à la 4ᵉ catégorie." }
        : { status: "nc", detail: "Cette dérogation est réservée aux établissements de 4ᵉ catégorie (CO 4 e)." };
    }
    if (height === undefined) return { status: "todo", detail: "Renseignez la hauteur du plancher bas du dernier niveau accessible au public." };
    if (!high) {
      return { status: "ok", detail: "Plancher bas à 8 m au plus : desserte par voie engins, voie échelle ou espace libre admise (CO 1 § 3 a)." };
    }
    if (kind === "echelle") return { status: "ok", detail: "Plancher bas à plus de 8 m : la voie échelle est le mode de desserte exigé (CO 1 § 3)." };
    if (kind === "espaceLibre") {
      return distribution === "sectors"
        ? { status: "ok", detail: "Distribution par secteurs : l’espace libre peut remplacer une voie échelle, nombre pour nombre (CO 5)." }
        : { status: "nc", detail: "Plancher bas à plus de 8 m : voie échelle exigée. L’espace libre ne la remplace qu’en distribution par secteurs (CO 1 § 3 b et CO 5)." };
    }
    return { status: "nc", detail: "Plancher bas à plus de 8 m : une voie engins ne suffit pas, la façade doit être desservie par une voie échelle (CO 1 § 3 a)." };
  };

  /* ---------- CO 4 : nombre de façades et de voies exigé ---------- */

  const co4 = (() => {
    if (!applicable || category === null) return null;
    if (category === 4) {
      return {
        facades: 1, v12: 0, v8: 0,
        text: "Une façade accessible desservie, par dérogation à CO 2 (§ 1 et 2) : soit par une voie de 6 m avec une chaussée libre de stationnement de 4 m au moins, soit par une impasse de 8 m avec une chaussée libre de stationnement de 7 m au moins. Une voie engins classique convient aussi.",
        extra: groundFloorOnly === "yes"
          ? "Établissement en rez-de-chaussée : toutes les sorties peuvent aussi donner sur un passage de 1,80 m aboutissant à ses deux extrémités à des voies engins (distance à une extrémité < 50 m si le passage est couvert et non désenfumé, < 100 m s’il est désenfumé ou à l’air libre)."
          : undefined,
      };
    }
    if (category === 2 || category === 3) {
      return { facades: 1, v12: 0, v8: 1, text: "Une façade accessible desservie par une voie de 8 m de large (CO 4 d)." };
    }
    if (effectif === undefined || effectif <= 1500) return { facades: 0, v12: 0, v8: 0, text: "Renseignez l’effectif de l’établissement : en 1ʳᵉ catégorie, le nombre de façades dépend de l’effectif." };
    if (effectif <= 2500) {
      return { facades: 2, v12: 0, v8: 2, text: "Effectif entre 1 500 et 2 500 personnes : deux façades accessibles, chacune desservie par une voie de 8 m de large (CO 4 c)." };
    }
    if (effectif <= 3500) {
      if (upperRoomsOnFacades === "no") {
        return { facades: 3, v12: 1, v8: 2, text: "Effectif entre 2 500 et 3 500 personnes, condition 2 non respectée : trois façades accessibles, desservies par une voie de 12 m et deux voies de 8 m (CO 4 b)." };
      }
      return {
        facades: 2, v12: 1, v8: 1,
        text: "Effectif entre 2 500 et 3 500 personnes : deux façades accessibles, desservies par une voie de 12 m et une voie de 8 m, si la condition 2 est respectée. Sinon, une troisième façade desservie par une voie de 8 m (CO 4 b).",
      };
    }
    if (variant3500 === "four") {
      return { facades: 4, v12: 2, v8: 2, text: "Plus de 3 500 personnes, solution à quatre façades : quatre façades accessibles réparties sur toute la périphérie, desservies par deux voies de 12 m et deux voies de 8 m (CO 4 a)." };
    }
    if (variant3500 === "three") {
      return { facades: 3, v12: 2, v8: 1, text: "Plus de 3 500 personnes : trois façades judicieusement réparties, desservies par deux voies de 12 m et une voie de 8 m, avec les conditions 1 et 2 toujours réalisées (CO 4 a)." };
    }
    return { facades: 2, v12: 2, v8: 0, text: "Plus de 3 500 personnes : deux façades opposées desservies par deux voies de 12 m, avec les conditions 1 et 2 toujours réalisées (CO 4 a)." };
  })();

  /* ---------- Contrôles ---------- */

  const checks = ((): Check[] => {
    const list: Check[] = [];
    if (!applicable) return list;

    const measure = (
      id: string, section: CoSectionId, article: string, label: string,
      value: number | undefined, ok: (value: number) => boolean, expected: string, owner?: string,
    ) => list.push({
      id, section, article, label, owner,
      status: value === undefined ? "todo" : ok(value) ? "ok" : "nc",
      detail: value === undefined ? `Valeur à renseigner. Exigence : ${expected}.` : `Valeur prévue : ${fmt(value)}. Exigence : ${expected}.`,
    });
    const ask = (id: string, section: CoSectionId, article: string, label: string, allowNa = false, owner?: string) =>
      list.push({ id, section, article, label, owner, manual: true, allowNa, status: manual[id] ?? "todo" });

    /* CO 1 */
    if (distribution !== "traditional") {
      ask("co1-distribution", "co1", "CO 1 § 2",
        `Les dispositions particulières du type d’établissement autorisent la distribution par ${distribution === "sectors" ? "secteurs" : "compartiments"}.`);
    }
    if (!dessertes.length) {
      list.push({ id: "co1-none", section: "co1", article: "CO 1 § 3", label: "Aucune desserte de façade n’est renseignée.", status: "todo", detail: "Ajoutez au moins une desserte dans la partie CO 2." });
    }

    /* CO 2 et CO 5 : chaque desserte */
    dessertes.forEach((d) => {
      const p = `d${d.id}`;
      const v = d.values;
      const allowed = allowance(d.kind);
      list.push({
        id: `${p}-allow`, owner: p,
        section: d.kind === "voie6" || d.kind === "impasse8" || d.kind === "passage" ? "co4" : "co1",
        article: d.kind === "voie6" || d.kind === "impasse8" || d.kind === "passage" ? "CO 4 e" : "CO 1 § 3",
        label: `Mode de desserte admis pour « ${d.facade || "façade sans nom"} »`,
        status: allowed.status,
        detail: allowed.detail,
      });

      if (isVoie(d.kind)) {
        const widthMin =
          d.kind === "engins" ? (d.shortSection ? 3 : 8)
            : d.kind === "echelle" ? (d.impasse ? 10 : 8)
              : d.kind === "voie6" ? 6 : 8;
        const roadwayMin =
          d.kind === "engins" ? (d.shortSection ? 3 : (v.width ?? 0) >= 12 ? 6 : 3)
            : d.kind === "echelle" ? (d.impasse ? 7 : 4)
              : d.kind === "voie6" ? 4 : 7;
        const article =
          d.kind === "engins" ? "CO 2 § 1" : d.kind === "echelle" ? "CO 2 § 2" : "CO 4 e";

        measure(`${p}-width`, "co2", article, "Largeur de la voie", v.width, (x) => x >= widthMin,
          d.kind === "engins" && d.shortSection ? "3 m minimum sur un tronçon de moins de 20 m" : `${fmt(widthMin)} m minimum`, p);
        measure(`${p}-roadway`, "co2", article,
          d.kind === "engins" ? "Largeur de la chaussée, bandes de stationnement exclues" : d.kind === "echelle" ? "Largeur libre de la chaussée" : "Largeur de la chaussée libre de stationnement",
          v.roadway, (x) => x >= roadwayMin,
          d.kind === "engins" && !d.shortSection ? `${fmt(roadwayMin)} m minimum (3 m pour une voie de 8 à 12 m, 6 m pour une voie de 12 m et plus)` : `${fmt(roadwayMin)} m minimum`, p);

        if (d.kind === "echelle") {
          measure(`${p}-length`, "co2", "CO 2 § 2", "Longueur de la section de voie échelle", v.length, (x) => x >= 10, "10 m minimum", p);
          measure(`${p}-spacing`, "co2", "CO 2 § 2", "Distance maximale entre deux points d’accès (balcons, coursives…)", v.accessSpacing, (x) => x <= 20, "20 m maximum", p);
          ask(`${p}-reach`, "co2", "CO 2 § 2", "La position de la voie par rapport à la façade permet aux échelles d’atteindre un point d’accès, d’où les sapeurs-pompiers atteignent toutes les baies de la façade.", false, p);
          ask(`${p}-link`, "co2", "CO 2 § 2", "Si la section n’est pas sur la voie publique : elle est raccordée à une voie engins.", true, p);
        }

        ask(`${p}-load`, "co2", "CO 2 § 1", "Force portante calculée pour un véhicule de 160 kN, 90 kN au plus par essieu, essieux distants de 3,60 m au minimum.", false, p);
        ask(`${p}-punch`, "co2", "CO 2 § 1", "Résistance au poinçonnement : 80 N/cm² sur une surface minimale de 0,20 m².", false, p);

        if (!d.straight) {
          measure(`${p}-radius`, "co2", "CO 2 § 1", "Rayon intérieur des virages", v.radius, (x) => x >= 11, "11 m minimum", p);
          if (v.radius !== undefined && v.radius > 0 && v.radius < 50) {
            const required = 15 / v.radius;
            measure(`${p}-widening`, "co2", "CO 2 § 1", "Surlargeur dans le virage (rayon inférieur à 50 m)", v.widening, (x) => x >= required - 0.005,
              `${fmt(required)} m minimum (S = 15 / R = 15 / ${fmt(v.radius)})`, p);
          }
        }
        measure(`${p}-height`, "co2", "CO 2 § 1", "Hauteur libre", v.clearHeight, (x) => x >= 3.5, "3,50 m minimum", p);
        if (d.kind === "echelle") {
          measure(`${p}-slope`, "co2", "CO 2 § 2", "Pente de la section de voie échelle", v.slope, (x) => x <= 10, "10 % maximum", p);
        } else {
          measure(`${p}-slope`, "co2", "CO 2 § 1", "Pente de la voie", v.slope, (x) => x < 15, "inférieure à 15 %", p);
        }
        if ((d.kind === "voie6" || d.kind === "impasse8") && high) {
          ask(`${p}-ladder`, "co1", "CO 1 § 3", "Plancher bas à plus de 8 m : la mise en station d’une échelle aérienne est possible au droit de la façade.", false, p);
        }
        ask(`${p}-sign`, "co2", "CO 2 § 4", "Panneau de signalisation visible en permanence, indiquant le tonnage limite autorisé.", false, p);
      }

      if (d.kind === "espaceLibre") {
        if (v.exitsWidth === undefined) {
          list.push({
            id: `${p}-smallest`, owner: p, section: "co2", article: "CO 2 § 3",
            label: "Plus petite dimension de l’espace libre", status: "todo",
            detail: "Renseignez aussi la largeur totale des sorties donnant sur cet espace : l’exigence est la plus grande des deux valeurs entre 8 m et cette largeur.",
          });
        } else {
          const need = Math.max(8, v.exitsWidth);
          measure(`${p}-smallest`, "co2", "CO 2 § 3", "Plus petite dimension de l’espace libre", v.smallest, (x) => x >= need,
            `${fmt(need)} m minimum (au moins la largeur totale des sorties sur cet espace, et jamais moins de 8 m)`, p);
        }
        ask(`${p}-obstacle`, "co2", "CO 2 § 3", "Aucun obstacle susceptible de s’opposer à l’écoulement régulier du public.", false, p);
        ask(`${p}-equipment`, "co2", "CO 2 § 3", "L’espace permet l’accès et la mise en œuvre facile du matériel de sauvetage et de lutte contre le feu.", false, p);
        measure(`${p}-road`, "co2", "CO 2 § 3", "Distance entre les issues sur cet espace et une voie engins", v.distanceToRoad, (x) => x < 60, "moins de 60 m", p);
        if (height === undefined) {
          list.push({ id: `${p}-access`, owner: p, section: "co2", article: "CO 2 § 3", label: "Largeur minimale de l’accès à l’espace libre", status: "todo", detail: "Renseignez d’abord la hauteur : 1,80 m si plancher bas ≤ 8 m, 3 m au-delà." });
        } else {
          measure(`${p}-access`, "co2", "CO 2 § 3", "Largeur minimale de l’accès à l’espace libre", v.accessWidth, (x) => x >= (high ? 3 : 1.8),
            high ? "3 m minimum (plancher bas à plus de 8 m)" : "1,80 m minimum (plancher bas à 8 m au plus)", p);
        }
        if (sectorsHigh) {
          ask(`${p}-co5-reach`, "co5", "CO 5", "L’espace libre permet la mise en station d’une échelle aérienne sur un ou plusieurs emplacements, pour atteindre à chaque niveau une baie accessible par secteur.", false, p);
          ask(`${p}-co5-baie`, "co5", "CO 5", "Cette baie ouvre sur un dégagement ou sur un local accessible au public.", false, p);
        }
      }

      if (d.kind === "passage") {
        measure(`${p}-width`, "co4", "CO 4 e", "Largeur du passage", v.width, (x) => x >= 1.8, "1,80 m minimum", p);
        ask(`${p}-ends`, "co4", "CO 4 e", "Le passage aboutit, à ses deux extrémités, à des voies utilisables par les engins de secours.", false, p);
        const limit = d.passageMode === "covered" ? 50 : 100;
        measure(`${p}-distance`, "co4", "CO 4 e", "Distance de tout point de l’établissement à l’une des extrémités du passage", v.passageDistance, (x) => x < limit,
          d.passageMode === "covered" ? "moins de 50 m (passage couvert et non désenfumé)" : "moins de 100 m (passage désenfumé ou à l’air libre)", p);
      }
    });

    /* CO 3 */
    ask("co3-exit", "co3", "CO 3 § 2", "Chaque façade accessible comporte au moins une sortie normale au niveau d’accès du bâtiment.");
    ask("co3-levels", "co3", "CO 3 § 2", "Des baies accessibles sont prévues à chacun des niveaux recevant du public.");
    measure("co3-baie-h", "co3", "CO 3 § 3", "Hauteur de la plus petite baie accessible", baieHeight, (x) => x >= 1.3, "1,30 m minimum");
    measure("co3-baie-w", "co3", "CO 3 § 3", "Largeur de la plus petite baie accessible", baieWidth, (x) => x >= 0.9, "0,90 m minimum");
    if (blindFacades === undefined) {
      list.push({ id: "co3-blind", section: "co3", article: "CO 3 § 3", label: "Présence de façades aveugles ou à châssis fixes parmi les façades accessibles", status: "todo", detail: "Répondez à la question de la partie CO 3." });
    }
    if (blindFacades === "yes") {
      measure("co3-blind-h", "co3", "CO 3 § 3", "Façade aveugle ou à châssis fixes : hauteur des baies accessibles", blindBaieHeight, (x) => x >= 1.8, "1,80 m minimum");
      measure("co3-blind-w", "co3", "CO 3 § 3", "Façade aveugle ou à châssis fixes : largeur des baies accessibles", blindBaieWidth, (x) => x >= 0.9, "0,90 m minimum");
      measure("co3-blind-min", "co3", "CO 3 § 3", "Plus petite distance entre deux baies successives d’un même niveau", blindSpacingMin, (x) => x >= 10, "10 m minimum (distance comprise entre 10 et 20 m)");
      measure("co3-blind-max", "co3", "CO 3 § 3", "Plus grande distance entre deux baies successives d’un même niveau", blindSpacingMax, (x) => x <= 20, "20 m maximum (distance comprise entre 10 et 20 m)");
      measure("co3-blind-v", "co3", "CO 3 § 3", "Distance en projection horizontale entre les baies d’un niveau et celles des niveaux juste au-dessus et au-dessous", blindVerticalOffset, (x) => x >= 4, "4 m minimum");
      ask("co3-blind-open", "co3", "CO 3 § 3", "Les panneaux d’obturation ou châssis peuvent s’ouvrir et restent toujours accessibles de l’extérieur et de l’intérieur.");
      ask("co3-blind-visible", "co3", "CO 3 § 3", "Les panneaux ou châssis sont aisément repérables de l’extérieur par les services de secours.");
    }

    /* CO 4 */
    if (co4) {
      const allowedItems = dessertes.filter((d) => allowance(d.kind).status === "ok");
      const facades = new Set(allowedItems.map((d) => d.facade.trim().toLowerCase() || `#${d.id}`));
      if (category === 4) {
        list.push({
          id: "co4-count", section: "co4", article: "CO 4 e",
          label: "Au moins une façade accessible desservie par un mode admis",
          status: facades.size >= 1 ? "ok" : dessertes.length ? "nc" : "todo",
          detail: `${facades.size} façade(s) desservie(s) par un mode admis, pour 1 exigée.`,
        });
      } else if (co4.facades > 0) {
        const voies = dessertes.filter((d) => (d.kind === "engins" || d.kind === "echelle") && d.values.width !== undefined);
        const n12 = voies.filter((d) => (d.values.width ?? 0) >= 12).length;
        const n8 = voies.filter((d) => (d.values.width ?? 0) >= 8).length;
        const article = category === 1 ? "CO 4 a à c" : "CO 4 d";
        list.push({
          id: "co4-facades", section: "co4", article,
          label: "Nombre de façades accessibles desservies",
          status: facades.size >= co4.facades ? "ok" : dessertes.length ? "nc" : "todo",
          detail: `${facades.size} façade(s) desservie(s) par un mode admis, pour ${co4.facades} exigée(s). Chaque façade est comptée une fois, d’après son nom.`,
        });
        if (co4.v12 > 0) {
          list.push({
            id: "co4-v12", section: "co4", article,
            label: "Voies de 12 m de large",
            status: n12 >= co4.v12 ? "ok" : voies.length ? "nc" : "todo",
            detail: `${n12} voie(s) d’au moins 12 m prévue(s), pour ${co4.v12} exigée(s).`,
          });
        }
        const needAtLeast8 = co4.v12 + co4.v8;
        list.push({
          id: "co4-v8", section: "co4", article,
          label: co4.v12 > 0 ? "Nombre total de voies d’au moins 8 m (voies de 12 m comprises)" : "Voies de 8 m de large",
          status: n8 >= needAtLeast8 ? "ok" : voies.length ? "nc" : "todo",
          detail: `${n8} voie(s) d’au moins 8 m prévue(s), pour ${needAtLeast8} exigée(s).`,
        });

        if (category === 1 && effectif !== undefined && effectif > 3500 && variant3500 !== "four") {
          if (perimeter === undefined || accessibleLength === undefined) {
            list.push({ id: "co4-c1", section: "co4", article: "CO 4 a", label: "Condition 1 : longueur des façades accessibles supérieure à la moitié du périmètre", status: "todo", detail: "Renseignez le périmètre du bâtiment et la longueur cumulée des façades accessibles." });
          } else {
            list.push({
              id: "co4-c1", section: "co4", article: "CO 4 a",
              label: "Condition 1 : longueur des façades accessibles supérieure à la moitié du périmètre",
              status: accessibleLength > perimeter / 2 ? "ok" : "nc",
              detail: `${fmt(accessibleLength)} m de façades accessibles pour un demi-périmètre de ${fmt(perimeter / 2)} m.${accessibleLength > perimeter / 2 ? "" : " Si la condition ne peut pas être respectée : quatre façades accessibles, deux voies de 12 m et deux voies de 8 m."}`,
            });
          }
        }
        if (category === 1 && effectif !== undefined && effectif > 2500 && !(effectif > 3500 && variant3500 === "four")) {
          list.push({
            id: "co4-c2", section: "co4", article: effectif > 3500 ? "CO 4 a" : "CO 4 b",
            label: "Condition 2 : tous les locaux recevant du public en étage sont sur les façades accessibles, ou n’en sont séparés que par de larges dégagements ou zones de circulation",
            status: upperRoomsOnFacades === undefined ? "todo" : upperRoomsOnFacades === "yes" ? "ok" : effectif > 3500 ? "nc" : "ok",
            detail: upperRoomsOnFacades === undefined
              ? "Répondez à la question de la partie CO 4."
              : upperRoomsOnFacades === "yes"
                ? "Condition respectée."
                : effectif > 3500
                  ? "Condition non respectée : quatre façades accessibles réparties sur toute la périphérie, deux voies de 12 m et deux voies de 8 m."
                  : "Condition non respectée : l’exigence passe automatiquement à trois façades (troisième façade desservie par une voie de 8 m).",
          });
        }
        if (category === 1 && effectif !== undefined && effectif > 3500) {
          if (variant3500 === "twoOpposite") ask("co4-opposite", "co4", "CO 4 a", "Les deux façades accessibles sont opposées.");
          if (variant3500 === "three") ask("co4-spread", "co4", "CO 4 a", "Les trois façades accessibles sont judicieusement réparties.");
          if (variant3500 === "four") ask("co4-four", "co4", "CO 4 a", "Les quatre façades accessibles sont réparties sur toute la périphérie du bâtiment.");
        }
      }
    }

    return list;
  })();

  const counts = {
    ok: checks.filter((c) => c.status === "ok").length,
    nc: checks.filter((c) => c.status === "nc").length,
    todo: checks.filter((c) => c.status === "todo").length,
  };
  const issuesBySection: Record<CoSectionId, number> = { co1: 0, co2: 0, co3: 0, co4: 0, co5: 0 };
  checks.forEach((check) => { if (check.status === "nc") issuesBySection[check.section] += 1; });
  const issuesKey = JSON.stringify(issuesBySection);
  useEffect(() => {
    onIssuesChange?.(JSON.parse(issuesKey));
  }, [issuesKey, onIssuesChange]);

  const sectionChecks = (section: CoSectionId) => checks.filter((check) => check.section === section && !check.owner);
  const ownerChecks = (owner: string) => checks.filter((check) => check.owner === owner);
  const nonConformities = checks.filter((check) => check.status === "nc");

  const autoLabel = classification?.category
    ? `Reprendre le classement : ${catLabel(classification.category)} (type ${classification.type})`
    : "Reprendre le classement (non disponible pour ce type)";

  /* ------------------------------------------------------------------ */
  /*  Rendu                                                              */
  /* ------------------------------------------------------------------ */

  return (
    <section className="erp-builder co-module">
      <header className="erp-builder-heading">
        <span>Dispositions constructives · 1ᵉʳ groupe</span>
        <h1>Desserte et façades</h1>
        <p>Articles CO 1 à CO 5 du règlement de sécurité ERP. Renseignez les données du projet : les exigences et les contrôles se mettent à jour automatiquement.</p>
      </header>

      <div className="erp-builder-layout">
        <div className="erp-builder-form">
          {/* ---------------- Données d’entrée ---------------- */}
          <section className="erp-question-card co-anchor" id="co-donnees">
            <span className="erp-step">00</span>
            <div className="erp-type-title">
              <small>Données d’entrée</small>
              <h2>Caractéristiques du bâtiment</h2>
              <p>Ces trois données suffisent à trouver les règles qui s’appliquent.</p>
            </div>
            <div className="erp-fields-grid">
              <label className="erp-mode-select">
                <span>Catégorie de l’établissement</span>
                <select value={categoryMode} onChange={(event) => setCategoryMode(event.target.value as CategoryMode)}>
                  <option value="auto">{autoLabel}</option>
                  <option value="1">1ʳᵉ catégorie (plus de 1 500 personnes)</option>
                  <option value="2">2ᵉ catégorie (701 à 1 500 personnes)</option>
                  <option value="3">3ᵉ catégorie (301 à 700 personnes)</option>
                  <option value="4">4ᵉ catégorie (300 personnes et moins, au-dessus du seuil du 1ᵉʳ groupe)</option>
                  <option value="5">5ᵉ catégorie (2ᵉ groupe)</option>
                </select>
              </label>

              {category === 1 && (
                effectifFromClassement !== undefined ? (
                  <p className="co-inline-info">Effectif repris du classement : <b>{fmt(effectifFromClassement)} personnes</b>. Il sert à appliquer les cas a), b) ou c) de l’article CO 4.</p>
                ) : (
                  <MeasureField label="Effectif total retenu pour le classement" value={manualEffectif} onChange={setManualEffectif} unit="personnes" hint="En 1ʳᵉ catégorie, le nombre de façades accessibles dépend de l’effectif (CO 4 a, b et c)." />
                )
              )}

              <MeasureField
                label="Hauteur du plancher bas du dernier niveau accessible au public"
                value={height}
                onChange={setHeight}
                unit="m"
                hint="Mesurée par rapport au sol accessible aux engins de secours. Seuil clé : 8 m."
              />

              <label className="erp-mode-select">
                <span>Conception de la distribution intérieure (CO 1 § 2)</span>
                <select value={distribution} onChange={(event) => setDistribution(event.target.value as Distribution)}>
                  <option value="traditional">Cloisonnement traditionnel</option>
                  <option value="sectors">Secteurs</option>
                  <option value="compartments">Compartiments</option>
                </select>
              </label>

              {category === 4 && (
                <YesNoRow label="L’établissement est-il entièrement en rez-de-chaussée ?" value={groundFloorOnly} onChange={setGroundFloorOnly} />
              )}
            </div>
          </section>

          {category === null && (
            <div className="co-banner warning">
              <strong>Catégorie à préciser</strong>
              <p>Le classement automatique n’est disponible que pour les types J et L. Choisissez la catégorie ci-dessus pour lancer l’analyse.</p>
            </div>
          )}
          {category === 5 && (
            <div className="co-banner">
              <strong>Articles CO non applicables</strong>
              <p>Les articles CO visent les établissements du 1ᵉʳ groupe (1ʳᵉ à 4ᵉ catégorie). Un établissement de 5ᵉ catégorie relève des dispositions des petits établissements (articles PE).</p>
            </div>
          )}

          {applicable && (
            <>
              {/* ---------------- CO 1 ---------------- */}
              <section className="erp-question-card co-anchor" id="co-1">
                <span className="erp-step">CO 1</span>
                <div className="erp-type-title">
                  <small>Arrêté du 24 septembre 2009</small>
                  <h2>Conception et desserte</h2>
                  <p>Le bâtiment doit permettre l’évacuation rapide du public, l’intervention des secours et la limitation de la propagation du feu.</p>
                </div>
                <Learn>Plus le dernier niveau ouvert au public est haut, plus les pompiers ont besoin de leur grande échelle. Au-delà de 8 m, il faut donc une voie où le camion échelle peut se mettre en station.</Learn>
                <Requirement title="Mode de desserte exigé (CO 1 § 3)">{co1Requirement}</Requirement>
                <Requirement title={`Distribution intérieure : ${DISTRIBUTION_LABELS[distribution]} (CO 1 § 2)`}>
                  {distributionNote} Il faut aussi tenir compte, si nécessaire, des articles CO 57 et CO 59.
                </Requirement>
                <CheckList checks={sectionChecks("co1")} onManual={answerManual} />
              </section>

              {/* ---------------- CO 2 ---------------- */}
              <section className="erp-question-card co-anchor" id="co-2">
                <span className="erp-step">CO 2</span>
                <div className="erp-type-title">
                  <small>Arrêté du 23 janvier 2004</small>
                  <h2>Voies engins, voies échelles et espaces libres</h2>
                  <p>Ajoutez une ligne par façade accessible et indiquez comment elle est desservie. Chaque desserte est contrôlée selon son type.</p>
                </div>
                <Learn>La voie engins est la route du camion. La voie échelle est une portion de cette route, plus large et moins pentue, où le camion échelle se gare au pied de la façade. L’espace libre est une zone piétonne dégagée devant la façade.</Learn>

                <div className="co-dessertes">
                  {dessertes.map((d, index) => {
                    const v = d.values;
                    const p = `d${d.id}`;
                    const itemChecks = ownerChecks(p);
                    const itemNc = itemChecks.filter((c) => c.status === "nc").length;
                    return (
                      <article className={`co-desserte ${itemNc ? "has-nc" : ""}`} key={d.id}>
                        <header className="co-desserte-heading">
                          <span className="co-desserte-index">{index + 1}</span>
                          <label>
                            <small>Façade desservie</small>
                            <input value={d.facade} onChange={(event) => updateDesserte(d.id, { facade: event.target.value })} placeholder="Ex. : Façade nord" />
                          </label>
                          <label>
                            <small>Mode de desserte</small>
                            <select value={d.kind} onChange={(event) => updateDesserte(d.id, { kind: event.target.value as DesserteKind })}>
                              {(Object.keys(KIND_LABELS) as DesserteKind[])
                                .filter((kind) => category === 4 || !(kind === "voie6" || kind === "impasse8" || kind === "passage") || kind === d.kind)
                                .map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}
                            </select>
                          </label>
                          <button type="button" onClick={() => removeDesserte(d.id)} aria-label={`Supprimer la desserte ${index + 1}`}>Supprimer</button>
                        </header>
                        <p className="co-desserte-help">{KIND_HELP[d.kind]}</p>

                        <div className="erp-fields-grid">
                          {isVoie(d.kind) && (
                            <>
                              <MeasureField label="Largeur de la voie" value={v.width} onChange={(x) => updateMeasure(d.id, "width", x)} unit="m" />
                              <MeasureField
                                label={d.kind === "engins" ? "Chaussée hors bandes de stationnement" : d.kind === "echelle" ? "Largeur libre de la chaussée" : "Chaussée libre de stationnement"}
                                value={v.roadway}
                                onChange={(x) => updateMeasure(d.id, "roadway", x)}
                                unit="m"
                              />
                              {d.kind === "echelle" && (
                                <>
                                  <MeasureField label="Longueur de la section" value={v.length} onChange={(x) => updateMeasure(d.id, "length", x)} unit="m" />
                                  <MeasureField label="Distance maximale entre deux points d’accès" value={v.accessSpacing} onChange={(x) => updateMeasure(d.id, "accessSpacing", x)} unit="m" hint="Points d’accès : balcons, coursives, baies…" />
                                </>
                              )}
                              {!d.straight && (
                                <MeasureField label="Rayon intérieur du virage le plus serré" value={v.radius} onChange={(x) => updateMeasure(d.id, "radius", x)} unit="m" />
                              )}
                              {!d.straight && v.radius !== undefined && v.radius > 0 && v.radius < 50 && (
                                <MeasureField label="Surlargeur prévue dans ce virage" value={v.widening} onChange={(x) => updateMeasure(d.id, "widening", x)} unit="m" hint={`Exigée : S = 15 / R = ${fmt(15 / v.radius)} m.`} />
                              )}
                              <MeasureField label="Hauteur libre" value={v.clearHeight} onChange={(x) => updateMeasure(d.id, "clearHeight", x)} unit="m" hint="Sous porche, passerelle, auvent…" />
                              <MeasureField label="Pente maximale" value={v.slope} onChange={(x) => updateMeasure(d.id, "slope", x)} unit="%" />
                              <div className="co-toggles">
                                <Toggle label="Voie rectiligne, sans virage" checked={d.straight} onChange={(checked) => updateDesserte(d.id, { straight: checked })} />
                                {d.kind === "engins" && (
                                  <Toggle label="Tronçon de moins de 20 m (chaussée réduite à 3 m, accotements supprimés)" checked={d.shortSection} onChange={(checked) => updateDesserte(d.id, { shortSection: checked })} />
                                )}
                                {d.kind === "echelle" && (
                                  <Toggle label="Section en impasse (largeur 10 m, chaussée libre de 7 m)" checked={d.impasse} onChange={(checked) => updateDesserte(d.id, { impasse: checked })} />
                                )}
                              </div>
                            </>
                          )}

                          {d.kind === "espaceLibre" && (
                            <>
                              <MeasureField label="Plus petite dimension de l’espace" value={v.smallest} onChange={(x) => updateMeasure(d.id, "smallest", x)} unit="m" />
                              <MeasureField label="Largeur totale des sorties sur cet espace" value={v.exitsWidth} onChange={(x) => updateMeasure(d.id, "exitsWidth", x)} unit="m" />
                              <MeasureField label="Distance des issues à une voie engins" value={v.distanceToRoad} onChange={(x) => updateMeasure(d.id, "distanceToRoad", x)} unit="m" />
                              <MeasureField label="Largeur minimale de l’accès à l’espace" value={v.accessWidth} onChange={(x) => updateMeasure(d.id, "accessWidth", x)} unit="m" hint="Depuis la voie engins." />
                            </>
                          )}

                          {d.kind === "passage" && (
                            <>
                              <MeasureField label="Largeur du passage" value={v.width} onChange={(x) => updateMeasure(d.id, "width", x)} unit="m" />
                              <label className="erp-mode-select">
                                <span>Nature du passage</span>
                                <select value={d.passageMode} onChange={(event) => updateDesserte(d.id, { passageMode: event.target.value as Desserte["passageMode"] })}>
                                  <option value="covered">Couvert et non désenfumé (limite 50 m)</option>
                                  <option value="open">Désenfumé ou à l’air libre (limite 100 m)</option>
                                </select>
                              </label>
                              <MeasureField label="Distance de tout point de l’établissement à une extrémité" value={v.passageDistance} onChange={(x) => updateMeasure(d.id, "passageDistance", x)} unit="m" />
                            </>
                          )}
                        </div>

                        <CheckList checks={itemChecks} onManual={answerManual} />
                      </article>
                    );
                  })}
                </div>
                <button type="button" className="co-add" onClick={addDesserte}>+ Ajouter une façade desservie</button>
                <p className="co-note">CO 2 § 4 : la permanence des conditions imposées aux voies, sections de voies et espaces libres doit être assurée (pas de stationnement, pas d’obstacle ajouté par la suite).</p>
              </section>

              {/* ---------------- CO 3 ---------------- */}
              <section className="erp-question-card co-anchor" id="co-3">
                <span className="erp-step">CO 3</span>
                <div className="erp-type-title">
                  <small>Arrêté du 12 juin 1995</small>
                  <h2>Façades et baies accessibles</h2>
                  <p>Une façade accessible permet aux secours d’intervenir à tous les niveaux recevant du public.</p>
                </div>
                <Learn>La baie accessible, c’est la « porte d’entrée » des pompiers par l’extérieur : une fenêtre qui s’ouvre, assez grande pour passer avec le matériel (1,30 m × 0,90 m au minimum).</Learn>
                <div className="erp-fields-grid">
                  <MeasureField label="Hauteur de la plus petite baie accessible" value={baieHeight} onChange={setBaieHeight} unit="m" />
                  <MeasureField label="Largeur de la plus petite baie accessible" value={baieWidth} onChange={setBaieWidth} unit="m" />
                  <YesNoRow label="Des façades aveugles ou à châssis fixes font-elles partie des façades accessibles exigées ?" value={blindFacades} onChange={setBlindFacades} />
                  {blindFacades === "yes" && (
                    <>
                      <MeasureField label="Hauteur des baies accessibles créées" value={blindBaieHeight} onChange={setBlindBaieHeight} unit="m" />
                      <MeasureField label="Largeur des baies accessibles créées" value={blindBaieWidth} onChange={setBlindBaieWidth} unit="m" />
                      <MeasureField label="Plus petite distance entre deux baies d’un même niveau" value={blindSpacingMin} onChange={setBlindSpacingMin} unit="m" />
                      <MeasureField label="Plus grande distance entre deux baies d’un même niveau" value={blindSpacingMax} onChange={setBlindSpacingMax} unit="m" />
                      <MeasureField label="Décalage horizontal minimal avec les baies des niveaux voisins" value={blindVerticalOffset} onChange={setBlindVerticalOffset} unit="m" hint="Mesuré en projection horizontale, avec le niveau juste au-dessus et juste au-dessous." />
                    </>
                  )}
                </div>
                <CheckList checks={sectionChecks("co3")} onManual={answerManual} />
              </section>

              {/* ---------------- CO 4 ---------------- */}
              <section className="erp-question-card co-anchor" id="co-4">
                <span className="erp-step">CO 4</span>
                <div className="erp-type-title">
                  <small>{category ? catLabel(category) : ""}</small>
                  <h2>Nombre de façades accessibles</h2>
                  <p>Le nombre minimal de façades accessibles et de voies dépend de la catégorie et, en 1ʳᵉ catégorie, de l’effectif.</p>
                </div>
                <Learn>Plus l’établissement reçoit de monde, plus les secours doivent pouvoir l’attaquer par plusieurs côtés. Le contrôle compte les façades nommées dans la partie CO 2 et la largeur des voies saisies.</Learn>

                {category === 1 && effectif !== undefined && effectif > 3500 && (
                  <label className="erp-mode-select">
                    <span>Solution retenue par le concepteur (CO 4 a)</span>
                    <select value={variant3500} onChange={(event) => setVariant3500(event.target.value as Variant3500)}>
                      <option value="twoOpposite">Deux façades opposées, deux voies de 12 m</option>
                      <option value="three">Trois façades réparties, deux voies de 12 m et une voie de 8 m</option>
                      <option value="four">Quatre façades, deux voies de 12 m et deux voies de 8 m</option>
                    </select>
                  </label>
                )}

                {co4 && <Requirement title="Exigence de l’article CO 4" tone={co4.facades === 0 ? "warning" : "neutral"}>{co4.text}{co4.extra && <><br /><br />{co4.extra}</>}</Requirement>}

                {category === 1 && effectif !== undefined && effectif > 2500 && !(effectif > 3500 && variant3500 === "four") && (
                  <div className="erp-fields-grid">
                    {effectif > 3500 && (
                      <>
                        <MeasureField label="Périmètre du bâtiment" value={perimeter} onChange={setPerimeter} unit="m" />
                        <MeasureField label="Longueur cumulée des façades accessibles" value={accessibleLength} onChange={setAccessibleLength} unit="m" hint="Condition 1 : plus de la moitié du périmètre." />
                      </>
                    )}
                    <YesNoRow
                      label="Condition 2 : les locaux du public en étage sont-ils tous sur les façades accessibles, ou séparés d’elles seulement par de larges dégagements ?"
                      value={upperRoomsOnFacades}
                      onChange={setUpperRoomsOnFacades}
                    />
                  </div>
                )}
                <CheckList checks={sectionChecks("co4")} onManual={answerManual} />
              </section>

              {/* ---------------- CO 5 ---------------- */}
              <section className="erp-question-card co-anchor" id="co-5">
                <span className="erp-step">CO 5</span>
                <div className="erp-type-title">
                  <small>Distribution par secteurs</small>
                  <h2>Espaces libres et secteurs</h2>
                  <p>Remplacement des voies échelles par des espaces libres, en application de CO 1 § 3 b.</p>
                </div>
                <Learn>Un secteur est une grande zone du bâtiment isolée des autres (CO 24 § 2). Dans ce cas, le règlement accepte qu’un espace libre remplace une voie échelle, à condition qu’un camion échelle puisse quand même s’y installer pour atteindre une baie de chaque secteur, à chaque niveau.</Learn>
                {sectorsHigh ? (
                  <>
                    <Requirement title="Article applicable">
                      Plancher bas du dernier niveau à plus de 8 m et distribution par secteurs : les voies échelles peuvent être remplacées, nombre pour nombre, par des espaces libres. Chaque espace libre doit permettre la mise en station d’une échelle aérienne pour atteindre, à chaque niveau, une baie accessible par secteur. Cette baie ouvre sur un dégagement ou sur un local accessible au public.
                    </Requirement>
                    {!dessertes.some((d) => d.kind === "espaceLibre") && (
                      <p className="co-note">Aucun espace libre n’est déclaré dans la partie CO 2 : les façades sont desservies par des voies échelles, l’article CO 5 n’est donc pas mis en œuvre.</p>
                    )}
                    {dessertes.filter((d) => d.kind === "espaceLibre").map((d) => (
                      <div className="co-sub" key={d.id}>
                        <strong>{d.facade || "Façade sans nom"}</strong>
                        <CheckList checks={ownerChecks(`d${d.id}`).filter((c) => c.section === "co5")} onManual={answerManual} />
                      </div>
                    ))}
                  </>
                ) : (
                  <div className="co-banner">
                    <strong>Non applicable au projet</strong>
                    <p>L’article CO 5 ne vise que les bâtiments distribués par secteurs dont le plancher bas du dernier niveau accessible au public est à plus de 8 m.</p>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* ---------------- Synthèse ---------------- */}
        <aside className="erp-calculation co-summary">
          <small>CO 1 à CO 5 · Synthèse automatique</small>
          <h2>Non-conformités</h2>
          <strong>{applicable ? counts.nc : "—"}</strong>
          <span>{applicable ? `${counts.ok} conforme(s) · ${counts.todo} à vérifier` : "Analyse en attente"}</span>

          <div className="erp-calculation-rows">
            <div><span>Catégorie</span><b>{category ? catLabel(category) : "À préciser"}</b></div>
            {category === 1 && <div><span>Effectif</span><b>{effectif !== undefined ? `${fmt(effectif)} pers.` : "—"}</b></div>}
            <div><span>Plancher bas du dernier niveau</span><b>{height !== undefined ? `${fmt(height)} m` : "—"}</b></div>
            <div><span>Distribution intérieure</span><b>{DISTRIBUTION_LABELS[distribution]}</b></div>
            {co4 && co4.facades > 0 && <div><span>Façades accessibles exigées</span><b>{co4.facades}</b></div>}
          </div>

          {applicable && (
            <div className="co-summary-list">
              {nonConformities.length ? (
                nonConformities.map((check) => (
                  <a key={check.id} href={`#${CO_ARTICLES.find((a) => a.id === check.section)?.anchor ?? "co-1"}`}>
                    <small>{check.article}{check.owner ? ` · ${dessertes.find((d) => `d${d.id}` === check.owner)?.facade ?? ""}` : ""}</small>
                    <span>{check.label}</span>
                  </a>
                ))
              ) : (
                <p>{counts.todo ? "Aucune non-conformité relevée pour l’instant. Complétez les points « À vérifier »." : "Aucune non-conformité relevée."}</p>
              )}
            </div>
          )}

          <p className="erp-rounding-note">Les points « À vérifier » demandent une donnée chiffrée ou votre avis de contrôleur (boutons Conforme / Non conforme).</p>
        </aside>
      </div>
    </section>
  );
}
