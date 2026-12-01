import { PublicApiError } from "../http/errors.ts";
import type { AdventureFile, AdventureSummary } from "./adventure-source.ts";
import { escapeHtml, renderEntries, renderInline } from "./adventure-html.ts";
import { collectCreatures } from "./adventure-monsters.ts";

/**
 * Turns a 5etools adventure into a portable campaign (the same format as a
 * campaign export), so it is created through the normal campaign import.
 *
 * - Each chapter chosen as "session" becomes one planned session whose notes
 *   hold the whole chapter: a list of its sections, then the text with
 *   coloured section headings and marked read-aloud boxes. A chapter too long
 *   for one note is split over "(part 2)" sessions. No story beats are made.
 * - Chapters chosen as "notes" (by default introductions and overviews) are
 *   added to the campaign notes, after a short "Running this adventure" guide.
 * - "skip" chapters (by default credits and appendices) are left out.
 *
 * The result is a one-time copy with no link back to 5etools.
 */

export type ChapterRole = "session" | "notes" | "skip";
export type ChapterChoice = { index: number; role: ChapterRole };

export type AdventureChapterPreview = {
  index: number;
  name: string;
  role: ChapterRole;
  sections: string[];
  /** Creatures the chapter refers to, as "name|SOURCE" keys. */
  creatures: string[];
};

export type AdventurePreview = {
  adventure: AdventureSummary;
  chapters: AdventureChapterPreview[];
};

/** Room left below the 1,000,000-character field limit for sanitizer changes. */
export const NOTES_LIMIT = 900_000;
const SECTION_TYPES = new Set(["section", "entries"]);

type Entry = Record<string, unknown>;
const isEntry = (value: unknown): value is Entry =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const asList = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value];
const clip = (value: string, length: number) =>
  value.length > length ? `${value.slice(0, length - 1)}…` : value;
const plain = (value: string) =>
  renderInline(value)
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();

export function defaultChapterRole(name: string): ChapterRole {
  const value = name.trim().toLowerCase();
  if (/^(credits?|contents|table of contents|about the authors?)\b/.test(value))
    return "skip";
  if (/^(appendix|(poster )?maps?\b|handouts?\b)/.test(value)) return "skip";
  if (
    /^(introduction|overview|preface|foreword|welcome|running the adventure|running this adventure|how to (use|run)|using this book|adventure (overview|summary))\b/.test(
      value,
    )
  )
    return "notes";
  return "session";
}

function chapterName(entry: unknown, index: number, summary: AdventureSummary) {
  const name =
    isEntry(entry) && typeof entry.name === "string" && entry.name.trim()
      ? entry.name
      : (summary.chapters[index] ?? `Chapter ${index + 1}`);
  return plain(name) || `Chapter ${index + 1}`;
}

function isSection(entry: unknown): entry is Entry {
  return (
    isEntry(entry) &&
    typeof entry.name === "string" &&
    entry.name.trim() !== "" &&
    SECTION_TYPES.has(String(entry.type ?? "entries"))
  );
}

/** Chapters of the adventure with the role each gets unless the DM changes it. */
export function previewAdventure(file: AdventureFile): AdventurePreview {
  return {
    adventure: file.summary,
    chapters: file.data.map((entry, index) => {
      const name = chapterName(entry, index, file.summary);
      const empty = !asList(isEntry(entry) ? entry.entries : []).length;
      return {
        index,
        name,
        role: empty ? "skip" : defaultChapterRole(name),
        sections: asList(isEntry(entry) ? entry.entries : [])
          .filter(isSection)
          .map((section) => plain(String(section.name))),
        creatures: collectCreatures(entry).map(
          (creature) => `${creature.name}|${creature.source}`,
        ),
      };
    }),
  };
}

/** Entries of every chapter that is not skipped, with the DM's choices applied. */
export function includedChapterEntries(
  file: AdventureFile,
  choices: ChapterChoice[] = [],
): unknown[] {
  const roles = new Map(choices.map((choice) => [choice.index, choice.role]));
  return previewAdventure(file)
    .chapters.filter(
      (chapter) => (roles.get(chapter.index) ?? chapter.role) !== "skip",
    )
    .map((chapter) => file.data[chapter.index]);
}

/** HTML pieces joined into chunks of at most `limit` characters. */
function chunk(pieces: string[], limit: number): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    const fitted =
      piece.length > limit
        ? `${piece.slice(0, limit - 200)}<p><em>(Text shortened: it was too long for one note.)</em></p>`
        : piece;
    if (current && current.length + fitted.length > limit) {
      chunks.push(current);
      current = "";
    }
    current += fitted;
  }
  if (current || !chunks.length) chunks.push(current);
  return chunks;
}

