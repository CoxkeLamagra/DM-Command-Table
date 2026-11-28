import {
  emptyRuntime,
  runtimeForSnapshot,
  snapshotMonster,
} from "../../domain/combat-runtime.ts";
import type { Combat, Combatant, Monster, Player } from "../../domain/types.ts";
import type { CombatantSelection } from "../shared/combatant-picker.tsx";

/**
 * Pure combat-roster rules for the Combat screen: turn order, display names
 * and the combatants a picker selection adds. Kept free of React so the unit
 * tests cover them directly.
 */

/** Combatants in turn order: highest initiative first, then insertion order. */
export function turnOrder(combat: Combat | null): Combatant[] {
  return combat
    ? [...combat.combatants].sort(
        (a, b) => b.initiative - a.initiative || a.sortOrder - b.sortOrder,
      )
    : [];
}

/** Name with its number, e.g. "Goblin #2"; players are never numbered. */
export function displayName(item: Combatant): string {
  return `${item.name}${item.kind !== "player" && item.displayNumber ? ` #${item.displayNumber}` : ""}`;
}

export function makeCombatant(
  name: string,
  kind: Combatant["kind"],
  sortOrder: number,
  hp: number,
  ac: number,
  playerId: string | null,
  monsterId: string | null,
  displayNumber: number | null,
  snapshot: Combatant["snapshot"] = null,
): Combatant {
  return {
    id: crypto.randomUUID(),
    playerId,
    monsterId,
    name,
    displayNumber,
    kind,
    notes: "",
    initiative: 10,
    hitPoints: hp,
    maximumHitPoints: hp,
    armorClass: ac,
    sortOrder,
    conditions: [],
    snapshot,
    runtime: snapshot ? runtimeForSnapshot(snapshot) : emptyRuntime(),
    revision: 1,
  };
}

/**
 * The combatants a picker selection adds to `combat`, in this order: Players
 * not already in combat, then each monster's copies, then the single-use
 * combatant. Monster copies continue that monster's numbering; single-use
 * NPCs and monsters continue the numbering of other single-use entries.
 * `monsters` holds the full details of the selected Bestiary entries.
 */
export function selectionAdditions(
  combat: Combat,
  players: readonly Player[],
  monsters: readonly Monster[],
  selection: CombatantSelection,
): Combatant[] {
  const additions: Combatant[] = [];
  const nextSortOrder = () => combat.combatants.length + additions.length;
  for (const player of players.filter(
    ({ id }) =>
      selection.playerIds.includes(id) &&
      !combat.combatants.some((item) => item.playerId === id),
  )) {
    const hp = player.hitPoints ?? 10;
    additions.push({
      ...makeCombatant(
        player.name,
        player.kind ?? "player",
        nextSortOrder(),
        hp,
        player.armorClass ?? 10,
        player.id,
        null,
        null,
      ),
      notes: player.notes,
    });
  }
  for (const selectedMonster of selection.monsters) {
    const monster = monsters.find(({ id }) => id === selectedMonster.id);
    if (!monster) continue;
    for (let copy = 0; copy < selectedMonster.quantity; copy++) {
      const numbers = [...combat.combatants, ...additions]
        .filter((item) => item.monsterId === monster.id)
        .map(({ displayNumber }) => displayNumber ?? 0);
      additions.push(
        makeCombatant(
          monster.name,
          "monster",
          nextSortOrder(),
          monster.hitPoints,
          monster.armorClass,
          null,
          monster.id,
          Math.max(0, ...numbers) + 1,
          snapshotMonster(monster),
        ),
      );
    }
  }
  if (selection.singleUse) {
    const value = selection.singleUse;
    const number =
      value.kind === "player"
        ? null
        : Math.max(
            0,
            ...[...combat.combatants, ...additions]
              .filter(
                (item) =>
                  item.kind === value.kind && !item.monsterId && !item.playerId,
              )
              .map((item) => item.displayNumber ?? 0),
          ) + 1;
    additions.push(
      makeCombatant(
        value.name,
        value.kind,
        nextSortOrder(),
        value.hitPoints,
        value.armorClass,
        null,
        null,
        number,
      ),
    );
  }
  return additions;
}
