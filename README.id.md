<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme-header-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme-header-light.svg" />
    <img alt="Mehan Studio" src="./assets/readme-header-light.svg" width="100%" />
  </picture>

  <p>
    <a href="./README.md">← English</a> · <strong>Bahasa Indonesia</strong>
    &nbsp;&nbsp;·&nbsp;&nbsp;
    <a href="./docs/MASTER-CHARTER.md"><strong>✨ Pelajari Master Charter</strong></a> ·
    <a href="./LICENSE">Lisensi Komersial Single-Seat</a>
  </p>
</div>

> ✨ Studio film pendek 3D & simulasi fisika lokal untuk agen AI dengan gaya visual fleksibel & audio gratis — crafted by @alamehan
>
> `threejs` `3d-animation` `short-video` `webcodecs` `jolt-physics` `ai-agents` `antigravity`

## Kenapa Mehan Studio Dibuat

Membuat video animasi 3D pendek yang berkarakter biasanya memaksa kreator memilih dua jalan yang sama-sama melelahkan: menghabiskan berhari-hari mengatur timeline 3D secara manual, atau menyambung banyak layanan AI berbayar yang menguras kuota coding sekaligus menuntut langganan bulanan tambahan untuk suara narator, musik latar, dan render cloud. Di sisi lain, alat video berbasis kode generasi awal menyuruh AI menulis ratusan baris matematika 3D mentah untuk setiap adegan—sehingga menggeser sudut kamera sedikit saja bisa merusak keseluruhan panggung.

**Mehan Studio** mengubah asisten AI coding yang sudah kamu miliki menjadi studio film 3D lokal yang tenang dan sepenuhnya berjalan di perangkatmu sendiri. Sembilan puluh persen adegan ditulis secara deklaratif dan ringkas—siapa berdiri di mana, bagaimana kamera membingkai momen, serta kata ucapan mana yang memicu perpindahan gambar—sementara efek 3D khusus dan simulasi fisika tersambung rapi tanpa membebani konteks AI. Kamu bebas mengganti seluruh gaya visual 3D film hanya dalam satu klik, menggeser orbit kamera langsung dengan mouse tanpa takut tertimpa revisi AI berikutnya, atau menempel balasan dari chat AI web gratis kapan pun ingin menghemat kuota.

## Jelajahi Sekarang

| Apa yang ingin kamu lakukan | Tujuan |
| :--- | :--- |
| Memahami visi produk, perbandingan pasar, dan peran di federasi `@alamehan` | [Master Product & Architecture Charter →](./docs/MASTER-CHARTER.md) |
| Meninjau arsitektur teknis per fase, skema data, dan matriks pengaman *edge-case* | [Execution Blueprint & Risk Audit →](./docs/EXECUTION-BLUEPRINT.md) |
| Melihat film contoh Gold Master ~1 menit 6 adegan bersuara (`16:9` Sinema Sand3D + Stickman) | [Perjalanan Danau Senja (`lakeside-to-horizon`) →](./templates/starter-workspace/episodes/lakeside-to-horizon/script.md) |
| Memeriksa hak komersial hasil karya video serta daftar lisensi komponen pihak ketiga | [Lisensi](./LICENSE) · [Third-Party Notices](./THIRD_PARTY_NOTICES.md) |

## Keunggulan Utama

