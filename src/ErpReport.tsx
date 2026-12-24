import type { QuestionNote, ReportItem } from "./coQuestions";
import { BuildingView, type ZoneState } from "./BuildingView";
import { describeVolume, placeLabel, volumeName, volumesOf, type BuildingModel } from "./buildingModel";
import { ACTION_LABEL, followKey, shortDate, withSubject, type JournalEntry, type SuiviRow } from "./ErpSuivi";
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

export const categoryLabel = (category?: number | null) =>
  !category ? "À déterminer" : category === 1 ? "1ʳᵉ catégorie" : `${category}ᵉ catégorie`;

export const typeLabel = (type?: string) => {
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
  const questions = items.filter((item) => item.kind === "question");
  const total = questions.length;
  const answered = questions.filter((item) => item.answer !== null).length;
  const nc = questions.filter((item) => item.status === "nc").length;
  const alerts = items.filter((item) => item.status === "alert").length;
  return { total, answered, nc, alerts, complete: total > 0 && answered === total };
}

/** Suivi de l’action corrective, sous la non-conformité. Il ne change pas le verdict. */
function FollowLine({ row, model }: { row?: SuiviRow; model: BuildingModel }) {
  if (!row || (row.status === "todo" && !row.owner && !row.due && !row.note && !row.place)) return null;
  return (
    <span>
      {row.place && `Lieu : ${placeLabel(model, row.place)}. `}Suivi : {ACTION_LABEL[row.status].toLowerCase()}{row.owner && `, ${row.owner}`}{row.due && `, échéance le ${shortDate(row.due)}`}.{row.note && ` ${row.note}`}
    </span>
  );
}

/** Champs du dossier, utilisés dans la vue d’ensemble et au rapport. */
export function ProjectFields({ project, onChange }: { project: ErpProject; onChange: (next: ErpProject) => void }) {
  const field = (key: keyof ErpProject) => ({
    value: project[key],
    onChange: (event: { target: { value: string } }) => onChange({ ...project, [key]: event.target.value }),
  });
  return (
    <div className="form-grid">
      <label><span>Nom de l’établissement</span><input {...field("name")} placeholder="Ex. : Médiathèque municipale" /></label>
      <label><span>Adresse</span><input {...field("address")} placeholder="Rue, code postal, ville" /></label>
      <label><span>Maître d’ouvrage</span><input {...field("client")} /></label>
      <label><span>Date de la visite ou de l’étude</span><input type="date" {...field("visitDate")} /></label>
      <label><span>Rédigé par</span><input {...field("author")} placeholder="Nom du contrôleur" /></label>
      <label className="wide"><span>Observations générales</span><textarea rows={3} {...field("notes")} placeholder="Documents consultés, réserves, points à revoir…" /></label>
    </div>
  );
}

