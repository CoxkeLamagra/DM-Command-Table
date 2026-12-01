import type { DatabaseSync } from "node:sqlite";
import { attachMonsterToken } from "../../domain/monster-stat-block.ts";
import { convertCatalogueMonster } from "../../features/bestiary/fiveetools.ts";
import { parseCatalogueEntries } from "../../features/bestiary/local-catalogue.ts";
import { catalogueTokenUrl } from "../../features/bestiary/monster-token.ts";
import { createBestiaryRepository } from "../bestiary/bestiary-repository.ts";
import {
  findLocalMonster,
  readLocalCatalogueImage,
} from "../bestiary/fiveetools-source.ts";
import { saveScreenshot } from "../media/screenshots.ts";

/**
 * Adds the creatures an adventure refers to ({@creature Name|SOURCE}) to a
 * campaign's Bestiary, from the local 5etools copy, with their tokens. Uses
 * the same converter and shared-definition rules as Bestiary → Import
 * monsters, so the result matches a manual import.
 */

export type CreatureReference = { name: string; source: string };
export type AdventureMonsterResult = {
  imported: number;
  missing: string[];
  withoutToken: number;
};

const CREATURE_TAG = /\{@creature ([^}|]+)(?:\|([^}|]*))?[^}]*\}/g;
// 5etools reads {@creature goblin} without a source as the 2014 Monster Manual.
const DEFAULT_SOURCE = "MM";
const FALLBACK_SOURCE = "XMM";
const MAX_CREATURES = 1000;

/** Distinct creature references in adventure entries, in reading order. */
export function collectCreatures(entries: unknown): CreatureReference[] {
  const found = new Map<string, CreatureReference>();
  const visit = (value: unknown, depth: number) => {
    if (depth > 60 || found.size >= MAX_CREATURES) return;
    if (typeof value === "string") {
      for (const match of value.matchAll(CREATURE_TAG)) {
        const name = match[1]!.trim();
        const source = (match[2]?.trim() || DEFAULT_SOURCE).toUpperCase();
        const key = `${name.toLowerCase()}::${source}`;
        if (name && !found.has(key)) found.set(key, { name, source });
      }
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
    } else if (value && typeof value === "object") {
      for (const item of Object.values(value)) visit(item, depth + 1);
    }
  };
  visit(entries, 0);
  return [...found.values()];
}

async function resolve(reference: CreatureReference, root?: string) {
  return (
    (await findLocalMonster(reference.name, reference.source, root)) ??
    (reference.source === DEFAULT_SOURCE
      ? await findLocalMonster(reference.name, FALLBACK_SOURCE, root)
      : null)
  );
}

async function storeToken(
  database: DatabaseSync,
  userId: string,
  monster: Parameters<typeof catalogueTokenUrl>[0],
  root?: string,
): Promise<string | null> {
  const url = catalogueTokenUrl(monster);
  if (!url) return null;
  try {
    const relative = decodeURIComponent(new URL(url).pathname).slice(
      "/img/".length,
    );
    const image = await readLocalCatalogueImage(relative, root);
    if (!image) return null;
    const screenshot = await saveScreenshot(
      database,
      new File([new Uint8Array(image.bytes)], `${monster.name}.webp`, {
        type: image.type,
      }),
      userId,
      true,
    );
    return attachMonsterToken("", screenshot.url);
  } catch {
    // Quota, decoding or storage problems: keep the stat block, skip the token.
    return null;
  }
}

export async function importAdventureMonsters(
  database: DatabaseSync,
  userId: string,
  campaignId: string,
  references: CreatureReference[],
  root?: string,
): Promise<AdventureMonsterResult> {
  const bestiary = createBestiaryRepository(database);
  const result: AdventureMonsterResult = {
    imported: 0,
    missing: [],
    withoutToken: 0,
  };
  const added = new Set<string>();
  for (const reference of references) {
    const [monster] = parseCatalogueEntries(
      [await resolve(reference, root)].filter(Boolean),
    );
    if (!monster) {
      result.missing.push(reference.name);
      continue;
    }
    // Two spellings ("goblin", "Goblin|MM") can reach the same record.
    const key = `${monster.name.toLowerCase()}::${monster.source.toLowerCase()}`;
    if (added.has(key)) continue;
    added.add(key);
    const converted = convertCatalogueMonster(monster, () =>
      crypto.randomUUID(),
    );
    const token = await storeToken(database, userId, monster, root);
    if (!token && catalogueTokenUrl(monster)) result.withoutToken++;
    try {
      bestiary.create(
        campaignId,
        userId,
        {
          name: converted.name,
          type: converted.type,
          challengeRating: converted.cr,
          armorClass: converted.ac,
          hitPoints: converted.hp,
          speed: converted.speed,
          stats: converted.stats,
          token: token ?? "",
          abilities: converted.abilities,
          spells: converted.spells,
          notes: "",
          spellSlots: converted.slots,
          source: converted.source ?? null,
          favorite: false,
        },
        true,
      );
      result.imported++;
    } catch {
      result.missing.push(reference.name);
    }
  }
  return result;
}
