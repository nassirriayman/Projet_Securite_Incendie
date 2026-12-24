import { useMemo, useState } from "react";
import { BuildingView, ZONE_INFO, levelChoices, placeKey, type Place, type ViewMode, type ZoneState } from "./BuildingView";
import { describeVolume, levelLabel, volumeName, volumesOf, type BuildingModel } from "./buildingModel";
import type { ReportItem } from "./coQuestions";
import { categoryLabel, partProgress, typeLabel, type ErpProject, type ReportPart } from "./ErpReport";
import type { ErpClassification } from "./ErpWorkspace";
import { ACTION_LABEL, isLate, shortDate, type JournalEntry, type SuiviRow } from "./ErpSuivi";
import { Badge, Icon, type BadgeTone } from "./ui";

type Article = { id: string; anchor: string; code: string; title: string };
export type DashboardPart = ReportPart & { articles: Article[] };

/**
 * État d’une partie, tiré uniquement des réponses. L’ordre compte : un écart passe avant tout,
 * et le vert n’apparaît que si toute la partie est répondue sans écart.
 */
export function partState(items: ReportItem[] = [], notApplicable = false): ZoneState {
  const progress = partProgress(items);
  const badge = `${progress.answered}/${progress.total}`;
  if (notApplicable) return { tone: "open", label: "Sans objet", badge: "–" };
  if (progress.nc) return { tone: "nc", label: `${progress.nc} non-conformité${progress.nc > 1 ? "s" : ""}`, badge: `${progress.nc} NC` };
  if (progress.alerts) return { tone: "check", label: "À vérifier", badge: "À vérifier" };
  if (!progress.answered) return { tone: "open", label: "Sans réponse", badge };
  if (!progress.complete) return { tone: "info", label: "En cours, sans écart à ce stade", badge };
  return items.some((item) => item.status === "ok") ? { tone: "ok", label: "Conforme sur les points répondus", badge: "Conforme" } : { tone: "info", label: "Renseignée, sans verdict", badge };
}

export function classState(classification: ErpClassification | null): ZoneState {
  if (classification?.alerts?.length) return { tone: "check", label: "À vérifier", badge: "À vérifier" };
  if (classification?.category) return { tone: "info", label: categoryLabel(classification.category), badge: categoryLabel(classification.category).replace("catégorie", "cat.") };
  return { tone: "open", label: "À déterminer", badge: "–" };
}

/** Parties qui se contrôlent à un niveau donné. Sert à filtrer l’affichage, pas à juger. */
const viewsAt = (level: string) => {
  if (level === "t") return ["couverture", "structure"];
  if (level === "c") return ["structure", "distribution", "couverture"];
  if (Number(level) < 0) return ["structure", "distribution"];
  return level === "0" ? ["classement", "construction", "isolement", "structure", "facade", "distribution"] : ["isolement", "structure", "facade", "distribution"];
};

const LEGEND: Array<{ tone: BadgeTone; label: string }> = [
  { tone: "ok", label: "Conforme" }, { tone: "nc", label: "Non-conformité" }, { tone: "check", label: "À vérifier" }, { tone: "info", label: "Renseigné sans verdict" }, { tone: "open", label: "Sans réponse" },
];

