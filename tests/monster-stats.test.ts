import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { migrations, runMigrations } from "../db/migrations.ts";
import {
  convertCatalogueMonster,
  type FiveEToolsMonster,
} from "../domain/fiveetools.ts";
import {
  deriveCombatStats,
  isOnlyAbilityScores,
  parseAbilityScores,
  parseChallenge,
  proficiencyForChallenge,
} from "../domain/monster-stats.ts";
import { snapshotMonster, withCombatStats } from "../domain/combat-runtime.ts";
import { createBestiaryRepository } from "../server/bestiary/bestiary-repository.ts";
import { createCampaignRepository } from "../server/campaigns/campaign-repository.ts";
import { createTestDatabase, insertUsers } from "./helpers/database.ts";

// Shapes copied from the 5etools 2014 (MM) and 2024 (XMM) bestiary files.
const goblin2014: FiveEToolsMonster = {
  name: "Goblin",
  source: "MM",
  size: ["S"],
  type: { type: "humanoid", tags: ["goblinoid"] },
  ac: [{ ac: 15, from: ["{@item leather armor|phb}", "{@item shield|phb}"] }],
  hp: { average: 7, formula: "2d6" },
  speed: { walk: 30 },
  str: 8,
  dex: 14,
  con: 10,
  int: 10,
  wis: 8,
  cha: 8,
  skill: { stealth: "+6" },
  passive: 9,
  cr: "1/4",
  action: [
    {
      name: "Scimitar",
      entries: [
        "{@atk mw} {@hit 4} to hit, reach 5 ft., one target. {@h}5 ({@damage 1d6 + 2}) slashing damage.",
      ],
    },
    {
      name: "Shortbow",
      entries: [
        "{@atk rw} {@hit 4} to hit, range 80/320 ft., one target. {@h}5 ({@damage 1d6 + 2}) piercing damage.",
      ],
    },
  ],
};
const dragon2024: FiveEToolsMonster = {
  name: "Adult Red Dragon",
  source: "XMM",
  size: ["H"],
  type: "dragon",
  ac: [19],
  hp: { average: 256, formula: "19d12 + 133" },
  speed: { walk: 40, climb: 40, fly: 80 },
  initiative: { proficiency: 2 },
  str: 27,
  dex: 10,
  con: 25,
  int: 16,
  wis: 13,
  cha: 23,
  save: { dex: "+6", wis: "+7" },
  skill: { perception: "+13", stealth: "+6" },
  passive: 23,
  cr: { cr: "17" },
  action: [
    {
      name: "Rend",
      entries: [
        "{@atkr m} {@hit 14}, reach 10 ft. {@h}13 ({@damage 1d10 + 8}) Slashing damage plus 5 ({@damage 2d4}) Fire damage.",
      ],
    },
    {
      name: "Fire Breath {@recharge 5}",
      entries: [
        "{@actSave dex} {@dc 21}, each creature in a 60-foot Cone. {@actSaveFail} 59 ({@damage 17d6}) Fire damage. {@actSaveSuccess} Half damage.",
      ],
    },
  ],
};

function statsFor(remote: FiveEToolsMonster) {
  const converted = convertCatalogueMonster(remote, () => "id");
  return deriveCombatStats({
    challengeRating: converted.cr,
    abilityScores: converted.abilityScores,
    stats: converted.stats,
    abilities: converted.abilities,
  });
}

test("5etools imports store ability scores as numbers instead of text", () => {
  const converted = convertCatalogueMonster(goblin2014, () => "id");
  assert.deepEqual(converted.abilityScores, {
    str: 8,
    dex: 14,
    con: 10,
    int: 10,
    wis: 8,
    cha: 8,
  });
  assert.equal(converted.stats, "");
});

