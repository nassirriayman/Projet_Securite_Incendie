import { BuildingView, type ZoneState } from "./BuildingView";
import {
  MAX_BASEMENTS, MAX_FLOORS, buildModel, levelLabel, levelsOf, newVolume, startingConfig,
  type Building, type BuildingConfig, type BuildingFacts, type Volume,
} from "./buildingModel";
import { Icon, Modal } from "./ui";

/** Nombre entier facultatif : un champ vide veut dire « à préciser », et non zéro. */
function CountField({ label, value, max, unit, onChange }: { label: string; value: number | null; max: number; unit?: string; onChange: (next: number | null) => void }) {
  return (
    <label className="count-field">
      <span>{label}</span>
      <div>
        <input type="number" inputMode="numeric" min="0" max={max} step="1" value={value ?? ""} placeholder="À préciser"
          onChange={(event) => onChange(event.target.value === "" ? null : Math.min(max, Math.max(0, Math.floor(Number(event.target.value) || 0))))} />
        {unit && <small>{unit}</small>}
      </div>
    </label>
  );
}

function Choices<T>({ label, value, options, onChange }: { label: string; value: T | null; options: Array<{ value: T; label: string }>; onChange: (next: T | null) => void }) {
  return (
    <div className="count-field" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="mini-choices">
        {options.map((option) => (
          <button type="button" key={option.label} className={`choice ${value === option.value ? "selected" : ""}`} aria-pressed={value === option.value} onClick={() => onChange(value === option.value ? null : option.value)}>{option.label}</button>
        ))}
      </div>
    </div>
  );
}

const nextId = (prefix: string, used: string[]) => {
  let number = used.length + 1;
  while (used.includes(`${prefix}${number}`)) number += 1;
  return `${prefix}${number}`;
};

