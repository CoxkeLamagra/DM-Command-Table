import assert from "node:assert/strict";
import test from "node:test";
import { planMapPrint, planMapPrints } from "../domain/map-print.ts";
import {
  A4,
  cm,
  gridOrigin,
  mm,
  sheetCount,
  SQUARE_MM,
} from "../domain/print-page.ts";
import {
  clampTokenCount,
  MAX_TOKEN_COUNT,
  planTokenSheets,
  TOKEN_PAGE,
} from "../domain/token-print.ts";

test("map and token sheets share the A4 page and the 25 mm square", () => {
  assert.equal(SQUARE_MM, 25);
  assert.deepEqual(A4.portrait, { width: 210, height: 297 });
  assert.deepEqual(A4.landscape, { width: 297, height: 210 });
  assert.equal(TOKEN_PAGE.width, A4.portrait.width);
  assert.equal(TOKEN_PAGE.height, A4.portrait.height);
  // 7 × 11 token squares and 8 × 11 map squares, centred.
  assert.deepEqual(gridOrigin(A4.portrait, 7, 11), { left: 17.5, top: 11 });
  assert.deepEqual(gridOrigin(A4.portrait, 8, 11), { left: 5, top: 11 });
  assert.deepEqual(gridOrigin(A4.landscape, 11, 7), { left: 11, top: 17.5 });
});

test("print labels use centimetres with a comma and count sheets", () => {
  assert.equal(cm(24), "2,4");
  assert.equal(cm(50), "5");
  assert.equal(mm(12.5), "12.5mm");
  assert.equal(sheetCount(1), "1 sheet");
  assert.equal(sheetCount(16), "16 sheets");
  assert.equal(sheetCount(1, "A4"), "1 A4 sheet");
  assert.equal(sheetCount(0, "A4"), "0 A4 sheets");
});

test("both orientations are planned at once, with the same result", () => {
  const image = { width: 2624, height: 1792 };
  const grid = { size: 64, offsetX: 0, offsetY: 0 };
  const { plans, best } = planMapPrints(image, grid);
  assert.deepEqual(plans.portrait, planMapPrint(image, grid, "portrait"));
  assert.deepEqual(plans.landscape, planMapPrint(image, grid, "landscape"));
  assert.equal(best, "landscape");
  // A tie keeps portrait.
  const square = planMapPrints(
    { width: 100, height: 100 },
    { size: 100, offsetX: 0, offsetY: 0 },
  );
  assert.equal(square.best, "portrait");
});

test("typed token counts are whole and kept between the limits", () => {
  assert.equal(clampTokenCount(3.7), 3);
  assert.equal(clampTokenCount(-2), 0);
  assert.equal(clampTokenCount(Number.NaN), 0);
  assert.equal(clampTokenCount(500), MAX_TOKEN_COUNT);
  assert.equal(clampTokenCount(0, 1), 1);
  assert.equal(clampTokenCount(Number.NaN, 1), 1);
  assert.deepEqual(
    planTokenSheets([{ key: "x", squares: 1, count: Infinity }]),
    [],
  );
});

test("full sheets are skipped and gaps are still filled", () => {
  const per = TOKEN_PAGE.cols * TOKEN_PAGE.rows;
  // Sheet 1 full of goblins, sheet 2 holds a Gargantuan token and the wolves
  // fill the rest of sheet 2 before a third sheet starts.
  const sheets = planTokenSheets([
    { key: "goblin", squares: 1, count: per },
    { key: "dragon", squares: 4, count: 1 },
    { key: "wolf", squares: 1, count: per - 16 + 1 },
  ]);
  assert.equal(sheets.length, 3);
  assert.equal(sheets[0].tokens[0]?.key, "dragon");
  assert.equal(
    sheets[0].tokens.filter(({ key }) => key === "goblin").length,
    per - 16,
  );
  const used = sheets.reduce((sum, sheet) => sum + sheet.tokens.length, 0);
  assert.equal(used, 1 + per + per - 16 + 1);
});
