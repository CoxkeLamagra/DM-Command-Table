/**
 * Renders 5etools adventure entries as rich-text HTML that fits the notes
 * policy (domain/rich-text-policy.ts). Sections become h2/h3 headings,
 * tables become lists, read-aloud boxes become blockquotes, and maps are shown
 * as figures when they were stored for the campaign (see renderWithMaps);
 * other images become a short note. Unknown entry types
 * fall back to their nested entries, so new 5etools formats degrade to plain
 * text.
 */

import { mapPath } from "./adventure-maps.ts";
import {
  RULE_LINK_ATTRIBUTE,
  ruleLinkValue,
} from "../../domain/rich-text-policy.ts";

const RULE_TAGS: Record<string, "spell" | "item" | "condition"> = {
  spell: "spell",
  item: "item",
  condition: "condition",
  status: "condition",
};
const RULE_SOURCES = { spell: "PHB", item: "DMG", condition: "PHB" };

/** A spell, item or condition reference as a link to the rules lookup. */
function ruleLink(tag: string, parts: string[], text: string): string | null {
  const kind = RULE_TAGS[tag];
  // Nested tags were rendered already; a name with markup is not linked.
  const name = parts[0]?.trim();
  if (!kind || !name || /[<>]/.test(name)) return null;
  const source = parts[1]?.trim() || RULE_SOURCES[kind];
  const value = ruleLinkValue({ kind, name, source });
  return value
    ? `<span ${RULE_LINK_ATTRIBUTE}="${value}">${text}</span>`
    : null;
}

const MAX_DEPTH = 40;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Tags whose visible text is the third `|` part when present (5etools
// convention for references such as {@creature Goblin|XMM|goblins}).
const DISPLAY_THIRD = new Set([
  "action",
  "background",
  "boon",
  "card",
  "charoption",
  "class",
  "condition",
  "creature",
  "cult",
  "deck",
  "deity",
  "disease",
  "feat",
  "hazard",
  "item",
  "itemMastery",
  "itemProperty",
  "language",
  "legroup",
  "object",
  "optfeature",
  "psionic",
  "race",
  "recipe",
  "reward",
  "sense",
  "skill",
  "spell",
  "status",
  "table",
  "trap",
  "variantrule",
  "vehicle",
  "vehupgrade",
]);

function renderTag(tag: string, content: string): string {
  const parts = content.split("|");
  const first = parts[0] ?? "";
  switch (tag) {
    case "b":
    case "bold":
      return `<strong>${content}</strong>`;
    case "i":
    case "italic":
      return `<em>${content}</em>`;
    case "u":
    case "underline":
      return `<u>${content}</u>`;
    case "s":
    case "strike":
    case "sup":
    case "sub":
    case "code":
    case "kbd":
    case "note":
    case "tip":
    case "style":
    case "font":
    case "color":
    case "highlight":
      return first;
    case "area":
      // Area references double as run-in labels ("Character Hook."), so bold.
      return `<strong>${first}</strong>`;
    case "h":
      return "Hit: ";
    case "m":
      return "Miss: ";
    case "dc":
      return `DC ${first}`;
    case "hit":
      return /^\d+$/.test(first) ? `+${first}` : first;
    case "atk":
    case "atkr":
      return first.includes("r") && first.includes("m")
        ? "Melee or Ranged Attack:"
        : first.includes("r")
          ? "Ranged Attack:"
          : "Melee Attack:";
    case "recharge":
      return `(Recharge ${first === "6" ? "6" : `${first || "5"}–6`})`;
    case "damage":
    case "dice":
    case "d20":
    case "chance":
    case "scaledice":
    case "scaledamage":
    case "autodice":
      return parts.length > 2 && parts[2] ? parts[2] : first;
    case "classFeature":
    case "subclassFeature":
      return parts.length >= 6 && parts[parts.length - 1]
        ? parts[parts.length - 1]!
        : first;
    default: {
      const text =
        DISPLAY_THIRD.has(tag) && parts.length >= 3 && parts[2]
          ? parts[2]
          : first;
      return ruleLink(tag, parts, text) ?? text;
    }
  }
}

/** Inline 5etools text with {@tag …} references, as escaped HTML. */
export function renderInline(text: string): string {
  let html = escapeHtml(text);
  const pattern = /\{@(\w+)(?: ([^{}]*))?\}/g;
  // Innermost tags first, so {@b {@creature Goblin}} nests correctly.
  for (let pass = 0; pass < 10 && pattern.test(html); pass++) {
    pattern.lastIndex = 0;
    html = html.replace(pattern, (_, tag: string, content = "") =>
      renderTag(tag, content),
    );
    pattern.lastIndex = 0;
  }
  return html;
}

type Entry = Record<string, unknown>;
const isEntry = (value: unknown): value is Entry =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value];

