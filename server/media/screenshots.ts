import {
  findReusableToken,
  reusableToken,
  tokenHash,
} from "./reusable-token.ts";
import { extractLocalImageIds } from "../../domain/local-media.ts";
import { normalizeGrid, type MapGrid } from "../../domain/map-print.ts";
import { storagePaths } from "../config.ts";
import { mkdir, open, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { DatabaseSync } from "node:sqlite";
import { runTransaction } from "../../db/transaction.ts";
import { statement } from "../../db/statements.ts";
import { PublicApiError } from "../http/errors.ts";
import { getServerSettings } from "../administration/server-settings.ts";
import { requireCampaignEdit } from "../campaigns/access.ts";
export type Screenshot = {
  id: string;
  name: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
  url: string;
};
sharp.block({
  operation: [
    "VipsForeignLoadSvg",
    "VipsForeignLoadSvgFile",
    "VipsForeignLoadSvgBuffer",
  ],
});

// Decoding is the memory-heavy step (a 40 MP upload is 160 MB of pixels), so
// at most MAX_IMAGE_DECODES images are decoded at once across the server.
// Uploads fail fast when the slots are taken; server-side imports (adventure
// maps, monster tokens) wait their turn instead of losing the image.
let activeImageDecodes = 0;
const MAX_IMAGE_DECODES = 2;
const decodeQueue: (() => void)[] = [];

async function withImageDecode<T>(
  wait: boolean,
  work: () => Promise<T>,
): Promise<T> {
  if (activeImageDecodes < MAX_IMAGE_DECODES) activeImageDecodes += 1;
  else if (!wait)
    throw new PublicApiError(
      "Image processing is busy. Please try again shortly.",
      503,
    );
  // A released slot is handed straight to the waiter, so the count stays.
  else await new Promise<void>((resolve) => decodeQueue.push(resolve));
  try {
    return await work();
  } finally {
    const next = decodeQueue.shift();
    if (next) next();
    else activeImageDecodes -= 1;
  }
}

const TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
export function listScreenshots(
  database: DatabaseSync,
  userId: string,
  admin: boolean,
): Screenshot[] {
  const rows = statement(
    database,
    `SELECT DISTINCT s.id, s.original_name AS name, s.size, COALESCE(u.username, 'Deleted account') AS uploadedBy, s.created_at AS createdAt FROM screenshots s LEFT JOIN users u ON u.id=s.uploaded_by LEFT JOIN screenshot_references r ON r.screenshot_id=s.id LEFT JOIN campaigns c ON c.id=r.campaign_id LEFT JOIN campaign_members m ON m.campaign_id=c.id AND m.user_id=? WHERE ?=1 OR s.uploaded_by=? OR c.owner_id=? OR m.user_id=? ORDER BY s.created_at DESC`,
  ).all(userId, admin ? 1 : 0, userId, userId, userId) as Array<
    Omit<Screenshot, "createdAt" | "url"> & { createdAt: number }
  >;
  return rows.map((row) => ({
    ...row,
    createdAt: new Date(row.createdAt).toISOString(),
    url: `/api/screenshots/${row.id}`,
  }));
}
export async function saveScreenshot(
  database: DatabaseSync,
  file: File,
  userId: string,
  deduplicate = false,
): Promise<Screenshot> {
  const settings = getServerSettings(database);
  const uploadLimit = settings.uploadLimitMb * 1024 * 1024;
  if (!TYPES.has(file.type) || file.size < 1 || file.size > uploadLimit)
    throw new PublicApiError(
      `Select a PNG, JPEG, WebP, or GIF image no larger than ${settings.uploadLimitMb} MB.`,
    );
  const input = Buffer.from(await file.arrayBuffer());
  const bytes = await withImageDecode(false, async () => {
    try {
      return await encodeImage(input, { limitInputPixels: 40_000_000 });
    } catch {
      throw new PublicApiError(
        "The uploaded file is not a valid supported image.",
        415,
      );
    }
  });
  return storeImage(database, bytes, file.name, userId, deduplicate);
}

/**
 * Stores an image the server read itself (an adventure map or monster token
 * from the local 5etools copy) in the caller's images, reusing an identical
 * one. It is decoded, optionally shrunk to `maxDimension` pixels on its
 * longest side and encoded once, waiting for a free decode slot instead of
 * failing when uploads are busy. Quotas apply as for uploads.
 */
export async function saveImportedImage(
  database: DatabaseSync,
  input: Buffer,
  name: string,
  userId: string,
  options: { maxDimension?: number; limitInputPixels?: number } = {},
): Promise<Screenshot> {
  const bytes = await withImageDecode(true, () =>
    encodeImage(input, {
      limitInputPixels: options.limitInputPixels ?? 40_000_000,
      maxDimension: options.maxDimension,
    }),
  );
  return storeImage(database, bytes, name, userId, true);
}

/**
 * Decodes a PNG, JPEG, WebP or GIF and encodes it as WebP. Without
 * `maxDimension` the result is byte-identical for identical input, so a token
 * imported twice (by hand or with an adventure) is stored once.
 */
async function encodeImage(
  input: Buffer,
  options: { limitInputPixels: number; maxDimension?: number },
): Promise<Buffer> {
  const image = sharp(input, {
    animated: !options.maxDimension,
    limitInputPixels: options.limitInputPixels,
  });
  const metadata = await image.metadata();
  if (!["png", "jpeg", "webp", "gif"].includes(metadata.format ?? ""))
    throw new Error("Unsupported decoded image format");
  if (!options.maxDimension)
    return image.rotate().webp({ quality: 88 }).toBuffer();
  // Large maps: one resize and a faster encode (about 2 s for 2560 px).
  return image
    .rotate()
    .resize(options.maxDimension, options.maxDimension, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 88, effort: 2 })
    .toBuffer();
}

