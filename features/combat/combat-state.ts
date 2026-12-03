import { takesTurn, type ZeroHpPolicy } from "../../domain/combat.ts";
import { emptyRuntime } from "../../domain/combat-runtime.ts";
import type { Combat, Combatant } from "../../domain/types.ts";

/**
 * Pure state rules for the Combat screen: editing the unsaved encounter, the
 * local hit point undo, row selection and the stored turn preference. Kept
 * free of React so the unit tests cover them directly.
 */

export type HitPointState = Pick<Combatant, "hitPoints" | "runtime">;

/** The last unsaved damage or healing, so it can be taken back. */
export type HitPointUndo = {
  id: string;
  before: HitPointState;
  after: HitPointState;
};

export type EncounterAction = "rounds" | "monsters" | "combat";

export function hitPointState(combatant: Combatant): HitPointState {
  return {
    hitPoints: combatant.hitPoints,
    runtime: combatant.runtime ?? emptyRuntime(),
  };
}

const sameHitPoints = (a: HitPointState, b: HitPointState) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Applies `values` to one combatant of the unsaved encounter. */
export function patchCombatant(
  combat: Combat,
  id: string,
  values: Partial<Combatant>,
): Combat {
  return {
    ...combat,
    combatants: combat.combatants.map((item) =>
      item.id === id ? { ...item, ...values } : item,
    ),
  };
}

/** The encounter without one combatant, back at the first turn. */
export function withoutCombatant(combat: Combat, id: string): Combat {
  return {
    ...combat,
    combatants: combat.combatants.filter((item) => item.id !== id),
    turn: 0,
  };
}

/**
 * Records a damage or healing change, or returns null when it changed
 * nothing (for example healing a combatant already at full health).
 */
export function recordHitPointChange(
  combatant: Combatant,
  after: HitPointState,
): HitPointUndo | null {
  const before = hitPointState(combatant);
  return sameHitPoints(after, before)
    ? null
    : { id: combatant.id, before, after };
}

/** Whether `undo` still describes the combatant's current hit points. */
export function canUndoHitPoints(
  undo: HitPointUndo | null,
  combatant: Combatant | undefined,
): boolean {
  return (
    !!undo &&
    !!combatant &&
    undo.id === combatant.id &&
    sameHitPoints(undo.after, hitPointState(combatant))
  );
}

/**
 * Restores the hit points from before the last change, unless the combatant
 * has been changed again since (then the encounter is returned unchanged).
 */
export function undoHitPointChange(combat: Combat, undo: HitPointUndo): Combat {
  return {
    ...combat,
    combatants: combat.combatants.map((item) =>
      item.id === undo.id && sameHitPoints(hitPointState(item), undo.after)
        ? { ...item, ...undo.before }
        : item,
    ),
  };
}

/** Concentration save DC for `damage`: half the damage, at least 10. */
export function concentrationDc(damage: number): number {
  return Math.max(10, Math.floor(damage / 2));
}

/** Remaining hit points as a 0–100 percentage for the health bar. */
export function hitPointPercent(combatant: Combatant): number {
  return combatant.maximumHitPoints > 0
    ? Math.max(
        0,
        Math.min(100, (combatant.hitPoints / combatant.maximumHitPoints) * 100),
      )
    : 0;
}

/** Whether Next turn has anyone to move to under `policy`. */
export function canAdvanceTurn(
  ordered: Combatant[],
  policy: ZeroHpPolicy,
): boolean {
  return ordered.some((entry) => takesTurn(entry, policy));
}

/**
 * The combatant `step` rows away from `selectedId` in turn order, wrapping
 * around at either end. Without a selection it counts from the first row.
 */
export function stepSelection(
  ordered: Combatant[],
  selectedId: string | undefined,
  step: number,
): Combatant | undefined {
  if (!ordered.length) return undefined;
  const index = Math.max(
    0,
    ordered.findIndex(({ id }) => id === selectedId),
  );
  return ordered[
    (((index + step) % ordered.length) + ordered.length) % ordered.length
  ];
}

/** Browser storage key of the 0 HP turn preference for this account and campaign. */
export function turnPolicyKey(userId: string | null, campaignId: string) {
  return `dmct-turn-policy:${JSON.stringify([userId, campaignId])}`;
}

export function readTurnPolicy(
  storage: Pick<Storage, "getItem">,
  key: string,
): ZeroHpPolicy {
  try {
    const value = storage.getItem(key);
    if (value === "include-players" || value === "include-all") return value;
  } catch {}
  return "skip-all";
}

/** Wording of the confirmation for each Encounter actions menu entry. */
export const ENCOUNTER_ACTIONS: Record<
  EncounterAction,
  { title: string; description: string }
> = {
  rounds: {
    title: "Reset rounds?",
    description:
      "Return to round 1 and the first living combatant. HP and conditions remain unchanged.",
  },
  monsters: {
    title: "Clear monsters?",
    description:
      "Remove all monsters and return to round 1. Players and NPCs remain.",
  },
  combat: {
    title: "Clear combat?",
    description:
      "Remove every combatant and return to round 1. Campaign and Bestiary records remain unchanged.",
  },
};

/** Row colours for each kind of combatant. */
export function combatantKindClasses(kind: Combatant["kind"]) {
  return kind === "player"
    ? {
        background: "bg-emerald-500/10",
        text: "text-emerald-300",
        dot: "bg-emerald-400",
      }
    : kind === "monster"
      ? { background: "bg-red-500/10", text: "text-red-300", dot: "bg-red-400" }
      : {
          background: "bg-blue-500/10",
          text: "text-blue-300",
          dot: "bg-blue-400",
        };
}