- **Studio 2-Ruang Kerja yang Tenang (`Ringkas di Permukaan, Lengkap Saat Dibutuhkan`):** Dibangun di atas **Mehan Design System** (`v1.1` Tactile Depth) dengan hanya dua ruang kerja utama—**`Studio`** (panggung 3D utama yang lega, baris adegan, timeline, dan satu panel kontekstual kanan `Cerita | Panggung | Suara` yang otomatis membuka kontrol objek/engsel saat diklik serta menyimpan pengaturan teknis di dalam laci `<Collapsible>`) dan **`Pustaka Aset`** (penjelajah terpadu berhalaman untuk properti bawaan, aset simpanan, dan seluruh 12 domain Sand3D).
- **Cerita Multi-Adegan & Sinema Objek Tanpa Karakter (15 Detik hingga Beberapa Menit):** Rangkai cerita karakter lintas lokasi (`scenes[]` lengkap dengan Stickman 3D proporsional, pose duduk `socket: "seat"`, langkah jalan `walkTo`, dan transisi `cut` / `whip_pan` / `crossfade` / `flash_cut`) maupun film sinema alam/produk murni tanpa karakter (`cast: []`) dengan arah hadap objek universal `frontYawOffsetDeg`, bayangan kontak tanah, dan komposisi kamera *Rule-of-Thirds*.
- **Vault Offline Berdaulat 12-Domain `sand3d-vault`, Pabrik Aset & Gerak `v5.0` (`mehan-rig/v1` + `mehan.motion-library/v1`) & AI Prompt Kit Bawaan:** Hadir dengan properti `.glb` bawaan (`<2,5 MB`, tanpa internet) ditambah **`custom-library/sand3d-vault/`** lokal dalam **12 folder domain semantik** (`01-articulated` .. `12-cad-mechanical`, arsip DNA kolom O(1) `dna-programs/*.s3ddna` + `dna-catalog.s3dcat`, tembolok Dual-LOD `.s3dpack`, indeks Brotli `vault-index.s3didx`, dan kompilasi *vertex-color* spasial offline dengan `0` panggilan jaringan runtime). Seluruh aset mendukung **animasi 3-level + klip gerak JSON lintas-aset** (`mehan.motion-library/v1` dengan `33` klip bawaan, pustaka `motion-bank/` kustom, *retargeting* `64` preset gerak karakter ke karakter JSON `mehan-rig/v1`, *patch* bedah `mehan.foundry-patch/v1`, tangkapan `4-View PNG`, serta **AI Prompt Kit v5.0** lengkap dengan *auto-prefill* `Authoring JSON` & `Tabel Sendi`).
- **Ringan di Peramban + Kualitas Sinema HDR & Ekspor `1080p60` Langsung ke Disk:** Pratinjau interaktif memakai mode hemat `Draf 60fps` (`540p`, *mesh* proksi Dual-LOD, virtualisasi bayangan adegan aktif, serta pemisahan bundel tab/eksporter), menyediakan tombol **`Foto HD`** `1080p` satu klik, dan otomatis naik ke **`Ultra HD` (`1080p60`)** saat menekan `Ekspor MP4`—mengalirkan potongan `2 MiB` langsung ke disk di `127.0.0.1` (`0 MB` penumpukan RAM browser) lengkap dengan langit fisik `Sky.js` `PMREM` IBL, pantulan air danau realistis, rumput 3D `InstancedMesh` berayun, *Screen-Space Contact AO*, bokeh optik *Vogel*, dan *tone-mapping* `HalfFloatType` `ACESFilmic` HDR.
- **Tanpa Biaya Langganan Tambahan (`$0 / Rp0`):** Sintesis suara neural `Kokoro-82M` multi-karakter, penjernih rekaman mikrofon laptop setara podcast, perata kata otomatis, musik latar akustik bebas klaim hak cipta, efek suara otomatis tepat di titik aksi & *room tone* stereo, hingga ekspor video `60fps` berjalan penuh di komputer lokal.
- **Lima Paket Gaya Visual 3D & 2D + Mode Chat AI Web Gratis (BYOAI):** Ubah suasana seluruh film multi-adegan antara *Tactical 3D Cinema*, *Multi-Plane Illustrated 2D*, *Ink & Painted Storybook*, *Crisp Pixel-3D Diorama*, dan *Architectural Whitebox* dalam satu klik, atau tempel balasan dari chat AI web gratis lengkap dengan pemulihan aset otomatis.
- **Paket Siap Unggah & Kartu Skor 6-Cues Terverifikasi:** Pemeriksa matematis instan memastikan pijakan objek per adegan serta teks aman di rasio `9:16`, `16:9`, dan `1:1`, sementara `mstudio score` mengaudit keenam sinyal kualitas (1. rentang cahaya, 2. tekstur permukaan, 3. komposisi kamera, 4. kontinuitas gerak nol frame beku, 5. kekerasan suara `-14 LUFS`, dan 6. sinkronisasi efek suara `<=1.5` frame) sebelum merender MP4 `60fps`.

---

## Detail Teknis & Panduan Developer

<details>
<summary><strong>🛠️ Instalasi Cepat, Pemaket Rilis &amp; Perintah CLI</strong></summary>

### Persiapan Monorepo & Verifikasi

