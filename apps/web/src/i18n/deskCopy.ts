import type { StudioLocale } from "./copy.js";

/** Words of the Director's Desk: the four human steps from an idea to a finished film. */
export interface DeskCopy {
  tab: string;
  title: string;
  lede: string;
  stepsNav: string;
  steps: readonly { id: DeskStepId; title: string; hint: string }[];
  stepOf: (n: number) => string;
  done: string;
  autopilot: string;
  autopilotHelp: string;
  noFilm: string;
  review: {
    filmLine: (title: string, beats: number, shots: number, aspect: string) => string;
    renderStills: string;
    rendering: (done: number, total: number) => string;
    stillsEmpty: string;
    gateOk: string;
    gateIssues: (errors: number, warnings: number) => string;
    openStudio: string;
    jump: string;
    repair: string;
    repairCopied: (shot: string) => string;
    shotAlt: (n: number, label: string) => string;
  };
  export: {
    final: string;
    finalHelp: string;
    exporting: (pct: number) => string;
    cancel: string;
    fpsLabel: string;
    saveProject: string;
    saveProjectHelp: string;
    anywhere: string;
    anywhereHelp: string;
  };
  advanced: string;
  advancedHelp: string;
  frontDoor: string;
  frontDoorHelp: string;
  quickStart: string;
}

export type DeskStepId = "idea" | "plan" | "review" | "export";

export const DESK_COPY: Record<StudioLocale, DeskCopy> = {
  en: {
    tab: "Director's Desk",
    title: "Director's Desk",
    lede: "Four steps from an idea to a finished film. You write the idea and choose; any AI writes the plan; Mehan Studio directs, lights and frames every shot.",
    stepsNav: "Steps",
    steps: [
      { id: "idea", title: "Idea", hint: "What is the film about?" },
      { id: "plan", title: "Plan with AI", hint: "Any AI writes story, world and cast" },
      { id: "review", title: "Review", hint: "Check every shot" },
      { id: "export", title: "Export", hint: "Final MP4 and project file" },
    ],
    stepOf: (n) => `Step ${n} of 4`,
    done: "Done",
    autopilot: "Autopilot",
    autopilotHelp: "When the film is built, render the shot stills and go straight to Review.",
    noFilm: "Build a film in step 2 first, or open one from the film list.",
    review: {
      filmLine: (title, beats, shots, aspect) => `${title} · ${beats} beats · ${shots} shots · ${aspect}`,
      renderStills: "Render shot stills",
      rendering: (done, total) => `Rendering shot ${done} of ${total}…`,
      stillsEmpty: "Render the stills to see one frame of every shot before you export.",
      gateOk: "Framing and safe zones pass",
      gateIssues: (e, w) => `${e} ${e === 1 ? "error" : "errors"} · ${w} ${w === 1 ? "warning" : "warnings"}`,
      openStudio: "Open in Studio",
      jump: "Open this shot",
      repair: "Copy fix prompt",
      repairCopied: (shot) => `Fix prompt for ${shot} copied.`,
      shotAlt: (n, label) => `Shot ${n}: ${label}`,
    },
    export: {
      final: "Export Final MP4",
      finalHelp: "Same film on every device; a phone just takes longer. If it stops, exporting again continues where it left off.",
      exporting: (pct) => `Exporting… ${pct}%`,
      cancel: "Cancel",
      fpsLabel: "Frame rate",
      saveProject: "Save project file (.mehan)",
      saveProjectHelp: "One file with the whole film: open it on another device or keep it as a backup.",
      anywhere: "Sync and Turbo",
      anywhereHelp: "Keep films in your private GitHub repo, or let your PC render: Info → Continue on any device.",
    },
    advanced: "Stage files (for agents and power users)",
    advancedHelp: "The six files behind the film. Edit one stage at a time with an agent or by pasting an AI answer.",
    frontDoor: "Start on the Director's Desk",
    frontDoorHelp: "Recommended: write the idea, let any AI plan it, review, export.",
    quickStart: "Or start from a template without AI",
  },
  id: {
    tab: "Meja Sutradara",
    title: "Meja Sutradara",
    lede: "Empat langkah dari ide sampai film jadi. Kamu menulis ide dan memilih; AI mana pun menulis rencananya; Mehan Studio menyutradarai, menata cahaya, dan membingkai setiap shot.",
    stepsNav: "Langkah",
    steps: [
      { id: "idea", title: "Ide", hint: "Filmnya tentang apa?" },
      { id: "plan", title: "Rencana dengan AI", hint: "AI mana pun menulis cerita, dunia, dan tokoh" },
      { id: "review", title: "Tinjau", hint: "Periksa setiap shot" },
      { id: "export", title: "Ekspor", hint: "MP4 final dan file proyek" },
    ],
    stepOf: (n) => `Langkah ${n} dari 4`,
    done: "Selesai",
    autopilot: "Autopilot",
    autopilotHelp: "Begitu film jadi, render still setiap shot lalu langsung ke Tinjau.",
    noFilm: "Bangun film di langkah 2 dulu, atau buka film dari daftar film.",
    review: {
      filmLine: (title, beats, shots, aspect) => `${title} · ${beats} beat · ${shots} shot · ${aspect}`,
      renderStills: "Render still shot",
      rendering: (done, total) => `Merender shot ${done} dari ${total}…`,
      stillsEmpty: "Render still-nya untuk melihat satu frame dari setiap shot sebelum ekspor.",
      gateOk: "Bingkai dan area aman lulus",
      gateIssues: (e, w) => `${e} galat · ${w} peringatan`,
      openStudio: "Buka di Studio",
      jump: "Buka shot ini",
      repair: "Salin prompt perbaikan",
      repairCopied: (shot) => `Prompt perbaikan ${shot} disalin.`,
      shotAlt: (n, label) => `Shot ${n}: ${label}`,
    },
    export: {
      final: "Ekspor MP4 Final",
      finalHelp: "Film yang sama di semua perangkat; HP hanya butuh waktu lebih lama. Kalau terhenti, ekspor lagi akan melanjutkan dari posisi terakhir.",
      exporting: (pct) => `Mengekspor… ${pct}%`,
      cancel: "Batal",
      fpsLabel: "Frame rate",
      saveProject: "Simpan file proyek (.mehan)",
      saveProjectHelp: "Satu file berisi seluruh film: buka di perangkat lain atau simpan sebagai cadangan.",
      anywhere: "Sinkron dan Turbo",
      anywhereHelp: "Simpan film di repo GitHub privatmu, atau biarkan PC-mu yang merender: Info → Lanjutkan di perangkat mana pun.",
    },
    advanced: "File tahap (untuk agent dan pengguna mahir)",
    advancedHelp: "Enam file di balik film. Ubah satu tahap sekaligus dengan agent atau dengan menempel jawaban AI.",
    frontDoor: "Mulai di Meja Sutradara",
    frontDoorHelp: "Disarankan: tulis ide, biarkan AI mana pun merencanakan, tinjau, ekspor.",
    quickStart: "Atau mulai dari template tanpa AI",
  },
};
