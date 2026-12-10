import assert from "node:assert/strict";
import test from "node:test";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  blocksPlainText,
  entriesToBlocks,
  fuzzyScore,
  normalizeSearch,
  parseInline,
  plainReferenceText,
} from "../domain/rules-reference.ts";
import { splitSpellList, spellListLine } from "../domain/spell-list.ts";
import { parseRuleLink, ruleLinkValue } from "../domain/rich-text-policy.ts";
import { sanitizeRichText } from "../server/security/sanitize-rich-text.ts";
import { renderInline } from "../server/adventures/adventure-html.ts";
import {
  findRulesReference,
  listConditionRules,
  resetRulesReference,
  rulesReferenceStatus,
  searchRulesReference,
} from "../server/reference/rules-source.ts";
import { parseFavourites } from "../features/reference/reference-preferences.ts";

const fixture = path.resolve("tests/fixtures/5etools-src");

test("5etools tags become text, and spell/item/condition tags become links", () => {
  assert.deepEqual(
    parseInline(
      "Take {@damage 2d6} fire damage, {@dc 15} and {@hit 5} to hit; see {@spell fireball}, {@item Bag of Holding|XDMG|the bag} or {@condition prone}.",
    ),
    [
      "Take 2d6 fire damage, DC 15 and +5 to hit; see ",
      {
        text: "fireball",
        link: { kind: "spell", name: "fireball", source: "PHB" },
      },
      ", ",
      {
        text: "the bag",
        link: { kind: "item", name: "Bag of Holding", source: "XDMG" },
      },
      " or ",
      {
        text: "prone",
        link: { kind: "condition", name: "prone", source: "PHB" },
      },
      ".",
    ],
  );
  assert.deepEqual(parseInline("{@status concentration|XPHB}"), [
    {
      text: "concentration",
      link: { kind: "condition", name: "concentration", source: "XPHB" },
    },
  ]);
  // Stat block wording is shared with the Bestiary importer.
  assert.equal(
    plainReferenceText("{@atkr m} {@hit 4}, reach 5 ft. {@h}3 ({@damage 1d6})"),
    "Melee Attack Roll: +4, reach 5 ft. Hit: 3 (1d6)",
  );
  assert.equal(
    plainReferenceText(
      "{@variantrule Sphere [Area of Effect]|XPHB|Sphere}, {@book chapter 9|PHB|9}, {@scaledamage 8d6|3-9|1d6}, {@chance 25}",
    ),
    "Sphere, chapter 9, 1d6, 25 percent",
  );
  assert.deepEqual(parseInline("{@b Bold {@spell light}} and {@i soft}"), [
    { text: "Bold light", style: "bold" },
    " and ",
    { text: "soft", style: "italic" },
  ]);
  // Broken tags stay as text instead of throwing.
  assert.equal(
    plainReferenceText("Unclosed {@spell fireball"),
    "Unclosed {@spell fireball",
  );
});

test("entries become paragraphs, named sections, lists and tables", () => {
  const blocks = entriesToBlocks([
    "Intro.",
    { type: "entries", name: "Higher Levels", entries: ["More damage."] },
    {
      type: "list",
      items: ["One", { type: "item", name: "Two", entry: "Second." }],
    },
    {
      type: "table",
      caption: "Effects",
      colLabels: ["d6", "Effect"],
      rows: [[{ type: "cell", roll: { min: 1, max: 3 } }, "Nothing"]],
    },
    { type: "image", href: { path: "x.webp" } },
  ]);
  assert.deepEqual(blocks, [
    { type: "p", content: ["Intro."] },
    {
      type: "section",
      name: "Higher Levels",
      blocks: [{ type: "p", content: ["More damage."] }],
    },
    {
      type: "list",
      items: [
        [{ type: "p", content: ["One"] }],
        [
          {
            type: "p",
            content: [{ text: "Two. ", style: "bold" }, "Second."],
          },
        ],
      ],
    },
    {
      type: "table",
      caption: "Effects",
      head: [["d6"], ["Effect"]],
      rows: [[["1–3"], ["Nothing"]]],
    },
  ]);
});

