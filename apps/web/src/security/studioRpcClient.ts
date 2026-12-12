// Module-private closure isolating X-Studio-Token from `window` and episode custom scripts.
// Immediately reads and deletes `<meta name="ms-csrf">` at boot before any custom code runs.
const isolatedCsrfToken: string = (() => {
  if (typeof document === "undefined") return "";
  const meta = document.querySelector('meta[name="ms-csrf"]');
  const token = meta?.getAttribute("content") ?? "";
  meta?.remove();
  return token;
})();

/**
 * True when Studio is running as a pure static web build (e.g. `alamehan.github.io/mehan-studio`
 * or local static `dist-web/` preview) without a Node RPC server injecting `<meta name="ms-csrf">`.
 */
export const isStaticWebStudioMode: boolean =
  !isolatedCsrfToken || isolatedCsrfToken === "__MS_CSRF_TOKEN__";

export class StudioRpcHttpError extends Error {
  readonly status: number;
  readonly payload: Record<string, unknown>;

  constructor(status: number, payload: Record<string, unknown>) {
    super(String(payload.error ?? `HTTP ${status}`));
    this.name = "StudioRpcHttpError";
    this.status = status;
    this.payload = payload;
  }
}

export async function studioGetJson<T>(pathUrl: string): Promise<T> {
  if (isStaticWebStudioMode) {
    const { handleStaticStudioGet } = await import("./browserStaticBackend.js");
    return handleStaticStudioGet<T>(pathUrl);
  }
  const resp = await fetch(pathUrl, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    throw new StudioRpcHttpError(resp.status, json);
  }
  return json as T;
}

export async function studioPostJson<T>(pathUrl: string, body: unknown): Promise<T> {
  if (isStaticWebStudioMode) {
    const { handleStaticStudioPost } = await import("./browserStaticBackend.js");
    return handleStaticStudioPost<T>(pathUrl, body, StudioRpcHttpError);
  }
  const resp = await fetch(pathUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Studio-Token": isolatedCsrfToken,
    },
    body: JSON.stringify(body),
  });
  const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    throw new StudioRpcHttpError(resp.status, json);
  }
  return json as T;
}

export async function studioPostBinaryChunk(
  pathUrl: string,
  chunk: Uint8Array,
  extraHeaders: Readonly<Record<string, string>> = {},
): Promise<void> {
  if (isStaticWebStudioMode) {
    throw new Error("Binary render streaming requires local Studio RPC server.");
  }
  const resp = await fetch(pathUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Studio-Token": isolatedCsrfToken,
      ...extraHeaders,
    },
    body: chunk as unknown as BodyInit,
  });
  if (!resp.ok) {
    const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    throw new StudioRpcHttpError(resp.status, json);
  }
}
