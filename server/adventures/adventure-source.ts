import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { fiveEToolsRoot } from "../bestiary/fiveetools-source.ts";

/**
 * Read-only access to the adventures in the local 5etools copy
 * (`data/adventures.json` and `data/adventure/adventure-<id>.json`).
 * The website is never contacted; a server without a local copy reports the
 * adventure list as unavailable.
 */
const INDEX_LIMIT = 8 * 1024 * 1024;
const ADVENTURE_LIMIT = 32 * 1024 * 1024;
const FILE_CACHE_LIMIT = 4;
const ADVENTURE_ID = /^[A-Za-z0-9-]{1,40}$/;

const header = z.union([
  z.string(),
  z.object({ header: z.string(), depth: z.number().optional() }),
]);
const adventureSummary = z.object({
  id: z.string().regex(ADVENTURE_ID),
  name: z.string().trim().min(1).max(300),
  source: z.string().max(100).optional(),
  group: z.string().max(100).optional(),
  storyline: z.string().max(300).optional(),
  author: z.string().max(300).optional(),
  published: z.string().max(40).optional(),
  level: z
    .object({
      start: z.number().int().optional(),
      end: z.number().int().optional(),
      custom: z.string().max(200).optional(),
    })
    .optional(),
  contents: z
    .array(
      z.object({
        name: z.string().max(300),
        headers: z.array(header).optional(),
      }),
    )
    .max(500)
    .optional(),
});

export type AdventureSummary = {
  id: string;
  name: string;
  storyline: string;
  author: string;
  published: string;
  levelStart: number | null;
  levelEnd: number | null;
  chapters: string[];
};

export type AdventureFile = {
  summary: AdventureSummary;
  /** Top-level 5etools entries of the adventure, one per chapter. */
  data: unknown[];
};

type Index = { stamp: number; adventures: AdventureSummary[] };
let index: { key: string; value: Promise<Index> } | null = null;
const files = new Map<string, Promise<unknown[]>>();

async function readBounded(file: string, limit: number): Promise<string> {
  const info = await stat(file);
  if (!info.isFile() || info.size > limit)
    throw new Error(`Unreadable adventure file: ${file}`);
  return (await readFile(file)).toString("utf8");
}

function summarize(value: z.infer<typeof adventureSummary>): AdventureSummary {
  return {
    id: value.id,
    name: value.name,
    storyline: value.storyline ?? "",
    author: value.author ?? "",
    published: value.published ?? "",
    levelStart: value.level?.start ?? null,
    levelEnd: value.level?.end ?? null,
    chapters: (value.contents ?? []).map((chapter) => chapter.name),
  };
}

async function buildIndex(root: string, stamp: number): Promise<Index> {
  const parsed = z
    .object({ adventure: z.array(z.unknown()).max(5000) })
    .parse(
      JSON.parse(
        await readBounded(
          path.join(
            /* turbopackIgnore: true */ root,
            "data",
            "adventures.json",
          ),
          INDEX_LIMIT,
        ),
      ),
    );
  const adventures = new Map<string, AdventureSummary>();
  for (const item of parsed.adventure) {
    const result = adventureSummary.safeParse(item);
    if (!result.success) continue; // One odd entry must not hide the others.
    const key = result.data.id.toLowerCase();
    if (!adventures.has(key)) adventures.set(key, summarize(result.data));
  }
  return {
    stamp,
    adventures: [...adventures.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
  };
}

async function currentIndex(root: string): Promise<Index | null> {
  let stamp: number;
  try {
    stamp = (
      await stat(
        path.join(/* turbopackIgnore: true */ root, "data", "adventures.json"),
      )
    ).mtimeMs;
  } catch {
    return null;
  }
  const key = `${root}\0${stamp}`;
  if (!index || index.key !== key) {
    files.clear();
    const value = buildIndex(root, stamp);
    index = { key, value };
    value.catch(() => {
      if (index?.value === value) index = null;
    });
  }
  return index.value.catch(() => null);
}

/** The adventures in the local 5etools copy, sorted by name. */
export async function listLocalAdventures(
  root = fiveEToolsRoot(),
): Promise<{ available: boolean; adventures: AdventureSummary[] }> {
  const current = await currentIndex(root);
  return current
    ? { available: true, adventures: current.adventures }
    : { available: false, adventures: [] };
}

/** One adventure's index entry and full text, or null when it is not in the local copy. */
export async function readLocalAdventure(
  id: string,
  root = fiveEToolsRoot(),
): Promise<AdventureFile | null> {
  if (!ADVENTURE_ID.test(id)) return null;
  const current = await currentIndex(root);
  const summary = current?.adventures.find(
    (item) => item.id.toLowerCase() === id.toLowerCase(),
  );
  if (!summary) return null;
  const file = `adventure-${summary.id.toLowerCase()}.json`;
  const key = `${root}\0${file}`;
  let loading = files.get(key);
  if (!loading) {
    loading = readBounded(
      path.join(/* turbopackIgnore: true */ root, "data", "adventure", file),
      ADVENTURE_LIMIT,
    ).then((text) => {
      const parsed = z
        .object({
          adventureData: z
            .array(
              z.object({
                id: z.string().optional(),
                data: z.array(z.unknown()).max(1000),
              }),
            )
            .min(1),
        })
        .parse(JSON.parse(text));
      const match =
        parsed.adventureData.find(
          (item) => item.id?.toLowerCase() === summary.id.toLowerCase(),
        ) ?? parsed.adventureData[0];
      return match.data;
    });
    files.set(key, loading);
    loading.catch(() => files.delete(key));
    while (files.size > FILE_CACHE_LIMIT)
      files.delete(files.keys().next().value!);
  } else {
    files.delete(key);
    files.set(key, loading);
  }
  try {
    return { summary, data: await loading };
  } catch {
    return null;
  }
}

/** Forget cached indexes and files (tests). */
export function resetLocalAdventures(): void {
  index = null;
  files.clear();
}
