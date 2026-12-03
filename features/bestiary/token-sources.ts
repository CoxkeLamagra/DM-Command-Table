import { monsterTokenUrl } from "@/domain/token-print";
import type { Monster } from "@/domain/types";
import { getMonster } from "@/features/shared/api/bestiary";
import type { TokenSource } from "./token-print-dialog";

/** A Bestiary monster as a line of the token print view. */
export function tokenSource(monster: Monster, count: number): TokenSource {
  return {
    key: monster.id,
    name: monster.name,
    type: monster.type,
    tokenUrl: monsterTokenUrl(monster),
    count,
  };
}

/** Bestiary monsters by id, `count` copies each, in the order given. */
export async function bestiaryTokenSources(
  campaignId: string,
  ids: string[],
  count = 1,
): Promise<TokenSource[]> {
  const monsters = await Promise.all(
    ids.map((id) => getMonster(campaignId, id)),
  );
  return monsters.map((monster) => tokenSource(monster, count));
}

/**
 * Fills in the token image and size of token groups (from a combat or the
 * prepared encounters) that lack one, from their Bestiary entry. A monster
 * that cannot be read keeps what the group had.
 */
export function withBestiaryTokens<
  T extends { monsterId: string | null; type: string; tokenUrl?: string },
>(campaignId: string, groups: T[]): Promise<T[]> {
  return Promise.all(
    groups.map(async (group) => {
      if ((group.tokenUrl && group.type) || !group.monsterId) return group;
      const monster = await getMonster(campaignId, group.monsterId).catch(
        () => null,
      );
      return monster
        ? {
            ...group,
            type: group.type || monster.type,
            tokenUrl: group.tokenUrl ?? monsterTokenUrl(monster),
          }
        : group;
    }),
  );
}
