import { deriveCombatStats } from "../domain/monster-stats.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  displayName,
  makeCombatant,
  selectionAdditions,
  turnOrder,
} from "../features/combat/combat-roster.ts";
import type { Combat, Monster, Player } from "../domain/types.ts";

const player = (id: string, values: Partial<Player> = {}): Player => ({
  kind: "player",
  id,
  campaignId: "c",
  name: id,
  race: "",
  className: "",
  level: null,
  hitPoints: null,
  armorClass: null,
  notes: `${id} notes`,
  revision: 1,
  createdAt: "",
  updatedAt: "",
  ...values,
});
const goblin: Monster = {
  id: "goblin",
  campaignId: "c",
  name: "Goblin",
  type: "humanoid",
  challengeRating: "1/4",
  armorClass: 15,
  hitPoints: 7,
  speed: "30 ft.",
  abilityScores: null,
  combatStats: deriveCombatStats({
    challengeRating: "1/4",
    abilityScores: null,
    stats: "",
    abilities: "",
  }),
  stats: "",
  abilities: "",
  spells: "",
  notes: "",
  spellSlots: [],
  source: "MM",
  favorite: false,
  tags: [],
  revision: 1,
  createdAt: "",
  updatedAt: "",
};

function combat(combatants: Combat["combatants"] = []): Combat {
  return { combatants } as unknown as Combat;
}

test("turn order sorts by initiative, then insertion order", () => {
  const first = {
    ...makeCombatant("A", "player", 0, 1, 1, null, null, null),
    initiative: 12,
  };
  const second = {
    ...makeCombatant("B", "npc", 1, 1, 1, null, null, 1),
    initiative: 18,
  };
  const third = {
    ...makeCombatant("C", "npc", 2, 1, 1, null, null, 2),
    initiative: 12,
  };
  assert.deepEqual(
    turnOrder(combat([first, second, third])).map(({ name }) => name),
    ["B", "A", "C"],
  );
  assert.deepEqual(turnOrder(null), []);
  assert.equal(displayName(second), "B #1");
  assert.equal(displayName({ ...first, displayNumber: 3 }), "A");
});

test("a picker selection adds new players, numbered monster copies and a single-use combatant", () => {
  const existingPlayer = makeCombatant(
    "Ann",
    "player",
    0,
    20,
    14,
    "ann",
    null,
    null,
  );
  const existingGoblin = makeCombatant(
    "Goblin",
    "monster",
    1,
    7,
    15,
    null,
    "goblin",
    2,
  );
  const existingNpc = makeCombatant("Guard", "npc", 2, 11, 16, null, null, 4);
  const additions = selectionAdditions(
    combat([existingPlayer, existingGoblin, existingNpc]),
    [
      player("ann"),
      player("bob", { hitPoints: 30, armorClass: 17, kind: "npc" }),
      player("cy"),
    ],
    [goblin],
    {
      playerIds: ["ann", "bob", "cy"],
      monsters: [
        { id: "goblin", quantity: 2 },
        { id: "missing", quantity: 1 },
      ],
      singleUse: { name: "Bandit", kind: "npc", hitPoints: 11, armorClass: 12 },
    },
  );
  assert.deepEqual(
    additions.map((item) => [
      item.name,
      item.kind,
      item.sortOrder,
      item.hitPoints,
      item.armorClass,
      item.displayNumber,
      item.playerId,
      item.monsterId,
      item.notes,
    ]),
    [
      ["bob", "npc", 3, 30, 17, null, "bob", null, "bob notes"],
      ["cy", "player", 4, 10, 10, null, "cy", null, "cy notes"],
      ["Goblin", "monster", 5, 7, 15, 3, null, "goblin", ""],
      ["Goblin", "monster", 6, 7, 15, 4, null, "goblin", ""],
      ["Bandit", "npc", 7, 11, 12, 5, null, null, ""],
    ],
  );
  assert.equal(additions[2].snapshot?.name, "Goblin");
  assert.equal(new Set(additions.map(({ id }) => id)).size, additions.length);
  const single = selectionAdditions(combat(), [], [], {
    playerIds: [],
    monsters: [],
    singleUse: { name: "Hero", kind: "player", hitPoints: 9, armorClass: 11 },
  });
  assert.equal(single[0].displayNumber, null);
});
