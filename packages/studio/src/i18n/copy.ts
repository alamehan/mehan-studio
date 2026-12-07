export type StudioLocale = "en" | "id";

export interface StudioCopy {
  brandSubtitle: string;
  tabs: {
    studio: string;
    films: string;
    stylesBrand: string;
    guides: string;
    settings: string;
  };
  topbar: {
    light: string;
    dark: string;
    qualityDraft: string;
    qualityUltra: string;
    exportMp4: string;
    exportingMp4: (pct: number) => string;
    newFilm: string;
    showcaseLabel: string;
  };
  crew: {
    autopilot: string;
    buildFilm: string;
    byoaiTooltip: string;
    byoaiShort: string;
    promptPlaceholder: string;
    lintReady: string;
    lintIssues: (errors: number, warns: number) => string;
    steps: readonly [string, string, string, string, string, string];
  };
  stage: {
    safeZone: string;
    annotate: string;
    gizmoHint: string;
    gizmoDragLabel: string;
    cameraLocked: string;
    unlockCamera: string;
    annotationNotePlaceholder: string;
    saveAnnotation: string;
    cancelAnnotation: string;
  };
  timeline: {
    play: string;
    pause: string;
    undo: string;
    redo: string;
    duration8s: string;
    duration15s: string;
    durationStd: string;
    beatsLabel: string;
  };
  inspector: {
    sceneEntities: string;
    castHeading: string;
    propsHeading: string;
    voiceMicHeading: string;
    micCleanBadge: string;
    testMicDsp: string;
    micReadyMsg: string;
    scriptBeatsHeading: string;
    cameraHeading: string;
    profileGridHeading: string;
    lockedPathsHeading: string;
    noLocks: string;
  };
  byoai: {
    drawerTitle: string;
    step1Title: string;
    step1Desc: string;
    copyPromptBtn: string;
    copiedBadge: string;
    step2Title: string;
    step2Desc: string;
    pastePlaceholder: string;
    applySalvageBtn: string;
    copyRepairBtn: string;
    closeBtn: string;
  };
  films: {
    heading: string;
    subtitle: string;
    openInStudio: string;
    activeBadge: string;
    exportCmdLabel: string;
  };
  stylesBrand: {
    stylesHeading: string;
    stylesSubtitle: string;
    activeStyleBadge: string;
    tuneLookHeading: string;
    brandHeading: string;
    channelNameLabel: string;
    watermarkLabel: string;
    defaultFormatLabel: string;
    saveBrandBtn: string;
  };
  guides: {
    heading: string;
    subtitle: string;
    cards: readonly {
      badge: string;
      title: string;
      body: string;
    }[];
  };
  settings: {
    heading: string;
    subtitle: string;
    securityCardTitle: string;
    runtimeCardTitle: string;
    voiceFirewallTitle: string;
    isolatedOk: string;
    localhostOk: string;
    commercialSafeOk: string;
  };
  toasts: {
    sceneUpdated: string;
    annotationSaved: string;
    brandSaved: string;
  };
}