Membutuhkan **Node.js `>= 22.20.0`** dan **pnpm `>= 11.0.0`**.

```bash
pnpm install
pnpm build

# Jalankan Visual Studio lokal lengkap dengan koleksi film contoh multi-adegan & singkat bersuara (atau klik ganda START-STUDIO.cmd di Windows)
pnpm dev

# Bangun bundel web statis murni tanpa server (dist-web/) siap rilis ke GitHub Pages (mis. /mehan-studio/) lengkap dengan ekspor MP4 di peramban
pnpm build:web

# Rangkaian verifikasi penuh
pnpm sync:ds --check
pnpm check:licenses
pnpm typecheck
pnpm test
pnpm test:e2e
```

### Inisialisasi & Pembaruan Workspace Kreator

```bash
# Bangun paket rilis komersial bebas kode sumber (0 berkas *.ts, 0 sourcemap)
pnpm pack:release

# Buat workspace film baru dari bundel rilis lokal (atau lewat `npx create-mehan-studio` setelah terbit di npm)
node ./packages/create-mehan-studio/dist/bin.js film-saya --bundle ./release/mehan-studio-bundle-v0.1.0.tgz
cd film-saya

# Jalankan Visual Studio 127.0.0.1 secara instan (opsional: jalankan `pnpm install` sebelum `bake` / `render`)
npx mstudio dev

# Perbarui mesin & keahlian .agents tanpa mengubah episodes/, custom-library/, dan channel-brand.json
npx mstudio upgrade --bundle ../release/mehan-studio-bundle-v0.1.1.tgz
```

### Daftar Perintah CLI `mstudio` (alias `short`)

| Perintah | Fungsi Utama |
| :--- | :--- |
| `mstudio init [dir]` | Menyiapkan workspace kreator lengkap dengan `.gitignore`, `.agents/skills/`, dan `lakeside-to-horizon` |
| `mstudio dev [--port 4321]` | Menjalankan Visual Studio 2-ruang kerja dwibahasa di `127.0.0.1` (`COOP/COEP` + proteksi CSRF terisolasi) |
| `mstudio doctor` | Memeriksa akselerasi GPU WebGL2, dukungan WebCodecs H.264/AAC/Opus, dan koneksi Antigravity |
| `mstudio catalog [--query <q>]` | Mencari karakter, properti 3D, soket semantik, musik akustik `CC0`, dan efek suara Foley |
| `mstudio align <slug>` | Menyintesis suara lokal dan menghasilkan `word-map.json` + ringkasan `<400` token `word-digest.txt` |
| `mstudio bake <slug>` | Menjalankan simulasi fisika deterministik `jolt-physics` (`physics-spec.json` -> `takes/*.f32.bin`) |
| `mstudio patch-scene <slug> --ops ...` | Memperbarui `scene.json` secara aman dengan validasi `baseSha256` dan `userLockedPaths` |
| `mstudio lint <slug>` | Menjalankan gerbang `<50ms` tanpa kuota token (`MathSafeZoneLinter`, `AstGate`, `RetentionGate`) |
| `mstudio score <slug>` | Menjalankan kartu skor kualitas 12-poin 6-Cues (cahaya, tekstur, gerak, `-14 LUFS`, & sinkronisasi aksi-audio `<=1.5f`) |
| `mstudio contact-sheet <slug>` | Merender 1 lembar kontak `3×3` untuk peninjauan visual hemat token |
| `mstudio preview-styles` | Merender kartu pratinjau `.webp` deterministik untuk seluruh `StylePack` terdaftar |
| `mstudio render <slug>` | Mengekspor video `60fps` WebCodecs (`X-Write-Offset`, RAM `<600 MB`), lolos `Mp4Probe`, ke `publish-pack/` |
| `mstudio upgrade [--bundle <tgz>]` | Memperbarui `.mehan-studio/packages/` dan `.agents/` dengan `0` perubahan pada episode kreator |
| `mstudio mcp` | Menjalankan server MCP JSON-RPC 2.0 `stdio` yang terdaftar di `mcp_config.json` |
| `pnpm sync:sand3d [--starter \| --full \| --bake-only]` | Menyinkronkan atau mengompilasi offline `Sandflow/sand3d-*` (`CC-BY-4.0`) di `custom-library/sand3d-vault/` dalam 12 domain semantik (`.s3ddna` + `dna-catalog.s3dcat` + Dual-LOD `.s3dpack` + Brotli `vault-index.s3didx`; menampilkan panduan inisialisasi `.venv` bila toolchain Python opsional belum terpasang) |

