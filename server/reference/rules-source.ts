import { stat } from "node:fs/promises";
import path from "node:path";
import { readFileWithin } from "../support/bounded-file.ts";
import { fiveEToolsRoot } from "../bestiary/fiveetools-source.ts";
import { resolveCopy } from "../bestiary/fiveetools-copy.ts";
import {
  ITEM_RARITIES,
  REFERENCE_KINDS,
  SPELL_SCHOOLS,
  entriesToBlocks,
  fuzzyScore,
  normalizeSearch,
  parseInline,
  plainReferenceText,
  spellLevelLabel,
  type Block,
  type EditionFilter,
  type Inline,
  type ReferenceDetail,
  type ReferenceFacets,
  type ReferenceKind,
  type ReferenceProperty,
  type ReferenceSummary,
} from "../../domain/rules-reference.ts";

/**
 * Read-only rules lookup over the local 5etools copy that the Bestiary import
 * already uses (`DM_COMMAND_TABLE_5ETOOLS_PATH`, `/opt/5etools-src` by
 * default): spells (`data/spells/`), items (`items.json`, `items-base.json`,
 * `magicvariants.json`) and conditions (`conditionsdiseases.json`). The files
 * are indexed in memory on first use and again whenever they change, so
 * **Update 5etools** in Administration refreshes the lookup with no import
 * step. Nothing is written to the database.
 */
const FILE_LIMIT = 32 * 1024 * 1024;
const SMALL_FILE_LIMIT = 4 * 1024 * 1024;
const SPELL_FILE = /^spells-[a-z0-9-]{1,40}\.json$/i;
export const SEARCH_LIMIT = 100;
/** Changes to the files are noticed within this many milliseconds. */
const STAMP_INTERVAL_MS = 5000;

type Json = unknown;
type Entry = Record<string, Json>;
const isEntry = (value: Json): value is Entry =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asList = (value: Json): Json[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value];
const text = (value: Json) =>
  typeof value === "string" ? plainReferenceText(value) : "";

type Indexed = {
  summary: ReferenceSummary;
  record: Entry;
  key: string;
  search: string;
  /** Has a newer printing (2014 entry reprinted in a 2024 book). */
  superseded: boolean;
  /** Is the newer printing of another entry. */
  reprint: boolean;
};

type Index = {
  root: string;
  stamp: number;
  entries: Indexed[];
  byKey: Map<string, Indexed>;
  byName: Map<string, Indexed[]>;
  facets: ReferenceFacets;
  itemTypes: Map<string, string>;
  itemProperties: Map<string, string>;
};

const NEW_BOOKS = new Set(["XPHB", "XDMG", "XMM"]);

export function referenceKey(
  kind: ReferenceKind,
  name: string,
  source: string,
) {
  return `${kind}:${normalizeSearch(name)}|${source.trim().toLowerCase()}`;
}
const nameKey = (kind: ReferenceKind, name: string) =>
  `${kind}:${normalizeSearch(name)}`;

async function readJson(file: string, limit = FILE_LIMIT): Promise<Entry> {
  const parsed = JSON.parse(
    (await readFileWithin(file, limit, "catalogue file")).toString("utf8"),
  ) as Json;
  if (!isEntry(parsed)) throw new Error(`${file} is not a JSON object.`);
  return parsed;
}

async function readOptional(file: string, limit?: number): Promise<Entry> {
  try {
    return await readJson(file, limit);
  } catch {
    return {}; // One unreadable file must not hide the others.
  }
}

const dataFile = (root: string, ...parts: string[]) =>
  path.join(/* turbopackIgnore: true */ root, "data", ...parts);

const STAMPED = [
  ["spells"],
  ["spells", "index.json"],
  ["spells", "sources.json"],
  ["items.json"],
  ["items-base.json"],
  ["magicvariants.json"],
  ["conditionsdiseases.json"],
];

async function readStamp(root: string): Promise<number | null> {
  const stamps = await Promise.all(
    STAMPED.map((parts) =>
      stat(dataFile(root, ...parts)).then(
        (info) => info.mtimeMs,
        () => 0,
      ),
    ),
  );
  // Without a spell index or item list there is nothing to look up.
  if (!stamps[1] && !stamps[3]) return null;
  return Math.max(...stamps);
}

// ---------------------------------------------------------------- spells