async function storeImage(
  database: DatabaseSync,
  bytes: Buffer,
  name: string,
  userId: string,
  deduplicate: boolean,
): Promise<Screenshot> {
  const settings = getServerSettings(database);
  const id = crypto.randomUUID();
  const filename = `${id}.webp`;
  const hash = deduplicate ? tokenHash(bytes) : null;
  if (deduplicate) {
    const existing = await findReusableToken(database, userId, bytes);
    if (existing) return existing;
  }
  let reused: Screenshot | undefined;
  const quota = settings.screenshotQuotaMb * 1024 * 1024;
  const globalQuota = settings.screenshotGlobalQuotaMb * 1024 * 1024;
  const directory = uploadDirectory();
  await mkdir(directory, { recursive: true });
  const now = Date.now();
  try {
    await writeFile(path.join(directory, filename), bytes, {
      flag: "wx",
      mode: 0o600,
    });
    runTransaction(database, () => {
      // A concurrent upload may have completed during the file write.
      if (hash && (reused = reusableToken(database, userId, hash))) return;
      const used = (
        statement(
          database,
          "SELECT COALESCE(SUM(size),0) AS size FROM screenshots WHERE uploaded_by=?",
        ).get(userId) as { size: number }
      ).size;
      const globalUsed = (
        statement(
          database,
          "SELECT COALESCE(SUM(size),0) AS size FROM screenshots",
        ).get() as { size: number }
      ).size;
      if (used + bytes.length > quota)
        throw new PublicApiError(
          "Your screenshot storage quota has been reached.",
          413,
        );
      if (globalUsed + bytes.length > globalQuota)
        throw new PublicApiError(
          "The server screenshot storage quota has been reached.",
          413,
        );
      statement(
        database,
        "INSERT INTO screenshots (id,filename,original_name,mime_type,size,uploaded_by,created_at,content_hash) VALUES (?,?,?,?,?,?,?,?)",
      ).run(
        id,
        filename,
        path.basename(name).slice(0, 160) || "screenshot",
        "image/webp",
        bytes.length,
        userId,
        now,
        hash,
      );
    });
  } catch (error) {
    statement(database, "DELETE FROM screenshots WHERE id = ?").run(id);
    await unlink(path.join(directory, filename)).catch(() => undefined);
    throw error;
  }
  if (reused) {
    await unlink(path.join(directory, filename)).catch(() => undefined);
    return reused;
  }
  return {
    id,
    name,
    size: bytes.length,
    uploadedBy: userId,
    createdAt: new Date(now).toISOString(),
    url: `/api/screenshots/${id}`,
  };
}
export function screenshotFile(
  database: DatabaseSync,
  id: string,
  userId: string,
  admin: boolean,
) {
  const row = statement(
    database,
    `SELECT s.filename,s.mime_type AS mimeType FROM screenshots s WHERE s.id=? AND (?=1 OR s.uploaded_by=? OR EXISTS (SELECT 1 FROM screenshot_references r JOIN campaigns c ON c.id=r.campaign_id LEFT JOIN campaign_members m ON m.campaign_id=c.id AND m.user_id=? WHERE r.screenshot_id=s.id AND (c.owner_id=? OR m.user_id=?)))`,
  ).get(id, admin ? 1 : 0, userId, userId, userId, userId) as
    { filename: string; mimeType: string } | undefined;
  if (!row) return null;
  return { path: screenshotPath(row.filename), mimeType: row.mimeType };
}