test("fuzzy matching prefers exact, then prefix, then words, then letters in order", () => {
  const score = (query: string, name: string) =>
    fuzzyScore(normalizeSearch(query), normalizeSearch(name));
  assert.ok(score("fireball", "Fireball") > score("fire", "Fireball"));
  assert.ok(
    score("fire", "Fireball") > score("ball", "Delayed Blast Fireball"),
  );
  assert.ok(
    score("blast", "Delayed Blast Fireball") > score("ball", "Fireball"),
  );
  assert.ok(score("fbal", "Fireball") > 0);
  assert.equal(score("zzz", "Fireball"), 0);
  assert.equal(score("fb", "Fireball"), 0);
  assert.ok(score("leomunds", "Leomund’s Tiny Hut") > 0);
  assert.ok(score("tiny leomund", "Leomund's Tiny Hut") > 0);
});

test("monster spell lists are split into linkable spell names", () => {
  assert.deepEqual(spellListLine("At will: detect magic, mage hand"), {
    label: "At will",
    list: "detect magic, mage hand",
  });
  assert.equal(spellListLine("1 each/day: fly")?.label, "1 each/day");
  assert.equal(spellListLine("3/day each: fly")?.label, "3/day each");
  assert.equal(spellListLine("Level 3 (2 slots): fireball")?.list, "fireball");
  assert.equal(spellListLine("Cantrips: light")?.list, "light");
  assert.equal(spellListLine("Spellcasting — The mage casts: x"), null);
  assert.equal(spellListLine("Multiattack: two claws"), null);
  assert.deepEqual(
    splitSpellList(
      "fireball (self only), mage armor*, lightning bolt (3rd level, 2 targets)",
    ),
    [
      { name: "fireball", rest: " (self only)" },
      { name: "mage armor", rest: "*" },
      { name: "lightning bolt", rest: " (3rd level, 2 targets)" },
    ],
  );
});

test("a missing local copy reports the lookup as unavailable", async () => {
  resetRulesReference();
  const missing = path.join(tmpdir(), "dmct-no-5etools-rules-here");
  assert.equal((await rulesReferenceStatus(missing)).available, false);
  assert.deepEqual(await searchRulesReference({ q: "fire" }, missing), {
    available: false,
    results: [],
    total: 0,
  });
  assert.equal(
    await findRulesReference("spell", "fireball", undefined, "2024", missing),
    null,
  );
  assert.deepEqual(await listConditionRules("2024", missing), {
    available: false,
    conditions: [],
  });
});

test("the local copy's spells, items and conditions are indexed with filter choices", async () => {
  resetRulesReference();
  const status = await rulesReferenceStatus(fixture);
  assert.equal(status.available, true);
  assert.equal(status.spells, 4);
  // Longsword, two Bags of Holding, Portable Hole, the staff, the _copy bag and +1 Weapon.
  assert.equal(status.items, 7);
  assert.equal(status.conditions, 4);
  assert.deepEqual(status.facets.classes, ["Bard", "Sorcerer", "Wizard"]);
  assert.deepEqual(
    status.facets.schools.map((school) => school.name),
    ["Conjuration", "Enchantment", "Evocation"],
  );
  assert.deepEqual(status.facets.itemTypes, [
    "Generic Variant",
    "Melee Weapon",
    "Staff",
    "Wondrous item",
  ]);
});

