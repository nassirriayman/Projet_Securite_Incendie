import { useEffect, type ReactNode } from "react";
import type { ErpClassification } from "./ErpWorkspace";
import { usePersistentState } from "./persist";

/* ------------------------------------------------------------------ */
/*  GN 2 : groupement d’exploitations non isolées entre elles          */
/* ------------------------------------------------------------------ */

type GroupRow = {
  id: number;
  type: string;
  variant: string;
  publicCount: number;
  basement: number;
  floors: number;
  staff: number;
  residents: number;
};
type Thresholds = { basement?: number; floors?: number; total: number; residents?: number };

const TYPE_OPTIONS: Array<{ code: string; label: string }> = [
  { code: "J", label: "Accueil de personnes âgées ou handicapées" },
  { code: "L", label: "Salles d’audition, réunion, spectacle" },
  { code: "M", label: "Magasins de vente" },
  { code: "N", label: "Restaurants, débits de boissons" },
  { code: "O", label: "Hôtels, pensions de famille" },
  { code: "P", label: "Salles de danse, salles de jeux" },
  { code: "R", label: "Enseignement, formation" },
  { code: "S", label: "Bibliothèques, documentation" },
  { code: "T", label: "Salles d’expositions" },
  { code: "U", label: "Établissements de soins" },
  { code: "V", label: "Établissements de culte" },
  { code: "W", label: "Administrations, banques, bureaux" },
  { code: "X", label: "Établissements sportifs couverts" },
  { code: "Y", label: "Musées" },
];

const VARIANTS: Record<string, Array<{ value: string; label: string }>> = {
  J: [{ value: "elderly", label: "Personnes âgées" }, { value: "disabled", label: "Personnes handicapées" }],
  L: [{ value: "general", label: "Réunion, conférence, salle polyvalente…" }, { value: "show", label: "Spectacle, projection, cabaret" }],
  R: [
    { value: "other", label: "Enseignement, formation" },
    { value: "early", label: "Maternelle, crèche, jardin d’enfants" },
    { value: "earlyUpper", label: "Maternelle, crèche… sur un seul niveau, en étage" },
    { value: "sleeping", label: "Avec locaux à sommeil" },
  ],
  U: [{ value: "without", label: "Sans hébergement" }, { value: "with", label: "Avec hébergement" }],
};

/** Seuils du 1er groupe de chaque type (PE 2 § 2). */
function thresholdsFor(type: string, variant: string): Thresholds {
  switch (type) {
    case "J": return { total: 100, residents: variant === "disabled" ? 20 : 25 };
    case "L": return variant === "show" ? { basement: 20, total: 50 } : { basement: 100, total: 200 };
    case "M": return { basement: 100, floors: 100, total: 200 };
    case "N": return { basement: 100, floors: 200, total: 200 };
    case "O": return { total: 100 };
    case "P": return { basement: 20, floors: 100, total: 120 };
    case "R":
      if (variant === "early") return { floors: 1, total: 100 };
      if (variant === "earlyUpper") return { floors: 20, total: 100 };
      if (variant === "sleeping") return { total: 30 };
      return { basement: 100, floors: 100, total: 200 };
    case "U": return { total: variant === "with" ? 20 : 100 };
    case "V": return { basement: 100, floors: 200, total: 300 };
    default: return { basement: 100, floors: 100, total: 200 };
  }
}

/** GN 2 § 2 : seuils communs quand les exploitations sont de types différents. */
const GN2_THRESHOLDS: Thresholds = { basement: 50, floors: 100, total: 200 };

