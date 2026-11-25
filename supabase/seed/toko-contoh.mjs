// Toko Contoh untuk demo.
//
//   npm run contoh                  membuat Toko Contoh; bila sudah ada, hanya mengosongkan pesanannya
//   npm run contoh -- --bangun-ulang  menghapus Toko Contoh lalu membuatnya lagi dari awal
//
// Membangun ulang juga melepas tablet yang sudah terdaftar dan mengganti kata sandi pemiliknya.
import { pathToFileURL } from 'node:url';
import { buatToko, hapusToko, isiMenu, kataSandiAcak, klienServer, kosongkanPesanan, tambahKasir } from './bersama.mjs';

export const ID_TOKO_CONTOH = '00000000-0000-4000-8000-00000000c0de';
export const EMAIL_PEMILIK_CONTOH = 'pemilik@tokocontoh.test';
export const PIN_PEMILIK_CONTOH = process.env.CONTOH_PIN_PEMILIK || '246810';

/** Harga di layanan pesan-antar: sekitar 20% lebih tinggi, dibulatkan ke 500 terdekat. */
const hargaPesanAntar = (harga) => Math.round((harga * 1.2) / 500) * 500;

const MENU_CONTOH = {
  hargaPesanAntar,
  kelompok: [
    { kunci: 'ukuran', nama: 'Ukuran', wajib: true, pilihan: [['Regular', 0], ['Large', 6_000]] },
    { kunci: 'suhu', nama: 'Suhu', wajib: true, pilihan: [['Panas', 0], ['Dingin', 0]] },
    {
      kunci: 'tambahan', nama: 'Tambahan', pilihBanyak: true,
      pilihan: [['Extra shot', 6_000], ['Sirup vanila', 4_000], ['Sirup karamel', 4_000], ['Susu oat', 8_000]],
    },
    { kunci: 'gula', nama: 'Gula', pilihan: [['Normal', 0], ['Sedikit', 0], ['Tanpa gula', 0]] },
  ],
  kategori: [
    {
      nama: 'Kopi',
      menu: [
        { nama: 'Espresso', harga: 18_000, kelompok: ['tambahan'] },
        { nama: 'Americano', harga: 22_000, kelompok: ['ukuran', 'suhu', 'tambahan'] },
        { nama: 'Cappuccino', harga: 28_000, kelompok: ['ukuran', 'suhu', 'tambahan'] },
        { nama: 'Latte', harga: 28_000, kelompok: ['ukuran', 'suhu', 'tambahan'] },
        { nama: 'Mocha', harga: 32_000, kelompok: ['ukuran', 'suhu', 'tambahan'] },
        { nama: 'Caramel Macchiato', harga: 34_000, kelompok: ['ukuran', 'suhu', 'tambahan'] },
        { nama: 'Kopi Susu Gula Aren', harga: 24_000, kelompok: ['ukuran', 'gula', 'tambahan'] },
      ],
    },
    {
      nama: 'Non-Kopi',
      menu: [
        { nama: 'Cokelat', harga: 28_000, kelompok: ['ukuran', 'suhu'] },
        { nama: 'Matcha Latte', harga: 30_000, kelompok: ['ukuran', 'suhu', 'gula'] },
        { nama: 'Red Velvet', harga: 30_000, kelompok: ['ukuran', 'suhu'] },
        { nama: 'Air Mineral', harga: 8_000 },
      ],
    },
    {
      nama: 'Teh',
      menu: [
        { nama: 'Teh Tawar', harga: 12_000, kelompok: ['suhu'] },
        { nama: 'Teh Manis', harga: 14_000, kelompok: ['suhu', 'gula'] },
        { nama: 'Lemon Tea', harga: 20_000, kelompok: ['suhu', 'gula'] },
        { nama: 'Lychee Tea', harga: 24_000, kelompok: ['gula'] },
      ],
    },
    {
      nama: 'Makanan',
      menu: [
        { nama: 'Croissant', harga: 22_000 },
        { nama: 'Roti Bakar Cokelat', harga: 20_000 },
        { nama: 'Kentang Goreng', harga: 24_000 },
        { nama: 'Cheesecake', harga: 32_000 },
      ],
    },
  ],
};

