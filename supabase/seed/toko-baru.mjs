// Membuat toko baru untuk seorang client, sebelum panel pemilik aplikasi (tahap 4) ada.
//
//   npm run toko:baru -- --nama "Kopi Senja" --email pemilik@kopisenja.com --pemilik "Ibu Rina" \
//       --cabang "Cabang Utama" [--alamat "Jl. ..."] [--zona WIB|WITA|WIT] [--warna "#225577"]
//
// Toko dibuat dengan satu cabang, satu tablet, saluran dan cara bayar bawaan, dan tanpa menu.
// Pemilik toko menambah menu, kasir, dan cabang lain dari aplikasi.
import { parseArgs } from 'node:util';
import { buatToko, klienServer } from './bersama.mjs';

const { values: a } = parseArgs({
  options: {
    nama: { type: 'string' },
    email: { type: 'string' },
    pemilik: { type: 'string' },
    cabang: { type: 'string', default: 'Cabang Utama' },
    alamat: { type: 'string', default: '' },
    zona: { type: 'string', default: 'WIB' },
    warna: { type: 'string' },
  },
});

const kurang = ['nama', 'email', 'pemilik'].filter((k) => !a[k]);
if (kurang.length) {
  console.error(`Belum diisi: ${kurang.map((k) => `--${k}`).join(', ')}`);
  console.error('Contoh: npm run toko:baru -- --nama "Kopi Senja" --email pemilik@kopisenja.com --pemilik "Ibu Rina"');
  process.exit(1);
}
if (!['WIB', 'WITA', 'WIT'].includes(a.zona)) {
  console.error('--zona harus WIB, WITA, atau WIT');
  process.exit(1);
}
if (a.warna && !/^#[0-9a-fA-F]{6}$/.test(a.warna)) {
  console.error('--warna harus berbentuk #rrggbb, misalnya #225577');
  process.exit(1);
}

try {
  const hasil = await buatToko(klienServer(), {
    nama: a.nama,
    warnaUtama: a.warna,
    emailPemilik: a.email,
    namaPemilik: a.pemilik,
    cabang: [{ nama: a.cabang, alamat: a.alamat, zonaWaktu: a.zona }],
  });
  console.log(`Toko "${a.nama}" dibuat.`);
  console.log(`  ID toko         : ${hasil.tokoId}`);
  console.log(`  Cabang          : ${hasil.cabang.map((c) => c.nama).join(', ')}`);
  console.log(`  Email pemilik   : ${hasil.email}`);
  console.log(`  Kata sandi awal : ${hasil.kataSandi}`);
  console.log(`  PIN pemilik     : ${hasil.pinPemilik}`);
  console.log('Kata sandi dan PIN ini hanya ditampilkan sekali. Serahkan ke pemilik toko dan minta segera diganti.');
} catch (galat) {
  console.error(`Toko tidak dibuat: ${galat.message}`);
  process.exit(1);
}
