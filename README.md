# KopiSan — Aplikasi Kasir Coffee Shop

**Demo: [kopisan.vercel.app](https://kopisan.vercel.app)** (butuh akun toko untuk masuk)

Aplikasi kasir (point of sale) berbasis web untuk kedai kopi, dirancang untuk dipakai di tablet. Kasir masuk dengan PIN, menyusun pesanan, menerima pembayaran, dan mencetak struk; pemilik toko mengelola menu dan melihat ringkasan penjualan.

## Tangkapan layar

| Halaman masuk | Ringkasan penjualan | Kelola menu |
|---|---|---|
| ![Halaman masuk dengan animasi barista](screenshots/masuk.jpg) | ![Ringkasan penjualan per saluran dan cara bayar](screenshots/ringkasan.jpg) | ![Daftar menu per kategori](screenshots/menu.jpg) |

## Fitur

**Kasir**
- Masuk dengan PIN kasir di tablet yang sudah didaftarkan pemilik.
- Keranjang dengan pilihan menu (ukuran, suhu, tambahan, gula) dan harga khusus pesan-antar.
- Pembayaran dengan beberapa cara bayar, misalnya Tunai dan QRIS. Pembayaran non-tunai dikonfirmasi kasir setelah diproses di mesin EDC; sambungan otomatis ke mesin belum ada.
- Struk pesanan, daftar pesanan yang diperbarui seketika, dan riwayat.

**Pemilik toko**
- Login pemilik dan gerbang PIN untuk halaman Menu, Ringkasan, dan Pengaturan.
- Kelola menu dan kategori.
- Ringkasan penjualan per hari usaha dan per cara bayar, bisa diunduh sebagai CSV.
- Pengaturan toko: pajak, warna toko, dan tablet yang terdaftar.

**Teknis**
- Satu basis data untuk banyak toko, dengan aturan akses (Row Level Security) yang memisahkan data tiap toko.
- Perhitungan uang, pajak, dan hari usaha ditulis sebagai fungsi murni dan diuji.
- PWA: bisa dipasang ke layar utama tablet.

## Teknologi

React 19, TypeScript, Vite, Tailwind CSS 4, React Router, Supabase (Postgres, Auth, Realtime), Vitest, Playwright.

## Menjalankan di komputer lokal

Butuh Node.js 20+ dan sebuah proyek Supabase.

```bash
npm install
cp .env.example .env      # isi nilai dari dasbor Supabase
npm run db:push           # kirim skema dan aturan akses ke Supabase
npm run contoh            # buat "Toko Contoh" beserta menu dan kasirnya
npm run dev
```

## Pengujian

```bash
npm test             # uji unit (perhitungan, keranjang, ringkasan)
npm run test:db      # uji basis data: fungsi server dan pemisahan data antartoko
npm run test:e2e     # uji browser dengan Playwright
npm run typecheck
```

`test:db` dan `test:e2e` berjalan terhadap proyek Supabase yang ada di `.env`.

## Struktur

```
src/fitur/      layar per fitur: masuk, kasir, pesanan, riwayat, menu, ringkasan, pengaturan
src/data/       akses data Supabase (katalog, pesanan, sesi)
src/lib/        perhitungan murni: uang, pajak, hari usaha, format
src/perangkat/  sambungan perangkat: pembayaran (EDC) dan pencetak
supabase/       migrasi skema, aturan akses, fungsi server, dan data contoh
tests/          uji basis data dan uji browser
```

## Halaman promosi

Halaman promosi KopiSan ada di repo terpisah: [kopisan_web_promo](https://github.com/SandeyYanuar/kopisan_web_promo).

## Status

Tahap 1 (kasir inti) selesai. Belum ada: sambungan otomatis ke mesin EDC dan QRIS dinamis.
