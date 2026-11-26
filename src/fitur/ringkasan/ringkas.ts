import type { Pesanan } from '../../data/jenis';

export type Kelompok = { nama: string; jumlah: number; total: number };

export type Ringkasan = {
  /** Pesanan yang tidak dibatalkan. */
  jumlahPesanan: number;
  totalPenjualan: number;
  totalPajak: number;
  /** Uang yang masuk lewat kasir: semua pesanan saluran "Langsung". */
  diterimaKasir: number;
  /** Penjualan lewat layanan pesan-antar, yang uangnya dibayarkan layanan itu. */
  lewatPesanAntar: number;
  perSaluran: Kelompok[];
  /** Hanya pesanan yang dibayar di kasir; pesan-antar tidak punya cara bayar. */
  perCaraBayar: Kelompok[];
  /** Menu terlaris menurut jumlah terjual. */
  terlaris: Kelompok[];
  dibatalkan: { jumlah: number; total: number };
};

function tambah(peta: Map<string, Kelompok>, nama: string, jumlah: number, total: number): void {
  const lama = peta.get(nama);
  if (lama) {
    lama.jumlah += jumlah;
    lama.total += total;
  } else {
    peta.set(nama, { nama, jumlah, total });
  }
}

const menurutTotal = (a: Kelompok, b: Kelompok) => b.total - a.total || a.nama.localeCompare(b.nama, 'id');
const menurutJumlah = (a: Kelompok, b: Kelompok) => b.jumlah - a.jumlah || b.total - a.total || a.nama.localeCompare(b.nama, 'id');

/** Meringkas penjualan. Pesanan yang dibatalkan dikeluarkan dari semua angka dan dihitung terpisah. */
export function ringkas(pesanan: Pesanan[], batasTerlaris = 10): Ringkasan {
  const saluran = new Map<string, Kelompok>();
  const caraBayar = new Map<string, Kelompok>();
  const menu = new Map<string, Kelompok>();
  const hasil: Ringkasan = {
    jumlahPesanan: 0, totalPenjualan: 0, totalPajak: 0, diterimaKasir: 0, lewatPesanAntar: 0,
    perSaluran: [], perCaraBayar: [], terlaris: [], dibatalkan: { jumlah: 0, total: 0 },
  };

  for (const p of pesanan) {
    if (p.status === 'dibatalkan') {
      hasil.dibatalkan.jumlah += 1;
      hasil.dibatalkan.total += p.total;
      continue;
    }
    hasil.jumlahPesanan += 1;
    hasil.totalPenjualan += p.total;
    hasil.totalPajak += p.pajak;
    // Pesan sendiri memakai harga saluran Langsung, tetapi ditampilkan terpisah supaya terlihat porsinya.
    tambah(saluran, p.asal === 'mandiri' ? 'Pesan sendiri' : p.nama_saluran, 1, p.total);
    if (p.jenis_saluran === 'pesan_antar') {
      hasil.lewatPesanAntar += p.total;
    } else {
      hasil.diterimaKasir += p.total;
      tambah(caraBayar, p.pembayaran?.nama_cara_bayar ?? 'Tidak tercatat', 1, p.total);
    }
    for (const baris of p.baris) tambah(menu, baris.nama_menu, baris.jumlah, baris.total_baris);
  }

  hasil.perSaluran = [...saluran.values()].sort(menurutTotal);
  hasil.perCaraBayar = [...caraBayar.values()].sort(menurutTotal);
  hasil.terlaris = [...menu.values()].sort(menurutJumlah).slice(0, batasTerlaris);
  return hasil;
}

const KEPALA_CSV = [
  'Hari usaha', 'Cabang', 'Nomor', 'Awalan nomor', 'Waktu', 'Saluran', 'Nomor pesanan layanan', 'Kasir', 'Status', 'Menu', 'Pilihan',
  'Catatan', 'Jumlah', 'Harga satuan', 'Total baris', 'Subtotal pesanan', 'Pajak pesanan', 'Total pesanan', 'Cara bayar',
  'Nomor referensi', 'Alasan batal', 'Asal', 'Meja',
];

const NAMA_STATUS: Record<Pesanan['status'], string> = {
  sedang_dibuat: 'Sedang dibuat', siap_diambil: 'Siap diambil', sudah_diambil: 'Sudah diambil', dibatalkan: 'Dibatalkan',
};

function sel(nilai: string | number | null): string {
  if (nilai === null) return '';
  if (typeof nilai === 'number') return String(nilai);
  // Awalan = + - @ dapat dijalankan sebagai rumus oleh aplikasi lembar kerja; diberi tanda petik agar dibaca sebagai teks.
  const aman = /^[=+\-@\t\r]/.test(nilai) ? `'${nilai}` : nilai;
  return /[";\n\r]/.test(aman) ? `"${aman.replace(/"/g, '""')}"` : aman;
}

/**
 * Data penjualan sebagai CSV, satu baris per barang yang dipesan. Pemisah titik koma dan
 * tanda BOM dipakai supaya langsung terbaca rapi di Excel berbahasa Indonesia.
 */
export function buatCsv(pesanan: (Pesanan & { nama_cabang: string })[]): string {
  const baris: string[] = [KEPALA_CSV.join(';')];
  for (const p of pesanan) {
    for (const b of p.baris) {
      baris.push(
        [
          p.hari_usaha, p.nama_cabang, p.nomor, p.kode_cabang ?? '', p.dibuat_pada, p.nama_saluran, p.nomor_pesanan_layanan, p.nama_kasir,
          NAMA_STATUS[p.status], b.nama_menu, b.pilihan.map((x) => x.nama).join(', '), b.catatan, b.jumlah, b.harga_satuan,
          b.total_baris, p.subtotal, p.pajak, p.total, p.pembayaran?.nama_cara_bayar ?? null,
          p.pembayaran?.nomor_referensi ?? null, p.alasan_batal, p.asal === 'mandiri' ? 'Pesan sendiri' : 'Kasir', p.nama_meja ?? null,
        ]
          .map(sel)
          .join(';'),
      );
    }
  }
  return `﻿${baris.join('\r\n')}\r\n`;
}
