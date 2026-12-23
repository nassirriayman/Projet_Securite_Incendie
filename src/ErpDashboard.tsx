import type { KeyboardEvent, ReactNode } from "react";
import type { ReportItem } from "./coQuestions";
import { categoryLabel, partProgress, typeLabel, type ErpProject, type ReportPart } from "./ErpReport";
import type { ErpClassification } from "./ErpWorkspace";
import { isLate, shortDate, type JournalEntry, type SuiviRow } from "./ErpSuivi";
import { Badge, Icon, type BadgeTone } from "./ui";

type ZoneState = { tone: BadgeTone; label: string };

/** État d’une partie. Une non-conformité passe avant tout, puis une incohérence, puis l’avancement. */
export function partState(items: ReportItem[] = [], notApplicable = false): ZoneState {
  const progress = partProgress(items);
  if (notApplicable) return { tone: "info", label: "Sans objet" };
  if (progress.nc) return { tone: "nc", label: `${progress.nc} non conforme${progress.nc > 1 ? "s" : ""}` };
  if (progress.alerts) return { tone: "check", label: "À vérifier" };
  if (progress.complete) return { tone: "ok", label: "Sans écart" };
  return progress.answered ? { tone: "open", label: "En cours" } : { tone: "open", label: "À faire" };
}

/* La coupe du bâtiment : chaque partie du règlement est dessinée là où elle se contrôle. */
function BuildingSection({ states, onGo }: { states: Record<string, ZoneState>; onGo: (view: string) => void }) {
  const zone = (view: string, title: string, children: ReactNode, x: number, y: number, hit: [number, number, number, number], anchor: "start" | "middle" | "end" = "middle") => {
    const state = states[view];
    const open = () => onGo(view);
    return (
      <g
        className={`zone ${state.tone}`} role="button" tabIndex={0} aria-label={`${title} : ${state.label}. Ouvrir`}
        onClick={open}
        onKeyDown={(event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } }}
      >
        {/* Surface invisible : toute la zone est cliquable, pas seulement les traits. */}
        <rect className="hit" x={hit[0]} y={hit[1]} width={hit[2]} height={hit[3]} />
        {children}
        <text x={x} y={y} textAnchor={anchor}><tspan className="zone-title">{title}</tspan><tspan className="zone-state" x={x} dy="17">{state.label}</tspan></text>
      </g>
    );
  };
  const floors = [118, 198, 278];
  return (
    <svg className="building" viewBox="0 0 780 424" role="group" aria-label="Coupe du bâtiment : choisir une partie à contrôler">
      <line className="ground" x1="10" y1="360" x2="770" y2="360" />
      {zone("distribution", "Distribution", <>
        {floors.slice(0, 2).map((y) => <g key={y}><rect x="248" y={y} width="86" height="72" /><rect x="334" y={y} width="112" height="72" /><rect x="446" y={y} width="66" height="72" /></g>)}
      </>, 390, 150, [248, 118, 264, 152])}
      {zone("classement", "Classement", <>
        <rect x="248" y="278" width="264" height="82" />
        {[272, 296, 320, 440, 464, 488].map((x) => <g key={x}><circle className="solid" cx={x} cy="324" r="5" /><path className="solid" d={`M${x - 7} 360v-19a7 7 0 0 1 14 0v19z`} /></g>)}
      </>, 380, 312, [248, 278, 264, 82])}
      {zone("structure", "Résistance au feu", <>
        <path className="heavy" d="M240 190h280v8H240zM240 270h280v8H240zM240 110h8v250h-8zM512 110h8v250h-8z" />
        <path className="leader" d="M516 134h32" />
      </>, 552, 130, [520, 112, 160, 42], "start")}
      {zone("facade", "Façades", <>
        <path d="M226 110h14v250h-14zM520 110h14v76h-14zM520 214h14v146h-14z" />
        {[134, 214, 294].map((y) => <rect className="window" key={y} x="224" y={y} width="18" height="34" />)}
        <path className="leader" d="M224 150h-30" />
      </>, 188, 146, [110, 128, 116, 42], "end")}
      {zone("couverture", "Couvertures", <><path className="heavy" d="M216 98h328v12H216z" /><path d="M300 98v-14h44v14zM430 98v-14h44v14z" /></>, 380, 46, [216, 28, 328, 82])}
      {zone("isolement", "Isolement / tiers", <>
        <rect x="652" y="222" width="106" height="138" />
        {[240, 280, 320].map((y) => <g key={y}><rect className="window" x="668" y={y} width="20" height="22" /><rect className="window" x="720" y={y} width="20" height="22" /></g>)}
        <path className="leader" d="M540 384h106M546 379l-6 5 6 5M640 379l6 5-6 5" />
      </>, 705, 192, [536, 176, 234, 220])}
      {zone("construction", "Desserte", <>
        <path className="heavy" d="M14 360h200v8H14z" />
        <path d="M56 322h74v30H56zM130 332h22l12 12v8h-34z" /><path className="leader" d="M66 318l78-28" />
        <circle className="wheel" cx="76" cy="353" r="7" /><circle className="wheel" cx="146" cy="353" r="7" />
      </>, 110, 392, [14, 284, 200, 130])}
    </svg>
  );
}

