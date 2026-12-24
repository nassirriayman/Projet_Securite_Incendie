import type { ReportItem } from "./coQuestions";

/* ------------------------------------------------------------------ */
/*  Modèle du bâtiment : dossier + réponses → ce que l’on peut dessiner */
/*  Règle absolue : une caractéristique non renseignée vaut null et     */
/*  n’est jamais inventée. Le dessin la montre comme « à préciser ».    */
/* ------------------------------------------------------------------ */

export type Zone = { id: string; level: string; name: string };
export type Volume = {
  id: string;
  name: string;
  /** Étages au-dessus du rez-de-chaussée. null : non renseigné. */
  floors: number | null;
  basements: number | null;
  /** Combles formant un niveau. */
  attic: boolean | null;
  roof: "flat" | "pitched" | null;
  /** Emprise au sol en m², pour la largeur relative du dessin. */
  area: number | null;
  /** Niveaux occupés par un tiers. */
  tiers: string[];
  zones: Zone[];
};
/** Un bâtiment est fait d’un ou plusieurs volumes accolés (ailes). */
export type Building = { id: string; name: string; volumes: Volume[] };
export type BuildingConfig = { buildings: Building[] };

export const EMPTY_BUILDING: BuildingConfig = { buildings: [] };
export const MAX_FLOORS = 40;
export const MAX_BASEMENTS = 10;

export const newVolume = (id: string, name = ""): Volume => ({ id, name, floors: null, basements: null, attic: null, roof: null, area: null, tiers: [], zones: [] });

const countOrNull = (value: unknown, max: number) => value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max);
/** Refuse une configuration abîmée, pour ne jamais bloquer l’écran. */
export function isBuildingConfig(config: BuildingConfig) {
  return Array.isArray(config.buildings) && config.buildings.every((building) =>
    !!building && typeof building.id === "string" && typeof building.name === "string" && Array.isArray(building.volumes) && building.volumes.length > 0
    && building.volumes.every((volume) =>
      !!volume && typeof volume.id === "string" && typeof volume.name === "string"
      && countOrNull(volume.floors, MAX_FLOORS) && countOrNull(volume.basements, MAX_BASEMENTS)
      && (volume.attic === null || typeof volume.attic === "boolean")
      && (volume.roof === null || volume.roof === "flat" || volume.roof === "pitched")
      && (volume.area === null || (typeof volume.area === "number" && Number.isFinite(volume.area) && volume.area >= 0))
      && Array.isArray(volume.tiers) && volume.tiers.every((level) => typeof level === "string")
      && Array.isArray(volume.zones) && volume.zones.every((zone) => !!zone && typeof zone.id === "string" && typeof zone.level === "string" && typeof zone.name === "string")));
}

/* ---------- Niveaux ---------- */

/** Clés : « 0 » RDC, « 1 » 1er étage, « -1 » sous-sol, « c » combles, « t » toiture. */
export const levelLabel = (key: string) => {
  if (key === "0") return "Rez-de-chaussée";
  if (key === "c") return "Combles";
  if (key === "t") return "Toiture";
  const level = Number(key);
  if (level < 0) return level === -1 ? "1ᵉʳ sous-sol" : `${-level}ᵉ sous-sol`;
  return level === 1 ? "1ᵉʳ étage" : `${level}ᵉ étage`;
};
export const levelShort = (key: string) =>
  key === "0" ? "RDC" : key === "c" ? "Combles" : key === "t" ? "Toiture" : Number(key) < 0 ? `SS${-Number(key)}` : `R+${key}`;

/** Niveaux connus d’un volume, du plus haut au plus bas. */
export function levelsOf(volume: Volume, groundKnown = true): string[] {
  const floors = Array.from({ length: volume.floors ?? 0 }, (_, index) => String((volume.floors ?? 0) - index));
  const basements = Array.from({ length: volume.basements ?? 0 }, (_, index) => String(-(index + 1)));
  return [...(volume.attic ? ["c"] : []), ...floors, ...(groundKnown ? ["0"] : []), ...basements];
}

/* ---------- Faits tirés du questionnaire ---------- */

export type BuildingFacts = {
  hasFloors?: boolean;
  hasBasement?: boolean;
  /** Plancher bas du dernier niveau du bâtiment, en mètres. */
  topHeight?: number;
  publicHeight?: number;
  lateral?: boolean;
  facing?: boolean;
  stacked?: boolean;
  gap?: string;
  distribution?: string;
  /** Secteurs ou compartiments par niveau, si le nombre est donné. */
  cells?: number;
  facade?: "with" | "blind" | "both";
  roofLights?: boolean;
  access?: string;
  people?: number;
};

