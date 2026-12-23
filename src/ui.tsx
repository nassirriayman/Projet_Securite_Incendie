import { useEffect, useRef, type ReactNode } from "react";

/* Briques visuelles communes à tout le site : icônes, badges de statut, fenêtres. */

const PATHS = {
  home: <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5M9 21v-7h6v7" /></>,
  report: <><path d="M6 2h9l4 4v16H6z" /><path d="M14 2v5h5M9 12h6M9 16h6" /></>,
  save: <><path d="M5 3h12l2 2v16H5z" /><path d="M8 3v6h8V3M8 21v-7h8v7" /></>,
  arrow: <path d="M5 12h14M14 7l5 5-5 5" />,
  check: <path d="m5 12 4 4L19 6" />,
  alert: <><path d="M12 3 2.7 20h18.6z" /><path d="M12 9v4M12 17h.01" /></>,
  cross: <path d="m7 7 10 10M17 7 7 17" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  open: <circle cx="12" cy="12" r="8" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  habitation: <><path d="M3 21h18M5 21V9l7-5 7 5v12M9 21v-7h6v7" /><path d="M9 10h.01M15 10h.01" /></>,
  erp: <><path d="M3 21h18M5 21V7h14v14M8 7V3h8v4M8 11h2M14 11h2M8 15h2M14 15h2M11 21v-4h2v4" /></>,
  back: <path d="M19 12H5M10 7l-5 5 5 5" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  overview: <><path d="M3 21h18M6 21V8h12v13M4 8h16M6 14.5h12M12 8v13" /></>,
  tasks: <><path d="M10 6h10M10 12h10M10 18h10" /><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  edit: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13 7 4 4" /></>,
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  upload: <path d="M12 16V5M7 9l5-5 5 5M5 20h14" />,
};
export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" className={`icon icon-${name}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{PATHS[name]}</svg>;
}

/** Statuts du contrôle. Toujours une icône et un mot : la couleur seule ne suffit pas. */
export type BadgeTone = "ok" | "nc" | "check" | "info" | "open";
const BADGE_ICON: Record<BadgeTone, IconName> = { ok: "check", nc: "cross", check: "alert", info: "info", open: "open" };

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <span className={`badge ${tone}`}><Icon name={BADGE_ICON[tone]} />{children}</span>;
}

/** Fenêtre au-dessus de la page. Échap et clic à l’extérieur la ferment. */
export function Modal({ title, onClose, children, className = "" }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Le curseur va dans le premier champ (ou sur la première action), pas sur la croix.
    dialog?.querySelector<HTMLElement>(".modal-body > :not(header) :is(input:not([type=radio]), textarea, select, button)")?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onMouseDown={(event) => { if (event.target === ref.current) onClose(); }}
    >
      <div className="modal-body">
        <header><h2>{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Fermer"><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  );
}

export type ConfirmRequest = { title: string; text: string; action: string; danger?: boolean; onConfirm: () => void };

export function ConfirmModal({ request, onClose }: { request: ConfirmRequest; onClose: () => void }) {
  return (
    <Modal title={request.title} onClose={onClose}>
      <p>{request.text}</p>
      <div className="modal-actions">
        <button type="button" className="outline-button" onClick={onClose}>Annuler</button>
        <button type="button" className={request.danger ? "danger-button" : "primary-button"} onClick={() => { onClose(); request.onConfirm(); }}>{request.action}</button>
      </div>
    </Modal>
  );
}
