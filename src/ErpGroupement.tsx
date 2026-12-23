import { useEffect, type ReactNode } from "react";
import type { ErpClassification } from "./ErpWorkspace";
import {
  ERP_TYPES, LevelFields, TypeFields, categoryFromTotal, categoryText, computeType, isTypeForm, newTypeForm, reachedThresholds, thresholdText,
  type ErpType, type Thresholds, type TypeForm,
} from "./ErpTypeForm";
import { ERP_STORAGE_PREFIX, usePersistentState } from "./persist";

/* ------------------------------------------------------------------ */
/*  GN 2 : groupement d’exploitations non isolées entre elles          */
/*  Chaque exploitation répond aux questions de son propre type.       */
/* ------------------------------------------------------------------ */

type Exploitation = { id: number; form: TypeForm };

/** GN 2 § 2 : seuils communs quand les exploitations sont de types différents. */
const GN2_THRESHOLDS: Thresholds = { basement: 50, floors: 100, total: 200 };

/**
 * Reprend un groupement saisi avec l’ancienne version (un seul chiffre par exploitation).
 * L’effectif n’est repris que pour les types où il se déclare ; ailleurs, il doit être calculé.
 */
function legacyExploitations(): Exploitation[] {
  const fallback = [{ id: 1, form: newTypeForm("M") }, { id: 2, form: newTypeForm("N") }];
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(`${ERP_STORAGE_PREFIX}groupement.rows`) ?? "null");
    if (!Array.isArray(raw) || !raw.length) return fallback;
    const rows = raw.map((row: Record<string, unknown>, index): Exploitation => {
      const count = (key: string) => (typeof row[key] === "number" ? Math.max(0, row[key]) : 0);
      const form = newTypeForm(row.type as ErpType);
      const { type } = form;
      const people = count("publicCount");
      const declared: Partial<Record<ErpType, string>> = { O: "oCapacity", R: "rDeclared", S: "sDeclared", W: "wDeclared", X: "xDeclared" };
      const field = declared[type];
      form.values = { [`g${type}Basement`]: count("basement"), [`g${type}Floors`]: count("floors"), [`g${type}Staff`]: count("staff") };
      if (field) form.values[field] = people;
      if (type === "J") {
        form.jSubtype = row.variant === "disabled" ? "disabled" : "elderly";
        const residents = count("residents");
        Object.assign(form.values, { jResidents: residents, jStaff: count("staff"), jExternal: Math.max(0, people - residents - Math.ceil(residents / 3)) });
      }
      if (type === "L") {
        form.lActivity = row.variant === "show" ? "c" : "a";
        form.lBasement = count("basement");
        form.values.lStaff = count("staff");
      }
      if (type === "R") {
        form.rSubtype = row.variant === "sleeping" ? "sleeping" : row.variant === "early" || row.variant === "earlyUpper" ? "early" : "other";
        form.rSingleUpper = row.variant === "earlyUpper";
      }
      return { id: index + 1, form };
    });
    return rows.every((row) => isTypeForm(row.form)) ? rows : fallback;
  } catch {
    return fallback;
  }
}

