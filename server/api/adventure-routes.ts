import { z } from "zod";
import {
  buildAdventureCampaign,
  includedChapterEntries,
  previewAdventure,
} from "../adventures/adventure-campaign.ts";
import {
  collectCreatures,
  importAdventureMonsters,
} from "../adventures/adventure-monsters.ts";
import {
  collectMapEntries,
  collectMaps,
  hasLocalMaps,
  MAP_BATCH,
  storeAdventureMaps,
} from "../adventures/adventure-maps.ts";
import {
  listLocalAdventures,
  readLocalAdventure,
} from "../adventures/adventure-source.ts";
import { importCampaign } from "../campaigns/campaign-portable.ts";
import { apiJson, jsonBody } from "../http/http.ts";
import { parseInput } from "../http/validation.ts";
import type { RouteInput } from "./route-table.ts";

const notFound = () =>
  apiJson({ error: "Adventure not found in the local 5etools copy." }, 404);

/** `{ available, adventures }` from the local 5etools copy. */
export async function listAdventures() {
  return apiJson(await listLocalAdventures());
}

/**
 * Chapters of one adventure with their default roles, sections, creatures and
 * maps; `mapsAvailable` says whether the local copy holds its map images.
 */
export async function getAdventure({ params }: RouteInput) {
  const file = await readLocalAdventure(params.id);
  if (!file) return notFound();
  const preview = previewAdventure(file);
  return apiJson({
    ...preview,
    mapsAvailable: await hasLocalMaps(
      preview.chapters.flatMap((chapter) => chapter.maps),
    ),
  });
}

const MAP_URL = /^\/api\/screenshots\/[0-9a-f-]{36}$/i;

const createSchema = z.object({
  name: z.string().trim().max(120).optional(),
  /** Also add the creatures the included chapters refer to, to the Bestiary. */
  monsters: z.boolean().default(false),
  /** Maps stored with POST …/maps: local path → stored image URL. */
  maps: z
    .record(z.string().max(300), z.string().regex(MAP_URL))
    .refine((value) => Object.keys(value).length <= 500)
    .default({}),
  chapters: z
    .array(
      z.object({
        index: z.number().int().nonnegative(),
        role: z.enum(["session", "notes", "skip"]),
      }),
    )
    .max(1000)
    .default([]),
});

const mapsSchema = z.object({
  paths: z.array(z.string().min(1).max(300)).min(1).max(MAP_BATCH),
});

/**
 * Copies up to MAP_BATCH of the adventure's maps into the caller's images and
 * returns `{ images: { path: url }, stored, missing, failed, error }`. The
 * dialog calls it in batches, so each request stays well within proxy
 * timeouts, then passes `images` to the campaign creation.
 */
export async function storeAdventureMapBatch({
  request,
  database,
  context,
  params,
}: RouteInput) {
  const { paths } = parseInput(mapsSchema, await jsonBody(request));
  const file = await readLocalAdventure(params.id);
  if (!file) return notFound();
  const entries = collectMapEntries(file.data);
  const known = new Set(entries.map((entry) => entry.path));
  const grids = new Map(
    entries.flatMap((entry) =>
      entry.grid ? [[entry.path, entry.grid] as const] : [],
    ),
  );
  const result = await storeAdventureMaps(
    database,
    context.userId,
    [...new Set(paths)].filter((path) => known.has(path)),
    undefined,
    grids,
  );
  return apiJson({
    images: Object.fromEntries(result.images),
    stored: result.stored,
    missing: result.missing + paths.filter((path) => !known.has(path)).length,
    failed: result.failed,
    error: result.error,
  });
}

/**
 * Creates a new campaign owned by the caller from one adventure, with the
 * maps stored beforehand shown in its notes, and optionally the adventure's
 * monsters (`monsters: { imported, missing, withoutToken }`).
 */
export async function createAdventureCampaign({
  request,
  database,
  context,
  params,
}: RouteInput) {
  const input = parseInput(createSchema, await jsonBody(request));
  const file = await readLocalAdventure(params.id);
  if (!file) return notFound();
  const known = new Set(collectMaps(file.data));
  const maps = new Map(
    Object.entries(input.maps).filter(([path]) => known.has(path)),
  );
  // Images the caller cannot open are dropped when the notes are saved.
  const campaign = importCampaign(
    database,
    context.userId,
    buildAdventureCampaign(file, input.chapters, input.name, maps),
    { keepName: true },
  );
  const monsters = input.monsters
    ? await importAdventureMonsters(
        database,
        context.userId,
        campaign.id,
        collectCreatures(includedChapterEntries(file, input.chapters)),
      )
    : null;
  return apiJson({ campaign, monsters }, 201);
}
