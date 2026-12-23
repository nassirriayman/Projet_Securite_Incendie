/* ------------------------------------------------------------------ */
/*  Effectif et classement d’une exploitation, selon son type          */
/*  Le même code sert pour un établissement seul et pour chaque        */
/*  exploitation d’un groupement (GN 2) : mêmes questions, mêmes règles */
/* ------------------------------------------------------------------ */

export const categoryFromTotal = (total: number): 1 | 2 | 3 | 4 =>
  total > 1500 ? 1 : total >= 701 ? 2 : total >= 301 ? 3 : 4;

export type ErpType = "J" | "L" | "M" | "N" | "O" | "P" | "R" | "S" | "T" | "U" | "V" | "W" | "X" | "Y";
type RSubtype = "early" | "other" | "sleeping";

type JSubtype = "elderly" | "disabled";
type LActivity = "a" | "b" | "c" | "d" | "e" | "f" | "g";
type LMode = "audience" | "meeting";
type TMode = "temporary" | "permanent";
type PMode = "general" | "billiard";
type UVisitorMode = "standard" | "reduced";
type VMode = "seats" | "standing";
type WMode = "declared" | "planned" | "unplanned";
type XMode = "omnisports" | "ice" | "sportsHall" | "indoorPool" | "outdoorPool" | "mixedPool";
type MMode = "general" | "mall" | "low" | "professional";
type ShopLevel = "lower" | "second" | "upper";
type MallShop = { id: number; surface: number; level: ShopLevel };
type CalculationRow = { label: string; value: number };

const L_ACTIVITIES: Array<{ code: LActivity; label: string }> = [
  { code: "a", label: "Audition, conférence, réunion ou pari" },
  { code: "b", label: "Salle d’association ou de quartier" },
  { code: "c", label: "Projection ou spectacle" },
  { code: "d", label: "Cabaret" },
  { code: "e", label: "Salle polyvalente sportive (≥ 1 200 m² ou hauteur < 6,50 m)" },
  { code: "f", label: "Autre salle polyvalente" },
  { code: "g", label: "Salle multimédia" },
];

export const ERP_TYPES: Array<{ code: ErpType; label: string; article: string }> = [
  { code: "J", label: "Structures d’accueil pour personnes âgées ou handicapées", article: "J 2" },
  { code: "L", label: "Salles d’auditions, conférences, réunions, spectacles ou polyvalentes", article: "L 3" },
  { code: "M", label: "Magasins de vente et centres commerciaux", article: "M 2" },
  { code: "N", label: "Restaurants et débits de boissons", article: "N 2" },
  { code: "O", label: "Hôtels et autres établissements d’hébergement", article: "O 2" },
  { code: "P", label: "Salles de danse et salles de jeux", article: "P 2" },
  { code: "R", label: "Établissements d’enseignement, de formation et centres de loisirs", article: "R 2" },
  { code: "S", label: "Bibliothèques et centres de documentation", article: "S 2" },
  { code: "T", label: "Salles d’expositions", article: "T 2" },
  { code: "U", label: "Établissements sanitaires", article: "U 2" },
  { code: "V", label: "Établissements de culte", article: "V 2" },
  { code: "W", label: "Administrations, banques et bureaux", article: "W 2" },
  { code: "X", label: "Établissements sportifs couverts", article: "X 2" },
  { code: "Y", label: "Musées", article: "Y 2" },
];

/** Toutes les réponses d’une exploitation. */
export type TypeForm = {
  type: ErpType;
  values: Record<string, number>;
  jSubtype: JSubtype;
  lActivity: LActivity;
  lMode: LMode;
  lBasement: number;
  mMode: MMode;
  mallShops: MallShop[];
  nDeclared: boolean;
  tMode: TMode;
  pMode: PMode;
  uVisitorMode: UVisitorMode;
  vMode: VMode;
  wMode: WMode;
  xMode: XMode;
  rSubtype: RSubtype;
  rSingleUpper: boolean;
};

export const newTypeForm = (type: ErpType = "J"): TypeForm => ({
  type, values: {}, jSubtype: "elderly", lActivity: "a", lMode: "audience", lBasement: 0, mMode: "general",
  mallShops: [{ id: 1, surface: 0, level: "lower" }], nDeclared: true, tMode: "temporary", pMode: "general",
  uVisitorMode: "standard", vMode: "seats", wMode: "declared", xMode: "omnisports", rSubtype: "other", rSingleUpper: false,
});

const isNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value);
/** Refuse une fiche abîmée ou écrite par une autre version. */
export function isTypeForm(form: unknown): form is TypeForm {
  if (!form || typeof form !== "object") return false;
  const item = form as TypeForm;
  const model = newTypeForm() as unknown as Record<string, unknown>;
  return Object.keys(model).every((key) => typeof (item as unknown as Record<string, unknown>)[key] === typeof model[key])
    && ERP_TYPES.some((option) => option.code === item.type)
    && !!item.values && Object.values(item.values).every(isNumber)
    && Array.isArray(item.mallShops) && item.mallShops.every((shop) => !!shop && isNumber(shop.id) && isNumber(shop.surface) && typeof shop.level === "string");
}

const positive = (value: number) => Math.max(0, Number.isFinite(value) ? value : 0);
const occupancy = (quantity: number, divisor = 1) => Math.ceil(positive(quantity) / divisor);

function NumberField({
  label,
  value,
  onChange,
  unit,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  unit?: string;
  hint?: string;
}) {
  return (
    <label className="erp-number-field">
      <span>{label}</span>
      <div>
        <input
          type="number"
          min="0"
          step="any"
          value={value || ""}
          placeholder="0"
          onChange={(event) => onChange(positive(Number(event.target.value)))}
        />
        {unit && <small>{unit}</small>}
      </div>
      {hint && <em>{hint}</em>}
    </label>
  );
}

export type Thresholds = { basement?: number; floors?: number; total: number; residents?: number; basementForbidden?: boolean };

