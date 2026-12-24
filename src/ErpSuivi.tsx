import { useState, type FormEvent } from "react";
import type { QuestionNote, ReportItem } from "./coQuestions";
import { placeLabel, placeOptions, type BuildingModel } from "./buildingModel";
import type { ReportPart } from "./ErpReport";
import { usePersistentState } from "./persist";
import { Badge, Icon, Modal } from "./ui";

/* ------------------------------------------------------------------ */
/*  Suivi : non-conformités, actions correctives, réserves, journal    */
/*  Le suivi n’efface jamais un verdict : seule une nouvelle réponse   */
/*  dans le questionnaire peut rendre un point conforme.               */
/* ------------------------------------------------------------------ */

export type ActionStatus = "todo" | "doing" | "done";
export const ACTION_LABEL: Record<ActionStatus, string> = { todo: "À traiter", doing: "En cours", done: "Levée" };

/** Changements d’état successifs, du plus ancien au plus récent. */
export type HistoryEntry = { date: string; status: ActionStatus };
type Tracking = { status: ActionStatus; owner: string; due: string; note: string; place?: string; history?: HistoryEntry[] };
export type FollowUp = Tracking & { part: string; article: string; text: string };
export type Reserve = Tracking & { id: number; part: string; text: string };
export type JournalEntry = { id: number; date: string; kind: string; text: string };
export const JOURNAL_KINDS = ["Visite de chantier", "Réunion de chantier", "Point sur un sujet particulier"];

const isStatus = (value: unknown) => value === "todo" || value === "doing" || value === "done";
const extras = (item: Tracking) => (item.place === undefined || typeof item.place === "string")
  && (item.history === undefined || (Array.isArray(item.history) && item.history.every((entry) => !!entry && typeof entry.date === "string" && isStatus(entry.status))));
const strings = (item: object, keys: string[]) => keys.every((key) => typeof (item as Record<string, unknown>)[key] === "string");

export function useSuivi() {
  const [followUps, setFollowUps] = usePersistentState<Record<string, FollowUp>>("suivi.actions", {}, (stored) =>
    Object.values(stored).every((item) => !!item && isStatus(item.status) && strings(item, ["owner", "due", "note", "part", "article", "text"]) && extras(item)));
  const [reserves, setReserves] = usePersistentState<Reserve[]>("suivi.reserves", [], (stored) =>
    stored.every((item) => !!item && typeof item.id === "number" && isStatus(item.status) && strings(item, ["owner", "due", "note", "part", "text"]) && extras(item)));
  const [journal, setJournal] = usePersistentState<JournalEntry[]>("suivi.journal", [], (stored) =>
    stored.every((item) => !!item && typeof item.id === "number" && strings(item, ["date", "kind", "text"])));
  const [notes, setNotes] = usePersistentState<Record<string, QuestionNote>>("suivi.notes", {}, (stored) =>
    Object.values(stored).every((item) => !!item && strings(item, ["article", "label", "text"])));
  return { followUps, setFollowUps, reserves, setReserves, journal, setJournal, notes, setNotes };
}
export type Suivi = ReturnType<typeof useSuivi>;

export type SuiviRow = {
  key: string;
  kind: "nc" | "reserve" | "gone";
  part: string;
  article: string;
  text: string;
  detail: string;
  status: ActionStatus;
  owner: string;
  due: string;
  note: string;
  place: string;
  history: HistoryEntry[];
};

export const followKey = (view: string, item: ReportItem) => `${view}|${item.article}|${item.label}`;

/** « 7 m pour une exigence de 8 m » ne se comprend pas seul : on rappelle ce qui est mesuré. */
export const withSubject = (item: ReportItem) =>
  item.text?.startsWith("Non conforme : ") ? `${item.label} : ${item.text.slice(15)}` : item.text ?? item.label;

