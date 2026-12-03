"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SQUARE_MM } from "@/domain/map-print";
import {
  creatureSize,
  MAX_TOKEN_COUNT,
  MAX_TOKENS,
  planTokenSheets,
  TOKEN_MM,
  TOKEN_PAGE,
  tokenSquares,
  tokenWidthMm,
  type TokenSheet,
} from "@/domain/token-print";

/** One monster to print tokens of. */
export type TokenSource = {
  key: string;
  name: string;
  /** Bestiary type, such as "Large beast"; its size sets the token size. */
  type: string;
  tokenUrl?: string;
  count: number;
};

const cm = (mm: number) => String(mm / 10).replace(".", ",");

/**
 * Prints monster tokens on A4 sheets, 2.4 cm per one-square token, through
 * the browser's print dialog like the map print view.
 */
export function TokenPrintDialog({
  load,
  hint,
  onClose,
}: {
  /** The monsters to offer, with a starting count for each. */
  load: () => Promise<TokenSource[]>;
  /** How the starting counts were chosen, shown above the list. */
  hint?: string;
  onClose: () => void;
}) {
  const [sources, setSources] = useState<TokenSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scaleBySize, setScaleBySize] = useState(true);
  const [numbered, setNumbered] = useState(false);
  const [cutLines, setCutLines] = useState(true);

  useEffect(() => {
    let active = true;
    load()
      .then((items) => active && setSources(items))
      .catch(
        (reason: unknown) =>
          active &&
          setError(
            reason instanceof Error
              ? reason.message
              : "The monsters could not be loaded.",
          ),
      );
    return () => {
      active = false;
    };
    // Loaded once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Print only the token sheets while this dialog is open.
  useEffect(() => {
    document.body.classList.add("printing-tokens");
    return () => document.body.classList.remove("printing-tokens");
  }, []);

  const sheets = useMemo(
    () =>
      planTokenSheets(
        (sources ?? []).map((source) => ({
          key: source.key,
          squares: tokenSquares(source.type, scaleBySize),
          count: source.count,
        })),
      ),
    [sources, scaleBySize],
  );
  const requested = (sources ?? []).reduce(
    (sum, source) => sum + Math.max(0, source.count),
    0,
  );
  const placed = sheets.reduce((sum, sheet) => sum + sheet.tokens.length, 0);
  const byKey = new Map((sources ?? []).map((source) => [source.key, source]));

  function setCount(key: string, count: number) {
    setSources((current) =>
      (current ?? []).map((source) =>
        source.key === key
          ? {
              ...source,
              count: Math.min(
                MAX_TOKEN_COUNT,
                Math.max(0, Math.floor(count) || 0),
              ),
            }
          : source,
      ),
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-white/10 bg-[#151820] text-stone-100 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Print monster tokens</DialogTitle>
          <DialogDescription className="text-stone-400">
            Tokens of {cm(TOKEN_MM)} × {cm(TOKEN_MM)} cm on A4 sheets, so each
            fits a {cm(SQUARE_MM)} cm square of a printed map. Set how many of
            each monster you need.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <p className="text-sm text-red-300">{error}</p>
        ) : !sources ? (
          <p className="text-sm text-stone-400">Loading the tokens…</p>
        ) : !sources.length ? (
          <p className="text-sm text-stone-400">
            There are no monsters to print tokens of.
          </p>
        ) : (
          <>
            {hint && <p className="text-xs text-stone-400">{hint}</p>}
            <ul
              aria-label="Tokens to print"
              className="divide-y divide-white/5 rounded-lg border border-white/10"
            >
              {sources.map((source) => {
                const size = creatureSize(source.type);
                const squares = tokenSquares(source.type, scaleBySize);
                return (
                  <li
                    key={source.key}
                    className="flex items-center gap-3 px-3 py-2 text-sm"
                  >
                    <TokenFace
                      source={source}
                      className="size-10 shrink-0"
                      label={false}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-amber-200">
                        {source.name || "Unnamed monster"}
                      </p>
                      <p className="truncate text-xs text-stone-400">
                        {size ?? "Size unknown"} · {cm(tokenWidthMm(squares))}{" "}
                        cm
                        {squares > 1
                          ? ` (${squares} × ${squares} squares)`
                          : ""}
                        {source.tokenUrl
                          ? ""
                          : " · no token image, prints the name"}
                      </p>
                    </div>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`One fewer ${source.name}`}
                      disabled={source.count <= 0}
                      onClick={() => setCount(source.key, source.count - 1)}
                    >
                      <Minus />
                    </Button>
                    <Input
                      aria-label={`Copies of ${source.name}`}
                      type="number"
                      min={0}
                      max={MAX_TOKEN_COUNT}
                      className="h-8 w-16 text-center"
                      value={source.count}
                      onChange={(event) =>
                        setCount(source.key, Number(event.target.value))
                      }
                    />
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`One more ${source.name}`}
                      disabled={source.count >= MAX_TOKEN_COUNT}
                      onClick={() => setCount(source.key, source.count + 1)}
                    >
                      <Plus />
                    </Button>
                  </li>
                );
              })}
            </ul>

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-stone-300">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={scaleBySize}
                  onCheckedChange={(value) => setScaleBySize(value === true)}
                />
                Size by creature size (Large 2 × 2 squares, Huge 3 × 3,
                Gargantuan 4 × 4)
              </label>
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={numbered}
                  onCheckedChange={(value) => setNumbered(value === true)}
                />
                Number the copies (1, 2, 3…)
              </label>
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={cutLines}
                  onCheckedChange={(value) => setCutLines(value === true)}
                />
                Print cut lines
              </label>
            </div>

            <p className="text-sm text-stone-300">
              {placed} {placed === 1 ? "token" : "tokens"} on {sheets.length} A4{" "}
              {sheets.length === 1 ? "sheet" : "sheets"}.
              {requested > placed &&
                ` At most ${MAX_TOKENS} tokens print at once; print the rest separately.`}
            </p>
            <p className="text-xs text-amber-200/80">
              In the print dialog choose scale 100% (&quot;Actual size&quot;),
              not &quot;Fit to page&quot;, and check that the bar on a printed
              sheet measures 5 cm.
            </p>
            <Button disabled={!placed} onClick={() => window.print()}>
              <Printer /> Print {sheets.length}{" "}
              {sheets.length === 1 ? "sheet" : "sheets"}
            </Button>
          </>
        )}
      </DialogContent>
      {sources &&
        placed > 0 &&
        createPortal(
          <TokenSheets
            sheets={sheets}
            sources={byKey}
            numbered={numbered}
            cutLines={cutLines}
          />,
          document.body,
        )}
    </Dialog>
  );
}