export function ErpDashboard({ project, classification, category, parts, reports, rows, journal, model, states, selected, onSelect, onGo, onEditProject, onConfigure, onAddReserve }: {
  project: ErpProject;
  classification: ErpClassification | null;
  category?: number;
  parts: DashboardPart[];
  reports: Record<string, ReportItem[]>;
  rows: SuiviRow[];
  journal: JournalEntry[];
  model: BuildingModel;
  states: Record<string, ZoneState>;
  /** Partie sélectionnée, partagée avec le menu latéral. */
  selected: string | null;
  onSelect: (view: string | null) => void;
  onGo: (view: string, target?: { rowKey?: string; question?: string; anchor?: string }) => void;
  onEditProject: () => void;
  onConfigure: () => void;
  onAddReserve: (place: string) => void;
}) {
  const volumes = volumesOf(model);
  const known = model.configured && volumes.some((volume) => volume.floors !== null);
  // Sans configuration, la vue simplifiée est la plus juste ; dès qu’elle existe, la vue détaillée.
  const [chosenMode, setChosenMode] = useState<ViewMode | null>(null);
  const mode = chosenMode ?? (known ? "detail" : "simple");
  const [zoom, setZoom] = useState(1);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [chosenVolume, setChosenVolume] = useState<string | null>(null);
  const volume = volumes.find((item) => item.id === chosenVolume) ?? volumes[0];
  const [chosenLevel, setChosenLevel] = useState<Place | null>(null);
  const levels = levelChoices(volume);
  const place = mode === "level" && chosenLevel && volumes.some((item) => item.id === chosenLevel.volume && levelChoices(item).some((level) => level.level === chosenLevel.level)) ? chosenLevel : null;

  const notApplicable = category === 5;
  const all = notApplicable ? [] : parts.flatMap((part) => reports[part.view] ?? []);
  const total = partProgress(all);
  const questions = all.filter((item) => item.kind === "question");
  const alerts = total.alerts + (classification?.alerts?.length ?? 0);
  const count = {
    ok: questions.filter((item) => item.status === "ok").length,
    nc: total.nc,
    other: questions.filter((item) => item.answer !== null && item.status !== "ok" && item.status !== "nc").length,
    open: total.total - total.answered,
  };
  const percent = total.total ? Math.round((total.answered / total.total) * 100) : 0;
  const live = rows.filter((row) => row.kind !== "gone");
  const openRows = live.filter((row) => row.status !== "done");
  const pins = useMemo(() => {
    const result: Record<string, number> = {};
    rows.forEach((row) => {
      if (row.kind === "gone" || row.status === "done" || !row.place) return;
      const key = row.place.split("/").slice(0, 2).join("/");
      result[key] = (result[key] ?? 0) + 1;
    });
    return result;
  }, [rows]);

  const selectView = (view: string) => { setChosenLevel(null); onSelect(selected === view ? null : view); };
  const selectPlace = (next: Place) => {
    onSelect(null);
    setChosenMode("level");
    setChosenVolume(next.volume);
    setChosenLevel(place && placeKey(place) === placeKey(next) ? null : next);
  };
  const changeMode = (next: ViewMode) => {
    setChosenMode(next);
    setZoom(1);
    if (next === "level") onSelect(null); else setChosenLevel(null);
  };
  const describe = ({ view, place: target }: { view?: string; place?: Place }) => {
    if (target) {
      const here = pins[placeKey(target)] ?? 0;
      return [levelLabel(target.level), ...(volumes.length > 1 ? [volumeName(model, target.volume)] : []), here ? `${here} point${here > 1 ? "s" : ""} à traiter ici` : "Aucun point localisé ici"];
    }
    if (!view) return [];
    const progress = partProgress(reports[view]);
    return [`${ZONE_INFO[view].number} ${parts.find((part) => part.view === view)?.title ?? ZONE_INFO[view].title}`, states[view].label, ...(view !== "classement" && !notApplicable && progress.total ? [`${progress.answered} réponse${progress.answered > 1 ? "s" : ""} sur ${progress.total}`] : [])];
  };

  const next = (() => {
    const classAlerts = classification?.alerts?.length ?? 0;
    if (!category || classAlerts) return { title: classAlerts ? "Corriger le classement" : "Classer l’établissement", text: classAlerts ? classification?.alerts?.[0] ?? "" : "Le type et l’effectif donnent la catégorie. Toutes les exigences en dépendent.", action: "Ouvrir le classement", go: () => onGo("classement") };
    if (notApplicable) return { title: "Imprimer le rapport", text: "En 5ᵉ catégorie, les articles CO ne s’appliquent pas : l’établissement relève des articles PE.", action: "Ouvrir le rapport", go: () => onGo("rapport") };
    const alert = parts.find((part) => partProgress(reports[part.view]).alerts);
    if (alert) return { title: `Lever un point dans ${alert.title}`, text: reports[alert.view]?.find((item) => item.status === "alert")?.text ?? "", action: "Voir le point", go: () => onGo(alert.view) };
    const part = parts.find((item) => !partProgress(reports[item.view]).complete);
    if (part) {
      const progress = partProgress(reports[part.view]);
      const left = progress.total - progress.answered;
      const question = reports[part.view]?.find((item) => item.kind === "question" && item.answer === null);
      return { title: `${progress.answered ? "Continuer" : "Commencer"} ${part.title}`, text: question ? `${question.article} : ${question.label}${left > 1 ? ` (${left} questions affichées sans réponse)` : ""}` : part.subtitle, action: progress.answered ? "Continuer" : "Commencer", go: () => onGo(part.view, { question: question?.id }) };
    }
    if (openRows.length) return { title: "Suivre les non-conformités", text: `${openRows.length} point${openRows.length > 1 ? "s" : ""} à traiter avant de conclure.`, action: "Ouvrir le suivi", go: () => onGo("suivi") };
    return { title: "Imprimer le rapport", text: "Toutes les questions affichées ont une réponse.", action: "Ouvrir le rapport", go: () => onGo("rapport") };
  })();

  const partRow = (view: string, active = false) => {
    const part = parts.find((item) => item.view === view);
    const progress = partProgress(reports[view]);
    return (
      <li key={view}>
        <button type="button" className={`part-row tone-${states[view].tone} ${active ? "active" : ""}`} aria-pressed={active} onClick={() => { if (mode === "level") changeMode(known ? "detail" : "simple"); selectView(view); }}>
          <i className="tone-mark" aria-hidden="true" />
          <span>{ZONE_INFO[view].number} {part?.title ?? "Classement"}</span>
          {part && !notApplicable && progress.total > 0 ? <span className="meter"><i><b style={{ width: `${(progress.answered / progress.total) * 100}%` }} /></i></span> : <span />}
          <em>{states[view].badge}</em>
        </button>
      </li>
    );
  };

  /* ---------- Panneau de droite ---------- */

  const pointList = (items: SuiviRow[]) => (
    <ul className="point-list">
      {items.map((row) => (
        <li key={row.key}>
          <button type="button" onClick={() => (row.kind === "nc" ? onGo(row.part, { rowKey: row.key }) : onGo("suivi"))}>
            <b>{row.article}</b><span>{row.text}</span>
            <small className={isLate(row) ? "late" : ""}>{ACTION_LABEL[row.status]}{row.due && `, ${isLate(row) ? "en retard depuis le" : "pour le"} ${shortDate(row.due)}`}</small>
          </button>
        </li>
      ))}
    </ul>
  );

  const generalPanel = (
    <>
      <h2>Avancement</h2>
      {notApplicable ? <p className="panel-note">5ᵉ catégorie : les articles CO ne s’appliquent pas à cet établissement.</p> : (
        <>
          <p className="headline"><strong>{percent} %</strong><span>{total.answered} contrôle{total.answered > 1 ? "s" : ""} renseigné{total.answered > 1 ? "s" : ""}, {count.open} restant{count.open > 1 ? "s" : ""}</span></p>
          <div className="tally-bar" aria-hidden="true">{([["nc", count.nc], ["ok", count.ok], ["info", count.other]] as const).map(([tone, value]) => value > 0 && <i key={tone} className={tone} style={{ width: `${(value / total.total) * 100}%` }} />)}</div>
          <dl className="tally">
            <div className="nc"><dt>Non conformes</dt><dd>{count.nc}</dd></div>
            <div className="ok"><dt>Conformes</dt><dd>{count.ok}</dd></div>
            <div className="info"><dt>Sans verdict</dt><dd>{count.other}</dd></div>
            <div className="open"><dt>Sans réponse</dt><dd>{count.open}</dd></div>
          </dl>
          {alerts > 0 && <p className="panel-note check"><Icon name="alert" />{alerts} point{alerts > 1 ? "s" : ""} à vérifier avant de conclure.</p>}
        </>
      )}
      <h3>Par partie</h3>
      <ul className="part-list">{["classement", ...parts.map((part) => part.view)].map((view) => partRow(view))}</ul>
    </>
  );

  const viewPanel = selected && (() => {
    const part = parts.find((item) => item.view === selected);
    const items = notApplicable ? [] : reports[selected] ?? [];
    const progress = partProgress(items);
    const firstOpen = items.find((item) => item.kind === "question" && item.answer === null);
    const points = openRows.filter((row) => row.part === selected);
    const notes = items.filter((item) => item.kind === "note");
    return (
      <>
        <button type="button" className="text-button back-link" onClick={() => onSelect(null)}><Icon name="back" />Toutes les parties</button>
        <h2>{ZONE_INFO[selected].number} {part?.title ?? "Classement"}</h2>
        <p className="panel-state"><Badge tone={states[selected].tone}>{states[selected].label}</Badge></p>
        {selected === "classement" ? (
          <>
            {classification?.category ? (
              <dl className="facts">
                <div><dt>Type</dt><dd>{typeLabel(classification.type)}</dd></div>
                <div><dt>Effectif retenu</dt><dd>{classification.total.toLocaleString("fr-FR")} personnes</dd></div>
                <div><dt>Catégorie calculée</dt><dd>{categoryLabel(classification.category)}</dd></div>
              </dl>
            ) : <p className="panel-note">Le type et l’effectif donnent la catégorie. Toutes les exigences en dépendent.</p>}
            {classification?.alerts?.map((alert) => <p className="panel-note check" key={alert}><Icon name="alert" />{alert}</p>)}
          </>
        ) : notApplicable ? <p className="panel-note">Sans objet en 5ᵉ catégorie.</p> : (
          <>
            <p className="meter-line"><span className="meter"><i><b style={{ width: `${progress.total ? (progress.answered / progress.total) * 100 : 0}%` }} /></i></span>{progress.answered} sur {progress.total} question{progress.total > 1 ? "s" : ""} affichée{progress.total > 1 ? "s" : ""}</p>
            {notes.filter((note) => note.status === "alert").map((note) => <p className="panel-note check" key={note.text}><Icon name="alert" />{note.text}</p>)}
            <h3>Articles</h3>
            <ul className="article-list">
              {part?.articles.map((article) => {
                const own = items.filter((item) => item.section === article.id);
                const state = partProgress(own);
                return (
                  <li key={article.id}><button type="button" onClick={() => onGo(selected, { anchor: article.anchor })}>
                    <b>{article.code}</b><span>{article.title}</span>
                    {state.nc ? <em className="nc">{state.nc} NC</em> : <em>{state.total ? `${state.answered}/${state.total}` : "–"}</em>}
                  </button></li>
                );
              })}
            </ul>
          </>
        )}
        {points.length > 0 && <><h3>Points à traiter</h3>{pointList(points.slice(0, 4))}{points.length > 4 && <button type="button" className="text-button" onClick={() => onGo("suivi")}>Voir les {points.length} points</button>}</>}
        <div className="panel-actions">
          <button type="button" className="primary-button" onClick={() => onGo(selected, { question: firstOpen?.id })}>{selected === "classement" ? "Ouvrir le classement" : firstOpen && progress.answered ? "Reprendre le contrôle" : firstOpen ? "Commencer le contrôle" : "Ouvrir la partie"}</button>
        </div>
      </>
    );
  })();

  const levelPanel = mode === "level" && (() => {
    if (!place) {
      return (
        <>
          <h2>{volumes.length > 1 ? volumeName(model, volume.id) : "Niveaux du bâtiment"}</h2>
          <p className="panel-note">{describeVolume(volume)}.</p>
          <p className="panel-note">Choisissez un niveau sur le schéma ou dans la liste.</p>
          <ul className="article-list">
            {levels.map((level) => {
              const here = pins[`${volume.id}/${level.level}`] ?? 0;
              return <li key={level.level}><button type="button" onClick={() => selectPlace({ volume: volume.id, level: level.level })}><b>{level.short}</b><span>{volume.tiers.includes(level.level) ? "Occupé par un tiers" : level.label}</span>{here ? <em className="nc">{here}</em> : <em>–</em>}</button></li>;
            })}
          </ul>
        </>
      );
    }
    const key = placeKey(place);
    const target = volumes.find((item) => item.id === place.volume) ?? volume;
    const here = live.filter((row) => row.place === key || row.place?.startsWith(`${key}/`));
    const zones = target.zones.filter((zone) => zone.level === place.level && zone.name);
    return (
      <>
        <button type="button" className="text-button back-link" onClick={() => setChosenLevel(null)}><Icon name="back" />Tous les niveaux</button>
        <h2>{levelLabel(place.level)}</h2>
        {volumes.length > 1 && <p className="panel-note">{volumeName(model, place.volume)}</p>}
        {target.tiers.includes(place.level) && <p className="panel-note">Niveau occupé par un tiers.</p>}
        {zones.length > 0 && <p className="panel-note">Zones : {zones.map((zone) => zone.name).join(", ")}.</p>}
        <h3>Points localisés ici</h3>
        {here.length ? pointList(here) : <p className="panel-note">Aucun. Pour placer une non-conformité ici, indiquez son lieu dans le suivi.</p>}
        <button type="button" className="outline-button small" onClick={() => onAddReserve(key)}><Icon name="plus" />Ajouter une réserve ici</button>
        <h3>Parties à contrôler à ce niveau</h3>
        <ul className="part-list">{viewsAt(place.level).map((view) => partRow(view))}</ul>
        <p className="panel-note">Les réponses du questionnaire valent pour tout l’établissement, pas pour ce niveau seul.</p>
      </>
    );
  })();

  const configItems = model.missing.filter((item) => item.target === "config");
  const askItems = model.missing.filter((item) => item.target !== "config");
  const lastVisits = [...journal].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, 3);
  const urgent = [...openRows].sort((a, b) => Number(isLate(b)) - Number(isLate(a)) || (a.due || "9999").localeCompare(b.due || "9999"));

  return (
    <section className="page dashboard">
      <header className="page-head">
        <div>
          <h1>{project.name || "Nouveau dossier"}</h1>
          <p>{[project.address, classification?.category ? typeLabel(classification.type) : "", category ? categoryLabel(category) : "Catégorie à déterminer", classification?.category ? `${classification.total.toLocaleString("fr-FR")} personnes` : "", model.configured && volumes.length === 1 ? describeVolume(volumes[0]) : volumes.length > 1 ? `${model.buildings.length > 1 ? `${model.buildings.length} bâtiments` : `${volumes.length} ailes`}` : ""].filter(Boolean).join(", ")}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="outline-button" onClick={onEditProject}><Icon name="edit" />Dossier</button>
          <button type="button" className="outline-button" onClick={onConfigure}><Icon name="erp" />Configurer le bâtiment</button>
        </div>
      </header>

      <div className="next-step">
        <div><small>Prochaine étape</small><strong>{next.title}</strong><p>{next.text}</p></div>
        <button type="button" className="primary-button" onClick={next.go}>{next.action}</button>
      </div>

      <div className="cockpit">
        <section className="viewer" aria-label="Schéma du bâtiment">
          <div className="viewer-bar">
            <div className="segmented" role="group" aria-label="Type de vue">
              {([["simple", "Simplifiée"], ["detail", "Détaillée"], ["level", "Par niveau"]] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => changeMode(value)}>{label}</button>)}
            </div>
            {mode !== "level" && <button type="button" className={`toggle-button ${onlyIssues ? "on" : ""}`} aria-pressed={onlyIssues} onClick={() => setOnlyIssues(!onlyIssues)}>Écarts seulement</button>}
            {mode === "level" && volumes.length > 1 && (
              <select aria-label="Bâtiment ou aile" value={volume.id} onChange={(event) => { setChosenVolume(event.target.value); setChosenLevel(null); setZoom(1); }}>
                {volumes.map((item) => <option key={item.id} value={item.id}>{volumeName(model, item.id)}</option>)}
              </select>
            )}
            <div className="zoom" role="group" aria-label="Zoom">
              <button type="button" onClick={() => setZoom(Math.max(1, zoom / 1.4))} disabled={zoom <= 1} aria-label="Dézoomer">−</button>
              <button type="button" onClick={() => setZoom(1)} aria-label="Revenir à la vue entière">{Math.round(zoom * 100)} %</button>
              <button type="button" onClick={() => setZoom(Math.min(5, zoom * 1.4))} disabled={zoom >= 5} aria-label="Zoomer">+</button>
            </div>
          </div>
          <div className="viewer-stage">
            {mode === "level" && (
              <div className="level-picker" role="group" aria-label="Niveau">
                {levels.map((level) => {
                  const here = pins[`${volume.id}/${level.level}`] ?? 0;
                  const active = place?.volume === volume.id && place.level === level.level;
                  return <button type="button" key={level.level} aria-pressed={active} aria-label={`${level.label}${here ? `, ${here} point(s)` : ""}`} onClick={() => selectPlace({ volume: volume.id, level: level.level })}>{level.short}{here > 0 && <em>{here}</em>}</button>;
                })}
              </div>
            )}
            <BuildingView model={model} states={states} mode={mode} selected={selected} place={place} focusVolume={volume.id} onlyIssues={onlyIssues && mode !== "level"} pins={pins} zoom={zoom} onZoom={setZoom} onSelect={selectView} onSelectPlace={selectPlace} describe={describe} />
          </div>
          <footer>
            <ul className="legend">
              {LEGEND.map((item) => <li key={item.tone} className={`tone-${item.tone}`}><i className="tone-mark" />{item.label}</li>)}
              <li className="todo"><i className="tone-mark" />Pointillés : à préciser</li>
            </ul>
            <p>Schéma de repérage, sans échelle. Une zone est verte quand toute la partie est répondue sans écart.</p>
          </footer>
          {(model.missing.length > 0 || model.conflicts.length > 0) && (
            <div className="viewer-missing">
              {model.conflicts.map((conflict) => <p className="conflict" key={conflict}><Icon name="alert" />{conflict} <button type="button" className="text-button" onClick={onConfigure}>Vérifier</button></p>)}
              {configItems.length > 0 && <p><b>À préciser dans la configuration :</b> {configItems.map((item) => item.text).join(", ")}. <button type="button" className="text-button" onClick={onConfigure}>Compléter</button></p>}
              {askItems.length > 0 && !notApplicable && <p><b>À répondre dans le questionnaire :</b> {askItems.map((item, index) => <span key={item.text}>{index > 0 && ", "}<button type="button" className="text-button" onClick={() => { if (item.target !== "config") onGo(item.target.view, { question: item.target.question }); }}>{item.text}</button></span>)}.</p>}
            </div>
          )}
        </section>

        <aside className="cockpit-panel" aria-label="Détail" aria-live="polite" key={`${selected}-${place ? placeKey(place) : mode === "level"}`}>
          {viewPanel || levelPanel || generalPanel}
        </aside>
      </div>

      <div className="split">
        <section className="panel">
          <header><h2>Points à traiter</h2>{openRows.length > 0 && <button type="button" className="text-button" onClick={() => onGo("suivi")}>Tout voir ({openRows.length})</button>}</header>
          {urgent.length === 0 ? <p className="muted">Aucun point à traiter pour l’instant.</p> : pointList(urgent.slice(0, 5))}
        </section>
        <section className="panel">
          <header><h2>Dernières interventions</h2><button type="button" className="text-button" onClick={() => onGo("suivi")}>Ouvrir le journal</button></header>
          {lastVisits.length === 0 ? <p className="muted">Aucune intervention notée au journal.</p> : <ul className="visit-list">{lastVisits.map((visit) => <li key={visit.id}><time dateTime={visit.date}>{shortDate(visit.date)}</time><div><b>{visit.kind}</b><p>{visit.text}</p></div></li>)}</ul>}
        </section>
      </div>
    </section>
  );
}
