/**
 * Resolve 5etools `_copy` monsters ("this creature is that creature with
 * these changes") into complete records, so imports from the local copy get a
 * full stat block. Covers the `_mod` modes the bestiary uses for stat blocks:
 * replaceTxt, replaceArr, appendArr, prependArr, insertArr, removeArr,
 * appendIfNotExistsArr, remove and setProp. Rare spell-list modes
 * (addSpells, replaceSpells, removeSpells) and addSkills are left out; the
 * base creature's values are kept for those.
 */
type Json = unknown;
type Record_ = Record<string, Json>;
export type MonsterLookup = (
  name: string,
  source: string,
) => Promise<Record_ | null>;

const MAX_DEPTH = 5;
// Book-specific metadata that belongs to the base creature, not the copy.
const NOT_INHERITED = [
  "page",
  "srd",
  "srd52",
  "basicRules",
  "basicRules2024",
  "reprintedAs",
  "otherSources",
  "additionalSources",
  "referenceSources",
  "hasToken",
  "token",
  "tokenUrl",
  "tokenHref",
  "tokenCredit",
  "hasFluff",
  "hasFluffImages",
  "soundClip",
  "_versions",
  "isReprinted",
  "_isCopy",
];

const isObject = (value: Json): value is Record_ =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asArray = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];
const clone = <T>(value: T): T => structuredClone(value);
const nameOf = (item: Json) =>
  typeof item === "string" ? item : isObject(item) ? item.name : undefined;

function replaceOutsideTags(text: string, pattern: RegExp, by: string) {
  // Leave {@tag ...} references intact, as 5etools does.
  return text
    .split(/(\{@[^}]*\})/)
    .map((part) => (part.startsWith("{@") ? part : part.replace(pattern, by)))
    .join("");
}

function replaceText(value: Json, pattern: RegExp, by: string): Json {
  if (typeof value === "string") return replaceOutsideTags(value, pattern, by);
  if (Array.isArray(value))
    return value.map((item) => replaceText(item, pattern, by));
  if (!isObject(value)) return value;
  const next: Record_ = { ...value };
  for (const key of ["entries", "headerEntries", "items", "footerEntries"])
    if (key in next) next[key] = replaceText(next[key], pattern, by);
  for (const key of ["will", "daily", "spells", "rest", "weekly"])
    if (key in next) next[key] = replaceText(next[key], pattern, by);
  for (const key of Object.keys(next))
    if (/^\d+e?$/.test(key)) next[key] = replaceText(next[key], pattern, by);
  return next;
}

function matches(item: Json, target: Json): boolean {
  if (typeof target === "string") return nameOf(item) === target;
  if (isObject(target) && typeof target.regex === "string")
    try {
      return new RegExp(target.regex, String(target.flags ?? "")).test(
        String(nameOf(item) ?? ""),
      );
    } catch {
      return false;
    }
  return JSON.stringify(item) === JSON.stringify(target);
}

function setPath(target: Record_, path: string, value: Json) {
  const parts = path.split(".");
  let cursor: Record_ = target;
  for (const part of parts.slice(0, -1)) {
    if (part === "__proto__" || part === "constructor") return;
    if (!isObject(cursor[part])) cursor[part] = {};
    cursor = cursor[part] as Record_;
  }
  const last = parts.at(-1)!;
  if (last === "__proto__" || last === "constructor") return;
  if (value === null || value === undefined) delete cursor[last];
  else cursor[last] = clone(value);
}

function applyArrayMod(current: Json, mod: Record_): Json[] | undefined {
  const list = Array.isArray(current) ? [...current] : [];
  const items = asArray(mod.items as Json).map(clone);
  switch (mod.mode) {
    case "appendArr":
      return [...list, ...items];
    case "prependArr":
      return [...items, ...list];
    case "insertArr": {
      const index = Math.max(0, Math.min(Number(mod.index) || 0, list.length));
      list.splice(index, 0, ...items);
      return list;
    }
    case "appendIfNotExistsArr":
      return [
        ...list,
        ...items.filter(
          (item) =>
            !list.some(
              (entry) => JSON.stringify(entry) === JSON.stringify(item),
            ),
        ),
      ];
    case "replaceArr": {
      const index =
        isObject(mod.replace) && "index" in mod.replace
          ? Number(mod.replace.index)
          : list.findIndex((item) => matches(item, mod.replace));
      if (index < 0 || index >= list.length) return list;
      list.splice(index, 1, ...items);
      return list;
    }
    case "removeArr": {
      const names = asArray(mod.names as Json);
      const removed = asArray(mod.items as Json);
      return list.filter(
        (item) =>
          !names.some((name) => matches(item, name)) &&
          !removed.some((entry) => matches(item, entry)),
      );
    }
    default:
      return undefined;
  }
}

function applyMods(record: Record_, mods: Record_) {
  for (const [prop, value] of Object.entries(mods)) {
    for (const mod of asArray(value)) {
      if (mod === "remove") {
        delete record[prop];
        continue;
      }
      if (!isObject(mod)) continue;
      if (mod.mode === "replaceTxt") {
        if (typeof mod.replace !== "string") continue;
        let pattern: RegExp;
        try {
          const flags = String(mod.flags ?? "").replace(/[^imsu]/g, "");
          pattern = new RegExp(mod.replace, `g${flags}`);
        } catch {
          continue;
        }
        const by = String(mod.with ?? "");
        const props =
          prop === "*"
            ? Object.keys(record).filter(
                (key) => Array.isArray(record[key]) && !key.startsWith("_"),
              )
            : [prop];
        for (const key of props)
          if (Array.isArray(record[key]))
            record[key] = replaceText(record[key], pattern, by);
        continue;
      }
      if (mod.mode === "setProp" && typeof mod.prop === "string") {
        setPath(record, mod.prop, mod.value);
        continue;
      }
      if (prop === "*" || prop === "_") continue;
      const next = applyArrayMod(record[prop], mod);
      if (next) record[prop] = next;
    }
  }
}

/** A complete record for `monster`, or the record unchanged when it is not a copy. */
export async function resolveCopy(
  monster: Json,
  lookup: MonsterLookup,
  depth = 0,
): Promise<Json> {
  if (!isObject(monster) || !isObject(monster._copy)) return monster;
  const copy = monster._copy;
  if (
    depth >= MAX_DEPTH ||
    typeof copy.name !== "string" ||
    typeof copy.source !== "string"
  )
    return monster;
  const found = await lookup(copy.name, copy.source);
  if (!found) return monster;
  const base = await resolveCopy(found, lookup, depth + 1);
  if (!isObject(base) || isObject(base._copy)) return monster;
  const preserve = isObject(copy._preserve) ? copy._preserve : {};
  const record: Record_ = clone(base);
  for (const key of NOT_INHERITED) if (!preserve[key]) delete record[key];
  for (const [key, value] of Object.entries(monster))
    if (key !== "_copy") record[key] = clone(value);
  if (isObject(copy._mod)) applyMods(record, copy._mod);
  return record;
}
