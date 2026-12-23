"use client";

import { useEffect, useMemo, useState } from "react";
import {
  getModuleConfig,
  initialModuleAnswers,
  type ModuleAnswers,
  type ModuleValue,
  type QuestionDef,
} from "./regulations";
import { ErpModule } from "./ErpModule";
import { ErpErrorBoundary } from "./ErpErrorBoundary";
import { ERP_STORAGE_PREFIX } from "./persist";
import { Icon } from "./ui";

function Image({ src, alt, priority: _priority, ...props }: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  const resolvedSrc = src.startsWith("/") ? `${import.meta.env.BASE_URL}${src.slice(1)}` : src;
  return <img src={resolvedSrc} alt={alt} {...props} />;
}

type Tone = "success" | "warning" | "danger" | "neutral";

type ReportEntry = {
  chapter: string;
  articles: string;
  label: string;
  text: string;
  tone: "success" | "warning" | "danger";
};

type ProjectState = {
  projectName: string;
  architect: string;
  collective: "Oui" | "Non";
  banded: "Oui" | "Non";
  floors: number;
  height: number;
  stairDistance: number;
  ladderAccess: "Oui" | "Non";
};

type Chapter = {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  articles: string;
};

const chapters: Chapter[] = [
  { id: "classification", number: "01", title: "Classement", subtitle: "Famille du bâtiment", articles: "Préambule" },
  { id: "structure", number: "02", title: "Structure", subtitle: "Éléments & planchers", articles: "Art. 5–6" },
  { id: "walls", number: "03", title: "Parois", subtitle: "Recoupement & séparation", articles: "Art. 7–9" },
  { id: "cellars", number: "04", title: "Celliers & caves", subtitle: "Locaux indépendants", articles: "Art. 10" },
  { id: "facades", number: "05", title: "Façades", subtitle: "Propagation du feu", articles: "Art. 11–14" },
  { id: "roofs", number: "06", title: "Couvertures", subtitle: "Revêtements & distances", articles: "Art. 15" },
  { id: "insulation", number: "07", title: "Isolation", subtitle: "Matériaux & écrans", articles: "Art. 16" },
  { id: "stairs-facade", number: "08", title: "Escaliers façade", subtitle: "Parois des cages", articles: "Art. 18" },
  { id: "stairs-inside", number: "09", title: "Escaliers intérieurs", subtitle: "Parois & blocs-portes", articles: "Art. 19–20" },
  { id: "stairs-finishes", number: "10", title: "Réaction au feu", subtitle: "Escaliers & revêtements", articles: "Art. 22–24" },
  { id: "stairs-protected", number: "11", title: "Escaliers protégés", subtitle: "Désenfumage & accès", articles: "Art. 25–29" },
  { id: "corridors-protected", number: "12", title: "Circulations protégées", subtitle: "Air libre & désenfumage", articles: "Art. 30–38" },
];

const initialProject: ProjectState = {
  projectName: "Résidence Les Jardins — Lyon 7e",
  architect: "Atelier Horizon",
  collective: "Oui",
  banded: "Non",
  floors: 3,
  height: 9,
  stairDistance: 10,
  ladderAccess: "Oui",
};

function classify(project: ProjectState): { family: string; familyKey: "1" | "2" | "3A" | "3B" | "4" | "IGH" | "NC"; detail: string; tone: Tone } {
  if (project.height > 50) {
    return { family: "IGH — hors périmètre", familyKey: "IGH", detail: "La hauteur dépasse 50 m : réglementation spécifique IGH.", tone: "danger" };
  }
  if (project.height > 28) {
    return { family: "4e famille", familyKey: "4", detail: "Habitation collective dont le plancher bas le plus haut est situé entre 28 m et 50 m.", tone: "warning" };
  }
  if (project.collective === "Non") {
    if (project.floors <= 1) {
      return {
        family: "1re famille", familyKey: "1",
        detail: project.banded === "Oui" ? "Maison individuelle R+1 en bande." : "Maison individuelle isolée ou jumelée, RDC ou R+1.",
        tone: "success",
      };
    }
    return {
      family: "2e famille", familyKey: "2",
      detail: project.banded === "Oui" ? "Maison individuelle en bande, R+2 ou plus." : "Maison individuelle isolée ou jumelée, R+2 ou plus.",
      tone: "success",
    };
  }
  if (project.floors <= 3) {
    return { family: "2e famille", familyKey: "2", detail: project.floors === 3 && project.height > 8 ? "Habitation collective R+3, plancher bas supérieur à 8 m." : "Habitation collective jusqu’à R+3.", tone: "success" };
  }
  if (project.floors <= 7 && project.stairDistance <= 10 && project.ladderAccess === "Oui") {
    return { family: "3e famille A", familyKey: "3A", detail: "Toutes les conditions de classement en 3e famille A sont remplies.", tone: "success" };
  }
  const reasons = [
    project.floors > 7 ? "bâtiment au-delà de R+7" : "",
    project.stairDistance > 10 ? "distance à l’escalier supérieure à 10 m" : "",
    project.ladderAccess === "Non" ? "voie échelle non accessible" : "",
  ].filter(Boolean);
  return { family: "3e famille B", familyKey: "3B", detail: `Condition(s) de la 3e famille A non remplie(s) : ${reasons.join(", ")}.`, tone: "warning" };
}