export function BuildingConfigModal({ config, facts, states, onChange, onClose }: {
  config: BuildingConfig;
  facts: BuildingFacts;
  states: Record<string, ZoneState>;
  onChange: (next: BuildingConfig) => void;
  onClose: () => void;
}) {
  const current = config.buildings.length ? config : startingConfig(facts);
  const buildings = current.buildings;
  const volumeIds = buildings.flatMap((building) => building.volumes.map((volume) => volume.id));
  const several = buildings.length > 1;

  const setBuilding = (id: string, change: (building: Building) => Building) =>
    onChange({ buildings: buildings.map((building) => (building.id === id ? change(building) : building)) });
  const setVolume = (building: Building, id: string, changes: Partial<Volume>) =>
    setBuilding(building.id, (item) => ({ ...item, volumes: item.volumes.map((volume) => (volume.id === id ? { ...volume, ...changes } : volume)) }));

  return (
    <Modal title="Configuration du bâtiment" onClose={onClose} className="wide-modal">
      <p>Le schéma se construit avec cette fiche et vos réponses. Laissez vide ce que vous ne savez pas : rien ne sera inventé. Cette fiche ne change aucune réponse du questionnaire.</p>
      <div className="config-preview"><BuildingView model={buildModel(config, facts)} states={states} mode="level" maxHeight={210} /></div>

      {buildings.map((building, b) => (
        <section className="config-building" key={building.id}>
          {several && (
            <header>
              <label><span className="sr-only">Nom du bâtiment {b + 1}</span><input value={building.name} placeholder={`Bâtiment ${b + 1}`} onChange={(event) => setBuilding(building.id, (item) => ({ ...item, name: event.target.value }))} /></label>
              <button type="button" className="text-button danger" onClick={() => onChange({ buildings: buildings.filter((item) => item.id !== building.id) })}>Retirer ce bâtiment</button>
            </header>
          )}
          {building.volumes.map((volume, v) => {
            const wings = building.volumes.length > 1;
            const levels = levelsOf(volume, volume.floors !== null);
            return (
              <div className="config-volume" key={volume.id}>
                {wings && (
                  <header>
                    <label><span className="sr-only">Nom de l’aile {v + 1}</span><input value={volume.name} placeholder={`Aile ${v + 1}`} onChange={(event) => setVolume(building, volume.id, { name: event.target.value })} /></label>
                    <button type="button" className="text-button danger" onClick={() => setBuilding(building.id, (item) => ({ ...item, volumes: item.volumes.filter((other) => other.id !== volume.id) }))}>Retirer cette aile</button>
                  </header>
                )}
                <div className="config-grid">
                  <CountField label="Étages (au-dessus du rez-de-chaussée)" value={volume.floors} max={MAX_FLOORS} onChange={(floors) => setVolume(building, volume.id, { floors })} />
                  <CountField label="Sous-sols" value={volume.basements} max={MAX_BASEMENTS} onChange={(basements) => setVolume(building, volume.id, { basements })} />
                  <CountField label="Emprise au sol" value={volume.area} max={1000000} unit="m²" onChange={(area) => setVolume(building, volume.id, { area })} />
                  <Choices label="Toiture" value={volume.roof} options={[{ value: "flat" as const, label: "Plate" }, { value: "pitched" as const, label: "En pente" }]} onChange={(roof) => setVolume(building, volume.id, { roof })} />
                  <Choices label="Combles utilisés comme un niveau" value={volume.attic} options={[{ value: true, label: "Oui" }, { value: false, label: "Non" }]} onChange={(attic) => setVolume(building, volume.id, { attic })} />
                </div>
                {levels.length > 0 && (
                  <details>
                    <summary>Niveaux occupés par un tiers et zones{volume.tiers.length + volume.zones.length > 0 && ` (${volume.tiers.length + volume.zones.length})`}</summary>
                    <fieldset className="radio-row"><legend>Niveaux occupés par un tiers (logements, bureaux…)</legend>
                      {levels.map((level) => (
                        <label key={level}><input type="checkbox" checked={volume.tiers.includes(level)} onChange={(event) => setVolume(building, volume.id, { tiers: event.target.checked ? [...volume.tiers, level] : volume.tiers.filter((item) => item !== level) })} />{levelLabel(level)}</label>
                      ))}
                    </fieldset>
                    <div className="config-zones">
                      <strong>Zones à repérer sur le schéma</strong>
                      {volume.zones.map((zone) => (
                        <div key={zone.id}>
                          <select aria-label="Niveau de la zone" value={zone.level} onChange={(event) => setVolume(building, volume.id, { zones: volume.zones.map((item) => (item.id === zone.id ? { ...item, level: event.target.value } : item)) })}>
                            {(levels.includes(zone.level) ? levels : [zone.level, ...levels]).map((level) => <option key={level} value={level}>{levelLabel(level)}</option>)}
                          </select>
                          <input aria-label="Nom de la zone" value={zone.name} placeholder="Ex. : salle de lecture" onChange={(event) => setVolume(building, volume.id, { zones: volume.zones.map((item) => (item.id === zone.id ? { ...item, name: event.target.value } : item)) })} />
                          <button type="button" className="icon-button" aria-label={`Supprimer la zone ${zone.name}`} onClick={() => setVolume(building, volume.id, { zones: volume.zones.filter((item) => item.id !== zone.id) })}><Icon name="trash" /></button>
                        </div>
                      ))}
                      <button type="button" className="outline-button small" onClick={() => setVolume(building, volume.id, { zones: [...volume.zones, { id: nextId("z", volume.zones.map((zone) => zone.id)), level: levels.includes("0") ? "0" : levels[0], name: "" }] })}><Icon name="plus" />Ajouter une zone</button>
                    </div>
                  </details>
                )}
              </div>
            );
          })}
          <button type="button" className="outline-button small" onClick={() => setBuilding(building.id, (item) => ({ ...item, volumes: [...item.volumes, newVolume(nextId("v", volumeIds))] }))}><Icon name="plus" />Ajouter une aile{several ? " à ce bâtiment" : ""}</button>
        </section>
      ))}
      <div className="modal-actions">
        <button type="button" className="outline-button push-left" onClick={() => onChange({ buildings: [...buildings, { id: nextId("b", buildings.map((building) => building.id)), name: "", volumes: [newVolume(nextId("v", volumeIds))] }] })}><Icon name="plus" />Ajouter un bâtiment séparé</button>
        <button type="button" className="primary-button" onClick={() => { if (!config.buildings.length) onChange(current); onClose(); }}>Terminé</button>
      </div>
    </Modal>
  );
}