const reachedThresholds = (t: Thresholds, values: { publicCount: number; basement: number; floors: number; residents: number }) => {
  const reached: string[] = [];
  if (values.publicCount >= t.total) reached.push(`${t.total} personnes au total`);
  if (t.basement !== undefined && values.basement >= t.basement) reached.push(`${t.basement} en sous-sol`);
  if (t.floors !== undefined && values.floors >= t.floors) reached.push(`${t.floors} en étages`);
  if (t.residents !== undefined && values.residents >= t.residents) reached.push(`${t.residents} résidents`);
  return reached;
};
const categoryFromTotal = (total: number): 1 | 2 | 3 | 4 => (total > 1500 ? 1 : total >= 701 ? 2 : total >= 301 ? 3 : 4);
const categoryText = (category: number) => (category === 1 ? "1ʳᵉ catégorie" : `${category}ᵉ catégorie`);
const thresholdText = (t: Thresholds) => [
  t.residents !== undefined ? `${t.residents} résidents` : "",
  t.basement !== undefined ? `${t.basement} en sous-sol` : "",
  t.floors !== undefined ? `${t.floors} en étages` : "",
  `${t.total} au total`,
].filter(Boolean).join(", ");

const newRow = (id: number, type = "M"): GroupRow => ({
  id, type, variant: VARIANTS[type]?.[0].value ?? "", publicCount: 0, basement: 0, floors: 0, staff: 0, residents: 0,
});

function Field({ label, value, onChange, hint }: { label: string; value: number; onChange: (value: number) => void; hint?: string }) {
  return (
    <label className="erp-number-field">
      <span>{label}</span>
      <div>
        <input type="number" min="0" step="1" value={value || ""} placeholder="0"
          onChange={(event) => onChange(Math.max(0, Math.floor(Number(event.target.value) || 0)))} />
        <small>personnes</small>
      </div>
      {hint && <em>{hint}</em>}
    </label>
  );
}

