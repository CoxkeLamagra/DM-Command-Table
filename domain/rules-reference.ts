import { cleanCatalogueText } from "./fiveetools.ts";

/**
 * Spells, items and conditions from the local 5etools copy, as the rules
 * lookup shows them. The server turns 5etools records into these plain
 * structures (no HTML), so the browser renders them as React elements and
 * `{@spell …}`, `{@item …}` and `{@condition …}` tags become links.
 */
export type ReferenceKind = "spell" | "item" | "condition";
export type RulesEdition = "2014" | "2024";
export type EditionFilter = RulesEdition | "all";

export const REFERENCE_KINDS: ReferenceKind[] = ["spell", "item", "condition"];

export type ReferenceLink = {
  kind: ReferenceKind;
  name: string;
  source?: string;
};

export type Inline =
  string | { text: string; style?: "bold" | "italic"; link?: ReferenceLink };

export type Block =
  | { type: "p"; content: Inline[] }
  | { type: "section"; name: string; blocks: Block[] }
  | { type: "list"; items: Block[][] }
  | { type: "table"; caption?: string; head: Inline[][]; rows: Inline[][][] }
  | { type: "inset"; name?: string; blocks: Block[] };

export type ReferenceSummary = {
  kind: ReferenceKind;
  name: string;
  source: string;
  /** "2024" for the 2024 books and their reprints, "2014" for superseded entries. */
  edition: RulesEdition | null;
  /** One line under the name, e.g. "Level 3 Evocation" or "Wondrous item, rare". */
  meta: string;
  level?: number;
  school?: string;
  classes?: string[];
  ritual?: boolean;
  concentration?: boolean;
  rarity?: string;
  type?: string;
  attunement?: boolean;
};

export type ReferenceProperty = { label: string; value: Inline[] };

export type ReferenceDetail = ReferenceSummary & {
  properties: ReferenceProperty[];
  blocks: Block[];
};

export type ReferenceFacets = {
  classes: string[];
  schools: { code: string; name: string }[];
  itemTypes: string[];
  rarities: string[];
};

/** Whether the local copy has spells, items and conditions, and how many. */
export type ReferenceStatus = {
  available: boolean;
  spells: number;
  items: number;
  conditions: number;
  facets: ReferenceFacets;
};

export const SPELL_SCHOOLS: Record<string, string> = {
  A: "Abjuration",
  C: "Conjuration",
  D: "Divination",
  E: "Enchantment",
  V: "Evocation",
  I: "Illusion",
  N: "Necromancy",
  T: "Transmutation",
  P: "Psionic",
};

export const ITEM_RARITIES = [
  "none",
  "common",
  "uncommon",
  "rare",
  "very rare",
  "legendary",
  "artifact",
  "varies",
  "unknown",
  "unknown (magic)",
];

const DEFAULT_SOURCES: Record<ReferenceKind, string> = {
  spell: "PHB",
  item: "DMG",
  condition: "PHB",
};

const LINK_TAGS: Record<string, ReferenceKind> = {
  spell: "spell",
  item: "item",
  condition: "condition",
  status: "condition",
};

/** Tags the Bestiary importer already turns into stat block wording. */
const STAT_BLOCK_TAGS = new Set([
  "h",
  "hom",
  "recharge",
  "atk",
  "atkr",
  "actSave",
  "actSaveFail",
  "actSaveFailBy",
  "actSaveSuccess",
  "actSaveSuccessOrFail",
  "actTrigger",
  "actResponse",
]);

/** Tags whose first argument, not the third, is the text to show. */
const FIRST_ARGUMENT_TAGS = new Set([
  "book",
  "adventure",
  "filter",
  "link",
  "color",
  "highlight",
  "5etools",
  "footnote",
  "code",
  "u",
  "underline",
  "s",
  "strike",
  "sup",
  "sub",
  "kbd",
  "loader",
  "help",
  "area",
]);

/** Index of the `}` closing the tag that opens at `start` ("{@"), or -1. */
function closingBrace(text: string, start: number): number {
  let depth = 0;
  for (let index = start; index < text.length; index++) {
    if (text[index] === "{") depth++;
    else if (text[index] === "}" && --depth === 0) return index;
  }
  return -1;
}

/** Splits on `|` outside nested tags. */
function splitArguments(text: string): string[] {
  const parts: string[] = [];
  let depth = 0,
    current = "";
  for (const character of text) {
    if (character === "{") depth++;
    else if (character === "}") depth = Math.max(0, depth - 1);
    if (character === "|" && depth === 0) {
      parts.push(current);
      current = "";
    } else current += character;
  }
  parts.push(current);
  return parts;
}

export function inlineText(content: Inline[]): string {
  return content
    .map((part) => (typeof part === "string" ? part : part.text))
    .join("");
}

/** Plain text of a 5etools string with every tag resolved. */
export function plainReferenceText(text: string): string {
  return inlineText(parseInline(text));
}

