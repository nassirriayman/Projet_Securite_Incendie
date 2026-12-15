import { useEffect } from "react";
import {
  Card, QuestionList, SummaryAside, countIssues, createBuilder, fmt, useAnswers,
  type Question,
} from "./coQuestions";

export type StructSectionId = "co11" | "co12" | "co13" | "co14" | "co15";
const STRUCT_SECTIONS: StructSectionId[] = ["co11", "co12", "co13", "co14", "co15"];

export const STRUCT_ARTICLES: Array<{ id: StructSectionId; anchor: string; code: string; title: string }> = [
  { id: "co11", anchor: "co-11", code: "CO 11", title: "Définitions et niveaux" },
  { id: "co12", anchor: "co-12", code: "CO 12", title: "Résistance au feu exigée" },
  { id: "co13", anchor: "co-13", code: "CO 13", title: "Cas particuliers" },
  { id: "co14", anchor: "co-14", code: "CO 14", title: "Dispense : rez-de-chaussée" },
  { id: "co15", anchor: "co-15", code: "CO 15", title: "Dispense : 3 niveaux au plus" },
];

const hoursLabel = (hours: number) => (hours === 0.5 ? "½ h" : hours === 1.5 ? "1 h 30" : `${hours} h`);

/** Combine des conditions cumulatives : false dès qu’une manque, undefined tant qu’une est sans réponse. */
const allOf = (...conditions: Array<boolean | undefined>) =>
  conditions.some((c) => c === false) ? false : conditions.some((c) => c === undefined) ? undefined : true;
const is = (value: string | undefined, expected: string) => (value === undefined ? undefined : value === expected);

export type StackedInfo = { stacked?: "yes" | "no"; floorHours?: number };