const KASIR_CONTOH = [
  ['Sari', '1111'],
  ['Budi', '2222'],
];

export async function siapkanTokoContoh(db, { bangunUlang = false } = {}) {
  const { data: ada } = await db.from('toko').select('id').eq('id', ID_TOKO_CONTOH).maybeSingle();
  if (ada && !bangunUlang) {
    const dihapus = await kosongkanPesanan(db, ID_TOKO_CONTOH);
    return { dibuat: false, pesananDihapus: dihapus };
  }
  if (ada) await hapusToko(db, ID_TOKO_CONTOH);

  // Akun pemilik contoh yang tertinggal tanpa toko dihapus dulu supaya emailnya dapat dipakai lagi.
  const { data: akun } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const a of akun?.users ?? []) {
    if (a.email === EMAIL_PEMILIK_CONTOH) await db.auth.admin.deleteUser(a.id);
  }

  const toko = await buatToko(db, {
    id: ID_TOKO_CONTOH,
    nama: 'Toko Contoh',
    warnaUtama: '#e0a526',
    emailPemilik: EMAIL_PEMILIK_CONTOH,
    namaPemilik: 'Pemilik Contoh',
    // Kata sandi dari .env dipakai bila ada, supaya tidak berganti setiap kali Toko Contoh dibangun ulang.
    kataSandi: process.env.CONTOH_KATA_SANDI_PEMILIK || kataSandiAcak(),
    pinPemilik: PIN_PEMILIK_CONTOH,
    cabang: [
      { nama: 'Cabang Kemang', alamat: 'Jl. Kemang Raya No. 10, Jakarta Selatan', zonaWaktu: 'WIB' },
      { nama: 'Cabang Denpasar', alamat: 'Jl. Teuku Umar No. 25, Denpasar', zonaWaktu: 'WITA' },
    ],
  });
  try {
    const jumlahMenu = await isiMenu(db, toko.tokoId, MENU_CONTOH);
    for (const cabang of toko.cabang) {
      for (const [nama, pin] of KASIR_CONTOH) {
        await tambahKasir(db, toko.tokoId, cabang.id, nama, pin);
      }
    }
    await db
      .from('toko')
      .update({ teks_kaki_struk: 'Terima kasih, sampai jumpa lagi!' })
      .eq('id', toko.tokoId);
    return { dibuat: true, jumlahMenu, ...toko };
  } catch (galat) {
    await hapusToko(db, toko.tokoId);
    throw galat;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const bangunUlang = process.argv.includes('--bangun-ulang');
  const hasil = await siapkanTokoContoh(klienServer(), { bangunUlang });
  if (!hasil.dibuat) {
    console.log(`Toko Contoh sudah ada. ${hasil.pesananDihapus} pesanan dihapus; nomor pesanan kembali ke 001.`);
    console.log('Untuk membuatnya lagi dari awal: npm run contoh -- --bangun-ulang');
  } else {
    console.log('Toko Contoh dibuat.');
    console.log(`  Cabang          : ${hasil.cabang.map((c) => c.nama).join(', ')}`);
    console.log(`  Menu            : ${hasil.jumlahMenu} menu`);
    console.log(`  Email pemilik   : ${hasil.email}`);
    console.log(`  Kata sandi      : ${hasil.kataSandi}`);
    console.log(`  PIN pemilik     : ${hasil.pinPemilik}`);
    console.log(`  PIN kasir       : ${KASIR_CONTOH.map(([nama, pin]) => `${nama} ${pin}`).join(', ')} (di setiap cabang)`);
    console.log(
      process.env.CONTOH_KATA_SANDI_PEMILIK
        ? 'Kata sandi diambil dari CONTOH_KATA_SANDI_PEMILIK di .env.'
        : 'Kata sandi ini hanya ditampilkan sekali. Catat sekarang, atau simpan di .env sebagai CONTOH_KATA_SANDI_PEMILIK.',
    );
  }
}
