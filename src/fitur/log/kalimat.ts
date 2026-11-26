import { formatAngka } from '../../lib/format';

export type BarisLog = {
  id: number;
  waktu: string;
  nama_pengguna: string;
  peran: 'pemilik_toko' | 'kasir';
  nama_cabang: string | null;
  jenis: 'menu' | 'pengaturan' | 'unduhan';
  tabel: string;
  aksi: 'tambah' | 'ubah' | 'hapus' | 'unduh';
  nama: string;
  /** Untuk "ubah": { kolom: [sebelum, sesudah] }. Untuk "tambah": nilai awal. */
  rincian: Record<string, unknown>;
};

const NAMA_BENDA: Record<string, string> = {
  kategori: 'kategori',
  menu: 'menu',
  harga_saluran: 'harga pesan-antar',
  kelompok_pilihan: 'kelompok pilihan',
  pilihan: 'pilihan',
  toko: 'pengaturan toko',
  cabang: 'cabang',
  saluran: 'saluran',
  cara_bayar: 'cara bayar',
  pengguna: 'pengguna',
  perangkat: 'tablet',
  meja: 'meja',
};

const NAMA_KOLOM: Record<string, string> = {
  nama: 'nama',
  harga_dasar: 'harga',
  harga: 'harga',
  aktif: 'aktif',
  wajib: 'wajib dipilih',
  pilih_banyak: 'boleh lebih dari satu',
  alamat: 'alamat',
  zona_waktu: 'zona waktu',
  kode: 'awalan nomor',
  logo_url: 'logo',
  foto_url: 'foto',
  pesan_sendiri: 'pesan sendiri',
  warna_utama: 'warna utama',
  pajak_persen: 'pajak (%)',
  jam_ganti_hari: 'jam pergantian hari',
  teks_kepala_struk: 'teks kepala struk',
  teks_kaki_struk: 'teks kaki struk',
  kategori_id: 'kategori',
  cabang_id: 'cabang',
  kelompok_id: 'kelompok pilihan',
};

const KOLOM_RUPIAH = new Set(['harga_dasar', 'harga']);

function nilai(kolom: string, isi: unknown): string {
  if (isi === null || isi === undefined || isi === '') return 'kosong';
  if (typeof isi === 'boolean') return isi ? 'ya' : 'tidak';
  if (typeof isi === 'number') return KOLOM_RUPIAH.has(kolom) ? formatAngka(isi) : String(isi);
  return String(isi);
}

function perubahan(rincian: Record<string, unknown>): string {
  return Object.entries(rincian)
    .map(([kolom, pasangan]) => {
      const label = NAMA_KOLOM[kolom] ?? kolom;
      // Kolom rujukan hanya menyimpan kode dalam; cukup dikatakan diganti.
      if (kolom.endsWith('_id') || kolom.endsWith('_url')) return `${label} diganti`;
      const [lama, baru] = Array.isArray(pasangan) ? pasangan : [undefined, pasangan];
      return `${label} dari ${nilai(kolom, lama)} menjadi ${nilai(kolom, baru)}`;
    })
    .join('; ');
}

/** "Latte · Cabang Utama" menjadi ["Latte", "Cabang Utama"]. */
function pecah(nama: string): [string, string] {
  const batas = nama.lastIndexOf(' · ');
  return batas < 0 ? [nama, ''] : [nama.slice(0, batas), nama.slice(batas + 3)];
}

function tanggal(isi: unknown): string {
  const [tahun, bulan, hari] = String(isi).split('-').map(Number);
  if (!tahun || !bulan || !hari) return String(isi);
  return new Date(Date.UTC(tahun, bulan - 1, hari)).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function ketersediaan(baris: BarisLog): string {
  const [menu, cabang] = pecah(baris.nama);
  const di = cabang ? ` di ${cabang}` : '';
  if (baris.aksi === 'hapus') return `Mengembalikan ${menu} ke bawaan (dijual)${di}`;
  const baru = (kolom: string): unknown => {
    const isi = baris.rincian[kolom];
    return Array.isArray(isi) ? isi[1] : isi;
  };
  if (baru('dijual') === false) return `Berhenti menjual ${menu}${di}`;
  if (baru('habis') === true) return `Menandai ${menu} habis${di}`;
  if (baru('habis') === false && baris.aksi === 'ubah' && !('dijual' in baris.rincian)) return `Menandai ${menu} tersedia lagi${di}`;
  return `Mulai menjual ${menu}${di}`;
}

/** Satu kalimat yang menjelaskan sebuah baris log kepada pemilik toko. */
export function kalimatLog(baris: BarisLog): string {
  if (baris.aksi === 'unduh') {
    return `Mengunduh CSV penjualan ${tanggal(baris.rincian.dari)} sampai ${tanggal(baris.rincian.sampai)}, ${baris.nama || 'semua cabang'}`;
  }
  if (baris.tabel === 'ketersediaan_menu') return ketersediaan(baris);
  if (baris.tabel === 'rahasia_pengguna') return `Mengatur PIN ${baris.nama}`;
  if (baris.tabel === 'pendaftaran_perangkat') return `Membuat kode pendaftaran untuk tablet ${baris.nama}`;
  if (baris.tabel === 'menu_kelompok_pilihan') {
    const [menu, kelompok] = pecah(baris.nama);
    return baris.aksi === 'hapus' ? `Melepas pilihan ${kelompok} dari menu ${menu}` : `Memasang pilihan ${kelompok} pada menu ${menu}`;
  }

  const benda = NAMA_BENDA[baris.tabel] ?? baris.tabel;
  const sebut = baris.tabel === 'toko' ? benda : `${benda} ${baris.nama}`.trim();
  if (baris.aksi === 'hapus') return `Menghapus ${sebut}`;
  if (baris.aksi === 'tambah') {
    const harga = baris.rincian.harga_dasar ?? baris.rincian.harga;
    return `Menambah ${sebut}${typeof harga === 'number' ? ` seharga ${formatAngka(harga)}` : ''}`;
  }

  // Menyembunyikan dan menampilkan lagi lebih jelas sebagai kalimat sendiri.
  const kolom = Object.keys(baris.rincian);
  if (kolom.length === 1 && kolom[0] === 'aktif') {
    const [, baru] = baris.rincian.aktif as [unknown, unknown];
    if (baris.tabel === 'menu' || baris.tabel === 'kategori' || baris.tabel === 'pilihan') {
      return baru ? `Menampilkan lagi ${sebut} di kasir` : `Menyembunyikan ${sebut} dari kasir`;
    }
    return baru ? `Mengaktifkan lagi ${sebut}` : `Menonaktifkan ${sebut}`;
  }
  return `Mengubah ${sebut}: ${perubahan(baris.rincian)}`;
}

export const NAMA_JENIS: Record<BarisLog['jenis'], string> = { menu: 'Menu', pengaturan: 'Pengaturan', unduhan: 'Unduhan' };