export const STUDIO_COPY: Record<StudioLocale, StudioCopy> = {
  en: {
    brandSubtitle: "Procedural 3D Film Studio",
    tabs: {
      studio: "Studio",
      films: "Films",
      stylesBrand: "Styles & Brand",
      guides: "Guides",
      settings: "Settings",
    },
    topbar: {
      light: "Light",
      dark: "Dark",
      qualityDraft: "Draft 60fps",
      qualityUltra: "Ultra HD",
      exportMp4: "Export MP4",
      exportingMp4: (pct) => `Rendering ${pct}%`,
      newFilm: "New Film",
      showcaseLabel: "Sample Films",
    },
    crew: {
      autopilot: "Autopilot",
      buildFilm: "Build my film",
      byoaiTooltip: "Open Free Web AI (BYOAI) Handoff Drawer",
      byoaiShort: "BYOAI",
      promptPlaceholder: "Describe your story idea or scene revision in plain words...",
      lintReady: "Safe-zone & pacing clear",
      lintIssues: (e, w) => `${e} errors · ${w} warnings`,
      steps: ["Story", "Stage", "Voice", "Timing", "Camera", "Check"],
    },
    stage: {
      safeZone: "Safe Zone",
      annotate: "Sketch Note",
      gizmoHint: "Drag orbit pad to frame camera (auto-locks path)",
      gizmoDragLabel: "Camera Orbit Pad",
      cameraLocked: "Camera Locked",
      unlockCamera: "Unlock",
      annotationNotePlaceholder: "Write what should change inside this box...",
      saveAnnotation: "Save Note",
      cancelAnnotation: "Clear",
    },
    timeline: {
      play: "Play",
      pause: "Pause",
      undo: "Undo",
      redo: "Redo",
      duration8s: "Quick (8s)",
      duration15s: "Short (15s)",
      durationStd: "Full",
      beatsLabel: "Story Beats",
    },
    inspector: {
      sceneEntities: "Cast & Stage Props",
      castHeading: "Actors",
      propsHeading: "Props",
      voiceMicHeading: "Voice & Studio Mic",
      micCleanBadge: "DSP Ready ($0)",
      testMicDsp: "Test Clean Mic Chain",
      micReadyMsg: "80Hz cut + compressor + de-esser verified.",
      scriptBeatsHeading: "Script & Captions",
      cameraHeading: "Active Camera",
      profileGridHeading: "Channel Grid Preview",
      lockedPathsHeading: "Protected Edits",
      noLocks: "No manual locks yet — AI may refine all tracks.",
    },
    byoai: {
      drawerTitle: "Use Any Free Web AI (BYOAI)",
      step1Title: "1. Copy starter prompt",
      step1Desc: "Paste into Claude, ChatGPT, or Gemini Web — zero API keys needed.",
      copyPromptBtn: "Copy AI Prompt",
      copiedBadge: "Copied!",
      step2Title: "2. Paste AI reply back here",
      step2Desc:
        "6-layer auto-salvage strips markdown fences, fixes quotes, protects locked camera edits, and keeps valid beats.",
      pastePlaceholder: "Paste the AI response (even with markdown fences or extra text)...",
      applySalvageBtn: "Salvage & Apply to Stage",
      copyRepairBtn: "Copy 1-Click Repair Prompt",
      closeBtn: "Close",
    },
    films: {
      heading: "Your Episodes",
      subtitle: "Each episode lives in its own clean folder with deterministic 60fps replay.",
      openInStudio: "Open in Studio",
      activeBadge: "Active",
      exportCmdLabel: "Export 60fps MP4 via CLI:",
    },
    stylesBrand: {
      stylesHeading: "Visual Style Packs",
      stylesSubtitle: "Switch your entire film look in one click without rebuilding geometry.",
      activeStyleBadge: "Selected",
      tuneLookHeading: "Fine-Tune Style Controls",
      brandHeading: "Channel Brand Defaults",
      channelNameLabel: "Channel Name",
      watermarkLabel: "Creator Handle",
      defaultFormatLabel: "Default Aspect Ratio",
      saveBrandBtn: "Save Brand Defaults",
    },
    guides: {
      heading: "Creator Guides",
      subtitle: "Make standout animated Shorts at $0 operating cost.",
      cards: [
        {
          badge: "Path A · Autopilot",
          title: "One-Click Film Crew inside Antigravity",
          body: "Type a single story idea, enable Autopilot, and click Build my film. Six specialist skills research, block 3D props, align word timing, and verify safe zones.",
        },
        {
          badge: "Path B · $0 BYOAI",
          title: "Out of AI Quota? Use Any Free Web Chat",
          body: "Click BYOAI next to Build my film to copy a ready-made scene prompt. Paste the reply back — our 6-layer salvage engine repairs formatting automatically.",
        },
        {
          badge: "Path C · Voice",
          title: "Podcast-Grade Voice on Any Laptop Mic",
          body: "Built-in WebAudio DSP removes low rumble (80Hz), levels volume, softens harsh S sounds, and mixes your final film to -14 LUFS.",
        },
        {
          badge: "Path D · Export",
          title: "Hardware-Accelerated 60fps MP4 & Thumbnails",
          body: "Run mstudio render <slug> to encode crisp H.264 video, verify zero black frames via Mp4Probe, and generate 3 cover thumbnails.",
        },
      ],
    },
    settings: {
      heading: "Studio Health & Security",
      subtitle: "Local-first privacy, commercial-safe licenses, and runtime diagnostics.",
      securityCardTitle: "Localhost Security Boundary",
      runtimeCardTitle: "Browser & Antigravity Runtime",
      voiceFirewallTitle: "Commercial Voice License Firewall",
      isolatedOk: "COOP/COEP Isolated (SharedArrayBuffer Ready)",
      localhostOk: "127.0.0.1 Loopback + Closure CSRF Active",
      commercialSafeOk: "Apache-2.0 / MIT Whitelist Enforced (CC-BY-NC Blocked)",
    },
    toasts: {
      sceneUpdated: "Scene updated cleanly.",
      annotationSaved: "Revision sketch saved to selection.json.",
      brandSaved: "Channel brand defaults saved.",
    },
  },
  id: {
    brandSubtitle: "Studio Film 3D Prosedural",
    tabs: {
      studio: "Studio",
      films: "Film",
      stylesBrand: "Gaya & Brand",
      guides: "Panduan",
      settings: "Pengaturan",
    },
    topbar: {
      light: "Terang",
      dark: "Gelap",
      qualityDraft: "Draf 60fps",
      qualityUltra: "Ultra HD",
      exportMp4: "Ekspor MP4",
      exportingMp4: (pct) => `Merender ${pct}%`,
      newFilm: "Film Baru",
      showcaseLabel: "Sampel Film",
    },
    crew: {
      autopilot: "Otomatis",
      buildFilm: "Buat filmku",
      byoaiTooltip: "Buka Panel Web AI Gratis (BYOAI)",
      byoaiShort: "BYOAI",
      promptPlaceholder: "Tulis ide cerita atau revisi adegan dengan bahasa santai...",
      lintReady: "Zona aman & tempo rapi",
      lintIssues: (e, w) => `${e} galat · ${w} peringatan`,
      steps: ["Cerita", "Panggung", "Suara", "Tempo", "Kamera", "Cek"],
    },
    stage: {
      safeZone: "Zona Aman",
      annotate: "Coret Revisi",
      gizmoHint: "Geser pad orbit untuk atur kamera (otomatis mengunci posisi)",
      gizmoDragLabel: "Pad Orbit Kamera",
      cameraLocked: "Kamera Terkunci",
      unlockCamera: "Buka Kunci",
      annotationNotePlaceholder: "Tulis revisi yang diinginkan pada area kotak ini...",
      saveAnnotation: "Simpan Catatan",
      cancelAnnotation: "Bersihkan",
    },
    timeline: {
      play: "Putar",
      pause: "Jeda",
      undo: "Urung",
      redo: "Ulang",
      duration8s: "Cepat (8d)",
      duration15s: "Pendek (15d)",
      durationStd: "Penuh",
      beatsLabel: "Alur Adegan",
    },
    inspector: {
      sceneEntities: "Aktor & Properti Panggung",
      castHeading: "Aktor",
      propsHeading: "Properti",
      voiceMicHeading: "Suara & Mikrofon Studio",
      micCleanBadge: "DSP Siap ($0)",
      testMicDsp: "Uji Penjernih Mikrofon",
      micReadyMsg: "Filter 80Hz + kompresor + peredam desis aktif.",
      scriptBeatsHeading: "Naskah & Teks Layar",
      cameraHeading: "Kamera Aktif",
      profileGridHeading: "Pratinjau Grid Profil",
      lockedPathsHeading: "Editan Terkunci",
      noLocks: "Belum ada kunci manual — AI bebas menyempurnakan adegan.",
    },
    byoai: {
      drawerTitle: "Pakai Web AI Gratis (BYOAI)",
      step1Title: "1. Salin prompt siap pakai",
      step1Desc: "Tempel ke Claude, ChatGPT, atau Gemini Web — tanpa biaya API.",
      copyPromptBtn: "Salin Prompt AI",
      copiedBadge: "Tersalin!",
      step2Title: "2. Tempel balasan AI di sini",
      step2Desc:
        "Penyelamat 6-lapis otomatis membersihkan pagar markdown, memperbaiki tanda kutip, menjaga kunci kamera, dan menyelamatkan adegan valid.",
      pastePlaceholder: "Tempel balasan AI di sini (boleh beserta teks pembuka atau pagar kode)...",
      applySalvageBtn: "Selamatkan & Terapkan ke Panggung",
      copyRepairBtn: "Salin Prompt Perbaikan 1-Klik",
      closeBtn: "Tutup",
    },
    films: {
      heading: "Koleksi Episode",
      subtitle: "Setiap episode tersimpan rapi di foldernya sendiri dengan pemutaran presisi 60fps.",
      openInStudio: "Buka di Studio",
      activeBadge: "Aktif",
      exportCmdLabel: "Ekspor MP4 60fps lewat CLI:",
    },
    stylesBrand: {
      stylesHeading: "Paket Gaya Visual",
      stylesSubtitle: "Ganti suasana visual seluruh film dalam satu klik tanpa bongkar ulang objek 3D.",
      activeStyleBadge: "Terpilih",
      tuneLookHeading: "Atur Detail Gaya Visual",
      brandHeading: "Identitas Brand Kanal",
      channelNameLabel: "Nama Kanal",
      watermarkLabel: "Handle Kreator",
      defaultFormatLabel: "Rasio Layar Bawaan",
      saveBrandBtn: "Simpan Identitas Brand",
    },
    guides: {
      heading: "Panduan Kreator",
      subtitle: "Bikin film animasi pendek berkelas tanpa biaya langganan bulanan ($0).",
      cards: [
        {
          badge: "Jalur A · Otomatis",
          title: "Kru Film 1-Klik di Antigravity",
          body: "Ketik satu kalimat ide cerita, nyalakan Otomatis, lalu klik Buat filmku. Enam keahlian AI menyusun riset, panggung 3D, sinkronisasi kata, hingga cek zona aman.",
        },
        {
          badge: "Jalur B · $0 BYOAI",
          title: "Kuota Habis? Pakai Chat AI Web Gratis",
          body: "Klik tombol BYOAI di samping Buat filmku untuk menyalin prompt. Tempel balasannya kembali — mesin penyelamat 6-lapis otomatis merapikan formatnya.",
        },
        {
          badge: "Jalur C · Suara",
          title: "Rekaman Jernih Cukup dengan Mikrofon Laptop",
          body: "Rangkaian DSP bawaan memotong dengung rendah (80Hz), meratakan volume vokal, menghaluskan desis huruf S, dan meracik audio akhir di -14 LUFS.",
        },
        {
          badge: "Jalur D · Ekspor",
          title: "Render MP4 60fps & Sampul Otomatis",
          body: "Jalankan mstudio render <slug> untuk menghasilkan video H.264 tajam, lolos pemeriksaan Mp4Probe tanpa layar hitam, plus 3 gambar sampul siap unggah.",
        },
      ],
    },
    settings: {
      heading: "Kesehatan & Keamanan Studio",
      subtitle: "Privasi lokal penuh, perlindungan lisensi komersial, dan diagnostik mesin.",
      securityCardTitle: "Batas Keamanan Localhost",
      runtimeCardTitle: "Status Peramban & Jembatan Antigravity",
      voiceFirewallTitle: "Pelindung Lisensi Suara Komersial",
      isolatedOk: "Isolasi COOP/COEP Aktif (SharedArrayBuffer Siap)",
      localhostOk: "Kunci 127.0.0.1 + Token CSRF Terisolasi Aktif",
      commercialSafeOk: "Daftar Putih Apache-2.0 / MIT Aktif (CC-BY-NC Diblokir)",
    },
    toasts: {
      sceneUpdated: "Adegan berhasil diperbarui.",
      annotationSaved: "Coretan revisi tersimpan ke selection.json.",
      brandSaved: "Identitas brand kanal tersimpan.",
    },
  },
};