export const categoryText = (category: number) => (category === 1 ? "1ʳᵉ catégorie" : `${category}ᵉ catégorie`);
export const thresholdText = (t: Thresholds) => [
  t.residents !== undefined ? `${t.residents} résidents` : "",
  t.basement !== undefined ? `${t.basement} en sous-sol` : "",
  t.floors !== undefined ? `${t.floors} en étages` : "",
  `${t.total} au total`,
].filter(Boolean).join(", ");

/** Seuils du 1ᵉʳ groupe franchis (PE 2 § 2), sur le public seul. */
export function reachedThresholds(t: Thresholds, counts: { publicCount: number; basement: number; floors: number; residents: number }) {
  const reached: string[] = [];
  if (t.residents !== undefined && counts.residents >= t.residents) reached.push(`${t.residents} résidents`);
  if (counts.publicCount >= t.total) reached.push(`${t.total} personnes au total`);
  if (t.basement !== undefined && counts.basement >= t.basement) reached.push(`${t.basement} personnes en sous-sol`);
  if (t.floors !== undefined && counts.floors >= t.floors) reached.push(`${t.floors} ${t.floors === 1 ? "personne" : "personnes"} en étages`);
  return reached;
}

/** Seuils du 1ᵉʳ groupe propres au type (PE 2 § 2). */
function thresholdsFor(form: TypeForm): Thresholds {
  switch (form.type) {
    case "J": return { total: 100, residents: form.jSubtype === "elderly" ? 25 : 20 };
    case "L": return form.lActivity === "c" || form.lActivity === "d" ? { basement: 20, total: 50 } : { basement: 100, total: 200 };
    case "N": return { basement: 100, floors: 200, total: 200 };
    case "O": return { total: 100 };
    case "P": return { basement: 20, floors: 100, total: 120 };
    case "R":
      if (form.rSubtype === "early") return { floors: form.rSingleUpper ? 20 : 1, total: 100, basementForbidden: true };
      if (form.rSubtype === "sleeping") return { total: 30 };
      return { basement: 100, floors: 100, total: 200 };
    case "U": return { total: (form.values.uBeds ?? 0) > 0 ? 20 : 100 };
    case "V": return { basement: 100, floors: 200, total: 300 };
    default: return { basement: 100, floors: 100, total: 200 };
  }
}

