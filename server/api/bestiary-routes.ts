import { parseInput } from "../http/validation.ts";
import { z } from "zod";
import { createBestiaryRepository } from "../bestiary/bestiary-repository.ts";
import {
  localCatalogueStatus,
  readLocalCatalogueImage,
  searchLocalCatalogue,
} from "../bestiary/fiveetools-source.ts";
import { apiJson, jsonBody } from "../http/http.ts";
import { monsterSchema } from "../http/schemas.ts";
import { revisionedMonster } from "./route-schemas.ts";
import type { RouteInput } from "./route-table.ts";

/** Full list, or 100-record summary pages with `?view=summary&after=&q=`. */
export function listMonsters({
  database,
  context,
  campaignId,
  url,
}: RouteInput) {
  const bestiary = createBestiaryRepository(database);
  if (url.searchParams.get("view") === "summary") {
    const after = url.searchParams.get("after") ?? "";
    if (after && !z.uuid().safeParse(after).success)
      return apiJson({ error: "Invalid page cursor." }, 400);
    return apiJson(
      bestiary.summaries(
        campaignId,
        context.userId,
        after,
        url.searchParams.get("q") ?? "",
      ),
    );
  }
  return apiJson({ monsters: bestiary.list(campaignId, context.userId) });
}

export function getMonster({
  database,
  context,
  campaignId,
  params,
}: RouteInput) {
  return apiJson({
    monster: createBestiaryRepository(database).get(
      campaignId,
      context.userId,
      params.id,
    ),
  });
}

export async function createMonster({
  request,
  database,
  context,
  campaignId,
}: RouteInput) {
  const { catalogueImport, ...input } = parseInput(
    monsterSchema.extend({ catalogueImport: z.boolean().default(false) }),
    await jsonBody(request),
  );
  return apiJson(
    {
      monster: createBestiaryRepository(database).create(
        campaignId,
        context.userId,
        input,
        catalogueImport,
      ),
    },
    201,
  );
}

export async function updateMonster({
  request,
  database,
  context,
  campaignId,
  params,
}: RouteInput) {
  const { revision, catalogueImport, ...input } = parseInput(
    revisionedMonster.extend({
      catalogueImport: z.boolean().default(false),
    }),
    await jsonBody(request),
  );
  return apiJson({
    monster: createBestiaryRepository(database).update(
      campaignId,
      context.userId,
      params.id,
      revision,
      input,
      catalogueImport,
    ),
  });
}

export function deleteMonster({
  database,
  context,
  campaignId,
  params,
}: RouteInput) {
  createBestiaryRepository(database).delete(
    campaignId,
    context.userId,
    params.id,
  );
  return apiJson({ deleted: true });
}

/** Whether the server has a local 5etools copy, and how many monsters it indexes. */
export async function localCatalogue() {
  return apiJson(await localCatalogueStatus());
}

/** `?q=` search of the local 5etools copy: `{ available, monster: raw5etoolsRecord[] }`. */
export async function searchLocalCatalogueRoute({ url }: RouteInput) {
  return apiJson(await searchLocalCatalogue(url.searchParams.get("q") ?? ""));
}

/** `?path=` image below the local copy's `img/` folder; 404 when it is absent. */
export async function localCatalogueImage({ url }: RouteInput) {
  const image = await readLocalCatalogueImage(
    url.searchParams.get("path") ?? "",
  );
  if (!image)
    return apiJson({ error: "Image not found in the local catalogue." }, 404);
  return new Response(new Uint8Array(image.bytes), {
    headers: {
      "content-type": image.type,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
