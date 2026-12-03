import assert from "node:assert/strict";
import test from "node:test";
import { applyHitPointChange } from "../domain/combat-runtime.ts";
import { makeCombatant } from "../features/combat/combat-roster.ts";
import {
  ENCOUNTER_ACTIONS,
  canAdvanceTurn,
  canUndoHitPoints,
  combatantKindClasses,
  concentrationDc,
  hitPointPercent,
  patchCombatant,
  readTurnPolicy,
  recordHitPointChange,
  stepSelection,
  turnPolicyKey,
  undoHitPointChange,
  withoutCombatant,
} from "../features/combat/combat-state.ts";
import type { Combat, Combatant } from "../domain/types.ts";

const hero = (name: string, hp = 20, kind: Combatant["kind"] = "player") =>
  makeCombatant(name, kind, 0, hp, 12, null, null, null);

function encounter(...combatants: Combatant[]): Combat {
  return { combatants, turn: 1, round: 2 } as unknown as Combat;
}

test("patching and removing combatants leaves the others untouched", () => {
  const [a, b] = [hero("A"), hero("B")];
  const combat = encounter(a, b);
  const patched = patchCombatant(combat, b.id, { initiative: 18 });
  assert.equal(patched.combatants[1].initiative, 18);
  assert.equal(patched.combatants[0], a);
  assert.equal(combat.combatants[1].initiative, 10, "input is not mutated");

  const removed = withoutCombatant(combat, a.id);
  assert.deepEqual(
    removed.combatants.map(({ name }) => name),
    ["B"],
  );
  assert.equal(removed.turn, 0);
  assert.equal(removed.round, 2);
});

test("damage can be undone until the combatant changes again", () => {
  const target = hero("Ann", 20);
  const after = applyHitPointChange(target, 5, "damage");
  const change = recordHitPointChange(target, after);
  assert.ok(change);
  assert.equal(change.before.hitPoints, 20);
  assert.equal(change.after.hitPoints, 15);

  const damaged = patchCombatant(encounter(target), target.id, after);
  assert.equal(canUndoHitPoints(change, damaged.combatants[0]), true);
  assert.equal(canUndoHitPoints(change, hero("Other")), false);
  assert.equal(canUndoHitPoints(null, damaged.combatants[0]), false);
  assert.equal(canUndoHitPoints(change, undefined), false);

  const restored = undoHitPointChange(damaged, change);
  assert.equal(restored.combatants[0].hitPoints, 20);

  // Edited again after the damage: undo no longer applies.
  const edited = patchCombatant(damaged, target.id, { hitPoints: 3 });
  assert.equal(canUndoHitPoints(change, edited.combatants[0]), false);
  assert.equal(undoHitPointChange(edited, change).combatants[0].hitPoints, 3);
});

test("a change that alters nothing is not recorded", () => {
  const full = hero("Full", 10);
  assert.equal(
    recordHitPointChange(full, applyHitPointChange(full, 4, "heal")),
    null,
  );
});

test("concentration DC and health bar", () => {
  assert.equal(concentrationDc(5), 10);
  assert.equal(concentrationDc(21), 10);
  assert.equal(concentrationDc(22), 11);
  assert.equal(concentrationDc(45), 22);

  assert.equal(hitPointPercent({ ...hero("A", 20), hitPoints: 5 }), 25);
  assert.equal(hitPointPercent({ ...hero("A", 20), hitPoints: 30 }), 100);
  assert.equal(hitPointPercent({ ...hero("A", 20), hitPoints: -4 }), 0);
  assert.equal(hitPointPercent({ ...hero("A", 0), hitPoints: 0 }), 0);
});

test("next turn needs someone who still takes a turn under the 0 HP policy", () => {
  const downPlayer = { ...hero("P"), hitPoints: 0 };
  const downMonster = { ...hero("M", 7, "monster"), hitPoints: 0 };
  assert.equal(canAdvanceTurn([], "include-all"), false);
  assert.equal(canAdvanceTurn([downPlayer, downMonster], "skip-all"), false);
  assert.equal(
    canAdvanceTurn([downPlayer, downMonster], "include-players"),
    true,
  );
  assert.equal(canAdvanceTurn([downMonster], "include-players"), false);
  assert.equal(canAdvanceTurn([downMonster], "include-all"), true);
  assert.equal(canAdvanceTurn([hero("Up")], "skip-all"), true);
});

test("row selection steps through turn order and wraps around", () => {
  const rows = [hero("A"), hero("B"), hero("C")];
  const names = (id: string | undefined, step: number) =>
    stepSelection(rows, id, step)?.name;
  assert.equal(names(rows[0].id, 1), "B");
  assert.equal(names(rows[2].id, 1), "A");
  assert.equal(names(rows[0].id, -1), "C");
  assert.equal(names(undefined, 1), "B");
  assert.equal(names("missing", -1), "C");
  assert.equal(stepSelection([], rows[0].id, 1), undefined);
});

test("the 0 HP turn preference is stored per account and campaign", () => {
  assert.equal(turnPolicyKey("u1", "c1"), 'dmct-turn-policy:["u1","c1"]');
  assert.equal(turnPolicyKey(null, "c1"), 'dmct-turn-policy:[null,"c1"]');
  const storage = (value: string | null) => ({ getItem: () => value });
  assert.equal(readTurnPolicy(storage("include-all"), "k"), "include-all");
  assert.equal(
    readTurnPolicy(storage("include-players"), "k"),
    "include-players",
  );
  assert.equal(readTurnPolicy(storage("nonsense"), "k"), "skip-all");
  assert.equal(readTurnPolicy(storage(null), "k"), "skip-all");
  const blocked = {
    getItem(): string | null {
      throw new Error("storage disabled");
    },
  };
  assert.equal(readTurnPolicy(blocked, "k"), "skip-all");
});

test("every encounter action has confirmation wording and kinds have colours", () => {
  for (const action of ["rounds", "monsters", "combat"] as const) {
    assert.match(ENCOUNTER_ACTIONS[action].title, /\?$/);
    assert.ok(ENCOUNTER_ACTIONS[action].description.length > 20);
  }
  assert.equal(combatantKindClasses("player").dot, "bg-emerald-400");
  assert.equal(combatantKindClasses("monster").dot, "bg-red-400");
  assert.equal(combatantKindClasses("npc").dot, "bg-blue-400");
});
