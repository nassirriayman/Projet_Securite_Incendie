import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { ErpWorkspace, type ErpClassification } from "./ErpWorkspace";
import { CO_ARTICLES, ErpConstruction } from "./ErpConstruction";
import { ErpIsolement, ISO_ARTICLES } from "./ErpIsolement";
import { ErpStructure, STRUCT_ARTICLES, type StackedInfo } from "./ErpStructure";
import { ErpCouverture, ROOF_ARTICLES } from "./ErpCouverture";
import { ErpFacade, FACADE_ARTICLES } from "./ErpFacade";
import { ErpDistribution, DISTRIB_ARTICLES } from "./ErpDistribution";
import { ErpReport, EMPTY_PROJECT, ProjectFields, categoryLabel, partProgress, type ErpProject } from "./ErpReport";
import { ErpDashboard, classState, partState } from "./ErpDashboard";
import { ErpSuivi, ReserveModal, followKey, suiviRows, useSuivi, type Suivi } from "./ErpSuivi";
import { BuildingConfigModal } from "./BuildingConfigForm";
import { EMPTY_BUILDING, buildModel, isBuildingConfig, readFacts, type BuildingConfig } from "./buildingModel";
import { ErpSearch, type SearchEntry } from "./ErpSearch";
import { downloadErpExport } from "./ErpErrorBoundary";
import { QuestionNotes, type QuestionNote, type ReportItem } from "./coQuestions";
import { ConfirmModal, Icon, Modal, type ConfirmRequest } from "./ui";
import { clearErpStorage, importErpStorage, readErpExport, usePersistentState, useSaveState } from "./persist";

type PartView = "construction" | "isolement" | "structure" | "couverture" | "facade" | "distribution";
type ErpView = "tableau" | "classement" | PartView | "suivi" | "rapport";
type Article = { id: string; anchor: string; code: string; title: string };

const GROUPS: Array<{ view: PartView; number: string; title: string; subtitle: string; articles: Article[] }> = [
  { view: "construction", number: "02", title: "Desserte et façades", subtitle: "Articles CO 1 à CO 5", articles: CO_ARTICLES },
  { view: "isolement", number: "03", title: "Isolement / tiers", subtitle: "Articles CO 6 à CO 10", articles: ISO_ARTICLES },
  { view: "structure", number: "04", title: "Résistance au feu", subtitle: "Articles CO 11 à CO 14", articles: STRUCT_ARTICLES },
  { view: "couverture", number: "05", title: "Couvertures", subtitle: "Articles CO 16 à CO 18", articles: ROOF_ARTICLES },
  { view: "facade", number: "06", title: "Façades", subtitle: "Articles CO 19 à CO 22", articles: FACADE_ARTICLES },
  { view: "distribution", number: "07", title: "Distribution intérieure", subtitle: "Articles CO 23 à CO 25", articles: DISTRIB_ARTICLES },
];

/** Dernier article couvert par l’outil, lu dans le titre de la dernière partie. */
const LAST_ARTICLE = GROUPS[GROUPS.length - 1].subtitle.split(" à ").pop() ?? "";

/** Ordre des écrans, pour le bouton « Partie suivante ». */
const ORDER: ErpView[] = ["classement", ...GROUPS.map((group) => group.view), "suivi", "rapport"];
const VIEW_TITLE: Record<ErpView, string> = {
  tableau: "Vue d’ensemble",
  classement: "01 Classement",
  ...(Object.fromEntries(GROUPS.map((group) => [group.view, `${group.number} ${group.title}`])) as Record<PartView, string>),
  suivi: "Non-conformités et suivi",
  rapport: "Rapport",
};
const VIEWS = Object.keys(VIEW_TITLE) as ErpView[];

const slug = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const SAVE_LABEL = { saved: "Enregistré", saving: "Enregistrement…", error: "Non enregistré", conflict: "Autre onglet ouvert" };

