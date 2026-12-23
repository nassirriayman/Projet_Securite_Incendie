import type { ReportItem } from "./coQuestions";
import { ERP_TYPES, type ErpClassification } from "./ErpWorkspace";

/** Informations du projet, saisies une fois et reprises en tête du rapport. */
export type ErpProject = {
  name: string;
  address: string;
  client: string;
  visitDate: string;
  author: string;
  notes: string;
};

export const EMPTY_PROJECT: ErpProject = { name: "", address: "", client: "", visitDate: "", author: "", notes: "" };

export type ReportPart = { view: string; number: string; title: string; subtitle: string };

const categoryLabel = (category?: number | null) =>
  !category ? "À déterminer" : category === 1 ? "1ʳᵉ catégorie" : `${category}ᵉ catégorie`;

const typeLabel = (type?: string) => {
  if (!type) return "À déterminer";
  const known = ERP_TYPES.find((item) => item.code === type);
  return known ? `Type ${known.code} — ${known.label}` : type;
};

const dateLabel = (value: string) => {
  if (!value) return "Non renseignée";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
};

/** Avancement d’une partie : questions répondues / questions affichées. */
export function partProgress(items: ReportItem[] = []) {
  const total = items.length;
  const answered = items.filter((item) => item.answer !== null).length;
  const nc = items.filter((item) => item.status === "nc").length;
  return { total, answered, nc, complete: total > 0 && answered === total };
}

