import { constants } from "node:fs";
import { open } from "node:fs/promises";

/**
 * Reads a regular file of at most `limit` bytes through one file handle.
 * Checking the size with `stat` and then calling `readFile` leaves a gap in
 * which the file can be replaced or grow; here the size checked is the size
 * of the file actually read, and reading stops at the limit regardless.
 */
export async function readFileWithin(
  file: string,
  limit: number,
  describe = "file",
): Promise<Buffer> {
  // O_NONBLOCK keeps a FIFO or device in place of the file from blocking
  // the open; it is rejected as not a regular file just below.
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > limit)
      throw new Error(`Unreadable ${describe}: ${file}`);
    const buffer = Buffer.allocUnsafe(info.size + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(
        buffer,
        length,
        buffer.length - length,
        length,
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > limit) throw new Error(`Unreadable ${describe}: ${file}`);
    return buffer.subarray(0, length);
  } finally {
    await handle.close();
  }
}
