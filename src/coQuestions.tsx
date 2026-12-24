import { createContext, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { usePersistentState } from "./persist";
import { Badge, Icon, type BadgeTone } from "./ui";

/* ------------------------------------------------------------------ */
/*  Moteur de questions partagé par les parties ERP (CO 1 à CO 10…)    */
/* ------------------------------------------------------------------ */

export type Status = "ok" | "nc" | "todo" | "info";
export type Answer = number | string | undefined;
export type Option = { value: string; label: string };

export type Question<S extends string = string> = {
  id: string;
  section: S;
  article: string;
  label: string;
  hint?: string;
  kind: "number" | "yesno" | "choice" | "select";
  unit?: string;
  options?: Option[];
  nested?: boolean;
  result?: { status: Status; text: string };
};

export type NumberRule = {
  test: (value: number) => boolean;
  expected: string;
  /** Statut affiché si la règle n’est pas respectée (par défaut : non conforme). */
  failStatus?: Status;
  failText?: string;
  /** Force l’état « en attente » quand une donnée liée manque. */
  pending?: boolean;
};

export type QuestionOptions<S extends string> = { hint?: string; nested?: boolean; section?: S };

export const fmt = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

/** Réponses du questionnaire, enregistrées automatiquement. Un clic sur la réponse déjà choisie l’efface. */
export function useAnswers(storageKey: string, initial: Record<string, Answer> = {}) {
  const [answers, setAnswers] = usePersistentState<Record<string, Answer>>(storageKey, initial, (stored) =>
    Object.values(stored).every((value) => typeof value === "string" || (typeof value === "number" && Number.isFinite(value))));
  const onAnswer = (id: string, value: Answer) =>
    setAnswers((current) => {
      const next = { ...current };
      if (value === undefined) delete next[id];
      else next[id] = value;
      return next;
    });
  return [answers, onAnswer] as const;
}

export function createBuilder<S extends string>(section: S, answers: Record<string, Answer>) {
  const questions: Question<S>[] = [];
  const num = (id: string) => (typeof answers[id] === "number" ? (answers[id] as number) : undefined);
  const str = (id: string) => (typeof answers[id] === "string" ? (answers[id] as string) : undefined);

  const number = (id: string, article: string, label: string, unit: string, rule?: NumberRule, opts: QuestionOptions<S> = {}) => {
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
    opts: QuestionOptions<S> & {
      expect?: "yes" | "no"; nc?: string; ok?: string;
      okYes?: string; okNo?: string; infoYes?: string; infoNo?: string;
    } = {},
  ) => {
    const value = str(id) as "yes" | "no" | undefined;
    let result: Question["result"];
    if (value && opts.expect) {
      result = value === opts.expect ? { status: "ok", text: opts.ok ?? "Conforme" } : { status: "nc", text: opts.nc ?? "Non conforme" };
    } else if (value === "yes" && opts.okYes) {
      result = { status: "ok", text: opts.okYes };
    } else if (value === "no" && opts.okNo) {
      result = { status: "ok", text: opts.okNo };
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
    opts: QuestionOptions<S> & { select?: boolean; results?: Record<string, { status: Status; text: string }> } = {},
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

/** Observations écrites par le vérificateur, question par question. */
export type QuestionNote = { article: string; label: string; text: string };
type NotesValue = { notes: Record<string, QuestionNote>; setNote: (id: string, note: QuestionNote | null) => void };
export const QuestionNotes = createContext<NotesValue | null>(null);

function NoteField({ question }: { question: Question }) {
  const context = useContext(QuestionNotes);
  const [open, setOpen] = useState(false);
  if (!context) return null;
  const note = context.notes[question.id]?.text ?? "";
  if (!open && !note) {
    return <button type="button" className="note-button" aria-label={`Ajouter une observation : ${question.label}`} title="Ajouter une observation" onClick={() => setOpen(true)}><Icon name="edit" /></button>;
  }
  return (
    <label className="note-field">
      <span>Observation</span>
      <textarea
        rows={2} value={note} autoFocus={open} placeholder="Constat sur place, document vu, point à confirmer…"
        onChange={(event) => context.setNote(question.id, { article: question.article, label: question.label, text: event.target.value })}
        onBlur={() => { if (!note.trim()) { context.setNote(question.id, null); setOpen(false); } }}
      />
    </label>
  );
}

const RESULT_BADGE: Record<Status, { tone: BadgeTone; label: string }> = {
  ok: { tone: "ok", label: "Conforme" },
  nc: { tone: "nc", label: "Non conforme" },
  info: { tone: "info", label: "À noter" },
  todo: { tone: "open", label: "Exigence" },
};
/** Le badge dit déjà le verdict : on ne le répète pas dans la phrase. */
const withoutVerdict = (text: string) => {
  const rest = text.replace(/^(Non conforme : |Conforme — |Conforme$|Exigence : |exigence : )/, "").replace(/^exigence : /, "");
  return rest.charAt(0).toUpperCase() + rest.slice(1);
};

export function QuestionList({
  questions,
  answers,
  onAnswer,
}: {
  questions: Question[];
  answers: Record<string, Answer>;
  onAnswer: (id: string, value: Answer) => void;
}) {
  let index = 0;
  const listId = useId();
  return (
    <div className="co-questions">
      {questions.map((question) => {
        if (!question.nested) index += 1;
        const value = answers[question.id];
        const titleId = `${listId}-${question.id}`;
        return (
          <div className={`co-q ${question.nested ? "nested" : ""}`} data-key={question.id} data-kind={question.kind} data-state={value === undefined ? "open" : question.result?.status ?? "answered"} key={question.id}>
            <span className="co-q-index">{question.nested ? "↳" : String(index).padStart(2, "0")}</span>
            <div className="co-q-copy">
              <h3 id={titleId}>{question.label}</h3>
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
                <div className="choices" role="group" aria-labelledby={titleId}>
                  {(["yes", "no"] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={`choice ${value === option ? "selected" : ""}`}
                      aria-pressed={value === option}
                      onClick={() => onAnswer(question.id, value === option ? undefined : option)}
                    >
                      <span className="choice-dot" />
                      {option === "yes" ? "Oui" : "Non"}
                    </button>
                  ))}
                </div>
              )}
              {question.kind === "choice" && (
                <div className="choices co-choices" role="group" aria-labelledby={titleId}>
                  {question.options?.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`choice ${value === option.value ? "selected" : ""}`}
                      aria-pressed={value === option.value}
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
            <NoteField question={question} />
            {question.result && (
              <p className={`co-q-result ${question.result.status}`}>
                <Badge tone={RESULT_BADGE[question.result.status].tone}>{RESULT_BADGE[question.result.status].label}</Badge>
                <span>{withoutVerdict(question.result.text)}</span>
                <small>{question.article}</small>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Card({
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

/** Panneau de synthèse (à droite) : nombre de non-conformités et liste cliquable. */
export function SummaryAside({
  kicker,
  active,
  questions,
  answers,
  rows,
  anchorOf,
  ownerOf,
}: {
  kicker: string;
  active: boolean;
  questions: Question[];
  answers: Record<string, Answer>;
  rows: Array<[string, string]>;
  anchorOf: (section: string) => string;
  ownerOf?: (id: string) => string;
}) {
  const nonConformities = questions.filter((q) => q.result?.status === "nc");
  const conformCount = questions.filter((q) => q.result?.status === "ok").length;
  const remaining = questions.filter((q) => answers[q.id] === undefined && q.kind !== "select").length;
  return (
    <aside className="erp-calculation co-summary">
      <small>{kicker}</small>
      <h2>Non-conformités</h2>
      <strong className={active && nonConformities.length ? "nc" : ""}>{active ? nonConformities.length : "–"}</strong>
      <span>{active ? `${conformCount} conforme(s) · ${remaining} question(s) sans réponse` : "Analyse en attente"}</span>

      <div className="erp-calculation-rows">
        {rows.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}
      </div>

      {active && (
        <div className="co-summary-list">
          {nonConformities.length ? (
            nonConformities.map((q) => {
              const owner = ownerOf?.(q.id);
              return (
                <a key={q.id} href={`#${anchorOf(q.section)}`}>
                  <small>{q.article}{owner ? ` · ${owner}` : ""}</small>
                  <span>{q.result?.text}</span>
                </a>
              );
            })
          ) : (
            <p>Aucune non-conformité relevée pour l’instant.</p>
          )}
        </div>
      )}
    </aside>
  );
}

/** Compte les non-conformités par section, pour les pastilles du menu. */
export function countIssues<S extends string>(sections: readonly S[], questions: Question<S>[]) {
  const result = Object.fromEntries(sections.map((s) => [s, 0])) as Record<S, number>;
  questions.forEach((q) => { if (q.result?.status === "nc") result[q.section] += 1; });
  return result;
}

/* ------------------------------------------------------------------ */
/*  Bilan transmis au rapport ERP                                      */
/* ------------------------------------------------------------------ */

/**
 * Conclusion à faire figurer au rapport sans qu’elle soit une question.
 * alert : point bloquant ou incohérence à lever ; info : exigence calculée ou dispense.
 */
export type ReportNote = { article: string; status: "alert" | "info"; text: string };

/** Une ligne du rapport : une question (avec sa réponse et son résultat) ou une conclusion (note). */
export type ReportItem = {
  kind: "question" | "note";
  /** Identifiant de la question dans sa partie, pour y revenir depuis le suivi ou la recherche. */
  id: string;
  /** Article de rattachement (carte de la partie). Vide pour une note. */
  section: string;
  article: string;
  label: string;
  answer: string | null;
  status: Status | "alert" | null;
  text: string | null;
};

function answerText(question: Question, value: Answer): string | null {
  if (value === undefined) return null;
  if (question.kind === "yesno") return value === "yes" ? "Oui" : "Non";
  if (question.kind === "number" && typeof value === "number") return `${fmt(value)}${question.unit ? ` ${question.unit}` : ""}`;
  return question.options?.find((option) => option.value === value)?.label ?? String(value);
}

/**
 * Envoie au rapport les questions affichées et les conclusions de la partie.
 * Les listes déroulantes (réglages) ne comptent pas dans l’avancement.
 */
export function useReport(
  questions: Question[],
  answers: Record<string, Answer>,
  onReport: ((items: ReportItem[]) => void) | undefined,
  { notes = [], ownerOf }: { notes?: Array<ReportNote | false | undefined>; ownerOf?: (id: string) => string } = {},
) {
  const items = questions
    .filter((question) => question.kind !== "select")
    .map((question): ReportItem => {
      const owner = ownerOf?.(question.id);
      return {
        kind: "question",
        id: question.id,
        section: question.section,
        article: owner ? `${question.article} · ${owner}` : question.article,
        label: question.label,
        answer: answerText(question, answers[question.id]),
        status: question.result?.status ?? null,
        text: question.result?.text ?? null,
      };
    });
  notes.forEach((note) => {
    if (note) items.push({ kind: "note", id: "", section: "", article: note.article, label: "", answer: null, status: note.status, text: note.text });
  });
  const key = JSON.stringify(items);
  useEffect(() => {
    onReport?.(JSON.parse(key) as ReportItem[]);
  }, [key, onReport]);
}

/** Affiche dans la partie les points à lever qui figurent aussi au rapport. */
export function AlertNotes({ notes }: { notes: Array<ReportNote | false | undefined> }) {
  return (
    <>
      {notes.map((note) => note && note.status === "alert" && (
        <p className="co-line alert" role="alert" key={note.text}><b>À lever :</b> {note.text}</p>
      ))}
    </>
  );
}
