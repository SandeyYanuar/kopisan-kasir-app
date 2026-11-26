import { describe, expect, it } from 'vitest';
import { kalimatLog, type BarisLog } from './kalimat';

const dasar: BarisLog = {
  id: 1, waktu: '2026-11-26T07:05:00Z', nama_pengguna: 'Sari', peran: 'kasir', nama_cabang: 'Cabang Utama',
  jenis: 'menu', tabel: 'menu', aksi: 'ubah', nama: 'Latte', rincian: {},
};
const log = (isi: Partial<BarisLog>) => kalimatLog({ ...dasar, ...isi });

describe('kalimatLog', () => {
  it('menyebut harga lama dan baru dengan pemisah ribuan', () => {
    expect(log({ rincian: { harga_dasar: [28000, 30000] } })).toBe('Mengubah menu Latte: harga dari 28.000 menjadi 30.000');
  });

  it('menggabungkan beberapa perubahan dan tidak menampilkan kode rujukan', () => {
    expect(log({ rincian: { nama: ['Latte', 'Cafe Latte'], kategori_id: ['a', 'b'] } })).toBe(
      'Mengubah menu Latte: nama dari Latte menjadi Cafe Latte; kategori diganti',
    );
  });

  it('menambah dan menghapus', () => {
    expect(log({ aksi: 'tambah', rincian: { harga_dasar: 22000 } })).toBe('Menambah menu Latte seharga 22.000');
    expect(log({ aksi: 'hapus', tabel: 'kategori', nama: 'Kopi' })).toBe('Menghapus kategori Kopi');
  });

  it('menyembunyikan dan menampilkan lagi', () => {
    expect(log({ rincian: { aktif: [true, false] } })).toBe('Menyembunyikan menu Latte dari kasir');
    expect(log({ rincian: { aktif: [false, true] } })).toBe('Menampilkan lagi menu Latte di kasir');
    expect(log({ jenis: 'pengaturan', tabel: 'pengguna', nama: 'Budi', rincian: { aktif: [true, false] } })).toBe('Menonaktifkan pengguna Budi');
  });

  it('ketersediaan per cabang', () => {
    const k = (aksi: BarisLog['aksi'], rincian: BarisLog['rincian']) => log({ tabel: 'ketersediaan_menu', nama: 'Croissant · Cabang Utama', aksi, rincian });
    expect(k('ubah', { habis: [false, true] })).toBe('Menandai Croissant habis di Cabang Utama');
    expect(k('ubah', { habis: [true, false] })).toBe('Menandai Croissant tersedia lagi di Cabang Utama');
    expect(k('ubah', { dijual: [true, false] })).toBe('Berhenti menjual Croissant di Cabang Utama');
    expect(k('ubah', { dijual: [false, true] })).toBe('Mulai menjual Croissant di Cabang Utama');
    expect(k('tambah', { dijual: true, habis: true })).toBe('Menandai Croissant habis di Cabang Utama');
    expect(k('tambah', { dijual: false, habis: false })).toBe('Berhenti menjual Croissant di Cabang Utama');
  });

  it('pilihan pada menu, PIN, kode tablet, dan pengaturan toko', () => {
    expect(log({ tabel: 'menu_kelompok_pilihan', aksi: 'tambah', nama: 'Latte · Ukuran' })).toBe('Memasang pilihan Ukuran pada menu Latte');
    expect(log({ tabel: 'menu_kelompok_pilihan', aksi: 'hapus', nama: 'Latte · Ukuran' })).toBe('Melepas pilihan Ukuran dari menu Latte');
    expect(log({ jenis: 'pengaturan', tabel: 'rahasia_pengguna', nama: 'Budi' })).toBe('Mengatur PIN Budi');
    expect(log({ jenis: 'pengaturan', tabel: 'pendaftaran_perangkat', aksi: 'tambah', nama: 'Tablet Depan' })).toBe(
      'Membuat kode pendaftaran untuk tablet Tablet Depan',
    );
    expect(log({ jenis: 'pengaturan', tabel: 'toko', nama: 'Kopi Uji', rincian: { pajak_persen: [0, 11] } })).toBe(
      'Mengubah pengaturan toko: pajak (%) dari 0 menjadi 11',
    );
  });

  it('unduhan CSV', () => {
    expect(log({ jenis: 'unduhan', tabel: 'pesanan', aksi: 'unduh', nama: 'Semua cabang', rincian: { dari: '2026-11-20', sampai: '2026-11-26' } })).toBe(
      'Mengunduh CSV penjualan 20 Nov 2026 sampai 26 Nov 2026, Semua cabang',
    );
  });
});
