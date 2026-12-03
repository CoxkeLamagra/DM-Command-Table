import assert from "node:assert/strict";
import test from "node:test";
import {
  combatTokenGroups,
  creatureSize,
  MAX_TOKENS,
  monsterTokenUrl,
  planTokenSheets,
  preparedTokenGroups,
  TOKEN_PAGE,
  TOKEN_GAP_MM,
  TOKEN_PAGE as PAGE,
  tokenBox,
  tokenSquares,
  tokenWidthMm,
} from "../domain/token-print.ts";

const image = "/api/screenshots/0a1b2c3d-0000-4000-8000-000000000001";

test("creature size is read from the start of the Bestiary type", () => {
  assert.equal(creatureSize("Large beast"), "Large");
  assert.equal(creatureSize("medium/small humanoid (elf)"), "Medium");
  assert.equal(creatureSize("Medium swarm of Tiny beasts"), "Medium");
  assert.equal(creatureSize("Gargantuan dragon"), "Gargantuan");
  assert.equal(creatureSize("beast"), null);
  assert.equal(creatureSize(""), null);
});

test("tokens are 2.4 cm per square and scale by size only when asked", () => {
  assert.equal(tokenWidthMm(1), 24);
  assert.equal(tokenWidthMm(2), 49);
  assert.equal(tokenSquares("Tiny beast", true), 1);
  assert.equal(tokenSquares("Large giant", true), 2);
  assert.equal(tokenSquares("Huge dragon", true), 3);
  assert.equal(tokenSquares("Gargantuan dragon", true), 4);
  assert.equal(tokenSquares("Gargantuan dragon", false), 1);
  assert.equal(tokenSquares("Unknown", true), 1);
});

test("the token image comes from the token field or the legacy ability text", () => {
  assert.equal(
    monsterTokenUrl({ token: `<p><img src="${image}"></p>` }),
    image,
  );
  assert.equal(
    monsterTokenUrl({
      abilities: `<img src="${image}" alt="Monster token">\nBite.`,
    }),
    image,
  );
  assert.equal(monsterTokenUrl({ token: "", abilities: "Bite." }), undefined);
});

test("one-square tokens fill a 7 × 11 sheet and copies are numbered", () => {
  const per = TOKEN_PAGE.cols * TOKEN_PAGE.rows;
  const sheets = planTokenSheets([
    { key: "goblin", squares: 1, count: per },
    { key: "wolf", squares: 1, count: 3 },
  ]);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].tokens.length, per);
  assert.deepEqual(
    sheets[1].tokens.map(({ key, copy, column, row }) => [
      key,
      copy,
      column,
      row,
    ]),
    [
      ["wolf", 1, 0, 0],
      ["wolf", 2, 1, 0],
      ["wolf", 3, 2, 0],
    ],
  );
  assert.deepEqual(
    sheets[0].tokens.slice(0, 2).map(({ copy }) => copy),
    [1, 2],
  );
});

test("larger tokens go first and small ones fill the gaps", () => {
  const [sheet, ...rest] = planTokenSheets([
    { key: "goblin", squares: 1, count: 2 },
    { key: "ogre", squares: 2, count: 3 },
  ]);
  assert.equal(rest.length, 0);
  assert.deepEqual(
    sheet.tokens.map(({ key, column, row }) => [key, column, row]),
    [
      ["ogre", 0, 0],
      ["ogre", 2, 0],
      ["ogre", 4, 0],
      ["goblin", 6, 0],
      ["goblin", 6, 1],
    ],
  );
});

test("counts are clamped and the total is capped", () => {
  assert.deepEqual(planTokenSheets([{ key: "x", squares: 1, count: 0 }]), []);
  assert.deepEqual(planTokenSheets([{ key: "x", squares: 1, count: -3 }]), []);
  const many = planTokenSheets(
    Array.from({ length: 10 }, (_, index) => ({
      key: `m${index}`,
      squares: 1,
      count: 1000,
    })),
  );
  const total = many.reduce((sum, sheet) => sum + sheet.tokens.length, 0);
  assert.equal(total, MAX_TOKENS);
  // Seven columns hold two 3 × 3 tokens side by side; the third goes below.
  const [huge] = planTokenSheets([{ key: "h", squares: 3, count: 3 }]);
  assert.deepEqual(
    huge.tokens.map(({ column, row }) => [column, row]),
    [
      [0, 0],
      [3, 0],
      [0, 3],
    ],
  );
});