function tagInline(tag: string, body: string): Inline {
  const args = splitArguments(body);
  const plain = (value: string | undefined) =>
    plainReferenceText(value ?? "").trim();
  const kind = LINK_TAGS[tag];
  if (kind) {
    const name = plain(args[0]);
    return {
      text: plain(args[2]) || name,
      link: {
        kind,
        name,
        source: plain(args[1]) || DEFAULT_SOURCES[kind],
      },
    };
  }
  switch (tag) {
    case "b":
    case "bold":
      return { text: plain(body), style: "bold" };
    case "i":
    case "italic":
    case "note":
      return { text: plain(body), style: "italic" };
    case "damage":
    case "dice":
    case "autodice":
      return plain(args[1]) || plain(args[0]).replace(/;/g, " or ");
    case "scaledamage":
    case "scaledice":
      return plain(args[3]) || plain(args[2]) || plain(args[0]);
    case "d20":
    case "hit": {
      const value = plain(args[0]);
      return plain(args[1]) || (/^\d/.test(value) ? `+${value}` : value);
    }
    case "dc":
      return plain(args[1]) || `DC ${plain(args[0])}`;
    case "chance":
      return plain(args[1]) || `${plain(args[0])} percent`;
    case "quickref":
      return plain(args[4]) || plain(args[0]);
  }
  if (STAT_BLOCK_TAGS.has(tag)) return cleanCatalogueText(`{@${tag} ${body}}`);
  if (FIRST_ARGUMENT_TAGS.has(tag)) return plain(args[0]);
  return plain(args[2]) || plain(args[0]);
}

/** A 5etools string as text runs and links. */
export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  const push = (part: Inline) => {
    if (typeof part === "string") {
      if (!part) return;
      const last = parts.at(-1);
      if (typeof last === "string") parts[parts.length - 1] = last + part;
      else parts.push(part);
    } else if (part.text) parts.push(part);
  };
  let index = 0;
  while (index < text.length) {
    const start = text.indexOf("{@", index);
    if (start < 0) {
      push(text.slice(index));
      break;
    }
    push(text.slice(index, start));
    const end = closingBrace(text, start);
    if (end < 0) {
      push(text.slice(start));
      break;
    }
    const inner = text.slice(start + 2, end);
    const space = inner.search(/\s/);
    const tag = space < 0 ? inner : inner.slice(0, space);
    const body = space < 0 ? "" : inner.slice(space + 1);
    // Tags without a body ({@h}, {@actSaveFail}) are stat block wording.
    push(body ? tagInline(tag, body) : cleanCatalogueText(`{@${inner}}`));
    index = end + 1;
  }
  return parts;
}

type Json = unknown;
type Entry = Record<string, Json>;
const isEntry = (value: Json): value is Entry =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asList = (value: Json): Json[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value];

const MAX_DEPTH = 12;

function cellInline(cell: Json): Inline[] {
  if (typeof cell === "string") return parseInline(cell);
  if (typeof cell === "number") return [String(cell)];
  if (!isEntry(cell)) return [];
  if (cell.type === "cell") {
    const roll = isEntry(cell.roll) ? cell.roll : undefined;
    if (roll) {
      if (roll.exact !== undefined) return [String(roll.exact)];
      if (roll.min !== undefined)
        return [
          `${roll.min}${roll.max !== undefined && roll.max !== roll.min ? `–${roll.max}` : roll.max === undefined ? "+" : ""}`,
        ];
    }
    return cellInline(cell.entry);
  }
  return blocksToInline(entriesToBlocks([cell]));
}

function blocksToInline(blocks: Block[]): Inline[] {
  const parts: Inline[] = [];
  for (const block of blocks) {
    if (parts.length) parts.push(" ");
    if (block.type === "p") parts.push(...block.content);
    else if (block.type === "section" || block.type === "inset") {
      if (block.name) parts.push({ text: `${block.name}. `, style: "bold" });
      parts.push(...blocksToInline(block.blocks));
    } else if (block.type === "list")
      parts.push(
        ...block.items.flatMap((item, index) => [
          ...(index ? ["; "] : []),
          ...blocksToInline(item),
        ]),
      );
  }
  return parts;
}

function namedParagraph(name: string, blocks: Block[]): Block[] {
  const [first, ...rest] = blocks;
  if (first?.type === "p")
    return [
      {
        type: "p",
        content: [{ text: `${name}. `, style: "bold" }, ...first.content],
      },
      ...rest,
    ];
  return [{ type: "section", name, blocks }];
}

