"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { toast } from "sonner";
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
import {
  bestOrientation,
  normalizeGrid,
  PAGE_LAYOUT,
  planMapPrint,
  SQUARE_MM,
  type MapGrid,
  type PrintOrientation,
  type PrintPlan,
} from "@/domain/map-print";
import { getMapGrid, saveMapGrid } from "@/features/shared/api/media";

type Size = { width: number; height: number };
type GridDraft = { size: string; offsetX: string; offsetY: string };

const draftOf = (grid: MapGrid | null, image: Size | null): GridDraft => ({
  size: String(grid?.size ?? (image ? Math.round(image.width / 20) : 100)),
  offsetX: String(grid?.offsetX ?? 0),
  offsetY: String(grid?.offsetY ?? 0),
});

const gridOf = (draft: GridDraft) =>
  normalizeGrid({
    size: Number(draft.size),
    offsetX: Number(draft.offsetX),
    offsetY: Number(draft.offsetY),
  });

/**
 * Prints a stored map on A4 sheets, 25 mm per grid square, split along the
 * grid. The grid comes from the adventure import or is set here by hand.
 */
export function MapPrintDialog({
  src,
  title,
  onClose,
}: {
  src: string;
  title: string;
  onClose: () => void;
}) {
  const id = src.split("/").pop() ?? "";
  const [image, setImage] = useState<Size | null>(null);
  const [saved, setSaved] = useState<MapGrid | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<GridDraft>(draftOf(null, null));
  const [orientation, setOrientation] = useState<PrintOrientation | null>(null);
  const [drawGrid, setDrawGrid] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    getMapGrid(id)
      .then((state) => {
        if (!active) return;
        setSaved(state.grid);
        setCanEdit(state.canEdit);
        setEditing(!state.grid);
        setDraft(draftOf(state.grid, null));
      })
      .catch(() => active && setEditing(true))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id]);

  // Print only the sheets while this dialog is open.
  useEffect(() => {
    document.body.classList.add("printing-map");
    return () => document.body.classList.remove("printing-map");
  }, []);

  const grid = editing ? gridOf(draft) : saved;
  const chosen =
    orientation ?? (image && grid ? bestOrientation(image, grid) : "portrait");
  const plan = useMemo(
    () => (image && grid ? planMapPrint(image, grid, chosen) : null),
    [image, grid, chosen],
  );
  const sheets = (value: PrintOrientation) =>
    image && grid ? planMapPrint(image, grid, value).pages.length : 0;

  function setField(field: keyof GridDraft, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  async function saveGrid() {
    const next = gridOf(draft);
    if (!next) return;
    setSaving(true);
    try {
      const state = await saveMapGrid(id, next);
      setSaved(state.grid);
      setEditing(false);
      toast.success("Map grid saved.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "The grid was not saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-white/10 bg-[#151820] text-stone-100 sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Print map</DialogTitle>
          <DialogDescription className="text-stone-400">
            {title || "Map"} on A4 sheets, one grid square per {SQUARE_MM / 10}{" "}
            cm. Cut each sheet on the outer grid lines and lay them out by their
            labels.
          </DialogDescription>
        </DialogHeader>

        <MapPreview
          src={src}
          image={image}
          grid={grid}
          plan={plan}
          showGrid={editing}
          onLoad={setImage}
          onPick={
            editing
              ? (x, y) =>
                  setDraft((current) => ({
                    ...current,
                    offsetX: String(Math.round(x * 10) / 10),
                    offsetY: String(Math.round(y * 10) / 10),
                  }))
              : undefined
          }
        />

        {loading ? (
          <p className="text-sm text-stone-400">Loading the map grid…</p>
        ) : editing ? (
          <div className="space-y-3 rounded-lg border border-white/10 p-3">
            <p className="text-sm text-stone-300">
              {saved
                ? "Adjust the grid until the amber lines sit on the map's grid."
                : "This map has no grid yet. Set the square size until the amber lines sit on the map's grid, then click a grid corner on the map to line them up."}
            </p>
            <div className="grid gap-3 sm:grid-cols-4">
              <label className="space-y-1 text-xs text-stone-400">
                Square size (pixels)
                <Input
                  type="number"
                  min={8}
                  step={0.1}
                  value={draft.size}
                  onChange={(event) => setField("size", event.target.value)}
                />
              </label>
              <label className="space-y-1 text-xs text-stone-400">
                Squares across
                <Input
                  type="number"
                  min={1}
                  step={1}
                  value={
                    image && Number(draft.size) > 0
                      ? String(
                          Math.round((image.width / Number(draft.size)) * 10) /
                            10,
                        )
                      : ""
                  }
                  onChange={(event) => {
                    const squares = Number(event.target.value);
                    if (image && squares > 0)
                      setField(
                        "size",
                        String(Math.round((image.width / squares) * 100) / 100),
                      );
                  }}
                />
              </label>
              <label className="space-y-1 text-xs text-stone-400">
                Line offset X
                <Input
                  type="number"
                  step={0.5}
                  value={draft.offsetX}
                  onChange={(event) => setField("offsetX", event.target.value)}
                />
              </label>
              <label className="space-y-1 text-xs text-stone-400">
                Line offset Y
                <Input
                  type="number"
                  step={0.5}
                  value={draft.offsetY}
                  onChange={(event) => setField("offsetY", event.target.value)}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              {canEdit && (
                <Button
                  size="sm"
                  disabled={!gridOf(draft) || saving}
                  onClick={() => void saveGrid()}
                >
                  Save grid
                </Button>
              )}
              {saved && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDraft(draftOf(saved, image));
                    setEditing(false);
                  }}
                >
                  Cancel
                </Button>
              )}
              {!canEdit && (
                <p className="text-xs text-stone-500">
                  Only the campaign&apos;s owner or editors can save a grid;
                  this one is used for this print only.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-sm text-stone-300">
            <span>Grid: one square is {saved?.size} pixels of the map.</span>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => {
                setDraft(draftOf(saved, image));
                setEditing(true);
              }}
            >
              Adjust grid
            </Button>
          </div>
        )}

        {plan && (
          <div className="space-y-3 rounded-lg border border-white/10 p-3 text-sm">
            <div className="flex flex-wrap gap-2">
              {(["portrait", "landscape"] as const).map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={chosen === value ? "default" : "outline"}
                  onClick={() => setOrientation(value)}
                >
                  {value === "portrait" ? "Portrait" : "Landscape"} (
                  {sheets(value)} {sheets(value) === 1 ? "sheet" : "sheets"})
                </Button>
              ))}
              <label className="ml-auto flex items-center gap-2 text-xs text-stone-400">
                <Checkbox
                  checked={drawGrid}
                  onCheckedChange={(value) => setDrawGrid(value === true)}
                />
                Print grid lines
              </label>
            </div>
            <p className="text-stone-300">
              The map is {plan.squaresAcross} × {plan.squaresDown} squares (
              {(plan.squaresAcross * SQUARE_MM) / 10} ×{" "}
              {(plan.squaresDown * SQUARE_MM) / 10} cm): {plan.pagesAcross} ×{" "}
              {plan.pagesDown} = {plan.pages.length} A4{" "}
              {plan.pages.length === 1 ? "sheet" : "sheets"} of {plan.cols} ×{" "}
              {plan.rows} squares.
            </p>
            <p className="text-xs text-amber-200/80">
              In the print dialog choose scale 100% (&quot;Actual size&quot;),
              not &quot;Fit to page&quot;, and check that the bar on a printed
              sheet measures 5 cm.
            </p>
            <Button onClick={() => window.print()}>
              <Printer /> Print {plan.pages.length}{" "}
              {plan.pages.length === 1 ? "sheet" : "sheets"}
            </Button>
          </div>
        )}
      </DialogContent>
      {plan &&
        image &&
        createPortal(
          <PrintSheets
            src={src}
            title={title}
            image={image}
            plan={plan}
            drawGrid={drawGrid}
          />,
          document.body,
        )}
    </Dialog>
  );
}