function Choice({ value, selected, onSelect }: { value: string; selected: boolean; onSelect: () => void }) {
  return <button className={`choice ${selected ? "selected" : ""}`} onClick={onSelect} type="button"><span className="choice-dot" />{value}</button>;
}

function ModuleInput({ question, value, onChange }: { question: QuestionDef; value: ModuleValue; onChange: (value: ModuleValue) => void }) {
  if (question.type === "yesno") {
    return <div className="choices"><Choice value="Oui" selected={value === "Oui"} onSelect={() => onChange("Oui")} /><Choice value="Non" selected={value === "Non"} onSelect={() => onChange("Non")} /></div>;
  }
  if (question.type === "select") {
    return <label className="select-field"><select value={String(value ?? "")} onChange={(event) => onChange(event.target.value)}><option value="" disabled>Choisir…</option>{question.options?.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>;
  }
  return <label className="number-field"><input type="number" min="0" step="0.5" value={value === "" || value === undefined ? "" : Number(value)} onChange={(event) => onChange(event.target.value === "" ? "" : Number(event.target.value))} /><span>{question.unit}</span></label>;
}

function ReportSection({ title, subtitle, tone, entries }: { title: string; subtitle: string; tone: "success" | "warning" | "danger"; entries: ReportEntry[] }) {
  return <section className={`report-section ${tone}`}>
    <header><div><span>{subtitle}</span><h2>{title}</h2></div><strong>{entries.length}</strong></header>
    {entries.length ? <div className="report-entry-list">{entries.map((entry, index) => <article key={`${tone}-${entry.chapter}-${entry.label}-${index}`}>
      <span className="report-entry-icon"><Icon name={tone === "success" ? "check" : "alert"} /></span>
      <div><small>{entry.chapter} · {entry.articles}</small><h3>{entry.label}</h3><p>{entry.text}</p></div>
    </article>)}</div> : <p className="report-section-empty">Aucun point dans cette catégorie.</p>}
  </section>;
}

type Screen = "welcome" | "habitation" | "erp";
const SCREEN_KEY = "app.screen";
/** Après un rechargement, on revient sur l’écran ouvert et non à l’accueil. */
function readScreen(): Screen {
  try {
    const stored = window.sessionStorage.getItem(SCREEN_KEY);
    return stored === "habitation" || stored === "erp" ? stored : "welcome";
  } catch { return "welcome"; }
}
/** Nom du dossier ERP en cours, pour proposer de le reprendre. Vide si aucune analyse n’est commencée. */
function currentErpName(): string {
  try {
    if (!Object.keys(window.localStorage).some((key) => key.startsWith(ERP_STORAGE_PREFIX) && !key.includes("menu."))) return "";
    const project = JSON.parse(window.localStorage.getItem(`${ERP_STORAGE_PREFIX}project`) ?? "{}") as { name?: unknown } | null;
    return typeof project?.name === "string" && project.name ? project.name : "Dossier sans nom";
  } catch { return ""; }
}

export default function Home() {
  const [project, setProject] = useState<ProjectState>(initialProject);
  const [answers, setAnswers] = useState<ModuleAnswers>(initialModuleAnswers);
  const [active, setActive] = useState("classification");
  const [saved, setSaved] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(() => window.matchMedia("(min-width: 981px)").matches);
  const [currentView, setCurrentView] = useState<Screen>(readScreen);
  useEffect(() => {
    try { window.sessionStorage.setItem(SCREEN_KEY, currentView); } catch { /* sans mémoire de l’écran */ }
  }, [currentView]);
  const result = useMemo(() => classify(project), [project]);

  const compliance = useMemo(() => {
    const context = {
      family: result.familyKey,
      familyLabel: result.family,
      collective: project.collective === "Oui",
      height: project.height,
      stairDistance: project.stairDistance,
    };
    const entries: ReportEntry[] = [];
    const counts: Record<string, number> = {};

    if (result.familyKey === "NC") {
      entries.push({ chapter: "Classement", articles: "Préambule", label: "Classement du bâtiment", text: result.detail, tone: "danger" });
      counts.classification = 1;
    } else if (result.familyKey === "IGH") {
      entries.push({ chapter: "Classement", articles: "Préambule", label: "Réglementation applicable", text: result.detail, tone: "warning" });
    } else {
      entries.push({ chapter: "Classement", articles: "Préambule", label: "Classement du bâtiment", text: `${result.family}. ${result.detail}`, tone: "success" });
    }

    chapters.slice(1).forEach((chapter) => {
      const config = getModuleConfig(chapter.id, context, answers);
      const moduleIssues = config?.results.filter((item) => item.tone === "danger") ?? [];
      counts[chapter.id] = moduleIssues.length;
      config?.results.forEach((item) => {
        if (item.tone === "neutral") return;
        entries.push({ chapter: chapter.title, articles: chapter.articles, label: item.label, text: item.text, tone: item.tone });
      });
      const resultTexts = new Set(config?.results.map((item) => item.text) ?? []);
      config?.reminder.forEach((text) => {
        if (!resultTexts.has(text)) entries.push({ chapter: chapter.title, articles: chapter.articles, label: "Exigence à retenir", text, tone: "warning" });
      });
    });

    return {
      context,
      counts,
      compliant: entries.filter((item) => item.tone === "success"),
      requirements: entries.filter((item) => item.tone === "warning"),
      issues: entries.filter((item) => item.tone === "danger"),
    };
  }, [answers, project.collective, project.height, project.stairDistance, result.detail, result.family, result.familyKey]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = window.localStorage.getItem("habitations-project-v1");
      if (stored) {
        try { setProject({ ...initialProject, ...JSON.parse(stored) }); } catch { /* keep defaults */ }
      }
      const storedAnswers = window.localStorage.getItem("habitations-answers-v1");
      if (storedAnswers) {
        try { setAnswers({ ...initialModuleAnswers, ...JSON.parse(storedAnswers) }); } catch { /* keep defaults */ }
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      window.localStorage.setItem("habitations-project-v1", JSON.stringify(project));
      setSaved(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [project]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      window.localStorage.setItem("habitations-answers-v1", JSON.stringify(answers));
      setSaved(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [answers]);

  const update = <K extends keyof ProjectState>(key: K, value: ProjectState[K]) => {
    setSaved(false);
    setProject((current) => ({ ...current, [key]: value }));
  };
  const updateAnswer = (key: string, value: ModuleValue) => {
    setSaved(false);
    setAnswers((current) => ({ ...current, [key]: value }));
  };
  const activeChapter = chapters.find((chapter) => chapter.id === active) ?? chapters[0];
  const activeModule = useMemo(() => getModuleConfig(active, compliance.context, answers), [active, answers, compliance.context]);
  const activeIssueCount = compliance.counts[active] ?? 0;

  const openHabitation = () => {
    setActive("classification");
    setCurrentView("habitation");
    window.scrollTo({ top: 0 });
  };

  if (currentView === "welcome") {
    const erpName = currentErpName();
    return (
      <main className="home screen-app">
        <div className="home-copy">
          <Image className="home-logo" src="/qualiconsult-logo.png" alt="Groupe Qualiconsult" width={456} height={256} />
          <div>
            <h1>Contrôle de la sécurité incendie</h1>
            <p>Répondez aux questions, l’outil applique les articles et relève les non-conformités.</p>
          </div>
          <div className="home-choices">
            <h2>Quel bâtiment contrôlez-vous ?</h2>
            <button type="button" className="home-choice erp-card" onClick={() => { setCurrentView("erp"); window.scrollTo({ top: 0 }); }}>
              <Icon name="erp" /><span><strong>Établissement recevant du public</strong><small>{erpName ? `Reprendre : ${erpName}` : "Règlement du 25 juin 1980, articles CO 1 à CO 25"}</small></span><Icon name="arrow" />
            </button>
            <button type="button" className="home-choice habitation-card" onClick={openHabitation}>
              <Icon name="habitation" /><span><strong>Habitation</strong><small>Arrêté du 31 janvier 1986 modifié</small></span><Icon name="arrow" />
            </button>
          </div>
          <p className="home-note">Vos réponses s’enregistrent dans ce navigateur. Rien n’est envoyé sur Internet.</p>
        </div>
        <Image className="home-visual" src="/hero-securite-incendie-qualiconsult.webp" alt="Coupe d’un bâtiment montrant les escaliers et les conduits de désenfumage" width={1659} height={948} />
      </main>
    );
  }

  if (currentView === "erp") {
    return (
      <div className="erp-screen">
        <ErpErrorBoundary><ErpModule onHome={() => { setCurrentView("welcome"); window.scrollTo({ top: 0 }); }} /></ErpErrorBoundary>
      </div>
    );
  }

  return (
    <>
    <div className={`app-shell screen-app ${sidebarOpen ? "" : "sidebar-closed"}`}>
      {sidebarOpen && <aside className="sidebar">
        <button className="sidebar-close" type="button" onClick={() => setSidebarOpen(false)} aria-label="Fermer la barre latérale" title="Fermer la barre latérale"><Icon name="close" /></button>
        <div className="brand"><Image className="brand-logo" src="/qualiconsult-logo.png" alt="Groupe Qualiconsult" width={228} height={128} priority /></div>
        <div className="product-name"><strong>Qualiconsult Habitations</strong><small>Assistant de sécurité incendie</small></div>
        <div className="project-mini"><span className={`status-dot ${result.tone}`} /><div><small>Projet actif</small><strong>{project.projectName || "Sans nom"}</strong></div></div>
        <nav aria-label="Modules de l’étude">
          <p className="nav-label">Étude réglementaire</p>
          {chapters.map((chapter) => (
            <button className={`nav-item ${active === chapter.id ? "active" : ""} ${compliance.counts[chapter.id] ? "has-danger" : ""}`} key={chapter.id} onClick={() => { setActive(chapter.id); if (window.matchMedia("(max-width: 980px)").matches) setSidebarOpen(false); window.scrollTo({ top: 0 }); }} type="button">
              <span className="nav-number">{chapter.number}</span><span><strong>{chapter.title}</strong><small>{chapter.subtitle}</small></span><em>{chapter.articles}</em>
              {!!compliance.counts[chapter.id] && <span className="nav-danger" aria-label={`${compliance.counts[chapter.id]} non-conformité${compliance.counts[chapter.id] > 1 ? "s" : ""}`}>{compliance.counts[chapter.id]}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer"><div className="progress-copy"><span>Modules disponibles</span><strong>{chapters.length} / {chapters.length}</strong></div><div className="progress-track"><span style={{ width: "100%" }} /></div><button type="button" onClick={() => window.print()}><Icon name="report" />Exporter le rapport</button></div>
      </aside>}

      <main className="main">
        <header className="topbar">
          <div className="breadcrumbs">{!sidebarOpen && <button className="sidebar-reopen" type="button" onClick={() => setSidebarOpen(true)} aria-label="Ouvrir la barre latérale"><Icon name="menu" />Menu</button>}<button type="button" onClick={() => { setCurrentView("welcome"); window.scrollTo({ top: 0 }); }} aria-label="Revenir à l’accueil" title="Revenir à l’accueil"><Icon name="home" /></button><span>/</span><span>Habitation</span><span>/</span><strong>{activeChapter.title}</strong></div>
          <div className="top-actions"><span className={`save-state ${saved ? "saved" : ""}`}><Icon name="save" />{saved ? "Enregistré" : "Enregistrement…"}</span><button className="outline-button" type="button" onClick={() => window.print()}><Icon name="report" />Rapport PDF</button></div>
        </header>

        <div className="content">
          {active === "classification" ? (
            <>
              <section className={`classification-banner ${result.tone}`}>
                <div><span>Classement calculé</span><strong>{result.family}</strong></div><p>{result.detail}</p><span className="classification-live"><Icon name={result.tone === "danger" ? "alert" : "check"} />Analyse mise à jour instantanément</span>
              </section>

              <section className="project-fields card" id="project-identification">
                <div className="section-heading"><span className="step-badge">A</span><div><h2>Identification du projet</h2><p>Ces informations apparaîtront dans le rapport final.</p></div></div>
                <div className="field-grid two"><label><span>Nom du projet / Adresse</span><input value={project.projectName} onChange={(event) => update("projectName", event.target.value)} /></label><label><span>Architecte</span><input value={project.architect} onChange={(event) => update("architect", event.target.value)} /></label></div>
              </section>

              <section className="card questionnaire">
                <div className="section-heading"><span className="step-badge">B</span><div><h2>Questions de classement</h2><p>Arrêté du 31 janvier 1986 modifié.</p></div><span className="question-count">{project.collective === "Oui" && project.floors > 3 && project.height <= 28 ? "5 questions" : project.collective === "Non" ? "4 questions" : "3 questions"}</span></div>
                <div className="question-list">
                  <div className="question"><span className="q-index">01</span><div className="q-copy"><h3>Le bâtiment comporte-t-il des logements superposés ?</h3><p>Une réponse positive caractérise une habitation collective.</p></div><div className="choices"><Choice value="Oui" selected={project.collective === "Oui"} onSelect={() => update("collective", "Oui")} /><Choice value="Non" selected={project.collective === "Non"} onSelect={() => update("collective", "Non")} /></div></div>
                  {project.collective === "Non" && <div className="question nested"><span className="q-index">01b</span><div className="q-copy"><h3>La maison est-elle construite en bande ?</h3><p>Sinon, elle sera considérée isolée ou jumelée.</p></div><div className="choices"><Choice value="Oui" selected={project.banded === "Oui"} onSelect={() => update("banded", "Oui")} /><Choice value="Non" selected={project.banded === "Non"} onSelect={() => update("banded", "Non")} /></div></div>}
                  <div className="question"><span className="q-index">02</span><div className="q-copy"><h3>Nombre d’étages au-dessus du rez-de-chaussée</h3><p>Exemple : R+3 correspond à 3 étages.</p></div><label className="number-field"><input type="number" min="0" max="30" value={project.floors} onChange={(event) => update("floors", Number(event.target.value))} /><span>étages</span></label></div>
                  <div className="question"><span className="q-index">03</span><div className="q-copy"><h3>Hauteur du plancher bas du logement le plus haut</h3><p>Mesurée depuis le sol accessible aux engins de secours.</p></div><label className="number-field"><input type="number" min="0" step="0.5" value={project.height} onChange={(event) => update("height", Number(event.target.value))} /><span>mètres</span></label></div>
                  {project.collective === "Oui" && project.floors > 3 && project.height <= 28 && <>
                    <div className="question"><span className="q-index">04</span><div className="q-copy"><h3>Distance maximale entre porte palière et escalier</h3><p>Mesure à l’étage, depuis la porte la plus éloignée.</p></div><label className="number-field"><input type="number" min="0" step="0.5" value={project.stairDistance} onChange={(event) => update("stairDistance", Number(event.target.value))} /><span>mètres</span></label></div>
                    <div className="question"><span className="q-index">05</span><div className="q-copy"><h3>Les escaliers sont-ils accessibles depuis une voie échelle au RDC ?</h3><p>Voie permettant l’intervention des camions échelle.</p></div><div className="choices"><Choice value="Oui" selected={project.ladderAccess === "Oui"} onSelect={() => update("ladderAccess", "Oui")} /><Choice value="Non" selected={project.ladderAccess === "Non"} onSelect={() => update("ladderAccess", "Non")} /></div></div>
                  </>}
                </div>
              </section>

              <section className="next-section"><div><span>Étape suivante</span><h2>Éléments porteurs & planchers</h2><p>Articles 5 et 6 · exigences de stabilité et coupe-feu.</p></div><button className="primary-button" type="button" onClick={() => setActive("structure")}>Continuer l’étude<Icon name="arrow" /></button></section>
            </>
          ) : activeModule ? (
            <section className="module-page">
              <div className="module-hero"><div><span className="eyebrow">{activeModule.kicker}</span><h1>{activeModule.title}</h1><p>{activeModule.intro}</p></div><div className={`family-chip ${result.tone}`}><small>Famille appliquée</small><strong>{result.family}</strong><button type="button" onClick={() => setActive("classification")}>Modifier le classement</button></div></div>
              <div className="module-grid">
                <div className="card module-questions"><div className="section-heading"><span className="step-badge">Q</span><div><h2>Caractéristiques du projet</h2><p>Les questions non applicables sont masquées automatiquement.</p></div><span className="question-count">{activeModule.questions.length} question{activeModule.questions.length > 1 ? "s" : ""}</span></div><div className="question-list">{activeModule.questions.map((question) => <div className="question" key={question.id}><span className="q-index">{question.index}</span><div className="q-copy"><h3>{question.title}</h3>{question.hint && <p>{question.hint}</p>}</div><ModuleInput question={question} value={answers[question.id] ?? ""} onChange={(next) => updateAnswer(question.id, next)} /></div>)}</div></div>
                <aside className="results-panel"><div className="results-heading"><div><span>Analyse instantanée</span><h2>Prescriptions</h2>{activeIssueCount > 0 && <strong className="nonconformity-count">{activeIssueCount} non-conformité{activeIssueCount > 1 ? "s" : ""}</strong>}</div><span className="live-badge"><i />EN DIRECT</span></div><div className="result-list" aria-live="polite">{activeModule.results.map((item, index) => <article className={`result-item ${item.tone}`} key={`${item.label}-${index}`}><span className="result-icon"><Icon name={item.tone === "danger" ? "alert" : "check"} /></span><div><small>{item.label}</small><p>{item.text}</p></div></article>)}</div><div className="reminder"><strong>À retenir</strong>{activeModule.reminder.map((item) => <p key={item}>{item}</p>)}</div></aside>
              </div>
              <div className="module-actions"><button className="outline-button" type="button" onClick={() => setActive(chapters[Math.max(0, chapters.findIndex((item) => item.id === active) - 1)].id)}>Étape précédente</button><button className="primary-button" type="button" onClick={() => { const index = chapters.findIndex((item) => item.id === active); setActive(chapters[Math.min(chapters.length - 1, index + 1)].id); }}>Étape suivante<Icon name="arrow" /></button></div>
            </section>
          ) : (
            <section className="module-placeholder"><span className="eyebrow">{activeChapter.articles}</span><h1>{activeChapter.title}</h1><p>Module indisponible.</p></section>
          )}
        </div>
      </main>
    </div>
    <section className="report-document" aria-label="Rapport de conformité réglementaire">
      <div className="report-content">
        <header className="report-header">
          <Image src="/qualiconsult-logo.png" alt="Groupe Qualiconsult" width={228} height={128} />
          <div><span>Qualiconsult Habitations</span><h1>Rapport de conformité réglementaire</h1></div>
        </header>
        <div className="report-project">
          <div><small>Projet / Adresse</small><strong>{project.projectName || "Sans nom"}</strong></div>
          <div><small>Architecte</small><strong>{project.architect || "Non renseigné"}</strong></div>
          <div><small>Classement</small><strong>{result.family}</strong></div>
        </div>
        <div className="report-kpis">
          <div className="success"><strong>{compliance.compliant.length}</strong><span>Points conformes</span></div>
          <div className="warning"><strong>{compliance.requirements.length}</strong><span>Exigences à respecter</span></div>
          <div className="danger"><strong>{compliance.issues.length}</strong><span>Non-conformités</span></div>
        </div>
        <ReportSection title="Points conformes" subtitle="Éléments validés par l’analyse" tone="success" entries={compliance.compliant} />
        <ReportSection title="Exigences réglementaires" subtitle="Éléments attendus et prescriptions à respecter" tone="warning" entries={compliance.requirements} />
        <ReportSection title="Non-conformités relevées" subtitle="Écarts nécessitant une action corrective" tone="danger" entries={compliance.issues} />
        <footer className="report-footer"><span>Rapport généré depuis Qualiconsult Habitations</span><strong>{compliance.compliant.length} conformes · {compliance.requirements.length} exigences · {compliance.issues.length} non-conformités</strong></footer>
      </div>
    </section>
    </>
  );
}