function spellTime(record: Entry): string {
  return asList(record.time)
    .filter(isEntry)
    .map((time) => {
      const unit = String(time.unit ?? "");
      const number = Number(time.number ?? 1);
      const label =
        unit === "bonus" ? "bonus action" : number === 1 ? unit : `${unit}s`;
      return `${number} ${label}${time.condition ? `, ${text(time.condition)}` : ""}`;
    })
    .join(" or ");
}

function spellRange(record: Entry): string {
  const range = isEntry(record.range) ? record.range : {};
  const distance = isEntry(range.distance) ? range.distance : {};
  const amount = distance.amount;
  const unit = String(distance.type ?? "");
  const measured =
    unit === "feet" || unit === "miles"
      ? `${amount} ${amount === 1 ? unit.replace("feet", "foot").replace("miles", "mile") : unit}`
      : unit;
  switch (range.type) {
    case "point":
      return (
        {
          self: "Self",
          touch: "Touch",
          sight: "Sight",
          unlimited: "Unlimited",
        }[unit] ?? measured
      );
    case "special":
      return "Special";
    case undefined:
      return "";
    default: {
      const size = `${amount}-${unit === "miles" ? "mile" : "foot"}`;
      return `Self (${size} ${String(range.type)})`;
    }
  }
}

function spellComponents(record: Entry): string {
  const components = isEntry(record.components) ? record.components : {};
  const parts: string[] = [];
  if (components.v) parts.push("V");
  if (components.s) parts.push("S");
  if (components.m) {
    const material = isEntry(components.m)
      ? text(components.m.text)
      : typeof components.m === "string"
        ? text(components.m)
        : "";
    parts.push(material ? `M (${material})` : "M");
  }
  if (components.r) parts.push("R");
  return parts.join(", ");
}

function spellDuration(record: Entry): string {
  return asList(record.duration)
    .filter(isEntry)
    .map((duration) => {
      switch (duration.type) {
        case "instant":
          return "Instantaneous";
        case "permanent": {
          const ends = asList(duration.ends).map(String);
          return ends.length
            ? `Until ${ends.map((end) => (end === "dispel" ? "dispelled" : end === "trigger" ? "triggered" : end)).join(" or ")}`
            : "Permanent";
        }
        case "special":
          return "Special";
        case "timed": {
          const time = isEntry(duration.duration) ? duration.duration : {};
          const amount = Number(time.amount ?? 1);
          const unit = String(time.type ?? "");
          const span = `${amount} ${amount === 1 ? unit : `${unit}s`}`;
          return duration.concentration
            ? `Concentration, up to ${span}`
            : `${time.upTo ? "Up to " : ""}${span}`;
        }
        default:
          return "";
      }
    })
    .filter(Boolean)
    .join(" or ");
}

function spellSummary(record: Entry, classes: string[]): ReferenceSummary {
  const level = Number(record.level ?? 0);
  const school = SPELL_SCHOOLS[String(record.school ?? "")] ?? "";
  const ritual = isEntry(record.meta) && record.meta.ritual === true;
  const concentration = asList(record.duration).some(
    (duration) => isEntry(duration) && duration.concentration === true,
  );
  const tags = [ritual && "ritual", concentration && "concentration"].filter(
    Boolean,
  );
  return {
    kind: "spell",
    name: String(record.name),
    source: String(record.source),
    edition: null,
    meta: `${level === 0 ? `${school} cantrip` : `${spellLevelLabel(level)} ${school}`}${tags.length ? ` (${tags.join(", ")})` : ""}`,
    level,
    school: String(record.school ?? ""),
    classes,
    ritual,
    concentration,
  };
}

function spellClasses(sources: Entry): Map<string, string[]> {
  const classes = new Map<string, Set<string>>();
  for (const [source, spells] of Object.entries(sources)) {
    if (!isEntry(spells)) continue;
    for (const [name, value] of Object.entries(spells)) {
      if (!isEntry(value)) continue;
      const key = referenceKey("spell", name, source);
      for (const entry of [
        ...asList(value.class),
        ...asList(value.classVariant),
      ]) {
        // Classes from third-party conversions carry definedInSource.
        if (!isEntry(entry) || typeof entry.name !== "string") continue;
        if (entry.definedInSource) continue;
        const set = classes.get(key) ?? new Set<string>();
        set.add(entry.name);
        classes.set(key, set);
      }
    }
  }
  return new Map(
    [...classes].map(([key, set]) => [key, [...set].sort()] as const),
  );
}

// ----------------------------------------------------------------- items

