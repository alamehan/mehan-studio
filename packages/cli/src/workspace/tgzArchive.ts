import { gunzipSync, gzipSync } from "node:zlib";

export interface TarFileEntry {
  /**
   * Forward-slash relative path inside the archive (e.g. `"packages/schema/dist/index.js"`).
   */
  path: string;
  data: Buffer;
  mode?: number;
}

function writeAsciiField(buf: Buffer, offset: number, maxLen: number, text: string): void {
  const bytes = Buffer.from(text, "utf8");
  bytes.copy(buf, offset, 0, Math.min(maxLen, bytes.length));
}

function writeOctalField(buf: Buffer, offset: number, width: number, value: number): void {
  const oct = Math.max(0, Math.floor(value))
    .toString(8)
    .padStart(width - 1, "0");
  writeAsciiField(buf, offset, width - 1, oct);
  buf[offset + width - 1] = 0;
}

function splitUstarPath(posixPath: string): { name: string; prefix: string } {
  const clean = posixPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (Buffer.byteLength(clean, "utf8") <= 100) {
    return { name: clean, prefix: "" };
  }
  const idx = clean.lastIndexOf("/", 155);
  if (idx <= 0) {
    throw new Error(`Archive entry path exceeds POSIX ustar 255-byte limit: ${clean}`);
  }
  const prefix = clean.slice(0, idx);
  const name = clean.slice(idx + 1);
  if (Buffer.byteLength(prefix, "utf8") > 155 || Buffer.byteLength(name, "utf8") > 100) {
    throw new Error(`Archive entry path segments exceed ustar limits: ${clean}`);
  }
  return { name, prefix };
}

/**
 * Deterministic pure-Node POSIX `ustar` `.tgz` builder (cross-OS Windows/macOS/Linux, zero external `tar` binary quirks).
 */
export function createTgzBuffer(entries: readonly TarFileEntry[]): Buffer {
  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path));
  const chunks: Buffer[] = [];
  const fixedMtime = 1735689600; // Deterministic UTC timestamp

  for (const entry of sorted) {
    const { name, prefix } = splitUstarPath(entry.path);
    const header = Buffer.alloc(512, 0);

    writeAsciiField(header, 0, 100, name);
    writeOctalField(header, 100, 8, entry.mode ?? 0o644);
    writeOctalField(header, 108, 8, 0);
    writeOctalField(header, 116, 8, 0);
    writeOctalField(header, 124, 12, entry.data.byteLength);
    writeOctalField(header, 136, 12, fixedMtime);

    // Fill checksum slot with 8 spaces (0x20) prior to summing
    header.fill(0x20, 148, 156);
    header[156] = 0x30; // '0' regular file
    writeAsciiField(header, 257, 5, "ustar");
    header[262] = 0;
    writeAsciiField(header, 263, 2, "00");
    if (prefix) {
      writeAsciiField(header, 345, 155, prefix);
    }

    let sum = 0;
    for (let i = 0; i < 512; i += 1) {
      sum += header[i]!;
    }
    const chkOct = sum.toString(8).padStart(6, "0");
    writeAsciiField(header, 148, 6, chkOct);
    header[154] = 0;
    header[155] = 0x20;

    chunks.push(header);
    chunks.push(entry.data);

    const rem = entry.data.byteLength % 512;
    if (rem !== 0) {
      chunks.push(Buffer.alloc(512 - rem, 0));
    }
  }

  // Two 512-byte zero blocks mark standard tar EOF
  chunks.push(Buffer.alloc(1024, 0));
  return gzipSync(Buffer.concat(chunks), { level: 9 });
}

function readNullTerminatedString(buf: Buffer, offset: number, maxLen: number): string {
  let end = offset;
  const limit = offset + maxLen;
  while (end < limit && buf[end] !== 0) {
    end += 1;
  }
  return buf.subarray(offset, end).toString("utf8");
}

/**
 * Pure-Node POSIX `ustar` `.tgz` reader returning extracted entries with path-traversal protection.
 */
export function extractTgzBuffer(tgzBuf: Buffer): TarFileEntry[] {
  const tar = gunzipSync(tgzBuf);
  const out: TarFileEntry[] = [];
  let offset = 0;

  while (offset + 512 <= tar.byteLength) {
    const header = tar.subarray(offset, offset + 512);
    offset += 512;

    let allZero = true;
    for (let i = 0; i < 512; i += 1) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const name = readNullTerminatedString(header, 0, 100);
    const prefix = readNullTerminatedString(header, 345, 155);
    const fullPath = (prefix ? `${prefix}/${name}` : name).replace(/\\/g, "/").replace(/^\/+/, "");
    if (fullPath.split("/").includes("..")) {
      throw new Error(`Tar path traversal rejected: ${fullPath}`);
    }

    const sizeStr = readNullTerminatedString(header, 124, 12).trim();
    const size = sizeStr ? Number.parseInt(sizeStr, 8) : 0;
    if (!Number.isFinite(size) || size < 0 || offset + size > tar.byteLength) {
      throw new Error(`Corrupt or truncated tar entry size for '${fullPath}': '${sizeStr}'`);
    }
    const modeStr = readNullTerminatedString(header, 100, 8).trim();
    const mode = modeStr ? Number.parseInt(modeStr, 8) : 0o644;
    const typeFlag = header[156];

    if ((typeFlag === 0 || typeFlag === 0x30) && fullPath) {
      const data = Buffer.from(tar.subarray(offset, offset + size));
      out.push({ path: fullPath, data, mode });
    }

    offset += Math.ceil(size / 512) * 512;
  }

  return out;
}

export function listTgzEntries(tgzBuf: Buffer): string[] {
  return extractTgzBuffer(tgzBuf).map((e) => e.path);
}
