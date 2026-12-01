import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { PublicApiError } from "../http/errors.ts";
import { resolveCopy } from "./fiveetools-copy.ts";
import {
  BESTIARY_FILE_PATTERN,
  catalogueKey,
  catalogueSearchText,
  catalogueTerm,
  matchCatalogue,
} from "../../domain/catalogue-search.ts";

/**
 * Read-only access to a local copy of the 5etools data
 * (https://github.com/5etools-mirror-3/5etools-src), so the bestiary import
 * can search monsters without the browser contacting an outside site.
 * Only `data/bestiary/*.json` and images under `img/` are ever read here.
 */
export const DEFAULT_FIVEETOOLS_PATH = "/opt/5etools-src";
const FILE_LIMIT = 32 * 1024 * 1024;
const TOKEN_LIMIT = 2 * 1024 * 1024;
const FILE_CACHE_LIMIT = 16;
const bestiaryFile = BESTIARY_FILE_PATTERN;
const imageTypes: Record<string, string> = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

type Reference = {
  name: string;
  source: string;
  file: string;
  key: string;
  /** Lowercase name and source, computed once per index build. */
  searchText: string;
};
type BestiaryFile = {
  monsters: unknown[];
  /** First record for each catalogue key, built on first lookup. */
  byKey?: Map<string, Record<string, unknown>>;
};
type Index = {
  root: string;
  stamp: number;
  references: Reference[];
  byKey: Map<string, Reference>;
};

let index: Promise<Index> | null = null;
let indexKey: string | null = null;
const files = new Map<string, Promise<BestiaryFile>>();

export function fiveEToolsRoot(
  environment: Record<string, string | undefined> = process.env,
): string {
  return path.resolve(
    /* turbopackIgnore: true */ environment.DM_COMMAND_TABLE_5ETOOLS_PATH ||
      DEFAULT_FIVEETOOLS_PATH,
  );
}

const identity = catalogueKey;

async function readBounded(file: string, limit: number): Promise<Buffer> {
  const info = await stat(file);
  if (!info.isFile() || info.size > limit)
    throw new Error(`Unreadable catalogue file: ${file}`);
  return readFile(file);
}

async function readBestiaryFile(
  root: string,
  file: string,
): Promise<BestiaryFile> {
  if (!bestiaryFile.test(file)) throw new Error("Invalid bestiary file name.");
  const key = `${root}\0${file}`;
  const cached = files.get(key);
  if (cached) {
    // Keep recently used files at the end of the eviction order.
    files.delete(key);
    files.set(key, cached);
    return cached;
  }
  const loading = readBounded(
    path.join(/* turbopackIgnore: true */ root, "data", "bestiary", file),
    FILE_LIMIT,
  ).then((bytes) => {
    const parsed = z
      .object({ monster: z.array(z.unknown()).max(10000).optional() })
      .parse(JSON.parse(bytes.toString("utf8")));
    return { monsters: parsed.monster ?? [] };
  });
  files.set(key, loading);
  loading.catch(() => files.delete(key));
  while (files.size > FILE_CACHE_LIMIT)
    files.delete(files.keys().next().value!);
  return loading;
}

async function readMonsters(root: string, file: string): Promise<unknown[]> {
  return (await readBestiaryFile(root, file)).monsters;
}

/** The record for `key` in `file`, using a per-file lookup table instead of a scan. */
async function findMonster(
  root: string,
  file: string,
  key: string,
): Promise<Record<string, unknown> | null> {
  let loaded: BestiaryFile;
  try {
    loaded = await readBestiaryFile(root, file);
  } catch {
    return null;
  }
  if (!loaded.byKey) {
    const byKey = new Map<string, Record<string, unknown>>();
    for (const item of loaded.monsters) {
      const value = item as { name?: unknown; source?: unknown };
      if (typeof value?.name !== "string" || typeof value.source !== "string")
        continue;
      const itemKey = identity(value.name, value.source);
      if (!byKey.has(itemKey))
        byKey.set(itemKey, item as Record<string, unknown>);
    }
    loaded.byKey = byKey;
  }
  return loaded.byKey.get(key) ?? null;
}

async function buildIndex(root: string, stamp: number): Promise<Index> {
  const sources = z
    .record(z.string().max(100), z.string().regex(bestiaryFile))
    .parse(
      JSON.parse(
        (
          await readBounded(
            path.join(
              /* turbopackIgnore: true */ root,
              "data",
              "bestiary",
              "index.json",
            ),
            1024 * 1024,
          )
        ).toString("utf8"),
      ),
    );
  const references = new Map<string, Reference>();
  const entry = z.object({
    name: z.string().trim().min(1).max(200),
    source: z.string().trim().min(1).max(100),
  });
  for (const file of new Set(Object.values(sources))) {
    let monsters: unknown[];
    try {
      monsters = await readMonsters(root, file);
    } catch {
      continue; // One unreadable book must not hide the others.
    }
    for (const monster of monsters) {
      const parsed = entry.safeParse(monster);
      if (!parsed.success) continue;
      const key = identity(parsed.data.name, parsed.data.source);
      if (!references.has(key))
        references.set(key, {
          ...parsed.data,
          file,
          key,
          searchText: catalogueSearchText(parsed.data.name, parsed.data.source),
        });
    }
  }
  return {
    root,
    stamp,
    references: [...references.values()],
    byKey: references,
  };
}

