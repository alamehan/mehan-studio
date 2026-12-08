import type { ObjectActionMotion, ObjectIdleMotion } from "@mehan-studio/schema";

export type CharacterMotionCategory = "locomotion" | "daily" | "dialogue" | "emotion";

export interface CharacterMotionPreset {
  id: string;
  category: CharacterMotionCategory;
  titleEn: string;
  titleId: string;
  worksSeated: boolean;
  defaultSfxId?: string;
  aliases: readonly string[];
}

export interface CharacterMotionCategoryMeta {
  id: CharacterMotionCategory;
  titleEn: string;
  titleId: string;
}

export const CHARACTER_MOTION_CATEGORIES: readonly CharacterMotionCategoryMeta[] = [
  {
    id: "locomotion",
    titleEn: "Locomotion & Stance",
    titleId: "Langkah & Postur",
  },
  {
    id: "daily",
    titleEn: "Daily Life & Props",
    titleId: "Aktivitas & Interaksi Benda",
  },
  {
    id: "dialogue",
    titleEn: "Dialogue & Presenting",
    titleId: "Dialog & Presentasi",
  },
  {
    id: "emotion",
    titleEn: "Emotion & Reaction",
    titleId: "Emosi & Reaksi",
  },
] as const;

/**
 * 64 Commercial-Cleanroom Procedural Character Motion Presets (`0` external binaries, `0` Mixamo/AccuRIG).
 * Supports both Stylized 3D Stickman (`rigStyle: "stickman"`) and Costumed Mannequin (`rigStyle: "mannequin"`),
 * with Seated Upper-Body Layering (`worksSeated: true`) and Stateless `0.22s` Smoothstep Crossfade.
 */
