import type { FiveEToolsMonster } from "../../domain/fiveetools.ts";
import { catalogueTokenUrl, catalogueUrl } from "../../domain/catalogue-url.ts";
import { fetchCatalogue, readCatalogueBody } from "./catalogue-download.ts";
type CachedToken = { promise: Promise<Blob | null>; size: number };
const cache = new Map<string, CachedToken>();
let cachedBytes = 0;
function evict(url: string) {
  cachedBytes -= cache.get(url)?.size ?? 0;
  cache.delete(url);
}
const LOCAL_IMAGE = "/api/bestiary-catalogue/image?path=";
/**
 * Token address for a monster found in the server's local 5etools copy. The
 * server serves it from its `img/` folder when present; otherwise
 * `downloadMonsterToken` falls back to the same image on dnd5e.lamagra.link.
 */
export function localCatalogueTokenUrl(
  monster: FiveEToolsMonster,
): string | undefined {
  const remote = catalogueTokenUrl(monster);
  if (!remote) return;
  const relative = decodeURIComponent(new URL(remote).pathname).slice(
    "/img/".length,
  );
  return `${LOCAL_IMAGE}${encodeURIComponent(relative)}`;
}
async function downloadLocalToken(url: string): Promise<Blob | null> {
  const relative = decodeURIComponent(url.slice(LOCAL_IMAGE.length));
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      credentials: "same-origin",
      redirect: "error",
    });
    const { bytes, type } = await readCatalogueBody(response, 2 * 1024 * 1024, [
      "image/webp",
      "image/png",
      "image/jpeg",
    ]);
    return new Blob([bytes], { type });
  } catch {
    try {
      return await downloadMonsterToken(
        catalogueUrl(
          `/img/${relative.split("/").map(encodeURIComponent).join("/")}`,
        ),
      );
    } catch {
      return null;
    }
  }
}
export function downloadMonsterToken(url: string): Promise<Blob | null> {
  const cached = cache.get(url);
  if (cached) return cached.promise;
  if (cache.size >= 32) evict(cache.keys().next().value!);
  const entry: CachedToken = { promise: Promise.resolve(null), size: 0 };
  entry.promise = (async () => {
    if (url.startsWith(LOCAL_IMAGE)) return downloadLocalToken(url);
    try {
      const parsed = new URL(catalogueUrl(url));
      if (!parsed.pathname.startsWith("/img/")) return null;
      const response = await fetchCatalogue(url, 10000);
      const { bytes, type } = await readCatalogueBody(
        response,
        2 * 1024 * 1024,
        ["image/webp", "image/png", "image/jpeg"],
      );
      return new Blob([bytes], { type });
    } catch {
      return null;
    }
  })().then((blob) => {
    if (cache.get(url) === entry) {
      if (!blob)
        evict(url); // Transient failures remain retryable.
      else {
        entry.size = blob.size;
        cachedBytes += blob.size;
        while (cachedBytes > 16 * 1024 * 1024)
          evict(cache.keys().next().value!);
      }
    }
    return blob;
  });
  cache.set(url, entry);
  return entry.promise;
}
