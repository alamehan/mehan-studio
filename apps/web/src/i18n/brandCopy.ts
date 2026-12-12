import type { CaptionPresetId, WatermarkPosition } from "@mehan-studio/engine";
import type { StudioLocale } from "./copy.js";

/** Words of Home, Settings and the Brand Kit. */
export interface BrandCopy {
  nav: { home: string; settings: string };
  lengths: Record<"test8s" | "short15s" | "standard" | "full60s", string>;
  presets: Record<CaptionPresetId, string>;
  positions: Record<WatermarkPosition, string>;
  home: {
    title: string;
    lede: string;
    newFilm: string;
    import: string;
    search: string;
    tagFilter: string;
    allTags: string;
    empty: string;
    noMatch: string;
    open: string;
    continueLabel: string;
    tagsLabel: string;
    tagsPlaceholder: string;
    approved: string;
    filmCount: (n: number) => string;
    setupTitle: string;
    setupLede: string;
    setupBrand: string;
    setupVoice: string;
    setupAi: string;
    useRecommended: string;
    customize: string;
    setupDoneToast: string;
  };
  settings: {
    title: string;
    lede: string;
    general: string;
    language: string;
    theme: string;
    light: string;
    dark: string;
    defaults: string;
    defaultsHelp: string;
    aspect: string;
    length: string;
    filmLanguage: string;
    followIdea: string;
    look: string;
    brand: string;
    brandHelp: string;
    brandName: string;
    captions: string;
    captionsOn: string;
    preset: string;
    font: string;
    uploadFont: string;
    fontHelp: string;
    removeFont: (family: string) => string;
    size: string;
    words: string;
    position: string;
    posUpper: string;
    posMiddle: string;
    posLower: string;
    uppercase: string;
    textColour: string;
    accentColour: string;
    watermark: string;
    wmOff: string;
    wmText: string;
    wmImage: string;
    wmTextLabel: string;
    wmTextPlaceholder: string;
    uploadLogo: string;
    removeLogo: string;
    logoHelp: string;
    wmPosition: string;
    wmSize: string;
    wmOpacity: string;
    wmDisplay: string;
    wmAlways: string;
    wmEnd: string;
    wmStartEnd: string;
    wmCaptionAware: string;
    preview: string;
    characters: string;
    charactersHelp: string;
    houseCharacter: string;
    imported: string;
    followLatest: string;
    pinVersion: (v: string) => string;
    noImported: string;
    voice: string;
    voiceHelp: string;
    narratorId: string;
    narratorEn: string;
    voiceKey: string;
    voiceKeyHelp: string;
    voiceKeySave: string;
    voiceKeySaved: (key: string, shared: boolean) => string;
    voiceKeyNone: string;
    ai: string;
    aiHelp: string;
    aiSaved: (provider: string, key: string) => string;
    aiNone: string;
    forgetKey: string;
    keyForgotten: string;
    export: string;
    fps: string;
    fpsHelp: string;
    quality: string;
    qualityFinal: string;
    qualityDraft: string;
    storage: string;
    storageHelp: string;
    openSync: string;
    reset: string;
    resetDone: string;
  };
}

