import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import type { CatalogPropEntry } from "@mehan-studio/assets-core";
import {
  encodeSand3dPackBuffer,
  extractSand3dPackGlbFromFileSync,
  readSand3dPackTocFromFileSync,
  type UnpackedSand3dShardItem,
  writeSand3dPackFileAtomicSync,
} from "./Sand3dPackCodec.js";
import {
  mapSand3dDomainToCatalogCategory,
  type Sand3dVaultDomainId,
} from "./Sand3dPackTypes.js";
import type { Sand3dDatasetShortId } from "./Sand3dHubClient.js";
import {
  invalidateSand3dPackVaultCache,
  resolveWorkspaceSand3dPacksDir,
  resolveWorkspaceSand3dVaultRoot,
} from "./Sand3dPackVault.js";

export interface DnaSourcePayload {
  program: string;
  entry: string;
  programSha256: string;
}

export interface WarmCompiledSand3dResult {
  lod0Bytes: Uint8Array;
  proxyBytes?: Uint8Array;
  dimensions: [number, number, number];
  triangleCount: number;
  proxyTriangleCount: number;
  joints: string[];
  parts: string[];
  frontYawOffsetDeg: number;
  elapsedMs: number;
}

function resolveRepoCompilerScriptPath(vaultRoot: string): string | null {
  const candidates = [
    path.resolve(vaultRoot, "toolchain", "sand3d-local-compiler.py"),
    path.resolve(vaultRoot, "..", "..", "scripts", "sand3d-local-compiler.py"),
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
      "..",
      "..",
      "scripts",
      "sand3d-local-compiler.py",
    ),
  ];
  for (const cand of candidates) {
    if (existsSync(cand)) return cand;
  }
  return null;
}

export function resolveLocalBpyPythonExe(vaultRoot: string): string | null {
  const winExe = path.join(vaultRoot, "toolchain", ".venv", "Scripts", "python.exe");
  if (existsSync(winExe)) return winExe;
  const posixExe = path.join(vaultRoot, "toolchain", ".venv", "bin", "python");
  if (existsSync(posixExe)) return posixExe;
  return null;
}

export function isLocalSand3dCompilerAvailableSync(workspaceRoot: string): boolean {
  const vaultRoot = resolveWorkspaceSand3dVaultRoot(workspaceRoot);
  return Boolean(
    resolveLocalBpyPythonExe(vaultRoot) && resolveRepoCompilerScriptPath(vaultRoot),
  );
}

/**
 * O(1) random-access reader for any single parametric Python `program` out of 116,151
 * assets stored inside `custom-library/sand3d-vault/dna-programs/<domain>.s3ddna`.
 */
export function readSand3dDnaBlockSync(
  vaultRoot: string,
  domain: Sand3dVaultDomainId,
  dnaOffset: number,
  dnaCompLen: number,
): DnaSourcePayload | null {
  const dnaPath = path.join(vaultRoot, "dna-programs", `${domain}.s3ddna`);
  if (!existsSync(dnaPath) || dnaCompLen <= 0 || dnaOffset < 8) return null;
  const fd = openSync(dnaPath, "r");
  try {
    const buf = Buffer.allocUnsafe(dnaCompLen);
    const bytesRead = readSync(fd, buf, 0, dnaCompLen, dnaOffset);
    if (bytesRead !== dnaCompLen) return null;
    const raw = zlib.inflateSync(buf).toString("utf8");
    const parsed = JSON.parse(raw) as { p?: string; e?: string; s?: string };
    if (!parsed.p) return null;
    return {
      program: parsed.p,
      entry: parsed.e ?? "",
      programSha256: parsed.s ?? "",
    };
  } finally {
    closeSync(fd);
  }
}

