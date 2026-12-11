<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme-header-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme-header-light.svg" />
    <img alt="Mehan Studio" src="./assets/readme-header-light.svg" width="100%" />
  </picture>

  <p>
    <a href="./README.md">← English</a> · <strong>Bahasa Indonesia</strong>
    &nbsp;&nbsp;·&nbsp;&nbsp;
    <a href="https://alamehan.github.io/mehan-studio/"><strong>Buka studio</strong></a> ·
    <a href="./docs/MASTER-PLAN.md">Master plan</a>
  </p>
</div>

> Studio film animasi 3D pribadi: tulis ide, biarkan AI apa pun menyusun rencananya, tinjau shot-nya, ekspor MP4.

## Apa ini

Mehan Studio mengubah ide cerita menjadi film animasi 3D pendek di browser. AI chat (apa saja, ditempel manual, atau agent) menulis rencana film yang ringkas; studio menata karakter, set, kamera, suara, subtitel dan musik, menampilkan still setiap shot untuk ditinjau, lalu mengekspor MP4 di perangkat.

- **Web dulu:** seluruh studio jalan di GitHub Pages; film tersimpan di penyimpanan browser, dengan sinkron opsional ke repo GitHub privat.
- **Turbo di PC:** `mstudio node` membuat PC Owner ikut merender dan memakai vault aset lokal.
- **Satu alur:** Meja Sutradara (Ide → Rencana → Tinjau → Ekspor); Studio dan Pustaka Aset untuk kerja detail.

Rencana, keputusan dan status fase ada di [docs/MASTER-PLAN.md](./docs/MASTER-PLAN.md).

## Pengembangan

Butuh Node.js 22 dan pnpm 11.

```bash
pnpm install
pnpm build
pnpm dev          # studio lokal di http://127.0.0.1:4321
pnpm build:web    # aplikasi statis di dist-web/ (GitHub Pages)

# gate
pnpm sync:ds --check
pnpm typecheck
pnpm test
pnpm check:licenses   # inventaris paket, model dan host runtime
pnpm test:e2e         # Playwright; golden path: tests/e2e/golden-path.spec.ts
```

Daftar paket ada di [README.md](./README.md#packages).

## Lisensi

Proyek pribadi; semua hak dilindungi penulis. Lihat [LICENSE](./LICENSE) dan [Third-Party Notices](./THIRD_PARTY_NOTICES.md).

Dibuat oleh **[M. Raihan Rafiiful Allaam (@alamehan)](https://alamehan.github.io)**.
