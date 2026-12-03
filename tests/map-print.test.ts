import assert from "node:assert/strict";
import test from "node:test";
import {
  bestOrientation,
  gridFromEntry,
  normalizeGrid,
  planMapPrint,
  scaleGrid,
} from "../domain/map-print.ts";

test("grids are validated and offsets folded onto one square", () => {
  assert.deepEqual(normalizeGrid({ size: 109, offsetX: -39, offsetY: 31 }), {
    size: 109,
    offsetX: 70,
    offsetY: 31,
  });
  assert.equal(normalizeGrid({ size: 2 }), null);
  assert.equal(normalizeGrid({ size: Number.NaN }), null);
  assert.equal(normalizeGrid(null), null);
  assert.deepEqual(scaleGrid({ size: 133, offsetX: 11, offsetY: 27 }, 0.5), {
    size: 66.5,
    offsetX: 5.5,
    offsetY: 13.5,
  });
});

test("only square grids of 5etools map entries are used", () => {
  // The grid is that of a VTT scene with the image enlarged `scale` times.
  const entry = {
    type: "image",
    width: 2743,
    grid: { type: "square", size: 133, offsetX: 11, offsetY: 27, scale: 2 },
  };
  assert.deepEqual(gridFromEntry(entry), {
    grid: { size: 66.5, offsetX: 5.5, offsetY: 13.5 },
    width: 2743,
  });
  assert.deepEqual(
    gridFromEntry({ ...entry, grid: { type: "square", size: 72 } })?.grid,
    { size: 72, offsetX: 0, offsetY: 0 },
  );
  assert.equal(
    gridFromEntry({ ...entry, grid: { ...entry.grid, type: "hexColsOdd" } }),
    null,
  );
  assert.equal(gridFromEntry({ ...entry, grid: { type: "none" } }), null);
  assert.equal(gridFromEntry({ type: "image", width: 100 }), null);
});

test("a map is split along grid lines into A4 sheets of whole squares", () => {
  // DDE "Mine Tunnels": 2743 × 3182 px with 66.5 px squares.
  const image = { width: 2743, height: 3182 };
  const grid = { size: 66.5, offsetX: 5.5, offsetY: 13.5 };
  const plan = planMapPrint(image, grid, "portrait");
  // The partial squares at the left and top edges are printed too.
  assert.equal(plan.squaresAcross, 43);
  assert.equal(plan.squaresDown, 49);
  assert.deepEqual(
    [plan.cols, plan.rows, plan.pagesAcross, plan.pagesDown],
    [8, 11, 6, 5],
  );
  assert.equal(plan.pages.length, 30);
  assert.deepEqual(plan.pages[0], {
    label: "A1",
    column: 0,
    row: 0,
    x: -61,
    y: -53,
  });
  // Every sheet starts on a grid line.
  for (const page of plan.pages) {
    assert.equal(Math.abs((page.x - grid.offsetX) % grid.size), 0);
    assert.equal(Math.abs((page.y - grid.offsetY) % grid.size), 0);
  }
  assert.equal(plan.pages[7]!.label, "B2");
  assert.equal(plan.mmPerPixel, 25 / 66.5);

  const landscape = planMapPrint(image, grid, "landscape");
  assert.deepEqual([landscape.cols, landscape.rows], [11, 7]);
  assert.equal(landscape.pages.length, 4 * 7);
  assert.equal(bestOrientation(image, grid), "landscape");
});

test("a grid that starts on the image edge adds no partial squares", () => {
  const plan = planMapPrint(
    { width: 800, height: 1100 },
    { size: 100, offsetX: 0, offsetY: 0 },
  );
  assert.deepEqual([plan.squaresAcross, plan.squaresDown], [8, 11]);
  assert.equal(plan.pages.length, 1);
  // A rounding sliver past the last line is no extra square.
  assert.equal(
    planMapPrint(
      { width: 801, height: 1100 },
      { size: 100, offsetX: 0, offsetY: 0 },
    ).pages.length,
    1,
  );
});