const DAMAGE_TYPES: Record<string, string> = {
  A: "acid",
  B: "bludgeoning",
  C: "cold",
  F: "fire",
  O: "force",
  L: "lightning",
  N: "necrotic",
  P: "piercing",
  I: "poison",
  Y: "psychic",
  R: "radiant",
  S: "slashing",
  T: "thunder",
};

const PROPERTY_NAMES: Record<string, string> = {
  "2H": "two-handed",
  A: "ammunition",
  AF: "ammunition (futuristic)",
  BF: "burst fire",
  F: "finesse",
  H: "heavy",
  L: "light",
  LD: "loading",
  R: "reach",
  RLD: "reload",
  S: "special",
  T: "thrown",
  V: "versatile",
};

const code = (value: Json) => String(value ?? "").split("|")[0];

function itemType(record: Entry, types: Map<string, string>): string {
  if (record.wondrous) return "Wondrous item";
  if (record.staff) return "Staff";
  const type = code(record.type);
  if (type && types.has(type)) return types.get(type)!;
  if (record.weapon || record.weaponCategory) return "Weapon";
  if (record.armor) return "Armor";
  if (record.poison) return "Poison";
  if (record.tattoo) return "Tattoo";
  return "Other";
}

function attunement(record: Entry): string {
  if (record.reqAttune === true) return "requires attunement";
  if (typeof record.reqAttune === "string")
    return `requires attunement ${text(record.reqAttune)}`;
  return "";
}

function itemSummary(
  record: Entry,
  types: Map<string, string>,
): ReferenceSummary {
  const type = itemType(record, types);
  const rarity = String(record.rarity ?? "none");
  const attune = attunement(record);
  const shown = ["none", "unknown"].includes(rarity) ? "" : rarity;
  return {
    kind: "item",
    name: String(record.name),
    source: String(record.source),
    edition: null,
    meta: `${type}${shown ? `, ${shown}` : ""}${attune ? ` (${attune})` : ""}`,
    rarity,
    type,
    attunement: !!attune,
  };
}

/** A generic variant ("+1 Weapon") as an item of its own. */
function variantRecord(variant: Entry): Entry | null {
  const inherits = isEntry(variant.inherits) ? variant.inherits : null;
  if (!inherits || typeof variant.name !== "string") return null;
  const substitute = (value: Json): Json => {
    if (typeof value === "string")
      return value.replace(/\{=(\w+)(?:\/[^}]*)?\}/g, (_, key: string) =>
        String(inherits[key] ?? ""),
      );
    if (Array.isArray(value)) return value.map(substitute);
    if (isEntry(value))
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, substitute(item)]),
      );
    return value;
  };
  return {
    ...inherits,
    name: variant.name,
    source: inherits.source ?? "DMG",
    type: variant.type,
    entries: substitute(inherits.entries),
    _requires: variant.requires,
  };
}

function itemProperties(
  record: Entry,
  properties: Map<string, string>,
): ReferenceProperty[] {
  const result: ReferenceProperty[] = [];
  const add = (label: string, value: string | Inline[]) => {
    if (value.length)
      result.push({
        label,
        value: typeof value === "string" ? [value] : value,
      });
  };
  if (record.dmg1) {
    const type = DAMAGE_TYPES[String(record.dmgType ?? "")] ?? "";
    add(
      "Damage",
      `${record.dmg1} ${type}${record.dmg2 ? ` (versatile ${record.dmg2})` : ""}`.trim(),
    );
  }
  if (record.ac !== undefined)
    add(
      "Armor Class",
      `${record.ac}${["MA"].includes(code(record.type)) ? " + Dex modifier (max 2)" : code(record.type) === "LA" ? " + Dex modifier" : ""}`,
    );
  if (record.strength) add("Strength", `${record.strength}`);
  if (record.stealth) add("Stealth", "Disadvantage");
  const propertyList = asList(record.property)
    .map((value) => {
      const abbreviation = code(isEntry(value) ? value.uid : value);
      return properties.get(abbreviation) ?? PROPERTY_NAMES[abbreviation] ?? "";
    })
    .filter(Boolean);
  if (record.range) propertyList.push(`range ${record.range} ft.`);
  add("Properties", propertyList.join(", "));
  if (record.mastery)
    add(
      "Mastery",
      asList(record.mastery)
        .map((value) => code(isEntry(value) ? value.uid : value))
        .join(", "),
    );
  if (typeof record.weight === "number") add("Weight", `${record.weight} lb.`);
  if (typeof record.value === "number") {
    const value = record.value;
    add(
      "Value",
      value >= 100
        ? `${(value / 100).toLocaleString("en")} gp`
        : value >= 10
          ? `${value / 10} sp`
          : `${value} cp`,
    );
  }
  if (record.charges) add("Charges", String(record.charges));
  if (Array.isArray(record._requires)) {
    const applies = record._requires.filter(isEntry).map((requirement) =>
      Object.entries(requirement)
        .map(([key, value]) =>
          key === "type"
            ? code(value)
            : value === true
              ? key
              : `${key} ${code(value)}`,
        )
        .join(" "),
    );
    if (applies.length) add("Applies to", applies.join("; "));
  }
  return result;
}