export const CHARACTER_MOTION_PRESETS: readonly CharacterMotionPreset[] = [
  // =========================================================================
  // 1. LOCOMOTION & STANCE (14 Presets)
  // =========================================================================
  {
    id: "idle",
    category: "locomotion",
    titleEn: "Natural Contrapposto Idle",
    titleId: "Diam Rileks Alami",
    worksSeated: true,
    aliases: ["stand", "standing", "wait", "waiting", "rest", "diam", "berdiri", "menunggu"],
  },
  {
    id: "idle_relaxed",
    category: "locomotion",
    titleEn: "Relaxed Hip-Lean Idle",
    titleId: "Berdiri Santai Tumpu Pinggul",
    worksSeated: true,
    aliases: ["casual_stand", "chill", "lean", "santai", "rileks"],
  },
  {
    id: "idle_attentive",
    category: "locomotion",
    titleEn: "Alert Attentive Stance",
    titleId: "Sikap Siap Memperhatikan",
    worksSeated: true,
    aliases: ["ready", "alert", "attention", "focus", "siap", "fokus", "waspada"],
  },
  {
    id: "idle_arms_crossed",
    category: "locomotion",
    titleEn: "Folded Arms Stance",
    titleId: "Lipat Tangan di Dada",
    worksSeated: true,
    aliases: ["arms_crossed", "cross_arms", "fold_arms", "skeptical", "lipat_tangan", "bersedekap"],
  },
  {
    id: "walk",
    category: "locomotion",
    titleEn: "Brisk Natural Walk",
    titleId: "Berjalan Natural",
    worksSeated: false,
    defaultSfxId: "footstep-wood",
    aliases: ["walking", "step", "move", "jalan", "berjalan", "melangkah"],
  },
  {
    id: "walk_casual",
    category: "locomotion",
    titleEn: "Casual Stroll",
    titleId: "Jalan Santai",
    worksSeated: false,
    defaultSfxId: "footstep-wood",
    aliases: ["stroll", "wander", "jalan_santai", "keliling"],
  },
  {
    id: "walk_confident",
    category: "locomotion",
    titleEn: "Confident Stride",
    titleId: "Langkah Mantap Percaya Diri",
    worksSeated: false,
    defaultSfxId: "footstep-wood",
    aliases: ["march", "stride", "proud_walk", "langkah_mantap", "gagah"],
  },
  {
    id: "walk_sneak",
    category: "locomotion",
    titleEn: "Cautious Tiptoe Sneak",
    titleId: "Mengendap Hati-Hati",
    worksSeated: false,
    aliases: ["sneak", "sneaking", "tiptoe", "creep", "stealth", "mengendap", "jingjit"],
  },
  {
    id: "walk_hurry",
    category: "locomotion",
    titleEn: "Brisk Hurried Walk",
    titleId: "Jalan Cepat Terburu-buru",
    worksSeated: false,
    defaultSfxId: "footstep-wood",
    aliases: ["hurry", "rush", "brisk", "fast_walk", "buru_buru", "tergesa"],
  },
  {
    id: "run_jog",
    category: "locomotion",
    titleEn: "Light Athletic Jog",
    titleId: "Lari Kecil Jogging",
    worksSeated: false,
    defaultSfxId: "footstep-wood",
    aliases: ["jog", "jogging", "run", "running", "lari", "berlari", "joging"],
  },
  {
    id: "run_sprint",
    category: "locomotion",
    titleEn: "Full Forward Sprint",
    titleId: "Lari Cepat Sprint",
    worksSeated: false,
    defaultSfxId: "whoosh",
    aliases: ["sprint", "dash", "chase", "escape", "flee", "kejar", "kabur", "lari_cepat"],
  },
  {
    id: "jump_hop",
    category: "locomotion",
    titleEn: "Excited Hop Jump",
    titleId: "Lompat Kecil Antusias",
    worksSeated: false,
    defaultSfxId: "impact",
    aliases: ["jump", "jumping", "hop", "leap", "bounce", "lompat", "melompat", "loncat"],
  },
  {
    id: "dramatic_turn",
    category: "locomotion",
    titleEn: "Dramatic Pivot Turn",
    titleId: "Berbalik Dramatis",
    worksSeated: true,
    defaultSfxId: "whoosh",
    aliases: ["turn", "pivot", "look_back", "spin", "berbalik", "menoleh"],
  },
  {
    id: "step_back",
    category: "locomotion",
    titleEn: "Cautious Step Back",
    titleId: "Mundur Selangkah Waspada",
    worksSeated: false,
    aliases: ["back_up", "retreat", "recoil_step", "dodge", "mundur", "menghindar"],
  },

  // =========================================================================
  // 2. DAILY LIFE & PROP INTERACTION (18 Presets)
  // =========================================================================
  {
    id: "sit",
    category: "daily",
    titleEn: "Seated Upright Rest",
    titleId: "Duduk Rileks Tegak",
    worksSeated: true,
    aliases: ["seated", "sit_down", "sitting", "duduk"],
  },
  {
    id: "sit_relax",
    category: "daily",
    titleEn: "Seated Lean-Back Lounge",
    titleId: "Duduk Bersandar Santai",
    worksSeated: true,
    aliases: ["lounge", "sit_chill", "lean_back", "sofa_sit", "bersandar", "duduk_santai"],
  },
  {
    id: "sit_work",
    category: "daily",
    titleEn: "Seated Desk Typing",
    titleId: "Duduk Mengetik & Kerja",
    worksSeated: true,
    defaultSfxId: "tick",
    aliases: [
      "sit_typing",
      "type",
      "typing",
      "keyboard",
      "coding",
      "laptop_work",
      "work",
      "working",
      "ketik",
      "mengetik",
      "kerja",
      "bekerja",
      "ngoding",
    ],
  },
  {
    id: "write_notes",
    category: "daily",
    titleEn: "Writing Notes & Sketching",
    titleId: "Menulis Catatan & Sketsa",
    worksSeated: true,
    defaultSfxId: "tick",
    aliases: ["write", "writing", "sketch", "draw", "drawing", "journal", "tulis", "menulis", "mencatat"],
  },
  {
    id: "read_book",
    category: "daily",
    titleEn: "Reading Open Book",
    titleId: "Membaca Buku",
    worksSeated: true,
    aliases: ["read", "reading", "study", "studying", "book", "baca", "membaca", "belajar"],
  },
  {
    id: "phone_scroll",
    category: "daily",
    titleEn: "Checking & Scrolling Phone",
    titleId: "Melihat & Geser Layar HP",
    worksSeated: true,
    defaultSfxId: "tick",
    aliases: ["phone", "scroll", "scrolling", "texting", "smartphone", "chatting", "lihat_hp", "main_hp"],
  },
  {
    id: "phone_call",
    category: "daily",
    titleEn: "Talking on Phone at Ear",
    titleId: "Menelepon di Telinga",
    worksSeated: true,
    aliases: ["call", "calling", "telephone", "telepon", "menelepon", "halo_telepon"],
  },
  {
    id: "drink_sip",
    category: "daily",
    titleEn: "Sipping Mug or Cup",
    titleId: "Menyeruput Kopi / Minum",
    worksSeated: true,
    aliases: ["drink", "drinking", "sip", "coffee", "tea", "mug", "minum", "ngopi", "menyeruput"],
  },
  {
    id: "eat_bite",
    category: "daily",
    titleEn: "Taking a Bite of Food",
    titleId: "Makan & Mengunyah",
    worksSeated: true,
    aliases: ["eat", "eating", "bite", "chew", "lunch", "dinner", "breakfast", "makan", "sarapan"],
  },
  {
    id: "cook_stir",
    category: "daily",
    titleEn: "Stirring Pan or Pot",
    titleId: "Memasak & Mengaduk",
    worksSeated: true,
    aliases: ["cook", "cooking", "stir", "stirring", "mix", "chef", "masak", "memasak", "mengaduk"],
  },
  {
    id: "hold_inspect",
    category: "daily",
    titleEn: "Holding & Inspecting Object",
    titleId: "Memegang & Mengamati Benda",
    worksSeated: true,
    aliases: ["inspect", "examine", "hold", "look_object", "observe", "amati", "mengamati", "periksa"],
  },
  {
    id: "carry",
    category: "daily",
    titleEn: "Carrying Box with Both Hands",
    titleId: "Membawa Barang Dua Tangan",
    worksSeated: false,
    aliases: ["carrying", "lift", "haul", "box_carry", "bawa", "membawa", "angkat"],
  },
  {
    id: "pick_up",
    category: "daily",
    titleEn: "Reaching Down to Pick Up",
    titleId: "Membungkuk Mengambil Barang",
    worksSeated: true,
    aliases: ["pickup", "grab", "take", "collect", "ambil", "mengambil", "memungut"],
  },
  {
    id: "place_down",
    category: "daily",
    titleEn: "Placing Object onto Surface",
    titleId: "Meletakkan Barang di Meja",
    worksSeated: true,
    defaultSfxId: "tick",
    aliases: ["put_down", "set_down", "drop_off", "place", "taruh", "letakkan", "meletakkan"],
  },
  {
    id: "open_pull",
    category: "daily",
    titleEn: "Pulling Door or Drawer Open",
    titleId: "Membuka Pintu atau Laci",
    worksSeated: true,
    defaultSfxId: "tick",
    aliases: ["open", "opening", "pull", "unlock", "drawer", "door", "buka", "membuka", "tarik"],
  },
  {
    id: "push_press",
    category: "daily",
    titleEn: "Pressing Button or Pushing",
    titleId: "Menekan Tombol / Mendorong",
    worksSeated: true,
    defaultSfxId: "tick",
    aliases: ["press", "push", "button", "click", "tap", "switch", "tekan", "pencet", "dorong"],
  },
  {
    id: "play_guitar",
    category: "daily",
    titleEn: "Strumming Acoustic Guitar",
    titleId: "Memetik Gitar Akustik",
    worksSeated: true,
    aliases: ["guitar", "strum", "music_play", "instrument", "gitar", "bermain_gitar"],
  },
  {
    id: "stretch_wake",
    category: "daily",
    titleEn: "Morning Overhead Stretch",
    titleId: "Peregangan Bangun Pagi",
    worksSeated: true,
    aliases: ["stretch", "stretching", "wake", "wake_up", "morning", "bangun", "peregangan", "ngulet"],
  },

  // =========================================================================
  // 3. DIALOGUE, TEACHING & PRESENTING (14 Presets)
  // =========================================================================
  {
    id: "explain",
    category: "dialogue",
    titleEn: "Two-Hand Open Explanation",
    titleId: "Menjelaskan Dua Tangan Terbuka",
    worksSeated: true,
    aliases: ["talk", "talking", "speak", "speaking", "narrate", "tell", "jelaskan", "menjelaskan", "bicara"],
  },
  {
    id: "explain_calm",
    category: "dialogue",
    titleEn: "Calm Measured Gesture",
    titleId: "Menjelaskan Tenang Terukur",
    worksSeated: true,
    aliases: ["calm_talk", "gentle_explain", "soft_speak", "tenang", "bicara_tenang"],
  },
  {
    id: "explain_excited",
    category: "dialogue",
    titleEn: "Passionate Animated Pitch",
    titleId: "Menjelaskan Penuh Semangat",
    worksSeated: true,
    aliases: ["pitch", "enthusiastic", "passionate", "energetic_talk", "antusias", "semangat_bicara"],
  },
  {
    id: "point_camera",
    category: "dialogue",
    titleEn: "Pointing Forward at Viewer",
    titleId: "Menunjuk ke Arah Penonton",
    worksSeated: true,
    aliases: ["point_viewer", "hey_you", "direct_point", "hook", "tunjuk_kamera", "tunjuk_penonton"],
  },
  {
    id: "point_prop",
    category: "dialogue",
    titleEn: "Pointing Sideways at Object",
    titleId: "Menunjuk ke Benda / Papan",
    worksSeated: true,
    aliases: ["point", "pointing", "show", "indicate", "refer", "tunjuk", "menunjuk", "perlihatkan"],
  },
  {
    id: "point_up_idea",
    category: "dialogue",
    titleEn: "Eureka Finger Raised Up",
    titleId: "Menunjuk Atas (Punya Ide!)",
    worksSeated: true,
    defaultSfxId: "shimmer",
    aliases: ["idea", "eureka", "aha", "insight", "tip", "point_up", "ide", "aha_ide", "solusi"],
  },
  {
    id: "present_board",
    category: "dialogue",
    titleEn: "Whiteboard Teaching Sweep",
    titleId: "Mengajar di Depan Papan",
    worksSeated: true,
    aliases: ["present", "presenting", "teach", "teaching", "lecture", "chart", "mengajar", "presentasi"],
  },
  {
    id: "count_list",
    category: "dialogue",
    titleEn: "Counting Points on Fingers",
    titleId: "Menghitung Poin di Jari",
    worksSeated: true,
    aliases: ["count", "counting", "list", "enumerate", "steps", "hitung", "menghitung", "daftar"],
  },
  {
    id: "compare_weigh",
    category: "dialogue",
    titleEn: "Weighing Two Options",
    titleId: "Menimbang Dua Pilihan",
    worksSeated: true,
    aliases: ["compare", "weigh", "balance", "versus", "options", "bandingkan", "menimbang"],
  },
  {
    id: "welcome_open",
    category: "dialogue",
    titleEn: "Warm Open-Arms Welcome",
    titleId: "Menyambut Tangan Terbuka",
    worksSeated: true,
    aliases: ["welcome", "invite", "introduce", "open_arms", "greet", "sambut", "menyambut", "selamat_datang"],
  },
  {
    id: "wave",
    category: "dialogue",
    titleEn: "Friendly Hand Wave",
    titleId: "Melambaikan Tangan Sapa",
    worksSeated: true,
    aliases: ["waving", "hello", "hi", "bye", "goodbye", "lambai", "melambai", "halo", "dadah"],
  },
  {
    id: "nod",
    category: "dialogue",
    titleEn: "Affirmative Agreement Nod",
    titleId: "Mengangguk Setuju",
    worksSeated: true,
    aliases: ["nodding", "agree", "yes", "confirm", "affirm", "angguk", "mengangguk", "setuju"],
  },
  {
    id: "head_shake_no",
    category: "dialogue",
    titleEn: "Polite Head Shake No",
    titleId: "Menggeleng Tidak Setuju",
    worksSeated: true,
    aliases: ["shake_head", "disagree", "no", "deny", "refuse", "geleng", "menggeleng", "tolak"],
  },
  {
    id: "listen_tilt",
    category: "dialogue",
    titleEn: "Curious Listening Head Tilt",
    titleId: "Mendengarkan Penuh Perhatian",
    worksSeated: true,
    aliases: ["listen", "listening", "curious", "hear", "attentive_listen", "dengar", "mendengarkan", "penasaran"],
  },

  // =========================================================================
  // 4. EMOTION, ACTING & REACTION (18 Presets)
  // =========================================================================
  {
    id: "think",
    category: "emotion",
    titleEn: "Chin-Rest Deep Thinking",
    titleId: "Berpikir Tangan di Dagu",
    worksSeated: true,
    aliases: ["thinking", "ponder", "wonder", "hmm", "consider", "pikir", "berpikir", "merenung"],
  },
  {
    id: "confused_scratch",
    category: "emotion",
    titleEn: "Puzzled Head Scratch",
    titleId: "Bingung Garuk Kepala",
    worksSeated: true,
    aliases: ["confused", "puzzled", "scratch_head", "doubt", "unsure", "bingung", "heran", "garuk_kepala"],
  },
  {
    id: "shrug",
    category: "emotion",
    titleEn: "Palms-Up Shrug",
    titleId: "Mengangkat Bahu Entahlah",
    worksSeated: true,
    aliases: ["shrugging", "dunno", "idk", "maybe", "entah", "angkat_bahu"],
  },
  {
    id: "react_shock",
    category: "emotion",
    titleEn: "Startled Double-Hand Recoil",
    titleId: "Terkejut & Tersentak",
    worksSeated: true,
    defaultSfxId: "whoosh",
    aliases: ["shock", "shocked", "surprise", "surprised", "gasp", "startled", "kaget", "terkejut"],
  },
  {
    id: "anxious_glance",
    category: "emotion",
    titleEn: "Nervous Side-to-Side Glance",
    titleId: "Gugup Melirik Kanan-Kiri",
    worksSeated: true,
    aliases: ["anxious", "nervous", "worry", "worried", "glance", "panik", "gugup", "cemas", "gelisah"],
  },
  {
    id: "celebrate",
    category: "emotion",
    titleEn: "Two-Arm Victory Cheer",
    titleId: "Merayakan Kemenangan!",
    worksSeated: true,
    defaultSfxId: "shimmer",
    aliases: ["cheer", "victory", "hurray", "yay", "win", "happy", "party", "rayakan", "menang", "hore", "senang"],
  },
  {
    id: "clap_applaud",
    category: "emotion",
    titleEn: "Enthusiastic Clapping",
    titleId: "Tepuk Tangan Apresiasi",
    worksSeated: true,
    defaultSfxId: "tick",
    aliases: ["clap", "clapping", "applaud", "applause", "bravo", "tepuk_tangan", "apresiasi"],
  },
  {
    id: "fist_pump",
    category: "emotion",
    titleEn: "Determined Yes Fist-Pump",
    titleId: "Kepal Tangan Semangat!",
    worksSeated: true,
    aliases: ["success", "yes_fist", "determined", "pumped", "go", "semangat", "berhasil", "mantap"],
  },
  {
    id: "thumbs_up",
    category: "emotion",
    titleEn: "Crisp Approval Thumbs-Up",
    titleId: "Acungan Jempol Mantap",
    worksSeated: true,
    aliases: ["approve", "good", "great", "ok", "okay", "like", "jempol", "bagus", "oke"],
  },
  {
    id: "laugh_chuckle",
    category: "emotion",
    titleEn: "Warm Shoulder-Shake Laugh",
    titleId: "Tertawa Senang",
    worksSeated: true,
    aliases: ["laugh", "laughing", "chuckle", "giggle", "haha", "funny", "tertawa", "ketawa", "lucu"],
  },
  {
    id: "sigh_relief",
    category: "emotion",
    titleEn: "Chest-Drop Relief Sigh",
    titleId: "Menghela Napas Lega",
    worksSeated: true,
    aliases: ["sigh", "relief", "phew", "exhale", "relax_sigh", "lega", "hela_napas", "syukurlah"],
  },
  {
    id: "facepalm",
    category: "emotion",
    titleEn: "Exasperated Facepalm",
    titleId: "Tepuk Jidat Aduh",
    worksSeated: true,
    aliases: ["oops", "mistake", "regret", "doh", "fail", "tepuk_jidat", "aduh", "astaga"],
  },
  {
    id: "sad_slump",
    category: "emotion",
    titleEn: "Disappointed Head-Down Slump",
    titleId: "Sedih Tertunduk Lesu",
    worksSeated: true,
    aliases: ["sad", "disappointed", "down", "cry", "grief", "tired", "sedih", "kecewa", "lesu", "lelah"],
  },
  {
    id: "angry_protest",
    category: "emotion",
    titleEn: "Frustrated Emphatic Protest",
    titleId: "Kesal & Protes Tegas",
    worksSeated: true,
    aliases: ["angry", "mad", "frustrated", "protest", "argue", "upset", "marah", "kesal", "protes"],
  },
  {
    id: "scared_cower",
    category: "emotion",
    titleEn: "Protective Cowering Shield",
    titleId: "Takut Berlindung",
    worksSeated: true,
    aliases: ["scared", "afraid", "fear", "cower", "terrified", "takut", "ketakutan", "ngeri"],
  },
  {
    id: "sleepy_yawn",
    category: "emotion",
    titleEn: "Drowsy Hand-Over-Mouth Yawn",
    titleId: "Mengantuk & Menguap",
    worksSeated: true,
    aliases: ["sleepy", "yawn", "yawning", "drowsy", "exhausted", "ngantuk", "mengantuk", "menguap"],
  },
  {
    id: "bow_thank",
    category: "emotion",
    titleEn: "Respectful Gratitude Bow",
    titleId: "Membungkuk Terima Kasih",
    worksSeated: true,
    aliases: ["bow", "thank", "thanks", "gratitude", "respect", "terima_kasih", "membungkuk", "hormat_bungkuk"],
  },
  {
    id: "salute_ready",
    category: "emotion",
    titleEn: "Crisp Forehead Salute",
    titleId: "Hormat Siap Laksanakan",
    worksSeated: true,
    aliases: ["salute", "captain", "duty", "sir", "hormat", "siap_laksanakan"],
  },
] as const;