/** The current index, rebuilt when `data/bestiary` changes (for example after `git pull`). */
async function currentIndex(root = fiveEToolsRoot()): Promise<Index | null> {
  // The folder's mtime changes when files are added, removed or replaced
  // (git writes a new file for each change), so an update that leaves
  // index.json alone still clears cached monster files.
  let stamp: number;
  try {
    const folder = path.join(
      /* turbopackIgnore: true */ root,
      "data",
      "bestiary",
    );
    const [indexFile, directory] = await Promise.all([
      stat(path.join(/* turbopackIgnore: true */ folder, "index.json")),
      stat(folder),
    ]);
    stamp = Math.max(indexFile.mtimeMs, directory.mtimeMs);
  } catch {
    return null;
  }
  const key = `${root}\0${stamp}`;
  if (!index || indexKey !== key) {
    if (indexKey !== null) files.clear();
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

export async function localCatalogueStatus(root?: string) {
  const current = await currentIndex(root);
  return current
    ? { available: true, monsters: current.references.length }
    : { available: false, monsters: 0 };
}

/**
 * Up to 50 5etools monster records whose name or source contains `query`.
 * `_copy` records are resolved into complete stat blocks.
 */
export async function searchLocalCatalogue(
  query: string,
  root?: string,
): Promise<{ available: boolean; monster: unknown[] }> {
  const current = await currentIndex(root);
  if (!current) return { available: false, monster: [] };
  const matches = matchCatalogue(
    catalogueTerm(query, 200),
    current.references,
    (item) => item.searchText,
  );
  const find = (reference: Reference) =>
    findMonster(current.root, reference.file, reference.key);
  const lookup = async (name: string, source: string) => {
    const reference = current.byKey.get(identity(name, source));
    return reference ? find(reference) : null;
  };
  const monster: unknown[] = [];
  for (const match of matches) {
    const record = await find(match);
    if (record) monster.push(await resolveCopy(record, lookup));
  }
  return { available: true, monster };
}

/**
 * The complete 5etools record for one creature (`_copy` resolved), or null
 * when the local copy is missing or does not have it. Used by the adventure
 * import to add the creatures an adventure refers to.
 */
export async function findLocalMonster(
  name: string,
  source: string,
  root?: string,
): Promise<unknown | null> {
  const current = await currentIndex(root);
  const reference = current?.byKey.get(identity(name, source));
  if (!current || !reference) return null;
  const record = await findMonster(current.root, reference.file, reference.key);
  if (!record) return null;
  return resolveCopy(record, async (otherName, otherSource) => {
    const other = current.byKey.get(identity(otherName, otherSource));
    return other ? findMonster(current.root, other.file, other.key) : null;
  });
}

/**
 * The real path of an image below the local copy's `img/` folder, or null when
 * it is not there. Throws for paths that try to leave `img/` or are not images.
 */
async function catalogueImageFile(
  relativePath: string,
  root: string,
): Promise<{ file: string; type: string } | null> {
  if (
    !relativePath ||
    relativePath.length > 1000 ||
    relativePath.includes("\0") ||
    relativePath.includes("\\") ||
    relativePath.startsWith("/") ||
    relativePath.split("/").some((part) => part === ".." || part === ".")
  )
    throw new PublicApiError("Invalid catalogue image path.");
  const type = imageTypes[path.extname(relativePath).toLowerCase()];
  if (!type) throw new PublicApiError("Invalid catalogue image path.");
  try {
    const images = await realpath(
      path.join(/* turbopackIgnore: true */ root, "img"),
    );
    const file = await realpath(
      path.join(/* turbopackIgnore: true */ images, relativePath),
    );
    return file.startsWith(images + path.sep) ? { file, type } : null;
  } catch {
    return null;
  }
}

/** Whether an image below the local copy's `img/` folder exists, without reading it. */
export async function hasLocalCatalogueImage(
  relativePath: string,
  root = fiveEToolsRoot(),
): Promise<boolean> {
  const found = await catalogueImageFile(relativePath, root);
  if (!found) return false;
  try {
    return (await stat(found.file)).isFile();
  } catch {
    return false;
  }
}

/** A token or other image below the local copy's `img/` folder, or null when it is not there. */
export async function readLocalCatalogueImage(
  relativePath: string,
  root = fiveEToolsRoot(),
  maximumBytes = TOKEN_LIMIT,
): Promise<{ bytes: Buffer; type: string } | null> {
  const found = await catalogueImageFile(relativePath, root);
  if (!found) return null;
  try {
    return {
      bytes: await readBounded(found.file, maximumBytes),
      type: found.type,
    };
  } catch {
    return null;
  }
}

/** Forget cached indexes and files (tests). */
export function resetLocalCatalogue(): void {
  index = null;
  indexKey = null;
  files.clear();
}