/** Détail du calcul de l’effectif, selon les règles de densité du type. */
function calculationRows(form: TypeForm): CalculationRow[] {
  const { type, lActivity, lMode, mMode, mallShops, nDeclared, tMode, pMode, uVisitorMode, vMode, wMode, xMode } = form;
  const value = (key: string) => form.values[key] ?? 0;
  const rows: CalculationRow[] = [];

  if (type === "J") {
    rows.push(
      { label: "Résidents", value: occupancy(value("jResidents")) },
      { label: "Personnel en travail effectif", value: occupancy(value("jStaff")) },
      { label: "Visiteurs forfaitaires (1 pour 3 résidents)", value: occupancy(value("jResidents"), 3) },
      { label: "Locaux accueillant des personnes extérieures", value: occupancy(value("jExternal")) },
    );
  }

  if (type === "L") {
    if ((lActivity === "a" || lActivity === "b") && lMode === "meeting") {
      rows.push({ label: "Réunion sans spectacle (1 pers./m²)", value: occupancy(value("lMeeting")) });
    } else if (lActivity === "a" || lActivity === "b" || lActivity === "c") {
      rows.push(
        { label: "Places numérotées", value: occupancy(value("lNumbered")) },
        { label: "Bancs non numérotés (2 pers./m)", value: occupancy(value("lBenches") * 2) },
        { label: "Zones sans sièges (3 pers./m²)", value: occupancy(value("lStanding") * 3) },
        { label: "Promenoirs et files (5 pers./m)", value: occupancy(value("lQueues") * 5) },
      );
    } else if (lActivity === "d") {
      rows.push({ label: "Cabaret (4 pers./3 m²)", value: occupancy(value("lCabaret") * 4, 3) });
    } else if (lActivity === "e" || lActivity === "f") {
      rows.push({ label: "Salle polyvalente (1 pers./m²)", value: occupancy(value("lPolyvalent")) });
    } else if (lActivity === "g") {
      rows.push({
        label: "Salle multimédia (déclaration, minimum 1 pers./2 m²)",
        value: Math.max(occupancy(value("lMultimedia"), 2), occupancy(value("lMultimediaDeclared"))),
      });
    }
  }

  if (type === "M") {
    if (mMode === "general") {
      rows.push(
        { label: "Sous-sol, RDC et 1er étage (1 pers./3 m²)", value: occupancy(value("mLower"), 3) },
        { label: "2e étage (1 pers./6 m²)", value: occupancy(value("mSecond"), 6) },
        { label: "Étages supérieurs (1 pers./15 m²)", value: occupancy(value("mUpper"), 15) },
      );
    }
    if (mMode === "mall") {
      rows.push(
        { label: "Mails (1 pers./5 m²)", value: occupancy(value("mMalls"), 5) },
      );
      mallShops.forEach((shop, index) => {
        if (shop.surface <= 0) return;
        const divisor = shop.surface < 300
          ? 6
          : shop.level === "lower" ? 3 : shop.level === "second" ? 6 : 15;
        const rule = shop.surface < 300 ? "moins de 300 m²" : "règle du niveau";
        rows.push({
          label: `Boutique ${index + 1} — ${rule} (1 pers./${divisor} m²)`,
          value: occupancy(shop.surface, divisor),
        });
      });
    }
    if (mMode === "low") {
      rows.push({ label: "Magasin à faible densité (1 pers./9 m²)", value: occupancy(value("mLow"), 9) });
    }
    if (mMode === "professional") {
      rows.push({ label: "Effectif selon déclaration contrôlée", value: occupancy(value("mDeclared")) });
    }
  }

  if (type === "N") {
    rows.push(
      {
        label: nDeclared ? "Restauration assise — places déclarées" : "Restauration assise (1 pers./m²)",
        value: nDeclared ? occupancy(value("nSeats")) : occupancy(value("nSeatedArea")),
      },
      { label: "Restauration debout (2 pers./m²)", value: occupancy(value("nStanding") * 2) },
      { label: "Files d’attente (3 pers./m²)", value: occupancy(value("nQueues") * 3) },
    );
  }

  if (type === "O") {
    rows.push({
      label: "Capacité maximale des chambres et appartements",
      value: occupancy(value("oCapacity")),
    });
  }

  if (type === "P") {
    if (pMode === "general") {
      rows.push({
        label: "Salle de danse ou de jeux (4 pers./3 m²)",
        value: occupancy(value("pUsefulArea") * 4, 3),
      });
    } else {
      rows.push(
        { label: "Billards (4 personnes par billard)", value: occupancy(value("pBilliards") * 4) },
        { label: "Places supplémentaires réservées au public", value: occupancy(value("pPublicPlaces")) },
        { label: "Activité annexe de type N", value: occupancy(value("pAnnexN")) },
      );
    }
  }

  if (type === "R") {
    rows.push({
      label: "Effectif maximal simultané selon la déclaration contrôlée",
      value: occupancy(value("rDeclared")),
    });
  }

  if (type === "S") {
    rows.push({
      label: "Effectif selon la déclaration du maître d’ouvrage ou du chef d’établissement",
      value: occupancy(value("sDeclared")),
    });
  }

  if (type === "T") {
    const divisor = tMode === "temporary" ? 1 : 9;
    rows.push({
      label: tMode === "temporary"
        ? "Exposition temporaire (1 pers./m²)"
        : "Exposition permanente (1 pers./9 m²)",
      value: occupancy(value("tPublicArea"), divisor),
    });
  }

  if (type === "U") {
    const visitorDivisor = uVisitorMode === "reduced" ? 2 : 1;
    rows.push(
      { label: "Patients ou résidents (1 personne par lit)", value: occupancy(value("uBeds")) },
      { label: "Personnel (1 personne pour 3 lits)", value: occupancy(value("uBeds"), 3) },
      { label: `Visiteurs (1 personne pour ${visitorDivisor} lit${visitorDivisor > 1 ? "s" : ""})`, value: occupancy(value("uBeds"), visitorDivisor) },
      { label: "Consultations ou explorations externes (8 personnes par poste)", value: occupancy(value("uConsultations") * 8) },
      { label: "Locaux de la section XIV — effectif déclaré", value: occupancy(value("uSection14")) },
      { label: "Autres salles ou locaux recevant du public", value: occupancy(value("uOtherRooms")) },
    );
  }

  if (type === "V") {
    if (vMode === "seats") {
      rows.push(
        { label: "Sièges", value: occupancy(value("vSeats")) },
        { label: "Bancs (2 personnes par mètre)", value: occupancy(value("vBenches") * 2) },
      );
    } else {
      rows.push({ label: "Surface réservée aux fidèles (2 pers./m²)", value: occupancy(value("vStandingArea") * 2) });
    }
  }

  if (type === "W") {
    if (wMode === "declared") {
      rows.push({ label: "Effectif déclaré par le maître d’ouvrage", value: occupancy(value("wDeclared")) });
    } else if (wMode === "planned") {
      rows.push({ label: "Locaux spécialement aménagés pour le public (1 pers./10 m²)", value: occupancy(value("wPublicArea"), 10) });
    } else {
      rows.push({ label: "Aménagements non prévus (1 pers./100 m²)", value: occupancy(value("wFloorArea"), 100) });
    }
  }

  if (type === "X") {
    const spectators =
      occupancy(value("xSpectatorSeats")) +
      occupancy(value("xSpectatorBenches") * 2) +
      occupancy(value("xSpectatorPromenades") * 5);
    let regulatory = 0;
    let rule = "";

    if (xMode === "omnisports") {
      const practice = value("xActivityArea");
      regulatory = Math.max(
        occupancy(practice, 4) + occupancy(value("xTennisCourts") * 25),
        occupancy(practice, 8) + spectators,
      );
      rule = "Salle omnisports : valeur réglementaire la plus élevée";
    } else if (xMode === "ice") {
      regulatory = Math.max(
        occupancy(value("xIceArea") * 2, 3),
        occupancy(value("xIceArea"), 10) + spectators,
      );
      rule = "Patinoire : valeur réglementaire la plus élevée";
    } else if (xMode === "sportsHall") {
      regulatory = occupancy(value("xSportsHallArea")) + spectators;
      rule = "Salle polyvalente sportive (1 pers./m² + spectateurs)";
    } else if (xMode === "indoorPool") {
      regulatory = Math.max(
        occupancy(value("xIndoorWaterArea")),
        occupancy(value("xIndoorWaterArea"), 5) + spectators,
      );
      rule = "Piscine couverte : valeur réglementaire la plus élevée";
    } else if (xMode === "outdoorPool") {
      regulatory = Math.max(
        occupancy(value("xOutdoorWaterArea") * 3, 2),
        occupancy(value("xOutdoorWaterArea"), 5) + spectators,
      );
      rule = "Piscine transformable découverte : valeur réglementaire la plus élevée";
    } else {
      const covered = value("xMixedCoveredArea");
      const uncovered = value("xMixedUncoveredArea");
      regulatory = Math.max(
        occupancy(covered) + occupancy(uncovered * 3, 2),
        occupancy(covered + uncovered, 5) + spectators,
      );
      rule = "Piscine mixte : valeur réglementaire la plus élevée";
    }

    rows.push({
      label: `${rule} (comparée à la déclaration)`,
      value: Math.max(regulatory, occupancy(value("xDeclared"))),
    });
  }

  if (type === "Y") {
    rows.push({ label: "Salles accessibles au public (1 pers./5 m²)", value: occupancy(value("yPublicArea"), 5) });
  }

  return rows.filter((row) => row.value > 0);
}