/** Réunit les non-conformités du questionnaire, les réserves saisies à la main et les points qui ne ressortent plus. */
export function suiviRows(parts: ReportPart[], reports: Record<string, ReportItem[]>, suivi: Suivi): SuiviRow[] {
  const seen = new Set<string>();
  const rows: SuiviRow[] = parts.flatMap((part) => (reports[part.view] ?? []).filter((item) => item.status === "nc").map((item): SuiviRow => {
    const key = followKey(part.view, item);
    seen.add(key);
    const follow = suivi.followUps[key];
    return {
      key, kind: "nc", part: part.view, article: item.article, text: withSubject(item), detail: `${item.label} ${item.answer ?? ""}`,
      status: follow?.status ?? "todo", owner: follow?.owner ?? "", due: follow?.due ?? "", note: follow?.note ?? "", place: follow?.place ?? "", history: follow?.history ?? [],
    };
  }));
  suivi.reserves.forEach((item) => rows.push({ ...item, place: item.place ?? "", history: item.history ?? [], key: `reserve-${item.id}`, kind: "reserve", article: "Réserve", detail: "" }));
  Object.entries(suivi.followUps).forEach(([key, item]) => {
    if (!seen.has(key)) rows.push({ ...item, place: item.place ?? "", history: item.history ?? [], key, kind: "gone", detail: "Ce point ne ressort plus du questionnaire." });
  });
  return rows;
}

export const shortDate = (value: string) => {
  const date = new Date(`${value}T12:00:00`);
  return !value || Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
};
const localToday = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const isLate = (row: { due: string; status: ActionStatus }) => row.status !== "done" && !!row.due && row.due < localToday();

const STATUS_TONE = { todo: "nc", doing: "check", done: "ok" } as const;

