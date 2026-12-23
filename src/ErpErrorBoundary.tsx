import { Component, type ReactNode } from "react";
import { clearErpStorage, exportErpStorage } from "./persist";

/** Télécharge l’analyse enregistrée dans un fichier .json. */
export function downloadErpExport(fileName: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(exportErpStorage(), null, 2)], { type: "application/json" }));
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** Si l’analyse enregistrée fait planter l’écran, on propose une sortie au lieu d’une page blanche. */
export class ErpErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <section className="erp-crash" role="alert">
        <h1>L’analyse ERP ne peut pas s’afficher</h1>
        <p>Les réponses enregistrées dans ce navigateur sont peut-être abîmées. Rechargez d’abord la page. Si le problème continue, téléchargez une copie de secours, puis repartez d’une analyse vide.</p>
        <div>
          <button type="button" className="primary-button" onClick={() => window.location.reload()}>Recharger la page</button>
          <button type="button" className="outline-button" onClick={() => downloadErpExport("analyse-erp-secours.json")}>Télécharger une copie</button>
          <button type="button" className="outline-button" onClick={() => {
            if (!window.confirm("Effacer l’analyse ERP de ce navigateur ?")) return;
            clearErpStorage();
            window.location.reload();
          }}>Repartir d’une analyse vide</button>
        </div>
      </section>
    );
  }
}