/** 5etools `entries` as blocks. Unknown entry types fall back to their text. */
export function entriesToBlocks(entries: Json, depth = 0): Block[] {
  if (depth > MAX_DEPTH) return [];
  const blocks: Block[] = [];
  for (const entry of asList(entries)) {
    if (typeof entry === "string") {
      const content = parseInline(entry);
      if (content.length) blocks.push({ type: "p", content });
      continue;
    }
    if (typeof entry === "number") {
      blocks.push({ type: "p", content: [String(entry)] });
      continue;
    }
    if (!isEntry(entry)) continue;
    const name =
      typeof entry.name === "string" ? plainReferenceText(entry.name) : "";
    const children = () =>
      entriesToBlocks(entry.entries ?? entry.entry ?? entry.items, depth + 1);
    switch (entry.type) {
      case "list": {
        const items = asList(entry.items)
          .map((item) => entriesToBlocks([item], depth + 1))
          .filter((item) => item.length);
        if (items.length) blocks.push({ type: "list", items });
        break;
      }
      case "item":
      case "itemSub":
      case "itemSpell": {
        const body = children();
        blocks.push(...(name ? namedParagraph(name, body) : body));
        break;
      }
      case "table": {
        const head = asList(entry.colLabels).map((label) =>
          parseInline(String(label)),
        );
        const rows = asList(entry.rows)
          .map((row) =>
            isEntry(row) && Array.isArray(row.row)
              ? row.row
              : Array.isArray(row)
                ? row
                : null,
          )
          .filter((row): row is Json[] => row !== null)
          .map((row) => row.map(cellInline));
        blocks.push({
          type: "table",
          caption:
            typeof entry.caption === "string"
              ? plainReferenceText(entry.caption)
              : undefined,
          head,
          rows,
        });
        break;
      }
      case "inset":
      case "insetReadaloud":
      case "quote":
        blocks.push({
          type: "inset",
          name: name || undefined,
          blocks: children(),
        });
        break;
      case "inline":
      case "inlineBlock": {
        const content = blocksToInline(children());
        if (content.length) blocks.push({ type: "p", content });
        break;
      }
      case "abilityDc":
      case "abilityAttackMod":
        blocks.push({
          type: "p",
          content: [
            {
              text: `${name} ${entry.type === "abilityDc" ? "save DC" : "attack modifier"}`,
              style: "bold",
            },
            ` = ${asList(entry.attributes).join(" or ")} modifier${entry.type === "abilityDc" ? " + 8" : ""} + proficiency bonus`,
          ],
        });
        break;
      case "image":
      case "gallery":
      case "hr":
        break;
      default: {
        const body = children();
        if (name) blocks.push({ type: "section", name, blocks: body });
        else blocks.push(...body);
      }
    }
  }
  return blocks;
}

/** Text without accents or curly quotes, lowercase, for matching. */
export function normalizeSearch(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘`]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * How well `name` matches `query` (both normalized): 0 for no match, higher
 * for better. Exact > prefix > word prefix > substring > all words >
 * letters in order ("fbal" finds Fireball).
 */
export function fuzzyScore(query: string, name: string): number {
  if (!query) return 1;
  if (name === query) return 1000;
  if (name.startsWith(query)) return 900 - Math.min(name.length, 99);
  const at = name.indexOf(query);
  if (at > 0 && /[\s('/-]/.test(name[at - 1]))
    return 800 - Math.min(name.length, 99);
  if (at > 0) return 700 - Math.min(at, 99);
  const words = query.split(" ").filter(Boolean);
  if (words.length > 1 && words.every((word) => name.includes(word)))
    return 600 - Math.min(name.length, 99);
  // Letters in order; a tighter match scores higher.
  let position = -1,
    first = -1,
    gaps = 0;
  for (const character of query.replace(/ /g, "")) {
    const next = name.indexOf(character, position + 1);
    if (next < 0) return 0;
    if (first < 0) first = next;
    else gaps += next - position - 1;
    position = next;
  }
  const letters = query.replace(/ /g, "").length;
  // Scattered letters ("prone" in "Pyroconverger") are not a match.
  if (letters < 3 || gaps > letters * 2) return 0;
  return Math.max(1, 300 - gaps * 10 - first * 2);
}

/** "Level 3", "Cantrip". */
export function spellLevelLabel(level: number): string {
  return level === 0 ? "Cantrip" : `Level ${level}`;
}

/** Blocks as plain text, one line per paragraph or list item (for titles). */
export function blocksPlainText(blocks: Block[]): string {
  const lines: string[] = [];
  const walk = (items: Block[]) => {
    for (const block of items) {
      if (block.type === "p") lines.push(inlineText(block.content));
      else if (block.type === "list")
        for (const item of block.items) {
          const text = blocksPlainText(item);
          if (text) lines.push(`• ${text.replace(/\n/g, " ")}`);
        }
      else if (block.type === "table")
        for (const row of block.rows)
          lines.push(row.map(inlineText).join(": "));
      else {
        if (block.name) lines.push(`${block.name}.`);
        walk(block.blocks);
      }
    }
  };
  walk(blocks);
  return lines.filter(Boolean).join("\n");
}
