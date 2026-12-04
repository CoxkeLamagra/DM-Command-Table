"use client";

import { useSyncExternalStore } from "react";
import type {
  EditionFilter,
  ReferenceKind,
  ReferenceLink,
} from "@/domain/rules-reference";

/**
 * The rules lookup's per-browser preferences: which rules edition to show
 * (2024 by default) and the pinned favourites. Kept in localStorage like the
 * sidebar and Combat turn preferences.
 */
const EDITION_KEY = "dmct-rules-edition";
const FAVOURITES_KEY = "dmct-reference-favourites";
const MAX_FAVOURITES = 100;

export type Favourite = Required<Pick<ReferenceLink, "kind" | "name">> & {
  source?: string;
};

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const storage = (event: StorageEvent) => {
    if (event.key === EDITION_KEY || event.key === FAVOURITES_KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", storage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", storage);
  };
};
const notify = () => {
  cache = null;
  for (const listener of listeners) listener();
};

type Preferences = { edition: EditionFilter; favourites: Favourite[] };
const DEFAULTS: Preferences = { edition: "2024", favourites: [] };
let cache: Preferences | null = null;

const KINDS: ReferenceKind[] = ["spell", "item", "condition"];

export function parseFavourites(value: string | null): Favourite[] {
  try {
    const parsed = JSON.parse(value ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Favourite =>
          !!item &&
          typeof item === "object" &&
          KINDS.includes((item as Favourite).kind) &&
          typeof (item as Favourite).name === "string" &&
          ((item as Favourite).source === undefined ||
            typeof (item as Favourite).source === "string"),
      )
      .slice(0, MAX_FAVOURITES)
      .map(({ kind, name, source }) => ({ kind, name, source }));
  } catch {
    return [];
  }
}

function read(): Preferences {
  if (cache) return cache;
  try {
    const edition = localStorage.getItem(EDITION_KEY);
    cache = {
      edition:
        edition === "2014" || edition === "2024" || edition === "all"
          ? edition
          : "2024",
      favourites: parseFavourites(localStorage.getItem(FAVOURITES_KEY)),
    };
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

export function useReferencePreferences(): Preferences {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}

export function setRulesEdition(edition: EditionFilter): void {
  try {
    localStorage.setItem(EDITION_KEY, edition);
  } catch {
    // Persistence is optional.
  }
  notify();
}

export const sameEntry = (a: Favourite, b: Favourite) =>
  a.kind === b.kind &&
  a.name.toLowerCase() === b.name.toLowerCase() &&
  (a.source ?? "").toLowerCase() === (b.source ?? "").toLowerCase();

export function toggleFavourite(entry: Favourite): void {
  const current = read().favourites;
  const next = current.some((item) => sameEntry(item, entry))
    ? current.filter((item) => !sameEntry(item, entry))
    : [...current, entry].slice(-MAX_FAVOURITES);
  try {
    localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
  } catch {
    // Persistence is optional.
  }
  notify();
}
