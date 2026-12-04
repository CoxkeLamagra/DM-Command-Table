import type {
  EditionFilter,
  ReferenceDetail,
  ReferenceFacets,
  ReferenceKind,
  ReferenceSummary,
} from "@/domain/rules-reference";
import { requestJson } from "./transport";

export type ReferenceStatus = {
  available: boolean;
  spells: number;
  items: number;
  conditions: number;
  facets: ReferenceFacets;
};

export type ReferenceSearch = {
  q: string;
  kind?: ReferenceKind;
  edition: EditionFilter;
  level?: number;
  school?: string;
  class?: string;
  rarity?: string;
  type?: string;
};

const query = (values: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== "")
      .map(([key, value]) => [key, String(value)]),
  ).toString();

/** Whether the server's local 5etools copy has spells, items and conditions. */
export function loadReferenceStatus(): Promise<ReferenceStatus> {
  return requestJson("/api/reference");
}

/** Spells, items and conditions matching the text and filters, best first. */
export function searchReference(
  search: ReferenceSearch,
  signal?: AbortSignal,
): Promise<{ available: boolean; results: ReferenceSummary[]; total: number }> {
  return requestJson(`/api/reference/search?${query(search)}`, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(30_000)])
      : undefined,
  });
}

/** One spell, item or condition with its rules text. */
export async function loadReferenceEntry(
  kind: ReferenceKind,
  name: string,
  source: string | undefined,
  edition: EditionFilter,
): Promise<ReferenceDetail> {
  return (
    await requestJson<{ entry: ReferenceDetail }>(
      `/api/reference/entry?${query({ kind, name, source, edition })}`,
    )
  ).entry;
}

/** Every condition and status with its rules text. */
export async function loadConditionRules(
  edition: EditionFilter,
): Promise<ReferenceDetail[]> {
  return (
    await requestJson<{ conditions: ReferenceDetail[] }>(
      `/api/reference/conditions?${query({ edition })}`,
    )
  ).conditions;
}
