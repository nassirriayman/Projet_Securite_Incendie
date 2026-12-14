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