/** Liste des lieux connus du dossier. */
function PlaceSelect({ model, value }: { model: BuildingModel; value: string }) {
  const options = placeOptions(model);
  const groups = [...new Set(options.map((option) => option.group))];
  return (
    <select name="place" defaultValue={value}>
      <option value="">Tout l’établissement ou non précisé</option>
      {value && !options.some((option) => option.value === value) && <option value={value}>{placeLabel(model, value)}</option>}
      {groups.map((group) => <optgroup key={group} label={group}>{options.filter((option) => option.group === group).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</optgroup>)}
    </select>
  );
}

const nextId = (items: Array<{ id: number }>) => Math.max(0, ...items.map((item) => item.id)) + 1;
const submitForm = (event: FormEvent<HTMLFormElement>, action: (data: Record<string, string>) => void) => {
  event.preventDefault();
  action(Object.fromEntries([...new FormData(event.currentTarget)].map(([key, value]) => [key, String(value).trim()])));
};

/** Ajout d’une réserve, depuis le suivi ou depuis un niveau du schéma. */
export function ReserveModal({ parts, suivi, model, place = "", onClose, onToast }: { parts: ReportPart[]; suivi: Suivi; model: BuildingModel; place?: string; onClose: () => void; onToast: (text: string) => void }) {
  return (
    <Modal title="Ajouter une réserve" onClose={onClose}>
      <form className="form" onSubmit={(event) => submitForm(event, (data) => {
        suivi.setReserves((current) => [...current, { id: nextId(current), part: data.part, text: data.text, status: "todo", owner: data.owner, due: data.due, note: "", place: data.place, history: [{ date: localToday(), status: "todo" }] }]);
        onClose();
        onToast("Réserve ajoutée");
      })}>
        <p className="form-help">Pour un constat que le questionnaire ne prévoit pas.</p>
        <div className="form-grid">
          <label className="wide"><span>Réserve</span><textarea name="text" rows={3} required placeholder="Ex. : porte coupe-feu du local déchets bloquée ouverte" /></label>
          <label><span>Partie concernée</span><select name="part" defaultValue="general"><option value="general">Général</option>{parts.map((item) => <option key={item.view} value={item.view}>{item.number} {item.title}</option>)}</select></label>
          <label><span>Lieu</span><PlaceSelect model={model} value={place} /></label>
          <label><span>Responsable</span><input name="owner" /></label>
          <label><span>Échéance</span><input type="date" name="due" /></label>
        </div>
        <div className="modal-actions"><button type="button" className="outline-button" onClick={onClose}>Annuler</button><button type="submit" className="primary-button">Ajouter la réserve</button></div>
      </form>
    </Modal>
  );
}

type SortKey = "article" | "status" | "owner" | "due";
const STATUS_ORDER: Record<ActionStatus, number> = { todo: 0, doing: 1, done: 2 };

export function ErpSuivi({ rows, parts, suivi, model, onGo, onToast }: {
  model: BuildingModel;
  rows: SuiviRow[];
  parts: ReportPart[];
  suivi: Suivi;
  onGo: (view: string, rowKey?: string) => void;
  onToast: (text: string) => void;
}) {
  const [status, setStatus] = useState<ActionStatus | "all" | "late">("all");
  const [part, setPart] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "article", down: false });
  const [editing, setEditing] = useState<SuiviRow | null>(null);
  const [adding, setAdding] = useState<"reserve" | "journal" | null>(null);

  const partTitle = (view: string) => parts.find((item) => item.view === view)?.title ?? "Général";
  const live = rows.filter((row) => row.kind !== "gone");
  const search = query.trim().toLowerCase();
  const filtered = rows.filter((row) =>
    (status === "all" || (status === "late" ? isLate(row) : row.status === status && row.kind !== "gone"))
    && (part === "all" || row.part === part)
    && (!search || `${row.article} ${row.text} ${row.detail} ${row.owner} ${row.note} ${placeLabel(model, row.place)}`.toLowerCase().includes(search)));
  // « Article » garde l’ordre du contrôle. Sans date ou sans responsable, la ligne va à la fin.
  const compare: Record<SortKey, (a: SuiviRow, b: SuiviRow) => number> = {
    article: () => 0,
    status: (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
    owner: (a, b) => (a.owner || "\uffff").localeCompare(b.owner || "\uffff", "fr"),
    due: (a, b) => (a.due || "9999").localeCompare(b.due || "9999"),
  };
  const visible = [...filtered].sort(compare[sort.key]);
  if (sort.down) visible.reverse();
  const header = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : "none"}><button type="button" onClick={() => setSort({ key, down: sort.key === key ? !sort.down : false })}>{label}<Icon name="chevron" /></button></th>
  );
  const filters: Array<{ value: typeof status; label: string; count: number }> = [
    { value: "all", label: "Tout", count: rows.length },
    { value: "todo", label: "À traiter", count: live.filter((row) => row.status === "todo").length },
    { value: "doing", label: "En cours", count: live.filter((row) => row.status === "doing").length },
    { value: "done", label: "Levées", count: live.filter((row) => row.status === "done").length },
    { value: "late", label: "En retard", count: live.filter(isLate).length },
  ];

  const saveRow = (row: SuiviRow, fields: { status: ActionStatus; owner: string; due: string; note: string; place: string }) => {
    const history = fields.status === row.status && row.history.length ? row.history : [...row.history, { date: localToday(), status: fields.status }];
    const changes = { ...fields, history };
    if (row.kind === "reserve") {
      suivi.setReserves((current) => current.map((item) => (`reserve-${item.id}` === row.key ? { ...item, ...changes } : item)));
    } else {
      suivi.setFollowUps((current) => ({ ...current, [row.key]: { ...changes, part: row.part, article: row.article, text: row.text } }));
    }
    setEditing(null);
    onToast("Suivi enregistré");
  };
  const removeRow = (row: SuiviRow) => {
    if (row.kind === "reserve") suivi.setReserves((current) => current.filter((item) => `reserve-${item.id}` !== row.key));
    else suivi.setFollowUps((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== row.key)));
    setEditing(null);
    onToast(row.kind === "reserve" ? "Réserve supprimée" : "Suivi supprimé");
  };

  const journal = [...suivi.journal].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  return (
    <section className="page">
      <header className="page-head">
        <div><h1>Non-conformités et suivi</h1><p>Les écarts relevés par le questionnaire arrivent ici tout seuls. Notez qui corrige, pour quand, et ce que vous avez constaté.</p></div>
        <button type="button" className="outline-button" onClick={() => setAdding("reserve")}><Icon name="plus" />Ajouter une réserve</button>
      </header>

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Filtrer par état">
          {filters.map((filter) => (
            <button type="button" key={filter.value} aria-pressed={status === filter.value} onClick={() => setStatus(filter.value)}>{filter.label} <b>{filter.count}</b></button>
          ))}
        </div>
        <select aria-label="Filtrer par partie" value={part} onChange={(event) => setPart(event.target.value)}>
          <option value="all">Toutes les parties</option>
          {parts.map((item) => <option key={item.view} value={item.view}>{item.number} {item.title}</option>)}
          <option value="general">Général</option>
        </select>
        <label className="search-field"><Icon name="search" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Article, mot, responsable" aria-label="Rechercher dans le suivi" /></label>
      </div>

      {visible.length === 0 ? (
        <div className="empty">
          <strong>{rows.length ? "Aucun point ne correspond à ces filtres" : "Aucune non-conformité relevée"}</strong>
          <p>{rows.length ? "Élargissez la recherche ou revenez à « Tout »." : "Cela ne veut pas dire que l’établissement est conforme : vérifiez que toutes les parties sont terminées."}</p>
          {rows.length > 0 && <button type="button" className="outline-button" onClick={() => { setStatus("all"); setPart("all"); setQuery(""); }}>Effacer les filtres</button>}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table suivi-table">
            <thead><tr>{header("article", "Article")}<th>Constat</th><th>Lieu</th>{header("status", "État")}{header("owner", "Responsable")}{header("due", "Échéance")}<th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.key} className={row.kind === "gone" ? "gone" : ""}>
                  <td><b>{row.article}</b><small>{partTitle(row.part)}</small></td>
                  <td><strong>{row.text}</strong>{row.note && <small>Observation : {row.note}</small>}{row.kind === "gone" && <small>{row.detail}</small>}</td>
                  <td data-label="Lieu">{placeLabel(model, row.place) || <span className="muted">Non précisé</span>}</td>
                  <td>{row.kind === "gone" ? <Badge tone="info">Plus relevée</Badge> : (
                    <select className={`status-select ${STATUS_TONE[row.status]}`} aria-label={`État : ${row.text}`} value={row.status} onChange={(event) => saveRow(row, { status: event.target.value as ActionStatus, owner: row.owner, due: row.due, note: row.note, place: row.place })}>
                      {(Object.keys(ACTION_LABEL) as ActionStatus[]).map((value) => <option key={value} value={value}>{ACTION_LABEL[value]}</option>)}
                    </select>
                  )}</td>
                  <td data-label="Responsable">{row.owner || <span className="muted">Non désigné</span>}</td>
                  <td data-label="Échéance" className={isLate(row) ? "late" : ""}>{shortDate(row.due) || <span className="muted">Sans date</span>}{isLate(row) && <small>En retard</small>}</td>
                  <td className="row-actions">
                    <button type="button" className="outline-button small" onClick={() => setEditing(row)} aria-label={`Suivre : ${row.text}`}><Icon name="edit" />Suivre</button>
                    {row.kind === "nc" && <button type="button" className="text-button" onClick={() => onGo(row.part, row.key)}>Voir la question</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="panel journal">
        <header><div><h2>Journal des interventions</h2><p>Visites, réunions de chantier et points particuliers. Il figure au rapport.</p></div><button type="button" className="outline-button" onClick={() => setAdding("journal")}><Icon name="plus" />Ajouter une intervention</button></header>
        {journal.length === 0 ? <p className="muted">Aucune intervention notée.</p> : (
          <ol className="timeline">
            {journal.map((entry) => (
              <li key={entry.id}>
                <time dateTime={entry.date}>{shortDate(entry.date)}</time>
                <div><strong>{entry.kind}</strong><p>{entry.text}</p></div>
                <button type="button" className="icon-button" aria-label={`Supprimer l’intervention du ${shortDate(entry.date)}`} onClick={() => { suivi.setJournal((current) => current.filter((item) => item.id !== entry.id)); onToast("Intervention supprimée"); }}><Icon name="trash" /></button>
              </li>
            ))}
          </ol>
        )}
      </section>

      {editing && (
        <Modal title={editing.kind === "reserve" ? "Suivre la réserve" : `Suivre ${editing.article}`} onClose={() => setEditing(null)}>
          <form className="form" onSubmit={(event) => submitForm(event, (data) => saveRow(editing, { status: data.status as ActionStatus, owner: data.owner, due: data.due, note: data.note, place: data.place }))}>
            <p className="form-context">{editing.text}</p>
            <fieldset className="radio-row"><legend>État de l’action corrective</legend>
              {(Object.keys(ACTION_LABEL) as ActionStatus[]).map((value) => <label key={value}><input type="radio" name="status" value={value} defaultChecked={editing.status === value} />{ACTION_LABEL[value]}</label>)}
            </fieldset>
            <div className="form-grid">
              <label><span>Responsable</span><input name="owner" defaultValue={editing.owner} placeholder="Entreprise, exploitant…" /></label>
              <label><span>Échéance</span><input type="date" name="due" defaultValue={editing.due} /></label>
              <label className="wide"><span>Lieu dans l’établissement</span><PlaceSelect model={model} value={editing.place} /></label>
              <label className="wide"><span>Observation</span><textarea name="note" rows={3} defaultValue={editing.note} placeholder="Constat sur place, document attendu, action demandée…" /></label>
            </div>
            {editing.history.length > 0 && <p className="form-help">Historique : {editing.history.map((entry) => `${ACTION_LABEL[entry.status].toLowerCase()} le ${shortDate(entry.date)}`).join(", ")}.</p>}
            {editing.kind === "nc" && <p className="form-help">« Levée » note que la correction est faite. Pour que le point devienne conforme, changez aussi la réponse dans le questionnaire.</p>}
            <div className="modal-actions">
              {(editing.kind === "reserve" || suivi.followUps[editing.key]) && <button type="button" className="text-button danger" onClick={() => removeRow(editing)}>{editing.kind === "reserve" ? "Supprimer la réserve" : "Supprimer ce suivi"}</button>}
              <button type="button" className="outline-button" onClick={() => setEditing(null)}>Annuler</button>
              <button type="submit" className="primary-button">Enregistrer</button>
            </div>
          </form>
        </Modal>
      )}

      {adding === "reserve" && <ReserveModal parts={parts} suivi={suivi} model={model} onClose={() => setAdding(null)} onToast={onToast} />}

      {adding === "journal" && (
        <Modal title="Ajouter une intervention" onClose={() => setAdding(null)}>
          <form className="form" onSubmit={(event) => submitForm(event, (data) => {
            suivi.setJournal((current) => [...current, { id: nextId(current), date: data.date, kind: data.kind, text: data.text }]);
            setAdding(null);
            onToast("Intervention ajoutée");
          })}>
            <div className="form-grid">
              <label><span>Date</span><input type="date" name="date" required defaultValue={localToday()} /></label>
              <label><span>Nature</span><select name="kind">{JOURNAL_KINDS.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
              <label className="wide"><span>Résumé</span><textarea name="text" rows={3} required placeholder="Personnes présentes, zones vues, décisions prises…" /></label>
            </div>
            <div className="modal-actions"><button type="button" className="outline-button" onClick={() => setAdding(null)}>Annuler</button><button type="submit" className="primary-button">Ajouter l’intervention</button></div>
          </form>
        </Modal>
      )}
    </section>
  );
}