// ------------------------------------------------------------ the index

function makeIndexed(summary: ReferenceSummary, record: Entry): Indexed {
  return {
    summary,
    record,
    key: referenceKey(summary.kind, summary.name, summary.source),
    search: normalizeSearch(summary.name),
    superseded: false,
    reprint: false,
  };
}

async function buildIndex(root: string, stamp: number): Promise<Index> {
  const entries: Indexed[] = [];

  // Spells
  const spellIndex = await readOptional(
    dataFile(root, "spells", "index.json"),
    SMALL_FILE_LIMIT,
  );
  const classes = spellClasses(
    await readOptional(dataFile(root, "spells", "sources.json")),
  );
  for (const file of new Set(Object.values(spellIndex))) {
    if (typeof file !== "string" || !SPELL_FILE.test(file)) continue;
    const content = await readOptional(dataFile(root, "spells", file));
    for (const record of asList(content.spell)) {
      if (
        !isEntry(record) ||
        typeof record.name !== "string" ||
        typeof record.source !== "string"
      )
        continue;
      const key = referenceKey("spell", record.name, record.source);
      entries.push(
        makeIndexed(spellSummary(record, classes.get(key) ?? []), record),
      );
    }
  }

  // Items
  const base = await readOptional(dataFile(root, "items-base.json"));
  const types = new Map<string, string>();
  for (const type of asList(base.itemType))
    if (isEntry(type) && typeof type.abbreviation === "string")
      types.set(type.abbreviation, text(type.name) || type.abbreviation);
  const properties = new Map<string, string>();
  for (const property of asList(base.itemProperty))
    if (isEntry(property) && typeof property.abbreviation === "string") {
      const name = text(property.name) || PROPERTY_NAMES[property.abbreviation];
      if (name) properties.set(property.abbreviation, name.toLowerCase());
    }
  const items = await readOptional(dataFile(root, "items.json"));
  const variants = await readOptional(dataFile(root, "magicvariants.json"));
  const rawItems = [
    ...asList(base.baseitem),
    ...asList(items.item),
    ...asList(items.itemGroup),
    ...asList(variants.magicvariant)
      .filter(isEntry)
      .map(variantRecord)
      .filter((value) => value !== null),
  ].filter(
    (record): record is Entry =>
      isEntry(record) &&
      typeof record.name === "string" &&
      typeof record.source === "string",
  );
  const rawByKey = new Map<string, Entry>();
  for (const record of rawItems) {
    const key = referenceKey(
      "item",
      String(record.name),
      String(record.source),
    );
    if (!rawByKey.has(key)) rawByKey.set(key, record);
  }
  const lookup = async (name: string, source: string) =>
    rawByKey.get(referenceKey("item", name, source)) ?? null;
  for (const raw of rawItems) {
    const record = (await resolveCopy(raw, lookup)) as Entry;
    entries.push(makeIndexed(itemSummary(record, types), record));
  }

  // Conditions and statuses (Concentration, Surprised, Bloodied)
  const conditions = await readOptional(
    dataFile(root, "conditionsdiseases.json"),
    SMALL_FILE_LIMIT,
  );
  for (const record of [
    ...asList(conditions.condition),
    ...asList(conditions.status),
  ]) {
    if (
      !isEntry(record) ||
      typeof record.name !== "string" ||
      typeof record.source !== "string"
    )
      continue;
    entries.push(
      makeIndexed(
        {
          kind: "condition",
          name: record.name,
          source: record.source,
          edition: null,
          meta: asList(conditions.status).includes(record)
            ? "Status"
            : "Condition",
        },
        record,
      ),
    );
  }

  const byKey = new Map<string, Indexed>();
  const unique: Indexed[] = [];
  for (const entry of entries)
    if (!byKey.has(entry.key)) {
      byKey.set(entry.key, entry);
      unique.push(entry);
    }
  // Reprints: a 2014 entry names its 2024 printing in `reprintedAs`.
  for (const entry of unique)
    for (const value of asList(entry.record.reprintedAs)) {
      const uid = isEntry(value) ? value.uid : value;
      if (typeof uid !== "string") continue;
      const [name, source] = uid.split("|");
      const target = byKey.get(
        referenceKey(entry.summary.kind, name, source ?? entry.summary.source),
      );
      if (!target || target === entry) continue;
      entry.superseded = true;
      target.reprint = true;
    }
  for (const entry of unique) {
    const edition = entry.record.edition;
    entry.summary.edition =
      entry.reprint || NEW_BOOKS.has(entry.summary.source) || edition === "one"
        ? "2024"
        : entry.superseded || edition === "classic"
          ? "2014"
          : null;
  }
  unique.sort((a, b) => a.search.localeCompare(b.search));
  const byName = new Map<string, Indexed[]>();
  for (const entry of unique) {
    const key = nameKey(entry.summary.kind, entry.summary.name);
    byName.set(key, [...(byName.get(key) ?? []), entry]);
  }

  const classNames = new Set<string>();
  const itemTypes = new Set<string>();
  for (const entry of unique) {
    for (const name of entry.summary.classes ?? []) classNames.add(name);
    if (entry.summary.type) itemTypes.add(entry.summary.type);
  }
  const usedSchools = new Set(
    unique.map((entry) => entry.summary.school).filter(Boolean),
  );
  const usedRarities = new Set(unique.map((entry) => entry.summary.rarity));
  return {
    root,
    stamp,
    entries: unique,
    byKey,
    byName,
    itemTypes: types,
    itemProperties: properties,
    facets: {
      classes: [...classNames].sort(),
      schools: Object.entries(SPELL_SCHOOLS)
        .filter(([code]) => usedSchools.has(code))
        .map(([code, name]) => ({ code, name })),
      itemTypes: [...itemTypes].sort(),
      rarities: ITEM_RARITIES.filter((rarity) => usedRarities.has(rarity)),
    },
  };
}

