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
  }[];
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

/** Creates a new campaign from an adventure: one session per "session" chapter. */
export async function createAdventureCampaign(
  id: string,
  input: {
    name: string;
    chapters: { index: number; role: AdventureChapterRole }[];
  },
): Promise<Campaign> {
  return (
    await requestJson<{ campaign: Campaign }>(
      `/api/adventures/${encodeURIComponent(id)}/campaign`,
      { ...json("POST", input), signal: AbortSignal.timeout(120_000) },
    )
  ).campaign;
}
