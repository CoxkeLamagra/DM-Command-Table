import { z } from "zod";
import {
  buildAdventureCampaign,
  previewAdventure,
} from "../adventures/adventure-campaign.ts";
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

/** Chapters of one adventure with their default roles and sections. */
export async function getAdventure({ params }: RouteInput) {
  const file = await readLocalAdventure(params.id);
  return file ? apiJson(previewAdventure(file)) : notFound();
}

const createSchema = z.object({
  name: z.string().trim().max(120).optional(),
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

/** Creates a new campaign owned by the caller from one adventure. */
export async function createAdventureCampaign({
  request,
  database,
  context,
  params,
}: RouteInput) {
  const input = parseInput(createSchema, await jsonBody(request));
  const file = await readLocalAdventure(params.id);
  if (!file) return notFound();
  const campaign = importCampaign(
    database,
    context.userId,
    buildAdventureCampaign(file, input.chapters, input.name),
    { keepName: true },
  );
  return apiJson({ campaign }, 201);
}