let index: Promise<Index> | null = null;
let indexKey: string | null = null;
let checked: { root: string; at: number; stamp: number | null } | null = null;

async function currentIndex(root = fiveEToolsRoot()): Promise<Index | null> {
  let stamp: number | null;
  const now = Date.now();
  if (checked && checked.root === root && now - checked.at < STAMP_INTERVAL_MS)
    stamp = checked.stamp;
  else {
    stamp = await readStamp(root);
    checked = { root, at: now, stamp };
  }
  if (stamp === null) return null;
  const key = `${root}\0${stamp}`;
  if (!index || indexKey !== key) {
    indexKey = key;
    const building = buildIndex(root, stamp);
    index = building;
    building.catch(() => {
      if (index === building) {
        index = null;
        indexKey = null;
      }
    });
  }
  return index.catch(() => null);
}

/** Forget the cached index (tests). */
export function resetRulesReference(): void {
  index = null;
  indexKey = null;
  checked = null;
}

function visible(entry: Indexed, edition: EditionFilter): boolean {
  if (edition === "2024") return !entry.superseded;
  if (edition === "2014") return !entry.reprint;
  return true;
}

export type ReferenceStatus = {
  available: boolean;
  spells: number;
  items: number;
  conditions: number;
  facets: ReferenceFacets;
};

const EMPTY_FACETS: ReferenceFacets = {
  classes: [],
  schools: [],
  itemTypes: [],
  rarities: [],
};

export async function rulesReferenceStatus(
  root?: string,
): Promise<ReferenceStatus> {
  const current = await currentIndex(root);
  if (!current)
    return {
      available: false,
      spells: 0,
      items: 0,
      conditions: 0,
      facets: EMPTY_FACETS,
    };
  const count = (kind: ReferenceKind) =>
    current.entries.filter((entry) => entry.summary.kind === kind).length;
  return {
    available: true,
    spells: count("spell"),
    items: count("item"),
    conditions: count("condition"),
    facets: current.facets,
  };
}

export type ReferenceQuery = {
  q?: string;
  kind?: ReferenceKind;
  edition?: EditionFilter;
  level?: number;
  school?: string;
  className?: string;
  rarity?: string;
  type?: string;
  limit?: number;
};

/**
 * Entries matching `q` (fuzzy, best first) and the filters. With no text and
 * no filter it returns nothing, so the drawer can show favourites instead.
 */
