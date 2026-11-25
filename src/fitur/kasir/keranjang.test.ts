import { describe, expect, it } from 'vitest';
import type { MenuKatalog, Saluran } from '../../data/jenis';
import {
  hargaDenganPilihan, hargaMenu, hitungKeranjang, periksaPilihan, ringkasPilihan, tambahBaris, ubahJumlah, type BarisKeranjang,
} from './keranjang';

const langsung: Saluran = { id: 's-langsung', nama: 'Langsung', jenis: 'langsung', urutan: 0 };
const gofood: Saluran = { id: 's-gofood', nama: 'GoFood', jenis: 'pesan_antar', urutan: 1 };

const latte: MenuKatalog = {
  id: 'latte', nama: 'Latte', kategori_id: 'kopi', harga_dasar: 28_000, hargaSaluran: { 's-gofood': 34_000 }, habis: false,
  kelompok: [
    { id: 'ukuran', nama: 'Ukuran', wajib: true, pilih_banyak: false, pilihan: [{ id: 'reg', nama: 'Regular', harga: 0 }, { id: 'lrg', nama: 'Large', harga: 6_000 }] },
    { id: 'tambahan', nama: 'Tambahan', wajib: false, pilih_banyak: true, pilihan: [{ id: 'shot', nama: 'Extra shot', harga: 6_000 }, { id: 'vanila', nama: 'Sirup vanila', harga: 4_000 }] },
  ],
};
const espresso: MenuKatalog = { id: 'espresso', nama: 'Espresso', kategori_id: 'kopi', harga_dasar: 18_000, hargaSaluran: {}, habis: false, kelompok: [] };
const menu = [latte, espresso];

const baris = (menuId: string, pilihanIds: string[] = [], jumlah = 1, catatan = '') => ({ menuId, pilihanIds, jumlah, catatan });

describe('isi keranjang', () => {
  it('menggabungkan baris yang sama persis', () => {
    let k: BarisKeranjang[] = [];
    k = tambahBaris(k, baris('latte', ['lrg', 'shot']));
    k = tambahBaris(k, baris('latte', ['shot', 'lrg'], 2));
    expect(k).toHaveLength(1);
    expect(k[0]!.jumlah).toBe(3);
  });

  it('memisahkan baris dengan pilihan atau catatan berbeda', () => {
    let k: BarisKeranjang[] = [];
    k = tambahBaris(k, baris('latte', ['lrg']));
    k = tambahBaris(k, baris('latte', ['reg']));
    k = tambahBaris(k, baris('latte', ['lrg'], 1, 'kurang manis'));
    k = tambahBaris(k, baris('latte', ['lrg'], 1, ' Kurang Manis '));
    expect(k.map((b) => b.jumlah)).toEqual([1, 1, 2]);
  });

  it('membatasi jumlah sampai 99', () => {
    const k = tambahBaris(tambahBaris([], baris('espresso', [], 60)), baris('espresso', [], 60));
    expect(k[0]!.jumlah).toBe(99);
    expect(ubahJumlah(k, k[0]!.kunci, 500)[0]!.jumlah).toBe(99);
  });

  it('jumlah nol menghapus baris', () => {
    const k = tambahBaris([], baris('espresso'));
    expect(ubahJumlah(k, k[0]!.kunci, 0)).toEqual([]);
    expect(ubahJumlah(k, k[0]!.kunci, 3)[0]!.jumlah).toBe(3);
  });
});

describe('harga dan pilihan', () => {
  it('harga menu mengikuti saluran', () => {
    expect(hargaMenu(latte, langsung.id)).toBe(28_000);
    expect(hargaMenu(latte, gofood.id)).toBe(34_000);
    expect(hargaMenu(espresso, gofood.id)).toBe(18_000);
  });

  it('pilihan menambah harga yang sama di semua saluran', () => {
    expect(hargaDenganPilihan(latte, langsung.id, ['lrg', 'shot'])).toBe(40_000);
    expect(hargaDenganPilihan(latte, gofood.id, ['lrg', 'shot'])).toBe(46_000);
  });

  it('ringkasan pilihan mengikuti urutan menu', () => {
    expect(ringkasPilihan(latte, ['vanila', 'lrg'])).toBe('Large, Sirup vanila');
    expect(ringkasPilihan(espresso, [])).toBe('');
  });

  it('memeriksa pilihan wajib dan pilih satu', () => {
    expect(periksaPilihan(latte, [])).toBe('Pilih ukuran dulu');
    expect(periksaPilihan(latte, ['reg', 'lrg'])).toBe('Ukuran hanya boleh satu');
    expect(periksaPilihan(latte, ['reg', 'shot', 'vanila'])).toBeNull();
    expect(periksaPilihan(espresso, [])).toBeNull();
  });
});

describe('hitung keranjang', () => {
  const k = tambahBaris(tambahBaris([], baris('latte', ['lrg', 'shot'], 2)), baris('espresso'));

  it('menghitung per baris dan total dengan pajak', () => {
    const hasil = hitungKeranjang(k, menu, langsung, 10);
    expect(hasil.baris.map((b) => [b.nama, b.pilihan, b.hargaSatuan, b.total])).toEqual([
      ['Latte', 'Large, Extra shot', 40_000, 80_000],
      ['Espresso', '', 18_000, 18_000],
    ]);
    expect(hasil).toMatchObject({ subtotal: 98_000, pajak: 9_800, total: 107_800, bermasalah: [] });
  });

  it('berganti saluran mengganti harga dan menghapus pajak', () => {
    const hasil = hitungKeranjang(k, menu, gofood, 10);
    expect(hasil).toMatchObject({ subtotal: 110_000, pajak: 0, total: 110_000 });
  });

  it('menandai baris yang menunya habis, hilang, atau pilihannya tidak lagi sah', () => {
    const habis = hitungKeranjang(k, [{ ...latte, habis: true }, espresso], langsung, 0);
    expect(habis.bermasalah).toEqual([k[0]!.kunci]);
    const hilang = hitungKeranjang(k, [latte], langsung, 0);
    expect(hilang.bermasalah).toEqual([k[1]!.kunci]);
    expect(hilang.total).toBe(80_000);
    const tanpaShot = { ...latte, kelompok: [latte.kelompok[0]!] };
    expect(hitungKeranjang(k, [tanpaShot, espresso], langsung, 0).bermasalah).toEqual([k[0]!.kunci]);
  });

  it('keranjang kosong bernilai nol', () => {
    expect(hitungKeranjang([], menu, langsung, 10)).toMatchObject({ subtotal: 0, pajak: 0, total: 0, baris: [] });
  });
});
