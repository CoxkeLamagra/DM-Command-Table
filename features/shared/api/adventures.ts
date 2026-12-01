import type { Campaign } from "@/domain/types";
import { json, requestJson } from "./transport";

export type AdventureChapterRole = "session" | "notes" | "skip";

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

export type AdventurePreview = {
  adventure: AdventureSummary;
  chapters: {
    index: number;
    name: string;
    role: AdventureChapterRole;
    sections: string[];
    /** Creatures the chapter refers to, as "name|SOURCE" keys. */
    creatures: string[];
    /** Local paths of the maps the chapter shows. */
    maps: string[];
  }[];
  /** Whether the local copy holds this adventure's map images. */
  mapsAvailable: boolean;
};

/** Adventures in the server's local 5etools copy. */
export async function listAdventures(): Promise<{
  available: boolean;
  adventures: AdventureSummary[];
}> {
  return requestJson("/api/adventures");
}

export async function getAdventure(id: string): Promise<AdventurePreview> {
  return requestJson(`/api/adventures/${encodeURIComponent(id)}`);
}

export type AdventureMonsterResult = {
  imported: number;
  missing: string[];
  withoutToken: number;
};

export type AdventureMapBatch = {
  /** Local map path → stored image URL. */
  images: Record<string, string>;
  stored: number;
  missing: number;
  failed: number;
  error: string | null;
};

/** Maps per storage request (the server accepts at most this many). */
export const ADVENTURE_MAP_BATCH = 6;

/** Copies a batch of an adventure's maps into the caller's images. */
export async function storeAdventureMaps(
  id: string,
  paths: string[],
): Promise<AdventureMapBatch> {
  return requestJson(`/api/adventures/${encodeURIComponent(id)}/maps`, {
    ...json("POST", { paths }),
    signal: AbortSignal.timeout(120_000),
  });
}

/**
 * Creates a new campaign from an adventure: one session per "session" chapter,
 * with the stored `maps` in the notes, and with `monsters` the referenced
 * creatures in its Bestiary.
 */
export async function createAdventureCampaign(
  id: string,
  input: {
    name: string;
    monsters: boolean;
    maps: Record<string, string>;
    chapters: { index: number; role: AdventureChapterRole }[];
  },
): Promise<{ campaign: Campaign; monsters: AdventureMonsterResult | null }> {
  const result = await requestJson<{
    campaign: Campaign;
    monsters?: AdventureMonsterResult | null;
  }>(`/api/adventures/${encodeURIComponent(id)}/campaign`, {
    ...json("POST", input),
    // Large adventures with monsters convert many tokens on the server.
    signal: AbortSignal.timeout(300_000),
  });
  return { campaign: result.campaign, monsters: result.monsters ?? null };
}