/**
 * One top-level part of a chapter as HTML; a section too long for one note is
 * returned as its heading plus each child, so it can be split between parts.
 */
function sectionPieces(item: unknown): string[] {
  const html = renderEntries([item], 0, 0);
  if (html.length <= NOTES_LIMIT / 2 || !isSection(item)) return [html];
  return [
    renderEntries([{ type: "section", name: item.name, entries: [] }], 0, 0),
    ...asList(item.entries).map((child) => renderEntries([child], 0, 1)),
  ];
}

function levels(summary: AdventureSummary): string {
  const { levelStart: start, levelEnd: end } = summary;
  if (start === null && end === null) return "";
  if (start !== null && end !== null && start !== end)
    return `Levels ${start}–${end}`;
  return `Level ${start ?? end}`;
}

export function buildAdventureCampaign(
  file: AdventureFile,
  choices: ChapterChoice[] = [],
  name?: string,
) {
  const { summary } = file;
  const preview = previewAdventure(file);
  const roles = new Map(choices.map((choice) => [choice.index, choice.role]));
  const chapters = preview.chapters.map((chapter) => ({
    ...chapter,
    role: roles.get(chapter.index) ?? chapter.role,
    entry: file.data[chapter.index],
  }));
  const sessionChapters = chapters.filter(
    (chapter) => chapter.role === "session",
  );
  if (!sessionChapters.length)
    throw new PublicApiError(
      "Choose at least one chapter to become a session.",
    );

  const sessions: {
    id: string;
    title: string;
    date: string;
    notes: string;
    status: "planned";
    sortOrder: number;
    encounters: [];
  }[] = [];

  for (const chapter of sessionChapters) {
    const contents = chapter.sections.length
      ? `<p><strong>In this chapter</strong></p><ul>${chapter.sections
          .map((section) => `<li>${escapeHtml(section)}</li>`)
          .join("")}</ul><p><br></p>`
      : "";
    const parts = chunk(
      asList(isEntry(chapter.entry) ? chapter.entry.entries : []).flatMap(
        sectionPieces,
      ),
      NOTES_LIMIT - contents.length - 200,
    );
    parts.forEach((body, part) => {
      const continued =
        part < parts.length - 1
          ? `<p><br></p><p><em>Continued in part ${part + 2}.</em></p>`
          : "";
      sessions.push({
        id: crypto.randomUUID(),
        title: clip(
          part ? `${chapter.name} (part ${part + 1})` : chapter.name,
          200,
        ),
        date: "",
        notes: `${part ? "" : contents}${body}${continued}`,
        status: "planned",
        sortOrder: sessions.length,
        encounters: [],
      });
    });
  }

  const facts = [
    summary.storyline && `Storyline: ${escapeHtml(summary.storyline)}`,
    levels(summary),
    summary.author && `By ${escapeHtml(summary.author)}`,
    summary.published && `Published ${escapeHtml(summary.published)}`,
  ].filter(Boolean);
  let notes =
    `<p><strong>Running this adventure</strong></p>` +
    `<p><strong>${escapeHtml(summary.name)}</strong>${facts.length ? `<br>${facts.join(" · ")}` : ""}</p>` +
    `<p>Each chapter below is a planned session. Open a session to read the chapter in its notes, then add players, dates, encounters and your own story beats as you go.</p>` +
    `<ol>${sessions.map((session) => `<li>${escapeHtml(session.title)}</li>`).join("")}</ol>` +
    `<p><em>Created from the local 5etools copy (${escapeHtml(summary.id)}). This is a one-time copy: change anything to suit your table. Maps and images are not included.</em></p>`;
  for (const chapter of chapters.filter((item) => item.role === "notes")) {
    notes += renderEntries(
      [
        {
          type: "section",
          name: chapter.name,
          entries: asList(
            isEntry(chapter.entry) ? chapter.entry.entries : chapter.entry,
          ),
        },
      ],
      0,
      0,
    );
    if (notes.length > NOTES_LIMIT)
      throw new PublicApiError(
        `The campaign notes would be too long. Choose Session or Skip for "${clip(chapter.name, 80)}".`,
      );
  }

  return {
    format: "dm-command-table" as const,
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    campaign: {
      name: clip((name?.trim() || summary.name).trim(), 120),
      notes,
    },
    tags: [],
    monsters: [],
    players: [],
    sessions,
    story: [],
    combat: null,
  };
}
