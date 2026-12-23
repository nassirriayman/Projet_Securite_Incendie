import { useCallback, useMemo, useRef, useState, type ChangeEvent } from "react";
import { ErpWorkspace, type ErpClassification } from "./ErpWorkspace";
import { CO_ARTICLES, ErpConstruction } from "./ErpConstruction";
import { ErpIsolement, ISO_ARTICLES } from "./ErpIsolement";
import { ErpStructure, STRUCT_ARTICLES, type StackedInfo } from "./ErpStructure";
import { ErpCouverture, ROOF_ARTICLES } from "./ErpCouverture";
import { ErpFacade, FACADE_ARTICLES } from "./ErpFacade";
import { ErpDistribution, DISTRIB_ARTICLES } from "./ErpDistribution";
import { ErpReport, EMPTY_PROJECT, partProgress, type ErpProject } from "./ErpReport";
import { downloadErpExport } from "./ErpErrorBoundary";
import type { ReportItem } from "./coQuestions";
import { clearErpStorage, importErpStorage, readErpExport, usePersistentState, useSaveState } from "./persist";

type ErpView = "classement" | "construction" | "isolement" | "structure" | "couverture" | "facade" | "distribution" | "rapport";
type Article = { id: string; anchor: string; code: string; title: string };

const GROUPS: Array<{ view: Exclude<ErpView, "classement" | "rapport">; number: string; title: string; subtitle: string; articles: Article[] }> = [
  { view: "construction", number: "02", title: "Desserte et façades", subtitle: "Articles CO 1 à CO 5", articles: CO_ARTICLES },
  { view: "isolement", number: "03", title: "Isolement / tiers", subtitle: "Articles CO 6 à CO 10", articles: ISO_ARTICLES },
  { view: "structure", number: "04", title: "Résistance au feu", subtitle: "Articles CO 11 à CO 14", articles: STRUCT_ARTICLES },
  { view: "couverture", number: "05", title: "Couvertures", subtitle: "Articles CO 16 à CO 18", articles: ROOF_ARTICLES },
  { view: "facade", number: "06", title: "Façades", subtitle: "Articles CO 19 à CO 22", articles: FACADE_ARTICLES },
  { view: "distribution", number: "07", title: "Distribution intérieure", subtitle: "Articles CO 23 à CO 25", articles: DISTRIB_ARTICLES },
];

const ALL_OPEN: Record<string, boolean> = Object.fromEntries(GROUPS.map((group) => [group.view, true]));
const REPORT_NUMBER = String(GROUPS.length + 2).padStart(2, "0");
/** Dernier article couvert par l’outil, lu dans le titre de la dernière partie. */
const LAST_ARTICLE = GROUPS[GROUPS.length - 1].subtitle.split(" à ").pop() ?? "";

/** Ordre des écrans, pour le bouton « Partie suivante ». */
const ORDER: ErpView[] = ["classement", ...GROUPS.map((group) => group.view), "rapport"];
const VIEW_TITLE: Record<ErpView, string> = {
  classement: "01 · Classement",
  ...Object.fromEntries(GROUPS.map((group) => [group.view, `${group.number} · ${group.title}`])) as Record<(typeof GROUPS)[number]["view"], string>,
  rapport: `${REPORT_NUMBER} · Rapport`,
};

