import { useMemo, useState } from "react";
import { Icon, Modal } from "./ui";

export type SearchEntry = { id: string; view: string; anchor?: string; question?: string; code: string; label: string; hint: string };

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Recherche rapide (Ctrl + K) dans les écrans, les articles et les questions affichées. */
export function ErpSearch({ entries, onPick, onClose }: { entries: SearchEntry[]; onPick: (entry: SearchEntry) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const results = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    const compact = fold(query).replace(/\s/g, "");
    const found = entries.filter((entry) => {
      const text = fold(`${entry.code} ${entry.label} ${entry.hint}`);
      return words.every((word) => text.includes(word)) || (compact.length > 2 && fold(entry.code).replace(/\s/g, "").startsWith(compact));
    });
    return (query ? found : entries.filter((entry) => !entry.question && !entry.anchor)).slice(0, 12);
  }, [entries, query]);
  const active = Math.min(index, results.length - 1);
  return (
    <Modal title="Rechercher" onClose={onClose} className="search-modal">
      <label className="search-field big"><Icon name="search" />
        <input
          type="search" value={query} placeholder="CO 21, porte, sommeil, rapport…" aria-label="Article, mot ou écran"
          role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={results[active] ? `search-${active}` : undefined}
          onChange={(event) => { setQuery(event.target.value); setIndex(0); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") { event.preventDefault(); setIndex(Math.min(active + 1, results.length - 1)); }
            if (event.key === "ArrowUp") { event.preventDefault(); setIndex(Math.max(active - 1, 0)); }
            if (event.key === "Enter" && results[active]) { event.preventDefault(); onPick(results[active]); }
          }}
        />
      </label>
      {results.length === 0 ? <p className="muted">Rien trouvé. Les questions qui ne sont pas encore affichées ne sont pas dans la recherche.</p> : (
        <ul id="search-results" role="listbox" aria-label="Résultats">
          {results.map((entry, position) => (
            <li key={entry.id} id={`search-${position}`} role="option" aria-selected={position === active} onMouseEnter={() => setIndex(position)} onClick={() => onPick(entry)}>
              <b>{entry.code}</b><span>{entry.label}</span><small>{entry.hint}</small>
            </li>
          ))}
        </ul>
      )}
      <p className="shortcuts"><kbd>S</kbd> question suivante sans réponse <kbd>O</kbd> <kbd>N</kbd> répondre oui ou non à la question active</p>
    </Modal>
  );
}
