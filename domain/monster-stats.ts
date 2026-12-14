import { richTextToPlainText } from "./rich-text-plain.ts";

// Structured monster numbers, stored beside the rich-text stat block so later
// features (dice rolling, encounter difficulty) never parse prose at runtime.
// Ability scores are edited directly; everything in MonsterCombatStats is
// derived from the stat block's text when a definition is stored.

export const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;
export type Ability = (typeof ABILITIES)[number];
export type AbilityScores = Record<Ability, number>;

const abilityNames: Record<Ability, string> = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
};

export type DamageRoll = {
  /** Dice expression without spaces, e.g. "2d6+3", or a flat number "1". */
  dice: string;
  /** The printed average, which a DM may use instead of rolling. */
  average: number;
  /** Lower-case damage type, e.g. "slashing". */
  type: string;
};

export type MonsterAction = {
  name: string;
  /** Stat block section: "Actions", "Bonus Actions", "Reactions", … */
  section: string;
  attack: {
    kind: "melee" | "ranged" | "melee-or-ranged";
    toHit: number;
    /** Reach in feet, for melee attacks. */
    reach: number | null;
    /** Normal/long range in feet, e.g. "80/320". */
    range: string | null;
  } | null;
  save: { ability: Ability; dc: number } | null;
  damage: DamageRoll[];
  /** Recharge roll, e.g. "5–6", when the action must recharge. */
  recharge: string | null;
};

export type MonsterCombatStats = {
  /** Bumped (with a backfill migration) whenever derivation changes. */
  version: 1;
  challenge: { rating: string; value: number; xp: number } | null;
  proficiencyBonus: number | null;
  /** Save bonus for every ability that is known: listed saves, else the modifier. */
  savingThrows: Partial<Record<Ability, number>>;
  /** Skill bonuses as listed, keyed by lower-case skill name. */
  skills: Record<string, number>;
  initiative: number | null;
  /** Hit dice expression without spaces, e.g. "5d8+10". */
  hitDice: string | null;
  passivePerception: number | null;
  /** Only actions and traits with an attack roll, a save DC or damage. */
  actions: MonsterAction[];
};

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function formatModifier(value: number): string {
  return `${value >= 0 ? "+" : ""}${value}`;
}

// Legacy free text such as "STR 18  DEX 12 …". Returns null unless all six are present.
export function parseAbilityScores(stats: string): AbilityScores | null {
  const text = richTextToPlainText(stats);
  const values = new Map(
    [...text.matchAll(/\b(STR|DEX|CON|INT|WIS|CHA)\s*[:=]?\s*(-?\d+)\b/gi)].map(
      (match) => [match[1].toLowerCase() as Ability, Number(match[2])],
    ),
  );
  if (!ABILITIES.every((name) => values.has(name))) return null;
  return Object.fromEntries(
    ABILITIES.map((name) => [name, values.get(name)!]),
  ) as AbilityScores;
}

/** True when the text holds the six scores and nothing else worth keeping. */
export function isOnlyAbilityScores(stats: string): boolean {
  if (!parseAbilityScores(stats)) return false;
  return !richTextToPlainText(stats)
    .replace(/\b(STR|DEX|CON|INT|WIS|CHA)\s*[:=]?\s*\(?-?\d+\)?/gi, "")
    .replace(/\([+\-−]?\d+\)/g, "")
    .replace(/[\s,;|·]/g, "");
}

const xpByChallenge: Record<string, number> = {
  "0": 10,
  "1/8": 25,
  "1/4": 50,
  "1/2": 100,
  "1": 200,
  "2": 450,
  "3": 700,
  "4": 1100,
  "5": 1800,
  "6": 2300,
  "7": 2900,
  "8": 3900,
  "9": 5000,
  "10": 5900,
  "11": 7200,
  "12": 8400,
  "13": 10000,
  "14": 11500,
  "15": 13000,
  "16": 15000,
  "17": 18000,
  "18": 20000,
  "19": 22000,
  "20": 25000,
  "21": 33000,
  "22": 41000,
  "23": 50000,
  "24": 62000,
  "25": 75000,
  "26": 90000,
  "27": 105000,
  "28": 120000,
  "29": 135000,
  "30": 155000,
};
const decimalChallenge: Record<string, string> = {
  "0.125": "1/8",
  ".125": "1/8",
  "0.25": "1/4",
  ".25": "1/4",
  "0.5": "1/2",
  ".5": "1/2",
};

