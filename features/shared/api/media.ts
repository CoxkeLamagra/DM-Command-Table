import type { Screenshot } from "@/domain/types";
import type { MapGrid } from "@/domain/map-print";
import { json, requestJson } from "./transport";
export async function uploadScreenshot(
  file: File,
  deduplicateToken = false,
): Promise<string> {
  const form = new FormData();
  form.set("file", file);
  if (deduplicateToken) form.set("deduplicateToken", "true");
  return (
    await requestJson<{ screenshot: { url: string } }>("/api/screenshots", {
      method: "POST",
      body: form,
    })
  ).screenshot.url;
}

export async function listScreenshots(): Promise<Screenshot[]> {
  return (await requestJson<{ screenshots: Screenshot[] }>("/api/screenshots"))
    .screenshots;
}

export async function deleteScreenshot(id: string): Promise<void> {
  await requestJson(`/api/screenshots/${id}`, { method: "DELETE" });
}

export type MapGridState = { grid: MapGrid | null; canEdit: boolean };

/** The print grid of a stored image and whether the caller may change it. */
export async function getMapGrid(id: string): Promise<MapGridState> {
  return requestJson(`/api/screenshots/${id}/grid`);
}

/** Saves (or with null clears) the print grid of a stored image. */
export async function saveMapGrid(
  id: string,
  grid: MapGrid | null,
): Promise<MapGridState> {
  return requestJson(`/api/screenshots/${id}/grid`, json("PUT", { grid }));
}
