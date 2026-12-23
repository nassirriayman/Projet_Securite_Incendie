import { useEffect, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";

/* ------------------------------------------------------------------ */
/*  Enregistrement automatique dans le navigateur (localStorage)       */
/*  Même principe que la partie Habitation : écriture ~0,45 s après    */
/*  la dernière modification, relecture à l’ouverture de la page.      */
/* ------------------------------------------------------------------ */

export const ERP_STORAGE_PREFIX = "erp-v1.";
const SAVE_DELAY = 450;

/* Petit état global « enregistrement en cours » pour l’indicateur. */
let pending = 0;
/** Bloque les écritures pendant l’effacement (avant rechargement de la page). */
let suspended = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useSaveState() {
  return useSyncExternalStore(subscribe, () => pending === 0, () => true);
}

function readStored<T>(key: string, initial: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return initial;
    const parsed = JSON.parse(raw) as T;
    // Objets : on complète avec les valeurs par défaut (nouvelles clés ajoutées plus tard).
    if (initial && typeof initial === "object" && !Array.isArray(initial) && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ...initial, ...parsed };
    }
    return parsed;
  } catch {
    return initial;
  }
}

/** Comme useState, mais la valeur est enregistrée automatiquement sous la clé donnée. */
export function usePersistentState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const storageKey = ERP_STORAGE_PREFIX + key;
  const [value, setValue] = useState<T>(() => readStored(storageKey, initial));
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pending -= 1;
      notify();
    };
    pending += 1;
    notify();
    const timer = window.setTimeout(() => {
      try {
        if (!suspended) window.localStorage.setItem(storageKey, JSON.stringify(value));
      } catch {
        /* stockage plein ou désactivé : on continue sans enregistrer */
      }
      finish();
    }, SAVE_DELAY);
    return () => {
      window.clearTimeout(timer);
      finish();
    };
  }, [storageKey, value]);

  return [value, setValue];
}

/** Efface toute l’analyse ERP enregistrée dans ce navigateur. */
export function clearErpStorage() {
  suspended = true;
  try {
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith(ERP_STORAGE_PREFIX))
      .forEach((key) => window.localStorage.removeItem(key));
  } catch {
    /* rien à effacer */
  }
}

/* ------------------------------------------------------------------ */
/*  Export / import de l’analyse dans un fichier .json                 */
/* ------------------------------------------------------------------ */

const EXPORT_KIND = "analyse-erp";
const EXPORT_VERSION = 1;

type ErpExport = { kind: string; version: number; exportedAt: string; data: Record<string, string> };

/** Rassemble toutes les réponses ERP du navigateur, pour les télécharger. */
export function exportErpStorage(): ErpExport {
  const data: Record<string, string> = {};
  try {
    Object.keys(window.localStorage)
      .filter((key) => key.startsWith(ERP_STORAGE_PREFIX))
      .forEach((key) => {
        const value = window.localStorage.getItem(key);
        if (value !== null) data[key.slice(ERP_STORAGE_PREFIX.length)] = value;
      });
  } catch {
    /* stockage indisponible : fichier vide */
  }
  return { kind: EXPORT_KIND, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), data };
}

/** Remplace l’analyse du navigateur par celle d’un fichier exporté. Lève une erreur lisible si le fichier ne convient pas. */
export function importErpStorage(content: unknown) {
  const file = content as Partial<ErpExport> | null;
  if (!file || typeof file !== "object" || file.kind !== EXPORT_KIND || !file.data || typeof file.data !== "object") {
    throw new Error("Ce fichier n’est pas une analyse ERP exportée depuis cet outil.");
  }
  if (typeof file.version !== "number" || file.version > EXPORT_VERSION) {
    throw new Error("Ce fichier vient d’une version plus récente de l’outil : rechargez la page puis réessayez.");
  }
  const entries = Object.entries(file.data).filter(([key, value]) => {
    if (typeof value !== "string" || !/^[a-z0-9._-]+$/i.test(key)) return false;
    try { JSON.parse(value); return true; } catch { return false; }
  });
  if (!entries.length) throw new Error("Ce fichier ne contient aucune réponse.");
  clearErpStorage(); // bloque aussi les enregistrements en attente
  entries.forEach(([key, value]) => window.localStorage.setItem(ERP_STORAGE_PREFIX + key, value));
}