test("2014 weapon attacks yield to-hit, reach or range and damage dice", () => {
  const stats = statsFor(goblin2014);
  assert.deepEqual(stats.challenge, { rating: "1/4", value: 0.25, xp: 50 });
  assert.equal(stats.proficiencyBonus, 2);
  assert.equal(stats.initiative, 2);
  assert.equal(stats.hitDice, "2d6");
  assert.equal(stats.passivePerception, 9);
  assert.deepEqual(stats.skills, { stealth: 6 });
  assert.deepEqual(stats.actions, [
    {
      name: "Scimitar",
      section: "Actions",
      attack: { kind: "melee", toHit: 4, reach: 5, range: null },
      save: null,
      damage: [{ dice: "1d6+2", average: 5, type: "slashing" }],
      recharge: null,
    },
    {
      name: "Shortbow",
      section: "Actions",
      attack: { kind: "ranged", toHit: 4, reach: null, range: "80/320" },
      save: null,
      damage: [{ dice: "1d6+2", average: 5, type: "piercing" }],
      recharge: null,
    },
  ]);
});

test("2024 stat blocks yield attack rolls, save DCs, recharge and initiative", () => {
  const converted = convertCatalogueMonster(dragon2024, () => "id");
  assert.match(converted.abilities, /Rend — Melee Attack Roll: \+14/);
  assert.match(converted.abilities, /Dexterity Saving Throw: DC 21/);
  assert.match(converted.abilities, /Failure: 59 \(17d6\) Fire damage/);
  const stats = statsFor(dragon2024);
  assert.equal(stats.initiative, 12);
  assert.equal(stats.proficiencyBonus, 6);
  assert.equal(stats.challenge?.xp, 18000);
  assert.equal(stats.hitDice, "19d12+133");
  assert.deepEqual(stats.savingThrows, {
    str: 8,
    dex: 6,
    con: 7,
    int: 3,
    wis: 7,
    cha: 6,
  });
  assert.deepEqual(stats.actions[0].damage, [
    { dice: "1d10+8", average: 13, type: "slashing" },
    { dice: "2d4", average: 5, type: "fire" },
  ]);
  assert.deepEqual(stats.actions[1], {
    name: "Fire Breath",
    section: "Actions",
    attack: null,
    save: { ability: "dex", dc: 21 },
    damage: [{ dice: "17d6", average: 59, type: "fire" }],
    recharge: "5–6",
  });
});

test("hand-written rich text yields the same structure", () => {
  const stats = deriveCombatStats({
    challengeRating: "CR 2",
    abilityScores: null,
    stats: "",
    abilities:
      "<p><strong>Actions</strong></p><p>Claw. Melee Weapon Attack: +5 to hit, reach 5 ft. Hit: 8 (1d10 + 3) slashing damage.</p><p>Poke. Hit: 1 piercing damage.</p>",
  });
  assert.equal(stats.challenge?.xp, 450);
  assert.equal(stats.initiative, null);
  assert.deepEqual(stats.savingThrows, {});
  assert.deepEqual(
    stats.actions.map(({ name, attack, damage, section }) => ({
      name,
      section,
      toHit: attack?.toHit,
      damage: damage.map(({ dice }) => dice),
    })),
    [
      { name: "Claw", section: "Actions", toHit: 5, damage: ["1d10+3"] },
      { name: "Poke", section: "Actions", toHit: undefined, damage: ["1"] },
    ],
  );
});

test("challenge ratings map to XP and proficiency bonus", () => {
  assert.equal(parseChallenge("1/8")?.xp, 25);
  assert.equal(parseChallenge("0.5")?.rating, "1/2");
  assert.equal(parseChallenge("13 (14 in lair)")?.xp, 10000);
  assert.equal(parseChallenge("—"), null);
  assert.equal(parseChallenge("31"), null);
  assert.deepEqual(
    [0, 0.25, 4, 5, 8, 9, 17, 30].map(proficiencyForChallenge),
    [2, 2, 2, 3, 3, 4, 6, 9],
  );
  const harmless = deriveCombatStats({
    challengeRating: "0",
    abilityScores: null,
    stats: "",
    abilities: "",
  });
  assert.equal(harmless.challenge?.xp, 0);
});

