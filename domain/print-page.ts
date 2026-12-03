/**
 * Shared measures of the A4 print views (maps and monster tokens): every
 * sheet is laid out on a grid of 25 mm squares, centred on the page, so
 * printed tokens fit printed map squares.
 */

export type PrintOrientation = "portrait" | "landscape";

/** One printed grid square. */
export const SQUARE_MM = 25;

/** A4 in millimetres. */
export const A4: Record<PrintOrientation, { width: number; height: number }> = {
  portrait: { width: 210, height: 297 },
  landscape: { width: 297, height: 210 },
};

/** Top-left corner of `cols` × `rows` squares centred on a page. */
export function gridOrigin(
  page: { width: number; height: number },
  cols: number,
  rows: number,
): { left: number; top: number } {
  return {
    left: (page.width - cols * SQUARE_MM) / 2,
    top: (page.height - rows * SQUARE_MM) / 2,
  };
}

/** Millimetres as a CSS length. */
export const mm = (value: number) => `${value}mm`;

/** Millimetres as centimetres with a decimal comma, e.g. 24 → "2,4". */
export const cm = (value: number) => String(value / 10).replace(".", ",");

/** "1 sheet", "3 sheets", or with a kind "3 A4 sheets". */
export const sheetCount = (count: number, kind = "") =>
  `${count} ${kind ? `${kind} ` : ""}${count === 1 ? "sheet" : "sheets"}`;