export function computeType(form: TypeForm) {
  const { type } = form;
  const value = (key: string) => form.values[key] ?? 0;
  const rows = calculationRows(form);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  const thresholds = thresholdsFor(form);

  // J et U : le personnel est déjà compris dans l’effectif calculé. Il ne compte pas pour les seuils du 1ᵉʳ groupe.
  const staffInTotal = type === "J" ? occupancy(value("jStaff")) : type === "U" ? occupancy(value("uBeds"), 3) : 0;
  const publicCount = Math.max(0, total - staffInTotal);
  const staff = staffInTotal || (type === "L" ? occupancy(value("lStaff")) : type === "J" || type === "U" ? 0 : occupancy(value(`g${type}Staff`)));
  const classifiedTotal = publicCount + staff;
  const residents = type === "J" ? value("jResidents") : 0;

  // Répartition par niveau. Le type seul n’utilise que les niveaux pour lesquels il a un seuil.
  const levels = { basement: type === "L" ? form.lBasement : value(`g${type}Basement`), floors: value(`g${type}Floors`) };
  const own = {
    basement: thresholds.basement !== undefined || thresholds.basementForbidden ? levels.basement : 0,
    floors: thresholds.floors !== undefined ? levels.floors : 0,
  };
  const levelsInvalid = own.basement + own.floors > publicCount;
  const nDeclarationInvalid = type === "N" && form.nDeclared && value("nSeats") > 0 && value("nSeatedArea") < value("nSeats") * 2;
  const rBasementForbidden = !!thresholds.basementForbidden && levels.basement > 0;

  const reached = reachedThresholds(thresholds, { publicCount, residents, ...own });
  const firstGroup = reached.length > 0;
  const category: 1 | 2 | 3 | 4 | 5 | null = total <= 0 || levelsInvalid ? null : firstGroup ? categoryFromTotal(classifiedTotal) : 5;
  const reason = levelsInvalid
    ? "L’effectif indiqué en sous-sol et en étages dépasse l’effectif total du public."
    : !firstGroup
      ? `Seuils du premier groupe non atteints (${thresholdText(thresholds)}) : ${publicCount} personnes de public. Le personnel ne compte pas pour ces seuils.`
      : `Premier groupe atteint par le seuil de ${reached.join(" et de ")}. La catégorie est calculée sur ${classifiedTotal} personnes, personnel compris.`;
  const alerts = [
    rBasementForbidden && `${levels.basement} personnes en sous-sol : les écoles maternelles, crèches, haltes-garderies et jardins d’enfants y sont interdits (PE 2 § 2).`,
    levelsInvalid && "L’effectif en sous-sol et en étages dépasse l’effectif total du public : effectifs à corriger.",
    nDeclarationInvalid && "Places assises déclarées trop nombreuses pour la surface (limite : 1 place pour 2 m²).",
  ].filter((alert): alert is string => !!alert);

  return { rows, total, publicCount, staff, classifiedTotal, residents, levels, thresholds, reached, firstGroup, category, reason, levelsInvalid, nDeclarationInvalid, rBasementForbidden, alerts };
}

export type TypeUpdate = (update: (form: TypeForm) => TypeForm) => void;

function useSetters(onChange: TypeUpdate) {
  const set = <K extends keyof TypeForm>(key: K) => (next: TypeForm[K]) => onChange((form) => ({ ...form, [key]: next }));
  const setValue = (key: string, next: number) => onChange((form) => ({ ...form, values: { ...form.values, [key]: next } }));
  return { set, setValue };
}

