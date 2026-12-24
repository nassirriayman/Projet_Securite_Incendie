import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { levelLabel, levelShort, levelsOf, volumeName, volumesOf, type BuildingModel, type Volume } from "./buildingModel";
import type { BadgeTone } from "./ui";

/* ------------------------------------------------------------------ */
/*  Moteur de dessin : coupe en perspective du bâtiment décrit au       */
/*  dossier. Tout est calculé à partir du modèle ; rien n’est figé.     */
/*  Le dessin est un schéma de repérage, pas un plan ni une preuve.     */
/* ------------------------------------------------------------------ */

export type ZoneState = { tone: BadgeTone; label: string; badge: string };
export type ViewMode = "simple" | "detail" | "level";
export type Place = { volume: string; level: string };
export const placeKey = (place: Place) => `${place.volume}/${place.level}`;

/** Zones du dessin : chaque partie du questionnaire, là où elle se contrôle. */
export const ZONE_INFO: Record<string, { number: string; title: string }> = {
  classement: { number: "01", title: "Classement" },
  construction: { number: "02", title: "Desserte" },
  isolement: { number: "03", title: "Isolement / tiers" },
  structure: { number: "04", title: "Résistance au feu" },
  couverture: { number: "05", title: "Couvertures" },
  facade: { number: "06", title: "Façades" },
  distribution: { number: "07", title: "Distribution" },
};

type Box = { x: number; y: number; w: number; h: number };
type Point = [number, number];
type LaidVolume = {
  volume: Volume; x: number; w: number;
  /** Hauteur hors sol connue, puis hauteur de la partie dont le nombre de niveaux est à préciser. */
  height: number; ghostUp: number; depth: number; ghostDown: number;
  /** Aucun niveau connu : tout le volume est à préciser. */
  unknown: boolean; roofHeight: number; last: boolean;
};
type Chip = { view: string; x: number; y: number; w: number; h: number; anchor: Point; path: string };

const DX = 62;
const DY = -36;
const WALL = 7;
const points = (list: Point[]) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** Largeur d’un texte de 12 px, mesurée avec la vraie police. */
const widths = new Map<string, number>();
let pencil: CanvasRenderingContext2D | null = null;
function textWidth(content: string) {
  const known = widths.get(content);
  if (known !== undefined) return known;
  pencil ??= document.createElement("canvas").getContext("2d");
  if (!pencil) return content.length * 6.6;
  pencil.font = '600 12px "Archivo Variable", "Helvetica Neue", Arial, sans-serif';
  const width = pencil.measureText(content).width;
  widths.set(content, width);
  return width;
}

