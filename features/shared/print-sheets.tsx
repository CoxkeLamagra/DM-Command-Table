"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { mm, type PrintOrientation } from "@/domain/print-page";

/**
 * The A4 sheets of a print view (maps, monster tokens). They are hidden on
 * screen and, while the view is mounted, they are the only thing the browser
 * prints, at their true size (see `.print-sheets` in app/globals.css).
 */
export function PrintSheets({
  className,
  orientation,
  children,
}: {
  /** Names this kind of print, e.g. "map-print-sheets". */
  className: string;
  orientation: PrintOrientation;
  children: ReactNode;
}) {
  useEffect(() => {
    document.body.classList.add("printing-sheets");
    return () => document.body.classList.remove("printing-sheets");
  }, []);
  return createPortal(
    <div className={`print-sheets ${className}`}>
      <style>{`@page { size: A4 ${orientation}; margin: 0; }`}</style>
      {children}
    </div>,
    document.body,
  );
}

/** One A4 sheet; its contents are placed in millimetres. */
export function PrintSheet({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}) {
  return (
    <section
      className="map-print-sheet"
      style={{ width: mm(width), height: mm(height) }}
    >
      {children}
    </section>
  );
}

/** The 5 cm test bar to measure a printed sheet with. */
export function ScaleBar({ left, top }: { left: number; top: number }) {
  return (
    <div className="map-print-scale" style={{ left: mm(left), top: mm(top) }}>
      <span style={{ width: mm(50) }} />5 cm: check before cutting
    </div>
  );
}

/** The reminder to print at 100%, shown above a print button. */
export function ActualSizeHint() {
  return (
    <p className="text-xs text-amber-200/80">
      In the print dialog choose scale 100% (&quot;Actual size&quot;), not
      &quot;Fit to page&quot;, and check that the bar on a printed sheet
      measures 5 cm.
    </p>
  );
}

/** An SVG path of straight lines, one `M x y L x y` per line. */
export function linesPath(lines: Iterable<readonly number[]>): string {
  let d = "";
  for (const [x1, y1, x2, y2] of lines) d += `M${x1} ${y1}L${x2} ${y2}`;
  return d;
}