const slug = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const categoryText = (classification: ErpClassification | null) => {
  if (!classification?.category) return "À déterminer";
  return classification.category === 1 ? "1ʳᵉ catégorie" : `${classification.category}ᵉ catégorie`;
};

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" className={`erp-nav-chevron ${open ? "open" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function ErpModule() {
  const [view, setView] = usePersistentState<ErpView>("menu.view", "classement", (stored) => ORDER.includes(stored));
  const [openGroups, setOpenGroups] = usePersistentState<Record<string, boolean>>("menu.open", ALL_OPEN);
  const saveState = useSaveState();
  // Sur téléphone, les listes d’articles sont repliées au départ pour laisser la place au questionnaire.
  const [isMobile] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(max-width: 980px)").matches === true);
  const [mobileOpen, setMobileOpen] = useState<Record<string, boolean>>({});
  const isOpen = (group: string) => (isMobile ? !!mobileOpen[group] : !!openGroups[group]);
  const toggleGroup = (group: string) =>
    isMobile
      ? setMobileOpen((current) => ({ ...current, [group]: !current[group] }))
      : setOpenGroups((current) => ({ ...current, [group]: !current[group] }));

  const resetAnalysis = () => {
    if (!window.confirm(`Effacer toute l’analyse ERP enregistrée dans ce navigateur (classement, CO 1 à ${LAST_ARTICLE}, identification du projet) ? Pensez à l’exporter avant si vous voulez la garder.`)) return;
    clearErpStorage();
    window.location.reload();
  };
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
  const importInput = useRef<HTMLInputElement>(null);
  // Un rappel par partie : chaque partie envoie son bilan, rangé sous son nom.
  const reportHandlers = useMemo(
    () => Object.fromEntries(GROUPS.map((group) => [group.view, (items: ReportItem[]) => setReports((current) => ({ ...current, [group.view]: items }))])) as Record<string, (items: ReportItem[]) => void>,
    [],
  );

  const exportAnalysis = () =>
    downloadErpExport(`analyse-erp-${slug(project.name) || "sans-nom"}-${new Date().toISOString().slice(0, 10)}.json`);
  const importAnalysis = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      // Le fichier est contrôlé en entier avant de toucher à l’analyse en cours.
      const entries = readErpExport(await file.text());
      if (!window.confirm("Remplacer l’analyse ERP actuelle par celle du fichier ?")) return;
      importErpStorage(entries);
      window.location.reload();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Fichier illisible.");
    }
  };

  const handleClassification = useCallback((next: ErpClassification) => setClassification(next), []);
  const handleHeight = useCallback((next: number | undefined) => setHeight(next), []);
  const handleCategory = useCallback((next: number | undefined) => setCategory(next), []);
  const handleStacked = useCallback((next: StackedInfo) => setStackedInfo(next), []);
  const handleDistribution = useCallback((next: string | undefined) => setDistribution(next), []);
  const handleOccupation = useCallback((next: "whole" | "part" | undefined) => setOccupation(next), []);
  const handleStability = useCallback((next: number | undefined) => setStability(next), []);
  const handleTopHeight = useCallback((next: number | undefined) => setTopHeight(next), []);
  const handleIssues = useCallback((next: Record<string, number>) => setIssues((current) => ({ ...current, ...next })), []);

  const go = (next: ErpView, anchor?: string) => {
    setView(next);
    setActiveAnchor(anchor ?? null);
    window.setTimeout(() => {
      // Le clavier et les lecteurs d’écran repartent du titre de la partie ouverte.
      const title = document.querySelector<HTMLElement>(".erp-shell-content > div:not([hidden]) h1");
      if (title && !anchor) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
      if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
      // Sur téléphone, le menu est au-dessus du questionnaire : on descend jusqu’à la partie ouverte.
      else if (isMobile) document.querySelector(".erp-shell-content")?.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    }, 30);
  };

  const nextView = ORDER[ORDER.indexOf(view) + 1] as ErpView | undefined;

  return (
    <div className="erp-shell">
      <aside className="erp-nav">
        <nav aria-label="Étapes de l’analyse ERP">
          <div className="erp-nav-head">
            <p className="nav-label">Analyse ERP{project.name ? ` · ${project.name}` : ""}</p>
            <span className={`save-state ${saveState}`} role="status">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></svg>
              {{ saved: "Enregistré", saving: "Enregistrement…", error: "Non enregistré", conflict: "Autre onglet ouvert" }[saveState]}
            </span>
          </div>

          {saveState === "error" && <p className="erp-save-warning" role="alert">Le navigateur refuse d’enregistrer. Exportez l’analyse pour ne rien perdre.</p>}
          {saveState === "conflict" && <p className="erp-save-warning" role="alert">Cette analyse a été modifiée dans un autre onglet. Gardez un seul onglet ouvert et rechargez-le.</p>}

          <button type="button" className={`nav-item ${view === "classement" ? "active" : ""}`} onClick={() => go("classement")}>
            <span className="nav-number">01</span>
            <span>
              <strong>Classement</strong>
              <small>Effectif & catégorie · {categoryText(classification)}</small>
            </span>
          </button>

          {GROUPS.map((group) => {
            const open = isOpen(group.view);
            const total = group.articles.reduce((sum, article) => sum + (issues[article.id] ?? 0), 0);
            const progress = partProgress(reports[group.view]);
            const listId = `erp-nav-${group.view}`;
            return (
              <div className={`erp-nav-group ${open ? "open" : ""}`} key={group.view}>
                <div className="erp-nav-group-row">
                  <button
                    type="button"
                    className={`nav-item ${view === group.view ? "active" : ""} ${total || progress.alerts ? "has-danger" : ""}`}
                    onClick={() => { if (!isMobile) setOpenGroups((current) => ({ ...current, [group.view]: true })); go(group.view); }}
                  >
                    <span className="nav-number">{group.number}</span>
                    <span>
                      <strong>{group.title}</strong>
                      <small>{group.subtitle}</small>
                      {progress.total > 0 && (
                        <span className={`nav-progress ${progress.complete ? "complete" : ""}`} aria-label={`${progress.answered} réponse(s) sur ${progress.total}`}>
                          <span className="nav-progress-track"><i style={{ width: `${Math.round((progress.answered / progress.total) * 100)}%` }} /></span>
                          <b>{progress.answered}/{progress.total}</b>
                        </span>
                      )}
                    </span>
                    {progress.alerts > 0 && !total && <span className="nav-danger alert" aria-label={`${progress.alerts} point(s) à lever`}>!</span>}
                    {!!total && <span className="nav-danger" aria-label={`${total} non-conformité(s)`}>{total}</span>}
                  </button>
                  <button
                    type="button"
                    className="erp-nav-toggle"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-label={open ? `Replier ${group.subtitle}` : `Déplier ${group.subtitle}`}
                    onClick={() => toggleGroup(group.view)}
                  >
                    <Chevron open={open} />
                  </button>
                </div>

                <div className="erp-nav-sub" id={listId} hidden={!open}>
                  {group.articles.map((article) => (
                    <button
                      type="button"
                      key={article.id}
                      className={view === group.view && activeAnchor === article.anchor ? "active" : ""}
                      onClick={() => go(group.view, article.anchor)}
                    >
                      <b>{article.code}</b>
                      <span>{article.title}</span>
                      {!!issues[article.id] && <em>{issues[article.id]}</em>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}

          <button type="button" className={`nav-item ${view === "rapport" ? "active" : ""}`} onClick={() => go("rapport")}>
            <span className="nav-number">{REPORT_NUMBER}</span>
            <span>
              <strong>Rapport</strong>
              <small>Synthèse · impression PDF</small>
            </span>
          </button>
        </nav>
        <div className="erp-nav-footer">
          <p>Les réponses sont enregistrées automatiquement dans ce navigateur. Exportez-les pour les retrouver sur un autre poste.</p>
          <div className="erp-nav-files">
            <button type="button" onClick={exportAnalysis} title="Télécharger l’analyse dans un fichier, pour la rouvrir ailleurs">Exporter</button>
            <button type="button" onClick={() => importInput.current?.click()} title="Rouvrir une analyse exportée">Importer</button>
            <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={importAnalysis} />
          </div>
          <button type="button" className="erp-nav-reset" onClick={resetAnalysis}>Nouvelle analyse ERP</button>
        </div>
      </aside>

      <div className="erp-shell-content">
        <div hidden={view !== "classement"}>
          <ErpWorkspace onClassification={handleClassification} />
        </div>
        <div hidden={view !== "construction"}>
          <ErpConstruction classification={classification} onReport={reportHandlers.construction} onIssuesChange={handleIssues} onHeightChange={handleHeight} onCategoryChange={handleCategory} onDistributionChange={handleDistribution} />
        </div>
        <div hidden={view !== "isolement"}>
          <ErpIsolement sharedHeight={height} sharedCategory={category} onReport={reportHandlers.isolement} onIssuesChange={handleIssues} onStackedChange={handleStacked} />
        </div>
        <div hidden={view !== "structure"}>
          <ErpStructure sharedCategory={category} sharedPublicHeight={height} stackedTiers={stackedInfo} onReport={reportHandlers.structure} onIssuesChange={handleIssues} onOccupationChange={handleOccupation} onStabilityChange={handleStability} onTopHeightChange={handleTopHeight} />
        </div>
        <div hidden={view !== "couverture"}>
          <ErpCouverture sharedCategory={category} sharedLateral={stackedInfo.lateral} onReport={reportHandlers.couverture} onIssuesChange={handleIssues} />
        </div>
        <div hidden={view !== "facade"}>
          <ErpFacade
            sharedCategory={category}
            sharedPublicHeight={height}
            sharedTopHeight={topHeight}
            sharedDistribution={distribution}
            sharedSleeping={stackedInfo.sleeping}
            sharedStacked={stackedInfo.stacked}
            sharedFacing={stackedInfo.facing}
            sharedOccupation={occupation}
            onReport={reportHandlers.facade} onIssuesChange={handleIssues}
          />
        </div>
        <div hidden={view !== "distribution"}>
          <ErpDistribution
            sharedCategory={category}
            sharedDistribution={distribution}
            sharedStability={stability}
            sharedSleeping={stackedInfo.sleeping === "yes" ? "yes" : undefined}
            onReport={reportHandlers.distribution} onIssuesChange={handleIssues}
          />
        </div>
        <div hidden={view !== "rapport"} className="erp-report-host">
          <ErpReport
            project={project}
            onProjectChange={setProject}
            classification={classification}
            category={category}
            parts={GROUPS}
            reports={reports}
            lastArticle={LAST_ARTICLE}
            onGo={(next) => go(next as ErpView)}
          />
        </div>

        {nextView && (
          <div className="erp-next no-print">
            <button type="button" className="primary-button" onClick={() => go(nextView)}>
              Partie suivante : {VIEW_TITLE[nextView]}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