export function parseChallenge(
  value: string,
): { rating: string; value: number; xp: number } | null {
  const match = value.match(/^\s*(?:CR\s*)?(\d+\/\d+|\d*\.\d+|\d+)/i);
  if (!match) return null;
  const rating = decimalChallenge[match[1]] ?? String(match[1]);
  const normalized = /^\d+$/.test(rating) ? String(Number(rating)) : rating;
  const xp = xpByChallenge[normalized];
  if (xp === undefined) return null;
  const [numerator, denominator] = normalized.split("/").map(Number);
  return {
    rating: normalized,
    value: denominator ? numerator / denominator : numerator,
    xp,
  };
}

export function proficiencyForChallenge(value: number): number {
  return Math.max(2, Math.floor((Math.max(value, 1) - 1) / 4) + 2);
}

function signed(text: string): number {
  return Number(text.replace(/[−–]/g, "-").replace(/\s+/g, ""));
}

function normalizeDice(text: string): string {
  return text.replace(/[−–]/g, "-").replace(/\s+/g, "");
}

const sectionTitles =
  /^(Creature details|Traits|Actions|Bonus Actions|Reactions|Legendary Actions|Mythic Actions|Lair Actions)\s*$/i;

/*
 * Labelled lines (skills, saving throws, initiative…) are short in any real
 * stat block. Their value is clipped before the scanning patterns below run,
 * which would otherwise take quadratic time on a huge pasted line and stall
 * the server, which derives these numbers on every save and Combat load.
 */
const LABELLED_LIMIT = 1000;

function labelled(lines: string[], label: RegExp): string | undefined {
  for (const line of lines) {
    const match = line.match(label);
    if (match)
      return line
        .slice(match[0].length, match[0].length + LABELLED_LIMIT)
        .trim();
  }
  return undefined;
}

// `(?<!\d)` starts a number at its first digit only: without it a long run
// of digits is rescanned from every position (quadratic time).
const damagePattern =
  /(?<!\d)(\d+)\s*\(\s*(\d+d\d+(?:\s*[+−–-]\s*\d+)?)\s*\)\s*([a-z]+)\s+damage/gi;
const flatDamagePattern =
  /(?:Hit|Failure|Hit or Miss):\s*(\d+)\s+([a-z]+)\s+damage/gi;

function parseAction(line: string, section: string): MonsterAction | null {
  const separator = line.indexOf(" — ");
  let name = "";
  let body = line;
  if (separator > 0) {
    name = line.slice(0, separator);
    body = line.slice(separator + 3);
  } else {
    const match = line.match(/^([^.:]{1,80})[.:]\s+/);
    if (match) {
      name = match[1];
      body = line.slice(match[0].length);
    }
  }
  const recharge = name.match(/\s*\(Recharge ([^)]+)\)/i);
  if (recharge) name = name.replace(recharge[0], "");
  const attackMatch = body.match(
    /\b(Melee or Ranged|Melee|Ranged)\s+(?:Weapon\s+|Spell\s+)?Attack(?:\s+Roll)?:\s*([+−–-]?\s*\d+)/i,
  );
  const attack = attackMatch
    ? {
        kind: (attackMatch[1].toLowerCase() === "melee or ranged"
          ? "melee-or-ranged"
          : attackMatch[1].toLowerCase()) as
          "melee" | "ranged" | "melee-or-ranged",
        toHit: signed(attackMatch[2]),
        reach: Number(body.match(/\breach (\d+) ft/i)?.[1]) || null,
        range: body.match(/\brange (\d+(?:\/\d+)?) ft/i)?.[1] ?? null,
      }
    : null;
  const abilityPattern =
    "(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)";
  const dcFirst = body.match(
    new RegExp(`\\bDC (\\d+) ${abilityPattern}\\b`, "i"),
  );
  const abilityFirst = body.match(
    new RegExp(`\\b${abilityPattern} Saving Throw:\\s*DC (\\d+)`, "i"),
  );
  const saveParts = dcFirst
    ? { dc: dcFirst[1], ability: dcFirst[2] }
    : abilityFirst
      ? { dc: abilityFirst[2], ability: abilityFirst[1] }
      : null;
  const save = saveParts
    ? {
        ability: ABILITIES.find(
          (key) =>
            abilityNames[key].toLowerCase() === saveParts.ability.toLowerCase(),
        )!,
        dc: Number(saveParts.dc),
      }
    : null;
  const damage: DamageRoll[] = [
    ...[...body.matchAll(damagePattern)].map((match) => ({
      dice: normalizeDice(match[2]),
      average: Number(match[1]),
      type: match[3].toLowerCase(),
    })),
    ...[...body.matchAll(flatDamagePattern)].map((match) => ({
      dice: match[1],
      average: Number(match[1]),
      type: match[2].toLowerCase(),
    })),
  ];
  if (!attack && !save && !damage.length) return null;
  return {
    name: name.trim(),
    section,
    attack,
    save,
    damage,
    recharge: recharge?.[1].trim() ?? null,
  };
}

