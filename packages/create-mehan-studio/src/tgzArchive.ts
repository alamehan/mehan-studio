import { gunzipSync } from "node:zlib";

export interface ExtractedTarEntry {
  path: string;
  data: Buffer;
  mode: number;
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
 * Zero-dependency POSIX `ustar` `.tgz` extractor with path-traversal firewall.
 */
export function extractBundleTgz(tgzBuf: Buffer): ExtractedTarEntry[] {
  const tar = gunzipSync(tgzBuf);
  const out: ExtractedTarEntry[] = [];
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
      out.push({
        path: fullPath,
        data: Buffer.from(tar.subarray(offset, offset + size)),
        mode,
      });
    }

    offset += Math.ceil(size / 512) * 512;
  }

  return out;
}