export function ErpStructure({
  sharedCategory,
  sharedPublicHeight,
  stackedTiers,
  onIssuesChange,
}: {
  /** Catégorie retenue dans la partie 02 (1 à 5). */
  sharedCategory?: number;
  /** Hauteur du dernier niveau accessible au public (partie 02), donnée pour information. */
  sharedPublicHeight?: number;
  /** Tiers superposé et degré du plancher d’isolement (CO 9, partie 03). */
  stackedTiers?: StackedInfo;
  onIssuesChange?: (issues: Record<StructSectionId, number>) => void;
}) {
  const [answers, onAnswer] = useAnswers("structure.answers");
  const builder = (section: StructSectionId) => createBuilder<StructSectionId>(section, answers);

  /* ---------- CO 11 : définitions ---------- */
  const co11 = builder("co11");
  co11.yesno("charges", "CO 11 § 3", "Les charges d’exploitation de la note de calcul sont-elles conformes à la norme NF P 06-001 ?", {
    expect: "yes", nc: "Charges d’exploitation à justifier selon la norme NF P 06-001.",
    hint: "À vérifier dans la note de calcul du bureau d’études structure : les charges doivent correspondre à l’usage réel des locaux.",
  });
  if (co11.yesno("mezzanine", "CO 11 § 4", "Le bâtiment comporte-t-il une mezzanine ou un plancher partiel ?", {
    hint: "Plancher intermédiaire entre deux niveaux, ou entre le dernier plancher et la toiture.",
  }) === "yes") {
    co11.yesno("mezzanineLarge", "CO 11 § 4", "Sa surface dépasse-t-elle 50 % du niveau le plus grand qu’elle surplombe ?", {
      nested: true,
      infoYes: "Elle compte comme un niveau : comptez-la dans le nombre de niveaux du CO 12.",
      infoNo: "Elle ne compte pas comme un niveau pour la stabilité au feu, même si elle accueille un local (CO 12 § 1).",
      hint: "Un plancher partiel qui accueille un local n’est pas une « mezzanine » au sens du règlement, mais à 50 % ou moins il ne compte pas non plus comme un niveau pour la stabilité au feu.",
    });
  }

  /* ---------- CO 12 : données du bâtiment ---------- */
  const co12 = builder("co12");
  const localCategory = sharedCategory === undefined
    ? co12.choice("category", "CO 12 § 1", "Catégorie de l’établissement", [
      { value: "1", label: "1ʳᵉ" }, { value: "2", label: "2ᵉ" }, { value: "3", label: "3ᵉ" }, { value: "4", label: "4ᵉ" }, { value: "5", label: "5ᵉ" },
    ], { hint: "Non reprise de la partie 02 : à préciser ici." })
    : undefined;
  const category = sharedCategory ?? (localCategory ? Number(localCategory) : undefined);
  const notApplicable = category === 5;

  let occupation: string | undefined;
  let hasFloors: string | undefined;
  let floors: number | undefined;
  let hasBasement: string | undefined;
  let basements: number | undefined;
  let topHeight: number | undefined;
  let singleLevel: string | undefined;
  let levelSpan: number | undefined;
  let buildingRdc: string | undefined;

  if (!notApplicable) {
    occupation = co12.choice("occupation", "CO 12 § 1", "L’établissement occupe-t-il tout le bâtiment ?", [
      { value: "whole", label: "Tout le bâtiment" },
      { value: "part", label: "Une partie seulement" },
    ], { hint: "« Une partie seulement » : il partage le bâtiment avec des tiers (logements, bureaux…)." });

    if (occupation === "whole") {
      hasFloors = co12.yesno("hasFloors", "CO 12 § 1", "Le bâtiment a-t-il un ou plusieurs étages ?");
      if (hasFloors === "yes") {
        floors = co12.number("floors", "CO 12 § 1", "Nombre d’étages", "étage(s)", undefined, {
          nested: true, hint: "Sans compter le rez-de-chaussée, ni une mezzanine de 50 % ou moins (CO 11).",
        });
        topHeight = co12.number("topHeight", "CO 12 § 1", "Hauteur du plancher bas du niveau le plus haut", "m", undefined, {
          nested: true,
          hint: `Niveau le plus haut du bâtiment, même s’il n’est pas ouvert au public.${sharedPublicHeight !== undefined ? ` Pour mémoire, partie 02 : dernier niveau accessible au public à ${fmt(sharedPublicHeight)} m.` : ""}`,
        });
      }
      hasBasement = co12.yesno("hasBasement", "CO 12 § 1", "Le bâtiment a-t-il un ou plusieurs sous-sols ?");
      if (hasBasement === "yes") {
        basements = co12.number("basements", "CO 12 § 1", "Nombre de sous-sols", "niveau(x)", undefined, { nested: true });
      }
    }
    if (occupation === "part") {
      singleLevel = co12.yesno("singleLevel", "CO 12 § 1", "L’établissement est-il sur un seul niveau ?");
      if (singleLevel === "no") {
        levelSpan = co12.number("levelSpan", "CO 12 § 1", "Différence de hauteur entre les niveaux extrêmes de l’établissement", "m", undefined, {
          nested: true, hint: "Du plancher bas du niveau le plus bas au plancher bas du niveau le plus haut de l’établissement.",
        });
      }
      if (singleLevel === "yes") {
        buildingRdc = co12.yesno("buildingRdc", "CO 14", "Le bâtiment lui-même est-il en rez-de-chaussée, sans étage ?", {
          nested: true, hint: "Sert à savoir si la dispense du CO 14 est possible.",
        });
      }
    }
  }

  /* Ligne du tableau du CO 12 § 1 */
  const row: "rdc" | "low" | "high" | "igh" | undefined = (() => {
    if (occupation === "whole") {
      if (hasFloors === "no" && hasBasement === "no") return "rdc";
      if (hasFloors === "no" && hasBasement === "yes") return "low";
      // 8 m pile : ligne « moins de 8 m », la ligne suivante commençant au-delà de 8 m (8 < plancher bas ≤ 28 m).
      if (hasFloors === "yes" && topHeight !== undefined) return topHeight <= 8 ? "low" : topHeight <= 28 ? "high" : "igh";
      return undefined;
    }
    if (occupation === "part") {
      if (singleLevel === "yes") return "rdc";
      if (singleLevel === "no" && levelSpan !== undefined) return levelSpan <= 8 ? "low" : "high";
    }
    return undefined;
  })();
  const baseHours = row === undefined || category === undefined || notApplicable || row === "igh"
    ? undefined
    : row === "rdc" ? 0.5 : row === "low" ? (category === 1 ? 1 : 0.5) : (category === 1 ? 1.5 : 1);

  /* ---------- CO 14 : dispense des bâtiments à rez-de-chaussée ---------- */
  const co14 = builder("co14");
  const co14Eligible = !notApplicable && ((occupation === "whole" && hasFloors === "no") || (occupation === "part" && singleLevel === "yes" && buildingRdc === "yes"));
  let co14Dispense: boolean | undefined;
  const fail14 = "Condition non remplie : la dispense du CO 14 n’est pas possible.";
  if (co14Eligible) {
    const materials = co14.yesno("materials", "CO 14", "Les matériaux de la structure sont-ils incombustibles, en lamellé-collé, en bois massif, ou équivalents reconnus par le CECMI ?", {
      okYes: "Condition remplie", infoNo: fail14,
    });
    const roof = co14.choice("roof", "CO 14", "Comment la structure de la toiture est-elle surveillée ou protégée ?", [
      { value: "visible", label: "Visible depuis le plancher" },
      { value: "detection", label: "Détection automatique" },
      { value: "sprinkler", label: "Sprinkleurs" },
      { value: "screen", label: "Écran SF ½ h" },
      { value: "none", label: "Aucun de ces moyens" },
    ], {
      hint: "« Visible » : on voit la charpente depuis le plancher du local occupant le dernier niveau.",
      results: {
        detection: { status: "ok", text: "Condition remplie" },
        sprinkler: { status: "ok", text: "Condition remplie" },
        screen: { status: "ok", text: "Condition remplie" },
      },
    });
    let roofOk: boolean | undefined;
    if (roof === "visible") {
      const bigMezzanine = co14.yesno("roofMezzanine", "CO 14", "Des mezzanines couvrent-elles au total un tiers ou plus du niveau le plus grand qu’elles surplombent ?", {
        nested: true, okNo: "Condition remplie : la toiture reste visible.",
        infoYes: "Les mezzanines masquent la toiture : il faut un autre moyen (détection, sprinkleurs ou écran).",
      });
      roofOk = is(bigMezzanine, "no");
    } else if (roof === "detection" || roof === "sprinkler" || roof === "screen") {
      roofOk = true;
    } else if (roof === "none") {
      const smallRooms = co14.yesno("smallRooms", "CO 14", "Chaque local reçoit-il 50 personnes au plus et a-t-il une sortie directe sur l’extérieur ?", {
        nested: true, okYes: "Condition remplie : aucun moyen n’est alors exigé pour la toiture.", infoNo: fail14,
      });
      roofOk = is(smallRooms, "yes");
    }
    const basementPublic = co14.yesno("basementPublic", "CO 14", "Le public est-il admis en sous-sol ?", { okNo: "Condition remplie" });
    let basementOk = is(basementPublic, "no");
    if (basementPublic === "yes") {
      basementOk = is(co14.yesno("basementAccessory", "CO 14", "Seulement pour des activités accessoires à celle du rez-de-chaussée, sans risques particuliers, avec un public qui peut être alerté et évacué rapidement ?", {
        nested: true, okYes: "Condition remplie", infoNo: fail14,
      }), "yes");
    }
    const waitingInside = co14.yesno("waitingInside", "CO 14", "Un espace d’attente sécurisé est-il aménagé dans le bâtiment ?", {
      okNo: "Condition remplie", infoYes: fail14,
      hint: "Espace d’attente sécurisé : zone protégée où les personnes qui ne peuvent pas évacuer seules attendent les secours.",
    });
    const waitingOutside = co14.yesno("waitingOutside", "CO 14", "Y a-t-il des espaces d’attente sécurisés à l’air libre ?");
    let outsideOk = waitingOutside === undefined ? undefined : true;
    if (waitingOutside === "yes") {
      outsideOk = is(co14.yesno("waitingOutsideSafe", "CO 14", "En cas de ruine de la structure, ces espaces restent-ils utilisables ?", {
        nested: true, okYes: "Condition remplie", infoNo: fail14,
      }), "yes");
    }
    co14Dispense = allOf(is(materials, "yes"), roofOk, basementOk, is(waitingInside, "no"), outsideOk);
  }

  /* ---------- CO 15 : dispense des bâtiments à 3 niveaux au plus ---------- */
  const co15 = builder("co15");
  const levels = occupation === "whole" && hasFloors !== undefined && hasBasement !== undefined
    && (hasFloors === "no" || floors !== undefined) && (hasBasement === "no" || basements !== undefined)
    ? 1 + (floors ?? 0) + (basements ?? 0)
    : undefined;
  const lastFloorHeight = hasFloors === "no" ? 0 : topHeight;
  const co15Reasons: string[] = [];
  if (occupation === "part") co15Reasons.push("l’établissement n’occupe pas tout le bâtiment");
  if (category !== undefined && category !== 3 && category !== 4) co15Reasons.push("l’établissement n’est pas de 3ᵉ ou 4ᵉ catégorie");
  if (levels !== undefined && levels > 3) co15Reasons.push(`le bâtiment a ${levels} niveaux (3 au plus)`);
  if (lastFloorHeight !== undefined && lastFloorHeight >= 8) co15Reasons.push("le plancher bas du dernier niveau est à 8 m ou plus");
  const co15Known = occupation !== undefined && category !== undefined && (occupation === "part" || (levels !== undefined && lastFloorHeight !== undefined));
  const co15Eligible = !notApplicable && co15Known && co15Reasons.length === 0;
  let co15Dispense: boolean | undefined;
  const fail15 = "Condition non remplie : la dispense du CO 15 n’est pas possible.";
  if (co15Eligible) {
    const sleepRisk = co15.yesno("sleepRisk", "CO 15", "Le bâtiment comporte-t-il des locaux à sommeil ou des locaux à risques importants ?", { okNo: "Condition remplie", infoYes: fail15 });
    const materials = co15.yesno("materials", "CO 15", "Les matériaux de construction et les aménagements immobiliers sont-ils incombustibles (hors portes, fenêtres et revêtements) ?", { okYes: "Condition remplie", infoNo: fail15 });
    const facade = co15.yesno("facade", "CO 15", "Les panneaux de remplissage de façade et les isolants thermiques sont-ils classés M0 ou M1 ?", { okYes: "Condition remplie", infoNo: fail15 });
    const alarm = co15.yesno("alarm", "CO 15", "L’établissement a-t-il un équipement d’alarme de type 2a ou 2b ?", { okYes: "Condition remplie", infoNo: fail15 });
    let basementPublic15: string | undefined = "no";
    if ((basements ?? 0) > 0) {
      basementPublic15 = co15.yesno("basementPublic", "CO 15", "Le sous-sol est-il accessible au public ?");
    }
    let ssiOk: boolean | undefined = true;
    if ((floors ?? 0) >= 2 || basementPublic15 === "yes") {
      ssiOk = is(co15.yesno("ssiA", "CO 15", "Le bâtiment a-t-il un système de sécurité incendie (SSI) de catégorie A ?", {
        okYes: "Condition remplie", infoNo: fail15,
        hint: "Exigé ici car le bâtiment a deux étages ou un sous-sol accessible au public.",
      }), "yes");
    } else if (basementPublic15 === undefined) {
      ssiOk = undefined;
    }
    const wheelchairs = co15.yesno("wheelchairs", "CO 15", "L’effectif de personnes en fauteuil roulant dépasse-t-il les pourcentages fixés à l’article GN 8 § 1 ?", {
      okNo: "Condition remplie", infoYes: "Dispense impossible : elle ne s’applique pas au-delà des pourcentages du GN 8 § 1.",
    });
    co15Dispense = allOf(is(sleepRisk, "no"), is(materials, "yes"), is(facade, "yes"), is(alarm, "yes"), ssiOk, is(wheelchairs, "no"));
  }

  const dispensedBy = co15Dispense ? "CO 15" : co14Dispense ? "CO 14" : undefined;

  /* ---------- CO 12 : vérification de la structure et des planchers ---------- */
  const structureHours = baseHours === undefined ? undefined : dispensedBy ? 0 : baseHours;
  const checkFloors = baseHours !== undefined && dispensedBy !== "CO 15"
    && !(occupation === "whole" && row === "rdc")
    && !(dispensedBy === "CO 14" && hasBasement !== "yes");
  if (structureHours !== undefined && structureHours > 0) {
    co12.yesno(`structure${structureHours}`, "CO 12 § 1", `Les éléments principaux de la structure sont-ils stables au feu ${hoursLabel(structureHours)} ?`, {
      expect: "yes", nc: `Structure SF ${hoursLabel(structureHours)} exigée.`,
      hint: `Élément principal : élément dont la ruine compromet la stabilité du reste de la structure (CO 11). Équivalent européen : R ${structureHours * 60}.`,
    });
  }
  if (checkFloors && baseHours !== undefined) {
    co12.yesno(`floors${baseHours}`, "CO 12 § 1", `Les planchers sont-ils coupe-feu ${hoursLabel(baseHours)} ?`, {
      expect: "yes", nc: `Planchers CF ${hoursLabel(baseHours)} exigés.`,
      hint: `Équivalent européen : REI ${baseHours * 60}.`,
    });
    if (co12.yesno("ceiling", "CO 12 § 1", "Un plafond suspendu est-il compté dans la résistance au feu des planchers ?") === "yes") {
      co12.yesno("ceilingPlenum", "CO 12 § 1", "Les plénums ont-ils un potentiel calorifique moyen inférieur à 25 MJ/m² par zone recoupée (CO 26) ?", {
        nested: true, expect: "yes", nc: "Plénum trop chargé : le plafond ne peut pas être compté.",
        hint: "Les canalisations électriques ne sont pas comptées dans ce calcul.",
      });
      co12.yesno("ceilingTest", "CO 12 § 1", "Le rôle du plafond en cas d’incendie est-il justifié par un procès-verbal de résistance au feu ?", {
        nested: true, expect: "yes", nc: "Le rôle du plafond en cas d’incendie doit être justifié par un procès-verbal (arrêté du 22 mars 2004).",
        hint: "Le CO 12 cite encore l’annexe II de l’arrêté du 21 avril 1983 : c’est aujourd’hui l’arrêté du 22 mars 2004 qui fixe les méthodes d’évaluation.",
      });
      co12.yesno("ceilingPosts", "CO 12 § 1", "Les poteaux protégés le sont-ils aussi dans la traversée du plénum ?", {
        nested: true, expect: "yes", nc: "La protection des poteaux et de leurs assemblages doit se poursuivre dans le plénum.",
        hint: "Répondez Oui s’il n’y a pas de poteau protégé.",
      });
    }
  }

  /* CO 12 § 2 : bâtiment à occupations multiples */
  if (occupation === "part") {
    const stacked = stackedTiers?.stacked ?? co12.yesno("stacked", "CO 12 § 2", "Un tiers occupe-t-il un niveau au-dessus ou au-dessous de l’établissement ?");
    if (stacked === "yes") {
      const localRating = stackedTiers?.floorHours === undefined
        ? co12.choice("isolationRating", "CO 12 § 2", "Degré coupe-feu du plancher d’isolement avec le tiers", [
          { value: "1", label: "CF 1 h" }, { value: "2", label: "CF 2 h" }, { value: "3", label: "CF 3 h" },
        ], { nested: true, hint: "Il est fixé par le CO 9 (partie 03)." })
        : undefined;
      const isolationHours = stackedTiers?.floorHours ?? (localRating ? Number(localRating) : undefined);
      if (isolationHours !== undefined) {
        co12.yesno(`belowIsolation${isolationHours}`, "CO 12 § 2", `Les éléments principaux de structure situés sous le plancher d’isolement sont-ils stables au feu ${hoursLabel(isolationHours)} ?`, {
          nested: true, expect: "yes", nc: `La structure sous le plancher d’isolement doit être SF ${hoursLabel(isolationHours)}, comme le plancher est CF.`,
          hint: `Ce qui porte le plancher d’isolement doit tenir au moins aussi longtemps que lui. Équivalent européen : R ${isolationHours * 60}.`,
        });
      }
    }
  }

  /* ---------- CO 13 : cas particuliers ---------- */
  const co13 = builder("co13");
  if (!notApplicable && occupation) {
    if (co13.yesno("riskLocals", "CO 13 § 1", "Des éléments principaux de structure traversent-ils des locaux à risques particuliers d’incendie ?", {
      hint: "Exemple : un poteau qui traverse une chaufferie ou une réserve de produits inflammables.",
    }) === "yes") {
      // Étape 1 : le degré du plancher porté ; étape 2 : la même durée exigée pour les éléments, dans la hauteur du local.
      const carriedFloor = co13.number("riskLocalsFloorHours", "CO 13 § 1", "Le plancher porté par ces éléments est coupe-feu (CF) combien ?", "h", undefined, {
        nested: true, hint: "Le plancher d’isolement au-dessus du local à risques. Exemple : 2 pour CF 2 h, 0,5 pour CF ½ h.",
      });
      if (carriedFloor !== undefined && carriedFloor > 0) {
        const hours = carriedFloor;
        co13.yesno(`riskLocalsStability${carriedFloor}`, "CO 13 § 1", `Dans la hauteur du local, ces éléments sont-ils stables au feu ${hoursLabel(hours)} (SF ${hoursLabel(hours)}) ?`, {
          nested: true, expect: "yes",
          nc: `Dans la hauteur du local à risques, ces éléments doivent être SF ${hoursLabel(hours)}, comme le plancher qu’ils portent est CF ${hoursLabel(hours)}.`,
          hint: `Exemple : un poteau qui traverse une chaufferie sous un plancher CF ${hoursLabel(hours)} doit être SF ${hoursLabel(hours)} sur toute la hauteur de la chaufferie. Équivalent européen : R ${hours * 60}.`,
        });
      }
    }

    const simpleRdc = occupation === "whole" && row === "rdc";
    if (co13.yesno("crawlSpace", "CO 13 § 2", "Y a-t-il un plancher sur vide sanitaire ?", {
      okYes: simpleRdc ? "Bâtiment à simple rez-de-chaussée : aucune exigence pour ce plancher." : undefined,
    }) === "yes" && !simpleRdc) {
      if (co13.yesno("crawlInaccessible", "CO 13 § 2", "Le vide sanitaire est-il inaccessible, avec seulement des isolants et des conduits classés M0 ou M1 ?", {
        nested: true, okYes: "Aucune exigence pour ce plancher.",
      }) === "no") {
        co13.yesno("crawlFloor", "CO 13 § 2", "Le plancher sur vide sanitaire est-il coupe-feu ½ h ?", {
          nested: true, expect: "yes", nc: "Plancher sur vide sanitaire CF ½ h exigé.", hint: "Équivalent européen : REI 30.",
        });
      }
    }
  }

  let roofNote: string | undefined;
  if (structureHours !== undefined && structureHours > 0) {
    if (co13.yesno("roofTop", "CO 13 § 3", "L’établissement occupe-t-il le dernier niveau du bâtiment, ou est-il en rez-de-chaussée ?", {
      hint: "Si oui, la toiture peut bénéficier d’exigences réduites.",
    }) === "yes") {
      const noPublic = co13.yesno("roofNoPublic", "CO 13 § 3", "La toiture est-elle inaccessible au public ?", { nested: true });
      const noChain = co13.yesno("roofNoChain", "CO 13 § 3", "Sa ruine ne risque-t-elle pas de provoquer un effondrement en chaîne ?", { nested: true });
      if (noPublic === "no" || noChain === "no") {
        roofNote = `Conditions non réunies : la toiture suit l’exigence générale de la structure (SF ${hoursLabel(structureHours)}).`;
      } else if (noPublic === "yes" && noChain === "yes") {
        let roofHours = 0.5;
        if (co13.yesno("roofMaterials", "CO 13 § 3", "Les matériaux de la toiture sont-ils incombustibles, en lamellé-collé, en bois massif, ou équivalents CECMI ?", { nested: true }) === "yes") {
          const watch = co13.choice("roofWatch", "CO 13 § 3", "Comment la structure de la toiture est-elle surveillée ou protégée ?", [
            { value: "visible", label: "Visible depuis le plancher" },
            { value: "detection", label: "Détection automatique" },
            { value: "sprinkler", label: "Sprinkleurs" },
            { value: "screen", label: "Écran SF ½ h" },
            { value: "none", label: "Aucun de ces moyens" },
          ], { nested: true });
          if (watch === "visible" || watch === "detection" || watch === "sprinkler") roofHours = 0;
          if (watch === "screen" && co13.yesno("roofScreen", "CO 13 § 3", "L’écran respecte-t-il les conditions des plafonds suspendus du CO 12 § 1 (plénum, procès-verbal) ?", { nested: true }) === "yes") roofHours = 0;
        }
        if (roofHours === 0) {
          roofNote = "Aucune exigence de stabilité au feu pour les éléments principaux de la toiture.";
        } else {
          roofNote = "Les éléments principaux de la toiture peuvent être seulement SF ½ h.";
          co13.yesno("roofHalf", "CO 13 § 3", "Les éléments principaux de la toiture sont-ils stables au feu ½ h ?", {
            nested: true, expect: "yes", nc: "Toiture SF ½ h exigée.", hint: "Équivalent européen : R 30.",
          });
        }
      }
    }
  }

  /* ---------- Synthèse ---------- */
  const all: Question<StructSectionId>[] = [...co11.questions, ...co12.questions, ...co13.questions, ...co14.questions, ...co15.questions];
  const issuesKey = JSON.stringify(countIssues(STRUCT_SECTIONS, all));
  useEffect(() => {
    onIssuesChange?.(JSON.parse(issuesKey));
  }, [issuesKey, onIssuesChange]);

  const requirementText = (() => {
    if (notApplicable) return undefined;
    if (row === "igh") return "Plancher bas du niveau le plus haut à plus de 28 m : le bâtiment est un immeuble de grande hauteur (IGH), hors du champ de ce tableau.";
    if (baseHours === undefined) return undefined;
    const base = `structure SF ${hoursLabel(baseHours)}, planchers CF ${hoursLabel(baseHours)}`;
    if (dispensedBy === "CO 15") return `Tableau du CO 12 : ${base}. Dispense obtenue au CO 15 : aucune exigence de résistance au feu pour la structure.`;
    if (dispensedBy === "CO 14") return `Tableau du CO 12 : ${base}. Dispense obtenue au CO 14 : aucune exigence de stabilité au feu pour la structure.`;
    const pending = [co14Eligible && co14Dispense === undefined ? "CO 14" : "", co15Eligible && co15Dispense === undefined ? "CO 15" : ""].filter(Boolean);
    return `${base.charAt(0).toUpperCase()}${base.slice(1)}.${pending.length ? ` Une dispense est peut-être possible (${pending.join(" et ")}) : répondez aux questions plus bas.` : ""}`;
  })();
  const exactlyEight = occupation === "whole" && topHeight === 8;

  const statusLine = (dispense: boolean | undefined, article: string, eligible: boolean, notEligibleText: string) => {
    if (!eligible) return <p className="co-line">{notEligibleText}</p>;
    if (dispense === true) return <p className="co-line strong"><b>Dispense obtenue :</b> toutes les conditions du {article} sont remplies.</p>;
    if (dispense === false) return <p className="co-line strong"><b>Dispense impossible :</b> les exigences du CO 12 s’appliquent.</p>;
    return <p className="co-line">Répondez à toutes les questions : la dispense n’est accordée que si toutes les conditions sont remplies en même temps.</p>;
  };

  return (
    <section className="erp-builder co-module">
      <header className="erp-builder-heading">
        <span>Dispositions constructives · 1ᵉʳ groupe</span>
        <h1>Résistance au feu des structures</h1>
        <p>Articles CO 11 à CO 15. Le CO 12 donne l’exigence, les CO 14 et CO 15 peuvent en dispenser, le CO 13 traite les cas particuliers.</p>
      </header>

      <div className="erp-builder-layout">
        <div className="erp-builder-form">
          <Card id="co-11" step="CO 11" kicker="Généralités" title="Définitions et niveaux">
            <QuestionList questions={co11.questions} answers={answers} onAnswer={onAnswer} />
          </Card>

          <Card id="co-12" step="CO 12" kicker="Règles générales" title="Résistance au feu exigée">
            {sharedCategory !== undefined && (
              <p className="co-line">Catégorie reprise de la partie 02 : <b>{sharedCategory === 1 ? "1ʳᵉ" : `${sharedCategory}ᵉ`} catégorie</b></p>
            )}
            {notApplicable ? (
              <p className="co-line">5ᵉ catégorie : les articles CO ne s’appliquent pas. L’établissement relève des articles PE (petits établissements).</p>
            ) : (
              <>
                <QuestionList questions={co12.questions} answers={answers} onAnswer={onAnswer} />
                {requirementText && <p className="co-line strong">Exigence : <b>{requirementText}</b></p>}
                {exactlyEight && <p className="co-line">Plancher bas à 8 m pile : le site retient la ligne « moins de 8 m », car la ligne suivante ne commence qu’au-delà de 8 m (8 m &lt; plancher bas ≤ 28 m). À confirmer avec ton tuteur.</p>}
                {stackedTiers?.stacked !== undefined && occupation === "part" && (
                  <p className="co-line">Tiers superposé repris de la partie 03 : <b>{stackedTiers.stacked === "yes" ? `oui${stackedTiers.floorHours ? `, plancher d’isolement CF ${stackedTiers.floorHours} h (CO 9)` : ""}` : "non"}</b></p>
                )}
              </>
            )}
          </Card>

          <Card id="co-13" step="CO 13" kicker="Éléments particuliers" title="Cas particuliers de certains éléments">
            {co13.questions.length ? (
              <>
                <QuestionList questions={co13.questions} answers={answers} onAnswer={onAnswer} />
                {roofNote && <p className="co-line strong">{roofNote}</p>}
              </>
            ) : (
              <p className="co-line">Répondez d’abord aux questions du CO 12.</p>
            )}
          </Card>

          <Card id="co-14" step="CO 14" kicker="Arrêté du 24 septembre 2009" title="Dispense : bâtiments en rez-de-chaussée">
            {co14Eligible && <QuestionList questions={co14.questions} answers={answers} onAnswer={onAnswer} />}
            {statusLine(co14Dispense, "CO 14", co14Eligible, "Non applicable : la dispense du CO 14 vise uniquement les bâtiments en rez-de-chaussée, sans étage.")}
          </Card>

          <Card id="co-15" step="CO 15" kicker="Trois niveaux au plus" title="Dispense : bâtiments à 3 niveaux au plus">
            {co15Eligible && (
              <>
                <p className="co-line">Conditions vérifiées automatiquement : plancher bas du dernier niveau à moins de 8 m, 3ᵉ ou 4ᵉ catégorie, tout le bâtiment, {levels} niveau{(levels ?? 0) > 1 ? "x" : ""}.</p>
                <QuestionList questions={co15.questions} answers={answers} onAnswer={onAnswer} />
                <p className="co-line">Les escaliers n’ont pas besoin d’être protégés (atténuation du CO 52 § 3 a) si la distribution intérieure respecte le CO 24 § 1.</p>
                <p className="co-line">En pratique, toutes ces conditions sont très rarement réunies en même temps (notamment les matériaux incombustibles) : la dispense du CO 15 s’obtient rarement.</p>
              </>
            )}
            {statusLine(co15Dispense, "CO 15", co15Eligible,
              co15Reasons.length
                ? `Non applicable : ${co15Reasons.join(", ")}.`
                : "Répondez d’abord aux questions du CO 12 (occupation, étages, sous-sols, hauteur).")}
          </Card>
        </div>

        <SummaryAside
          kicker="CO 11 à CO 15 · Synthèse"
          active={!notApplicable}
          questions={all}
          answers={answers}
          anchorOf={(section) => STRUCT_ARTICLES.find((article) => article.id === section)?.anchor ?? "co-11"}
          rows={[
            ["Catégorie", category ? (category === 1 ? "1ʳᵉ" : `${category}ᵉ`) : "—"],
            ["Occupation", occupation === "whole" ? "Tout le bâtiment" : occupation === "part" ? "Partielle" : "—"],
            ["Structure", structureHours === undefined ? "—" : structureHours === 0 ? `Dispensée (${dispensedBy})` : `SF ${hoursLabel(structureHours)}`],
            ["Planchers", baseHours === undefined ? "—" : dispensedBy === "CO 15" ? "Dispensés (CO 15)" : `CF ${hoursLabel(baseHours)}`],
          ]}
        />
      </div>
    </section>
  );
}
