import { createReadStream, lstatSync, readdirSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { createGzip } from "node:zlib";

const BLOCK = 512;
// 11 octal digits: the largest size a plain ustar header can record.
const MAX_ENTRY_BYTES = 8 ** 11 - 1;

type Entry = { archivePath: string; file: string | null; size: number };

function octal(value: number, width: number): string {
  return value.toString(8).padStart(width - 1, "0") + "\0";
}

/** Splits a path over the ustar `prefix` (155) and `name` (100) fields. */
function splitName(archivePath: string): { prefix: string; name: string } {
  if (Buffer.byteLength(archivePath) <= 100)
    return { prefix: "", name: archivePath };
  const slash = archivePath.lastIndexOf("/");
  const prefix = archivePath.slice(0, slash),
    name = archivePath.slice(slash + 1);
  if (
    slash < 0 ||
    Buffer.byteLength(prefix) > 155 ||
    Buffer.byteLength(name) > 100
  )
    throw new Error(`Archive path is too long: ${archivePath}`);
  return { prefix, name };
}

/** One POSIX ustar header block for a regular file or a directory. */
export function tarHeader(
  archivePath: string,
  size: number,
  directory: boolean,
  mtime: number,
): Buffer {
  if (size > MAX_ENTRY_BYTES)
    throw new Error(`Backup file is too large to archive: ${archivePath}`);
  const header = Buffer.alloc(BLOCK);
  const { prefix, name } = splitName(archivePath);
  header.write(name, 0, 100, "utf8");
  header.write(octal(directory ? 0o700 : 0o600, 8), 100, 8, "ascii");
  header.write(octal(0, 8), 108, 8, "ascii");
  header.write(octal(0, 8), 116, 8, "ascii");
  header.write(octal(directory ? 0 : size, 12), 124, 12, "ascii");
  header.write(octal(Math.floor(mtime / 1000), 12), 136, 12, "ascii");
  header.write("        ", 148, 8, "ascii");
  header.write(directory ? "5" : "0", 156, 1, "ascii");
  header.write("ustar\0", 257, 6, "ascii");
  header.write("00", 263, 2, "ascii");
  header.write(prefix, 345, 155, "utf8");
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(octal(sum, 7) + " ", 148, 8, "ascii");
  return header;
}

/** Regular files and folders below `root`, in a stable order. Links are skipped. */
function collect(root: string, relative: string, entries: Entry[]): void {
  const folder = path.join(root, relative);
  for (const name of readdirSync(folder).sort()) {
    const child = relative ? `${relative}/${name}` : name;
    const stat = lstatSync(path.join(root, child));
    if (stat.isDirectory()) {
      entries.push({ archivePath: child + "/", file: null, size: 0 });
      collect(root, child, entries);
    } else if (stat.isFile())
      entries.push({
        archivePath: child,
        file: path.join(root, child),
        size: stat.size,
      });
  }
}

async function* tarBlocks(
  folder: string,
  topName: string,
): AsyncGenerator<Buffer> {
  const entries: Entry[] = [];
  collect(folder, "", entries);
  const now = Date.now();
  yield tarHeader(topName + "/", 0, true, now);
  for (const entry of entries) {
    const archivePath = `${topName}/${entry.archivePath}`;
    if (!entry.file) {
      yield tarHeader(archivePath, 0, true, now);
      continue;
    }
    yield tarHeader(archivePath, entry.size, false, now);
    let written = 0;
    for await (const chunk of createReadStream(entry.file, {
      highWaterMark: 64 * 1024,
    }) as AsyncIterable<Buffer>) {
      written += chunk.length;
      if (written > entry.size) break;
      yield chunk;
    }
    if (written !== entry.size)
      throw new Error(`Backup file changed while downloading: ${archivePath}`);
    const padding = (BLOCK - (entry.size % BLOCK)) % BLOCK;
    if (padding) yield Buffer.alloc(padding);
  }
  // Two empty blocks end a tar archive.
  yield Buffer.alloc(BLOCK * 2);
}

/**
 * Streams a backup folder as a gzip-compressed tar archive whose single
 * top-level folder carries the backup's name, so extracting it gives a folder
 * that `restore-local.mjs` accepts as is.
 */
export function backupArchiveStream(
  folder: string,
  topName: string,
): ReadableStream<Uint8Array> {
  const source = Readable.from(tarBlocks(folder, topName));
  const gzip = createGzip({ level: 6 });
  source.on("error", (error) => gzip.destroy(error));
  return Readable.toWeb(source.pipe(gzip)) as ReadableStream<Uint8Array>;
}
