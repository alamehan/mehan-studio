export type StudioLocale = "en" | "id";

export interface QuickBriefStarter {
  id: string;
  label: string;
  slug: string;
  styleId: string;
  canvasFormat?: "9:16" | "16:9" | "1:1";
  castMode?: "stickman" | "mannequin" | "object_only";
  lightMood?: string;
  captionStyle?: "auto" | "cinema_clean" | "karaoke_pill" | "none";
  durationTarget?: "short15s" | "standard" | "full60s";
  prompt: string;
}

export interface StudioCopy {
  brandSubtitle: string;
  tabs: {
    studio: string;
    films: string;
    assets: string;
    stylesBrand: string;
    settings: string;
  };
  assetPolicies: {
    label: string;
    localOnlyLabel: string;
    localOnlyDesc: string;
    smartHybridLabel: string;
    smartHybridDesc: string;
    customCodeLabel: string;
    customCodeDesc: string;
    customCodeWarn: string;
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
    infoAria: string;
    infoTitle: string;
    infoTagline: string;
    shortcutsTitle: string;
  };
  newFilmModal: {
    title: string;
    quickBriefLabel: string;
    slugLabel: string;
    slugPlaceholder: string;
    styleLabel: string;
    formatLabel: string;
    promptLabel: string;
    promptPlaceholder: string;
    cancelBtn: string;
    submitBtn: string;
    starters: readonly QuickBriefStarter[];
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
    quickRevisions: readonly { label: string; prompt: string }[];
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
    outfitLabel: string;
    voiceActorLabel: string;
    buildLabel: string;
    builds: { slim: string; regular: string; stocky: string };
    propsHeading: string;
    placementLabel: string;
    placementGround: string;
    placementSurface: string;
    scaleLabel: string;
    cutawayLabel: string;
    explodeLabel: string;
    voiceMicHeading: string;
    micCleanBadge: string;
    testMicDsp: string;
    micReadyMsg: string;
    coDirectorHeading: string;
    scriptBeatsHeading: string;
    cameraHeading: string;
    cameraShots: {
      wide: string;
      twoShot: string;
      closeUp: string;
      overShoulder: string;
      macro: string;
      isometric: string;
    };
    actorActionLabel: string;
    beatVoiceReadyBadge: string;
    recordMicBtn: string;
    stopRecordBtn: string;
    neuralVoiceBtn: string;
    synthesizingVoiceLabel: string;
    actorActions: {
      idle: string;
      walk: string;
      sit: string;
      sit_work: string;
      explain: string;
      point_camera: string;
      point_prop: string;
      think: string;
      nod: string;
      wave: string;
      celebrate: string;
      react_shock: string;
      hold_inspect: string;
      anxious_glance: string;
      dramatic_turn: string;
    };
    lightMoodLabel: string;
    musicScoreLabel: string;
    profileGridHeading: string;
    lockedPathsHeading: string;
    noLocks: string;
    toggleLeftPanel: string;
    toggleRightPanel: string;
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
    salvageOkBadge: (beats: number) => string;
    salvageFailBadge: string;
    pipelineDetailsLabel: string;
  };
  films: {
    heading: string;
    subtitle: string;
    openInStudio: string;
    activeBadge: string;
    exportCmdLabel: string;
    emptyTitle: string;
    emptyDesc: string;
  };
  stylesBrand: {
    stylesHeading: string;
    stylesSubtitle: string;
    activeStyleBadge: string;
    tuneLookHeading: string;
    tuneLookHint: string;
    brandHeading: string;
    brandHint: string;
    channelNameLabel: string;
    watermarkLabel: string;
    defaultFormatLabel: string;
    saveBrandBtn: string;
    exportBrandBtn: string;
    importBrandBtn: string;
    brandImportedToast: string;
  };
  guides: {
    heading: string;
    subtitle: string;
    freeAiDirectoryLabel: string;
    cards: readonly {
      badge: string;
      title: string;
      body: string;
      showDirectoryLink?: boolean;
    }[];
  };
  settings: {
    heading: string;
    subtitle: string;
    securityCardTitle: string;
    securityCardDesc: string;
    runtimeCardTitle: string;
    runtimeCardDesc: string;
    voiceFirewallTitle: string;
    voiceFirewallDesc: string;
    isolatedOk: string;
    localhostOk: string;
    commercialSafeOk: string;
    technicalDetailsLabel: string;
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
      assets: "Assets",
      stylesBrand: "Styles & Brand",
      settings: "Settings",
    },
    assetPolicies: {
      label: "Asset Assembly Policy",
      localOnlyLabel: "Local Bank Only",
      localOnlyDesc: "Fastest · 100% Offline & 0 Asset Tokens (Local .glb Asset Bank)",
      smartHybridLabel: "Smart Hybrid ★",
      smartHybridDesc: "Recommended · Local Asset Bank + Sovereign Local Sand3D Vault",
      customCodeLabel: "From Scratch",
      customCodeDesc: "Allows bespoke procedural codegen (Not Recommended · Token Heavy)",
      customCodeWarn:
        "Not recommended: burns extra AI tokens when ready-made 3D assets already exist.",
    },
    topbar: {
      light: "Light",
      dark: "Dark",
      qualityDraft: "Draft 60fps",
      qualityUltra: "Ultra HD",
      exportMp4: "Export MP4",
      exportingMp4: (pct) => `Rendering ${pct}% · Stop`,
      newFilm: "New Film",
      showcaseLabel: "Films",
      infoAria: "Studio Info & Shortcuts",
      infoTitle: "Mehan Studio — Visual 3D Film Co-Director",
      infoTagline:
        "Stage deterministic 60fps 3D explainer Shorts locally with real-time camera direction, style swapping, and instant MP4 export.",
      shortcutsTitle: "Keyboard Shortcuts",
    },
    newFilmModal: {
      title: "Stage New 3D Short Film",
      quickBriefLabel: "Quick Story Blueprints",
      slugLabel: "Episode Title / Slug",
      slugPlaceholder: "e.g. morning-to-harbor",
      styleLabel: "Visual Style Pack",
      formatLabel: "Canvas Aspect Ratio",
      promptLabel: "Story Idea or Multi-Scene Script",
      promptPlaceholder:
        "Example: Waking up in a cozy bedroom, cycling down the city street, pausing on a quiet park bench with a guitar, and reaching a sunset lighthouse.",
      cancelBtn: "Cancel",
      submitBtn: "Stage 3D Film",
      starters: [
        {
          id: "harbor",
          label: "Coastal Lighthouse",
          slug: "dawn-lighthouse-sail",
          styleId: "ink-storybook",
          prompt:
            "At golden dawn, a stone lighthouse guides a wooden sailboat across the harbor. Watch the beacon sweep into focus right as the sail catches wind.",
        },
        {
          id: "lakeside",
          label: "Lakeside Sunset",
          slug: "lakeside-moss-washer",
          styleId: "cinema-3d",
          canvasFormat: "16:9",
          castMode: "object_only",
          lightMood: "golden_hour",
          captionStyle: "cinema_clean",
          prompt:
            "At a golden-hour lake pier, a forgotten washing machine covered in lush moss opens its glass door to reveal glowing wild ferns by the water.",
        },
        {
          id: "mars",
          label: "Orbital Explorer",
          slug: "mars-rocket-discovery",
          styleId: "cinema-3d",
          prompt:
            "An astronaut lands a rocket beside a basalt boulder on Mars. Beside the crater rim, one small green plant changes everything.",
        },
        {
          id: "creator",
          label: "Midnight Studio",
          slug: "midnight-creator-desk",
          styleId: "pixel-diorama",
          prompt:
            "At midnight, one glowing laptop and a warm mug of coffee turn a quiet studio desk into a launchpad for new ideas.",
        },
        {
          id: "physics",
          label: "Vehicle Dynamics",
          slug: "braking-weight-transfer",
          styleId: "whitebox-lab",
          prompt:
            "Under hard braking at [[100|one hundred]] km/h, front suspension compresses while seventy percent of load shifts forward.",
        },
      ],
    },
    crew: {
      autopilot: "Autopilot",
      buildFilm: "Build Film",
      byoaiTooltip: "Open Free Web AI (BYOAI) Drawer",
      byoaiShort: "BYOAI",
      promptPlaceholder: "Describe any story idea or multi-scene script...",
      lintReady: "Stage clear",
      lintIssues: (e, w) => `${e} errors · ${w} warnings`,
      steps: [
        "1. Script & Scenes",
        "2. 3D Stage & Vault",
        "3. Neural Voice",
        "4. Foley & -14 LUFS",
        "5. Camera & Subtitles",
        "6. Safe-Zone QA",
      ],
      quickRevisions: [
        { label: "Full 1-minute story", prompt: "Create a complete 1-minute multi-scene story starting in a cozy morning bedroom, cycling down the city street, pausing on a quiet park bench with a guitar, and arriving at a coastal lighthouse at sunset." },
        { label: "Two-friend cafe chat", prompt: "Two friends meet at a corner cafe table with laptops and coffee, then step outside to sketch their big idea on a whiteboard." },
        { label: "Golden hour adventure", prompt: "At golden dawn, a stone lighthouse guides a wooden sailboat across the sea before arriving at a peaceful island cottage." },
      ],
    },
    stage: {
      safeZone: "Safe Zone",
      annotate: "Sketch Note",
      gizmoHint: "Drag orbit pad to frame camera",
      gizmoDragLabel: "Orbit Camera",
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
      sceneEntities: "Stage Cast & Props",
      castHeading: "Actors",
      outfitLabel: "Outfit",
      voiceActorLabel: "Voice",
      buildLabel: "Build",
      builds: { slim: "Slim", regular: "Regular", stocky: "Stocky" },
      propsHeading: "Stage Props",
      placementLabel: "Mount",
      placementGround: "Floor",
      placementSurface: "Tabletop",
      scaleLabel: "Prop Scale",
      cutawayLabel: "X-Ray Cutaway",
      explodeLabel: "Exploded View",
      voiceMicHeading: "Voice & Studio Mic",
      micCleanBadge: "Studio Filter",
      testMicDsp: "Test Clean Mic Chain",
      micReadyMsg: "80Hz rumble cut, compressor & de-esser verified.",
      coDirectorHeading: "Visual Co-Director",
      scriptBeatsHeading: "Script & Acting Beats",
      cameraHeading: "Camera Shot Framing",
      cameraShots: {
        wide: "Wide",
        twoShot: "Two-Shot",
        closeUp: "Close-Up",
        overShoulder: "Shoulder",
        macro: "Macro",
        isometric: "Isometric",
      },
      actorActionLabel: "Acting",
      beatVoiceReadyBadge: "Human Voice",
      recordMicBtn: "Record Mic",
      stopRecordBtn: "Stop & Save",
      neuralVoiceBtn: "Neural Voice",
      synthesizingVoiceLabel: "Voicing...",
      actorActions: {
        idle: "Calm Stance",
        walk: "Walk Forward",
        sit: "Sit Relaxed",
        sit_work: "Sit & Type",
        explain: "Talk & Gesture",
        point_camera: "Point to Viewer",
        point_prop: "Point to Prop",
        think: "Hand on Chin",
        nod: "Agree & Nod",
        wave: "Friendly Wave",
        celebrate: "Celebrate!",
        react_shock: "Surprised Recoil",
        hold_inspect: "Inspect Close",
        anxious_glance: "Look Around",
        dramatic_turn: "Reveal Turn",
      },
      lightMoodLabel: "Light",
      musicScoreLabel: "Score",
      profileGridHeading: "Channel Grid Preview",
      lockedPathsHeading: "Protected Edits",
      noLocks: "All tracks unlocked for AI co-direction.",
      toggleLeftPanel: "Toggle Cast & Props Panel",
      toggleRightPanel: "Toggle Visual Co-Director Panel",
    },
    byoai: {
      drawerTitle: "Use Any Free Web AI (BYOAI)",
      step1Title: "1. Copy starter prompt",
      step1Desc: "Paste into Claude, ChatGPT, or Gemini Web — zero API keys needed.",
      copyPromptBtn: "Copy AI Prompt",
      copiedBadge: "Copied!",
      step2Title: "2. Paste AI reply back here",
      step2Desc:
        "Auto-salvage strips markdown fences, fixes quotes, protects locked camera cuts, and keeps valid story beats.",
      pastePlaceholder: "Paste the AI response (even with markdown fences or extra commentary)...",
      applySalvageBtn: "Salvage & Apply to Stage",
      copyRepairBtn: "Copy 1-Click Repair Prompt",
      closeBtn: "Close",
      salvageOkBadge: (beats) => `Applied · ${beats} beats`,
      salvageFailBadge: "Needs Repair",
      pipelineDetailsLabel: "Salvage steps applied",
    },
    films: {
      heading: "Your Film Episodes",
      subtitle: "Each episode lives in its own deterministic 60fps folder ready for live remixing or MP4 export.",
      openInStudio: "Open in Studio",
      activeBadge: "On Stage",
      exportCmdLabel: "Headless CLI render command",
      emptyTitle: "No episodes in this workspace yet",
      emptyDesc: "Create your first 3D short film or load the built-in showcase collection.",
    },
    stylesBrand: {
      stylesHeading: "Visual Style Packs",
      stylesSubtitle: "Swap lighting, shading, and lens physics across your entire film in one click.",
      activeStyleBadge: "Active",
      tuneLookHeading: "Fine-Tune Active Look",
      tuneLookHint: "Drag sliders to preview live; click reset icon to restore style defaults.",
      brandHeading: "Channel Brand Kit",
      brandHint: "Saved across new episodes and portable as a .mehan-brand.json preset.",
      channelNameLabel: "Channel Name",
      watermarkLabel: "Creator Handle",
      defaultFormatLabel: "Default Aspect Ratio",
      saveBrandBtn: "Save Brand Defaults",
      exportBrandBtn: "Export .json",
      importBrandBtn: "Import .json",
      brandImportedToast: "Imported channel brand kit.",
    },
    guides: {
      heading: "Creator Playbook",
      subtitle: "Four practical workflows to direct standout animated Shorts locally.",
      freeAiDirectoryLabel: "Compare free web AI chat options on airace.lol",
      cards: [
        {
          badge: "Workflow 1 · Co-Director",
          title: "Direct Camera, Lighting & Acting Visually",
          body: "Click any Camera Shot tile, swap outfits or props, and scrub at 60fps. Manual camera framing locks automatically so AI revisions never overwrite your shot.",
        },
        {
          badge: "Workflow 2 · Free BYOAI",
          title: "Use Any Free Web AI Without API Keys",
          body: "Click BYOAI next to Build my film to copy a structured scene prompt. Paste the reply from any web AI back — auto-salvage cleans formatting cleanly.",
          showDirectoryLink: true,
        },
        {
          badge: "Workflow 3 · Clean Voice",
          title: "Broadcast-Clean Voice on Any Laptop Mic",
          body: "Built-in WebAudio studio filtering cuts low desk rumble (80Hz), levels vocal dynamics, tames harsh sibilance, and balances dialogue clarity.",
        },
        {
          badge: "Workflow 4 · 60fps MP4",
          title: "One-Click Browser MP4 or CLI Batch Render",
          body: "Click Export MP4 in the top bar for instant hardware-encoded H.264 download, or run mstudio render <slug> for automated batch rendering.",
        },
      ],
    },
    settings: {
      heading: "Studio Health & Privacy",
      subtitle: "Everything runs locally on your machine with commercial-safe assets.",
      securityCardTitle: "Local-Only Workspace Privacy",
      securityCardDesc: "Your scripts, voice takes, and 3D scenes stay on your computer and reject cross-site requests.",
      runtimeCardTitle: "3D & Audio Engine Status",
      runtimeCardDesc: "Hardware WebGL stage and background audio workers ready for 60fps playback.",
      voiceFirewallTitle: "Commercial-Safe Asset Shield",
      voiceFirewallDesc: "Only permissive MIT, Apache-2.0, CC0-1.0, CC-BY-4.0, and cleanroom procedural assets are permitted.",
      isolatedOk: "High-Precision Shared Memory Ready",
      localhostOk: "Protected Local Loopback Active",
      commercialSafeOk: "Commercial License Guard Active",
      technicalDetailsLabel: "View technical diagnostics",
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
      assets: "Aset",
      stylesBrand: "Gaya & Brand",
      settings: "Pengaturan",
    },
    assetPolicies: {
      label: "Mode Perakitan Aset",
      localOnlyLabel: "Hanya Lokal",
      localOnlyDesc: "Tercepat · 100% Offline & 0 Token Aset (Bank .glb Lokal)",
      smartHybridLabel: "Pintar / Hybrid ★",
      smartHybridDesc: "Disarankan · Bank Aset Lokal + Vault Sand3D Lokal Berdaulat",
      customCodeLabel: "Buat Baru",
      customCodeDesc: "Izinkan kode aset dari nol (Tidak Disarankan · Boros Kuota AI)",
      customCodeWarn:
        "Tidak disarankan: menguras kuota AI padahal aset 3D siap pakai sudah tersedia.",
    },
    topbar: {
      light: "Terang",
      dark: "Gelap",
      qualityDraft: "Draf 60fps",
      qualityUltra: "Ultra HD",
      exportMp4: "Ekspor MP4",
      exportingMp4: (pct) => `Merender ${pct}% · Jeda`,
      newFilm: "Film Baru",
      showcaseLabel: "Film",
      infoAria: "Info Studio & Pintasan",
      infoTitle: "Mehan Studio — Co-Director Film 3D Visual",
      infoTagline:
        "Rakit video pendek 3D 60fps secara lokal dengan arahan kamera langsung, ganti gaya visual instan, dan ekspor MP4 satu klik.",
      shortcutsTitle: "Pintasan Papan Ketik",
    },
    newFilmModal: {
      title: "Rakit Film Pendek 3D Baru",
      quickBriefLabel: "Ide Cerita Siap Pakai",
      slugLabel: "Judul / Slug Episode",
      slugPlaceholder: "mis. pagi-menuju-pelabuhan",
      styleLabel: "Paket Gaya Visual",
      formatLabel: "Rasio Layar Video",
      promptLabel: "Ide Cerita atau Naskah Multi-Adegan",
      promptPlaceholder:
        "Contoh: Bangun di kamar pagi yang hangat, bersepeda menyusuri jalan kota, singgah di bangku taman sambil memetik gitar, lalu tiba di mercusuar pantai saat senja.",
      cancelBtn: "Batal",
      submitBtn: "Rakit Panggung 3D",
      starters: [
        {
          id: "harbor",
          label: "Mercusuar Pantai",
          slug: "dawn-lighthouse-sail",
          styleId: "ink-storybook",
          prompt:
            "Saat fajar keemasan, mercusuar batu menuntun perahu layar kayu melintasi pelabuhan. Perhatikan sorot lampu berputar tepat saat layar menangkap angin.",
        },
        {
          id: "lakeside",
          label: "Senja Tepi Danau",
          slug: "lakeside-moss-washer",
          styleId: "cinema-3d",
          canvasFormat: "16:9",
          castMode: "object_only",
          lightMood: "golden_hour",
          captionStyle: "cinema_clean",
          prompt:
            "Di dermaga kayu tepi danau saat senja keemasan, mesin cuci tua berselimut lumut membuka pintunya menampilkan pakis liar yang bercahaya hangat.",
        },
        {
          id: "mars",
          label: "Penjelajah Mars",
          slug: "mars-rocket-discovery",
          styleId: "cinema-3d",
          prompt:
            "Seorang antariksawan mendaratkan roket di dekat batu kawah Mars. Di balik bayangan batu, satu tanaman hijau mengubah segalanya.",
        },
        {
          id: "creator",
          label: "Meja Kreator Malam",
          slug: "midnight-creator-desk",
          styleId: "pixel-diorama",
          prompt:
            "Tengah malam yang tenang, satu laptop menyala dan cangkir kopi hangat mengubah meja kerja menjadi ruang lahirnya karya baru.",
        },
        {
          id: "physics",
          label: "Dinamika Kendaraan",
          slug: "braking-weight-transfer",
          styleId: "whitebox-lab",
          prompt:
            "Saat pengereman mendadak dari [[100|seratus]] km/jam, tujuh puluh persen beban berpindah ke suspensi depan.",
        },
      ],
    },
    crew: {
      autopilot: "Otomatis",
      buildFilm: "Susun Film",
      byoaiTooltip: "Buka Panel Chat AI Gratis (BYOAI)",
      byoaiShort: "BYOAI",
      promptPlaceholder: "Tulis ide cerita apa saja atau naskah beberapa adegan...",
      lintReady: "Panggung rapi",
      lintIssues: (e, w) => `${e} galat · ${w} peringatan`,
      steps: [
        "1. Naskah & Adegan",
        "2. Panggung & Vault 3D",
        "3. Suara Neural",
        "4. Foley & -14 LUFS",
        "5. Kamera & Subtitel",
        "6. Cek Zona Aman",
      ],
      quickRevisions: [
        { label: "Cerita utuh 1 menit", prompt: "Cerita utuh 1 menit tentang Raka yang bangun pagi di kamar, bersepeda melewati jalan kota, duduk bermain gitar di bangku taman, lalu tiba di mercusuar pantai saat senja." },
        { label: "Obrolan 2 sahabat", prompt: "Dua sahabat bertemu di meja kafe membahas ide baru, lalu menyusun rencana bersama di papan tulis ruang kerja." },
        { label: "Petualangan pantai", prompt: "Saat fajar keemasan, mercusuar batu menuntun perahu layar kayu melintasi ombak menuju pondok tepi pantai." },
      ],
    },
    stage: {
      safeZone: "Zona Aman",
      annotate: "Coret Revisi",
      gizmoHint: "Geser tombol orbit untuk atur kamera",
      gizmoDragLabel: "Orbit Kamera",
      cameraLocked: "Kamera Terkunci",
      unlockCamera: "Buka Kunci",
      annotationNotePlaceholder: "Tulis perubahan yang diinginkan pada area kotak ini...",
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
      outfitLabel: "Kostum",
      voiceActorLabel: "Suara",
      buildLabel: "Postur",
      builds: { slim: "Ramping", regular: "Sedang", stocky: "Tegap" },
      propsHeading: "Properti Panggung",
      placementLabel: "Posisi",
      placementGround: "Lantai",
      placementSurface: "Atas Meja",
      scaleLabel: "Skala Objek",
      cutawayLabel: "Belah Penampang",
      explodeLabel: "Urai Komponen",
      voiceMicHeading: "Suara & Mikrofon Studio",
      micCleanBadge: "Filter Studio",
      testMicDsp: "Uji Penjernih Mikrofon",
      micReadyMsg: "Pemotong dengung 80Hz, perata suara & peredam desis siap.",
      coDirectorHeading: "Co-Director Visual",
      scriptBeatsHeading: "Naskah & Akting Adegan",
      cameraHeading: "Sudut Bidik Kamera",
      cameraShots: {
        wide: "Lebar",
        twoShot: "Dua Aktor",
        closeUp: "Wajah",
        overShoulder: "Bahu",
        macro: "Makro",
        isometric: "Isometrik",
      },
      actorActionLabel: "Akting",
      beatVoiceReadyBadge: "Suara Manusia",
      recordMicBtn: "Rekam Suara",
      stopRecordBtn: "Selesai",
      neuralVoiceBtn: "Suara Neural",
      synthesizingVoiceLabel: "Meracik...",
      actorActions: {
        idle: "Berdiri Tenang",
        walk: "Melangkah Jalan",
        sit: "Duduk Santai",
        sit_work: "Duduk Mengetik",
        explain: "Menjelaskan",
        point_camera: "Menunjuk Kamera",
        point_prop: "Menunjuk Objek",
        think: "Berpikir",
        nod: "Mengangguk",
        wave: "Melambai",
        celebrate: "Selebrasi!",
        react_shock: "Terkejut",
        hold_inspect: "Amati Dekat",
        anxious_glance: "Melirik Sekitar",
        dramatic_turn: "Berbalik",
      },
      lightMoodLabel: "Cahaya",
      musicScoreLabel: "Musik",
      profileGridHeading: "Pratinjau Grid Profil",
      lockedPathsHeading: "Editan Terkunci",
      noLocks: "Seluruh jalur terbuka untuk disempurnakan AI.",
      toggleLeftPanel: "Buka/Tutup Panel Aktor & Properti",
      toggleRightPanel: "Buka/Tutup Panel Co-Director Visual",
    },
    byoai: {
      drawerTitle: "Pakai Web AI Gratis (BYOAI)",
      step1Title: "1. Salin prompt siap pakai",
      step1Desc: "Tempel ke Claude, ChatGPT, atau Gemini Web — tanpa kunci API.",
      copyPromptBtn: "Salin Prompt AI",
      copiedBadge: "Tersalin!",
      step2Title: "2. Tempel balasan AI di sini",
      step2Desc:
        "Penyelamat otomatis membersihkan pagar markdown, merapikan kutip, menjaga kunci kamera, dan menerapkan adegan valid.",
      pastePlaceholder: "Tempel balasan AI di sini (boleh beserta teks pembuka atau pagar kode)...",
      applySalvageBtn: "Selamatkan & Terapkan ke Panggung",
      copyRepairBtn: "Salin Prompt Perbaikan 1-Klik",
      closeBtn: "Tutup",
      salvageOkBadge: (beats) => `Diterapkan · ${beats} adegan`,
      salvageFailBadge: "Perlu Perbaikan",
      pipelineDetailsLabel: "Langkah pembersihan otomatis",
    },
    films: {
      heading: "Koleksi Episode Film",
      subtitle: "Setiap episode tersimpan rapi dalam folder 60fps deterministik, siap diedit ulang atau diekspor ke MP4.",
      openInStudio: "Buka di Studio",
      activeBadge: "Di Panggung",
      exportCmdLabel: "Perintah render CLI",
      emptyTitle: "Belum ada episode di ruang kerja ini",
      emptyDesc: "Buat film pendek 3D pertamamu atau muat koleksi sampel bawaan.",
    },
    stylesBrand: {
      stylesHeading: "Paket Gaya Visual",
      stylesSubtitle: "Ganti pencahayaan, tekstur, dan karakter lensa seluruh film dalam satu klik.",
      activeStyleBadge: "Aktif",
      tuneLookHeading: "Atur Detail Gaya Aktif",
      tuneLookHint: "Geser slider untuk pratinjau langsung; klik ikon putar balik untuk kembali ke bawaan.",
      brandHeading: "Kit Identitas Brand Kanal",
      brandHint: "Otomatis dipakai pada episode baru dan bisa dibagikan lewat berkas .mehan-brand.json.",
      channelNameLabel: "Nama Kanal",
      watermarkLabel: "Handle Kreator",
      defaultFormatLabel: "Rasio Layar Bawaan",
      saveBrandBtn: "Simpan Identitas Brand",
      exportBrandBtn: "Ekspor .json",
      importBrandBtn: "Impor .json",
      brandImportedToast: "Kit identitas brand berhasil diimpor.",
    },
    guides: {
      heading: "Panduan Kreator",
      subtitle: "Empat alur praktis mengarahkan video animasi pendek langsung dari perangkatmu.",
      freeAiDirectoryLabel: "Lihat referensi layanan chat AI web gratis di airace.lol",
      cards: [
        {
          badge: "Alur 1 · Co-Director",
          title: "Arahkan Kamera, Cahaya & Akting Secara Visual",
          body: "Klik ubin Sudut Bidik Kamera, ganti kostum atau properti, lalu putar di 60fps. Sudut kamera manual terkunci otomatis agar tidak tertimpa revisi AI.",
        },
        {
          badge: "Alur 2 · BYOAI Gratis",
          title: "Pakai Chat AI Web Gratis Tanpa Kunci API",
          body: "Klik BYOAI di samping Buat filmku untuk menyalin prompt adegan. Tempel balasan dari chat AI web mana pun — formatnya otomatis dirapikan.",
          showDirectoryLink: true,
        },
        {
          badge: "Alur 3 · Suara Jernih",
          title: "Suara Bersih Cukup dengan Mikrofon Laptop",
          body: "Filter studio WebAudio bawaan memotong dengung meja (80Hz), meratakan dinamika vokal, dan menghaluskan desis suara secara otomatis.",
        },
        {
          badge: "Alur 4 · MP4 60fps",
          title: "Ekspor MP4 1-Klik di Peramban atau via CLI",
          body: "Klik Ekspor MP4 di bilah atas untuk mengunduh video H.264 tajam secara langsung, atau jalankan mstudio render <slug> lewat terminal.",
        },
      ],
    },
    settings: {
      heading: "Kesehatan & Privasi Studio",
      subtitle: "Seluruh proses berjalan lokal di perangkatmu dengan aset aman komersial.",
      securityCardTitle: "Privasi Ruang Kerja Lokal",
      securityCardDesc: "Naskah, rekaman suara, dan adegan 3D tersimpan di komputermu serta menolak akses lintas situs.",
      runtimeCardTitle: "Status Mesin 3D & Audio",
      runtimeCardDesc: "Panggung WebGL dan pekerja audio latar belakang siap memutar animasi 60fps.",
      voiceFirewallTitle: "Pelindung Aset Komersial",
      voiceFirewallDesc: "Hanya aset berlisensi MIT, Apache-2.0, CC0-1.0, CC-BY-4.0, dan prosedural bersih yang diizinkan masuk.",
      isolatedOk: "Memori Berbagi Presisi Tinggi Siap",
      localhostOk: "Koneksi Lokal Terlindungi Aktif",
      commercialSafeOk: "Perlindungan Lisensi Komersial Aktif",
      technicalDetailsLabel: "Lihat diagnostik teknis",
    },
    toasts: {
      sceneUpdated: "Adegan berhasil diperbarui.",
      annotationSaved: "Coretan revisi tersimpan ke selection.json.",
      brandSaved: "Identitas brand kanal tersimpan.",
    },
  },
};