/**
 * Headings by nesting level: a top-level section is an h2, the next level an
 * h3, and deeper levels are bold paragraphs.
 */
function heading(name: unknown, level = 9): string {
  if (typeof name !== "string" || !name.trim()) return "";
  const text = renderInline(name);
  if (level <= 0) return `<h2>${text}</h2>`;
  if (level === 1) return `<h3>${text}</h3>`;
  return `<p><strong>${text}</strong></p>`;
}

function cellText(value: unknown, depth: number): string {
  if (typeof value === "string") return renderInline(value);
  if (typeof value === "number") return String(value);
  if (isEntry(value)) {
    if (value.type === "cell") {
      const roll = value.roll as
        { exact?: number; min?: number; max?: number } | undefined;
      if (roll?.exact !== undefined) return String(roll.exact);
      if (roll?.min !== undefined) return `${roll.min}–${roll.max ?? ""}`;
    }
    return asList(value.entries ?? value.entry ?? value.items)
      .map((item) => cellText(item, depth + 1))
      .filter(Boolean)
      .join(" ");
  }
  return "";
}

function listItem(item: unknown, depth: number): string {
  if (typeof item === "string") return `<li>${renderInline(item)}</li>`;
  if (!isEntry(item)) return "";
  if (item.type === "item" || item.type === "itemSub") {
    const name =
      typeof item.name === "string" && item.name
        ? `<strong>${renderInline(item.name)}</strong> `
        : "";
    const body = asList(item.entry ?? item.entries)
      .map((part) =>
        typeof part === "string"
          ? renderInline(part)
          : renderEntries([part], depth + 1),
      )
      .join(" ");
    return `<li>${name}${body}</li>`;
  }
  const rendered = renderEntries([item], depth + 1);
  return rendered ? `<li>${rendered}</li>` : "";
}

// Stored map images for the render in progress (local path → image URL).
let storedMaps: ReadonlyMap<string, string> = new Map();
// Title of the last DM map, for its "Player Version" that follows.
let lastMapTitle = "";

/** Renders with the given stored maps shown as images instead of notes. */
export function renderWithMaps<T>(
  maps: ReadonlyMap<string, string>,
  render: () => T,
): T {
  const previous = storedMaps;
  storedMaps = maps;
  lastMapTitle = "";
  try {
    return render();
  } finally {
    storedMaps = previous;
  }
}

const imageTitle = (entry: Entry) =>
  typeof entry.title === "string" && entry.title.trim()
    ? entry.title
    : typeof entry.altText === "string" && entry.altText.trim()
      ? entry.altText
      : "";

