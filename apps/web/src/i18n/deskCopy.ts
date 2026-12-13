import type { StudioLocale } from "./copy.js";

/** Words of the Director's Desk: the five steps from an idea to a finished film. */
export interface DeskCopy {
  tab: string;
  title: string;
  lede: string;
  stepsNav: string;
  steps: readonly { id: DeskStepId; title: string; hint: string }[];
  stepOf: (n: number) => string;
  done: string;
  autopilot: string;
  back: string;
  next: (step: string) => string;
  autopilotHelp: string;
  noFilm: string;
  setup: {
    summary: (aspect: string, length: string, style: string, captions: string, character: string) => string;
    change: string;
    hide: string;
    help: string;
    aspect: string;
    length: string;
    language: string;
    languageAuto: string;
    style: string;
    captions: string;
    captionsOff: string;
    character: string;
    music: string;
    musicAuto: string;
    musicNone: string;
    sfx: string;
    pin: string;
    pinHelp: string;
    advanced: string;
    quality: string;
    tempo: string;
    tempoAuto: string;
    tempoCalm: string;
    tempoFast: string;
    saveDefault: string;
    savedDefault: string;
  };
  pre: {
    voiceMaking: (done: number, total: number) => string;
    voiceReady: (voices: string, n: number) => string;
    voiceWeb: (n: number) => string;
    voiceGeminiFailed: (n: number, why: string) => string;
    voiceFailed: (n: number, why: string) => string;
    voiceRetry: string;
    summary: string;
    locations: (n: number) => string;
    cast: (n: number) => string;
    standIns: (names: string) => string;
    noStandIns: string;
    animatic: string;
    animaticHelp: string;
    approve: string;
    approveHelp: string;
    approved: (when: string) => string;
    notApproved: string;
    changedSinceApproval: string;
    unlock: string;
  };
  build: {
    title: string;
    ready: string;
    notReady: string;
    scoreLabel: (score: number) => string;
    summary: (exact: number, model: number, weak: number, areasFilled: number, areas: number) => string;
    blockers: (names: string) => string;
    help: string;
    details: string;
    colThing: string;
    colArea: string;
    colStatus: string;
    areaLine: (place: string, n: number, target: number) => string;
    status: Record<"exact" | "model" | "look_alike" | "stand_in" | "failed", string>;
    focus: string;
    focusWeakest: string;
    copyPrompt: (round: number) => string;
    promptCopied: string;
    pasteLabel: string;
    pastePlaceholder: string;
    apply: string;
    applying: string;
    applied: (updated: number, added: number) => string;
    shoot: string;
    shootAnyway: string;
    loading: string;
  };
  production: {
    needsApproval: string;
    approveFirst: string;
  };
  result: {
    ready: string;
    empty: string;
    downloadAgain: string;
    cover: string;
    coverDone: string;
    srt: string;
    vtt: string;
    score: string;
    scoreLine: (score: number, errors: number, warnings: number, standIns: number) => string;
    titleIdeas: string;
    titleIdeasCopied: string;
    titlePrompt: (title: string, lang: string, narration: string) => string;
  };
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

export type DeskStepId = "setup" | "story" | "preproduction" | "production" | "result";

export const DESK_COPY: Record<StudioLocale, DeskCopy> = {
  en: {
    tab: "Director's Desk",
    title: "Director's Desk",
    lede: "From an idea to a finished film in five steps.",
    stepsNav: "Steps",
    steps: [
      { id: "setup", title: "Setup", hint: "Format, look, captions, character" },
      { id: "story", title: "Story", hint: "Your idea, written by any AI" },
      { id: "preproduction", title: "Pre-production", hint: "Check, then approve the plan" },
      { id: "production", title: "Production", hint: "Render the Final film" },
      { id: "result", title: "Result", hint: "MP4, cover, subtitles, score" },
    ],
    stepOf: (n) => `Step ${n} of 5`,
    done: "Done",
    autopilot: "Autopilot",
    back: "Back",
    next: (step) => `Next: ${step}`,
    autopilotHelp: "When the film is built, render the shot stills and go straight to Pre-production.",
    noFilm: "Write the story in step 2 first, or open a film from Home.",
    setup: {
      summary: (aspect, length, style, captions, character) => `${aspect} · ${length} · ${style} · ${captions} · ${character}`,
      change: "Change",
      hide: "Done",
      help: "Recommended settings are filled in. Change them for this film, or save them as your default.",
      aspect: "Aspect",
      length: "Length",
      language: "Language",
      languageAuto: "Follow the idea",
      style: "Look",
      captions: "Captions",
      captionsOff: "No captions",
      character: "Main character",
      music: "Music",
      musicAuto: "Follow the story's mood",
      musicNone: "No music",
      sfx: "Sound effects on cuts and actions",
      pin: "Pin this version to the film",
      pinHelp: "Off: the film follows the latest version of the character.",
      advanced: "Advanced",
      quality: "Quality",
      tempo: "Shot tempo",
      tempoAuto: "Auto (1.5–3 s)",
      tempoCalm: "Calm",
      tempoFast: "Fast",
      saveDefault: "Save as my default",
      savedDefault: "Saved as your default.",
    },
    pre: {
      voiceMaking: (done, total) => `Making voices: ${done} of ${total} lines…`,
      voiceReady: (voices, n) => `Voices ready: ${voices} (${n} ${n === 1 ? "line" : "lines"}).`,
      voiceWeb: (n) =>
        `${n} ${n === 1 ? "line uses" : "lines use"} the English web voice for now. For Ardi and Gadis, add a Gemini key in Settings › Voice & AI (free), or run \`mstudio node\` on your PC and pair it; then press Retry.`,
      voiceGeminiFailed: (n, why) => `${n} ${n === 1 ? "line uses" : "lines use"} the English web voice for now: Gemini could not make it (${why}). Press Retry later.`,
      voiceFailed: (n, why) => `${n} ${n === 1 ? "voice" : "voices"} could not be made: ${why}`,
      voiceRetry: "Retry voices",
      summary: "Summary",
      locations: (n) => `${n} ${n === 1 ? "location" : "locations"}`,
      cast: (n) => `${n} ${n === 1 ? "character" : "characters"}`,
      standIns: (names) => `Stand-ins (no model yet): ${names}`,
      noStandIns: "Every object has a real model.",
      animatic: "Play animatic",
      animaticHelp: "The draft film with the real voice, captions and watermark.",
      approve: "Approve & lock",
      approveHelp: "Production renders exactly this plan. Any change afterwards asks for approval again.",
      approved: (when) => `Approved ${when}`,
      notApproved: "Not approved yet",
      changedSinceApproval: "Changed since approval: approve again to render.",
      unlock: "Unlock",
    },
    build: {
      title: "Ready to shoot?",
      ready: "Enough: ready to shoot",
      notReady: "Not enough yet",
      scoreLabel: (score) => `Build quality ${score} of 100`,
      summary: (exact, model, weak, filled, areas) =>
        `${exact + model} things right (${model} modelled by your AI)${weak ? `, ${weak} still weak` : ""} · ${filled} of ${areas} areas full`,
      blockers: (names) => `Still to improve: ${names}`,
      help: "Build the world before you shoot. Each round: copy the prompt, send it to your AI, paste its reply here. Repeat until it reads Enough, or shoot whenever you like.",
      details: "Things and areas",
      colThing: "Thing",
      colArea: "Area",
      colStatus: "Model",
      areaLine: (place, n, target) => `${place}: ${n} of ${target} things`,
      status: { exact: "Ready-made, exact", model: "Your AI's model", look_alike: "Look-alike", stand_in: "Stand-in", failed: "Model did not build" },
      focus: "This round",
      focusWeakest: "Weakest things first",
      copyPrompt: (round) => `Copy round ${round} prompt`,
      promptCopied: "Round prompt copied: send it to your AI, then paste its reply below.",
      pasteLabel: "Your AI's reply",
      pastePlaceholder: "Paste the reply (a json block with \"props\")",
      apply: "Apply & rebuild",
      applying: "Building the new models…",
      applied: (updated, added) => `Round applied: ${updated} improved, ${added} added. The preview below is rendering.`,
      shoot: "Go to shooting",
      shootAnyway: "Shoot anyway",
      loading: "Reading the film…",
    },
    production: {
      needsApproval: "Approve the plan in Pre-production first.",
      approveFirst: "Go to Pre-production",
    },
    result: {
      ready: "Your film is ready.",
      empty: "Render the film in Production; the files appear here.",
      downloadAgain: "Download MP4 again",
      cover: "Cover image",
      coverDone: "Cover saved.",
      srt: "Subtitles (SRT)",
      vtt: "Subtitles (VTT)",
      score: "Quality score",
      scoreLine: (score, e, w, s) => `${score}/100 · ${e} ${e === 1 ? "error" : "errors"} · ${w} ${w === 1 ? "warning" : "warnings"} · ${s} stand-in${s === 1 ? "" : "s"}`,
      titleIdeas: "Copy title ideas prompt",
      titleIdeasCopied: "Prompt copied: your AI suggests titles, a description and hashtags.",
      titlePrompt: (title, lang, narration) =>
        `Suggest 5 short, catchy titles, a 2-sentence description and 8 hashtags for a short animated film.\nLanguage: ${lang}\nWorking title: ${title}\nNarration:\n${narration}`,
    },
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
    lede: "Dari ide sampai film jadi dalam lima langkah.",
    stepsNav: "Langkah",
    steps: [
      { id: "setup", title: "Setup", hint: "Format, gaya, caption, tokoh" },
      { id: "story", title: "Cerita", hint: "Idemu, ditulis AI mana pun" },
      { id: "preproduction", title: "Pra-produksi", hint: "Periksa, lalu setujui rencana" },
      { id: "production", title: "Produksi", hint: "Render film Final" },
      { id: "result", title: "Hasil", hint: "MP4, sampul, subtitel, skor" },
    ],
    stepOf: (n) => `Langkah ${n} dari 5`,
    done: "Selesai",
    autopilot: "Autopilot",
    back: "Kembali",
    next: (step) => `Lanjut: ${step}`,
    autopilotHelp: "Begitu film jadi, render still setiap shot lalu langsung ke Pra-produksi.",
    noFilm: "Tulis ceritanya di langkah 2 dulu, atau buka film dari Beranda.",
    setup: {
      summary: (aspect, length, style, captions, character) => `${aspect} · ${length} · ${style} · ${captions} · ${character}`,
      change: "Ubah",
      hide: "Selesai",
      help: "Pengaturan yang disarankan sudah terisi. Ubah untuk film ini, atau simpan sebagai default-mu.",
      aspect: "Rasio",
      length: "Durasi",
      language: "Bahasa",
      languageAuto: "Ikuti ide",
      style: "Gaya",
      captions: "Caption",
      captionsOff: "Tanpa caption",
      character: "Tokoh utama",
      music: "Musik",
      musicAuto: "Ikuti suasana cerita",
      musicNone: "Tanpa musik",
      sfx: "Efek suara di potongan dan aksi",
      pin: "Kunci versi ini untuk film ini",
      pinHelp: "Mati: film mengikuti versi terbaru tokohnya.",
      advanced: "Lanjutan",
      quality: "Kualitas",
      tempo: "Tempo shot",
      tempoAuto: "Otomatis (1,5–3 dtk)",
      tempoCalm: "Tenang",
      tempoFast: "Cepat",
      saveDefault: "Simpan sebagai default",
      savedDefault: "Disimpan sebagai default-mu.",
    },
    pre: {
      voiceMaking: (done, total) => `Membuat suara: ${done} dari ${total} baris…`,
      voiceReady: (voices, n) => `Suara siap: ${voices} (${n} baris).`,
      voiceWeb: (n) =>
        `${n} baris memakai suara web berbahasa Inggris dulu. Untuk Ardi dan Gadis, isi key Gemini di Pengaturan › Suara & AI (gratis), atau jalankan \`mstudio node\` di PC lalu pair; setelah itu tekan Coba lagi.`,
      voiceGeminiFailed: (n, why) => `${n} baris memakai suara web berbahasa Inggris dulu: Gemini belum bisa membuatnya (${why}). Tekan Coba lagi nanti.`,
      voiceFailed: (n, why) => `${n} suara gagal dibuat: ${why}`,
      voiceRetry: "Coba lagi",
      summary: "Ringkasan",
      locations: (n) => `${n} lokasi`,
      cast: (n) => `${n} tokoh`,
      standIns: (names) => `Pengganti (belum ada model): ${names}`,
      noStandIns: "Semua objek sudah punya model asli.",
      animatic: "Putar animatik",
      animaticHelp: "Film draf dengan suara asli, caption, dan watermark.",
      approve: "Setujui & kunci",
      approveHelp: "Produksi merender persis rencana ini. Perubahan apa pun sesudahnya perlu disetujui lagi.",
      approved: (when) => `Disetujui ${when}`,
      notApproved: "Belum disetujui",
      changedSinceApproval: "Berubah sejak disetujui: setujui lagi untuk merender.",
      unlock: "Buka kunci",
    },
    build: {
      title: "Siap syuting?",
      ready: "Cukup: siap syuting",
      notReady: "Belum cukup",
      scoreLabel: (score) => `Kualitas bangunan ${score} dari 100`,
      summary: (exact, model, weak, filled, areas) =>
        `${exact + model} benda sudah pas (${model} dimodelkan AI-mu)${weak ? `, ${weak} masih lemah` : ""} · ${filled} dari ${areas} area sudah penuh`,
      blockers: (names) => `Masih perlu diperbaiki: ${names}`,
      help: "Bangun dunianya dulu sebelum syuting. Tiap putaran: salin prompt, kirim ke AI-mu, tempel balasannya di sini. Ulangi sampai tertulis Cukup, atau langsung syuting kapan pun kamu mau.",
      details: "Benda dan area",
      colThing: "Benda",
      colArea: "Area",
      colStatus: "Model",
      areaLine: (place, n, target) => `${place}: ${n} dari ${target} benda`,
      status: { exact: "Siap pakai, pas", model: "Model AI-mu", look_alike: "Cuma mirip", stand_in: "Pengganti", failed: "Model gagal dibuat" },
      focus: "Putaran ini",
      focusWeakest: "Benda terlemah dulu",
      copyPrompt: (round) => `Salin prompt putaran ${round}`,
      promptCopied: "Prompt putaran disalin: kirim ke AI-mu, lalu tempel balasannya di bawah.",
      pasteLabel: "Balasan AI-mu",
      pastePlaceholder: "Tempel balasannya (blok json berisi \"props\")",
      apply: "Terapkan & bangun ulang",
      applying: "Membangun model baru…",
      applied: (updated, added) => `Putaran diterapkan: ${updated} diperbaiki, ${added} ditambah. Preview di bawah sedang dirender.`,
      shoot: "Lanjut syuting",
      shootAnyway: "Tetap syuting",
      loading: "Membaca film…",
    },
    production: {
      needsApproval: "Setujui rencananya di Pra-produksi dulu.",
      approveFirst: "Ke Pra-produksi",
    },
    result: {
      ready: "Filmmu sudah jadi.",
      empty: "Render filmnya di Produksi; file-nya muncul di sini.",
      downloadAgain: "Unduh MP4 lagi",
      cover: "Gambar sampul",
      coverDone: "Sampul disimpan.",
      srt: "Subtitel (SRT)",
      vtt: "Subtitel (VTT)",
      score: "Skor kualitas",
      scoreLine: (score, e, w, s) => `${score}/100 · ${e} galat · ${w} peringatan · ${s} pengganti`,
      titleIdeas: "Salin prompt ide judul",
      titleIdeasCopied: "Prompt disalin: AI-mu menyarankan judul, deskripsi, dan hashtag.",
      titlePrompt: (title, lang, narration) =>
        `Sarankan 5 judul pendek yang menarik, deskripsi 2 kalimat, dan 8 hashtag untuk film animasi pendek.\nBahasa: ${lang}\nJudul sementara: ${title}\nNarasi:\n${narration}`,
    },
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