/** The token image, or the name in a circle when there is none. */
function TokenFace({
  source,
  className,
  style,
  label = true,
}: {
  source: TokenSource;
  className?: string;
  style?: React.CSSProperties;
  label?: boolean;
}) {
  if (source.tokenUrl)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={source.tokenUrl}
        alt=""
        loading="eager"
        className={className}
        style={{ objectFit: "contain", ...style }}
      />
    );
  return (
    <span
      className={`token-print-blank ${className ?? ""}`}
      style={style}
      aria-hidden={!label}
    >
      {label ? source.name : (source.name || "?").slice(0, 1)}
    </span>
  );
}

/** The A4 sheets themselves: hidden on screen, the only thing printed. */
function TokenSheets({
  sheets,
  sources,
  numbered,
  cutLines,
}: {
  sheets: TokenSheet[];
  sources: Map<string, TokenSource>;
  numbered: boolean;
  cutLines: boolean;
}) {
  const { width, height, cols, rows } = TOKEN_PAGE;
  const left = (width - cols * SQUARE_MM) / 2;
  const top = (height - rows * SQUARE_MM) / 2;
  const inset = (SQUARE_MM - TOKEN_MM) / 2;
  const mm = (value: number) => `${value}mm`;
  return (
    <div className="token-print-sheets">
      <style>{"@page { size: A4 portrait; margin: 0; }"}</style>
      {sheets.map((sheet, index) => (
        <section
          key={index}
          className="map-print-sheet"
          style={{ width: mm(width), height: mm(height) }}
        >
          <p
            className="map-print-label"
            style={{ left: mm(left), top: mm(Math.max(2, top - 7)) }}
          >
            <strong>Monster tokens</strong> · sheet {index + 1} of{" "}
            {sheets.length} · {cm(TOKEN_MM)} cm per square
          </p>
          {sheet.tokens.map((token) => {
            const source = sources.get(token.key);
            if (!source) return null;
            const size = tokenWidthMm(token.squares);
            const name = source.name || "Monster";
            return (
              <div
                key={`${token.key}:${token.copy}`}
                className={`token-print-token${cutLines ? " token-print-cut" : ""}`}
                data-token={name}
                style={{
                  left: mm(left + token.column * SQUARE_MM + inset),
                  top: mm(top + token.row * SQUARE_MM + inset),
                  width: mm(size),
                  height: mm(size),
                }}
              >
                <TokenFace
                  source={source}
                  style={{ width: "100%", height: "100%" }}
                />
                {numbered && (
                  <span
                    className="token-print-number"
                    style={{ fontSize: `${Math.min(12, 7 + token.squares)}pt` }}
                  >
                    {token.copy}
                  </span>
                )}
              </div>
            );
          })}
          <div
            className="map-print-scale"
            style={{ left: mm(left + 5), top: mm(top + rows * SQUARE_MM + 3) }}
          >
            <span style={{ width: mm(50) }} />5 cm: check before cutting
          </div>
        </section>
      ))}
    </div>
  );
}