/** Questions propres au type : surfaces, places, lits… */
export function TypeFields({ form, onChange }: { form: TypeForm; onChange: TypeUpdate }) {
  const { type, jSubtype, lActivity, lMode, lBasement, mMode, mallShops, nDeclared, tMode, pMode, uVisitorMode, vMode, wMode, xMode } = form;
  const { nDeclarationInvalid } = computeType(form);
  const { set, setValue } = useSetters(onChange);
  const value = (key: string) => form.values[key] ?? 0;
  const setJSubtype = set("jSubtype");
  const setLActivity = set("lActivity");
  const setLMode = set("lMode");
  const setLBasement = set("lBasement");
  const setMMode = set("mMode");
  const setNDeclared = set("nDeclared");
  const setTMode = set("tMode");
  const setPMode = set("pMode");
  const setUVisitorMode = set("uVisitorMode");
  const setVMode = set("vMode");
  const setWMode = set("wMode");
  const setXMode = set("xMode");
  const resetLInputs = () => onChange((current) => ({
    ...current, lBasement: 0, values: Object.fromEntries(Object.entries(current.values).filter(([key]) => !key.startsWith("l"))),
  }));
  const setMallShops = (update: (shops: MallShop[]) => MallShop[]) => onChange((current) => ({ ...current, mallShops: update(current.mallShops) }));
  const addMallShop = () => setMallShops((shops) => [...shops, { id: Math.max(0, ...shops.map((shop) => shop.id)) + 1, surface: 0, level: "lower" }]);
  const updateMallShop = (id: number, changes: Partial<Omit<MallShop, "id">>) => setMallShops((shops) => shops.map((shop) => (shop.id === id ? { ...shop, ...changes } : shop)));
  const removeMallShop = (id: number) => setMallShops((shops) => shops.filter((shop) => shop.id !== id));

  return (
    <>
      {type === "J" && (
        <>
          <label className="erp-mode-select">
            <span>Nature de la structure de type J</span>
            <select value={jSubtype} onChange={(event) => setJSubtype(event.target.value as JSubtype)}>
              <option value="elderly">Accueil de personnes âgées</option>
              <option value="disabled">Accueil de personnes handicapées</option>
            </select>
          </label>
          <NumberField label="Effectif maximal des résidents" value={value("jResidents")} onChange={(next) => setValue("jResidents", next)} unit="personnes" />
          <NumberField label="Personnel en travail effectif" value={value("jStaff")} onChange={(next) => setValue("jStaff", next)} unit="personnes" />
          <NumberField
            label="Effectif des locaux accueillant des personnes extérieures"
            value={value("jExternal")}
            onChange={(next) => setValue("jExternal", next)}
            unit="personnes"
            hint="Hors visiteurs habituels. À calculer selon l’utilisation de ces locaux."
          />
        </>
      )}

      {type === "L" && (
        <>
          <label className="erp-mode-select">
            <span>Activité principale de la salle (article L 1 § 1)</span>
            <select
              value={lActivity}
              onChange={(event) => {
                setLActivity(event.target.value as LActivity);
                setLMode("audience");
                resetLInputs();
              }}
            >
              {L_ACTIVITIES.map((activity) => (
                <option key={activity.code} value={activity.code}>
                  {activity.code.toUpperCase()} — {activity.label}
                </option>
              ))}
            </select>
          </label>

          {(lActivity === "a" || lActivity === "b") && (
            <label className="erp-mode-select">
              <span>Configuration de la salle</span>
              <select
                value={lMode}
                onChange={(event) => {
                  setLMode(event.target.value as LMode);
                  resetLInputs();
                }}
              >
                <option value="audience">Places assises, public debout ou files</option>
                <option value="meeting">Réunion sans spectacle</option>
              </select>
            </label>
          )}

          {(lActivity === "a" || lActivity === "b") && lMode === "meeting" ? (
            <NumberField label="Surface totale de la salle de réunion" value={value("lMeeting")} onChange={(next) => setValue("lMeeting", next)} unit="m²" />
          ) : (lActivity === "a" || lActivity === "b" || lActivity === "c") && (
            <>
              <NumberField label="Places assises numérotées" value={value("lNumbered")} onChange={(next) => setValue("lNumbered", next)} unit="places" />
              <NumberField label="Longueur des bancs non numérotés" value={value("lBenches")} onChange={(next) => setValue("lBenches", next)} unit="m linéaires" />
              <NumberField label="Surface du public sans siège ni banc" value={value("lStanding")} onChange={(next) => setValue("lStanding", next)} unit="m²" />
              <NumberField label="Longueur des promenoirs et files d’attente" value={value("lQueues")} onChange={(next) => setValue("lQueues", next)} unit="m linéaires" />
            </>
          )}

          {lActivity === "d" && (
            <NumberField label="Surface utile du cabaret" value={value("lCabaret")} onChange={(next) => setValue("lCabaret", next)} unit="m²" hint="Déduire les estrades des musiciens et les aménagements fixes autres que les tables et sièges." />
          )}

          {(lActivity === "e" || lActivity === "f") && (
            <NumberField label="Surface totale de la salle polyvalente" value={value("lPolyvalent")} onChange={(next) => setValue("lPolyvalent", next)} unit="m²" />
          )}

          {lActivity === "g" && (
            <>
              <NumberField label="Surface totale de la salle multimédia" value={value("lMultimedia")} onChange={(next) => setValue("lMultimedia", next)} unit="m²" />
              <NumberField label="Effectif déclaré par le maître d’ouvrage" value={value("lMultimediaDeclared")} onChange={(next) => setValue("lMultimediaDeclared", next)} unit="personnes" hint="Le résultat retient au minimum 1 personne pour 2 m²." />
            </>
          )}

          <NumberField
            label="Effectif du public présent en sous-sol"
            value={lBasement}
            onChange={(next) => setLBasement(Math.floor(next))}
            unit="personnes"
            hint="Laissez 0 si aucun public n’est accueilli en sous-sol. Cette valeur est comprise dans l’effectif total et sert automatiquement au classement."
          />
          <NumberField
            label="Personnel à ajouter pour le classement en catégorie"
            value={value("lStaff")}
            onChange={(next) => setValue("lStaff", next)}
            unit="personnes"
            hint="Ne pas compter le personnel installé dans des locaux indépendants disposant de leurs propres dégagements. Ce nombre n’est pas ajouté à l’effectif du public de l’article L 3."
          />
        </>
      )}

      {type === "O" && (
        <NumberField
          label="Nombre maximal de personnes pouvant occuper les chambres ou appartements"
          value={value("oCapacity")}
          onChange={(next) => setValue("oCapacity", next)}
          unit="personnes"
          hint="Selon l’occupation déclarée ou les conditions d’exploitation hôtelière d’usage. Les salles réservées exclusivement aux clients ne sont pas ajoutées."
        />
      )}

      {type === "P" && (
        <>
          <label className="erp-mode-select">
            <span>Configuration de l’établissement</span>
            <select value={pMode} onChange={(event) => setPMode(event.target.value as PMode)}>
              <option value="general">Salle de danse ou salle de jeux</option>
              <option value="billiard">Salle exclusivement réservée au billard</option>
            </select>
          </label>
          {pMode === "general" ? (
            <NumberField
              label="Surface utile de la salle"
              value={value("pUsefulArea")}
              onChange={(next) => setValue("pUsefulArea", next)}
              unit="m²"
              hint="Après déduction des estrades des musiciens et des aménagements fixes autres que les tables et sièges."
            />
          ) : (
            <>
              <NumberField label="Nombre de billards non électriques ou électroniques" value={value("pBilliards")} onChange={(next) => setValue("pBilliards", next)} unit="billards" />
              <NumberField label="Places supplémentaires sur chaises, bancs ou gradins" value={value("pPublicPlaces")} onChange={(next) => setValue("pPublicPlaces", next)} unit="places" />
              <NumberField label="Effectif calculé de l’activité annexe de type N" value={value("pAnnexN")} onChange={(next) => setValue("pAnnexN", next)} unit="personnes" hint="À renseigner uniquement s’il existe une zone de consommation ou de restauration." />
            </>
          )}
        </>
      )}

      {type === "R" && (
        <NumberField
          label="Effectif maximal des personnes admises simultanément"
          value={value("rDeclared")}
          onChange={(next) => setValue("rDeclared", next)}
          unit="personnes"
          hint="Selon la déclaration contrôlée, qui doit préciser la capacité maximale par niveau."
        />
      )}

      {type === "S" && (
        <NumberField
          label="Effectif maximal déclaré"
          value={value("sDeclared")}
          onChange={(next) => setValue("sDeclared", next)}
          unit="personnes"
          hint="Déclaration du maître d’ouvrage ou du chef d’établissement."
        />
      )}

      {type === "T" && (
        <>
          <label className="erp-mode-select">
            <span>Nature de l’exposition</span>
            <select value={tMode} onChange={(event) => setTMode(event.target.value as TMode)}>
              <option value="temporary">Exposition, foire-exposition ou salon temporaire</option>
              <option value="permanent">Exposition à caractère permanent</option>
            </select>
          </label>
          <NumberField
            label="Surface totale des salles accessibles au public"
            value={value("tPublicArea")}
            onChange={(next) => setValue("tPublicArea", next)}
            unit="m²"
            hint={tMode === "temporary" ? "Calcul : 1 personne par m²." : "Calcul : 1 personne pour 9 m²."}
          />
        </>
      )}

      {type === "U" && (
        <>
          <NumberField label="Nombre de lits" value={value("uBeds")} onChange={(next) => setValue("uBeds", next)} unit="lits" />
          <label className="erp-mode-select">
            <span>Base de calcul des visiteurs</span>
            <select value={uVisitorMode} onChange={(event) => setUVisitorMode(event.target.value as UVisitorMode)}>
              <option value="standard">Règle générale — 1 visiteur par lit</option>
              <option value="reduced">Cas visés à l’article U 1 — 1 visiteur pour 2 lits</option>
            </select>
          </label>
          <NumberField label="Postes de consultation ou d’exploration externe" value={value("uConsultations")} onChange={(next) => setValue("uConsultations", next)} unit="postes" hint="Calcul : 8 personnes, personnel compris, par poste." />
          <NumberField label="Effectif déclaré des locaux de la section XIV" value={value("uSection14")} onChange={(next) => setValue("uSection14", next)} unit="personnes" />
          <NumberField label="Effectif des autres salles ou locaux recevant du public" value={value("uOtherRooms")} onChange={(next) => setValue("uOtherRooms", next)} unit="personnes" hint="À calculer selon le type d’exploitation du local." />
        </>
      )}

      {type === "V" && (
        <>
          <label className="erp-mode-select">
            <span>Configuration de l’établissement de culte</span>
            <select value={vMode} onChange={(event) => setVMode(event.target.value as VMode)}>
              <option value="seats">Avec sièges ou bancs</option>
              <option value="standing">Sans siège</option>
            </select>
          </label>
          {vMode === "seats" ? (
            <>
              <NumberField label="Nombre de sièges" value={value("vSeats")} onChange={(next) => setValue("vSeats", next)} unit="sièges" />
              <NumberField label="Longueur totale des bancs" value={value("vBenches")} onChange={(next) => setValue("vBenches", next)} unit="m" hint="Calcul : 1 personne par 0,50 m de banc." />
            </>
          ) : (
            <NumberField label="Surface réservée aux fidèles" value={value("vStandingArea")} onChange={(next) => setValue("vStandingArea", next)} unit="m²" hint="Calcul : 2 personnes par m²." />
          )}
        </>
      )}

      {type === "W" && (
        <>
          <label className="erp-mode-select">
            <span>Méthode de détermination</span>
            <select value={wMode} onChange={(event) => setWMode(event.target.value as WMode)}>
              <option value="declared">Déclaration du maître d’ouvrage</option>
              <option value="planned">Aménagements intérieurs prévus</option>
              <option value="unplanned">Aménagements intérieurs non prévus</option>
            </select>
          </label>
          {wMode === "declared" && <NumberField label="Effectif maximal déclaré" value={value("wDeclared")} onChange={(next) => setValue("wDeclared", next)} unit="personnes" />}
          {wMode === "planned" && <NumberField label="Surface des locaux aménagés pour recevoir le public" value={value("wPublicArea")} onChange={(next) => setValue("wPublicArea", next)} unit="m²" hint="Halls, guichets, salles d’attente, etc. : 1 personne pour 10 m²." />}
          {wMode === "unplanned" && <NumberField label="Surface totale de planchers" value={value("wFloorArea")} onChange={(next) => setValue("wFloorArea", next)} unit="m²" hint="Calcul : 1 personne pour 100 m²." />}
        </>
      )}

      {type === "X" && (
        <>
          <label className="erp-mode-select">
            <span>Installation sportive</span>
            <select value={xMode} onChange={(event) => setXMode(event.target.value as XMode)}>
              <option value="omnisports">Salle omnisports ou sportive spécialisée</option>
              <option value="ice">Patinoire</option>
              <option value="sportsHall">Salle polyvalente à dominante sportive</option>
              <option value="indoorPool">Piscine couverte</option>
              <option value="outdoorPool">Piscine transformable découverte</option>
              <option value="mixedPool">Piscine mixte</option>
            </select>
          </label>
          <NumberField label="Effectif déclaré par le maître d’ouvrage" value={value("xDeclared")} onChange={(next) => setValue("xDeclared", next)} unit="personnes" hint="Le calcul retient automatiquement la valeur la plus élevée entre la déclaration et les densités réglementaires." />

          {xMode === "omnisports" && (
            <>
              <NumberField label="Aire d’activité sportive hors courts de tennis" value={value("xActivityArea")} onChange={(next) => setValue("xActivityArea", next)} unit="m²" />
              <NumberField label="Nombre de courts de tennis" value={value("xTennisCourts")} onChange={(next) => setValue("xTennisCourts", next)} unit="courts" hint="25 personnes par court pour la première valeur réglementaire." />
            </>
          )}
          {xMode === "ice" && <NumberField label="Surface du plan de patinage" value={value("xIceArea")} onChange={(next) => setValue("xIceArea", next)} unit="m²" />}
          {xMode === "sportsHall" && <NumberField label="Aire d’activité sportive" value={value("xSportsHallArea")} onChange={(next) => setValue("xSportsHallArea", next)} unit="m²" />}
          {xMode === "indoorPool" && <NumberField label="Surface du plan d’eau couvert" value={value("xIndoorWaterArea")} onChange={(next) => setValue("xIndoorWaterArea", next)} unit="m²" hint="Ne pas inclure les bassins de plongeon indépendants ni les pataugeoires." />}
          {xMode === "outdoorPool" && <NumberField label="Surface du plan d’eau découvert" value={value("xOutdoorWaterArea")} onChange={(next) => setValue("xOutdoorWaterArea", next)} unit="m²" hint="Ne pas inclure les bassins de plongeon indépendants ni les pataugeoires." />}
          {xMode === "mixedPool" && (
            <>
              <NumberField label="Surface du plan d’eau couvert" value={value("xMixedCoveredArea")} onChange={(next) => setValue("xMixedCoveredArea", next)} unit="m²" />
              <NumberField label="Surface du plan d’eau découvert" value={value("xMixedUncoveredArea")} onChange={(next) => setValue("xMixedUncoveredArea", next)} unit="m²" />
            </>
          )}

          <NumberField label="Spectateurs assis sur sièges ou strapontins" value={value("xSpectatorSeats")} onChange={(next) => setValue("xSpectatorSeats", next)} unit="personnes" />
          <NumberField label="Longueur des bancs de spectateurs" value={value("xSpectatorBenches")} onChange={(next) => setValue("xSpectatorBenches", next)} unit="m" hint="Calcul : 1 personne par 0,50 m." />
          <NumberField label="Longueur des promenoirs pour spectateurs debout" value={value("xSpectatorPromenades")} onChange={(next) => setValue("xSpectatorPromenades", next)} unit="m" hint="Calcul : 5 personnes par mètre linéaire." />
        </>
      )}

      {type === "Y" && (
        <NumberField
          label="Surface des salles accessibles au public"
          value={value("yPublicArea")}
          onChange={(next) => setValue("yPublicArea", next)}
          unit="m²"
          hint="Calcul théorique : 1 personne pour 5 m²."
        />
      )}

      {type === "M" && (
        <>
          <label className="erp-mode-select">
            <span>Configuration du type M</span>
            <select value={mMode} onChange={(event) => setMMode(event.target.value as MMode)}>
              <option value="general">Magasin — règle générale</option>
              <option value="mall">Centre commercial</option>
              <option value="low">Magasin à faible densité</option>
              <option value="professional">Magasin réservé aux professionnels</option>
            </select>
          </label>

          {mMode === "mall" && (
            <NumberField label="Surface totale des mails (circulations communes)" value={value("mMalls")} onChange={(next) => setValue("mMalls", next)} unit="m²" hint="Ne pas inclure la surface des boutiques dans les mails." />
          )}

          {mMode === "general" && (
            <>
              <NumberField label="Surface de vente — sous-sol, RDC et 1er étage" value={value("mLower")} onChange={(next) => setValue("mLower", next)} unit="m²" />
              <NumberField label="Surface de vente — 2e étage" value={value("mSecond")} onChange={(next) => setValue("mSecond", next)} unit="m²" />
              <NumberField label="Surface de vente — étages supérieurs" value={value("mUpper")} onChange={(next) => setValue("mUpper", next)} unit="m²" />
            </>
          )}

          {mMode === "mall" && (
            <div className="erp-mall-shops">
              <div className="erp-mall-shops-heading">
                <div>
                  <h3>Locaux de vente du centre commercial</h3>
                  <p>Saisissez chaque boutique séparément, même à partir de 300 m². La densité dépend automatiquement de sa surface et de son étage.</p>
                </div>
                <button type="button" onClick={addMallShop}>+ Ajouter un local de vente</button>
              </div>
              {mallShops.map((shop, index) => {
                const divisor = shop.surface < 300
                  ? 6
                  : shop.level === "lower" ? 3 : shop.level === "second" ? 6 : 15;
                return (
                  <div className="erp-mall-shop" key={shop.id}>
                    <div className="erp-mall-shop-heading">
                      <strong>Boutique {index + 1}</strong>
                      <button type="button" onClick={() => removeMallShop(shop.id)} aria-label={`Supprimer la boutique ${index + 1}`}>Supprimer</button>
                    </div>
                    <NumberField
                      label="Surface de vente de cette boutique"
                      value={shop.surface}
                      onChange={(surface) => updateMallShop(shop.id, { surface })}
                      unit="m²"
                    />
                    <label className="erp-mall-shop-level">
                      <span>Étage de la boutique</span>
                      <select
                        value={shop.level}
                        onChange={(event) => updateMallShop(shop.id, { level: event.target.value as ShopLevel })}
                      >
                        <option value="lower">Sous-sol, RDC ou 1er étage</option>
                        <option value="second">2e étage</option>
                        <option value="upper">3e étage et au-delà</option>
                      </select>
                    </label>
                    <p className="erp-mall-shop-result" aria-live="polite">
                      {shop.surface > 0
                        ? `${shop.surface < 300 ? "Moins de 300 m²" : "À partir de 300 m²"} : 1 personne pour ${divisor} m², soit ${occupancy(shop.surface, divisor)} personne(s).`
                        : "Indiquez la surface pour afficher la règle appliquée."}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {mMode === "low" && (
            <NumberField label="Surface de vente à faible densité" value={value("mLow")} onChange={(next) => setValue("mLow", next)} unit="m²" />
          )}

          {mMode === "professional" && (
            <NumberField label="Effectif de la déclaration contrôlée" value={value("mDeclared")} onChange={(next) => setValue("mDeclared", next)} unit="personnes" />
          )}

          <NumberField
            label="Surface des aires de vente à l’air libre"
            value={value("mOutdoor")}
            onChange={(next) => setValue("mOutdoor", next)}
            unit="m²"
            hint="Information conservée, mais non ajoutée à l’effectif de classement."
          />
        </>
      )}

      {type === "N" && (
        <>
          <div className="erp-choice-row">
            <span>La capacité assise fait-elle l’objet d’une déclaration contrôlée ?</span>
            <button type="button" className={nDeclared ? "active" : ""} onClick={() => setNDeclared(true)}>Oui</button>
            <button type="button" className={!nDeclared ? "active" : ""} onClick={() => setNDeclared(false)}>Non</button>
          </div>
          <NumberField
            label="Surface de restauration assise"
            value={value("nSeatedArea")}
            onChange={(next) => setValue("nSeatedArea", next)}
            unit="m²"
            hint="Après déduction des estrades et aménagements fixes autres que les tables et sièges."
          />
          {nDeclared && (
            <NumberField label="Nombre de places assises déclaré" value={value("nSeats")} onChange={(next) => setValue("nSeats", next)} unit="places" />
          )}
          <NumberField label="Surface de restauration debout" value={value("nStanding")} onChange={(next) => setValue("nStanding", next)} unit="m²" />
          <NumberField label="Surface des files d’attente" value={value("nQueues")} onChange={(next) => setValue("nQueues", next)} unit="m²" />
          {nDeclarationInvalid && (
            <p className="erp-inline-warning">
              La déclaration dépasse la limite de 1 place assise pour 2 m². Surface minimale requise : {value("nSeats") * 2} m².
            </p>
          )}
        </>
      )}
    </>
  );
}

/**
 * Répartition par niveau et personnel, pour le classement (PE 2 § 2).
 * groupLevels : le GN 2 juge aussi le total en sous-sol et en étages. On demande alors ces deux
 * chiffres même pour les types qui n’en ont pas besoin seuls (J, L, O, U…).
 */
export function LevelFields({ form, onChange, groupLevels = false }: { form: TypeForm; onChange: TypeUpdate; groupLevels?: boolean }) {
  const { type, rSubtype, rSingleUpper } = form;
  const result = computeType(form);
  const { thresholds, rBasementForbidden } = result;
  const { set, setValue } = useSetters(onChange);
  const value = (key: string) => form.values[key] ?? 0;
  const setRSubtype = set("rSubtype");
  const setRSingleUpper = set("rSingleUpper");
  const gBasement = value(`g${type}Basement`);
  const gFloors = value(`g${type}Floors`);
  const uWithBeds = value("uBeds") > 0;
  const generic = type !== "J" && type !== "L";
  const groupHint = "Ce type n’a pas de seuil à ce niveau quand il est seul, mais le groupement en a un (GN 2). Laissez 0 s’il n’y en a pas.";
  return (
    <>
      {generic && (
        <>
          {type === "R" && (
            <label className="erp-mode-select">
              <span>Nature de l’établissement d’enseignement</span>
              <select value={rSubtype} onChange={(event) => setRSubtype(event.target.value as RSubtype)}>
                <option value="early">École maternelle, crèche, halte-garderie ou jardin d’enfants</option>
                <option value="other">Autre établissement d’enseignement ou de formation</option>
                <option value="sleeping">Établissement avec locaux réservés au sommeil</option>
              </select>
            </label>
          )}
          {(thresholds.basement !== undefined || thresholds.basementForbidden) && (
            <NumberField
              label="Effectif du public en sous-sol"
              value={gBasement}
              onChange={(next) => setValue(`g${type}Basement`, Math.floor(next))}
              unit="personnes"
              hint={thresholds.basementForbidden
                ? "Ces activités sont interdites en sous-sol : laissez 0."
                : "Tous sous-sols confondus. Laissez 0 s’il n’y a pas de public en sous-sol. Compris dans l’effectif total."}
            />
          )}
          {thresholds.floors !== undefined && (
            <NumberField
              label="Effectif du public en étages"
              value={gFloors}
              onChange={(next) => setValue(`g${type}Floors`, Math.floor(next))}
              unit="personnes"
              hint="Tous étages confondus, hors rez-de-chaussée. Compris dans l’effectif total."
            />
          )}
          {type === "R" && rSubtype === "early" && gFloors > 0 && (
            <div className="erp-choice-row">
              <span>L’établissement n’a-t-il qu’un seul niveau, situé en étage ?</span>
              <button type="button" className={rSingleUpper ? "active" : ""} onClick={() => setRSingleUpper(true)}>Oui</button>
              <button type="button" className={!rSingleUpper ? "active" : ""} onClick={() => setRSingleUpper(false)}>Non</button>
            </div>
          )}
          {type !== "U" && (
            <NumberField
              label="Personnel à ajouter pour le classement en catégorie"
              value={value(`g${type}Staff`)}
              onChange={(next) => setValue(`g${type}Staff`, next)}
              unit="personnes"
              hint="Ne pas compter le personnel installé dans des locaux indépendants disposant de leurs propres dégagements. Il ne compte pas pour les seuils du 1ᵉʳ groupe."
            />
          )}
          {type === "U" && (
            <p className="erp-inline-note">
              {uWithBeds
                ? "Établissement avec hébergement (des lits sont déclarés) : seuil de 20 personnes. Le personnel est déjà compté dans l’effectif : il sert à la catégorie, pas au seuil."
                : "Établissement sans hébergement (aucun lit déclaré) : seuil de 100 personnes."}
            </p>
          )}
          {rBasementForbidden && (
            <p className="erp-inline-warning">Les écoles maternelles, crèches, haltes-garderies et jardins d’enfants sont interdits en sous-sol (PE 2 § 2).</p>
          )}
          {result.levelsInvalid && (
            <p className="erp-inline-warning">L’effectif en sous-sol et en étages ne peut pas dépasser l’effectif total du public ({result.publicCount} personnes).</p>
          )}
        </>
      )}
      {groupLevels && type !== "L" && thresholds.basement === undefined && !thresholds.basementForbidden && (
        <NumberField label="Effectif du public en sous-sol" value={gBasement} onChange={(next) => setValue(`g${type}Basement`, Math.floor(next))} unit="personnes" hint={groupHint} />
      )}
      {groupLevels && thresholds.floors === undefined && (
        <NumberField label="Effectif du public en étages" value={gFloors} onChange={(next) => setValue(`g${type}Floors`, Math.floor(next))} unit="personnes" hint={groupHint} />
      )}
      {result.levelsInvalid && !generic && (
        <p className="erp-inline-warning">L’effectif en sous-sol ne peut pas dépasser l’effectif total du public ({result.publicCount} personnes).</p>
      )}
    </>
  );
}
