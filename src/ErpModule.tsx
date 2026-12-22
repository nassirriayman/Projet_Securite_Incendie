import { useCallback, useState } from "react";
import { ErpWorkspace, type ErpClassification } from "./ErpWorkspace";
import { CO_ARTICLES, ErpConstruction } from "./ErpConstruction";
import { ErpIsolement, ISO_ARTICLES } from "./ErpIsolement";
import { ErpStructure, STRUCT_ARTICLES, type StackedInfo } from "./ErpStructure";
import { ErpCouverture, ROOF_ARTICLES } from "./ErpCouverture";
import { ErpFacade, FACADE_ARTICLES } from "./ErpFacade";
import { ErpDistribution, DISTRIB_ARTICLES } from "./ErpDistribution";
import { clearErpStorage, usePersistentState, useSaveState } from "./persist";

type ErpView = "classement" | "construction" | "isolement" | "structure" | "couverture" | "facade" | "distribution";
type Article = { id: string; anchor: string; code: string; title: string };

const GROUPS: Array<{ view: Exclude<ErpView, "classement">; number: string; title: string; subtitle: string; articles: Article[] }> = [
  { view: "construction", number: "02", title: "Desserte et façades", subtitle: "Articles CO 1 à CO 5", articles: CO_ARTICLES },
  { view: "isolement", number: "03", title: "Isolement / tiers", subtitle: "Articles CO 6 à CO 10", articles: ISO_ARTICLES },
  { view: "structure", number: "04", title: "Résistance au feu", subtitle: "Articles CO 11 à CO 14", articles: STRUCT_ARTICLES },
  { view: "couverture", number: "05", title: "Couvertures", subtitle: "Articles CO 16 à CO 18", articles: ROOF_ARTICLES },
  { view: "facade", number: "06", title: "Façades", subtitle: "Articles CO 19 à CO 22", articles: FACADE_ARTICLES },
  { view: "distribution", number: "07", title: "Distribution intérieure", subtitle: "Articles CO 23 à CO 25", articles: DISTRIB_ARTICLES },
];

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
  const [view, setView] = usePersistentState<ErpView>("menu.view", "classement");
  const [openGroups, setOpenGroups] = usePersistentState<Record<string, boolean>>("menu.open", { construction: true, isolement: true, structure: true, couverture: true, facade: true, distribution: true });
  const saved = useSaveState();
  // Sur téléphone, les listes d’articles sont repliées au départ pour laisser la place au questionnaire.
  const [isMobile] = useState(() => typeof window !== "undefined" && window.matchMedia?.("(max-width: 980px)").matches === true);
  const [mobileOpen, setMobileOpen] = useState<Record<string, boolean>>({});
  const isOpen = (group: string) => (isMobile ? !!mobileOpen[group] : !!openGroups[group]);
  const toggleGroup = (group: string) =>
    isMobile
      ? setMobileOpen((current) => ({ ...current, [group]: !current[group] }))
      : setOpenGroups((current) => ({ ...current, [group]: !current[group] }));

  const resetAnalysis = () => {
    if (!window.confirm("Effacer toute l’analyse ERP enregistrée dans ce navigateur (classement, CO 1 à CO 25) ?")) return;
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
  const [issues, setIssues] = useState<Record<string, number>>({});

  const handleClassification = useCallback((next: ErpClassification) => setClassification(next), []);
  const handleHeight = useCallback((next: number | undefined) => setHeight(next), []);
  const handleCategory = useCallback((next: number | undefined) => setCategory(next), []);
  const handleStacked = useCallback((next: StackedInfo) => setStackedInfo(next), []);
  const handleDistribution = useCallback((next: string | undefined) => setDistribution(next), []);
  const handleOccupation = useCallback((next: "whole" | "part" | undefined) => setOccupation(next), []);
  const handleStability = useCallback((next: number | undefined) => setStability(next), []);
  const handleIssues = useCallback((next: Record<string, number>) => setIssues((current) => ({ ...current, ...next })), []);

  const go = (next: ErpView, anchor?: string) => {
    setView(next);
    setActiveAnchor(anchor ?? null);
    window.setTimeout(() => {
      if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    }, 30);
  };

  return (
    <div className="erp-shell">
      <aside className="erp-nav">
        <nav aria-label="Étapes de l’analyse ERP">
          <div className="erp-nav-head">
            <p className="nav-label">Analyse ERP</p>
            <span className={`save-state ${saved ? "saved" : ""}`} role="status">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></svg>
              {saved ? "Enregistré" : "Enregistrement…"}
            </span>
          </div>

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
            const listId = `erp-nav-${group.view}`;
            return (
              <div className={`erp-nav-group ${open ? "open" : ""}`} key={group.view}>
                <div className="erp-nav-group-row">
                  <button
                    type="button"
                    className={`nav-item ${view === group.view ? "active" : ""} ${total ? "has-danger" : ""}`}
                    onClick={() => { if (!isMobile) setOpenGroups((current) => ({ ...current, [group.view]: true })); go(group.view); }}
                  >
                    <span className="nav-number">{group.number}</span>
                    <span>
                      <strong>{group.title}</strong>
                      <small>{group.subtitle}</small>
                    </span>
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
        </nav>
        <div className="erp-nav-footer">
          <p>Les réponses sont enregistrées automatiquement dans ce navigateur.</p>
          <button type="button" onClick={resetAnalysis}>Nouvelle analyse ERP</button>
        </div>
      </aside>

      <div className="erp-shell-content">
        <div hidden={view !== "classement"}>
          <ErpWorkspace onClassification={handleClassification} />
        </div>
        <div hidden={view !== "construction"}>
          <ErpConstruction classification={classification} onIssuesChange={handleIssues} onHeightChange={handleHeight} onCategoryChange={handleCategory} onDistributionChange={handleDistribution} />
        </div>
        <div hidden={view !== "isolement"}>
          <ErpIsolement sharedHeight={height} sharedCategory={category !== undefined && category <= 4 ? category : undefined} onIssuesChange={handleIssues} onStackedChange={handleStacked} />
        </div>
        <div hidden={view !== "structure"}>
          <ErpStructure sharedCategory={category} sharedPublicHeight={height} stackedTiers={stackedInfo} onIssuesChange={handleIssues} onOccupationChange={handleOccupation} onStabilityChange={handleStability} />
        </div>
        <div hidden={view !== "couverture"}>
          <ErpCouverture sharedCategory={category} sharedLateral={stackedInfo.lateral} onIssuesChange={handleIssues} />
        </div>
        <div hidden={view !== "facade"}>
          <ErpFacade
            sharedCategory={category}
            sharedHeight={height}
            sharedDistribution={distribution}
            sharedSleeping={stackedInfo.sleeping}
            sharedStacked={stackedInfo.stacked}
            sharedFacing={stackedInfo.facing}
            sharedOccupation={occupation}
            onIssuesChange={handleIssues}
          />
        </div>
        <div hidden={view !== "distribution"}>
          <ErpDistribution
            sharedCategory={category}
            sharedDistribution={distribution}
            sharedStability={stability}
            sharedSleeping={stackedInfo.sleeping === "yes" ? "yes" : undefined}
            onIssuesChange={handleIssues}
          />
        </div>
      </div>
    </div>
  );
}