function imageNote(entry: Entry): string {
  const title = imageTitle(entry);
  const path = mapPath(entry);
  const url = path ? storedMaps.get(path) : undefined;
  if (entry.imageType === "map" && title) lastMapTitle = title;
  if (url) {
    const generic = !title || /^player version$/i.test(title.trim());
    const label = renderInline(
      entry.imageType === "mapPlayer"
        ? `${generic ? lastMapTitle || "Map" : title} (player version)`
        : title || "Map",
    );
    const alt = label.replace(/<[^>]*>/g, "").replace(/"/g, "&quot;");
    return `<figure><img src="${url}" alt="${alt}"><figcaption>${label}</figcaption></figure>`;
  }
  const kind =
    entry.imageType === "map" || entry.imageType === "mapPlayer"
      ? "Map"
      : "Image";
  return `<p><em>(${kind}${title ? `: ${renderInline(title)}` : ""}, not included)</em></p>`;
}

function renderEntry(entry: unknown, depth: number, level: number): string {
  if (depth > MAX_DEPTH) return "";
  if (typeof entry === "string")
    return entry.trim() ? `<p>${renderInline(entry)}</p>` : "";
  if (typeof entry === "number") return `<p>${entry}</p>`;
  if (Array.isArray(entry)) return renderEntries(entry, depth + 1, level);
  if (!isEntry(entry)) return "";
  const children = (next = level) =>
    renderEntries(asList(entry.entries ?? entry.entry), depth + 1, next);
  switch (entry.type) {
    case "insetReadaloud":
      return `<blockquote>${
        typeof entry.name === "string" && entry.name
          ? `<p><strong>${renderInline(entry.name)}</strong></p>`
          : ""
      }${asList(entry.entries)
        .map((item) =>
          typeof item === "string"
            ? `<p>${renderInline(item)}</p>`
            : renderEntry(item, depth + 1, level),
        )
        .join("")}</blockquote>`;
    case "inset":
    case "variant":
    case "variantInner":
    case "variantSub":
    case "optfeature":
    case "flowBlock":
      return `<div>${heading(entry.name)}${children()}</div>`;
    case "list": {
      const items = asList(entry.items)
        .map((item) => listItem(item, depth))
        .join("");
      return items ? `${heading(entry.name)}<ul>${items}</ul>` : "";
    }
    case "table": {
      const labels = asList(entry.colLabels).map((label) =>
        cellText(label, depth),
      );
      const rows = asList(entry.rows)
        .map((row) => {
          const cells = asList(isEntry(row) ? row.row : row).map((cell) =>
            cellText(cell, depth),
          );
          const text = cells
            .map((cell, column) =>
              labels[column] && cells.length > 1
                ? `${labels[column]}: ${cell}`
                : cell,
            )
            .filter(Boolean)
            .join(" · ");
          return text ? `<li>${text}</li>` : "";
        })
        .join("");
      const caption = heading(entry.caption ?? entry.name);
      const footer = renderEntries(asList(entry.footnotes), depth + 1, level);
      return rows || caption
        ? `${caption}${rows ? `<ul>${rows}</ul>` : ""}${footer}`
        : "";
    }
    case "tableGroup":
      return `${heading(entry.name)}${renderEntries(asList(entry.tables), depth + 1, level)}`;
    case "quote": {
      const by =
        typeof entry.by === "string" && entry.by
          ? `<p>— ${renderInline(entry.by)}${
              typeof entry.from === "string" && entry.from
                ? `, <em>${renderInline(entry.from)}</em>`
                : ""
            }</p>`
          : "";
      return `<div>${asList(entry.entries)
        .map((item) =>
          typeof item === "string"
            ? `<p><em>${renderInline(item)}</em></p>`
            : renderEntry(item, depth + 1, level),
        )
        .join("")}${by}</div>`;
    }
    case "image":
      return imageNote(entry);
    case "gallery":
      return asList(entry.images)
        .map((image) => (isEntry(image) ? imageNote(image) : ""))
        .join("");
    case "statblock":
    case "statblockInline": {
      const name =
        (typeof entry.name === "string" && entry.name) ||
        (isEntry(entry.data) && typeof entry.data.name === "string"
          ? entry.data.name
          : "");
      return `<p><em>(Stat block${name ? `: ${renderInline(name)}` : ""}; see the Bestiary)</em></p>`;
    }
    case "hr":
    case "pagebreak":
    case "internal":
      return "";
    case "item":
    case "itemSub":
      return `<ul>${listItem(entry, depth)}</ul>`;
    case "inline":
    case "inlineBlock":
      return `<p>${asList(entry.entries)
        .map((item) =>
          typeof item === "string"
            ? renderInline(item)
            : renderEntries([item], depth + 1, level),
        )
        .join("")}</p>`;
    case "link":
      return typeof entry.text === "string"
        ? `<p>${renderInline(entry.text)}</p>`
        : "";
    default:
      // section, entries and anything new: heading plus nested entries.
      return entry.name
        ? `${heading(entry.name, level)}${children(level + 1)}`
        : children();
  }
}

/** A list of 5etools entries as rich-text HTML. */
export function renderEntries(
  entries: unknown[],
  depth = 0,
  level = 9,
): string {
  return entries.map((entry) => renderEntry(entry, depth, level)).join("");
}
