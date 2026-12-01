import { PublicApiError } from "../http/errors.ts";
import type { AdventureFile, AdventureSummary } from "./adventure-source.ts";
import { escapeHtml, renderEntries, renderInline } from "./adventure-html.ts";

/**
 * Turns a 5etools adventure into a portable campaign (the same format as a
 * campaign export), so it is created through the normal campaign import.
 *
 * - Each chapter chosen as "session" becomes one planned session. Its named
 *   top-level sections become story beats in that chapter, linked to the
 *   session; text outside those sections goes into the session notes.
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
};

export type AdventurePreview = {
  adventure: AdventureSummary;
  chapters: AdventureChapterPreview[];
};

/** Room left below the 1,000,000-character field limit for sanitizer changes. */
export const NOTES_LIMIT = 900_000;
const BEAT_TYPES = new Set(["section", "entries"]);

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

function isBeat(entry: unknown): entry is Entry {
  return (
    isEntry(entry) &&
    typeof entry.name === "string" &&
    entry.name.trim() !== "" &&
    BEAT_TYPES.has(String(entry.type ?? "entries"))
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
          .filter(isBeat)
          .map((section) => plain(String(section.name))),
      };
    }),
  };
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
  const story: {
    id: string;
    title: string;
    chapter: string;
    details: string;
    status: "planned";
    sortOrder: number;
    sessionIds: string[];
  }[] = [];

  for (const chapter of sessionChapters) {
    const sessionId = crypto.randomUUID();
    const chapterLabel = clip(chapter.name, 200);
    const intro: unknown[] = [];
    const beatTitles: string[] = [];
    for (const child of asList(
      isEntry(chapter.entry) ? chapter.entry.entries : [],
    )) {
      if (!isBeat(child)) {
        intro.push(child);
        continue;
      }
      const title = plain(String(child.name)) || "Untitled";
      const parts = chunk(
        asList(child.entries).map((item) => renderEntries([item])),
        NOTES_LIMIT,
      );
      parts.forEach((details, part) => {
        const beatTitle = clip(
          part ? `${title} (part ${part + 1})` : title,
          200,
        );
        beatTitles.push(beatTitle);
        story.push({
          id: crypto.randomUUID(),
          title: beatTitle,
          chapter: chapterLabel,
          details,
          status: "planned",
          sortOrder: story.length,
          sessionIds: [sessionId],
        });
      });
    }
    if (!beatTitles.length && intro.length) {
      // A chapter without named sections becomes one beat holding all its text.
      const parts = chunk(
        intro.map((item) => renderEntries([item])),
        NOTES_LIMIT,
      );
      intro.length = 0;
      parts.forEach((details, part) => {
        const beatTitle = clip(
          part ? `${chapter.name} (part ${part + 1})` : chapter.name,
          200,
        );
        beatTitles.push(beatTitle);
        story.push({
          id: crypto.randomUUID(),
          title: beatTitle,
          chapter: chapterLabel,
          details,
          status: "planned",
          sortOrder: story.length,
          sessionIds: [sessionId],
        });
      });
    }
    const overview = beatTitles.length
      ? `<p><strong>Story beats in this chapter</strong></p><ul>${beatTitles
          .map((title) => `<li>${escapeHtml(title)}</li>`)
          .join("")}</ul>`
      : "";
    const [introHtml = ""] = chunk(
      intro.map((item) => renderEntries([item])),
      NOTES_LIMIT - overview.length,
    );
    sessions.push({
      id: sessionId,
      title: chapterLabel,
      date: "",
      notes: `${introHtml}${overview}`,
      status: "planned",
      sortOrder: sessions.length,
      encounters: [],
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
    `<p>Each chapter below is a planned session. Open a session to see its story beats; mark beats Active or Happened as the party plays them, and add players, dates and encounters as you go.</p>` +
    `<ol>${sessions.map((session) => `<li>${escapeHtml(session.title)}</li>`).join("")}</ol>` +
    `<p><em>Created from the local 5etools copy (${escapeHtml(summary.id)}). This is a one-time copy: change anything to suit your table. Maps and images are not included.</em></p>`;
  for (const chapter of chapters.filter((item) => item.role === "notes")) {
    notes += `<p><strong>${escapeHtml(chapter.name)}</strong></p>${renderEntries(
      asList(isEntry(chapter.entry) ? chapter.entry.entries : chapter.entry),
    )}`;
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
    story,
    combat: null,
  };
}