export function deriveCombatStats(input: {
  challengeRating: string;
  abilityScores: AbilityScores | null;
  stats: string;
  abilities: string;
}): MonsterCombatStats {
  const lines = [input.stats, input.abilities]
    .map(richTextToPlainText)
    .join("\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  let section = "Traits and Actions";
  const actions: MonsterAction[] = [];
  for (const line of lines) {
    const title = line.match(sectionTitles);
    if (title) {
      section = title[1];
      continue;
    }
    if (section.toLowerCase() === "creature details") continue;
    const action = parseAction(line, section);
    if (action) actions.push(action);
  }

  let challenge = parseChallenge(input.challengeRating);
  if (challenge?.rating === "0" && !actions.some((a) => a.damage.length))
    challenge = { ...challenge, xp: 0 };

  const proficiencyText = labelled(lines, /^Proficiency bonus\s*:/i);
  const proficiencyBonus =
    proficiencyText && /^[+−–-]?\d+/.test(proficiencyText)
      ? signed(proficiencyText.match(/^[+−–-]?\d+/)![0])
      : challenge
        ? proficiencyForChallenge(challenge.value)
        : null;

  const savingThrows: Partial<Record<Ability, number>> = {};
  if (input.abilityScores)
    for (const ability of ABILITIES)
      savingThrows[ability] = abilityModifier(input.abilityScores[ability]);
  const saveText = labelled(lines, /^Saving throws\s*:/i) ?? "";
  for (const match of saveText.matchAll(
    /\b(str|dex|con|int|wis|cha)[a-z]*\s*:?\s*([+−–-]\s*\d+)/gi,
  ))
    savingThrows[match[1].toLowerCase() as Ability] = signed(match[2]);

  const skills: Record<string, number> = {};
  const skillText = labelled(lines, /^Skills\s*:/i) ?? "";
  for (const match of skillText.matchAll(
    /([a-z][a-z ]*?)\s*:?\s*([+−–-]\s*\d+)/gi,
  ))
    skills[match[1].trim().toLowerCase()] = signed(match[2]);

  const initiativeText = labelled(lines, /^Initiative\s*:/i);
  const initiative = initiativeText?.match(/^[+−–-]?\s*\d+/)
    ? signed(initiativeText.match(/^[+−–-]?\s*\d+/)![0])
    : input.abilityScores
      ? abilityModifier(input.abilityScores.dex)
      : null;

  const hitDiceText = labelled(lines, /^Hit point formula\s*:/i);
  const hitDice = hitDiceText?.match(/^\d+d\d+(?:\s*[+−–-]\s*\d+)?/)
    ? normalizeDice(hitDiceText.match(/^\d+d\d+(?:\s*[+−–-]\s*\d+)?/)![0])
    : null;
  const passiveText = labelled(lines, /^Passive Perception\s*:/i);
  const passivePerception = passiveText?.match(/^\d+/)
    ? Number(passiveText.match(/^\d+/)![0])
    : input.abilityScores
      ? 10 + (skills.perception ?? abilityModifier(input.abilityScores.wis))
      : null;

  return {
    version: 1,
    challenge,
    proficiencyBonus,
    savingThrows,
    skills,
    initiative,
    hitDice,
    passivePerception,
    actions,
  };
}