</details>

<details>
<summary><strong>🏗️ Arsitektur, Spesifikasi &amp; Peta Repositori</strong></summary>

Dokumen spesifikasi penuh tersedia di **[docs/MASTER-CHARTER.md](./docs/MASTER-CHARTER.md)** dan **[docs/EXECUTION-BLUEPRINT.md](./docs/EXECUTION-BLUEPRINT.md)**.

```mermaid
flowchart LR
  Idea["Ide Cerita / Tempelan BYOAI"] --> Scene["90% Deklaratif scene.json + Token [[Tampil|Ucap]]"]
  Scene --> Align["Suara Lokal + ViterbiAligner (word-map.json)"]
  Scene --> Bake["JoltBaker WASM (MSTK takes/*.f32.bin)"]
  Align --> Lint["Gerbang 0-Token (<50ms Math + AST + Retention)"]
  Bake --> Stage["Deterministik StageRuntime.renderAt(t) + StylePacks 1..N"]
  Lint --> Stage
  Stage --> Studio["Studio Visual 2-Ruang Kerja Dwibahasa 127.0.0.1"]
  Stage --> Export["WebCodecs 60fps X-Write-Offset + 6-Cek Mp4Probe"]
  Export --> Pack["publish-pack/ (short.mp4 + 3 Sampul + description.md + sources.json)"]
```

### Peta Paket Monorepo

| Paket | Tanggung Jawab |
| :--- | :--- |
| `@mehan-studio/schema` | Skema Zod (`SceneDocumentV1Schema` termasuk multi-adegan `scenes[]`, `idleClip`, `propActions[].clip`, `MotionLibraryV1Schema`, `FoundryRigContractSchema` `mehan-rig/v1`, `StorySceneActSchema`, `AssetAssemblyPolicySchema`, `ObjectIdleMotionSchema`, `ObjectActionMotionSchema`, `CastRigStyleSchema`, `PhysicsBakeSpecV1Schema`), parser `[[Display\|Spoken]]`, codec biner `MSTK` `TakeBuffer`, `scene-patcher`, dan JSON Schema |
| `@mehan-studio/ui` | Kunci offline **Mehan Design System** (`v1.1` `design-system.css` + fon WOFF2 SIL OFL) dan komponen *progressive disclosure* (`Collapsible`, `Popover`, `ChoiceTiles`, `SplitButton`, `Drawer`) |
| `@mehan-studio/sdk-sandbox` | Kontrak sandbox `defineProp()`, `defineBeat()`, dan slot material semantik `ctx.material(role)` |
| `@mehan-studio/styles` | Registri `defineStylePack()`, tekstur permukaan/langit prosedural 3-oktaf + 5 gaya bawaan (`cinema-3d`, `illustrated-2d`, `ink-storybook`, `pixel-diorama`, `whitebox-lab`) |
| `@mehan-studio/assets-core` | Pustaka offline `Sand3D` (`Apache-2.0`) + properti `.glb` keseharian berartikulasi (`75` `.glb` offline + penggabung katalog `LocalAssetBank`), **`64` preset gerak karakter + `33` klip `mehan.motion-library/v1` + `16` rumus gerak objek**, rekaman suara contoh, serta katalog aset `CC0` (`catalog-index.json`, `0` berkas Mixamo) |
| `@mehan-studio/engine` | Mesin Vanilla `Three.js` multi-adegan deterministik `StageRuntime.renderAt(t)` (`Sky.js` `PMREM` IBL, bayangan kontak pijakan & frustum matahari fokus-kamera), `HalfFloatType` `StylePostProcessor`, Dual-LOD 3-level `ArticulatedGlb` (sendi peran `mehan-rig/v1`, `s3d_part` & `s3d_joint`), `MotionClipEvaluator`, `HumanoidRigRetargeter` `64`-preset, air reflektif & rumput 3D `InstancedMesh` `KitbashCore`, Stickman 3D & `MehanRig` v2, `CameraSolver`, dan `CaptionHudLayer` |
| `@mehan-studio/pipeline` | Jembatan TTS neural `Kokoro-82M`/Voicebox, `ViterbiAligner`, `SoundKitSynth` + `AutoSoundDirector`, mixer EBU R128 `-14 LUFS`, kompilator `Sand3D` v2 + `Sand3dLocalCompilerBridge`, vault 12-domain `Sand3dPackCodec` / `Sand3dPackVault`, `AuthoringCompiler` `v5.0` (`humanoidRig`, `mirrorX`, `mehan.foundry-patch/v1`) + `FoundryValidator` + `PromptKitRegistry`, `CustomAssetFoundry`, `LocalAssetBank`, `MotionBank`, `UniversalPromptDirector`, `JoltBaker`, dan gerbang `<50ms` |
| `@mehan-studio/studio` | Aplikasi Visual Studio 2-ruang kerja React 19 + Vite terpecah-bundel (`EN`/`ID`: `Studio \| Pustaka Aset`, pemilih proyek & Pabrik Animasi Terpandu `+ Film Baru`, panel kontekstual kanan `Cerita \| Panggung \| Suara`, `AssetsTab` 12-domain dengan panggung audisi 3D 60fps, `PromptKitDialog` v5.0, `4-View PNG` & `Kalibrasi Rig`, tombol `Foto HD`, `BrowserMp4Exporter` `1080p60`, `ByoaiDrawer`, serta server RPC `127.0.0.1` + mode statis `dist-web`) |
| `@mehan-studio/cli` | CLI `mstudio` / `short`, server MCP `stdio`, `WebCodecsRunner` `X-Write-Offset`, `VisualAudioScoreGate`, dan 6-cek `Mp4Probe` |
| `create-mehan-studio` | Scaffolder workspace dan pemasang bundel `.tgz` tanpa dependensi eksternal (`MIT`) |

