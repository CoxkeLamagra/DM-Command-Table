import type { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import { readLocalCatalogueImage } from "../bestiary/fiveetools-source.ts";
import { saveScreenshot } from "../media/screenshots.ts";

/**
 * Copies the maps an adventure shows (image entries with imageType "map" or
 * "mapPlayer") from the local 5etools image folder into the caller's images,
 * so the campaign's notes can show them and campaign exports keep them.
 * Maps are shrunk to MAP_DIMENSION pixels on their longest side; identical
 * maps are stored once per account, so importing an adventure again reuses
 * them. Artwork and handouts are not copied.
 */

export type AdventureMapResult = {
  /** Local image path (adventure/DDE/…webp) → stored image URL. */
  images: Map<string, string>;
  stored: number;
  /** Maps the adventure shows that the local copy does not have. */
  missing: number;
  /** Maps left out because storing them failed (usually the image quota). */
  failed: number;
  /** The first storage error, shown to the DM. */
  error: string | null;
};

const MAP_TYPES = new Set(["map", "mapPlayer"]);
export const MAP_DIMENSION = 2560;
/** Maps per request: about 2 seconds each, well within proxy timeouts. */
export const MAP_BATCH = 6;
const MAP_FILE_LIMIT = 48 * 1024 * 1024;
const MAX_MAPS = 500;

type Entry = Record<string, unknown>;
const isEntry = (value: unknown): value is Entry =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The local path of a map image entry, or null for anything else. */
export function mapPath(entry: unknown): string | null {
  if (!isEntry(entry) || entry.type !== "image") return null;
  if (!MAP_TYPES.has(String(entry.imageType ?? ""))) return null;
  const href = entry.href;
  if (!isEntry(href) || href.type !== "internal") return null;
  return typeof href.path === "string" && href.path.trim()
    ? href.path.trim()
    : null;
}

export type AdventureMap = { path: string; title: string; player: boolean };

/** Distinct maps in adventure entries, in reading order. */
export function collectMapEntries(entries: unknown): AdventureMap[] {
  const found = new Map<string, AdventureMap>();
  const visit = (value: unknown, depth: number) => {
    if (depth > 60 || found.size >= MAX_MAPS) return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
    } else if (isEntry(value)) {
      const path = mapPath(value);
      if (path && !found.has(path))
        found.set(path, {
          path,
          title: typeof value.title === "string" ? value.title.trim() : "",
          player: value.imageType === "mapPlayer",
        });
      for (const item of Object.values(value)) visit(item, depth + 1);
    }
  };
  visit(entries, 0);
  return [...found.values()];
}

/** Distinct map paths in adventure entries, in reading order. */
export function collectMaps(entries: unknown): string[] {
  return collectMapEntries(entries).map((map) => map.path);
}

/** Whether the local copy holds adventure maps at all (img/adventure). */
export async function hasLocalMaps(
  paths: string[],
  root?: string,
): Promise<boolean> {
  for (const path of paths.slice(0, 3)) {
    try {
      if (await readLocalCatalogueImage(path, root, MAP_FILE_LIMIT))
        return true;
    } catch {
      // Invalid path: try the next one.
    }
  }
  return false;
}

async function shrink(bytes: Buffer): Promise<Buffer> {
  return sharp(bytes, { limitInputPixels: 120_000_000 })
    .resize(MAP_DIMENSION, MAP_DIMENSION, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 90, effort: 2 })
    .toBuffer();
}

export async function storeAdventureMaps(
  database: DatabaseSync,
  userId: string,
  paths: string[],
  root?: string,
): Promise<AdventureMapResult> {
  const result: AdventureMapResult = {
    images: new Map(),
    stored: 0,
    missing: 0,
    failed: 0,
    error: null,
  };
  for (const path of paths.slice(0, MAX_MAPS)) {
    let image: Awaited<ReturnType<typeof readLocalCatalogueImage>> = null;
    try {
      image = await readLocalCatalogueImage(path, root, MAP_FILE_LIMIT);
    } catch {
      image = null;
    }
    if (!image) {
      result.missing++;
      continue;
    }
    try {
      const name = path
        .split("/")
        .pop()!
        .replace(/\.[a-z]+$/i, "");
      const screenshot = await saveScreenshot(
        database,
        new File([new Uint8Array(await shrink(image.bytes))], `${name}.webp`, {
          type: "image/webp",
        }),
        userId,
        true,
      );
      result.images.set(path, screenshot.url);
      result.stored++;
    } catch (error) {
      result.failed++;
      result.error ??=
        error instanceof Error ? error.message : "The map could not be stored.";
    }
  }
  return result;
}