export interface ObjectIdleMotionDescriptor {
  id: ObjectIdleMotion;
  titleEn: string;
  titleId: string;
  descriptionEn: string;
  descriptionId: string;
}

export const OBJECT_IDLE_MOTIONS: readonly ObjectIdleMotionDescriptor[] = [
  {
    id: "none",
    titleEn: "Static Rest",
    titleId: "Diam Statis",
    descriptionEn: "Grounded resting placement with zero ambient offset.",
    descriptionId: "Posisi diam di permukaan tanpa gerakan tambahan.",
  },
  {
    id: "float_hover",
    titleEn: "Zero-G Float Hover",
    titleId: "Melayang Halus",
    descriptionEn: "Smooth vertical hover wave with subtle pitch drift.",
    descriptionId: "Melayang naik-turun halus untuk ikon/artefak penting.",
  },
  {
    id: "gentle_bob",
    titleEn: "Buoyant Water Bob",
    titleId: "Mengapung Mengayun",
    descriptionEn: "Natural water/air buoyancy bob and roll tilt.",
    descriptionId: "Ayunan mengapung natural seperti perahu atau balon.",
  },
  {
    id: "spin_turntable",
    titleEn: "Showcase Turntable Spin",
    titleId: "Putar Etalase 360°",
    descriptionEn: "Continuous smooth 360-degree showcase rotation.",
    descriptionId: "Putaran 360 derajat konstan untuk memamerkan produk/objek.",
  },
  {
    id: "pendulum_sway",
    titleEn: "Pendulum Wind Sway",
    titleId: "Ayunan Bandul / Angin",
    descriptionEn: "Gentle harmonic sway around base pivot.",
    descriptionId: "Ayunan harmonis lembut seperti tertiup angin.",
  },
  {
    id: "breathe_pulse",
    titleEn: "Living Scale Pulse",
    titleId: "Denyut Skala Halus",
    descriptionEn: "Subtle rhythmic breathing scale emphasis.",
    descriptionId: "Denyut skala lembut untuk menarik perhatian penonton.",
  },
] as const;