/** Coupe un texte de 11 px à la largeur disponible. */
function fitText(content: string, width: number) {
  if (textWidth(content) * 0.92 <= width) return content;
  let cut = content;
  while (cut.length > 2 && textWidth(`${cut}…`) * 0.92 > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/* ---------- Mise en page ---------- */

/** k : taille du texte dans l’unité du dessin. stretch : hauteur d’étage, augmentée si la place le permet. */
function layout(model: BuildingModel, states: Record<string, ZoneState>, k: number, compact: boolean, withChips: boolean, stretch: number) {
  const volumes = volumesOf(model);
  const highest = Math.max(...volumes.map((volume) => (volume.floors ?? 1) + 1));
  const floorHeight = (highest <= 3 ? 58 : highest <= 5 ? 50 : highest <= 9 ? 38 : highest <= 16 ? 27 : 19) * stretch;
  const basementHeight = Math.min(floorHeight, 44);
  const chipSize = (view: string) => ({
    w: ((compact ? 26 : 34 + textWidth(ZONE_INFO[view].title)) + 20 + textWidth(states[view]?.badge ?? "")) * k,
    h: 24 * k,
  });

  const road = { x: 0, w: 150 };
  let x = road.w + 58;
  const tierWidth = 84;
  const lateral = model.facts.lateral ? { x, w: tierWidth } : null;
  if (lateral) x += tierWidth;

  const laid: LaidVolume[] = [];
  model.buildings.forEach((building, index) => {
    building.volumes.forEach((volume, position) => {
      const unknown = volume.floors === null && !model.someFloors;
      const crowded = Math.max(0, ...levelsOf(volume).map((level) => volume.zones.filter((zone) => zone.level === level).length));
      const byArea = volume.area ? Math.min(400, Math.max(130, 9.5 * Math.sqrt(volume.area))) : 210;
      const w = Math.max(byArea, crowded * (34 + 52 * k));
      laid.push({
        volume, x, w, unknown,
        height: unknown ? 0 : ((volume.floors ?? 0) + 1) * floorHeight,
        ghostUp: unknown ? floorHeight * 1.8 : volume.floors === null ? floorHeight : 0,
        depth: (volume.basements ?? 0) * basementHeight,
        ghostDown: volume.basements === null && model.someBasements ? basementHeight * 0.8 : 0,
        roofHeight: volume.roof === "pitched" ? Math.min(w * 0.27, Math.max(44, floorHeight)) : 7,
        last: position === building.volumes.length - 1,
      });
      x += w;
    });
    if (index < model.buildings.length - 1) x += DX + 44;
  });
  const first = laid[0];
  const final = laid[laid.length - 1];
  const topOf = (item: LaidVolume) => -(item.height + item.ghostUp) - item.roofHeight;
  const tallest = laid.reduce((best, item) => (topOf(item) < topOf(best) ? item : best), first);
  const top = topOf(tallest) + DY;
  const deepest = Math.max(...laid.map((item) => item.depth + item.ghostDown));
  const earth = deepest + (laid.length > 1 ? 18 + 14 * k : 20);
  const right = Math.max(...laid.map((item) => item.x + item.w)) + DX;

  const facadeChip = withChips ? chipSize("facade").w : 0;
  const beside = right + (withChips ? 26 * k + facadeChip : 0);
  const facing = model.facts.facing ? { x: beside + (withChips ? 30 * k : 44), w: tierWidth } : null;
  const boundary = facing || lateral ? null : { x: beside + (withChips ? 16 * k : 44) };
  const tierHeight = Math.min(2.1 * floorHeight, Math.max(...laid.map((item) => item.height + item.ghostUp)));
  const end = facing ? facing.x + facing.w + DX : boundary ? boundary.x + 26 : right + facadeChip + 40 * k;

  // Le public attend dehors, près de l’entrée : il désigne le classement sans masquer un niveau.
  const people = (lateral ? lateral.x : first.x) - 40;

  /* Étiquettes : une par partie, reliée par un trait à ce qu’elle désigne. */
  const chips: Chip[] = [];
  if (withChips) {
    const add = (view: string, cx: number, y: number, anchor: Point, path?: (chip: { x: number; y: number; w: number; h: number }) => string) => {
      const size = chipSize(view);
      const chip = { x: cx - size.w / 2, y, ...size };
      chips.push({ view, ...chip, anchor, path: path ? path(chip) : `M${cx} ${y < anchor[1] ? y + size.h : y}L${anchor[0]} ${anchor[1]}` });
    };
    const roofAnchor: Point = tallest.volume.roof === "pitched"
      ? [tallest.x + tallest.w * 0.75 + DX / 2, topOf(tallest) + tallest.roofHeight / 2 + DY / 2]
      : [tallest.x + tallest.w / 2 + DX / 2, topOf(tallest) + DY / 2];
    add("couverture", roofAnchor[0], top - 44 * k, roofAnchor);
    const side = final.height + final.ghostUp;
    const facadeY = -side / 2 + DY / 2;
    add("facade", right + 26 * k + facadeChip / 2, facadeY - 12 * k, [final.x + final.w + DX * 0.62, facadeY], (chip) => `M${chip.x} ${facadeY}H${final.x + final.w + DX * 0.62}`);
    const iso = chipSize("isolement");
    if (lateral) {
      const y = -tierHeight + DY - 16 * k - iso.h;
      add("isolement", first.x - 6 - iso.w / 2, y, [lateral.x + lateral.w / 2, -tierHeight + DY / 2]);
    } else if (facing) {
      add("isolement", facing.x + facing.w / 2 + DX / 2, -tierHeight + DY - 16 * k - iso.h, [facing.x + facing.w / 2 + DX / 2, -tierHeight + DY / 2]);
    } else if (boundary) {
      add("isolement", right + 26 * k + iso.w / 2, facadeY - 12 * k - 12 * k - iso.h, [boundary.x, -20], (chip) => `M${boundary.x} ${chip.y + chip.h}V-20`);
    }
    // Rangée du bas, dans l’ordre des points désignés : les traits ne se croisent pas.
    const middle = laid[Math.min(1, laid.length - 1)];
    const lowest = (item: LaidVolume) => (item.depth ? item.depth - basementHeight / 2 : item.unknown ? -item.ghostUp * 0.3 : -floorHeight * 0.42);
    const row = [
      { view: "construction", anchor: [road.x + road.w * 0.5, 7] as Point },
      { view: "classement", anchor: [people, -6] as Point },
      { view: "distribution", anchor: [middle.x + middle.w * (laid.length > 1 ? 0.82 : middle.ghostDown ? 0.17 : 0.5), lowest(middle)] as Point },
      { view: "structure", anchor: [final.x + final.w * (laid.length === 2 ? 0.94 : 0.88), final.depth + final.ghostDown + 4] as Point },
    ].sort((a, b) => a.anchor[0] - b.anchor[0]).map((item) => ({ ...item, ...chipSize(item.view), left: 0 }));
    const gap = 10 * k;
    row.forEach((item, index) => {
      const wanted = item.anchor[0] - item.w / 2;
      item.left = index ? Math.max(wanted, row[index - 1].left + row[index - 1].w + gap) : wanted;
    });
    const drift = row.reduce((sum, item) => sum + (item.left + item.w / 2 - item.anchor[0]), 0) / row.length;
    row.forEach((item, index) => { if (index === 0 || drift > 0) item.left -= drift; });
    row.forEach((item, index) => { if (index) item.left = Math.max(item.left, row[index - 1].left + row[index - 1].w + gap); });
    const y = earth + 30 * k;
    row.forEach((item) => add(item.view, item.left + item.w / 2, y, item.anchor, (chip) => `M${chip.x + chip.w / 2} ${chip.y}v${-6 * k}L${item.anchor[0]} ${earth + 4}V${item.anchor[1]}`));
  }

  const left = Math.min(road.x - 6, ...chips.map((chip) => chip.x - 6 * k));
  const rightEdge = Math.max(end, ...chips.map((chip) => chip.x + chip.w + 6 * k));
  const topEdge = Math.min(top - 14, ...chips.map((chip) => chip.y - 6 * k));
  const bottomEdge = Math.max(earth + 8, ...chips.map((chip) => chip.y + chip.h + 6 * k));
  const box: Box = { x: left, y: topEdge, w: rightEdge - left, h: bottomEdge - topEdge };
  return { people, laid, road, lateral, facing, boundary, tierHeight, floorHeight, basementHeight, earth, end, right, chips, box, first, tallest };
}

/* ---------- Animation du cadrage ---------- */

function useGlide(target: Box): Box {
  const [box, setBox] = useState(target);
  const current = useRef(target);
  const key = [target.x, target.y, target.w, target.h].map((value) => value.toFixed(1)).join(" ");
  useEffect(() => {
    const from = current.current;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = still ? 1 : Math.min(1, Math.max(0, (now - start) / 220));
      const ease = 1 - (1 - t) ** 3;
      const mix = (a: number, b: number) => a + (b - a) * ease;
      const next = { x: mix(from.x, target.x), y: mix(from.y, target.y), w: mix(from.w, target.w), h: mix(from.h, target.h) };
      current.current = next;
      setBox(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return box;
}

/* ---------- Composant ---------- */

export type BuildingViewProps = {
  model: BuildingModel;
  states: Record<string, ZoneState>;
  mode: ViewMode;
  /** Partie mise en évidence. */
  selected?: string | null;
  /** Niveau mis en évidence (vue par niveau). */
  place?: Place | null;
  /** Volume cadré (vue par niveau). */
  focusVolume?: string | null;
  /** N’affiche en couleur que les zones avec un écart. */
  onlyIssues?: boolean;
  /** Points ouverts par niveau : « v1/2 » → nombre. « x » : extérieur. */
  pins?: Record<string, number>;
  zoom?: number;
  onZoom?: (zoom: number) => void;
  onSelect?: (view: string) => void;
  onSelectPlace?: (place: Place) => void;
  /** Texte de l’infobulle d’une zone ou d’un niveau. */
  describe?: (target: { view?: string; place?: Place }) => string[];
  maxHeight?: number;
  fixedWidth?: number;
};

export function BuildingView({
  model, states, mode, selected = null, place = null, focusVolume = null, onlyIssues = false, pins = {}, zoom = 1, onZoom, onSelect, onSelectPlace, describe, maxHeight = 470, fixedWidth,
}: BuildingViewProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const interactive = !!onSelect;
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fixedWidth ?? 760);
  useLayoutEffect(() => {
    if (fixedWidth || !host.current) return;
    const element = host.current;
    const measure = () => { if (element.clientWidth) setWidth(element.clientWidth); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [fixedWidth]);

  // La police arrive après le premier dessin : on mesure à nouveau les étiquettes.
  const [fonts, setFonts] = useState(false);
  useEffect(() => {
    let alive = true;
    document.fonts?.load('600 12px "Archivo Variable"').then(() => { widths.clear(); if (alive) setFonts(true); }, () => {});
    return () => { alive = false; };
  }, []);

  const compact = width < 600;
  const withChips = mode !== "level";
  // Le texte garde la même taille à l’écran, que le bâtiment soit petit ou très étendu.
  const { plan, k } = useMemo(() => {
    // Plus le texte est grand dans le dessin, plus les étiquettes l’élargissent : on cherche la plus
    // petite taille qui donne environ 12 px à l’écran, ou à défaut le meilleur compromis.
    const settle = (stretch: number) => {
      const attempts = Array.from({ length: 20 }, (_, index) => {
        const size = 0.85 + index * 0.1;
        const result = layout(model, states, size, compact, withChips, stretch);
        const fit = Math.min(width / result.box.w, maxHeight / result.box.h);
        return { plan: result, k: size, shown: size * fit, tight: maxHeight / result.box.h <= width / result.box.w };
      });
      const best = Math.max(...attempts.map((attempt) => attempt.shown));
      return attempts.find((attempt) => attempt.shown >= Math.min(0.97, best * 0.9)) ?? attempts[0];
    };
    // Étages un peu plus hauts tant que la largeur commande : le dessin remplit mieux son cadre.
    for (const stretch of [1.45, 1.3, 1.15]) {
      const attempt = settle(stretch);
      if (!attempt.tight) return attempt;
    }
    return settle(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, states, compact, withChips, width, maxHeight, fonts]);

  const { laid, floorHeight, basementHeight } = plan;
  const detailed = mode !== "simple";
  const volumes = volumesOf(model);

  /* Cadrage : tout le dessin, ou le volume choisi ; puis zoom et déplacement. */
  const focused = mode === "level" && volumes.length > 1 ? laid.find((item) => item.volume.id === focusVolume) : undefined;
  const frame: Box = focused
    ? { x: focused.x - 40, y: -(focused.height + focused.ghostUp) - focused.roofHeight + DY - 16, w: focused.w + DX + 70, h: focused.height + focused.ghostUp + focused.roofHeight - DY + focused.depth + focused.ghostDown + 44 }
    : plan.box;
  const [pan, setPan] = useState({ x: 0, y: 0 });
  useEffect(() => { if (zoom === 1) setPan({ x: 0, y: 0 }); }, [zoom, focusVolume, mode]);
  const zoomed = { w: frame.w / zoom, h: frame.h / zoom };
  const limit = { x: (frame.w - zoomed.w) / 2, y: (frame.h - zoomed.h) / 2 };
  const clamp = (value: number, max: number) => Math.max(-max, Math.min(max, value));
  const glide = useGlide({ x: frame.x + limit.x + clamp(pan.x, limit.x), y: frame.y + limit.y + clamp(pan.y, limit.y), ...zoomed });
  const box = interactive ? glide : frame;

  const drag = useRef<{ x: number; y: number; pan: { x: number; y: number }; moved: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const unit = () => box.w / (svg.current?.clientWidth || width);
  const onPointerDown = (event: ReactPointerEvent) => { if (interactive && zoom > 1) drag.current = { x: event.clientX, y: event.clientY, pan, moved: false }; };
  const onPointerMove = (event: ReactPointerEvent) => {
    if (host.current && tip) {
      const bounds = host.current.getBoundingClientRect();
      setTip({ ...tip, x: event.clientX - bounds.left, y: event.clientY - bounds.top });
    }
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 5) return;
    start.moved = true;
    setPan({ x: clamp(start.pan.x - dx * unit(), limit.x), y: clamp(start.pan.y - dy * unit(), limit.y) });
  };
  const onPointerUp = () => { const moved = drag.current?.moved; window.setTimeout(() => { drag.current = null; }, moved ? 30 : 0); };
  // Ctrl + molette : zoom. La molette seule continue de faire défiler la page.
  useEffect(() => {
    const element = host.current;
    if (!element || !onZoom) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      onZoom(Math.min(5, Math.max(1, zoom * (event.deltaY < 0 ? 1.15 : 1 / 1.15))));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [onZoom, zoom]);

  const [tip, setTip] = useState<{ x: number; y: number; lines: string[] } | null>(null);
  const hover = (target: { view?: string; place?: Place }) => (!interactive || !describe ? {} : {
    onPointerEnter: (event: ReactPointerEvent) => {
      if (event.pointerType === "touch" || !host.current) return;
      const bounds = host.current.getBoundingClientRect();
      setTip({ x: event.clientX - bounds.left, y: event.clientY - bounds.top, lines: describe(target) });
    },
    onPointerLeave: () => setTip(null),
  });
  const guard = (action: () => void) => () => { if (!drag.current?.moved) { setTip(null); action(); } };

  /** Classe d’une forme : partie concernée, état, mise en évidence. */
  const zoneClass = (view: string, extra = "") => {
    const tone = states[view]?.tone ?? "open";
    const faded = onlyIssues && tone !== "nc" && tone !== "check";
    return `bz tone-${faded ? "none" : tone} ${selected === view ? "is-selected" : ""} ${extra}`;
  };
  const zoneProps = (view: string) => (interactive ? { onClick: guard(() => onSelect?.(view)), ...hover({ view }) } : {});
  /** Un niveau : en vue par niveau il se sélectionne lui-même, sinon il renvoie à la distribution. */
  const levelProps = (target: Place) => (!interactive ? {} : mode === "level" ? { onClick: guard(() => onSelectPlace?.(target)), ...hover({ place: target }) } : zoneProps("distribution"));
  const isPlace = (target: Place) => mode === "level" && place?.volume === target.volume && place.level === target.level;

  /* ---------- Éléments dessinés ---------- */

  const text = (x: number, y: number, content: string, className = "", size = 11, anchor: "start" | "middle" | "end" = "start") =>
    <text x={x} y={y} className={className} textAnchor={anchor} fontSize={size * k}>{content}</text>;

  /** Pièce vue en perspective : fond, sol et paroi de gauche. */
  const room = (x: number, y: number, w: number, h: number, key: string) => {
    const kx = Math.min(20, w * 0.16);
    const ky = Math.min(12, h * 0.26);
    return (
      <g key={key}>
        <rect className="face" x={x} y={y} width={w} height={h} />
        <polygon className="shade floor" points={points([[x, y + h], [x + w, y + h], [x + w, y + h - ky], [x + kx, y + h - ky]])} />
        <polygon className="shade wall" points={points([[x, y], [x + kx, y], [x + kx, y + h - ky], [x, y + h]])} />
        <path className="edge" d={`M${x} ${y + h}L${x + kx} ${y + h - ky}H${x + w}M${x + kx} ${y}V${y + h - ky}`} />
      </g>
    );
  };

  const drawLevel = (item: LaidVolume, level: string, y: number, h: number) => {
    const { volume, x, w } = item;
    const target = { volume: volume.id, level };
    const inner = { x: x + WALL, w: w - 2 * WALL, y: y + 3, h: h - 6 };
    const tiers = volume.tiers.includes(level);
    const zones = detailed ? volume.zones.filter((zone) => zone.level === level && zone.name) : [];
    // Cloisons : seulement les zones nommées au dossier, ou le nombre de secteurs / compartiments répondu.
    const cells = tiers || !detailed ? 1 : zones.length || (Number(level) >= 0 ? model.facts.cells ?? 1 : 1);
    const cw = inner.w / cells;
    const pin = pins[placeKey(target)];
    const active = isPlace(target);
    const showTag = detailed && h >= 15 * k;
    return (
      <g key={level} className={tiers ? zoneClass("isolement", "tiers") : zoneClass("distribution", `${active ? "is-level" : ""} ${mode === "level" && place && !active ? "is-back" : ""}`)} {...(tiers && mode !== "level" ? zoneProps("isolement") : levelProps(target))}>
        {Array.from({ length: cells }, (_, index) => room(inner.x + index * cw, inner.y, cw, inner.h, `${level}-${index}`))}
        {Array.from({ length: cells - 1 }, (_, index) => <rect key={index} className="partition" x={inner.x + (index + 1) * cw - 2} y={inner.y} width="4" height={inner.h} />)}
        {tiers && <rect className="hatch" x={inner.x} y={inner.y} width={inner.w} height={inner.h} fill={`url(#${uid}-hatch)`} />}
        {showTag && text(inner.x + Math.min(20, cw * 0.16) + 5 * k, inner.y + Math.min(12.5 * k, inner.h / 2 + 4 * k), levelShort(level), "level-tag", 11)}
        {tiers && detailed && h >= 24 && text(x + w / 2 + 12, y + h / 2 + 5 * k, "Tiers", "tier-name", 12, "middle")}
        {zones.map((zone, index) => {
          return h >= 36 * k && cw > 26 + 22 * k && <text key={zone.id} className="zone-name" x={inner.x + index * cw + cw / 2 + 9} y={inner.y + inner.h - Math.min(12, inner.h * 0.26) - 4 * k} textAnchor="middle" fontSize={10.5 * k}>{fitText(zone.name, (cw - 26) / k)}</text>;
        })}
        {active && <rect className="level-frame" x={x + 1.5} y={y + 1.5} width={w - 3} height={h - 3} />}
        {detailed && !!pin && pinMark(x + w - WALL - 12 * k, y + Math.min(h / 2, 14 * k), pin, target)}
      </g>
    );
  };

  const pinMark = (x: number, y: number, count: number, target?: Place) => (
    <g className="pin" onClick={(event) => { if (!interactive || !target || drag.current?.moved) return; event.stopPropagation(); setTip(null); onSelectPlace?.(target); }}>
      <circle cx={x} cy={y} r={8.5 * k} />
      {text(x, y + 4 * k, String(count), "", 11, "middle")}
    </g>
  );

  /** Parallélogramme posé sur la façade latérale : t en profondeur (0 à 1), z en hauteur. */
  const onSide = (x: number, t0: number, t1: number, z0: number, z1: number): Point[] => [
    [x + t0 * DX, t0 * DY - z0], [x + t1 * DX, t1 * DY - z0], [x + t1 * DX, t1 * DY - z1], [x + t0 * DX, t0 * DY - z1],
  ];

  const drawVolume = (item: LaidVolume) => {
    const { volume, x, w, height, ghostUp, depth, ghostDown, unknown, roofHeight } = item;
    const total = height + ghostUp;
    const top = -total;
    const side = x + w;
    const facade = model.facts.facade;
    const above = height / floorHeight;
    const peak: Point = [x + w / 2, top - roofHeight];
    const shift = ([px, py]: Point): Point => [px + DX, py + DY];
    const roofKnown = volume.roof !== null;
    const attic = !!volume.attic;
    const atticTarget = { volume: volume.id, level: "c" };
    const roofTarget = { volume: volume.id, level: "t" };
    const roofPin = pins[placeKey(roofTarget)];
    const roofProps = !interactive ? {} : mode === "level" ? { onClick: guard(() => onSelectPlace?.(roofTarget)), ...hover({ place: roofTarget }) } : zoneProps("couverture");
    const roofPoint = (u: number, t: number, z = 0): Point => [x - 3 + u * (w + 6) + t * DX, top - 7 + t * DY - z];
    const skylight = (u: number) => (
      <g key={u} className="skylight">
        <polygon className="shade wall" points={points([roofPoint(u + 0.13, 0.3), roofPoint(u + 0.13, 0.62), roofPoint(u + 0.13, 0.62, 8), roofPoint(u + 0.13, 0.3, 8)])} />
        <polygon points={points([roofPoint(u, 0.3), roofPoint(u + 0.13, 0.3), roofPoint(u + 0.13, 0.3, 8), roofPoint(u, 0.3, 8)])} />
        <polygon points={points([roofPoint(u, 0.3, 8), roofPoint(u + 0.13, 0.3, 8), roofPoint(u + 0.13, 0.62, 8), roofPoint(u, 0.62, 8)])} />
      </g>
    );
    const name = volumeName(model, volume.id);
    return (
      <g key={volume.id} className={focused && focused !== item ? "volume is-back" : "volume"}>
        {/* Façade latérale */}
        <g className={zoneClass("facade", mode === "level" && place ? "is-back" : "")} {...(mode === "level" ? {} : zoneProps("facade"))}>
          {height > 0 && <polygon className={facade ? "face" : "face todo"} points={points(onSide(side, 0, 1, 0, height))} />}
          {ghostUp > 0 && <polygon className="face todo" points={points(onSide(side, 0, 1, height, total))} />}
          <polygon className="shade side" points={points(onSide(side, 0, 1, 0, total))} />
          {detailed && Array.from({ length: above }, (_, level) => (
            <g key={level}>
              {level > 0 && <path className="edge" d={`M${side} ${-level * floorHeight}l${DX} ${DY}`} />}
              {(facade === "with" || facade === "both") && (facade === "both" ? [0.14] : [0.14, 0.56]).map((t) => (
                <g key={t}>
                  <polygon className="window" points={points(onSide(side, t, t + 0.3, (level + 0.26) * floorHeight, (level + 0.76) * floorHeight))} />
                  <polyline className="glint" points={points([onSide(side, t + 0.15, t + 0.15, (level + 0.26) * floorHeight, 0)[0], onSide(side, t + 0.15, t + 0.15, (level + 0.76) * floorHeight, 0)[0]])} />
                </g>
              ))}
            </g>
          ))}
        </g>

        {/* Toiture : versants arrière d’abord, puis le bâtiment les recouvre */}
        <g className={zoneClass("couverture", isPlace(roofTarget) ? "is-level" : mode === "level" && place ? "is-back" : "")} {...roofProps}>
          {volume.roof === "pitched" ? (
            <>
              <polygon className="face" points={points([[x - 6, top], peak, shift(peak), shift([x - 6, top])])} />
              <polygon className="face" points={points([peak, [side + 6, top], shift([side + 6, top]), shift(peak)])} />
              <polygon className="shade roof" points={points([peak, [side + 6, top], shift([side + 6, top]), shift(peak)])} />
              {detailed && [0.25, 0.5, 0.75].map((t) => <path key={t} className="edge" d={`M${peak[0] + (w / 2 + 6) * t} ${peak[1] + roofHeight * t}l${DX} ${DY}`} />)}
            </>
          ) : (
            <>
              <polygon className={roofKnown ? "face" : "face todo"} points={points([roofPoint(0, 0), roofPoint(1, 0), roofPoint(1, 1), roofPoint(0, 1)])} />
              {roofKnown && <polygon className="edge" points={points([roofPoint(0.035, 0.1), roofPoint(0.965, 0.1), roofPoint(0.965, 0.9), roofPoint(0.035, 0.9)])} />}
              {detailed && model.facts.roofLights && roofKnown && [0.22, 0.6].map(skylight)}
              <polygon className={roofKnown ? "solid" : "face todo"} points={points([roofPoint(1, 0), roofPoint(1, 1), roofPoint(1, 1, -7), roofPoint(1, 0, -7)])} />
              <rect className={roofKnown ? "solid" : "face todo"} x={x - 3} y={top - 7} width={w + 6} height="7" />
            </>
          )}
        </g>

        {/* Niveaux connus */}
        {!unknown && Array.from({ length: above }, (_, level) => drawLevel(item, String(level), -(level + 1) * floorHeight, floorHeight))}
        {Array.from({ length: volume.basements ?? 0 }, (_, index) => drawLevel(item, String(-(index + 1)), index * basementHeight, basementHeight))}

        {/* Combles ou pignon */}
        {volume.roof === "pitched" && (
          <g
            className={attic ? zoneClass("distribution", isPlace(atticTarget) ? "is-level" : mode === "level" && place ? "is-back" : "") : zoneClass("couverture", mode === "level" && place ? "is-back" : "")}
            {...(attic ? levelProps(atticTarget) : roofProps)}
          >
            <polygon className="face" points={points([[x, top], peak, [side, top]])} />
            {attic && <polygon className="shade floor" points={points([[x, top], [side, top], [side - 22, top - 9], [x + 28, top - 9]])} />}
            {attic && detailed && text(peak[0], top - 14, "Combles", "level-tag", 11, "middle")}
            {attic && detailed && !!pins[placeKey(atticTarget)] && pinMark(peak[0] + 40 * k, top - 15 * k, pins[placeKey(atticTarget)], atticTarget)}
          </g>
        )}
        {volume.roof === "pitched" && (
          <path className={zoneClass("couverture", mode === "level" && place && !isPlace(roofTarget) ? "is-back rafters" : "rafters")} d={`M${x - 6} ${top}L${peak[0]} ${peak[1]}L${side + 6} ${top}`} {...roofProps} />
        )}
        {attic && volume.roof !== "pitched" && detailed && (
          <g className={zoneClass("distribution", isPlace(atticTarget) ? "is-level" : "")} {...levelProps(atticTarget)}>
            <rect className="face todo" x={x + w * 0.2} y={top - 26} width={w * 0.6} height="19" />
            {text(x + w / 2, top - 26 + 9.5 + 4 * k, "Combles", "level-tag", 10, "middle")}
          </g>
        )}

        {/* Partie dont le nombre de niveaux est à préciser */}
        {ghostUp > 0 && (
          <g className="ghost">
            <rect x={x} y={top} width={w} height={ghostUp} />
            {!unknown && <path d={`M${x - 5} ${-height - 13}h${w * 0.42}l5 -8l9 16l5 -8H${side + 5}`} />}
            {!compact && text(x + w / 2, top + ghostUp / 2 + (unknown ? 4 : -4) * k, unknown ? "Niveaux à préciser" : "Nombre d’étages à préciser", "", 12, "middle")}
          </g>
        )}
        {ghostDown > 0 && (
          <g className="ghost">
            <rect x={x} y={depth} width={w} height={ghostDown} />
            {!compact && text(x + w / 2, depth + ghostDown / 2 + 4 * k, "Sous-sols à préciser", "", 11, "middle")}
          </g>
        )}

        {/* Structure : murs et planchers coupés */}
        {!unknown && (
          <g className={zoneClass("structure", mode === "level" && place ? "is-back" : "")} {...(mode === "level" ? {} : zoneProps("structure"))}>
            <rect className="solid" x={x} y={-height} width={WALL} height={height + depth} />
            <rect className="solid" x={side - WALL} y={-height} width={WALL} height={height + depth} />
            {Array.from({ length: above + (volume.basements ?? 0) + 1 }, (_, index) => {
              const y = index <= above ? -height + index * floorHeight : (index - above) * basementHeight;
              const base = index === above + (volume.basements ?? 0);
              return <rect key={index} className="solid" x={base ? x - 4 : x} y={y - 3} width={base ? w + 8 : w} height={base ? 8 : 6} />;
            })}
          </g>
        )}
        {unknown && (
          <g className={zoneClass("structure")} {...zoneProps("structure")}><rect className="solid" x={x - 4} y={-2} width={w + 8} height="7" /></g>
        )}
        {detailed && !!roofPin && pinMark(volume.roof === "pitched" ? peak[0] + w * 0.25 + DX / 2 : x + w * 0.45 + DX / 2, volume.roof === "pitched" ? peak[1] + roofHeight / 2 + DY / 2 : top - 7 + DY / 2, roofPin, roofTarget)}
        {laid.length > 1 && !compact && text(x + 4, plan.earth - 5, fitText(name.replace(/^Bâtiment (?=\d)/, "Bât. "), (w * 0.76) / k), "volume-name", 11)}
      </g>
    );
  };

  /** Bâtiment tiers : seule sa présence est connue, pas sa hauteur. */
  const drawTier = (x: number, w: number) => {
    const h = plan.tierHeight;
    return (
      <g className={zoneClass("isolement", mode === "level" ? "is-back" : "")} {...(mode === "level" ? {} : zoneProps("isolement"))}>
        <polygon className="face" points={points(onSide(x + w, 0, 1, 0, h))} />
        <polygon className="shade side" points={points(onSide(x + w, 0, 1, 0, h))} />
        <polygon className="face" points={points([[x, -h], [x + w, -h], [x + w + DX, -h + DY], [x + DX, -h + DY]])} />
        <rect className="face" x={x} y={-h} width={w} height={h} />
        <rect className="hatch" x={x} y={-h} width={w} height={h} fill={`url(#${uid}-hatch)`} />
        {!compact && text(x + w / 2, -h / 2 + 4 * k, "Tiers", "tier-name", 12, "middle")}
      </g>
    );
  };

  const access = model.facts.access;
  const vehicle = !!access && access !== "Non desservie" && !access.startsWith("Espace libre") && !access.startsWith("Passage");
  const height = model.facts.topHeight ?? model.facts.publicHeight;
  const dimensioned = detailed && mode === "detail" && !compact && height !== undefined && height > 0 && !plan.lateral && plan.first === plan.tallest && (plan.first.volume.floors ?? 0) > 0;
  const span = { x: Math.min(plan.road.x, plan.box.x) + 4, end: plan.end };
  const outsidePin = pins.x;

  const canvasHeight = Math.min(maxHeight, (width / frame.w) * frame.h);
  return (
    <div className={`bv ${interactive ? "" : "bv-static"} ${zoom > 1 ? "is-zoomed" : ""}`} ref={host} style={fixedWidth ? { width: fixedWidth } : undefined}>
      <svg
        ref={svg}
        className={`${selected ? "has-selection" : ""} ${onlyIssues ? "only-issues" : ""}`}
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        style={{ height: interactive ? Math.max(compact ? 200 : 320, focused ? maxHeight : canvasHeight) : canvasHeight }}
        role={interactive ? "group" : "img"}
        aria-label={interactive ? "Schéma du bâtiment. Chaque étiquette ouvre une partie du contrôle." : "Schéma du bâtiment"}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={() => { onPointerUp(); setTip(null); }}
      >
        <defs>
          <pattern id={`${uid}-hatch`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#45525f" strokeWidth="1" opacity=".35" /></pattern>
          <pattern id={`${uid}-earth`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="9" stroke="#8fa0ae" strokeWidth="1" opacity=".5" /></pattern>
        </defs>

        {/* Terrain */}
        <polygon className="ground" points={points([[span.x, 0], [span.end - DX, 0], [span.end, DY], [span.x + DX, DY]])} />
        <rect className="earth" x={span.x} y="0" width={span.end - span.x - DX} height={plan.earth} fill={`url(#${uid}-earth)`} />

        {/* Desserte */}
        <g className={zoneClass("construction", mode === "level" ? "is-back" : "")} {...(mode === "level" ? {} : zoneProps("construction"))}>
          <polygon className={access && access !== "Non desservie" ? "face" : "face todo"} points={points([[plan.road.x, 0], [plan.road.x + plan.road.w, 0], [plan.road.x + plan.road.w + DX, DY], [plan.road.x + DX, DY]])} />
          <rect className="solid" x={plan.road.x} y="0" width={plan.road.w} height="6" />
          {vehicle && <FireEngine x={plan.road.x + 36} y={DY / 2 + 9} ladder={access === "Voie échelle"} />}
          {!vehicle && !compact && text(plan.road.x + plan.road.w / 2 + DX / 2, DY / 2 + 4 * k, access ?? "À préciser", "road-name", 11, "middle")}
        </g>
        {!!outsidePin && detailed && pinMark(plan.road.x + plan.road.w + 20, -14 * k, outsidePin)}

        {plan.lateral && drawTier(plan.lateral.x, plan.lateral.w)}
        {laid.map(drawVolume)}

        {/* Public : l’effectif retenu au classement */}
        <g className={zoneClass("classement", mode === "level" ? "is-back" : "")} {...(mode === "level" ? {} : zoneProps("classement"))}>
          {(model.facts.people ? [[0, 0], [-12, -6], [13, -7]] : [[0, 0]]).map(([dx, dy]) => (
            <g key={dx} transform={`translate(${plan.people + dx} ${-2 + dy})`}>
              <circle className={model.facts.people ? "solid" : "face todo"} cx="0" cy="-27" r="4.4" />
              <path className={model.facts.people ? "solid" : "face todo"} d="M-5.500 0v-14a5.500 5.500 0 0 1 11 0v14z" />
            </g>
          ))}
        </g>

        {plan.facing && (
          <>
            <g className="dimension"><path d={`M${plan.right - DX + 8} -6H${plan.facing.x - 6}M${plan.right - DX + 14} -10l-6 4l6 4M${plan.facing.x - 12} -10l6 4l-6 4`} />{!compact && mode !== "level" && text((plan.right + plan.facing.x) / 2, -13, model.facts.gap ? `Aire libre ${model.facts.gap}` : "Aire libre", "", 11, "middle")}</g>
            {drawTier(plan.facing.x, plan.facing.w)}
          </>
        )}
        {plan.boundary && (
          <g className={zoneClass("isolement", mode === "level" ? "is-back" : "")} {...(mode === "level" ? {} : zoneProps("isolement"))}>
            <path className="limit" d={`M${plan.boundary.x} 6V-20l${DX * 0.4} ${DY * 0.4}`} />
            <circle className="solid" cx={plan.boundary.x} cy="-20" r="3" />
          </g>
        )}
        <line className="ground-line" x1={span.x} y1="0" x2={plan.first.x - (plan.lateral ? plan.lateral.w : 0)} y2="0" />
        <line className="ground-line" x1={laid[laid.length - 1].x + laid[laid.length - 1].w} y1="0" x2={span.end - DX} y2="0" />

        {dimensioned && (() => {
          const x = plan.first.x - 14;
          const y = -(plan.first.volume.floors ?? 0) * floorHeight;
          return <g className="dimension"><path d={`M${x} 0V${y}M${x - 4} 0h18M${x - 4} ${y}h18`} />{text(x + 2, y - 6 * k, `${height.toLocaleString("fr-FR")} m`, "", 11, "end")}</g>;
        })()}

        {plan.chips.map((chip) => {
          const info = ZONE_INFO[chip.view];
          const state = states[chip.view];
          const numberWidth = 26 * k;
          return (
            <g
              key={chip.view}
              className={`${zoneClass(chip.view, "chip")}`}
              {...(interactive ? {
                role: "button", tabIndex: 0, "aria-pressed": selected === chip.view, "aria-label": `${info.number} ${info.title} : ${state?.label ?? ""}`,
                onKeyDown: (event: KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect?.(chip.view); } },
                ...zoneProps(chip.view),
              } : {})}
            >
              <path className="lead" d={chip.path} strokeWidth={1.2 * k} />
              <circle className="lead-dot" cx={chip.anchor[0]} cy={chip.anchor[1]} r={3 * k} strokeWidth={1.4 * k} />
              <rect className="chip-box" x={chip.x} y={chip.y} width={chip.w} height={chip.h} rx={3 * k} strokeWidth={1.2 * k} />
              <path className="chip-number" d={`M${chip.x + 3 * k} ${chip.y}h${numberWidth - 3 * k}v${chip.h}h${-(numberWidth - 3 * k)}a${3 * k} ${3 * k} 0 0 1 ${-3 * k} ${-3 * k}v${-(chip.h - 6 * k)}a${3 * k} ${3 * k} 0 0 1 ${3 * k} ${-3 * k}z`} />
              {text(chip.x + numberWidth / 2, chip.y + 16.2 * k, info.number, "chip-digits", 12, "middle")}
              {!compact && text(chip.x + numberWidth + 8 * k, chip.y + 16.2 * k, info.title, "chip-title", 12)}
              {text(chip.x + chip.w - 8 * k, chip.y + 16.2 * k, state?.badge ?? "", "chip-badge", 12, "end")}
            </g>
          );
        })}
      </svg>
      {tip && <div className="bv-tip" style={{ left: Math.min(tip.x + 14, width - 210), top: tip.y + 16 }} role="presentation">{tip.lines.map((line, index) => (index ? <span key={line}>{line}</span> : <strong key={line}>{line}</strong>))}</div>}
    </div>
  );
}

function FireEngine({ x, y, ladder }: { x: number; y: number; ladder: boolean }): ReactNode {
  return (
    <g className="engine" transform={`translate(${x} ${y})`}>
      <ellipse className="shade floor" cx="58" cy="1" rx="62" ry="4" />
      {ladder && <><path className="solid" d="M6 -45L92 -53v4L6 -40z" /><path className="edge" d="M18 -45.500v5M32 -47v5M46 -48.300v5M60 -49.500v5M74 -51v5" /><rect className="solid" x="10" y="-41" width="12" height="6" /></>}
      <path className="body" d="M0 -9V-33a3 3 0 0 1 3 -3H76V-9z" />
      <path className="body" d="M78 -9V-36h18a5 5 0 0 1 4.500 2.800L108 -20a6 6 0 0 1 .8 3V-9z" />
      <path className="window" d="M84 -32h11.500a2 2 0 0 1 1.800 1.100L102.500 -20H84z" />
      <path className="edge" d="M8 -31h18v17H8zM30 -31h18v17H30zM52 -31h18v17H52zM8 -27h18M8 -23h18M8 -19h18M30 -27h18M30 -23h18M30 -19h18M52 -27h18M52 -23h18M52 -19h18" />
      <rect className="solid" x="82" y="-39.500" width="12" height="3.500" rx="1" />
      {[16, 32, 90].map((cx) => <g key={cx}><circle className="tyre" cx={cx} cy="-6.500" r="7" /><circle className="hub" cx={cx} cy="-6.500" r="2.800" /></g>)}
    </g>
  );
}

/** Fiche accessible : la liste des niveaux d’un volume, du haut vers le bas, toiture comprise. */
export const levelChoices = (volume: Volume) => ["t", ...levelsOf(volume)].map((level) => ({ level, short: levelShort(level), label: levelLabel(level) }));
