import assert from "node:assert/strict";
import test from "node:test";
import { resolveCopy } from "../server/bestiary/fiveetools-copy.ts";

type Named = { name: string; entries: string[] };
type Resolved = {
  _copy?: unknown;
  name: string;
  page?: number;
  hasToken?: boolean;
  hp: { average: number };
  ac: number[];
  languages?: string[];
  trait: Named[];
  action: Named[];
};
const base = {
  name: "Goblin",
  source: "MM",
  page: 166,
  hasToken: true,
  hp: { average: 7, formula: "2d6" },
  ac: [15],
  languages: ["Common", "Goblin"],
  trait: [
    {
      name: "Nimble Escape",
      entries: ["The goblin can {@action Disengage|goblin}."],
    },
  ],
  action: [
    { name: "Scimitar", entries: ["The goblin slashes."] },
    { name: "Shortbow", entries: ["The goblin shoots."] },
  ],
};
const lookup = async (name: string, source: string) =>
  ({ "goblin::mm": base, "boss::x": boss })[
    `${name}::${source}`.toLowerCase()
  ] ?? null;
const boss = {
  name: "Boss",
  source: "X",
  _copy: {
    name: "Goblin",
    source: "MM",
    _mod: {
      "*": {
        mode: "replaceTxt",
        replace: "the goblin",
        with: "the boss",
        flags: "i",
      },
      action: [
        {
          mode: "replaceArr",
          replace: "Scimitar",
          items: { name: "Axe", entries: ["Chop."] },
        },
        { mode: "removeArr", names: "Shortbow" },
        { mode: "appendArr", items: { name: "Shout", entries: ["Loud."] } },
      ],
      languages: { mode: "appendIfNotExistsArr", items: ["Common", "Orc"] },
      trait: {
        mode: "insertArr",
        index: 0,
        items: { name: "Leader", entries: ["Leads."] },
      },
    },
  },
  hp: { average: 21, formula: "6d6" },
};

test("copies inherit the base, keep their own fields and apply modifications", async () => {
  const resolved = (await resolveCopy(boss, lookup)) as Resolved;
  assert.equal(resolved._copy, undefined);
  assert.equal(resolved.name, "Boss");
  assert.equal(resolved.hp.average, 21);
  assert.deepEqual(resolved.ac, [15]);
  assert.equal(resolved.page, undefined);
  assert.equal(resolved.hasToken, undefined);
  assert.deepEqual(resolved.languages, ["Common", "Goblin", "Orc"]);
  assert.deepEqual(
    resolved.action.map((item: { name: string }) => item.name),
    ["Axe", "Shout"],
  );
  assert.deepEqual(
    resolved.trait.map((item: { name: string }) => item.name),
    ["Leader", "Nimble Escape"],
  );
  // Text outside {@tags} is replaced; the tag reference is left intact.
  assert.equal(
    resolved.trait[1].entries[0],
    "the boss can {@action Disengage|goblin}.",
  );
  // The base record is not modified.
  assert.equal(base.action.length, 2);
  assert.equal(
    base.trait[0].entries[0],
    "The goblin can {@action Disengage|goblin}.",
  );
});

test("copies of copies resolve, and missing or looping bases are returned unchanged", async () => {
  const chained = (await resolveCopy(
    { name: "Big boss", source: "Y", _copy: { name: "Boss", source: "X" } },
    lookup,
  )) as Resolved;
  assert.equal(chained.hp.average, 21);
  assert.deepEqual(
    chained.action.map((item: { name: string }) => item.name),
    ["Axe", "Shout"],
  );
  const missing = {
    name: "Lost",
    source: "Z",
    _copy: { name: "Nope", source: "Z" },
  };
  assert.equal(await resolveCopy(missing, lookup), missing);
  const loop = {
    name: "Loop",
    source: "L",
    _copy: { name: "Loop", source: "L" },
  };
  assert.equal(await resolveCopy(loop, async () => loop), loop);
  assert.equal(await resolveCopy(base, lookup), base);
});

test("setProp and remove modifications", async () => {
  const resolved = (await resolveCopy(
    {
      name: "Quiet",
      source: "Q",
      _copy: {
        name: "Goblin",
        source: "MM",
        _mod: {
          _: { mode: "setProp", prop: "hp.average", value: 3 },
          languages: "remove",
        },
      },
    },
    lookup,
  )) as Resolved;
  assert.equal(resolved.hp.average, 3);
  assert.equal(resolved.languages, undefined);
});