export function ErpReport({
  project,
  onProjectChange,
  classification,
  category,
  parts,
  reports: allReports,
  rows,
  journal,
  notes,
  model,
  states,
  lastArticle,
  onGo,
}: {
  project: ErpProject;
  onProjectChange: (next: ErpProject) => void;
  classification: ErpClassification | null;
  /** Catégorie retenue pour les articles CO (partie 02, éventuellement corrigée à la main). */
  category?: number;
  parts: ReportPart[];
  reports: Record<string, ReportItem[]>;
  rows: SuiviRow[];
  journal: JournalEntry[];
  /** Observations du vérificateur, question par question (« partie|question »). */
  notes: Record<string, QuestionNote>;
  model: BuildingModel;
  states: Record<string, ZoneState>;
  /** Dernier article couvert, par exemple « CO 25 ». */
  lastArticle: string;
  onGo: (view: string) => void;
}) {
  const notApplicable = category === 5;
  // En 5ᵉ catégorie, les articles CO ne s’appliquent pas : on ne garde que les points à lever.
  const reports: Record<string, ReportItem[]> = notApplicable
    ? Object.fromEntries(parts.map((part) => [part.view, (allReports[part.view] ?? []).filter((item) => item.status === "alert")]))
    : allReports;
  const allItems = parts.flatMap((part) => reports[part.view] ?? []);
  const totals = {
    ok: allItems.filter((item) => item.status === "ok").length,
    nc: allItems.filter((item) => item.status === "nc").length,
    info: allItems.filter((item) => item.status === "info").length,
    open: allItems.filter((item) => item.kind === "question" && item.answer === null).length,
  };
  const alerts = [
    ...(classification?.alerts ?? []).map((text) => ({ where: "01 Classement", article: "", text })),
    ...parts.flatMap((part) => (reports[part.view] ?? [])
      .filter((item) => item.status === "alert")
      .map((item) => ({ where: `${part.number} ${part.title}`, article: item.article, text: item.text ?? "" }))),
  ];
  const answered = allItems.filter((item) => item.answer !== null).length;
  // Provisoire tant que la catégorie manque, qu’une question reste ouverte ou qu’un point est à lever.
  const missing = [
    !category && "la catégorie n’est pas déterminée",
    totals.open > 0 && `${totals.open} question${totals.open > 1 ? "s restent" : " reste"} sans réponse`,
    alerts.length > 0 && `${alerts.length} point${alerts.length > 1 ? "s sont" : " est"} à lever`,
  ].filter(Boolean).join(", ");
  const noteList = Object.entries(notes).filter(([, note]) => note.text.trim());
  const volumes = volumesOf(model);
  const reserves = rows.filter((row) => row.kind === "reserve");
  const today = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  return (
    <section className="erp-builder erp-report">
      <header className="erp-builder-heading no-print">
        <h1>Rapport</h1>
        <p>Relisez le document, puis imprimez-le ou enregistrez-le en PDF.</p>
      </header>

      <section className="erp-question-card erp-report-form no-print" aria-labelledby="erp-project-title">
        <h2 id="erp-project-title">Identification du projet</h2>
        <p>Ces informations apparaissent en tête du rapport. Elles sont enregistrées avec l’analyse.</p>
        <ProjectFields project={project} onChange={onProjectChange} />
        <div className="erp-report-actions">
          <button type="button" className="primary-button" onClick={() => window.print()}>Imprimer / enregistrer en PDF</button>
          {missing && <span>Rapport provisoire : {missing}.</span>}
        </div>
      </section>

      <article className="erp-report-doc" aria-label="Rapport de vérification ERP">
        <header className="erp-report-head">
          <img src={`${import.meta.env.BASE_URL}qualiconsult-logo.png`} alt="Groupe Qualiconsult" width={160} height={90} />
          <div>
            <span>Sécurité incendie, établissement recevant du public</span>
            <h2>Rapport de vérification des dispositions constructives</h2>
            <p>Règlement de sécurité contre l’incendie (arrêté du 25 juin 1980 modifié), articles GN, PE 2 et CO 1 à {lastArticle}</p>
          </div>
        </header>

        {missing && <p className="erp-report-draft"><b>Rapport provisoire.</b> L’analyse n’est pas terminée : {missing}. Il ne permet pas de conclure à la conformité.</p>}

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

        {alerts.length > 0 && (
          <section className="erp-report-section">
            <h3>Points à lever avant de conclure</h3>
            <ol className="erp-report-list nc">
              {alerts.map((alert) => (
                <li key={alert.where + alert.text}><small>{alert.where}{alert.article && ` · ${alert.article}`}</small><strong>{alert.text}</strong></li>
              ))}
            </ol>
          </section>
        )}

        <div className="erp-report-kpis">
          <div className="danger"><strong>{totals.nc}</strong><span>Non-conformités</span></div>
          <div className="success"><strong>{totals.ok}</strong><span>Points conformes</span></div>
          <div className="info"><strong>{totals.info}</strong><span>Points d’information</span></div>
          <div className="muted"><strong>{totals.open}</strong><span>Questions sans réponse</span></div>
        </div>

        {model.configured && (
          <section className="erp-report-section erp-report-building">
            <h3>Bâtiment</h3>
            {volumes.map((volume) => <p key={volume.id}>{volumes.length > 1 && <b>{volumeName(model, volume.id)} : </b>}{describeVolume(volume)}.</p>)}
            <BuildingView model={model} states={states} mode="detail" fixedWidth={690} maxHeight={330} />
            <p className="muted">Schéma de repérage sans échelle, établi à partir du dossier. Il ne remplace pas les plans. Les couleurs reprennent l’état des réponses : rouge, non-conformité ; ambre, à vérifier ; vert, conforme ; bleu, renseigné sans verdict ; gris, sans réponse ; pointillés, à préciser.</p>
          </section>
        )}

        <section className="erp-report-section">
          <h3>Avancement par partie</h3>
          <table className="erp-report-table">
            <thead><tr><th>Partie</th><th>Articles</th><th>Réponses</th><th>Non-conformités</th></tr></thead>
            <tbody>
              <tr>
                <td><button type="button" className="erp-report-link" onClick={() => onGo("classement")}>01 Classement</button></td>
                <td>GN, PE 2</td>
                <td>{classification?.category ? "Classé" : "À compléter"}</td>
                <td>—</td>
              </tr>
              {parts.map((part) => {
                const progress = partProgress(reports[part.view]);
                return (
                  <tr key={part.view}>
                    <td><button type="button" className="erp-report-link" onClick={() => onGo(part.view)}>{part.number} {part.title}</button></td>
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
            <p className="erp-report-empty">{notApplicable
              ? "Sans objet : les articles CO ne s’appliquent pas en 5ᵉ catégorie."
              : answered === 0
                ? "Aucune vérification faite : l’analyse n’est pas commencée."
                : missing
                  ? `Aucune non-conformité sur les ${answered} question(s) répondue(s). Les autres points n’ont pas été vérifiés.`
                  : "Aucune non-conformité relevée."}</p>
          ) : (
            parts.map((part) => {
              const items = (reports[part.view] ?? []).filter((item) => item.status === "nc");
              if (!items.length) return null;
              return (
                <div className="erp-report-group" key={part.view}>
                  <h4>{part.number} {part.title} <small>{part.subtitle}</small></h4>
                  <ol className="erp-report-list nc">
                    {items.map((item, index) => (
                      <li key={`${item.article}-${index}`}>
                        <small>{item.article}</small>
                        <strong>{withSubject(item)}</strong>
                        <span>Constat : {item.label} Réponse : {item.answer}.</span>
                        <FollowLine row={rows.find((row) => row.key === followKey(part.view, item))} model={model} />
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
            <h3>Exigences et points d’information</h3>
            {parts.map((part) => {
              const items = (reports[part.view] ?? []).filter((item) => item.status === "info");
              if (!items.length) return null;
              return (
                <div className="erp-report-group" key={part.view}>
                  <h4>{part.number} {part.title}</h4>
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

        {totals.open > 0 && (
          <section className="erp-report-section">
            <h3>Questions restées sans réponse</h3>
            {parts.map((part) => {
              const items = (reports[part.view] ?? []).filter((item) => item.kind === "question" && item.answer === null);
              if (!items.length) return null;
              return (
                <div className="erp-report-group" key={part.view}>
                  <h4>{part.number} {part.title}</h4>
                  <ul className="erp-report-open">
                    {items.map((item, index) => <li key={`${item.article}-${index}`}><b>{item.article}</b> {item.label}</li>)}
                  </ul>
                </div>
              );
            })}
          </section>
        )}

        {reserves.length > 0 && (
          <section className="erp-report-section">
            <h3>Réserves complémentaires</h3>
            <ul className="erp-report-list">
              {reserves.map((row) => <li key={row.key}><small>{parts.find((part) => part.view === row.part)?.title ?? "Général"}</small><strong>{row.text}</strong><FollowLine row={row} model={model} /></li>)}
            </ul>
          </section>
        )}

        {noteList.length > 0 && (
          <section className="erp-report-section">
            <h3>Observations du vérificateur</h3>
            <ul className="erp-report-list">
              {noteList.map(([key, note]) => <li key={key}><small>{note.article}, {parts.find((part) => key.startsWith(`${part.view}|`))?.title}</small><strong>{note.text}</strong><span>{note.label}</span></li>)}
            </ul>
          </section>
        )}

        {journal.length > 0 && (
          <section className="erp-report-section">
            <h3>Interventions</h3>
            <table className="erp-report-table"><tbody>
              {[...journal].sort((a, b) => a.date.localeCompare(b.date)).map((entry) => <tr key={entry.id}><td>{shortDate(entry.date)}</td><td>{entry.kind}</td><td>{entry.text}</td></tr>)}
            </tbody></table>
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