export interface ObjectActionMotionDescriptor {
  id: ObjectActionMotion;
  titleEn: string;
  titleId: string;
  defaultDurationSec: number;
  defaultSfxId: string;
  aliases: readonly string[];
}

export const OBJECT_ACTION_MOTIONS: readonly ObjectActionMotionDescriptor[] = [
  {
    id: "pop_in",
    titleEn: "Elastic Pop-In",
    titleId: "Muncul Pop Elastis",
    defaultDurationSec: 0.52,
    defaultSfxId: "whoosh",
    aliases: ["appear", "spawn", "pop", "muncul"],
  },
  {
    id: "drop_bounce",
    titleEn: "Gravity Drop & Bounce",
    titleId: "Jatuh Memantul",
    defaultDurationSec: 0.68,
    defaultSfxId: "impact",
    aliases: ["drop", "fall", "land", "bounce", "jatuh", "mendarat"],
  },
  {
    id: "slide_in",
    titleEn: "Smooth Lateral Slide-In",
    titleId: "Geser Masuk Halus",
    defaultDurationSec: 0.58,
    defaultSfxId: "whoosh",
    aliases: ["slide", "enter", "glide", "geser"],
  },
  {
    id: "wobble_alert",
    titleEn: "Attention Jelly Wobble",
    titleId: "Goyang Peringatan",
    defaultDurationSec: 0.62,
    defaultSfxId: "tick",
    aliases: ["wobble", "ring", "vibrate", "buzz", "alert", "getar", "dering"],
  },
  {
    id: "shake_impact",
    titleEn: "Heavy Impact Shake",
    titleId: "Guncangan Benturan",
    defaultDurationSec: 0.48,
    defaultSfxId: "impact",
    aliases: ["shake", "tremble", "hit", "quake", "guncang", "getaran"],
  },
  {
    id: "tilt_reveal",
    titleEn: "Hero Tilt & Present",
    titleId: "Miring Pamer Objek",
    defaultDurationSec: 0.72,
    defaultSfxId: "shimmer",
    aliases: ["tilt", "reveal", "present", "showcase", "pamer"],
  },
  {
    id: "hop_attention",
    titleEn: "Double Attention Hop",
    titleId: "Loncat Kecil Perhatian",
    defaultDurationSec: 0.64,
    defaultSfxId: "tick",
    aliases: ["hop", "jump", "ping", "loncat"],
  },
  {
    id: "spin_once",
    titleEn: "360° Flourish Spin",
    titleId: "Putar Cepat 360°",
    defaultDurationSec: 0.75,
    defaultSfxId: "whoosh",
    aliases: ["spin", "rotate", "twirl", "putar"],
  },
  {
    id: "tip_over",
    titleEn: "Knock & Tip Over",
    titleId: "Terguling Jatuh",
    defaultDurationSec: 0.65,
    defaultSfxId: "impact",
    aliases: ["tip", "knock", "spill", "topple", "tumpah", "roboh", "terguling"],
  },
  {
    id: "rise_up",
    titleEn: "Levitate & Rise Up",
    titleId: "Terangkat Naik",
    defaultDurationSec: 0.85,
    defaultSfxId: "riser",
    aliases: ["rise", "launch", "ascend", "lift_off", "naik", "meluncur", "terbang"],
  },
] as const;