test("search ranks by name, hides the other edition's printing and applies filters", async () => {
  resetRulesReference();
  const names = (results: { name: string; source: string }[]) =>
    results.map((item) => `${item.name}|${item.source}`);
  const fire = await searchRulesReference({ q: "fireball" }, fixture);
  assert.deepEqual(names(fire.results), ["Fireball|XPHB"]);
  assert.equal(fire.results[0].edition, "2024");
  assert.deepEqual(
    names(
      (await searchRulesReference({ q: "fireball", edition: "2014" }, fixture))
        .results,
    ),
    ["Fireball|PHB"],
  );
  assert.deepEqual(
    names(
      (await searchRulesReference({ q: "prone", edition: "all" }, fixture))
        .results,
    ),
    ["Prone|PHB", "Prone|XPHB"],
  );
  assert.deepEqual(
    names(
      (await searchRulesReference({ q: "bag", kind: "item" }, fixture)).results,
    ),
    ["Bag of Holding|XDMG", "Heavy Bag of Holding|TST"],
  );
  // No text and no filter: nothing, so the drawer shows favourites.
  assert.equal((await searchRulesReference({ q: "" }, fixture)).total, 0);
  // Filters alone list everything that matches them.
  assert.deepEqual(
    names(
      (
        await searchRulesReference(
          { className: "Wizard", edition: "2014" },
          fixture,
        )
      ).results,
    ),
    ["Fireball|PHB", "Hold Person|PHB", "Mage Hand|PHB"],
  );
  assert.deepEqual(
    names((await searchRulesReference({ level: 0 }, fixture)).results),
    ["Mage Hand|PHB"],
  );
  assert.deepEqual(
    names((await searchRulesReference({ school: "E" }, fixture)).results),
    ["Hold Person|PHB"],
  );
  assert.deepEqual(
    names(
      (await searchRulesReference({ rarity: "uncommon" }, fixture)).results,
    ),
    ["+1 Weapon|DMG", "Bag of Holding|XDMG"],
  );
  assert.deepEqual(
    names((await searchRulesReference({ type: "Staff" }, fixture)).results),
    ["Staff of the Tester|TST"],
  );
  const hold = (await searchRulesReference({ q: "hold" }, fixture)).results[0];
  assert.equal(hold.meta, "Level 2 Enchantment (concentration)");
  assert.deepEqual(hold.classes, ["Bard", "Wizard"]);
});

test("an entry has its rules text, properties and links, in the chosen edition", async () => {
  resetRulesReference();
  const fireball2024 = await findRulesReference(
    "spell",
    "fireball",
    undefined,
    "2024",
    fixture,
  );
  assert.equal(fireball2024?.source, "XPHB");
  assert.deepEqual(fireball2024?.classes, ["Wizard"]);
  // A link to the 2014 printing shows the 2024 one under the 2024 rules.
  assert.equal(
    (await findRulesReference("spell", "Fireball", "PHB", "2024", fixture))
      ?.source,
    "XPHB",
  );
  assert.equal(
    (await findRulesReference("spell", "Fireball", "XPHB", "all", fixture))
      ?.source,
    "XPHB",
  );
  const fireball = await findRulesReference(
    "spell",
    "Fireball",
    "PHB",
    "2014",
    fixture,
  );
  assert.equal(fireball?.source, "PHB");
  assert.deepEqual(
    fireball?.properties.map((property) => [
      property.label,
      plainReferenceText(String(property.value[0])),
    ]),
    [
      ["Casting Time", "1 action"],
      ["Range", "150 feet"],
      ["Components", "V, S, M (a tiny ball of bat guano and sulfur)"],
      ["Duration", "Instantaneous"],
      ["Classes", "Sorcerer, Wizard"],
    ],
  );
  assert.equal(fireball?.blocks.at(-1)?.type, "section");
  const hold = await findRulesReference(
    "spell",
    "hold person",
    undefined,
    "2024",
    fixture,
  );
  assert.equal(
    hold?.properties.find((property) => property.label === "Duration")
      ?.value[0],
    "Concentration, up to 1 minute",
  );
  assert.deepEqual((hold?.blocks[0] as { content: unknown[] }).content[1], {
    text: "paralyzed",
    link: { kind: "condition", name: "paralyzed", source: "PHB" },
  });

  const longsword = await findRulesReference(
    "item",
    "longsword",
    undefined,
    "2024",
    fixture,
  );
  assert.equal(longsword?.meta, "Melee Weapon");
  assert.deepEqual(
    longsword?.properties.map(
      (property) => `${property.label}: ${property.value.join("")}`,
    ),
    [
      "Damage: 1d8 slashing (versatile 1d10)",
      "Properties: versatile",
      "Weight: 3 lb.",
      "Value: 15 gp",
    ],
  );
  const staff = await findRulesReference(
    "item",
    "staff of the tester",
    undefined,
    "2024",
    fixture,
  );
  assert.equal(
    staff?.meta,
    "Staff, very rare (requires attunement by a wizard)",
  );
  const variant = await findRulesReference(
    "item",
    "+1 weapon",
    undefined,
    "2024",
    fixture,
  );
  assert.equal(
    plainReferenceText(
      String((variant?.blocks[0] as { content: string[] }).content[0]),
    ),
    "You have a +1 bonus to attack and damage rolls made with this magic weapon.",
  );
  // _copy items get their base item's text plus their changes.
  const heavy = await findRulesReference(
    "item",
    "heavy bag of holding",
    undefined,
    "2024",
    fixture,
  );
  assert.equal(heavy?.rarity, "rare");
  assert.deepEqual(
    heavy?.blocks.map((block) =>
      block.type === "p" ? block.content.length : 0,
    ),
    [3, 1],
  );
  assert.equal(
    await findRulesReference(
      "item",
      "no such thing",
      undefined,
      "2024",
      fixture,
    ),
    null,
  );
});