interface PendingRpc {
  resolve: (val: WarmCompiledSand3dResult) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

class WarmBpyDaemonManager {
  private child: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private seq = 0;
  private readonly pending = new Map<string, PendingRpc>();
  private idleTimer: NodeJS.Timeout | null = null;
  private activeVaultRoot = "";

  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.pending.size === 0) {
        this.shutdown();
      }
    }, 45_000);
    this.idleTimer.unref();
  }

  shutdown(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    const proc = this.child;
    this.child = null;
    this.readyPromise = null;
    if (proc) {
      try {
        proc.stdin.write(`${JSON.stringify({ cmd: "quit" })}\n`);
      } catch {
        // Ignore pipe error
      }
      setTimeout(() => {
        try {
          proc.kill();
        } catch {
          // Already exited
        }
      }, 250).unref();
    }
  }

  private ensureStarted(vaultRoot: string): Promise<void> {
    if (this.child && this.readyPromise && this.activeVaultRoot === vaultRoot) {
      this.resetIdleTimer();
      return this.readyPromise;
    }
    this.shutdown();
    const pyExe = resolveLocalBpyPythonExe(vaultRoot);
    const scriptPath = resolveRepoCompilerScriptPath(vaultRoot);
    if (!pyExe || !scriptPath) {
      return Promise.reject(
        new Error("Local offline Sand3D bpy toolchain (.venv) is not installed in sand3d-vault."),
      );
    }

    this.activeVaultRoot = vaultRoot;
    const proc = spawn(pyExe, [scriptPath, "daemon"], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    proc.stderr.resume();
    this.child = proc;

    const rl = readline.createInterface({ input: proc.stdout });
    let resolveReady!: () => void;
    let rejectReady!: (err: Error) => void;
    let isReady = false;

    this.readyPromise = new Promise<void>((res, rej) => {
      resolveReady = res;
      rejectReady = rej;
    });

    rl.on("line", (line) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("{")) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!isReady && msg.ready === true) {
        isReady = true;
        resolveReady();
        return;
      }
      const reqId = typeof msg.id === "string" ? msg.id : "";
      const waiter = this.pending.get(reqId);
      if (!waiter) return;
      this.pending.delete(reqId);
      clearTimeout(waiter.timer);
      if (this.pending.size === 0 && this.child) {
        this.child.unref();
        this.resetIdleTimer();
      }
      if (msg.ok !== true) {
        waiter.reject(new Error(String(msg.error ?? "Sand3D local compile failed.")));
        return;
      }
      const meta = (msg.meta ?? {}) as Record<string, unknown>;
      const dimsRaw = Array.isArray(meta.dimensions) ? (meta.dimensions as number[]) : [0.5, 0.5, 0.5];
      const lod0Buf = Buffer.from(String(msg.lod0B64 ?? ""), "base64");
      const proxyBuf =
        typeof msg.proxyB64 === "string" && msg.proxyB64.length > 0
          ? Buffer.from(msg.proxyB64, "base64")
          : undefined;

      waiter.resolve({
        lod0Bytes: new Uint8Array(lod0Buf.buffer, lod0Buf.byteOffset, lod0Buf.byteLength),
        ...(proxyBuf
          ? { proxyBytes: new Uint8Array(proxyBuf.buffer, proxyBuf.byteOffset, proxyBuf.byteLength) }
          : {}),
        dimensions: [
          Math.max(0.02, Number(dimsRaw[0] ?? 0.5)),
          Math.max(0.02, Number(dimsRaw[1] ?? 0.5)),
          Math.max(0.02, Number(dimsRaw[2] ?? 0.5)),
        ],
        triangleCount: Number(meta.triangleCount ?? 0),
        proxyTriangleCount: Number(meta.proxyTriangleCount ?? meta.triangleCount ?? 0),
        joints: Array.isArray(meta.joints) ? (meta.joints as string[]) : [],
        parts: Array.isArray(meta.parts) ? (meta.parts as string[]) : [],
        frontYawOffsetDeg: Number(meta.frontYawOffsetDeg ?? 0),
        elapsedMs: Number(msg.elapsedMs ?? 0),
      });
    });

    proc.on("exit", (code) => {
      if (!isReady) {
        rejectReady(new Error(`Sand3D local bpy daemon exited before ready (code=${code}).`));
      }
      if (this.child === proc) {
        for (const [, waiter] of this.pending) {
          clearTimeout(waiter.timer);
          waiter.reject(new Error(`Sand3D local bpy daemon terminated (code=${code}).`));
        }
        this.pending.clear();
        this.child = null;
        this.readyPromise = null;
      }
    });

    this.resetIdleTimer();
    return this.readyPromise;
  }

  async compile(
    vaultRoot: string,
    payload: DnaSourcePayload,
    options?: { maxTrisLod0?: number; maxTrisProxy?: number; timeoutMs?: number },
  ): Promise<WarmCompiledSand3dResult> {
    await this.ensureStarted(vaultRoot);
    const proc = this.child;
    if (!proc) throw new Error("Warm bpy daemon unavailable.");
    proc.ref();

    this.seq += 1;
    const reqId = `c-${this.seq}`;
    const timeoutMs = options?.timeoutMs ?? 25_000;

    return new Promise<WarmCompiledSand3dResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        if (this.pending.size === 0 && this.child === proc) {
          this.shutdown();
        }
        reject(new Error(`Sand3D local compile timed out after ${timeoutMs}ms.`));
      }, timeoutMs);

      this.pending.set(reqId, { resolve, reject, timer });
      proc.stdin.write(
        `${JSON.stringify({
          cmd: "compile",
          id: reqId,
          program: payload.program,
          entry: payload.entry || null,
          programSha256: payload.programSha256 || null,
          maxTrisLod0: options?.maxTrisLod0 ?? 18_000,
          maxTrisProxy: options?.maxTrisProxy ?? 1_800,
        })}\n`,
      );
    });
  }
}

const sharedDaemon = new WarmBpyDaemonManager();

export function shutdownWarmSand3dCompilerDaemon(): void {
  sharedDaemon.shutdown();
}

