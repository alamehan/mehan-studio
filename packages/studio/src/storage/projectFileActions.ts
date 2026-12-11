import { isStaticWebStudioMode } from "../security/studioRpcClient.js";

/**
 * Downloads the film as one `.mehan` project file (web version). The local studio keeps each film
 * as a folder in the workspace, so there it only says so.
 */
export async function downloadProjectFile(slug: string, isId: boolean, notify: (msg: string) => void): Promise<void> {
  if (!isStaticWebStudioMode) {
    notify(
      isId
        ? "Mode lokal: film sudah tersimpan sebagai folder di workspace."
        : "Local mode: the film already lives as a folder in your workspace.",
    );
    return;
  }
  try {
    const { exportStaticProjectFile } = await import("../security/browserStaticBackend.js");
    const { fileName, bytes } = await exportStaticProjectFile(slug);
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) {
    notify(err instanceof Error ? err.message : String(err));
  }
}