const PRESET_BY_ID = new Map<string, CharacterMotionPreset>(
  CHARACTER_MOTION_PRESETS.map((p) => [p.id, p]),
);

const ALIAS_TO_CLIP_ID = new Map<string, string>();
for (const preset of CHARACTER_MOTION_PRESETS) {
  ALIAS_TO_CLIP_ID.set(preset.id, preset.id);
  for (const alias of preset.aliases) {
    ALIAS_TO_CLIP_ID.set(alias.toLowerCase(), preset.id);
  }
}

export function findCharacterMotionPreset(clipId: string): CharacterMotionPreset | undefined {
  return PRESET_BY_ID.get(clipId);
}

/**
 * Deterministically maps any canonical clip ID, natural-language verb, or AI synonym
 * (in English or Bahasa Indonesia) to one of the 64 canonical `CHARACTER_MOTION_PRESETS` IDs.
 */
export function resolveCharacterMotionClipId(
  rawClipOrVerb: string,
  options?: { isSeated?: boolean },
): string {
  const cleaned = rawClipOrVerb
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!cleaned) {
    return options?.isSeated ? "sit" : "idle";
  }

  const direct = ALIAS_TO_CLIP_ID.get(cleaned);
  if (direct) {
    if (options?.isSeated) {
      const meta = PRESET_BY_ID.get(direct);
      if (meta && !meta.worksSeated) return "sit";
    }
    return direct;
  }

  const tokens = cleaned.split("_").filter((t) => t.length >= 2);
  for (const tok of tokens) {
    const matched = ALIAS_TO_CLIP_ID.get(tok);
    if (matched) {
      if (options?.isSeated) {
        const meta = PRESET_BY_ID.get(matched);
        if (meta && !meta.worksSeated) return "sit";
      }
      return matched;
    }
  }

  for (const preset of CHARACTER_MOTION_PRESETS) {
    if (options?.isSeated && !preset.worksSeated) continue;
    if (
      cleaned.includes(preset.id) ||
      preset.id.includes(cleaned) ||
      preset.aliases.some((a) => cleaned.includes(a) || (cleaned.length >= 4 && a.includes(cleaned)))
    ) {
      return preset.id;
    }
  }

  return options?.isSeated ? "sit" : "explain";
}