export function readFacts(
  reports: Record<string, ReportItem[]>,
  shared: { publicHeight?: number; topHeight?: number; distribution?: string; people?: number },
): BuildingFacts {
  const answer = (view: string, id: string) => reports[view]?.find((item) => item.id === id)?.answer ?? undefined;
  const yes = (view: string, id: string) => { const value = answer(view, id); return value === undefined ? undefined : value === "Oui"; };
  const count = (view: string, id: string) => { const value = parseInt((answer(view, id) ?? "").replace(/\s/g, ""), 10); return value > 0 ? value : undefined; };
  const kinds = answer("facade", "kinds");
  // « Bâtiment en rez-de-chaussée, sans étage » (CO 14) renseigne aussi l’absence d’étage.
  const groundOnly = yes("structure", "buildingRdc");
  return {
    hasFloors: yes("structure", "hasFloors") ?? (groundOnly === undefined ? undefined : !groundOnly),
    hasBasement: yes("structure", "hasBasement"),
    topHeight: shared.topHeight,
    publicHeight: shared.publicHeight,
    lateral: yes("isolement", "lateral") ?? yes("couverture", "lateral"),
    facing: yes("isolement", "facing"),
    stacked: yes("isolement", "stacked") ?? yes("structure", "stacked") ?? yes("facade", "stacked"),
    gap: answer("isolement", "gap"),
    distribution: shared.distribution,
    cells: shared.distribution === "sectors" ? count("distribution", "sectorCount") : shared.distribution === "compartments" ? count("distribution", "compCount") : undefined,
    facade: kinds === "Avec baies" ? "with" : kinds === "Sans baie" ? "blind" : kinds === "Les deux" ? "both" : undefined,
    roofLights: yes("couverture", "lights"),
    access: answer("construction", "f1.mode") ?? (yes("construction", "f1.ladder") ? "Voie échelle" : undefined),
    people: shared.people,
  };
}

/* ---------- Résultat ---------- */

export type MissingItem = { text: string; target: "config" | { view: string; question?: string } };
export type BuildingModel = {
  /** Vrai si la fiche « Configuration du bâtiment » a été remplie. */
  configured: boolean;
  buildings: Building[];
  facts: BuildingFacts;
  /** Le questionnaire dit qu’il y a des étages (ou des sous-sols), sans en donner le nombre. */
  someFloors: boolean;
  someBasements: boolean;
  missing: MissingItem[];
  conflicts: string[];
};

/** Fiche de départ : uniquement ce que le questionnaire établit sans ambiguïté. */
export function startingConfig(facts: BuildingFacts): BuildingConfig {
  return {
    buildings: [{
      id: "b1", name: "",
      volumes: [{ ...newVolume("v1"), floors: facts.hasFloors === false ? 0 : null, basements: facts.hasBasement === false ? 0 : null }],
    }],
  };
}

export const volumesOf = (model: Pick<BuildingModel, "buildings">) => model.buildings.flatMap((building) => building.volumes);

/** Nom affiché d’un volume : celui du dossier, sinon un nom neutre. */
export function volumeName(model: Pick<BuildingModel, "buildings">, id: string) {
  for (const [b, building] of model.buildings.entries()) {
    const v = building.volumes.findIndex((volume) => volume.id === id);
    if (v < 0) continue;
    const volume = building.volumes[v];
    const buildingName = building.name || (model.buildings.length > 1 ? `Bâtiment ${b + 1}` : "Bâtiment");
    if (building.volumes.length === 1) return volume.name || buildingName;
    const wing = volume.name || `Aile ${v + 1}`;
    return model.buildings.length > 1 ? `${buildingName}, ${wing}` : wing;
  }
  return "";
}