/** Observations d’une partie : chaque question lit et écrit la sienne. */
function PartNotes({ view, suivi, children }: { view: PartView; suivi: Suivi; children: ReactNode }) {
  const { notes, setNotes } = suivi;
  const value = useMemo(() => ({
    notes: Object.fromEntries(Object.entries(notes).filter(([key]) => key.startsWith(`${view}|`)).map(([key, note]) => [key.slice(view.length + 1), note])),
    setNote: (id: string, note: QuestionNote | null) => setNotes((current) => {
      const next = { ...current };
      if (note) next[`${view}|${id}`] = note; else delete next[`${view}|${id}`];
      return next;
    }),
  }), [notes, setNotes, view]);
  return <QuestionNotes.Provider value={value}>{children}</QuestionNotes.Provider>;
}

/** Vrai si une touche seule doit rester de la saisie. */
const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export function ErpModule({ onHome }: { onHome: () => void }) {
  const [view, setView] = usePersistentState<ErpView>("menu.view", "tableau", (stored) => VIEWS.includes(stored));
  // Une seule partie dépliée à la fois : le menu reste court.
  const [openGroup, setOpenGroup] = useState<string | null>(view);
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  const [editingProject, setEditingProject] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const saveState = useSaveState();

  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);
  const [classification, setClassification] = useState<ErpClassification | null>(null);
  const [height, setHeight] = useState<number | undefined>();
  const [category, setCategory] = useState<number | undefined>();
  const [stackedInfo, setStackedInfo] = useState<StackedInfo>({});
  const [distribution, setDistribution] = useState<string | undefined>();
  const [occupation, setOccupation] = useState<"whole" | "part" | undefined>();
  const [stability, setStability] = useState<number | undefined>();
  const [topHeight, setTopHeight] = useState<number | undefined>();
  const [issues, setIssues] = useState<Record<string, number>>({});
  const [reports, setReports] = useState<Record<string, ReportItem[]>>({});
  const [project, setProject] = usePersistentState<ErpProject>("project", EMPTY_PROJECT);
  const [buildingConfig, setBuildingConfig] = usePersistentState<BuildingConfig>("building", EMPTY_BUILDING, isBuildingConfig);
  const [configuring, setConfiguring] = useState(false);
  const [reservePlace, setReservePlace] = useState<string | null>(null);
  /** Partie sélectionnée dans la vue d’ensemble : commune au schéma et au menu. */
  const [picked, setPicked] = useState<string | null>(null);
  const suivi = useSuivi();
  const importInput = useRef<HTMLInputElement>(null);
  // Un rappel par partie : chaque partie envoie son bilan, rangé sous son nom.
  const reportHandlers = useMemo(
    () => Object.fromEntries(GROUPS.map((group) => [group.view, (items: ReportItem[]) => setReports((current) => ({ ...current, [group.view]: items }))])) as Record<PartView, (items: ReportItem[]) => void>,
    [],
  );
  const rows = suiviRows(GROUPS, category === 5 ? {} : reports, suivi);
  const people = classification?.category ? classification.total : undefined;
  const facts = useMemo(() => readFacts(reports, { publicHeight: height, topHeight, distribution, people }), [reports, height, topHeight, distribution, people]);
  const model = useMemo(() => buildModel(buildingConfig, facts), [buildingConfig, facts]);
  const states = useMemo(() => ({
    classement: classState(classification),
    ...Object.fromEntries(GROUPS.map((group) => [group.view, partState(reports[group.view], category === 5)])),
  }), [classification, reports, category]);
  const openRows = rows.filter((row) => row.kind !== "gone" && row.status !== "done").length;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.error ? 8000 : 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const notify = (text: string) => setToast({ text });

  const shortcuts = useRef({ next: () => {} });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setSearching(true); }
      if (event.key === "Escape") setDrawer(false);
      // Saisie au clavier : O / N répond à la question active, S passe à la suivante sans réponse.
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target) || document.querySelector("dialog[open]")) return;
      const key = event.key.toLowerCase();
      if (key === "s") { event.preventDefault(); shortcuts.current.next(); }
      if (key === "o" || key === "n") {
        const question = document.activeElement?.closest<HTMLElement>('.co-q[data-kind="yesno"]');
        const button = question?.querySelectorAll<HTMLButtonElement>(".choices button")[key === "o" ? 0 : 1];
        if (button && button.getAttribute("aria-pressed") !== "true") { event.preventDefault(); button.focus(); button.click(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const exportAnalysis = () => {
    downloadErpExport(`analyse-erp-${slug(project.name) || "sans-nom"}-${new Date().toISOString().slice(0, 10)}.json`);
    notify("Analyse exportée");
  };
  const importAnalysis = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const fail = (error: unknown) => setToast({ text: error instanceof Error ? error.message : "Fichier illisible.", error: true });
    try {
      // Le fichier est contrôlé en entier avant de toucher à l’analyse en cours.
      const entries = readErpExport(await file.text());
      setConfirm({
        title: "Remplacer l’analyse en cours ?",
        text: "L’analyse du fichier prendra la place de celle affichée. Exportez d’abord l’analyse en cours si vous voulez la garder.",
        action: "Remplacer",
        onConfirm: () => { try { importErpStorage(entries); window.location.reload(); } catch (error) { fail(error); } },
      });
    } catch (error) {
      fail(error);
    }
  };
  const resetAnalysis = () => setConfirm({
    title: "Commencer une nouvelle analyse ?",
    text: `Le classement, les réponses CO 1 à ${LAST_ARTICLE}, le suivi et le dossier seront effacés de ce navigateur. Exportez l’analyse avant si vous voulez la garder.`,
    action: "Effacer et recommencer",
    danger: true,
    onConfirm: () => { clearErpStorage(); window.location.reload(); },
  });

  const handleClassification = useCallback((next: ErpClassification) => setClassification(next), []);
  const handleIssues = useCallback((next: Record<string, number>) => setIssues((current) => ({ ...current, ...next })), []);

  const focusQuestion = (question: HTMLElement | null | undefined) => {
    if (!question) return;
    question.scrollIntoView({ behavior: "smooth", block: "center" });
    question.querySelector<HTMLElement>("input, button, select")?.focus({ preventScroll: true });
  };
  const visibleQuestions = () => [...document.querySelectorAll<HTMLElement>(".erp-shell-content > div:not([hidden]) .co-q")];

  const pick = (next: string | null) => {
    setPicked(next);
    if (next) setOpenGroup(next);
  };

  const go = (next: ErpView, anchor?: string, questionId?: string) => {
    setView(next);
    setPicked(null);
    setActiveAnchor(anchor ?? null);
    setOpenGroup(next);
    setDrawer(false);
    window.setTimeout(() => {
      if (questionId) {
        const question = visibleQuestions().find((item) => item.dataset.key === questionId);
        if (question) return focusQuestion(question);
      }
      if (anchor) { document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      window.scrollTo({ top: 0 });
      // Le clavier et les lecteurs d’écran repartent du titre de la partie ouverte.
      const title = document.querySelector<HTMLElement>(".erp-shell-content > div:not([hidden]) h1");
      if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
    }, 30);
  };
  /** Ouvre une partie, sur la question ou l’article demandé. */
  const goTo = (next: string, target: { rowKey?: string; question?: string; anchor?: string } = {}) =>
    go(next as ErpView, target.anchor, target.rowKey ? reports[next]?.find((entry) => followKey(next, entry) === target.rowKey)?.id : target.question);
  /** Dans la vue d’ensemble, un premier clic du menu sélectionne la zone du schéma ; un second ouvre la partie. */
  const fromMenu = (next: ErpView) => {
    const wide = window.matchMedia("(min-width: 981px)").matches;
    if (view === "tableau" && wide && picked !== next) pick(next); else go(next);
  };
  const nextOpenQuestion = () => {
    const questions = visibleQuestions();
    const current = questions.findIndex((item) => item.contains(document.activeElement));
    const isOpen = (item: HTMLElement) => item.dataset.state === "open";
    focusQuestion(questions.slice(current + 1).find(isOpen) ?? questions.find(isOpen));
  };

  shortcuts.current.next = nextOpenQuestion;

  const group = GROUPS.find((item) => item.view === view);
  const progress = group ? partProgress(reports[group.view]) : undefined;
  const position = ORDER.indexOf(view);
  const nextView = position >= 0 ? ORDER[position + 1] : undefined;
  const previousView = position > 0 ? ORDER[position - 1] : undefined;

  const searchEntries: SearchEntry[] = searching ? [
    ...VIEWS.map((item) => ({ id: item, view: item, code: "Écran", label: VIEW_TITLE[item], hint: GROUPS.find((entry) => entry.view === item)?.subtitle ?? "" })),
    ...GROUPS.flatMap((item) => item.articles.map((article) => ({ id: article.id, view: item.view, anchor: article.anchor, code: article.code, label: article.title, hint: item.title }))),
    ...GROUPS.flatMap((item) => (reports[item.view] ?? []).filter((entry) => entry.kind === "question").map((entry, index) => ({
      id: `${item.view}-${index}`, view: item.view, question: entry.id, code: entry.article, label: entry.label, hint: entry.answer ? `Réponse : ${entry.answer}` : "Sans réponse",
    }))),
  ] : [];

  return (
    <div className={`erp-shell ${drawer ? "drawer-open" : ""}`}>
      <button type="button" className="drawer-veil" tabIndex={-1} aria-hidden="true" onClick={() => setDrawer(false)} />
      <aside className="erp-nav" id="erp-menu">
        <button type="button" className="nav-logo" onClick={onHome} aria-label="Retour à l’accueil"><img src={`${import.meta.env.BASE_URL}qualiconsult-logo.png`} alt="Groupe Qualiconsult" /></button>
        <nav aria-label="Étapes de l’analyse ERP">
          <button type="button" className={`nav-item ${view === "tableau" ? "active" : ""}`} aria-current={view === "tableau" ? "page" : undefined} onClick={() => go("tableau")}><Icon name="overview" /><strong>Vue d’ensemble</strong></button>
          <button type="button" className={`nav-item ${view === "suivi" ? "active" : ""}`} aria-current={view === "suivi" ? "page" : undefined} onClick={() => go("suivi")}><Icon name="tasks" /><strong>Non-conformités et suivi</strong>{openRows > 0 && <span className="nav-count" aria-label={`${openRows} point(s) à traiter`}>{openRows}</span>}</button>
          <button type="button" className={`nav-item ${view === "rapport" ? "active" : ""}`} aria-current={view === "rapport" ? "page" : undefined} onClick={() => go("rapport")}><Icon name="report" /><strong>Rapport</strong></button>

          <p className="nav-label">Contrôle</p>
          <button type="button" className={`nav-item ${view === "classement" ? "active" : ""} ${picked === "classement" ? "picked" : ""}`} aria-current={view === "classement" ? "page" : undefined} onClick={() => fromMenu("classement")}>
            <span className={`nav-number tone-${states.classement.tone}`}>01</span><span><strong>Classement</strong><small>{classification?.category ? categoryLabel(classification.category) : "À déterminer"}</small></span>
          </button>
          {GROUPS.map((item) => {
            const open = openGroup === item.view;
            const state = partProgress(reports[item.view]);
            const listId = `erp-nav-${item.view}`;
            return (
              <div className="erp-nav-group" key={item.view}>
                <div className="erp-nav-group-row">
                  <button type="button" className={`nav-item ${view === item.view ? "active" : ""} ${picked === item.view ? "picked" : ""}`} aria-current={view === item.view ? "page" : undefined} onClick={() => fromMenu(item.view)}>
                    <span className={`nav-number tone-${(states as Record<string, { tone: string }>)[item.view].tone}`}>{item.number}</span>
                    <span><strong>{item.title}</strong><small>{item.subtitle.replace("Articles ", "")}{state.total > 0 && <span className="nav-progress">{state.complete ? <Icon name="check" /> : null}<b>{state.answered}/{state.total}</b></span>}</small></span>
                    {state.nc > 0
                      ? <span className="nav-danger" aria-label={`${state.nc} non-conformité(s)`}>{state.nc}</span>
                      : state.alerts > 0 && <span className="nav-danger alert" aria-label={`${state.alerts} point(s) à lever`}>!</span>}
                  </button>
                  <button type="button" className={`erp-nav-toggle ${open ? "open" : ""}`} aria-expanded={open} aria-controls={listId} aria-label={`${open ? "Replier" : "Déplier"} ${item.title}`} onClick={() => setOpenGroup(open ? null : item.view)}><Icon name="chevron" /></button>
                </div>
                <div className="erp-nav-sub" id={listId} hidden={!open}>
                  {item.articles.map((article) => (
                    <button type="button" key={article.id} className={view === item.view && activeAnchor === article.anchor ? "active" : ""} onClick={() => go(item.view, article.anchor)}>
                      <b>{article.code}</b><span>{article.title}</span>{!!issues[article.id] && <em aria-label={`${issues[article.id]} non-conformité(s)`}>{issues[article.id]}</em>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="erp-nav-footer">
          <div className="erp-nav-files">
            <button type="button" onClick={exportAnalysis}><Icon name="download" />Exporter</button>
            <button type="button" onClick={() => importInput.current?.click()}><Icon name="upload" />Importer</button>
            <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={importAnalysis} />
          </div>
          <button type="button" className="erp-nav-reset" onClick={resetAnalysis}>Nouvelle analyse</button>
          <p>Les réponses restent dans ce navigateur. Exportez-les pour changer de poste.</p>
        </div>
      </aside>

      <div className="erp-main">
        <header className="erp-topbar">
          <button type="button" className="icon-button menu-button" aria-expanded={drawer} aria-controls="erp-menu" aria-label="Ouvrir le menu" onClick={() => setDrawer(true)}><Icon name="menu" /></button>
          <div className="crumbs"><button type="button" onClick={() => go("tableau")}>{project.name || "Nouveau dossier"}</button><span aria-hidden="true">/</span><strong>{VIEW_TITLE[view]}</strong></div>
          {progress && progress.total > 0 && (
            <div className="part-status">
              <span className="meter"><i><b style={{ width: `${(progress.answered / progress.total) * 100}%` }} /></i>{progress.answered} / {progress.total}</span>
              {!progress.complete && <button type="button" className="outline-button small" title="Raccourci : S" onClick={nextOpenQuestion}>Question suivante</button>}
            </div>
          )}
          <span className={`save-state ${saveState}`} role="status"><Icon name="save" /><span>{SAVE_LABEL[saveState]}</span></span>
          <button type="button" className="search-button" onClick={() => setSearching(true)} aria-label="Rechercher"><Icon name="search" /><span>Rechercher</span><kbd>Ctrl K</kbd></button>
        </header>
        {saveState === "error" && <p className="erp-save-warning" role="alert">Le navigateur refuse d’enregistrer. Exportez l’analyse pour ne rien perdre.</p>}
        {saveState === "conflict" && <p className="erp-save-warning" role="alert">Cette analyse a été modifiée dans un autre onglet. Gardez un seul onglet ouvert et rechargez-le.</p>}

        <main className="erp-shell-content">
          <div hidden={view !== "tableau"}>
            <ErpDashboard
              project={project} classification={classification} category={category} parts={GROUPS} reports={reports} rows={rows} journal={suivi.journal}
              model={model} states={states} selected={picked} onSelect={pick} onGo={goTo}
              onEditProject={() => setEditingProject(true)} onConfigure={() => setConfiguring(true)} onAddReserve={setReservePlace}
            />
          </div>
          <div hidden={view !== "classement"}><ErpWorkspace onClassification={handleClassification} /></div>
          <div hidden={view !== "construction"}><PartNotes view="construction" suivi={suivi}>
            <ErpConstruction classification={classification} onReport={reportHandlers.construction} onIssuesChange={handleIssues} onHeightChange={setHeight} onCategoryChange={setCategory} onDistributionChange={setDistribution} />
          </PartNotes></div>
          <div hidden={view !== "isolement"}><PartNotes view="isolement" suivi={suivi}>
            <ErpIsolement sharedHeight={height} sharedCategory={category} onReport={reportHandlers.isolement} onIssuesChange={handleIssues} onStackedChange={setStackedInfo} />
          </PartNotes></div>
          <div hidden={view !== "structure"}><PartNotes view="structure" suivi={suivi}>
            <ErpStructure sharedCategory={category} sharedPublicHeight={height} stackedTiers={stackedInfo} onReport={reportHandlers.structure} onIssuesChange={handleIssues} onOccupationChange={setOccupation} onStabilityChange={setStability} onTopHeightChange={setTopHeight} />
          </PartNotes></div>
          <div hidden={view !== "couverture"}><PartNotes view="couverture" suivi={suivi}>
            <ErpCouverture sharedCategory={category} sharedLateral={stackedInfo.lateral} onReport={reportHandlers.couverture} onIssuesChange={handleIssues} />
          </PartNotes></div>
          <div hidden={view !== "facade"}><PartNotes view="facade" suivi={suivi}>
            <ErpFacade
              sharedCategory={category}
              sharedPublicHeight={height}
              sharedTopHeight={topHeight}
              sharedDistribution={distribution}
              sharedSleeping={stackedInfo.sleeping}
              sharedStacked={stackedInfo.stacked}
              sharedFacing={stackedInfo.facing}
              sharedOccupation={occupation}
              onReport={reportHandlers.facade}
              onIssuesChange={handleIssues}
            />
          </PartNotes></div>
          <div hidden={view !== "distribution"}><PartNotes view="distribution" suivi={suivi}>
            <ErpDistribution
              sharedCategory={category}
              sharedDistribution={distribution}
              sharedStability={stability}
              sharedSleeping={stackedInfo.sleeping === "yes" ? "yes" : undefined}
              onReport={reportHandlers.distribution}
              onIssuesChange={handleIssues}
            />
          </PartNotes></div>
          <div hidden={view !== "suivi"}><ErpSuivi rows={rows} parts={GROUPS} suivi={suivi} model={model} onGo={(next, rowKey) => goTo(next, { rowKey })} onToast={notify} /></div>
          <div hidden={view !== "rapport"} className="erp-report-host">
            <ErpReport project={project} onProjectChange={setProject} classification={classification} category={category} parts={GROUPS} reports={reports} rows={rows} journal={suivi.journal} notes={suivi.notes} model={model} states={states} lastArticle={LAST_ARTICLE} onGo={(next) => go(next as ErpView)} />
          </div>

          {(nextView || previousView) && (
            <div className="erp-next">
              {previousView ? <button type="button" className="outline-button" onClick={() => go(previousView)}><Icon name="back" />{VIEW_TITLE[previousView]}</button> : <span />}
              {nextView && <button type="button" className="primary-button" onClick={() => go(nextView)}>Partie suivante : {VIEW_TITLE[nextView]}</button>}
            </div>
          )}
        </main>
      </div>

      {searching && <ErpSearch entries={searchEntries} onClose={() => setSearching(false)} onPick={(entry) => { setSearching(false); go(entry.view as ErpView, entry.anchor, entry.question); }} />}
      {editingProject && (
        <Modal title="Dossier" onClose={() => setEditingProject(false)}>
          <ProjectFields project={project} onChange={setProject} />
          <div className="modal-actions"><button type="button" className="primary-button" onClick={() => setEditingProject(false)}>Terminé</button></div>
        </Modal>
      )}
      {configuring && <BuildingConfigModal config={buildingConfig} facts={facts} states={states} onChange={setBuildingConfig} onClose={() => setConfiguring(false)} />}
      {reservePlace !== null && <ReserveModal parts={GROUPS} suivi={suivi} model={model} place={reservePlace} onClose={() => setReservePlace(null)} onToast={notify} />}
      {confirm && <ConfirmModal request={confirm} onClose={() => setConfirm(null)} />}
      <div className="toast-zone" role="status">{toast && <p className={`toast ${toast.error ? "error" : ""}`}><Icon name={toast.error ? "alert" : "check"} />{toast.text}</p>}</div>
    </div>
  );
}
