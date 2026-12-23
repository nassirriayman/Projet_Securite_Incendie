import { useEffect, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";

/* ------------------------------------------------------------------ */
/*  Enregistrement automatique dans le navigateur (localStorage)       */
/*  Écriture ~0,45 s après la dernière modification, et tout de suite  */
/*  quand on quitte la page ou l’écran, pour ne perdre aucune réponse. */
/* ------------------------------------------------------------------ */

export const ERP_STORAGE_PREFIX = "erp-v1.";
const SAVE_DELAY = 450;

export type SaveState = "saved" | "saving" | "error" | "conflict";

/** Valeurs modifiées mais pas encore écrites (clé complète → valeur). */
const queue = new Map<string, unknown>();
/** Bloque les écritures pendant l’effacement ou l’import (avant rechargement de la page). */
let suspended = false;
let failed = false;
/** Une autre fenêtre a modifié la même analyse. */
let conflict = false;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const saveState = (): SaveState => (failed ? "error" : conflict ? "conflict" : queue.size ? "saving" : "saved");

export function useSaveState() {
  return useSyncExternalStore(subscribe, saveState, () => "saved" as SaveState);
}

function writeQueued(storageKey: string) {
  if (!queue.has(storageKey) || suspended) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(queue.get(storageKey)));
    queue.delete(storageKey);
    failed = false;
  } catch {
    // Stockage plein ou bloqué : la valeur reste en attente et l’indicateur le signale.
    failed = true;
  }
  notify();
}

/** Écrit immédiatement tout ce qui est en attente. */
export function flushSaves() {
  [...queue.keys()].forEach(writeQueued);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushSaves);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushSaves(); });
  window.addEventListener("storage", (event) => {
    if (event.key?.startsWith(ERP_STORAGE_PREFIX) && !event.key.startsWith(`${ERP_STORAGE_PREFIX}menu.`)) {
      conflict = true;
      notify();
    }
  });
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Vrai si la valeur relue a la même forme que la valeur par défaut. */
function sameShape(value: unknown, initial: unknown) {
  if (Array.isArray(initial)) return Array.isArray(value);
  if (isRecord(initial)) return isRecord(value);
  if (typeof initial === "number") return typeof value === "number" && Number.isFinite(value);
  return typeof value === typeof initial;
}

function readStored<T>(key: string, initial: T, valid?: (value: T) => boolean): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return initial;
    const parsed: unknown = JSON.parse(raw);
    if (!sameShape(parsed, initial)) return initial;
    let value = parsed as T;
    if (isRecord(initial) && isRecord(parsed)) {
      // On complète avec les valeurs par défaut, et on écarte les champs abîmés.
      const merged: Record<string, unknown> = { ...initial };
      Object.entries(parsed).forEach(([name, item]) => {
        if (item === null || item === undefined) return;
        if (name in initial && !sameShape(item, initial[name])) return;
        merged[name] = item;
      });
      value = merged as T;
    }
    return valid && !valid(value) ? initial : value;
  } catch {
    return initial;
  }
}

/**
 * Comme useState, mais la valeur est enregistrée automatiquement sous la clé donnée.
 * `valid` permet de refuser une valeur enregistrée qui n’existe pas (ou plus) dans l’outil.
 */
export function usePersistentState<T>(key: string, initial: T, valid?: (value: T) => boolean): [T, Dispatch<SetStateAction<T>>] {
  const storageKey = ERP_STORAGE_PREFIX + key;
  const [value, setValue] = useState<T>(() => readStored(storageKey, initial, valid));
  const lastValue = useRef(value);

  useEffect(() => {
    if (Object.is(lastValue.current, value)) return;
    lastValue.current = value;
    queue.set(storageKey, value);
    notify();
    const timer = window.setTimeout(() => writeQueued(storageKey), SAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [storageKey, value]);

  // Écran quitté (retour à l’accueil) : on écrit sans attendre.
  useEffect(() => () => writeQueued(storageKey), [storageKey]);

  return [value, setValue];
}

const erpKeys = () => Object.keys(window.localStorage).filter((key) => key.startsWith(ERP_STORAGE_PREFIX));

/** Efface toute l’analyse ERP enregistrée dans ce navigateur (la page doit être rechargée ensuite). */
export function clearErpStorage() {
  suspended = true;
  queue.clear();
  try {
    erpKeys().forEach((key) => window.localStorage.removeItem(key));
  } catch {
    /* rien à effacer */
  }
}

/* ------------------------------------------------------------------ */
/*  Export / import de l’analyse dans un fichier .json                 */
/* ------------------------------------------------------------------ */

const EXPORT_KIND = "analyse-erp";
const EXPORT_VERSION = 1;
const MAX_IMPORT_SIZE = 1_000_000;

type ErpExport = { kind: string; version: number; exportedAt: string; data: Record<string, string> };

/** Rassemble toutes les réponses ERP du navigateur, y compris celles pas encore écrites. */
export function exportErpStorage(): ErpExport {
  flushSaves();
  const data: Record<string, string> = {};
  try {
    erpKeys().forEach((key) => {
      const value = window.localStorage.getItem(key);
      if (value !== null) data[key.slice(ERP_STORAGE_PREFIX.length)] = value;
    });
  } catch {
    /* stockage bloqué : on exporte au moins ce qui est en mémoire */
  }
  queue.forEach((value, key) => { data[key.slice(ERP_STORAGE_PREFIX.length)] = JSON.stringify(value); });
  return { kind: EXPORT_KIND, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), data };
}

/** Lit un fichier exporté et le contrôle, sans rien modifier. Lève une erreur en français s’il ne convient pas. */
export function readErpExport(text: string): Array<[string, string]> {
  if (text.length > MAX_IMPORT_SIZE) throw new Error("Ce fichier est trop gros pour être une analyse ERP.");
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    throw new Error("Fichier illisible : choisissez un fichier .json exporté depuis cet outil.");
  }
  if (!isRecord(content) || content.kind !== EXPORT_KIND || !isRecord(content.data)) {
    throw new Error("Ce fichier n’est pas une analyse ERP exportée depuis cet outil.");
  }
  if (typeof content.version !== "number" || content.version > EXPORT_VERSION) {
    throw new Error("Ce fichier vient d’une version plus récente de l’outil : rechargez la page puis réessayez.");
  }
  const entries = Object.entries(content.data).filter((entry): entry is [string, string] => {
    const [key, value] = entry;
    if (typeof value !== "string" || !/^[a-z0-9._-]+$/i.test(key)) return false;
    try { return JSON.parse(value) !== null; } catch { return false; }
  });
  if (!entries.length) throw new Error("Ce fichier ne contient aucune réponse.");
  return entries;
}

/** Remplace l’analyse du navigateur. En cas d’échec, l’ancienne analyse est remise en place. */
export function importErpStorage(entries: Array<[string, string]>) {
  flushSaves();
  const backup = erpKeys().map((key): [string, string] => [key, window.localStorage.getItem(key) ?? ""]);
  try {
    clearErpStorage();
    entries.forEach(([key, value]) => window.localStorage.setItem(ERP_STORAGE_PREFIX + key, value));
  } catch {
    erpKeys().forEach((key) => window.localStorage.removeItem(key));
    backup.forEach(([key, value]) => window.localStorage.setItem(key, value));
    suspended = false;
    throw new Error("Import impossible (stockage du navigateur plein). Votre analyse actuelle est conservée.");
  }
}
