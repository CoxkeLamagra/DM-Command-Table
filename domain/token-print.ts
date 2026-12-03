/**
 * Printing monster tokens on A4: one token per 25 mm grid square, printed
 * 24 mm wide so it sits inside a square of a printed map (see map-print.ts).
 * Larger creatures can take the squares their size covers on a battle map.
 */
import { A4, SQUARE_MM } from "./print-page.ts";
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

/** White space left between neighbouring tokens, to cut them apart. */
export const TOKEN_GAP_MM = 3;
/** Distance from one token to the next: a one-square token plus the gap. */
export const TOKEN_PITCH_MM = TOKEN_MM + TOKEN_GAP_MM;

/**
 * A4 portrait with 7 × 10 token cells of 27 mm (186 × 267 mm of tokens)
 * centred, so 70 one-square tokens fit a sheet with 3 mm between them.
 */
export const TOKEN_PAGE = { ...A4.portrait, cols: 7, rows: 10 } as const;

/** Top-left corner of the token area on a sheet. */
export const TOKEN_ORIGIN = {
  left:
    (TOKEN_PAGE.width - (TOKEN_PAGE.cols * TOKEN_PITCH_MM - TOKEN_GAP_MM)) / 2,
  top:
    (TOKEN_PAGE.height - (TOKEN_PAGE.rows * TOKEN_PITCH_MM - TOKEN_GAP_MM)) / 2,
};

/**
 * Where a placed token prints, in millimetres from the sheet's top-left
 * corner. A token covering n cells is centred in their n × 27 − 3 mm, so
 * larger tokens also keep at least the gap to their neighbours.
 */
export function tokenBox(token: {
  column: number;
  row: number;
  squares: number;
}) {
  const size = tokenWidthMm(token.squares);
  const inset = (token.squares * TOKEN_PITCH_MM - TOKEN_GAP_MM - size) / 2;
  return {
    left: TOKEN_ORIGIN.left + token.column * TOKEN_PITCH_MM + inset,
    top: TOKEN_ORIGIN.top + token.row * TOKEN_PITCH_MM + inset,
    size,
  };
}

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

/**
 * A number of copies as typed: whole, at least `min` and at most
 * MAX_TOKEN_COUNT; anything that is not a number counts as `min`.
 */
export const clampTokenCount = (count: number, min = 0) =>
  Math.min(MAX_TOKEN_COUNT, Math.max(min, Math.floor(count) || min));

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
      count: Number.isFinite(request.count)
        ? clampTokenCount(request.count)
        : 0,
    }))
    .sort((a, b) => b.squares - a.squares || a.index - b.index);
  type Sheet = { used: boolean[][]; free: number; tokens: PlacedToken[] };
  const sheets: Sheet[] = [];
  const fits = (used: boolean[][], row: number, column: number, n: number) => {
    for (let y = row; y < row + n; y++)
      for (let x = column; x < column + n; x++) if (used[y][x]) return false;
    return true;
  };
  /** The first free spot for an n × n token, row by row, if any. */
  const spot = (sheet: Sheet, n: number) => {
    if (sheet.free < n * n) return null;
    for (let row = 0; row + n <= rows; row++)
      for (let column = 0; column + n <= cols; column++)
        if (fits(sheet.used, row, column, n)) return { row, column };
    return null;
  };
  let total = 0;
  for (const request of order) {
    const n = request.squares;
    for (let copy = 1; copy <= request.count && total < MAX_TOKENS; copy++) {
      let sheet: Sheet | undefined;
      let at: { row: number; column: number } | null = null;
      for (const candidate of sheets)
        if ((at = spot(candidate, n))) {
          sheet = candidate;
          break;
        }
      if (!sheet || !at) {
        sheet = {
          used: Array.from({ length: rows }, () =>
            Array<boolean>(cols).fill(false),
          ),
          free: rows * cols,
          tokens: [],
        };
        sheets.push(sheet);
        at = { row: 0, column: 0 };
      }
      for (let y = at.row; y < at.row + n; y++)
        for (let x = at.column; x < at.column + n; x++) sheet.used[y][x] = true;
      sheet.free -= n * n;
      sheet.tokens.push({ key: request.key, copy, squares: n, ...at });
      total++;
    }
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

/**
 * The monsters of a session's prepared encounters. Tokens can be reused from
 * one fight to the next, so each monster gets as many copies as the most it
 * appears in any single encounter. Customised monsters (copied out of the
 * Bestiary into an encounter) are matched back to a Bestiary monster by
 * name, so they keep their token; other non-player combatants go by name.
 */
export function preparedTokenGroups(
  encounters: Array<{
    monsters: Array<{ monsterId: string; quantity: number }>;
    combatants?: Array<{ kind: string; name: string }>;
  }>,
  bestiary: Array<{ id: string; name: string; type: string }>,
) {
  const byId = new Map(bestiary.map((monster) => [monster.id, monster]));
  const byName = new Map(
    bestiary.map((monster) => [monster.name.trim().toLowerCase(), monster]),
  );
  const groups = new Map<
    string,
    {
      key: string;
      monsterId: string | null;
      name: string;
      type: string;
      count: number;
    }
  >();
  for (const encounter of encounters) {
    const counts = new Map<string, number>();
    const add = (
      key: string,
      monsterId: string | null,
      name: string,
      type: string,
      quantity: number,
    ) => {
      counts.set(key, (counts.get(key) ?? 0) + quantity);
      if (!groups.has(key))
        groups.set(key, { key, monsterId, name, type, count: 0 });
    };
    for (const entry of encounter.monsters) {
      const monster = byId.get(entry.monsterId);
      if (!monster || entry.quantity <= 0) continue;
      add(
        `monster:${monster.id}`,
        monster.id,
        monster.name,
        monster.type,
        entry.quantity,
      );
    }
    for (const combatant of encounter.combatants ?? []) {
      if (combatant.kind === "player") continue;
      const name = combatant.name.trim();
      const monster = byName.get(name.toLowerCase());
      if (monster)
        add(`monster:${monster.id}`, monster.id, monster.name, monster.type, 1);
      else if (name) add(`name:${name.toLowerCase()}`, null, name, "", 1);
    }
    for (const [key, count] of counts) {
      const group = groups.get(key)!;
      group.count = Math.max(group.count, count);
    }
  }
  return [...groups.values()];
}
