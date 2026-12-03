/**
 * Printing monster tokens on A4: one token per 25 mm grid square, printed
 * 24 mm wide so it sits inside a square of a printed map (see map-print.ts).
 * Larger creatures can take the squares their size covers on a battle map.
 */
import { SQUARE_MM } from "./map-print.ts";
import { extractMonsterToken, tokenImageUrl } from "./monster-stat-block.ts";

/** Width of a one-square token; 1 mm narrower than the square. */
export const TOKEN_MM = 24;
/** Copies of one token per print, and tokens per print in all. */
export const MAX_TOKEN_COUNT = 99;
export const MAX_TOKENS = 600;

export type CreatureSize =
  "Tiny" | "Small" | "Medium" | "Large" | "Huge" | "Gargantuan";

/** Squares a creature of each size covers on the grid. */
export const SIZE_SQUARES: Record<CreatureSize, number> = {
  Tiny: 1,
  Small: 1,
  Medium: 1,
  Large: 2,
  Huge: 3,
  Gargantuan: 4,
};

/**
 * The creature size at the start of a Bestiary type such as "Large beast" or
 * "Medium/Small humanoid (elf)"; the first listed size wins.
 */
export function creatureSize(type: string): CreatureSize | null {
  const match = type
    .trim()
    .match(/^(tiny|small|medium|large|huge|gargantuan)\b/i);
  if (!match) return null;
  const word = match[1].toLowerCase();
  return (word[0].toUpperCase() + word.slice(1)) as CreatureSize;
}

/** Squares one token takes: 1, or the creature's size when scaling. */
export function tokenSquares(type: string, scaleBySize: boolean): number {
  if (!scaleBySize) return 1;
  const size = creatureSize(type);
  return size ? SIZE_SQUARES[size] : 1;
}

/** Printed width of a token that covers `squares` squares. */
export const tokenWidthMm = (squares: number) =>
  squares * SQUARE_MM - (SQUARE_MM - TOKEN_MM);

/** The stored token image of a monster or combat snapshot, if it has one. */
export function monsterTokenUrl(monster: {
  token?: string;
  abilities?: string;
}): string | undefined {
  return (
    tokenImageUrl(monster.token ?? "") ??
    extractMonsterToken(monster.abilities ?? "").tokenUrl
  );
}

/** A4 portrait, 7 × 11 squares of 25 mm (175 × 275 mm) centred. */
export const TOKEN_PAGE = {
  width: 210,
  height: 297,
  cols: 7,
  rows: 11,
} as const;

export type TokenRequest = {
  key: string;
  /** Squares across (and down) one token covers. */
  squares: number;
  count: number;
};

export type PlacedToken = {
  key: string;
  /** Copy number of this token, from 1. */
  copy: number;
  squares: number;
  /** Top-left square on the page. */
  column: number;
  row: number;
};

export type TokenSheet = { tokens: PlacedToken[] };

const clampCount = (count: number) =>
  Number.isFinite(count)
    ? Math.min(MAX_TOKEN_COUNT, Math.max(0, Math.floor(count)))
    : 0;

/**
 * Lays tokens out on A4 sheets. Bigger tokens go first, then each token takes
 * the first free spot (row by row) on the first sheet with room, so smaller
 * tokens fill the gaps that larger ones leave. Requests keep their order
 * within a size. Stops after MAX_TOKENS tokens.
 */
export function planTokenSheets(requests: TokenRequest[]): TokenSheet[] {
  const { cols, rows } = TOKEN_PAGE;
  const order = requests
    .map((request, index) => ({
      ...request,
      index,
      squares: Math.min(
        Math.max(1, Math.floor(request.squares) || 1),
        Math.min(cols, rows),
      ),
      count: clampCount(request.count),
    }))
    .sort((a, b) => b.squares - a.squares || a.index - b.index);
  const sheets: { used: boolean[][]; tokens: PlacedToken[] }[] = [];
  const newSheet = () => {
    const sheet = {
      used: Array.from({ length: rows }, () =>
        Array<boolean>(cols).fill(false),
      ),
      tokens: [] as PlacedToken[],
    };
    sheets.push(sheet);
    return sheet;
  };
  const fits = (used: boolean[][], row: number, column: number, n: number) => {
    if (row + n > rows || column + n > cols) return false;
    for (let y = row; y < row + n; y++)
      for (let x = column; x < column + n; x++) if (used[y][x]) return false;
    return true;
  };
  let total = 0;
  for (const request of order)
    for (let copy = 1; copy <= request.count && total < MAX_TOKENS; copy++) {
      const n = request.squares;
      let placed = false;
      for (const sheet of [...sheets, null]) {
        const target = sheet ?? newSheet();
        for (let row = 0; row < rows && !placed; row++)
          for (let column = 0; column < cols && !placed; column++)
            if (fits(target.used, row, column, n)) {
              for (let y = row; y < row + n; y++)
                for (let x = column; x < column + n; x++)
                  target.used[y][x] = true;
              target.tokens.push({
                key: request.key,
                copy,
                squares: n,
                column,
                row,
              });
              placed = true;
            }
        if (placed) break;
      }
      total++;
    }
  return sheets.map(({ tokens }) => ({ tokens }));
}

/**
 * The monsters of a combat, one entry per Bestiary monster (or per name for
 * combatants without one) with as many copies as there are combatants.
 * Players are left out.
 */
export function combatTokenGroups(
  combatants: Array<{
    kind: string;
    monsterId: string | null;
    name: string;
    snapshot?: {
      name: string;
      type: string;
      token?: string;
      abilities: string;
    } | null;
  }>,
) {
  const groups = new Map<
    string,
    {
      key: string;
      monsterId: string | null;
      name: string;
      type: string;
      tokenUrl?: string;
      count: number;
    }
  >();
  for (const combatant of combatants) {
    if (combatant.kind === "player") continue;
    const key = combatant.monsterId
      ? `monster:${combatant.monsterId}`
      : `name:${combatant.name.trim().toLowerCase()}`;
    const group = groups.get(key);
    const tokenUrl = combatant.snapshot
      ? monsterTokenUrl(combatant.snapshot)
      : undefined;
    if (group) {
      group.count++;
      group.tokenUrl ??= tokenUrl;
      if (!group.type && combatant.snapshot?.type)
        group.type = combatant.snapshot.type;
    } else
      groups.set(key, {
        key,
        monsterId: combatant.monsterId,
        name: combatant.snapshot?.name || combatant.name,
        type: combatant.snapshot?.type ?? "",
        tokenUrl,
        count: 1,
      });
  }
  return [...groups.values()];
}