export async function readScreenshot(
  database: DatabaseSync,
  id: string,
  userId: string,
  admin: boolean,
  maximumBytes = Infinity,
) {
  const file = screenshotFile(database, id, userId, admin);
  if (!file) return null;
  let handle;
  try {
    handle = await open(file.path, "r");
  } catch {
    return null;
  }
  try {
    if ((await handle.stat()).size > maximumBytes)
      throw new PublicApiError(
        "Campaign image exceeds the remaining export budget.",
        413,
      );
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of handle.createReadStream({ autoClose: false })) {
      size += chunk.length;
      if (size > maximumBytes)
        throw new PublicApiError(
          "Campaign image exceeds the remaining export budget.",
          413,
        );
      chunks.push(chunk as Buffer);
    }
    return { bytes: Buffer.concat(chunks, size), mimeType: file.mimeType };
  } catch (error) {
    if (error instanceof PublicApiError) throw error;
    return null;
  } finally {
    await handle.close();
  }
}
export async function deleteScreenshot(
  database: DatabaseSync,
  id: string,
  userId: string,
  admin: boolean,
): Promise<"deleted" | "referenced" | "missing"> {
  const row = statement(
    database,
    "SELECT filename FROM screenshots WHERE id=? AND (?=1 OR uploaded_by=?)",
  ).get(id, admin ? 1 : 0, userId) as { filename: string } | undefined;
  if (!row) return "missing";
  const references = (
    statement(
      database,
      "SELECT COUNT(*) AS count FROM screenshot_references WHERE screenshot_id=?",
    ).get(id) as { count: number }
  ).count;
  if (
    references > 0 ||
    statement(
      database,
      "SELECT 1 FROM combat_history WHERE before_state LIKE ? LIMIT 1",
    ).get(`%${id}%`)
  )
    return "referenced";
  statement(database, "DELETE FROM screenshots WHERE id=?").run(id);
  await unlink(screenshotPath(row.filename)).catch(() => undefined);
  return "deleted";
}

export function syncScreenshotReferences(
  database: DatabaseSync,
  campaignId: string,
  actorUserId: string,
  resourceType: string,
  resourceId: string,
  ...richText: string[]
): void {
  requireCampaignEdit(database, campaignId, actorUserId);
  runTransaction(database, () => {
    const ids = new Set(richText.flatMap(extractScreenshotIds));
    const visible = statement(
      database,
      `SELECT s.id FROM screenshots s WHERE s.id=? AND (s.uploaded_by=? OR EXISTS (SELECT 1 FROM screenshot_references r JOIN campaigns c ON c.id=r.campaign_id LEFT JOIN campaign_members m ON m.campaign_id=c.id AND m.user_id=? WHERE r.screenshot_id=s.id AND (c.owner_id=? OR m.user_id=?))) LIMIT 1`,
    );
    const accessible = [...ids].filter((id) =>
      visible.get(id, actorUserId, actorUserId, actorUserId, actorUserId),
    );
    statement(
      database,
      "DELETE FROM screenshot_references WHERE campaign_id=? AND resource_type=? AND resource_id=?",
    ).run(campaignId, resourceType, resourceId);
    const insert = statement(
      database,
      "INSERT INTO screenshot_references (screenshot_id,campaign_id,resource_type,resource_id,created_at) VALUES (?,?,?,?,?)",
    );
    for (const id of accessible)
      insert.run(id, campaignId, resourceType, resourceId, Date.now());
  });
}

