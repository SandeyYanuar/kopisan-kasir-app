import { describe, expect, it } from 'vitest';
import type { Pesanan } from '../../data/jenis';
import { buatCsv, ringkas } from './ringkas';

let urut = 0;
function pesanan(isi: Partial<Omit<Pesanan, 'baris'>> & { baris: [string, number, number][] }, bayar: string | null = 'Tunai'): Pesanan & { nama_cabang: string } {
  urut += 1;
  const baris = isi.baris.map(([nama_menu, jumlah, harga_satuan], i) => ({
    id: `b${urut}-${i}`, nama_menu, jumlah, harga_satuan, total_baris: jumlah * harga_satuan, pilihan: [], catatan: '', urutan: i,
  }));
  const subtotal = baris.reduce((j, b) => j + b.total_baris, 0);
  const pajak = isi.pajak ?? 0;
  return {
    id: `p${urut}`, cabang_id: 'c1', hari_usaha: '2026-11-23', nomor: urut, kode_cabang: 'K', nama_saluran: 'Langsung', jenis_saluran: 'langsung',
    nomor_pesanan_layanan: null, status: 'sudah_diambil', subtotal, pajak, total: subtotal + pajak, nama_kasir: 'Sari',
    dibuat_pada: '2026-11-23T03:00:00+00:00', jadi_pada: null, diambil_pada: null, dibatalkan_pada: null, alasan_batal: null, asal: 'kasir', nama_meja: null,
    pembayaran: bayar
      ? { nama_cara_bayar: bayar, jenis_cara_bayar: bayar === 'Tunai' ? 'tunai' : 'non_tunai', jumlah: subtotal + pajak, uang_diterima: null, kembalian: null, nomor_referensi: null }
      : null,
    nama_cabang: 'Cabang Utama',
    ...isi,
    baris,
  };
}

const data = [
  pesanan({ baris: [['Latte', 2, 28_000], ['Espresso', 1, 18_000]] }),
  pesanan({ baris: [['Latte', 1, 28_000]], pajak: 2_800 }, 'QRIS'),
  pesanan({ baris: [['Espresso', 3, 18_000]] }, 'QRIS'),
  pesanan({ baris: [['Latte', 1, 34_000]], nama_saluran: 'GoFood', jenis_saluran: 'pesan_antar' }, null),
  pesanan({ baris: [['Cheesecake', 5, 32_000]], status: 'dibatalkan', alasan_batal: 'Salah pesan' }),
];

describe('ringkas penjualan', () => {
  const r = ringkas(data);

  it('mengeluarkan pesanan batal dari semua angka dan menghitungnya terpisah', () => {
    expect(r.jumlahPesanan).toBe(4);
    expect(r.totalPenjualan).toBe(74_000 + 30_800 + 54_000 + 34_000);
    expect(r.dibatalkan).toEqual({ jumlah: 1, total: 160_000 });
    expect(r.terlaris.some((m) => m.nama === 'Cheesecake')).toBe(false);
  });

  it('memisahkan uang yang diterima kasir dari penjualan pesan-antar', () => {
    expect(r.diterimaKasir).toBe(158_800);
    expect(r.lewatPesanAntar).toBe(34_000);
    expect(r.diterimaKasir + r.lewatPesanAntar).toBe(r.totalPenjualan);
    expect(r.totalPajak).toBe(2_800);
  });

  it('merinci per saluran dan per cara bayar, terbesar dulu', () => {
    expect(r.perSaluran).toEqual([
      { nama: 'Langsung', jumlah: 3, total: 158_800 },
      { nama: 'GoFood', jumlah: 1, total: 34_000 },
    ]);
    expect(r.perCaraBayar).toEqual([
      { nama: 'QRIS', jumlah: 2, total: 84_800 },
      { nama: 'Tunai', jumlah: 1, total: 74_000 },
    ]);
    expect(r.perCaraBayar.reduce((j, k) => j + k.total, 0)).toBe(r.diterimaKasir);
  });

  it('mengurutkan menu terlaris menurut jumlah terjual', () => {
    expect(r.terlaris).toEqual([
      { nama: 'Espresso', jumlah: 4, total: 72_000 },
      { nama: 'Latte', jumlah: 4, total: 118_000 },
    ].sort((a, b) => b.jumlah - a.jumlah || b.total - a.total));
    expect(ringkas(data, 1).terlaris).toHaveLength(1);
  });

  it('tanpa pesanan semuanya nol', () => {
    expect(ringkas([])).toMatchObject({ jumlahPesanan: 0, totalPenjualan: 0, perSaluran: [], terlaris: [], dibatalkan: { jumlah: 0, total: 0 } });
  });
});

describe('CSV penjualan', () => {
  it('satu baris per barang, dengan kepala dan tanda BOM', () => {
    const csv = buatCsv(data);
    expect(csv.startsWith('﻿')).toBe(true);
    const baris = csv.trimEnd().split('\r\n');
    expect(baris[0]).toContain('Hari usaha;Cabang;Nomor');
    expect(baris).toHaveLength(1 + 6);
    expect(baris[1]).toBe('2026-11-23;Cabang Utama;1;K;2026-11-23T03:00:00+00:00;Langsung;;Sari;Sudah diambil;Latte;;;2;28000;56000;74000;0;74000;Tunai;;;Kasir;');
    expect(baris[6]).toContain(';Dibatalkan;Cheesecake;');
    expect(baris[6]!.endsWith(';Salah pesan;Kasir;')).toBe(true);
  });

  it('pesan sendiri tampil sebagai saluran tersendiri, dengan mejanya di CSV', () => {
    const p = pesanan({ baris: [['Latte', 1, 28_000]], asal: 'mandiri', nama_meja: 'Meja 12' }, 'QRIS');
    const hasil = ringkas([p]);
    expect(hasil.perSaluran).toEqual([{ nama: 'Pesan sendiri', jumlah: 1, total: 28_000 }]);
    expect(hasil.diterimaKasir).toBe(28_000);
    expect(buatCsv([p]).trimEnd().endsWith(';QRIS;;;Pesan sendiri;Meja 12')).toBe(true);
  });

  it('mengapit teks yang memuat titik koma, kutip, atau baris baru', () => {
    const p = pesanan({ baris: [['Kopi "Spesial"; panas', 1, 10_000]], alasan_batal: 'baris 1\nbaris 2', status: 'dibatalkan' });
    const csv = buatCsv([p]);
    expect(csv).toContain(';"Kopi ""Spesial""; panas";');
    expect(csv).toContain(';"baris 1\nbaris 2"');
  });

  it('menetralkan teks yang dapat dijalankan sebagai rumus di lembar kerja', () => {
    const p = pesanan({ baris: [['=HYPERLINK("http://jahat")', 1, 10_000]], nama_kasir: '+62812', nomor_pesanan_layanan: '-1+1' });
    const csv = buatCsv([p]);
    expect(csv).toContain(`;"'=HYPERLINK(""http://jahat"")";`);
    expect(csv).toContain(";'+62812;");
    expect(csv).toContain(";'-1+1;");
  });
});
