/**
 * Tiled A4 printing of battle maps: one map square prints as a 25 mm square
 * and the map is split along its grid lines into A4 pages, so the sheets can
 * be cut on the grid and laid side by side.
 */

import { A4, SQUARE_MM, type PrintOrientation } from "./print-page.ts";

export { SQUARE_MM } from "./print-page.ts";
export type { PrintOrientation } from "./print-page.ts";

/** A square grid in the image's own pixels. */
export type MapGrid = {
  /** Width and height of one square. */
  size: number;
  /** Position of a grid line; any line works (negative values are fine). */
  offsetX: number;
  offsetY: number;
};

export const MIN_GRID_SIZE = 8;
const MAX_GRID_SIZE = 4000;

/** Whole squares on one page, inside margins that hold the page label. */
export const PAGE_LAYOUT: Record<
  PrintOrientation,
  { width: number; height: number; cols: number; rows: number }
> = {
  // 200 × 275 mm of map: 5 mm at the sides, 11 mm at the top and bottom.
  portrait: { ...A4.portrait, cols: 8, rows: 11 },
  // 275 × 175 mm of map: 11 mm at the sides, 17.5 mm at the top and bottom.
  landscape: { ...A4.landscape, cols: 11, rows: 7 },
};

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const round = (value: number) => Math.round(value * 100) / 100;

/** A usable grid, or null. Offsets are folded into 0 ≤ offset < size. */
export function normalizeGrid(value: unknown): MapGrid | null {
  if (typeof value !== "object" || value === null) return null;
  const { size, offsetX = 0, offsetY = 0 } = value as Record<string, unknown>;
  if (!finite(size) || !finite(offsetX) || !finite(offsetY)) return null;
  if (size < MIN_GRID_SIZE || size > MAX_GRID_SIZE) return null;
  const fold = (offset: number) => round(((offset % size) + size) % size);
  return { size: round(size), offsetX: fold(offsetX), offsetY: fold(offsetY) };
}

/** The grid of an image shown `factor` times its original size. */
export function scaleGrid(grid: MapGrid, factor: number): MapGrid | null {
  return normalizeGrid({
    size: grid.size * factor,
    offsetX: grid.offsetX * factor,
    offsetY: grid.offsetY * factor,
  });
}

/**
 * The square grid of a 5etools map image entry (`grid` with type "square"),
 * in the pixels of the entry's `width`. The entry's grid is that of a VTT
 * scene showing the image `scale` times enlarged, so one square of the image
 * itself is `size / scale` pixels. Hex grids and maps without a grid return
 * null: the DM sets those up by hand in the print view.
 */
export function gridFromEntry(
  entry: unknown,
): { grid: MapGrid; width: number } | null {
  if (typeof entry !== "object" || entry === null) return null;
  const { grid, width } = entry as Record<string, unknown>;
  if (typeof grid !== "object" || grid === null) return null;
  const { type, scale = 1 } = grid as Record<string, unknown>;
  if (type !== "square" || !finite(scale) || scale <= 0) return null;
  const normalized = normalizeGrid(grid);
  const scaled = normalized && scaleGrid(normalized, 1 / scale);
  if (!scaled || !finite(width) || width <= 0) return null;
  return { grid: scaled, width };
}

export type PrintPage = {
  /** Spreadsheet-style label: column letter and row number, e.g. "B2". */
  label: string;
  column: number;
  row: number;
  /** Top-left corner of the page's map area in image pixels. */
  x: number;
  y: number;
};

export type PrintPlan = {
  orientation: PrintOrientation;
  /** Squares the whole map spans, partial edge squares included. */
  squaresAcross: number;
  squaresDown: number;
  pagesAcross: number;
  pagesDown: number;
  /** Squares on each page. */
  cols: number;
  rows: number;
  /** Millimetres per image pixel. */
  mmPerPixel: number;
  pages: PrintPage[];
};

const columnName = (index: number): string =>
  index < 26
    ? String.fromCharCode(65 + index)
    : columnName(Math.floor(index / 26) - 1) + columnName(index % 26);

/**
 * Splits an image with the given grid into A4 pages. Tiling starts on the
 * grid line at or just before the image's left and top edges, so every page
 * edge falls on a grid line.
 */
export function planMapPrint(
  image: { width: number; height: number },
  grid: MapGrid,
  orientation: PrintOrientation = "portrait",
): PrintPlan {
  const layout = PAGE_LAYOUT[orientation];
  const startX = grid.offsetX > 0 ? grid.offsetX - grid.size : 0;
  const startY = grid.offsetY > 0 ? grid.offsetY - grid.size : 0;
  // A sliver under 2% of a square is rounding noise, not a square to print.
  const span = (length: number, start: number) =>
    Math.max(1, Math.ceil((length - start) / grid.size - 0.02));
  const squaresAcross = span(image.width, startX);
  const squaresDown = span(image.height, startY);
  const pagesAcross = Math.ceil(squaresAcross / layout.cols);
  const pagesDown = Math.ceil(squaresDown / layout.rows);
  const pages: PrintPage[] = [];
  for (let row = 0; row < pagesDown; row++)
    for (let column = 0; column < pagesAcross; column++)
      pages.push({
        label: `${columnName(column)}${row + 1}`,
        column,
        row,
        x: startX + column * layout.cols * grid.size,
        y: startY + row * layout.rows * grid.size,
      });
  return {
    orientation,
    squaresAcross,
    squaresDown,
    pagesAcross,
    pagesDown,
    cols: layout.cols,
    rows: layout.rows,
    mmPerPixel: SQUARE_MM / grid.size,
    pages,
  };
}

/**
 * The plans for both orientations, and the one that needs the fewest sheets
 * (portrait on a tie).
 */
export function planMapPrints(
  image: { width: number; height: number },
  grid: MapGrid,
): { plans: Record<PrintOrientation, PrintPlan>; best: PrintOrientation } {
  const plans = {
    portrait: planMapPrint(image, grid, "portrait"),
    landscape: planMapPrint(image, grid, "landscape"),
  };
  const best =
    plans.landscape.pages.length < plans.portrait.pages.length
      ? "landscape"
      : "portrait";
  return { plans, best };
}

/** The orientation that needs the fewest sheets (portrait on a tie). */
export function bestOrientation(
  image: { width: number; height: number },
  grid: MapGrid,
): PrintOrientation {
  return planMapPrints(image, grid).best;
}