</details>

<details>
<summary><strong>🧭 Batasan Desain, Lisensi Komersial &amp; Gerbang Kualitas</strong></summary>

- **Determinisme Hibrida `90/10`:** `90%` panggung disimpan dalam `scene.json` (`<5 KB`) + berkas biner `MSTK` `.f32.bin` sehingga pemakaian kuota token AI hemat `>80%`, sedangkan `10%` modul TypeScript khusus diawasi oleh `AstGate` (melarang `Math.random`, pewaktu sistem, variabel global yang berubah, serta material mentah) agar *scrubbing* timeline acak `renderAt(t)` menghasilkan piksel yang `100%` identik.
- **Pelindung Lisensi Komersial Bebas `GPL`/`LGPL` (`pnpm check:licenses`):** Pemindai otomatis menolak paket `AGPL` (`@theatre/studio`), `GPL`/`LGPL` (termasuk FFmpeg WASM / `@mediabunny/aac-encoder`), bobot suara non-komersial `CC-BY-NC` (`phonon-40m`, `OmniVoice`, `id_ID-news_tts`), dan model `Xbot.glb` Mixamo. Ekspor WebCodecs memprioritaskan H.264 + AAC bawaan Chrome/Edge sistem operasi dengan cadangan bebas royalti WebCodecs `Opus`.
- **Keamanan Localhost & Privasi Penuh:** Server Studio hanya mengikat `127.0.0.1`, mengaktifkan isolasi `COOP/COEP`, memindahkan `<meta name="ms-csrf">` ke dalam *private closure* sebelum modul kustom dimuat, dan menolak penulisan `baseSha256` usang (`HTTP 409`).
- **Urutan Peta Jalan (`v1.0` -> `v1.5`):** `v1.0` menuntaskan seluruh alur **Film Studio** deklaratif dan `JoltBaker` terlebih dahulu; `v1.5` menambahkan ruang bermain interaktif **Sandbox Lab** bergaya RAGE yang langsung merekam aksi ke format biner `MSTK` `takes/*.f32.bin` yang sama.

</details>

---

Dirancang dan dibangun sepenuh hati oleh **[M. Raihan Rafiiful Allaam (@alamehan)](https://alamehan.github.io)** — *Product Designer & Product Engineer*. Dilindungi di bawah [Lisensi Komersial Single-Seat Mehan Studio](./LICENSE) ([Third-Party Notices](./THIRD_PARTY_NOTICES.md)).
