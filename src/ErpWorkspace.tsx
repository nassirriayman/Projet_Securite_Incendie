import { useEffect } from "react";
import { ERP_STORAGE_PREFIX, usePersistentState } from "./persist";
import { useGroupement } from "./ErpGroupement";
import { ERP_TYPES, LevelFields, TypeFields, categoryText, computeType, isTypeForm, newTypeForm, thresholdText, type ErpType, type TypeForm } from "./ErpTypeForm";

export { ERP_TYPES };

export type ErpClassification = {
  type: string;
  category: 1 | 2 | 3 | 4 | 5 | null;
  total: number;
  /** Points du classement à lever, repris au rapport. */
  alerts?: string[];
};

/** Reprend un classement saisi avec l’ancienne version, où chaque réponse avait sa propre clé. */
function legacyForm(): TypeForm {
  const form = newTypeForm() as unknown as Record<string, unknown>;
  try {
    Object.keys(form).forEach((key) => {
      const raw = window.localStorage.getItem(`${ERP_STORAGE_PREFIX}classement.${key}`);
      if (raw !== null) form[key] = JSON.parse(raw);
    });
  } catch {
    return newTypeForm();
  }
  return isTypeForm(form) ? form : newTypeForm();
}

export function ErpWorkspace({
  onClassification,
}: {
  onClassification?: (classification: ErpClassification) => void;
} = {}) {
  const [form, setForm] = usePersistentState<TypeForm>("classement.form", legacyForm(), isTypeForm);
  const [groupMode, setGroupMode] = usePersistentState("classement.groupMode", false);
  const group = useGroupement(groupMode, onClassification);

  const { type } = form;
  const result = computeType(form);
  const selected = ERP_TYPES.find((item) => item.code === type) ?? ERP_TYPES[0];
  const generic = type !== "J" && type !== "L";

  // Classement transmis aux autres parties de l’analyse ERP (articles CO…)
  const { category, classifiedTotal } = result;
  const alertsKey = JSON.stringify(result.alerts);
  useEffect(() => {
    if (groupMode) return; // en mode groupement, c’est le GN 2 qui transmet le classement
    onClassification?.({ type, category, total: classifiedTotal, alerts: JSON.parse(alertsKey) as string[] });
  }, [onClassification, groupMode, type, category, classifiedTotal, alertsKey]);

  return (
    <section className="erp-builder">
      <header className="erp-builder-heading">
        <h1>{groupMode ? "Classement d’un groupement" : "Calcul de l’effectif"}</h1>
        <p>{groupMode ? "Décrivez chaque exploitation : les questions s’adaptent à son type. Le site la classe seule, puis classe le groupement (GN 2)." : "Sélectionnez l’utilisation principale, puis renseignez uniquement les données du projet."}</p>
      </header>

      <div className="erp-builder-layout">
        <div className="erp-builder-form">
          <section className="erp-question-card">
            <div className="erp-choice-row gn-mode">
              <span>L’établissement regroupe-t-il plusieurs exploitations non isolées entre elles (GN 2) ?</span>
              <button type="button" className={groupMode ? "active" : ""} aria-pressed={groupMode} onClick={() => setGroupMode(true)}>Oui</button>
              <button type="button" className={!groupMode ? "active" : ""} aria-pressed={!groupMode} onClick={() => setGroupMode(false)}>Non</button>
            </div>
            {!groupMode && (
              <label className="erp-main-select">
                <strong>Quel est le type principal d’utilisation ?</strong>
                <select value={type} onChange={(event) => { const next = event.target.value as ErpType; setForm((current) => ({ ...current, type: next })); }}>
                  {ERP_TYPES.map((item) => <option value={item.code} key={item.code}>{item.code} — {item.label}</option>)}
                </select>
              </label>
            )}
          </section>

          {groupMode ? group.form : (
            <>
              <section className="erp-question-card">
                <div className="erp-type-title">
                  <small>{selected.article}</small>
                  <h2>Effectif du type {selected.code}</h2>
                  <p>{selected.label}</p>
                </div>
                <div className="erp-fields-grid">
                  <TypeFields form={form} onChange={setForm} />
                  {!generic && <LevelFields form={form} onChange={setForm} />}
                </div>
              </section>
              {generic && (
                <section className="erp-question-card">
                  <div className="erp-type-title">
                    <small>PE 2 § 2, seuils du 1ᵉʳ groupe</small>
                    <h2>Classement du type {selected.code}</h2>
                    <p>Seuils pour ce type : {thresholdText(result.thresholds)}. Un seul seuil atteint suffit pour passer au 1ᵉʳ groupe.</p>
                  </div>
                  <div className="erp-fields-grid"><LevelFields form={form} onChange={setForm} /></div>
                </section>
              )}
            </>
          )}
        </div>

        {groupMode ? group.aside : (
          <aside className="erp-calculation">
            <h2>{type === "J" || type === "U" ? "Effectif, personnel compris" : "Effectif du public"}</h2>
            <strong>{result.total}</strong>
            <span>personnes</span>
            <div className="erp-calculation-rows">
              {result.rows.length
                ? result.rows.map((row) => <div key={row.label}><span>{row.label}</span><b>{row.value}</b></div>)
                : <p>Complétez les données pour afficher le calcul.</p>}
            </div>
            {result.total > 0 && (
              <div className="erp-calculation-rows" aria-live="polite">
                <div><span>Classement ERP</span><b>{category === null ? "Valeur à corriger" : categoryText(category)}</b></div>
                {result.firstGroup && !result.levelsInvalid && <div><span>Effectif retenu pour la catégorie</span><b>{classifiedTotal}</b></div>}
                <p>{result.reason}</p>
                {type === "J" && !result.firstGroup && result.total >= 7 && (
                  <p>Établissement du second groupe : les dispositions PE applicables aux petits établissements de type J avec locaux à sommeil doivent également être vérifiées.</p>
                )}
              </div>
            )}
            <p className="erp-rounding-note">Les résultats fractionnaires sont arrondis à l’entier supérieur.</p>
          </aside>
        )}
      </div>
    </section>
  );
}