export function buildModel(config: BuildingConfig, facts: BuildingFacts): BuildingModel {
  const configured = config.buildings.length > 0;
  const buildings = configured ? config.buildings : startingConfig(facts).buildings;
  const volumes = buildings.flatMap((building) => building.volumes);
  const several = volumes.length > 1;
  const model: BuildingModel = {
    configured, buildings, facts, missing: [], conflicts: [],
    someFloors: facts.hasFloors === true && !several,
    someBasements: facts.hasBasement === true && !several,
  };

  const unknown = (label: string, test: (volume: Volume) => boolean) => {
    const names = volumes.filter(test).map((volume) => volumeName(model, volume.id));
    if (names.length) model.missing.push({ text: several ? `${label} (${names.join(", ")})` : label, target: "config" });
  };
  unknown("nombre d’étages", (volume) => volume.floors === null);
  unknown("nombre de sous-sols", (volume) => volume.basements === null);
  unknown("forme de la toiture", (volume) => volume.roof === null);
  unknown("présence de combles", (volume) => volume.roof === "pitched" && volume.attic === null);
  if (facts.stacked && !volumes.some((volume) => volume.tiers.some((level) => levelsOf(volume).includes(level)))) model.missing.push({ text: "niveau occupé par le tiers", target: "config" });
  if (!facts.facade) model.missing.push({ text: "façades avec ou sans baies", target: { view: "facade", question: "kinds" } });
  if (!facts.distribution) model.missing.push({ text: "mode de distribution", target: { view: "construction", question: "dist" } });
  if (facts.lateral === undefined || facts.facing === undefined) model.missing.push({ text: "présence de tiers", target: { view: "isolement", question: facts.lateral === undefined ? "lateral" : "facing" } });

  if (configured) {
    const known = volumes.every((volume) => volume.floors !== null);
    const knownBelow = volumes.every((volume) => volume.basements !== null);
    if (facts.hasFloors === false && volumes.some((volume) => (volume.floors ?? 0) > 0)) model.conflicts.push("La configuration compte des étages, mais la partie 04 répond qu’il n’y en a pas.");
    if (facts.hasFloors === true && known && volumes.every((volume) => volume.floors === 0)) model.conflicts.push("La configuration n’a aucun étage, mais la partie 04 répond qu’il y en a.");
    if (facts.hasBasement === false && volumes.some((volume) => (volume.basements ?? 0) > 0)) model.conflicts.push("La configuration compte des sous-sols, mais la partie 04 répond qu’il n’y en a pas.");
    if (facts.hasBasement === true && knownBelow && volumes.every((volume) => volume.basements === 0)) model.conflicts.push("La configuration n’a aucun sous-sol, mais la partie 04 répond qu’il y en a.");
    if (facts.stacked === false && volumes.some((volume) => volume.tiers.some((level) => levelsOf(volume).includes(level)))) model.conflicts.push("Un niveau est indiqué comme occupé par un tiers, mais la partie 03 répond qu’il n’y a pas de tiers au-dessus ou au-dessous.");
  }
  return model;
}

/* ---------- Localisation d’un point (non-conformité, réserve) ---------- */

/** « v1/2 » : 2e étage du volume v1. « v1/2/z3 » : zone z3 de ce niveau. « x » : extérieur. */
export type PlaceOption = { value: string; label: string; group: string };

export function placeOptions(model: BuildingModel): PlaceOption[] {
  const several = volumesOf(model).length > 1;
  const options: PlaceOption[] = [{ value: "x", label: "Extérieur, abords", group: "Site" }];
  volumesOf(model).forEach((volume) => {
    const group = several ? volumeName(model, volume.id) : "Bâtiment";
    ["t", ...levelsOf(volume)].forEach((level) => {
      options.push({ value: `${volume.id}/${level}`, label: levelLabel(level), group });
      volume.zones.filter((zone) => zone.level === level && zone.name).forEach((zone) => options.push({ value: `${volume.id}/${level}/${zone.id}`, label: `${levelLabel(level)}, ${zone.name}`, group }));
    });
  });
  return options;
}

export function placeLabel(model: BuildingModel, place?: string) {
  if (!place) return "";
  const option = placeOptions(model).find((item) => item.value === place);
  if (!option) return "Lieu à revoir (absent de la configuration)";
  return volumesOf(model).length > 1 && place !== "x" ? `${option.group}, ${option.label.toLowerCase()}` : option.label;
}

/** Description en une phrase, pour l’en-tête et le rapport. Ne cite que ce qui est renseigné. */
export function describeVolume(volume: Volume) {
  const parts = [
    volume.floors === null ? "" : volume.floors === 0 ? "plain-pied" : `R+${volume.floors}`,
    volume.basements ? `${volume.basements} sous-sol${volume.basements > 1 ? "s" : ""}` : volume.basements === 0 ? "sans sous-sol" : "",
    volume.attic ? "combles" : "",
    volume.roof === "flat" ? "toiture plate" : volume.roof === "pitched" ? "toiture en pente" : "",
    volume.area ? `${volume.area.toLocaleString("fr-FR")} m² au sol` : "",
  ].filter(Boolean);
  return parts.join(", ") || "configuration à préciser";
}
