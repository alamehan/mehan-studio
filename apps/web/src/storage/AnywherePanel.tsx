/**
 * "Anywhere": continue a film on another device (private GitHub repo sync) and hand Final
 * renders to the owner's PC (Turbo). Lives in the web app (GitHub Pages / static mode).
 *
 * The GitHub token and the Turbo key stay on this device: the token in IndexedDB, the Turbo key
 * in this tab's session storage. Neither is ever put in a film file, a log or a URL we send.
 */
import { Button, TextField } from "@mehan-studio/ui";
import { Cloud, CloudDownload, CloudUpload, Cpu, Download, Link2Off, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { forgetTurboPairing, getTurboPairing, onTurboPairing, TurboClient, type TurboJob } from "../security/turboClient.js";
import { useStudioStore } from "../store/studioStore.js";
import { GithubSyncError } from "./githubRepoSync.js";
import { kvDelete, kvGet, kvSet } from "./projectStore.js";
import { ProjectSync, type RemoteFilm, type SyncBackend } from "./projectSync.js";

const backend: SyncBackend = {
  kvGet,
  kvSet,
  kvDelete,
  exportFilm: async (slug) => (await (await import("../security/browserStaticBackend.js")).exportStaticProjectFile(slug)).bytes,
  importFilm: async (bytes, replaceSlug) =>
    (await import("../security/browserStaticBackend.js")).importStaticProjectFile(bytes, replaceSlug ? { replaceSlug } : {}),
  fingerprint: async (slug) => (await import("../security/browserStaticBackend.js")).staticFilmFingerprint(slug),
};

type Conflict = { kind: "push"; slug: string } | { kind: "pull"; remote: RemoteFilm };

function saveBytes(bytes: Uint8Array, fileName: string, type: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function AnywherePanel({ isId }: { isId: boolean }) {
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const loadState = useStudioStore((s) => s.loadState);
  const showToast = useStudioStore((s) => s.showToast);
  const sync = useMemo(() => new ProjectSync(backend), []);
  const tr = (en: string, id: string) => (isId ? id : en);

  const [connected, setConnected] = useState<string | null>(null);
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [remote, setRemote] = useState<RemoteFilm[] | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const [turbo, setTurbo] = useState(() => getTurboPairing());
  const [turboOnline, setTurboOnline] = useState<boolean | null>(null);
  const [turboJob, setTurboJob] = useState<TurboJob | null>(null);

  const fail = useCallback(
    (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(err instanceof GithubSyncError && err.status === 401 ? tr("GitHub refused the token. Check it and connect again.", "GitHub menolak token. Periksa lalu sambungkan lagi.") : msg);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showToast, isId],
  );

  const refresh = useCallback(async () => {
    try {
      setRemote(await sync.listRemote());
    } catch (err) {
      fail(err);
    }
  }, [sync, fail]);

  useEffect(() => {
    void sync.settings().then((s) => {
      if (!s) return;
      setConnected(s.repo);
      void refresh();
    });
  }, [sync, refresh]);

  useEffect(() => onTurboPairing(setTurbo), []);

  useEffect(() => {
    if (!turbo) return;
    let live = true;
    void new TurboClient(turbo)
      .status()
      .then(() => live && setTurboOnline(true))
      .catch(() => live && setTurboOnline(false));
    return () => {
      live = false;
    };
  }, [turbo]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      await sync.connect({ repo: repo.trim(), branch: branch.trim() || "main", token: token.trim() });
      setToken("");
      setConnected(repo.trim());
      showToast(tr("Connected. Your films sync through this private repo.", "Tersambung. Film disinkron lewat repo privat ini."));
      await refresh();
    });

  const push = (force = false) =>
    run(async () => {
      if (!activeSlug) return;
      const r = await sync.push(activeSlug, { force });
      if (r.status === "conflict") {
        setConflict({ kind: "push", slug: activeSlug });
        return;
      }
      setConflict(null);
      showToast(r.status === "unchanged" ? tr("Already up to date in the repo.", "Di repo sudah versi terbaru.") : tr("Film sent to your repo.", "Film terkirim ke repo."));
      await refresh();
    });

  const pull = (film: RemoteFilm, mode: "safe" | "copy" | "replace" = "safe") =>
    run(async () => {
      const r = await sync.pull(film, mode);
      if (r.status === "conflict") {
        setConflict({ kind: "pull", remote: film });
        return;
      }
      setConflict(null);
      await loadState(r.slug);
      showToast(
        r.status === "up-to-date"
          ? tr("This film is already the latest.", "Film ini sudah versi terbaru.")
          : tr(`Opened "${r.slug}" from your repo.`, `Membuka "${r.slug}" dari repo.`),
      );
      await refresh();
    });

  const renderOnPc = () =>
    run(async () => {
      if (!turbo || !activeSlug) return;
      const { exportStaticProjectFile } = await import("../security/browserStaticBackend.js");
      const { bytes } = await exportStaticProjectFile(activeSlug, { withVoices: true });
      const r = await new TurboClient(turbo).renderProject(bytes, { onProgress: setTurboJob });
      saveBytes(r.mp4, `${activeSlug}.mp4`, "video/mp4");
      showToast(tr("Final render downloaded from your PC.", "Render Final diunduh dari PC."));
    });

  const pct = turboJob && turboJob.total > 0 ? Math.round((turboJob.done / turboJob.total) * 100) : 0;

  return (
    <div style={{ display: "grid", gap: 10 }} data-testid="anywhere-panel">
      <span className="ms-eyebrow">{tr("Continue on any device", "Lanjutkan di perangkat mana pun")}</span>
      {!connected ? (
        <div style={{ display: "grid", gap: 6 }}>
          <p className="mh-muted" style={{ margin: 0 }}>
            {tr(
              "Sync films through a private GitHub repository you own. Use a fine-grained token limited to that one repo (Contents: read and write). The token stays on this device.",
              "Sinkron film lewat repo GitHub privat milikmu. Pakai fine-grained token yang hanya untuk repo itu (Contents: read and write). Token hanya tersimpan di perangkat ini.",
            )}
          </p>
          <TextField compact label={tr("Repository (owner/name)", "Repositori (owner/nama)")} value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/my-films" autoComplete="off" testId="sync-repo" />
          <TextField compact label={tr("Branch", "Branch")} value={branch} onChange={(e) => setBranch(e.target.value)} autoComplete="off" testId="sync-branch" />
          <TextField compact type="password" label={tr("Fine-grained token", "Fine-grained token")} value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" testId="sync-token" />
          <div>
            <Button variant="primary" size="sm" disabled={busy || !repo || !token} onClick={() => void connect()} data-testid="sync-connect">
              <Cloud size={13} />
              <span>{tr("Connect", "Sambungkan")}</span>
            </Button>
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span className="mh-badge mh-badge-success" data-testid="sync-connected">
              <Cloud size={11} />
              <span>{connected}</span>
            </span>
            <Button variant="primary" size="sm" disabled={busy || !activeSlug} onClick={() => void push()} data-testid="sync-push">
              <CloudUpload size={13} />
              <span>{tr("Send this film", "Kirim film ini")}</span>
            </Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void run(refresh)} data-testid="sync-refresh">
              <RefreshCw size={13} />
              <span>{tr("Refresh", "Muat ulang")}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await sync.disconnect();
                  setConnected(null);
                  setRemote(null);
                })
              }
              data-testid="sync-disconnect"
            >
              <Link2Off size={13} />
              <span>{tr("Disconnect", "Putuskan")}</span>
            </Button>
          </div>
          {conflict && (
            <div className="ms-panel" role="alert" style={{ padding: 10 }} data-testid="sync-conflict">
              <p style={{ margin: "0 0 6px" }}>
                {conflict.kind === "push"
                  ? tr("This film changed on another device since you last synced it.", "Film ini berubah di perangkat lain sejak sinkron terakhir.")
                  : tr("This film has edits here that are not in the repo, and the repo has a newer version.", "Film ini punya editan di sini yang belum ada di repo, dan repo punya versi lebih baru.")}
              </p>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {conflict.kind === "pull" && (
                  <Button variant="primary" size="sm" disabled={busy} onClick={() => void pull(conflict.remote, "copy")} data-testid="sync-keep-both">
                    <span>{tr("Keep both", "Simpan keduanya")}</span>
                  </Button>
                )}
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => void push(true)} data-testid="sync-use-mine">
                  <span>{tr("Use mine everywhere", "Pakai versiku")}</span>
                </Button>
                {conflict.kind === "pull" && (
                  <Button variant="secondary" size="sm" disabled={busy} onClick={() => void pull(conflict.remote, "replace")} data-testid="sync-use-theirs">
                    <span>{tr("Use the repo version", "Pakai versi repo")}</span>
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setConflict(null)}>
                  <span>{tr("Later", "Nanti")}</span>
                </Button>
              </div>
            </div>
          )}
          {remote && remote.length === 0 && <p className="mh-muted" style={{ margin: 0 }}>{tr("No films in the repo yet.", "Belum ada film di repo.")}</p>}
          {remote && remote.length > 0 && (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }} data-testid="sync-remote-list">
              {remote.map((f) => (
                <li key={f.slug} style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "space-between", minWidth: 0 }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {f.slug}
                    {f.localSlug && !f.remoteChanged ? ` · ${tr("synced", "tersinkron")}` : f.localSlug ? ` · ${tr("newer in repo", "lebih baru di repo")}` : ""}
                  </span>
                  <Button variant="secondary" size="sm" disabled={busy} onClick={() => void pull(f)} data-testid={`sync-pull-${f.slug}`}>
                    <CloudDownload size={13} />
                    <span>{tr("Open", "Buka")}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="ms-section-divider" />
      <span className="ms-eyebrow">{tr("Turbo (render on your PC)", "Turbo (render di PC-mu)")}</span>
      {!turbo ? (
        <p className="mh-muted" style={{ margin: 0 }} data-testid="turbo-howto">
          {tr(
            "On your PC run `mstudio node`, then open the link it prints. Final renders then run on the PC and the video comes back here.",
            "Di PC jalankan `mstudio node`, lalu buka link yang dicetaknya. Render Final berjalan di PC dan videonya kembali ke sini.",
          )}
        </p>
      ) : (
        <div style={{ display: "grid", gap: 6 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span className={`mh-badge ${turboOnline === false ? "mh-badge-danger" : "mh-badge-success"}`} data-testid="turbo-status">
              <Cpu size={11} />
              <span>{turboOnline === false ? tr("PC not reachable", "PC tidak terjangkau") : tr("Paired with your PC", "Terhubung ke PC")}</span>
            </span>
            <Button variant="primary" size="sm" disabled={busy || !activeSlug || turboOnline === false} onClick={() => void renderOnPc()} data-testid="turbo-render">
              <Download size={13} />
              <span>{tr("Render Final on PC", "Render Final di PC")}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                forgetTurboPairing();
                setTurbo(null);
                setTurboOnline(null);
              }}
            >
              <Link2Off size={13} />
              <span>{tr("Unpair", "Putuskan")}</span>
            </Button>
          </div>
          {turboJob && turboJob.status === "running" && (
            <div data-testid="turbo-progress" aria-live="polite">
              <div className="ms-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                <div className="ms-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              <span className="mh-muted">
                {pct}% · {turboJob.elapsedSec}s
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