test("legacy ability text parses only when all six scores are present", () => {
  assert.deepEqual(
    parseAbilityScores("<p>STR 18 DEX 12 CON 16 INT 6 WIS 11 CHA 8</p>"),
    { str: 18, dex: 12, con: 16, int: 6, wis: 11, cha: 8 },
  );
  assert.equal(parseAbilityScores("STR 18 DEX 12"), null);
  assert.equal(
    isOnlyAbilityScores("STR 8  DEX 14  CON 10  INT 10  WIS 8  CHA 8"),
    true,
  );
  assert.equal(
    isOnlyAbilityScores(
      "STR 8 DEX 14 CON 10 INT 10 WIS 8 CHA 8 (shapechanged)",
    ),
    false,
  );
  assert.equal(
    isOnlyAbilityScores("STR 8 DEX 14 (+2) CON 10 INT 10 WIS 8 (−1) CHA 8"),
    true,
  );
  // Only a signed number in brackets is a modifier, not "(x5)".
  assert.equal(
    isOnlyAbilityScores("STR 8 DEX 14 CON 10 INT 10 WIS 8 CHA 8 (x5)"),
    false,
  );
});

test("huge pasted stat text is parsed in linear time", () => {
  const huge = 1_000_000;
  for (const abilities of [
    `Skills: ${"ab ".repeat(huge / 3)}`,
    `Saving throws: ${"str ".repeat(huge / 4)}`,
    `Bite. ${"1".repeat(huge)}`,
  ]) {
    const started = performance.now();
    deriveCombatStats({
      challengeRating: "1",
      abilityScores: null,
      stats: "",
      abilities,
    });
    // Quadratic scanning took minutes here; linear takes milliseconds.
    assert.ok(performance.now() - started < 2000, abilities.slice(0, 20));
  }
  const stats = deriveCombatStats({
    challengeRating: "1",
    abilityScores: null,
    stats: "",
    abilities:
      "Skills: Perception +4, Stealth +6\nBite. Melee Attack Roll: +4, reach 5 ft. Hit: 12345 (2d6 + 2) piercing damage.",
  });
  assert.deepEqual(stats.skills, { perception: 4, stealth: 6 });
  assert.equal(stats.actions[0]?.damage[0]?.average, 12345);
});

test("old combat snapshots gain structured stats from their text", () => {
  const snapshot = withCombatStats(
    snapshotMonster({
      name: "Goblin",
      hitPoints: 7,
      armorClass: 15,
      challengeRating: "1/4",
      stats: "STR 8 DEX 14 CON 10 INT 10 WIS 8 CHA 8",
      abilities:
        "Actions\nScimitar — Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.",
    }),
  );
  assert.equal(snapshot.abilityScores?.dex, 14);
  assert.equal(snapshot.combatStats?.actions[0].attack?.toHit, 4);
});

test("the Bestiary stores structured stats and re-derives them on every save", () => {
  const db = createTestDatabase();
  try {
    insertUsers(db, [{ id: "owner", createdAt: 1 }]);
    const campaign = createCampaignRepository(db).create("owner", {
      name: "A",
    });
    const bestiary = createBestiaryRepository(db);
    const converted = convertCatalogueMonster(goblin2014, () => "id");
    const input = {
      name: converted.name,
      type: converted.type,
      challengeRating: converted.cr,
      armorClass: converted.ac,
      hitPoints: converted.hp,
      speed: converted.speed,
      abilityScores: converted.abilityScores,
      stats: converted.stats,
      token: "",
      abilities: converted.abilities,
      spells: converted.spells,
      notes: "",
      spellSlots: converted.slots,
      source: converted.source ?? null,
      favorite: false,
    };
    const created = bestiary.create(campaign.id, "owner", input, true);
    assert.equal(created.abilityScores?.dex, 14);
    assert.equal(created.combatStats.actions.length, 2);
    const xp = db
      .prepare(
        "SELECT json_extract(d.payload,'$.combatStats.challenge.xp') AS xp FROM monsters m JOIN monster_definitions d ON d.id=m.definition_id",
      )
      .get()!.xp;
    assert.equal(xp, 50);

    const edited = bestiary.update(campaign.id, "owner", created.id, 1, {
      ...input,
      challengeRating: "1",
      abilityScores: { ...converted.abilityScores, dex: 18 },
    });
    assert.equal(edited.combatStats.challenge?.xp, 200);
    assert.equal(edited.combatStats.initiative, 4);

    // A client that predates structured scores still gets them from the text.
    const legacy = bestiary.create(campaign.id, "owner", {
      ...input,
      abilityScores: undefined,
      stats: "STR 20 DEX 10 CON 10 INT 10 WIS 10 CHA 10",
    });
    assert.equal(legacy.abilityScores?.str, 20);
  } finally {
    db.close();
  }
});