/** The map with the grid and the sheet boundaries drawn over it. */
function MapPreview({
  src,
  image,
  grid,
  plan,
  showGrid,
  onLoad,
  onPick,
}: {
  src: string;
  image: Size | null;
  grid: MapGrid | null;
  plan: PrintPlan | null;
  showGrid: boolean;
  onLoad: (size: Size) => void;
  onPick?: (x: number, y: number) => void;
}) {
  const lines: number[][] = [];
  if (image && grid && showGrid && image.width / grid.size < 400) {
    for (let x = grid.offsetX; x <= image.width; x += grid.size)
      lines.push([x, 0, x, image.height]);
    for (let y = grid.offsetY; y <= image.height; y += grid.size)
      lines.push([0, y, image.width, y]);
  }
  const stroke = image ? Math.max(image.width, image.height) / 500 : 1;
  return (
    <div className="flex justify-center rounded-lg bg-black/30 p-2">
      <div className="relative inline-block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          className={`block max-h-[50vh] max-w-full ${onPick ? "cursor-crosshair" : ""}`}
          onLoad={(event) =>
            onLoad({
              width: event.currentTarget.naturalWidth,
              height: event.currentTarget.naturalHeight,
            })
          }
          onClick={(event) => {
            if (!onPick || !image) return;
            const box = event.currentTarget.getBoundingClientRect();
            onPick(
              ((event.clientX - box.left) / box.width) * image.width,
              ((event.clientY - box.top) / box.height) * image.height,
            );
          }}
        />
        {image && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox={`0 0 ${image.width} ${image.height}`}
            preserveAspectRatio="none"
            aria-hidden
          >
            {lines.map(([x1, y1, x2, y2], index) => (
              <line
                key={index}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="#fbbf24"
                strokeOpacity={0.8}
                strokeWidth={stroke}
              />
            ))}
            {plan &&
              grid &&
              plan.pages.map((page) => (
                <g key={page.label}>
                  <rect
                    x={page.x}
                    y={page.y}
                    width={plan.cols * grid.size}
                    height={plan.rows * grid.size}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={stroke * 2}
                  />
                  <text
                    x={Math.max(page.x, 0) + grid.size * 0.3}
                    y={Math.max(page.y, 0) + grid.size * 0.9}
                    fill="#38bdf8"
                    stroke="#000"
                    strokeWidth={stroke}
                    paintOrder="stroke"
                    fontSize={grid.size * 0.8}
                    fontWeight={700}
                  >
                    {page.label}
                  </text>
                </g>
              ))}
          </svg>
        )}
      </div>
    </div>
  );
}