export async function compileSand3dProgramOffline(
  workspaceRoot: string,
  payload: DnaSourcePayload,
  options?: { maxTrisLod0?: number; maxTrisProxy?: number; timeoutMs?: number },
): Promise<WarmCompiledSand3dResult> {
  const vaultRoot = resolveWorkspaceSand3dVaultRoot(workspaceRoot);
  return sharedDaemon.compile(vaultRoot, payload, options);
}

/**
 * Persistently appends a freshly compiled `.s3ddna` asset into `packs/<domain>/baked-local.s3dpack`
 * so every subsequent access loads in `< 0.5 ms` as a pre-baked Dual-LOD binary GLB!
 */
export function persistBakedItemToDomainPackSync(
  workspaceRoot: string,
  domain: Sand3dVaultDomainId,
  newItem: UnpackedSand3dShardItem,
): void {
  const packsRoot = resolveWorkspaceSand3dPacksDir(workspaceRoot);
  const domDir = path.join(packsRoot, domain);
  mkdirSync(domDir, { recursive: true });
  const bakedPackPath = path.join(domDir, `${domain}-baked-local.s3dpack`);

  const items: UnpackedSand3dShardItem[] = [];
  if (existsSync(bakedPackPath)) {
    try {
      const loaded = readSand3dPackTocFromFileSync(bakedPackPath);
      for (const entry of loaded.toc.entries) {
        if (entry.catalogEntry.id === newItem.catalogEntry.id) continue;
        const glbBytes = extractSand3dPackGlbFromFileSync(
          bakedPackPath,
          loaded.payloadStart,
          loaded.codec,
          entry,
          { preferProxy: false },
        );
        const hasProxy =
          typeof entry.proxyOffset === "number" &&
          typeof entry.proxyCompLength === "number" &&
          entry.proxyCompLength > 0;
        const glbProxyBytes = hasProxy
          ? extractSand3dPackGlbFromFileSync(
              bakedPackPath,
              loaded.payloadStart,
              loaded.codec,
              entry,
              { preferProxy: true },
            )
          : undefined;
        const {
          offset: _o,
          compLength: _c,
          rawGlbLength: _r,
          proxyOffset: _po,
          proxyCompLength: _pc,
          proxyRawGlbLength: _pr,
          ...rest
        } = entry;
        items.push({
          ...rest,
          glbBytes,
          ...(glbProxyBytes ? { glbProxyBytes } : {}),
        });
      }
    } catch {
      // Overwrite corrupt local cache file cleanly
    }
  }

  items.push(newItem);
  const shardId = `${domain}-baked-local`;
  const encoded = encodeSand3dPackBuffer({
    shardIndex: 999,
    shardId,
    vaultDomain: domain,
    items,
  });
  writeSand3dPackFileAtomicSync(bakedPackPath, encoded.buffer);
  invalidateSand3dPackVaultCache(workspaceRoot);
}

export function buildCatalogEntryFromCompiledMeta(input: {
  assetId: string;
  dataset: Sand3dDatasetShortId;
  entryId: string;
  domain: Sand3dVaultDomainId;
  stageRole: "prop" | "vignette";
  title: string;
  tags: string[];
  attribution?: string;
  compiled: WarmCompiledSand3dResult;
}): CatalogPropEntry {
  const [w, h, d] = input.compiled.dimensions;
  return {
    id: input.assetId,
    titleEn: input.title,
    titleId: input.title,
    category: mapSand3dDomainToCatalogCategory(input.domain),
    license: "CC-BY-4.0",
    dimensions: [w, h, d],
    primaryRole: input.domain.startsWith("05-") || input.domain.startsWith("06-") ? "wood" : "metal",
    sockets: {
      top_surface: { position: [0, h, 0], rotationDeg: [0, 0, 0] },
      center: { position: [0, h * 0.5, 0], rotationDeg: [0, 0, 0] },
      front: { position: [0, h * 0.45, d * 0.5], rotationDeg: [0, 0, 0] },
      interior: { position: [0, Math.max(0.04, h * 0.25), 0], rotationDeg: [0, 0, 0] },
    },
    ...(input.compiled.joints.length > 0 ? { joints: input.compiled.joints } : {}),
    ...(input.compiled.parts.length > 0 ? { parts: input.compiled.parts } : {}),
    nJoints: input.compiled.joints.length,
    frontYawOffsetDeg: input.compiled.frontYawOffsetDeg,
    stageRole: input.stageRole,
    isBaked: true,
    vaultDomain: input.domain,
    sourceOrigin: "sand3d_shard",
    attribution:
      input.attribution && input.attribution.trim().length > 0
        ? input.attribution
        : `Sandflow/${input.dataset} (${input.entryId}) · CC-BY-4.0`,
    tags: input.tags.length > 0 ? input.tags : [input.domain, input.dataset],
  };
}
