import { z } from "zod";
import { apiJson } from "../http/http.ts";
import { parseInput } from "../http/validation.ts";
import {
  findRulesReference,
  listConditionRules,
  rulesReferenceStatus,
  searchRulesReference,
} from "../reference/rules-source.ts";
import type { RouteInput } from "./route-table.ts";

const kind = z.enum(["spell", "item", "condition"]);
const edition = z.enum(["2014", "2024", "all"]).default("2024");
const optionalText = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((value) => value || undefined);

const searchQuery = z.object({
  q: z.string().max(200).default(""),
  kind: kind.optional(),
  edition,
  level: z.coerce.number().int().min(0).max(9).optional(),
  school: z
    .string()
    .regex(/^[A-Z]$/)
    .optional(),
  class: optionalText,
  rarity: optionalText,
  type: optionalText,
});

const entryQuery = z.object({
  kind,
  name: z.string().trim().min(1).max(200),
  source: optionalText,
  edition,
});

const params = (url: URL) =>
  Object.fromEntries([...url.searchParams].filter(([, value]) => value !== ""));

/** Whether the local copy has spells/items/conditions, their counts and the filter choices. */
export async function referenceStatus() {
  return apiJson(await rulesReferenceStatus());
}

/** `?q=&kind=&edition=&level=&school=&class=&rarity=&type=`: up to 100 summaries, best first. */
export async function searchReference({ url }: RouteInput) {
  const query = parseInput(searchQuery, params(url));
  return apiJson(
    await searchRulesReference({
      q: query.q,
      kind: query.kind,
      edition: query.edition,
      level: query.level,
      school: query.school,
      className: query.class,
      rarity: query.rarity,
      type: query.type,
    }),
  );
}

/** `?kind=&name=&source=&edition=`: one entry with its rules text; 404 when it is not in the copy. */
export async function referenceEntry({ url }: RouteInput) {
  const query = parseInput(entryQuery, params(url));
  const entry = await findRulesReference(
    query.kind,
    query.name,
    query.source,
    query.edition,
  );
  if (!entry)
    return apiJson(
      { error: `No ${query.kind} named “${query.name}” in the local copy.` },
      404,
    );
  return apiJson({ entry });
}

/** `?edition=`: every condition and status with its rules text, for Combat. */
export async function referenceConditions({ url }: RouteInput) {
  const query = parseInput(z.object({ edition }), params(url));
  return apiJson(await listConditionRules(query.edition));
}