test("conditions are listed for Combat in the chosen edition, statuses included", async () => {
  resetRulesReference();
  const names = async (edition: "2014" | "2024" | "all") =>
    (await listConditionRules(edition, fixture)).conditions.map(
      (condition) => `${condition.name}|${condition.source}`,
    );
  assert.deepEqual(await names("2024"), [
    "Concentration|XPHB",
    "Paralyzed|PHB",
    "Prone|XPHB",
  ]);
  assert.deepEqual(await names("2014"), [
    "Concentration|XPHB",
    "Paralyzed|PHB",
    "Prone|PHB",
  ]);
});

test("stored favourites are validated", () => {
  assert.deepEqual(parseFavourites("not json"), []);
  assert.deepEqual(parseFavourites('{"kind":"spell"}'), []);
  assert.deepEqual(
    parseFavourites(
      JSON.stringify([
        { kind: "spell", name: "Fireball", source: "XPHB", extra: true },
        { kind: "monster", name: "Goblin" },
        { kind: "condition", name: "Prone" },
      ]),
    ),
    [
      { kind: "spell", name: "Fireball", source: "XPHB" },
      { kind: "condition", name: "Prone", source: undefined },
    ],
  );
});

test("notes keep rules lookup links only in their exact shape", () => {
  assert.deepEqual(parseRuleLink("spell:Fireball:XPHB"), {
    kind: "spell",
    name: "Fireball",
    source: "XPHB",
  });
  assert.deepEqual(parseRuleLink("condition:prone"), {
    kind: "condition",
    name: "prone",
    source: undefined,
  });
  for (const bad of [
    "monster:Goblin",
    "spell:",
    "spell: ",
    'spell:a"b',
    "spell:<b>",
    "spell:x:bad source",
    "",
    null,
  ])
    assert.equal(parseRuleLink(bad), null, String(bad));
  assert.equal(
    ruleLinkValue({ kind: "item", name: "Bag of Holding", source: "XDMG" }),
    "item:Bag of Holding:XDMG",
  );
  assert.equal(ruleLinkValue({ kind: "item", name: "Salt & pepper" }), null);
  assert.equal(
    sanitizeRichText(
      '<p><span data-rule="spell:Fireball:XPHB" onclick="x()">fireball</span> <span data-rule="javascript:alert(1)" style="color: red">bad</span></p>',
    ),
    '<p><span data-rule="spell:Fireball:XPHB">fireball</span> <span style="color:red">bad</span></p>',
  );
});

test("adventure text links spells, items and conditions to the rules lookup", () => {
  assert.equal(
    renderInline(
      "Cast {@spell fireball}, drink a {@item potion of healing|XDMG|healing potion}, fall {@condition prone} or keep {@status concentration|XPHB}.",
    ),
    'Cast <span data-rule="spell:fireball:PHB">fireball</span>, drink a <span data-rule="item:potion of healing:XDMG">healing potion</span>, fall <span data-rule="condition:prone:PHB">prone</span> or keep <span data-rule="condition:concentration:XPHB">concentration</span>.',
  );
  // Names that cannot be a link stay plain text.
  assert.equal(renderInline("{@item Salt & pepper}"), "Salt &amp; pepper");
  assert.equal(
    renderInline("{@creature goblin} and {@skill Perception}"),
    "goblin and Perception",
  );
});

test("condition rules become plain text for native tooltips", () => {
  assert.equal(
    blocksPlainText(
      entriesToBlocks([
        "Intro.",
        { type: "list", items: ["Can't move.", "Falls {@condition prone}."] },
        { type: "entries", name: "Speed 0", entries: ["Your Speed is 0."] },
      ]),
    ),
    "Intro.\n• Can't move.\n• Falls prone.\nSpeed 0.\nYour Speed is 0.",
  );
});