export const extractScreenshotIds = extractLocalImageIds;
function uploadDirectory() {
  return storagePaths().uploads;
}
function screenshotPath(filename: string) {
  const safe = path.basename(filename);
  if (safe !== filename) throw new Error("Invalid screenshot filename.");
  return path.join(uploadDirectory(), safe);
}

/**
 * The stored print grid of an image the caller can open, and whether the
 * caller may change it: its uploader, an administrator, or the owner or an
 * editor of a campaign that shows it. One statement answers both, with the
 * same access rule as `screenshotFile`.
 */
function gridAccess(
  database: DatabaseSync,
  id: string,
  userId: string,
  admin: boolean,
): { grid: string | null; canEdit: boolean } | null {
  const row = statement(
    database,
    `SELECT s.map_grid AS grid, (?1=1 OR s.uploaded_by=?2 OR EXISTS (SELECT 1 FROM screenshot_references r JOIN campaigns c ON c.id=r.campaign_id LEFT JOIN campaign_members m ON m.campaign_id=c.id AND m.user_id=?2 WHERE r.screenshot_id=s.id AND (c.owner_id=?2 OR m.user_id=?2))) AS canOpen, (?1=1 OR s.uploaded_by=?2 OR EXISTS (SELECT 1 FROM screenshot_references r JOIN campaigns c ON c.id=r.campaign_id LEFT JOIN campaign_members m ON m.campaign_id=c.id AND m.user_id=?2 WHERE r.screenshot_id=s.id AND (c.owner_id=?2 OR m.role='editor'))) AS canEdit FROM screenshots s WHERE s.id=?3`,
  ).get(admin ? 1 : 0, userId, id) as
    { grid: string | null; canOpen: number; canEdit: number } | undefined;
  if (!row || row.canOpen !== 1) return null;
  return { grid: row.grid, canEdit: row.canEdit === 1 };
}

/**
 * The print grid of an image the caller can open (`null` grid when none is
 * set) and whether the caller may change it.
 */
export function screenshotGrid(
  database: DatabaseSync,
  id: string,
  userId: string,
  admin: boolean,
): { grid: MapGrid | null; canEdit: boolean } | null {
  const access = gridAccess(database, id, userId, admin);
  if (!access) return null;
  let grid: MapGrid | null = null;
  try {
    grid = access.grid ? normalizeGrid(JSON.parse(access.grid)) : null;
  } catch {
    grid = null;
  }
  return { grid, canEdit: access.canEdit };
}

/** Sets or clears an image's print grid; false when the caller may not. */
export function saveScreenshotGrid(
  database: DatabaseSync,
  id: string,
  userId: string,
  admin: boolean,
  grid: MapGrid | null,
): boolean {
  if (!gridAccess(database, id, userId, admin)?.canEdit) return false;
  statement(database, "UPDATE screenshots SET map_grid=? WHERE id=?").run(
    grid ? JSON.stringify(grid) : null,
    id,
  );
  return true;
}

/** Records the grid of an imported map unless one was set before. */
export function recordImportedMapGrid(
  database: DatabaseSync,
  id: string,
  grid: MapGrid,
): void {
  statement(
    database,
    "UPDATE screenshots SET map_grid=? WHERE id=? AND map_grid IS NULL",
  ).run(JSON.stringify(grid), id);
}