export const BRAND_COPY: Record<StudioLocale, BrandCopy> = {
  en: {
    nav: { home: "Home", settings: "Settings" },
    lengths: { test8s: "8 s test", short15s: "15 s", standard: "30–45 s", full60s: "60 s" },
    presets: {
      "pop-pill": "Pop Pill",
      "bold-outline": "Bold Outline",
      "clean-box": "Clean Box",
      minimal: "Minimal",
      karaoke: "Karaoke",
      comic: "Comic",
    },
    positions: {
      tl: "Top left",
      tc: "Top centre",
      tr: "Top right",
      ml: "Middle left",
      mc: "Centre",
      mr: "Middle right",
      bl: "Bottom left",
      bc: "Bottom centre",
      br: "Bottom right",
    },
    home: {
      title: "Your films",
      lede: "Start a new film or continue one. Everything stays on this device unless you turn on sync.",
      newFilm: "New film",
      import: "Open a .mehan file",
      search: "Search films",
      tagFilter: "Tag",
      allTags: "All tags",
      empty: "No films yet. Start your first one: it takes an idea and a few minutes.",
      noMatch: "No film matches the search.",
      open: "Open",
      continueLabel: "Continue",
      tagsLabel: "Tags",
      tagsPlaceholder: "e.g. science, series 2",
      approved: "Approved",
      filmCount: (n) => `${n} ${n === 1 ? "film" : "films"}`,
      setupTitle: "Set up your studio",
      setupLede: "Three things make every film yours. The recommended settings are good to go.",
      setupBrand: "Brand Kit: name, watermark and caption style",
      setupVoice: "Voice: Ardi (Indonesian, made on your PC) · Kokoro (English)",
      setupAi: "AI: copy-paste works with any chat AI; an API key is optional",
      useRecommended: "Use recommended",
      customize: "Customize in Settings",
      setupDoneToast: "Studio set up with the recommended settings.",
    },
    settings: {
      title: "Settings",
      lede: "Recommended settings are already on. Change only what you care about.",
      general: "General",
      language: "Language",
      theme: "Theme",
      light: "Light",
      dark: "Dark",
      defaults: "Film defaults",
      defaultsHelp: "Every new film starts with these; Setup can change them per film.",
      aspect: "Aspect",
      length: "Length",
      filmLanguage: "Film language",
      followIdea: "Follow the idea",
      look: "Look",
      brand: "Brand Kit",
      brandHelp: "Captions and watermark appear in the preview and in every MP4.",
      brandName: "Channel name",
      captions: "Captions",
      captionsOn: "Show captions",
      preset: "Style",
      font: "Font",
      uploadFont: "Upload font",
      fontHelp: "TTF, OTF, WOFF or WOFF2, up to 4 MB. Stays on this device.",
      removeFont: (family) => `Remove ${family}`,
      size: "Size",
      words: "Words per caption",
      position: "Position",
      posUpper: "Upper",
      posMiddle: "Middle",
      posLower: "Lower",
      uppercase: "Upper case",
      textColour: "Text colour",
      accentColour: "Spoken word colour",
      watermark: "Watermark",
      wmOff: "Off",
      wmText: "Text",
      wmImage: "Logo",
      wmTextLabel: "Watermark text",
      wmTextPlaceholder: "Empty: your channel name",
      uploadLogo: "Upload logo",
      removeLogo: "Remove logo",
      logoHelp: "SVG, PNG, WebP or JPEG, up to 512 KB.",
      wmPosition: "Position",
      wmSize: "Size",
      wmOpacity: "Opacity",
      wmDisplay: "Show",
      wmAlways: "Always",
      wmEnd: "Last 3 s",
      wmStartEnd: "First and last 3 s",
      wmCaptionAware: "Fade behind captions",
      preview: "Preview",
      characters: "Main character",
      charactersHelp: "Plays every film's main role. Follow the latest version, or pin one per film in Setup.",
      houseCharacter: "House character",
      imported: "Imported",
      followLatest: "Follow latest",
      pinVersion: (v) => `Version ${v}`,
      noImported: "Import a humanoid model in Assets to add your own character.",
      voice: "Voice",
      voiceHelp:
        "Indonesian films speak with Ardi or Gadis: on your PC through `mstudio node`, or on this site through Gemini with your own key. English films use Kokoro on this device. Each character can have its own voice in the Studio.",
      narratorId: "Narrator, Indonesian",
      narratorEn: "Narrator, English",
      voiceKey: "Gemini key for Indonesian voices",
      voiceKeyHelp: "Free from Google AI Studio. Stays on this device; used only to make voices.",
      voiceKeySave: "Save key",
      voiceKeySaved: (key, shared) => (shared ? `Using your Gemini AI key · ${key}` : `Gemini voice key · ${key}`),
      voiceKeyNone: "No Gemini key: Indonesian lines need your PC or a key.",
      ai: "AI and keys",
      aiHelp: "Copy-paste works with any chat AI. An API key is optional, stays on this device, is never synced or committed, and is remembered only if you choose.",
      aiSaved: (provider, key) => `${provider} · ${key}`,
      aiNone: "No API key saved.",
      forgetKey: "Forget the key",
      keyForgotten: "Key removed from this device.",
      export: "Export",
      fps: "Frame rate",
      fpsHelp: "30 fps is smaller and faster; 60 fps is smoother.",
      quality: "Quality",
      qualityFinal: "Final (1080p)",
      qualityDraft: "Draft (540p)",
      storage: "Storage and sync",
      storageHelp: "Films live in this browser. Sync to your private GitHub repo or render on your PC from Continue on any device.",
      openSync: "Continue on any device",
      reset: "Restore recommended settings",
      resetDone: "Recommended settings restored.",
    },
  },
  id: {
    nav: { home: "Beranda", settings: "Pengaturan" },
    lengths: { test8s: "Tes 8 dtk", short15s: "15 dtk", standard: "30–45 dtk", full60s: "60 dtk" },
    presets: {
      "pop-pill": "Pil Pop",
      "bold-outline": "Garis Tebal",
      "clean-box": "Kotak Bersih",
      minimal: "Minimal",
      karaoke: "Karaoke",
      comic: "Komik",
    },
    positions: {
      tl: "Kiri atas",
      tc: "Tengah atas",
      tr: "Kanan atas",
      ml: "Kiri tengah",
      mc: "Tengah",
      mr: "Kanan tengah",
      bl: "Kiri bawah",
      bc: "Tengah bawah",
      br: "Kanan bawah",
    },
    home: {
      title: "Film kamu",
      lede: "Mulai film baru atau lanjutkan yang ada. Semua tersimpan di perangkat ini kecuali kamu menyalakan sinkron.",
      newFilm: "Film baru",
      import: "Buka file .mehan",
      search: "Cari film",
      tagFilter: "Tag",
      allTags: "Semua tag",
      empty: "Belum ada film. Mulai film pertamamu: cukup ide dan beberapa menit.",
      noMatch: "Tidak ada film yang cocok.",
      open: "Buka",
      continueLabel: "Lanjutkan",
      tagsLabel: "Tag",
      tagsPlaceholder: "mis. sains, seri 2",
      approved: "Disetujui",
      filmCount: (n) => `${n} film`,
      setupTitle: "Siapkan studiomu",
      setupLede: "Tiga hal membuat setiap film jadi milikmu. Pengaturan yang disarankan sudah siap dipakai.",
      setupBrand: "Brand Kit: nama, watermark, dan gaya caption",
      setupVoice: "Suara: Ardi (Indonesia, dibuat di PC-mu) · Kokoro (Inggris)",
      setupAi: "AI: salin-tempel jalan dengan AI chat apa pun; API key opsional",
      useRecommended: "Pakai yang disarankan",
      customize: "Atur di Pengaturan",
      setupDoneToast: "Studio disiapkan dengan pengaturan yang disarankan.",
    },
    settings: {
      title: "Pengaturan",
      lede: "Pengaturan yang disarankan sudah aktif. Ubah hanya yang kamu perlukan.",
      general: "Umum",
      language: "Bahasa",
      theme: "Tema",
      light: "Terang",
      dark: "Gelap",
      defaults: "Default film",
      defaultsHelp: "Setiap film baru mulai dengan ini; Setup bisa mengubahnya per film.",
      aspect: "Rasio",
      length: "Durasi",
      filmLanguage: "Bahasa film",
      followIdea: "Ikuti ide",
      look: "Gaya",
      brand: "Brand Kit",
      brandHelp: "Caption dan watermark muncul di pratinjau dan di setiap MP4.",
      brandName: "Nama channel",
      captions: "Caption",
      captionsOn: "Tampilkan caption",
      preset: "Gaya",
      font: "Font",
      uploadFont: "Unggah font",
      fontHelp: "TTF, OTF, WOFF, atau WOFF2, maks. 4 MB. Tetap di perangkat ini.",
      removeFont: (family) => `Hapus ${family}`,
      size: "Ukuran",
      words: "Kata per caption",
      position: "Posisi",
      posUpper: "Atas",
      posMiddle: "Tengah",
      posLower: "Bawah",
      uppercase: "Huruf kapital",
      textColour: "Warna teks",
      accentColour: "Warna kata yang diucapkan",
      watermark: "Watermark",
      wmOff: "Mati",
      wmText: "Teks",
      wmImage: "Logo",
      wmTextLabel: "Teks watermark",
      wmTextPlaceholder: "Kosong: nama channel-mu",
      uploadLogo: "Unggah logo",
      removeLogo: "Hapus logo",
      logoHelp: "SVG, PNG, WebP, atau JPEG, maks. 512 KB.",
      wmPosition: "Posisi",
      wmSize: "Ukuran",
      wmOpacity: "Opasitas",
      wmDisplay: "Tampilkan",
      wmAlways: "Selalu",
      wmEnd: "3 dtk terakhir",
      wmStartEnd: "3 dtk awal dan akhir",
      wmCaptionAware: "Memudar di balik caption",
      preview: "Pratinjau",
      characters: "Tokoh utama",
      charactersHelp: "Memerankan peran utama setiap film. Ikuti versi terbaru, atau kunci versinya per film di Setup.",
      houseCharacter: "Tokoh bawaan",
      imported: "Impor",
      followLatest: "Ikuti terbaru",
      pinVersion: (v) => `Versi ${v}`,
      noImported: "Impor model humanoid di Aset untuk menambah tokohmu sendiri.",
      voice: "Suara",
      voiceHelp:
        "Film Indonesia bersuara Ardi atau Gadis: di PC-mu lewat `mstudio node`, atau di situs ini lewat Gemini dengan key-mu sendiri. Film Inggris memakai Kokoro di perangkat ini. Tiap tokoh bisa punya suaranya sendiri di Studio.",
      narratorId: "Narator, Indonesia",
      narratorEn: "Narator, Inggris",
      voiceKey: "Key Gemini untuk suara Indonesia",
      voiceKeyHelp: "Gratis dari Google AI Studio. Tetap di perangkat ini; hanya dipakai untuk membuat suara.",
      voiceKeySave: "Simpan key",
      voiceKeySaved: (key, shared) => (shared ? `Memakai key AI Gemini-mu · ${key}` : `Key suara Gemini · ${key}`),
      voiceKeyNone: "Belum ada key Gemini: baris Indonesia butuh PC-mu atau key.",
      ai: "AI dan key",
      aiHelp: "Salin-tempel jalan dengan AI chat apa pun. API key opsional, tetap di perangkat ini, tidak pernah disinkron atau di-commit, dan hanya diingat jika kamu memilih.",
      aiSaved: (provider, key) => `${provider} · ${key}`,
      aiNone: "Belum ada API key tersimpan.",
      forgetKey: "Lupakan key",
      keyForgotten: "Key dihapus dari perangkat ini.",
      export: "Ekspor",
      fps: "Frame rate",
      fpsHelp: "30 fps lebih kecil dan cepat; 60 fps lebih halus.",
      quality: "Kualitas",
      qualityFinal: "Final (1080p)",
      qualityDraft: "Draf (540p)",
      storage: "Penyimpanan dan sinkron",
      storageHelp: "Film tersimpan di browser ini. Sinkron ke repo GitHub privatmu atau render di PC lewat Lanjutkan di perangkat mana pun.",
      openSync: "Lanjutkan di perangkat mana pun",
      reset: "Pulihkan pengaturan yang disarankan",
      resetDone: "Pengaturan yang disarankan dipulihkan.",
    },
  },
};