/** Renvoie les cartes du formulaire et le panneau de résultat du groupement. */
export function useGroupement(active: boolean, onClassification?: (classification: ErpClassification) => void): { form: ReactNode; aside: ReactNode } {
  const [rows, setRows] = usePersistentState<Exploitation[]>("groupement.exploitations", legacyExploitations(), (stored) =>
    stored.every((row) => !!row && typeof row.id === "number" && isTypeForm(row.form)));
  const [isolated, setIsolated] = usePersistentState<"yes" | "no" | "">("groupement.isolated", "");

  const update = (id: number, change: (form: TypeForm) => TypeForm) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, form: change(row.form) } : row)));
  const add = () => setRows((current) => [...current, { id: Math.max(0, ...current.map((row) => row.id)) + 1, form: newTypeForm("M") }]);
  const remove = (id: number) => setRows((current) => current.filter((row) => row.id !== id));

  const sameType = rows.length > 0 && new Set(rows.map((row) => row.form.type)).size === 1;

  /* Chaque exploitation seule */
  const alone = rows.map((row, index) => {
    const result = computeType(row.form);
    // Types différents : la répartition par niveau compte pour le GN 2, même si le type seul n’a pas ce seuil.
    const groupLevelsInvalid = !sameType && !result.levelsInvalid && result.levels.basement + result.levels.floors > result.publicCount;
    return { ...result, id: row.id, form: row.form, name: `Exploitation ${index + 1} (type ${row.form.type})`, groupLevelsInvalid, invalid: result.levelsInvalid || groupLevelsInvalid };
  });

  /* Le groupement */
  const sum = (pick: (item: (typeof alone)[number]) => number) => alone.reduce((total, item) => total + pick(item), 0);
  const publicTotal = sum((item) => item.publicCount);
  const staffTotal = sum((item) => item.staff);
  const totals = { publicCount: publicTotal, basement: sum((item) => item.levels.basement), floors: sum((item) => item.levels.floors), residents: sum((item) => item.residents) };
  // Même type mais précisions différentes (ex. L réunion + L spectacle) : on retient le seuil le plus bas de chaque colonne.
  const lowest = (pick: (t: Thresholds) => number | undefined) => {
    const defined = alone.map((item) => pick(item.thresholds)).filter((value): value is number => value !== undefined);
    return defined.length ? Math.min(...defined) : undefined;
  };
  const groupThresholds: Thresholds = sameType
    ? { total: lowest((t) => t.total) ?? GN2_THRESHOLDS.total, basement: lowest((t) => t.basement), floors: lowest((t) => t.floors), residents: lowest((t) => t.residents) }
    : GN2_THRESHOLDS;
  const groupReached = reachedThresholds(groupThresholds, totals);
  const forcedByRow = alone.filter((item) => item.category !== null && item.category <= 4);
  const anyInvalid = alone.some((item) => item.invalid);
  const firstGroup = groupReached.length > 0 || forcedByRow.length > 0;
  const groupCategory = rows.length < 2 || publicTotal <= 0 || anyInvalid || isolated === "yes"
    ? null
    : firstGroup ? categoryFromTotal(publicTotal + staffTotal) : 5;
  const typesLabel = [...new Set(rows.map((row) => row.form.type))].join(" + ");

  const reason = (() => {
    if (isolated === "yes") return "Exploitations isolées entre elles : le GN 2 ne s’applique pas, chacune est classée séparément.";
    if (rows.length < 2) return "Ajoutez au moins deux exploitations.";
    if (anyInvalid) return "Pour une exploitation, l’effectif en sous-sol et en étages dépasse son effectif total.";
    if (publicTotal <= 0) return "Répondez aux questions de chaque exploitation.";
    const parts: string[] = [];
    parts.push(sameType
      ? `Exploitations du même type : seuils du type ${rows[0].form.type} (${thresholdText(groupThresholds)}).`
      : `Types différents : seuils du GN 2 (${thresholdText(GN2_THRESHOLDS)}).`);
    if (groupReached.length) parts.push(`Seuil atteint par le groupement : ${groupReached.join(" et ")}.`);
    if (forcedByRow.length) parts.push(`Au moins 4ᵉ catégorie, car ${forcedByRow.map((item) => `l’exploitation ${item.form.type}`).join(" et ")} y est déjà classée seule.`);
    if (!firstGroup) parts.push("Aucun seuil atteint : 5ᵉ catégorie.");
    else parts.push(`Catégorie calculée sur l’effectif total : ${publicTotal + staffTotal} personnes, personnel compris.`);
    return parts.join(" ");
  })();

  const classificationKey = JSON.stringify({
    type: typesLabel,
    category: groupCategory,
    total: publicTotal + staffTotal,
    alerts: [
      isolated === "yes" && "Exploitations isolées entre elles : le GN 2 ne s’applique pas, chacune doit être classée et analysée séparément.",
      ...(isolated === "yes" ? [] : alone.flatMap((item) => [
        publicTotal > 0 && item.publicCount <= 0 && `${item.name} : effectif à renseigner, sinon la catégorie du groupement est sous-estimée.`,
        item.groupLevelsInvalid && `${item.name} : l’effectif en sous-sol et en étages dépasse son effectif total.`,
        ...item.alerts.map((alert) => `${item.name} : ${alert}`),
      ])),
    ].filter(Boolean),
  });
  useEffect(() => {
    if (!active) return;
    onClassification?.(JSON.parse(classificationKey) as ErpClassification);
  }, [active, classificationKey, onClassification]);

  const form = (
    <>
      <section className="erp-question-card">
        <div className="erp-type-title">
          <small>GN 2</small>
          <h2>Exploitations du groupement</h2>
          <p>{sameType ? "Même type partout : les effectifs s’additionnent et on applique les seuils de ce type." : `Types différents : seuils communs du GN 2 (${thresholdText(GN2_THRESHOLDS)}).`}</p>
        </div>
        <div className="erp-choice-row">
          <span>Les exploitations sont-elles isolées entre elles dans les conditions du règlement ?</span>
          <button type="button" className={isolated === "yes" ? "active" : ""} aria-pressed={isolated === "yes"} onClick={() => setIsolated(isolated === "yes" ? "" : "yes")}>Oui</button>
          <button type="button" className={isolated === "no" ? "active" : ""} aria-pressed={isolated === "no"} onClick={() => setIsolated(isolated === "no" ? "" : "no")}>Non</button>
        </div>
        {isolated === "yes" && (
          <p className="erp-inline-note">Le GN 2 ne vise que les exploitations <b>non isolées</b> entre elles. Ici, chaque exploitation est classée séparément : répondez « Non » à la première question et classez-les une par une.</p>
        )}
        <p className="erp-inline-note">GN 2 § 3 : en plus des dispositions générales, chaque exploitation applique les dispositions particulières de son propre type, avec la catégorie du groupement.</p>
      </section>

      {isolated !== "yes" && alone.map((item, index) => {
        const change = (next: (current: TypeForm) => TypeForm) => update(item.id, next);
        return (
          <section className="erp-question-card gn-exploitation" key={item.id} aria-label={item.name}>
            <header>
              <h2>Exploitation {index + 1}</h2>
              <button type="button" className="gn-remove" onClick={() => remove(item.id)} aria-label={`Supprimer l’exploitation ${index + 1}`}>Supprimer</button>
            </header>
            <label className="erp-main-select">
              <strong>Type de l’exploitation</strong>
              <select value={item.form.type} onChange={(event) => { const type = event.target.value as ErpType; change((current) => ({ ...current, type })); }}>
                {ERP_TYPES.map((option) => <option key={option.code} value={option.code}>{option.code} — {option.label}</option>)}
              </select>
            </label>
            <h3>Effectif <small>{ERP_TYPES.find((option) => option.code === item.form.type)?.article}</small></h3>
            <div className="erp-fields-grid"><TypeFields form={item.form} onChange={change} /></div>
            {(!sameType || (item.form.type !== "J" && item.form.type !== "L")) && (
              <>
                <h3>Répartition et personnel <small>pour le classement</small></h3>
                <div className="erp-fields-grid"><LevelFields form={item.form} onChange={change} groupLevels={!sameType} /></div>
              </>
            )}
            {item.groupLevelsInvalid && <p className="erp-inline-warning">L’effectif en sous-sol et en étages ne peut pas dépasser l’effectif total du public ({item.publicCount} personnes).</p>}
            <p className={`gn-row-result ${item.invalid ? "nc" : ""}`} aria-live="polite">
              {item.invalid
                ? "Répartition par niveau à corriger."
                : item.category === null
                  ? `Seuils du type ${item.form.type} : ${thresholdText(item.thresholds)}.`
                  : <><b>{item.publicCount} personnes de public{item.staff > 0 && `, ${item.staff} de personnel`}.</b> Seule, cette exploitation serait en {categoryText(item.category)} (seuils du type {item.form.type} : {thresholdText(item.thresholds)}).</>}
            </p>
          </section>
        );
      })}
      {isolated !== "yes" && <button type="button" className="gn-add" onClick={add}>Ajouter une exploitation</button>}
    </>
  );

  const aside = (
    <aside className="erp-calculation">
      <h2>Effectif du groupement (public)</h2>
      <strong>{publicTotal}</strong>
      <span>personnes</span>
      <div className="erp-calculation-rows">
        {alone.map((item, index) => <div key={item.id}><span>{index + 1}. Type {item.form.type}</span><b>{item.publicCount > 0 ? item.publicCount : "À renseigner"}</b></div>)}
        {staffTotal > 0 && <div><span>Personnel, en plus</span><b>{staffTotal}</b></div>}
      </div>
      <div className="erp-calculation-rows" aria-live="polite">
        <div><span>Classement du groupement</span><b>{groupCategory === null ? "–" : categoryText(groupCategory)}</b></div>
        <p>{reason}</p>
      </div>
      <p className="erp-rounding-note">Les résultats fractionnaires sont arrondis à l’entier supérieur.</p>
    </aside>
  );

  return { form, aside };
}