export function ErpReport({
  project,
  onProjectChange,
  classification,
  category,
  parts,
  reports,
  onGo,
}: {
  project: ErpProject;
  onProjectChange: (next: ErpProject) => void;
  classification: ErpClassification | null;
  /** Catégorie retenue pour les articles CO (partie 02, éventuellement corrigée à la main). */
  category?: number;
  parts: ReportPart[];
  reports: Record<string, ReportItem[]>;
  onGo: (view: string) => void;
}) {
  const field = (key: keyof ErpProject) => ({
    value: project[key],
    onChange: (event: { target: { value: string } }) => onProjectChange({ ...project, [key]: event.target.value }),
  });

  const allItems = parts.flatMap((part) => reports[part.view] ?? []);
  const totals = {
    ok: allItems.filter((item) => item.status === "ok").length,
    nc: allItems.filter((item) => item.status === "nc").length,
    info: allItems.filter((item) => item.status === "info").length,
    open: allItems.filter((item) => item.answer === null).length,
  };
  const notApplicable = category === 5;
  const today = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  return (
    <section className="erp-builder erp-report">
      <header className="erp-builder-heading no-print">
        <span>Synthèse de l’analyse</span>
        <h1>Rapport ERP</h1>
        <p>Toutes les non-conformités relevées dans les parties 01 à 07, prêtes à imprimer ou à enregistrer en PDF.</p>
      </header>

      <section className="erp-question-card erp-report-form no-print" aria-labelledby="erp-project-title">
        <h2 id="erp-project-title">Identification du projet</h2>
        <p>Ces informations apparaissent en tête du rapport. Elles sont enregistrées avec l’analyse.</p>
        <div className="erp-report-fields">
          <label><span>Nom de l’établissement</span><input {...field("name")} placeholder="Ex. : Médiathèque municipale" /></label>
          <label><span>Adresse</span><input {...field("address")} placeholder="Rue, code postal, ville" /></label>
          <label><span>Maître d’ouvrage</span><input {...field("client")} /></label>
          <label><span>Date de la visite ou de l’étude</span><input type="date" {...field("visitDate")} /></label>
          <label><span>Rédigé par</span><input {...field("author")} placeholder="Nom du contrôleur" /></label>
          <label className="wide"><span>Observations générales</span><textarea rows={3} {...field("notes")} placeholder="Documents consultés, réserves, points à revoir…" /></label>
        </div>
        <div className="erp-report-actions">
          <button type="button" className="primary-button" onClick={() => window.print()}>Imprimer / enregistrer en PDF</button>
          {totals.open > 0 && <span>{totals.open} question(s) encore sans réponse : le rapport reste provisoire.</span>}
        </div>
      </section>

      <article className="erp-report-doc" aria-label="Rapport de vérification ERP">
        <header className="erp-report-head">
          <img src={`${import.meta.env.BASE_URL}qualiconsult-logo.png`} alt="Groupe Qualiconsult" width={160} height={90} />
          <div>
            <span>Sécurité incendie · Établissement recevant du public</span>
            <h2>Rapport de vérification — dispositions constructives</h2>
            <p>Règlement de sécurité contre l’incendie (arrêté du 25 juin 1980 modifié) · articles GN, PE 2 et CO 1 à CO 25</p>
          </div>
        </header>

        <div className="erp-report-project">
          <div><small>Établissement</small><strong>{project.name || "Sans nom"}</strong>{project.address && <span>{project.address}</span>}</div>
          <div><small>Maître d’ouvrage</small><strong>{project.client || "Non renseigné"}</strong></div>
          <div><small>Date</small><strong>{dateLabel(project.visitDate)}</strong></div>
          <div><small>Rédigé par</small><strong>{project.author || "Non renseigné"}</strong></div>
        </div>

        <div className="erp-report-class">
          <div><small>Type</small><strong>{classification?.total ? typeLabel(classification.type) : "À déterminer"}</strong></div>
          <div><small>Effectif retenu</small><strong>{classification?.total ? `${classification.total.toLocaleString("fr-FR")} personnes` : "—"}</strong></div>
          <div><small>Catégorie calculée</small><strong>{categoryLabel(classification?.category)}</strong></div>
          <div><small>Catégorie retenue (CO)</small><strong>{categoryLabel(category)}</strong></div>
        </div>

        {notApplicable && (
          <p className="erp-report-banner">5ᵉ catégorie : les articles CO ne s’appliquent pas. L’établissement relève des articles PE (petits établissements).</p>
        )}

        <div className="erp-report-kpis">
          <div className="danger"><strong>{totals.nc}</strong><span>Non-conformités</span></div>
          <div className="success"><strong>{totals.ok}</strong><span>Points conformes</span></div>
          <div className="info"><strong>{totals.info}</strong><span>Points d’information</span></div>
          <div className="muted"><strong>{totals.open}</strong><span>Questions sans réponse</span></div>
        </div>

        <section className="erp-report-section">
          <h3>Avancement par partie</h3>
          <table className="erp-report-table">
            <thead><tr><th>Partie</th><th>Articles</th><th>Réponses</th><th>Non-conformités</th></tr></thead>
            <tbody>
              {parts.map((part) => {
                const progress = partProgress(reports[part.view]);
                return (
                  <tr key={part.view}>
                    <td><button type="button" className="erp-report-link" onClick={() => onGo(part.view)}>{part.number} · {part.title}</button></td>
                    <td>{part.subtitle.replace("Articles ", "")}</td>
                    <td>{progress.total ? `${progress.answered} / ${progress.total}` : "—"}</td>
                    <td className={progress.nc ? "nc" : ""}>{progress.total ? progress.nc : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="erp-report-section">
          <h3>Non-conformités relevées</h3>
          {totals.nc === 0 ? (
            <p className="erp-report-empty">{allItems.length ? "Aucune non-conformité relevée à ce stade." : "L’analyse n’est pas encore commencée."}</p>
          ) : (
            parts.map((part) => {
              const items = (reports[part.view] ?? []).filter((item) => item.status === "nc");
              if (!items.length) return null;
              return (
                <div className="erp-report-group" key={part.view}>
                  <h4>{part.number} · {part.title} <small>{part.subtitle}</small></h4>
                  <ol className="erp-report-list nc">
                    {items.map((item, index) => (
                      <li key={`${item.article}-${index}`}>
                        <small>{item.article}</small>
                        <strong>{item.text}</strong>
                        <span>Constat : {item.label} → {item.answer}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              );
            })
          )}
        </section>

        {totals.info > 0 && (
          <section className="erp-report-section">
            <h3>Points d’information</h3>
            {parts.map((part) => {
              const items = (reports[part.view] ?? []).filter((item) => item.status === "info");
              if (!items.length) return null;
              return (
                <div className="erp-report-group" key={part.view}>
                  <h4>{part.number} · {part.title}</h4>
                  <ul className="erp-report-list info">
                    {items.map((item, index) => (
                      <li key={`${item.article}-${index}`}><small>{item.article}</small><strong>{item.text}</strong></li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        )}

        {project.notes.trim() && (
          <section className="erp-report-section">
            <h3>Observations générales</h3>
            <p className="erp-report-notes">{project.notes}</p>
          </section>
        )}

        <footer className="erp-report-foot">
          <span>Édité le {today} depuis l’outil d’aide à l’analyse ERP.</span>
          <span>Document de travail : il ne remplace pas l’avis motivé du contrôleur technique.</span>
        </footer>
      </article>
    </section>
  );
}
