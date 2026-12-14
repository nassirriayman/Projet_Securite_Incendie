import { useCallback, useState } from "react";
import { ErpWorkspace, type ErpClassification } from "./ErpWorkspace";
import { CO_ARTICLES, ErpConstruction, type CoSectionId } from "./ErpConstruction";

type ErpView = "classement" | "construction";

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
  const [view, setView] = useState<ErpView>("classement");
  const [coOpen, setCoOpen] = useState(true);
  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);
  const [classification, setClassification] = useState<ErpClassification | null>(null);
  const [issues, setIssues] = useState<Record<CoSectionId, number>>({ co1: 0, co2: 0, co3: 0, co4: 0, co5: 0 });

  const handleClassification = useCallback((next: ErpClassification) => setClassification(next), []);
  const handleIssues = useCallback((next: Record<CoSectionId, number>) => setIssues(next), []);
  const totalIssues = Object.values(issues).reduce((sum, value) => sum + value, 0);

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
          <p className="nav-label">Analyse ERP</p>

          <button
            type="button"
            className={`nav-item ${view === "classement" ? "active" : ""}`}
            onClick={() => go("classement")}
          >
            <span className="nav-number">01</span>
            <span>
              <strong>Classement</strong>
              <small>Effectif & catégorie · {categoryText(classification)}</small>
            </span>
          </button>

          <div className={`erp-nav-group ${coOpen ? "open" : ""}`}>
            <div className="erp-nav-group-row">
              <button
                type="button"
                className={`nav-item ${view === "construction" ? "active" : ""} ${totalIssues ? "has-danger" : ""}`}
                onClick={() => { setCoOpen(true); go("construction"); }}
              >
                <span className="nav-number">02</span>
                <span>
                  <strong>Desserte et façades</strong>
                  <small>Articles CO 1 à CO 5</small>
                </span>
                {!!totalIssues && <span className="nav-danger" aria-label={`${totalIssues} non-conformité(s)`}>{totalIssues}</span>}
              </button>
              <button
                type="button"
                className="erp-nav-toggle"
                aria-expanded={coOpen}
                aria-controls="erp-nav-co"
                aria-label={coOpen ? "Replier les articles CO" : "Déplier les articles CO"}
                onClick={() => setCoOpen((open) => !open)}
              >
                <Chevron open={coOpen} />
              </button>
            </div>

            <div className="erp-nav-sub" id="erp-nav-co" hidden={!coOpen}>
              {CO_ARTICLES.map((article) => (
                <button
                  type="button"
                  key={article.id}
                  className={view === "construction" && activeAnchor === article.anchor ? "active" : ""}
                  onClick={() => go("construction", article.anchor)}
                >
                  <b>{article.code}</b>
                  <span>{article.title}</span>
                  {!!issues[article.id] && <em>{issues[article.id]}</em>}
                </button>
              ))}
            </div>
          </div>
        </nav>
      </aside>

      <div className="erp-shell-content">
        <div hidden={view !== "classement"}>
          <ErpWorkspace onClassification={handleClassification} />
        </div>
        <div hidden={view !== "construction"}>
          <ErpConstruction classification={classification} onIssuesChange={handleIssues} />
        </div>
      </div>
    </div>
  );
}
