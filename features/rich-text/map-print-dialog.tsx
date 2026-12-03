"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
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
  normalizeGrid,
  PAGE_LAYOUT,
  planMapPrints,
  type MapGrid,
  type PrintPlan,
} from "@/domain/map-print";
import {
  gridOrigin,
  mm,
  sheetCount,
  SQUARE_MM,
  type PrintOrientation,
} from "@/domain/print-page";
import { getMapGrid, saveMapGrid } from "@/features/shared/api/media";
import {
  ActualSizeHint,
  linesPath,
  PrintSheet,
  PrintSheets,
  ScaleBar,
} from "@/features/shared/print-sheets";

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

  // Both orientations are planned once per image and grid: the buttons show
  // the sheet count of each and the best one is chosen until the DM picks.
  const grid = useMemo(
    () => (editing ? gridOf(draft) : saved),
    [editing, draft, saved],
  );
  const plans = useMemo(
    () => (image && grid ? planMapPrints(image, grid) : null),
    [image, grid],
  );
  const chosen = orientation ?? plans?.best ?? "portrait";
  const plan = plans?.plans[chosen] ?? null;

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
                  {sheetCount(plans?.plans[value].pages.length ?? 0)})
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
              {plan.pagesDown} = {sheetCount(plan.pages.length, "A4")} of{" "}
              {plan.cols} × {plan.rows} squares.
            </p>
            <ActualSizeHint />
            <Button onClick={() => window.print()}>
              <Printer /> Print {sheetCount(plan.pages.length)}
            </Button>
          </div>
        )}
      </DialogContent>
      {plan && image && (
        <MapSheets
          src={src}
          title={title}
          image={image}
          plan={plan}
          drawGrid={drawGrid}
        />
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
  // One path for all grid lines: hundreds of <line> elements re-rendered on
  // every keystroke made adjusting the grid slow on large maps.
  const gridPath = useMemo(() => {
    if (!image || !grid || !showGrid || image.width / grid.size >= 400)
      return "";
    const lines: number[][] = [];
    for (let x = grid.offsetX; x <= image.width; x += grid.size)
      lines.push([x, 0, x, image.height]);
    for (let y = grid.offsetY; y <= image.height; y += grid.size)
      lines.push([0, y, image.width, y]);
    return linesPath(lines);
  }, [image, grid, showGrid]);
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
            {gridPath && (
              <path
                d={gridPath}
                fill="none"
                stroke="#fbbf24"
                strokeOpacity={0.8}
                strokeWidth={stroke}
              />
            )}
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
function MapSheets({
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
  const { left, top } = gridOrigin(layout, plan.cols, plan.rows);
  // Print grid lines on the squares of one sheet; the same on every sheet.
  const gridPath = linesPath([
    ...Array.from({ length: plan.cols + 1 }, (_, n) => [
      n * SQUARE_MM,
      0,
      n * SQUARE_MM,
      areaHeight,
    ]),
    ...Array.from({ length: plan.rows + 1 }, (_, n) => [
      0,
      n * SQUARE_MM,
      areaWidth,
      n * SQUARE_MM,
    ]),
  ]);
  const mark = (style: CSSProperties) => (
    <span
      style={{ position: "absolute", background: "#000", ...style }}
      aria-hidden
    />
  );
  return (
    <PrintSheets className="map-print-sheets" orientation={plan.orientation}>
      {plan.pages.map((page, index) => (
        <PrintSheet
          key={page.label}
          width={layout.width}
          height={layout.height}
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
                <path
                  d={gridPath}
                  fill="none"
                  stroke="#000"
                  strokeOpacity={0.6}
                  strokeWidth={0.2}
                />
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
          <ScaleBar
            left={left + 5}
            top={top + areaHeight + Math.min(4, (top - 4) / 2)}
          />
        </PrintSheet>
      ))}
    </PrintSheets>
  );
}