test("combat tokens group by Bestiary monster and skip players", () => {
  const snapshot = {
    name: "Goblin",
    type: "Small humanoid",
    token: `<img src="${image}">`,
    abilities: "",
  };
  const groups = combatTokenGroups([
    { kind: "player", monsterId: null, name: "Aria" },
    { kind: "monster", monsterId: "g", name: "Goblin 1", snapshot },
    { kind: "monster", monsterId: "g", name: "Goblin 2", snapshot },
    { kind: "npc", monsterId: null, name: "Captain", snapshot: null },
  ]);
  assert.deepEqual(groups, [
    {
      key: "monster:g",
      monsterId: "g",
      name: "Goblin",
      type: "Small humanoid",
      tokenUrl: image,
      count: 2,
    },
    {
      key: "name:captain",
      monsterId: null,
      name: "Captain",
      type: "",
      tokenUrl: undefined,
      count: 1,
    },
  ]);
});

test("session tokens take the most of each monster in any one encounter", () => {
  const bestiary = [
    { id: "g", name: "Goblin", type: "Small humanoid" },
    { id: "o", name: "Ogre", type: "Large giant" },
  ];
  const groups = preparedTokenGroups(
    [
      {
        monsters: [
          { monsterId: "g", quantity: 4 },
          { monsterId: "missing", quantity: 2 },
        ],
      },
      {
        monsters: [
          { monsterId: "g", quantity: 2 },
          { monsterId: "o", quantity: 1 },
        ],
        combatants: [
          { kind: "monster", name: "goblin" },
          { kind: "monster", name: "Goblin" },
          { kind: "monster", name: "Goblin" },
          { kind: "player", name: "Aria" },
          { kind: "npc", name: "Captain" },
        ],
      },
    ],
    bestiary,
  );
  assert.deepEqual(groups, [
    {
      key: "monster:g",
      monsterId: "g",
      name: "Goblin",
      type: "Small humanoid",
      count: 5,
    },
    {
      key: "monster:o",
      monsterId: "o",
      name: "Ogre",
      type: "Large giant",
      count: 1,
    },
    {
      key: "name:captain",
      monsterId: null,
      name: "Captain",
      type: "",
      count: 1,
    },
  ]);
});

test("tokens print 24 mm wide with 3 mm of white space between them", () => {
  assert.equal(PAGE.cols * PAGE.rows, 70);
  const first = tokenBox({ column: 0, row: 0, squares: 1 });
  const next = tokenBox({ column: 1, row: 0, squares: 1 });
  const below = tokenBox({ column: 0, row: 1, squares: 1 });
  assert.equal(first.size, 24);
  assert.equal(next.left - (first.left + first.size), TOKEN_GAP_MM);
  assert.equal(below.top - (first.top + first.size), TOKEN_GAP_MM);
  // The token area is centred and stays inside the A4 sheet.
  const last = tokenBox({
    column: PAGE.cols - 1,
    row: PAGE.rows - 1,
    squares: 1,
  });
  assert.equal(first.left, PAGE.width - (last.left + last.size));
  assert.equal(first.top, PAGE.height - (last.top + last.size));
  assert.ok(first.left >= 10 && first.top >= 10);
  // A Large token beside a small one still keeps at least the gap.
  const large = tokenBox({ column: 0, row: 0, squares: 2 });
  const beside = tokenBox({ column: 2, row: 0, squares: 1 });
  assert.equal(large.size, 49);
  assert.ok(beside.left - (large.left + large.size) >= TOKEN_GAP_MM);
});