const OBJECT_ACTION_BY_ALIAS = new Map<string, ObjectActionMotion>();
for (const desc of OBJECT_ACTION_MOTIONS) {
  OBJECT_ACTION_BY_ALIAS.set(desc.id, desc.id);
  for (const alias of desc.aliases) {
    OBJECT_ACTION_BY_ALIAS.set(alias.toLowerCase(), desc.id);
  }
}

export function resolveObjectActionMotion(raw: string): ObjectActionMotion | undefined {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return undefined;
  const direct = OBJECT_ACTION_BY_ALIAS.get(cleaned);
  if (direct) return direct;
  for (const tok of cleaned.split("_")) {
    const hit = OBJECT_ACTION_BY_ALIAS.get(tok);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * Ultra-compact (`< 160` tokens) prompt reference listing all 64 character motion IDs
 * and 16 universal object motion formulas for BYOAI & Agent prompts.
 */
export function formatCompactMotionPromptIndex(): string {
  const byCat = (cat: CharacterMotionCategory) =>
    CHARACTER_MOTION_PRESETS.filter((p) => p.category === cat)
      .map((p) => p.id)
      .join("|");

  const idleIds = OBJECT_IDLE_MOTIONS.map((m) => m.id).join("|");
  const actionIds = OBJECT_ACTION_MOTIONS.map((m) => m.id).join("|");

  return [
    `CHARACTER_CLIPS(64):`,
    `- locomotion: ${byCat("locomotion")}`,
    `- daily: ${byCat("daily")}`,
    `- dialogue: ${byCat("dialogue")}`,
    `- emotion: ${byCat("emotion")}`,
    `PROP_IDLE_MOTIONS(6): ${idleIds}`,
    `PROP_ACTION_MOTIONS(10): ${actionIds}`,
  ].join("\n");
}