test("schema 6 backfills existing monsters so fresh imports still share them", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON");
    runMigrations(db);
    // Roll back to schema 5 and store a definition the way 12.13 did.
    db.exec(
      "DELETE FROM schema_migrations WHERE version=6; DROP TRIGGER monster_definition_immutable;",
    );
    db.exec(
      "CREATE TRIGGER monster_definition_immutable BEFORE UPDATE ON monster_definitions BEGIN SELECT RAISE(ABORT,'Monster definitions are immutable'); END;",
    );
    db.exec(
      "INSERT INTO users VALUES('owner','Owner','owner','hash',0,1,1); INSERT INTO campaigns(id,owner_id,name,created_at,updated_at) VALUES('a','owner','A',1,1)",
    );
    const converted = convertCatalogueMonster(goblin2014, () => "id");
    const old = {
      name: converted.name,
      type: converted.type,
      challengeRating: converted.cr,
      armorClass: converted.ac,
      hitPoints: converted.hp,
      speed: converted.speed,
      stats: "STR 8  DEX 14  CON 10  INT 10  WIS 8  CHA 8",
      token: "",
      abilities: converted.abilities,
      spells: converted.spells,
      notes: "",
      spellSlots: converted.slots,
      source: converted.source,
    };
    const insert = db.prepare(
      "INSERT INTO monster_definitions(id,scope_campaign_id,payload,content_hash) VALUES(?,?,?,?)",
    );
    const payload = JSON.stringify(old);
    const hash = createHash("sha256").update(payload).digest("hex");
    insert.run("shared", null, payload, hash);
    // The same content written by SQLite's json_object in the v3 migration.
    const sqlitePayload = JSON.stringify(old, null, 0).replace(
      '"name":"Goblin"',
      '"name": "Goblin"',
    );
    insert.run(
      "shared-dup",
      null,
      sqlitePayload,
      createHash("sha256").update(sqlitePayload).digest("hex"),
    );
    db.exec(
      "INSERT INTO monsters(id,campaign_id,name,definition_id,favorite,revision,created_at,updated_at) VALUES('one','a','Goblin','shared',0,1,1,1),('two','a','Goblin','shared-dup',0,1,1,1)",
    );

    runMigrations(db);
    runMigrations(db);

    const rows = db
      .prepare(
        "SELECT id,payload,content_hash AS hash FROM monster_definitions",
      )
      .all() as Array<{ id: string; payload: string; hash: string }>;
    assert.equal(rows.length, 1);
    const stored = JSON.parse(rows[0].payload);
    assert.equal(stored.stats, "");
    assert.equal(stored.abilityScores.dex, 14);
    assert.equal(stored.combatStats.actions[0].attack.toHit, 4);
    assert.equal(
      rows[0].hash,
      createHash("sha256").update(rows[0].payload).digest("hex"),
    );
    assert.deepEqual(
      db
        .prepare("SELECT DISTINCT definition_id AS id FROM monsters")
        .all()
        .map(({ id }) => id),
      [rows[0].id],
    );
    assert.throws(
      () => db.exec("UPDATE monster_definitions SET payload=payload"),
      /immutable/,
    );

    const fresh = createBestiaryRepository(db).create(
      "a",
      "owner",
      {
        ...old,
        abilityScores: converted.abilityScores,
        stats: converted.stats,
        source: converted.source ?? null,
        favorite: false,
      },
      true,
    );
    assert.equal(
      db
        .prepare("SELECT definition_id AS id FROM monsters WHERE id=?")
        .get(fresh.id)!.id,
      rows[0].id,
    );
    assert.equal(migrations.at(-1)?.name, "structured-monster-stats");
  } finally {
    db.close();
  }
});