export function ErpDashboard({ project, classification, category, parts, reports, rows, journal, onGo, onEditProject }: {
  project: ErpProject;
  classification: ErpClassification | null;
  category?: number;
  parts: ReportPart[];
  reports: Record<string, ReportItem[]>;
  rows: SuiviRow[];
  journal: JournalEntry[];
  onGo: (view: string, rowKey?: string) => void;
  onEditProject: () => void;
}) {
  const notApplicable = category === 5;
  const all = notApplicable ? [] : parts.flatMap((part) => reports[part.view] ?? []);
  const total = partProgress(all);
  const count = {
    ok: all.filter((item) => item.kind === "question" && item.status === "ok").length,
    nc: total.nc,
    other: all.filter((item) => item.kind === "question" && item.answer !== null && item.status !== "ok" && item.status !== "nc").length,
    open: total.total - total.answered,
  };
  const classAlerts = classification?.alerts?.length ?? 0;
  const states: Record<string, ZoneState> = {
    classement: classAlerts ? { tone: "check", label: "À vérifier" } : classification?.category ? { tone: "ok", label: categoryLabel(classification.category) } : { tone: "open", label: "À faire" },
    ...Object.fromEntries(parts.map((part) => [part.view, partState(reports[part.view], notApplicable)])),
  };
  const openRows = rows.filter((row) => row.kind !== "gone" && row.status !== "done");

  const next = (() => {
    if (!category || classAlerts) return { title: classAlerts ? "Corriger le classement" : "Classer l’établissement", text: classAlerts ? classification?.alerts?.[0] ?? "" : "Le type et l’effectif donnent la catégorie. Toutes les exigences en dépendent.", view: "classement", action: "Ouvrir le classement" };
    if (notApplicable) return { title: "Imprimer le rapport", text: "En 5ᵉ catégorie, les articles CO ne s’appliquent pas : l’établissement relève des articles PE.", view: "rapport", action: "Ouvrir le rapport" };
    const alert = parts.find((part) => partProgress(reports[part.view]).alerts);
    if (alert) return { title: `Lever un point dans ${alert.title}`, text: reports[alert.view]?.find((item) => item.status === "alert")?.text ?? "", view: alert.view, action: "Voir le point" };
    const part = parts.find((item) => !partProgress(reports[item.view]).complete);
    if (part) {
      const progress = partProgress(reports[part.view]);
      const left = progress.total - progress.answered;
      return { title: `${progress.answered ? "Continuer" : "Commencer"} ${part.title}`, text: left ? `${left} question${left > 1 ? "s" : ""} à répondre pour l’instant. D’autres peuvent apparaître selon vos réponses.` : part.subtitle, view: part.view, action: progress.answered ? "Continuer" : "Commencer" };
    }
    if (openRows.length) return { title: "Suivre les non-conformités", text: `${openRows.length} point${openRows.length > 1 ? "s" : ""} à traiter avant de conclure.`, view: "suivi", action: "Ouvrir le suivi" };
    return { title: "Imprimer le rapport", text: "Toutes les questions ont une réponse.", view: "rapport", action: "Ouvrir le rapport" };
  })();

  const lastVisit = [...journal].sort((a, b) => b.date.localeCompare(a.date))[0];
  const width = (value: number) => ({ width: `${total.total ? (value / total.total) * 100 : 0}%` });

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>{project.name || "Nouveau dossier"}</h1>
          <p>{[project.address, classification?.category ? typeLabel(classification.type) : "", category ? categoryLabel(category) : "Catégorie à déterminer", classification?.category ? `${classification.total.toLocaleString("fr-FR")} personnes` : ""].filter(Boolean).join(", ")}</p>
        </div>
        <button type="button" className="outline-button" onClick={onEditProject}><Icon name="edit" />{project.name ? "Modifier le dossier" : "Renseigner le dossier"}</button>
      </header>

      <div className="next-step">
        <div><small>Prochaine étape</small><strong>{next.title}</strong><p>{next.text}</p></div>
        <button type="button" className="primary-button" onClick={() => onGo(next.view)}>{next.action}</button>
      </div>

      <div className="panel overview">
        <BuildingSection states={states} onGo={onGo} />
        <div className="tally">
          <div className="tally-bar" aria-hidden="true"><i className="nc" style={width(count.nc)} /><i className="ok" style={width(count.ok)} /><i className="info" style={width(count.other)} /></div>
          <dl>
            <div className="nc"><dt>Non conformes</dt><dd>{count.nc}</dd></div>
            <div className="ok"><dt>Conformes</dt><dd>{count.ok}</dd></div>
            <div className="info"><dt>Renseignées, sans verdict</dt><dd>{count.other}</dd></div>
            <div className="open"><dt>Sans réponse</dt><dd>{count.open}</dd></div>
          </dl>
        </div>
      </div>

      <div className="split">
        <section className="panel">
          <header><h2>Parties du contrôle</h2></header>
          <table className="data-table parts-table">
            <thead><tr><th>Partie</th><th>Réponses</th><th>État</th></tr></thead>
            <tbody>
              <tr><td><button type="button" className="row-link" onClick={() => onGo("classement")}>01 Classement</button><small>GN, PE 2</small></td><td className="muted">Effectif</td><td><Badge tone={states.classement.tone}>{states.classement.label}</Badge></td></tr>
              {parts.map((part) => {
                const progress = partProgress(reports[part.view]);
                return (
                  <tr key={part.view}>
                    <td><button type="button" className="row-link" onClick={() => onGo(part.view)}>{part.number} {part.title}</button><small>{part.subtitle.replace("Articles ", "")}</small></td>
                    <td>{notApplicable || !progress.total ? <span className="muted">Aucune question</span> : <span className="meter"><i><b style={{ width: `${(progress.answered / progress.total) * 100}%` }} /></i>{progress.answered} / {progress.total}</span>}</td>
                    <td><Badge tone={states[part.view].tone}>{states[part.view].label}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <header><h2>À traiter</h2>{openRows.length > 0 && <button type="button" className="text-button" onClick={() => onGo("suivi")}>Tout voir ({openRows.length})</button>}</header>
          {openRows.length === 0 ? <p className="muted">Aucun point à traiter pour l’instant.</p> : (
            <ul className="todo-list">
              {openRows.slice(0, 5).map((row) => (
                <li key={row.key}><button type="button" onClick={() => (row.kind === "nc" ? onGo(row.part, row.key) : onGo("suivi"))}><b>{row.article}</b><span>{row.text}</span>{row.due && <small className={isLate(row) ? "late" : ""}>{isLate(row) ? "En retard, " : "Pour le "}{shortDate(row.due)}</small>}</button></li>
              ))}
            </ul>
          )}
          <p className="last-visit">{lastVisit ? <>Dernière intervention : <b>{lastVisit.kind}</b>, {shortDate(lastVisit.date)}</> : "Aucune intervention notée au journal."}</p>
        </section>
      </div>
    </section>
  );
}