export async function searchRulesReference(
  query: ReferenceQuery,
  root?: string,
): Promise<{ available: boolean; results: ReferenceSummary[]; total: number }> {
  const current = await currentIndex(root);
  if (!current) return { available: false, results: [], total: 0 };
  const term = normalizeSearch((query.q ?? "").slice(0, 200));
  const filtered =
    query.level !== undefined ||
    !!query.school ||
    !!query.className ||
    !!query.rarity ||
    !!query.type;
  if (!term && !filtered) return { available: true, results: [], total: 0 };
  const kind = filtered
    ? (query.kind ??
      (query.rarity || query.type ? "item" : ("spell" as ReferenceKind)))
    : query.kind;
  const edition = query.edition ?? "2024";
  const scored: { entry: Indexed; score: number }[] = [];
  for (const entry of current.entries) {
    const summary = entry.summary;
    if (kind && summary.kind !== kind) continue;
    if (!visible(entry, edition)) continue;
    if (query.level !== undefined && summary.level !== query.level) continue;
    if (query.school && summary.school !== query.school) continue;
    if (query.className && !summary.classes?.includes(query.className))
      continue;
    if (query.rarity && summary.rarity !== query.rarity) continue;
    if (query.type && summary.type !== query.type) continue;
    const score = fuzzyScore(term, entry.search);
    if (score > 0) scored.push({ entry, score });
  }
  // Conditions first on a tie: they are the shortest lookups mid-combat.
  const order: Record<ReferenceKind, number> = {
    condition: 0,
    spell: 1,
    item: 2,
  };
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.entry.search.localeCompare(b.entry.search) ||
      order[a.entry.summary.kind] - order[b.entry.summary.kind],
  );
  const limit = Math.min(
    Math.max(query.limit ?? SEARCH_LIMIT, 1),
    SEARCH_LIMIT,
  );
  return {
    available: true,
    results: scored.slice(0, limit).map(({ entry }) => entry.summary),
    total: scored.length,
  };
}

function detail(entry: Indexed, current: Index): ReferenceDetail {
  const record = entry.record;
  const summary = entry.summary;
  const properties: ReferenceProperty[] = [];
  let blocks: Block[] = entriesToBlocks(record.entries);
  if (summary.kind === "spell") {
    for (const [label, value] of [
      ["Casting Time", spellTime(record)],
      ["Range", spellRange(record)],
      ["Components", spellComponents(record)],
      ["Duration", spellDuration(record)],
    ] as const)
      if (value) properties.push({ label, value: parseInline(value) });
    if (summary.classes?.length)
      properties.push({
        label: "Classes",
        value: [summary.classes.join(", ")],
      });
    const higher = entriesToBlocks(record.entriesHigherLevel);
    if (higher.length) blocks = [...blocks, ...higher];
  } else if (summary.kind === "item") {
    properties.push(...itemProperties(record, current.itemProperties));
    const extra = entriesToBlocks(record.additionalEntries);
    if (extra.length) blocks = [...blocks, ...extra];
  }
  return { ...summary, properties, blocks };
}

/**
 * One entry by kind and name. `source` picks an exact printing unless the
 * chosen `edition` replaces it with a reprint; without it, or when that
 * printing is not in the copy, the printing for `edition` wins.
 */
export async function findRulesReference(
  kind: ReferenceKind,
  name: string,
  source?: string,
  edition: EditionFilter = "2024",
  root?: string,
): Promise<ReferenceDetail | null> {
  const current = await currentIndex(root);
  if (!current || !REFERENCE_KINDS.includes(kind)) return null;
  const exact = source
    ? current.byKey.get(referenceKey(kind, name, source))
    : undefined;
  const candidates = current.byName.get(nameKey(kind, name)) ?? [];
  // A link to the other edition's printing ({@spell fireball|PHB} while
  // using the 2024 rules) shows the printing for the chosen edition.
  const found =
    exact && visible(exact, edition)
      ? exact
      : (candidates.find((entry) => visible(entry, edition)) ??
        exact ??
        candidates[0]);
  return found ? detail(found, current) : null;
}

/** Every condition and status for `edition`, for Combat's tooltips. */
export async function listConditionRules(
  edition: EditionFilter = "2024",
  root?: string,
): Promise<{ available: boolean; conditions: ReferenceDetail[] }> {
  const current = await currentIndex(root);
  if (!current) return { available: false, conditions: [] };
  return {
    available: true,
    conditions: current.entries
      .filter(
        (entry) =>
          entry.summary.kind === "condition" && visible(entry, edition),
      )
      .map((entry) => detail(entry, current)),
  };
}