/** Renvoie les cartes du formulaire et le panneau de résultat du groupement. */
export function useGroupement(active: boolean, onClassification?: (classification: ErpClassification) => void): { form: ReactNode; aside: ReactNode } {
  const [rows, setRows] = usePersistentState<GroupRow[]>("groupement.rows", [newRow(1, "M"), newRow(2, "N")], (stored) =>
    stored.every((row) => !!row && TYPE_OPTIONS.some((option) => option.code === row.type) && typeof row.variant === "string"
      && [row.id, row.publicCount, row.basement, row.floors, row.staff, row.residents].every((item) => typeof item === "number" && Number.isFinite(item))));
  const [isolated, setIsolated] = usePersistentState<"yes" | "no" | "">("groupement.isolated", "");

  const update = (id: number, changes: Partial<GroupRow>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  const add = () => setRows((current) => [...current, newRow(Math.max(0, ...current.map((row) => row.id)) + 1)]);
  const remove = (id: number) => setRows((current) => current.filter((row) => row.id !== id));

  /* Chaque exploitation seule */
  const alone = rows.map((row) => {
    const t = thresholdsFor(row.type, row.variant);
    // Seuils du 1er groupe : public seul. Le personnel ne sert qu’à la catégorie (1er groupe).
    const reached = reachedThresholds(t, row);
    const invalid = row.basement + row.floors > row.publicCount;
    const category = row.publicCount <= 0 || invalid ? null : reached.length ? categoryFromTotal(row.publicCount + row.staff) : 5;
    return { row, t, reached, invalid, category };
  });

  /* Le groupement */
  const sum = (key: keyof GroupRow) => rows.reduce((total, row) => total + (row[key] as number), 0);
  const publicTotal = sum("publicCount");
  const staffTotal = sum("staff");
  const totals = { publicCount: publicTotal, basement: sum("basement"), floors: sum("floors"), residents: sum("residents") };
  const sameType = rows.length > 0 && new Set(rows.map((row) => row.type)).size === 1;
  // Même type mais précisions différentes (ex. L réunion + L spectacle) : on retient le seuil le plus bas de chaque colonne.
  const minOf = (values: Array<number | undefined>) => {
    const defined = values.filter((v): v is number => v !== undefined);
    return defined.length ? Math.min(...defined) : undefined;
  };
  const groupThresholds: Thresholds = sameType
    ? (() => {
      const all = rows.map((row) => thresholdsFor(row.type, row.variant));
      return {
        total: Math.min(...all.map((t) => t.total)),
        basement: minOf(all.map((t) => t.basement)),
        floors: minOf(all.map((t) => t.floors)),
        residents: minOf(all.map((t) => t.residents)),
      };
    })()
    : GN2_THRESHOLDS;
  const groupReached = reachedThresholds(groupThresholds, totals);
  const forcedByRow = alone.filter((item) => item.category !== null && item.category <= 4);
  const anyInvalid = alone.some((item) => item.invalid);
  const firstGroup = groupReached.length > 0 || forcedByRow.length > 0;
  const groupCategory = rows.length < 2 || publicTotal <= 0 || anyInvalid || isolated === "yes"
    ? null
    : firstGroup ? categoryFromTotal(publicTotal + staffTotal) : 5;
  const typesLabel = [...new Set(rows.map((row) => row.type))].join(" + ");

  const reason = (() => {
    if (isolated === "yes") return "Exploitations isolées entre elles : le GN 2 ne s’applique pas, chacune est classée séparément.";
    if (rows.length < 2) return "Ajoutez au moins deux exploitations.";
    if (anyInvalid) return "Pour une exploitation, l’effectif en sous-sol et en étages dépasse son effectif total.";
    if (publicTotal <= 0) return "Renseignez l’effectif de chaque exploitation.";
    const parts: string[] = [];
    parts.push(sameType
      ? `Exploitations du même type : seuils du type ${rows[0].type} (${thresholdText(groupThresholds)}).`
      : `Types différents : seuils du GN 2 (${thresholdText(GN2_THRESHOLDS)}).`);
    if (groupReached.length) parts.push(`Seuil atteint par le groupement : ${groupReached.join(" et ")}.`);
    if (forcedByRow.length) parts.push(`Au moins 4ᵉ catégorie, car ${forcedByRow.map((item) => `l’exploitation ${item.row.type}`).join(" et ")} y est déjà classée seule.`);
    if (!firstGroup) parts.push("Aucun seuil atteint : 5ᵉ catégorie.");
    else parts.push(`Catégorie calculée sur l’effectif total : ${publicTotal + staffTotal} personnes, personnel compris.`);
    return parts.join(" ");
  })();

  const classificationKey = JSON.stringify({ type: typesLabel, category: groupCategory, total: publicTotal + staffTotal,
    alerts: [
      isolated === "yes" && "Exploitations isolées entre elles : le GN 2 ne s’applique pas, chacune doit être classée et analysée séparément.",
      anyInvalid && "Pour une exploitation du groupement, l’effectif en sous-sol et en étages dépasse son effectif total.",
      ...rows.map((row) => row.type === "R" && (row.variant === "early" || row.variant === "earlyUpper") && row.basement > 0
        && `${row.basement} personnes en sous-sol : les écoles maternelles, crèches, haltes-garderies et jardins d’enfants y sont interdits (PE 2 § 2).`),
    ].filter(Boolean),
  });
  useEffect(() => {
    if (!active) return;
    const value = JSON.parse(classificationKey) as ErpClassification;
    onClassification?.(value);
  }, [active, classificationKey, onClassification]);

  const form = (
    <section className="erp-question-card">
      <span className="erp-step">02</span>
      <div className="erp-type-title">
        <small>GN 2 · Groupement d’exploitations</small>
        <h2>Exploitations du groupement</h2>
        <p>Pour chaque exploitation, indiquez son type et son effectif. Si besoin, calculez d’abord l’effectif de chacune en mode « un seul type ».</p>
      </div>

      <div className="erp-choice-row">
        <span>Les exploitations sont-elles isolées entre elles dans les conditions du règlement ?</span>
        <button type="button" className={isolated === "yes" ? "active" : ""} onClick={() => setIsolated(isolated === "yes" ? "" : "yes")}>Oui</button>
        <button type="button" className={isolated === "no" ? "active" : ""} onClick={() => setIsolated(isolated === "no" ? "" : "no")}>Non</button>
      </div>
      {isolated === "yes" && (
        <p className="erp-inline-note">Le GN 2 ne vise que les exploitations <b>non isolées</b> entre elles. Ici, chaque exploitation est classée séparément : utilisez le mode « un seul type » pour chacune.</p>
      )}

      {isolated !== "yes" && (
        <div className="gn-rows">
          {alone.map(({ row, t, category, invalid }, index) => (
            <article className="gn-row" key={row.id}>
              <div className="gn-row-head">
                <span className="gn-index">{index + 1}</span>
                <label className="erp-mode-select">
                  <span>Type de l’exploitation</span>
                  <select value={row.type} onChange={(event) => update(row.id, { type: event.target.value, variant: VARIANTS[event.target.value]?.[0].value ?? "" })}>
                    {TYPE_OPTIONS.map((option) => <option key={option.code} value={option.code}>{option.code} — {option.label}</option>)}
                  </select>
                </label>
                {VARIANTS[row.type] && (
                  <label className="erp-mode-select">
                    <span>Précision</span>
                    <select value={row.variant} onChange={(event) => update(row.id, { variant: event.target.value })}>
                      {VARIANTS[row.type].map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </label>
                )}
                <button type="button" className="gn-remove" onClick={() => remove(row.id)} aria-label={`Supprimer l’exploitation ${index + 1}`}>Supprimer</button>
              </div>
              <div className="erp-fields-grid">
                <Field label="Effectif du public" value={row.publicCount} onChange={(v) => update(row.id, { publicCount: v })} />
                {row.type === "J" && <Field label="Dont résidents" value={row.residents} onChange={(v) => update(row.id, { residents: v })} />}
                <Field label="Dont public en sous-sol" value={row.basement} onChange={(v) => update(row.id, { basement: v })} />
                <Field label="Dont public en étages" value={row.floors} onChange={(v) => update(row.id, { floors: v })} />
                <Field label="Personnel (pour la catégorie)" value={row.staff} onChange={(v) => update(row.id, { staff: v })} hint="Ne compte pas pour les seuils : ajouté seulement si l’établissement est au 1er groupe." />
              </div>
              <p className={`gn-row-result ${invalid ? "nc" : ""}`}>
                {invalid
                  ? "Sous-sol + étages dépassent l’effectif du public : à corriger."
                  : category === null
                    ? `Seuils du type ${row.type} : ${thresholdText(t)}.`
                    : `Seule, cette exploitation serait en ${categoryText(category)} (seuils du type ${row.type} : ${thresholdText(t)}).`}
              </p>
            </article>
          ))}
          <button type="button" className="gn-add" onClick={add}>+ Ajouter une exploitation</button>
        </div>
      )}
      <p className="erp-inline-note">GN 2 § 3 : en plus des dispositions générales, chaque exploitation applique les dispositions particulières de son propre type, avec la catégorie du groupement.</p>
    </section>
  );

  const aside = (
    <aside className="erp-calculation">
      <small>GN 2 · Résultat automatique</small>
      <h2>Effectif du groupement</h2>
      <strong>{publicTotal}</strong>
      <span>personnes (public)</span>
      <div className="erp-calculation-rows">
        {alone.map(({ row, category }) => (
          <div key={row.id}>
            <span>Exploitation {row.type} · {row.publicCount} pers.</span>
            <b>{category === null ? "—" : categoryText(category)}</b>
          </div>
        ))}
        {staffTotal > 0 && <div><span>Personnel</span><b>{staffTotal}</b></div>}
      </div>
      <div className="erp-calculation-rows" aria-live="polite">
        <div>
          <span>Classement du groupement</span>
          <b>{groupCategory === null ? "—" : categoryText(groupCategory)}</b>
        </div>
        <p>{reason}</p>
      </div>
    </aside>
  );

  return { form, aside };
}
