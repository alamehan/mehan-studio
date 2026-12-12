import { spawn } from "node:child_process";

/**
 * Indonesian voices (Ardi, Gadis) from Microsoft Edge's online neural voices, made on this PC:
 * browsers cannot open that service, so the web app asks the node. It runs the Python `edge-tts`
 * package (`pip install edge-tts`) and returns the MP3 with the time of every spoken word; the
 * web app decodes the MP3 and keeps both, so captions follow the voice exactly.
 */
export interface EdgeVoiceResult {
  mp3Base64: string;
  words: { text: string; startSec: number; endSec: number }[];
}

const VOICE_RX = /^[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural$/;
const MAX_TEXT = 3000;
const TIMEOUT_MS = 90_000;

const SCRIPT = `
import sys, json, asyncio, base64
try:
    import edge_tts
except ImportError:
    sys.stdout.write(json.dumps({"error": "missing"})); sys.exit(0)
req = json.loads(sys.stdin.read())
async def main():
    c = edge_tts.Communicate(req["text"], req["voice"], rate=req["rate"], boundary="WordBoundary")
    audio = bytearray(); words = []
    async for ch in c.stream():
        if ch["type"] == "audio": audio += ch["data"]
        elif ch["type"] == "WordBoundary":
            words.append({"text": ch["text"], "startSec": ch["offset"] / 1e7, "endSec": (ch["offset"] + ch["duration"]) / 1e7})
    sys.stdout.write(json.dumps({"mp3Base64": base64.b64encode(bytes(audio)).decode(), "words": words}))
asyncio.run(main())
`;

function pythonCommand(): string {
  return process.env.MSTUDIO_PYTHON?.trim() || (process.platform === "win32" ? "python" : "python3");
}

export class EdgeVoiceError extends Error {
  constructor(
    message: string,
    readonly code: "missing" | "failed" | "invalid",
  ) {
    super(message);
  }
}

let running = 0;
const queue: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => queue.push(r));
  running += 1;
  try {
    return await fn();
  } finally {
    running -= 1;
    queue.shift()?.();
  }
}

/** Speech rate for Edge from the film's speech speed (1.0 = normal). */
export function edgeRate(speed: number | undefined): string {
  const pct = Math.round(((speed ?? 1) - 1) * 100);
  return `${pct >= 0 ? "+" : ""}${Math.max(-50, Math.min(100, pct))}%`;
}

export function synthesizeEdgeVoice(text: string, voiceId: string, speed?: number): Promise<EdgeVoiceResult> {
  const clean = text.replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, "$2").trim();
  if (!clean || clean.length > MAX_TEXT) return Promise.reject(new EdgeVoiceError("The line is empty or too long for one voice.", "invalid"));
  if (!VOICE_RX.test(voiceId)) return Promise.reject(new EdgeVoiceError(`Unknown voice "${voiceId}".`, "invalid"));
  return slot(
    () =>
      new Promise<EdgeVoiceResult>((resolve, reject) => {
        const child = spawn(pythonCommand(), ["-c", SCRIPT], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
        let out = "";
        let err = "";
        const timer = setTimeout(() => {
          child.kill();
          reject(new EdgeVoiceError("The voice service did not answer in time.", "failed"));
        }, TIMEOUT_MS);
        child.stdout.on("data", (d) => (out += d));
        child.stderr.on("data", (d) => (err += d));
        child.on("error", () => {
          clearTimeout(timer);
          reject(new EdgeVoiceError("Python was not found on this PC (set MSTUDIO_PYTHON or install Python 3).", "missing"));
        });
        child.on("close", () => {
          clearTimeout(timer);
          try {
            const r = JSON.parse(out) as Partial<EdgeVoiceResult> & { error?: string };
            if (r.error === "missing") reject(new EdgeVoiceError("The Edge voices need the edge-tts package on this PC: pip install edge-tts", "missing"));
            else if (!r.mp3Base64 || !Array.isArray(r.words)) reject(new EdgeVoiceError("The voice service returned no audio.", "failed"));
            else resolve({ mp3Base64: r.mp3Base64, words: r.words });
          } catch {
            const last = err.trim().split("\n").pop() ?? "";
            reject(new EdgeVoiceError(`The voice could not be made${last ? `: ${last.slice(0, 200)}` : "."}`, "failed"));
          }
        });
        child.stdin.end(JSON.stringify({ text: clean, voice: voiceId, rate: edgeRate(speed) }));
      }),
  );
}

let available: Promise<boolean> | null = null;
/** Whether this PC can make Edge voices (Python with edge-tts); checked once. */
export function edgeVoiceAvailable(): Promise<boolean> {
  available ??= new Promise((resolve) => {
    const child = spawn(pythonCommand(), ["-c", "import edge_tts"], { stdio: "ignore", windowsHide: true });
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
  return available;
}
