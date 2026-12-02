import type { FiveEToolsMonster } from "../../domain/fiveetools.ts";
import { parseCatalogueEntries } from "../../domain/fiveetools-catalogue.ts";

export type ServerCatalogueStatus = { available: boolean; monsters: number };

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    credentials: "same-origin",
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
      : AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw new Error("The local 5etools copy could not be searched.");
  return (await response.json()) as T;
}

/** Whether this server has a local 5etools copy (`/opt/5etools-src` by default). */
export async function loadServerCatalogueStatus(
  signal?: AbortSignal,
): Promise<ServerCatalogueStatus> {
  const status = await get<Partial<ServerCatalogueStatus>>(
    "/api/bestiary-catalogue",
    signal,
  );
  return {
    available: status.available === true,
    monsters: Number(status.monsters) || 0,
  };
}

/** Search the server's local copy; the browser never contacts another site. */
export async function searchServerCatalogue(
  query: string,
  signal?: AbortSignal,
): Promise<{ available: boolean; monsters: FiveEToolsMonster[] }> {
  if (query.trim().length < 2) return { available: true, monsters: [] };
  const body = await get<{ available?: boolean; monster?: unknown }>(
    `/api/bestiary-catalogue/search?${new URLSearchParams({ q: query.trim() })}`,
    signal,
  );
  return {
    available: body.available === true,
    monsters: Array.isArray(body.monster)
      ? parseCatalogueEntries(body.monster)
      : [],
  };
}