/** The A4 sheets themselves: hidden on screen, the only thing printed. */
function PrintSheets({
  src,
  title,
  image,
  plan,
  drawGrid,
}: {
  src: string;
  title: string;
  image: Size;
  plan: PrintPlan;
  drawGrid: boolean;
}) {
  const layout = PAGE_LAYOUT[plan.orientation];
  const areaWidth = plan.cols * SQUARE_MM;
  const areaHeight = plan.rows * SQUARE_MM;
  const left = (layout.width - areaWidth) / 2;
  const top = (layout.height - areaHeight) / 2;
  const mm = (value: number) => `${value}mm`;
  const mark = (style: CSSProperties) => (
    <span
      style={{ position: "absolute", background: "#000", ...style }}
      aria-hidden
    />
  );
  return (
    <div className="map-print-sheets">
      <style>{`@page { size: A4 ${plan.orientation}; margin: 0; }`}</style>
      {plan.pages.map((page, index) => (
        <section
          key={page.label}
          className="map-print-sheet"
          style={{ width: mm(layout.width), height: mm(layout.height) }}
        >
          <p
            className="map-print-label"
            style={{ left: mm(left), top: mm(Math.max(2, top - 9)) }}
          >
            <strong>{page.label}</strong> · {title || "Map"} · sheet {index + 1}{" "}
            of {plan.pages.length} ({plan.pagesAcross} across × {plan.pagesDown}{" "}
            down)
          </p>
          <div
            style={{
              position: "absolute",
              left: mm(left),
              top: mm(top),
              width: mm(areaWidth),
              height: mm(areaHeight),
              overflow: "hidden",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt=""
              style={{
                position: "absolute",
                maxWidth: "none",
                left: mm(-page.x * plan.mmPerPixel),
                top: mm(-page.y * plan.mmPerPixel),
                width: mm(image.width * plan.mmPerPixel),
                height: mm(image.height * plan.mmPerPixel),
              }}
            />
            {drawGrid && (
              <svg
                style={{ position: "absolute", inset: 0 }}
                width={mm(areaWidth)}
                height={mm(areaHeight)}
                viewBox={`0 0 ${areaWidth} ${areaHeight}`}
                aria-hidden
              >
                {Array.from({ length: plan.cols + 1 }, (_, n) => (
                  <line
                    key={`x${n}`}
                    x1={n * SQUARE_MM}
                    y1={0}
                    x2={n * SQUARE_MM}
                    y2={areaHeight}
                    stroke="#000"
                    strokeOpacity={0.6}
                    strokeWidth={0.2}
                  />
                ))}
                {Array.from({ length: plan.rows + 1 }, (_, n) => (
                  <line
                    key={`y${n}`}
                    x1={0}
                    y1={n * SQUARE_MM}
                    x2={areaWidth}
                    y2={n * SQUARE_MM}
                    stroke="#000"
                    strokeOpacity={0.6}
                    strokeWidth={0.2}
                  />
                ))}
              </svg>
            )}
          </div>
          {/* Trim marks on the outer grid lines, just outside the map. */}
          {[left, left + areaWidth].flatMap((x) =>
            [top, top + areaHeight].flatMap((y) => [
              <span key={`h${x}-${y}`}>
                {mark({
                  left: mm(x < layout.width / 2 ? x - 4 : x + 1),
                  top: mm(y - 0.1),
                  width: mm(3),
                  height: mm(0.2),
                })}
              </span>,
              <span key={`v${x}-${y}`}>
                {mark({
                  left: mm(x - 0.1),
                  top: mm(y < layout.height / 2 ? y - 4 : y + 1),
                  width: mm(0.2),
                  height: mm(3),
                })}
              </span>,
            ]),
          )}
          <div
            className="map-print-scale"
            style={{
              left: mm(left + 5),
              top: mm(top + areaHeight + Math.min(4, (top - 4) / 2)),
            }}
          >
            <span style={{ width: mm(50) }} />5 cm: check before cutting
          </div>
        </section>
      ))}
    </div>
  );
}
