import type { FiveEToolsMonster } from "./fiveetools.ts";

/** The public 5etools mirror that the Bestiary import and tokens come from. */
export const BESTIARY_BASE = "https://dnd5e.lamagra.link";

export function catalogueUrl(path: string): string {
  const url = new URL(path, BESTIARY_BASE);
  if (
    url.origin !== BESTIARY_BASE ||
    url.username ||
    url.password ||
    !(
      url.pathname === "/search/index.json" ||
      /^\/data\/bestiary\/(?:index|bestiary-[a-z0-9_-]+)\.json$/i.test(
        url.pathname,
      ) ||
      url.pathname.startsWith("/img/")
    )
  )
    throw new Error("Invalid catalogue URL.");
  return url.href;
}

/** Token image on the public mirror for a catalogue monster, if it has one. */
export function catalogueTokenUrl(
  monster: FiveEToolsMonster,
): string | undefined {
  if (monster.tokenUrl || monster.tokenHref) {
    const href =
      monster.tokenUrl ??
      monster.tokenHref?.url ??
      (monster.tokenHref?.path ? `/img/${monster.tokenHref.path}` : undefined);
    if (!href) return;
    try {
      const url = catalogueUrl(href);
      if (new URL(url).pathname.startsWith("/img/")) return url;
    } catch {
      /* Invalid catalogue metadata has no image. */
    }
    return;
  }
  if (!monster.hasToken && !monster.token) return;
  const source = monster.token?.source ?? monster.source;
  const name = (monster.token?.name ?? monster.name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/"/g, "");
  return `${BESTIARY_BASE}/img/bestiary/tokens/${encodeURIComponent(source)}/${encodeURIComponent(name)}.webp`;
}
