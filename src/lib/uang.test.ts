import { describe, expect, it } from 'vitest';
import { hargaBaris, hargaSatuan, hitungPesanan, kembalian, nominalCepat, type BarisHitung } from './uang';

const latte: BarisHitung = { hargaDasar: 28_000, hargaPilihan: [6_000, 2_000], jumlah: 1 };
const americano: BarisHitung = { hargaDasar: 22_000, hargaPilihan: [], jumlah: 2 };

describe('harga baris', () => {
  it('menjumlahkan harga dasar dan pilihan', () => {
    expect(hargaSatuan(latte)).toBe(36_000);
  });

  it('mengalikan dengan jumlah', () => {
    expect(hargaBaris(americano)).toBe(44_000);
  });

  it('memakai harga saluran bila ada, dengan tambahan pilihan yang sama', () => {
    expect(hargaSatuan({ ...latte, hargaSaluran: 34_000 })).toBe(42_000);
  });

  it('memakai harga dasar bila harga saluran kosong', () => {
    expect(hargaSatuan({ ...latte, hargaSaluran: null })).toBe(36_000);
  });

  it('menerima harga saluran nol sebagai harga yang sah', () => {
    expect(hargaSatuan({ ...latte, hargaSaluran: 0 })).toBe(8_000);
  });

  it.each([0, -1, 1.5, Number.NaN])('menolak jumlah %s', (jumlah) => {
    expect(() => hargaBaris({ ...latte, jumlah })).toThrow(RangeError);
  });

  it('menolak harga pecahan atau negatif', () => {
    expect(() => hargaSatuan({ ...latte, hargaDasar: 28_000.5 })).toThrow(RangeError);
    expect(() => hargaSatuan({ ...latte, hargaPilihan: [-1] })).toThrow(RangeError);
  });
});

describe('hitung pesanan', () => {
  it('tanpa pajak: total sama dengan subtotal', () => {
    expect(hitungPesanan([latte, americano], 0, 'langsung')).toEqual({
      subtotal: 80_000,
      pajak: 0,
      total: 80_000,
    });
  });

  it('pajak 10 persen dari subtotal', () => {
    expect(hitungPesanan([latte, americano], 10, 'langsung')).toEqual({
      subtotal: 80_000,
      pajak: 8_000,
      total: 88_000,
    });
  });

  it('membulatkan pajak pecahan ke rupiah terdekat', () => {
    const baris: BarisHitung = { hargaDasar: 18_500, hargaPilihan: [], jumlah: 1 };
    // 18.500 x 11% = 2.035 tepat; 18.505 x 11% = 2.035,55 dibulatkan ke 2.036
    expect(hitungPesanan([baris], 11, 'langsung').pajak).toBe(2_035);
    expect(hitungPesanan([{ ...baris, hargaDasar: 18_505 }], 11, 'langsung').pajak).toBe(2_036);
  });

  it('menerima persen pajak pecahan', () => {
    expect(hitungPesanan([americano], 2.5, 'langsung').pajak).toBe(1_100);
  });

  it('pesan-antar tidak dikenai pajak', () => {
    const baris = [{ ...latte, hargaSaluran: 34_000 }];
    expect(hitungPesanan(baris, 10, 'pesan_antar')).toEqual({
      subtotal: 42_000,
      pajak: 0,
      total: 42_000,
    });
  });

  it('keranjang kosong bernilai nol', () => {
    expect(hitungPesanan([], 10, 'langsung')).toEqual({ subtotal: 0, pajak: 0, total: 0 });
  });

  it.each([-1, 101, Number.NaN])('menolak pajak %s persen', (persen) => {
    expect(() => hitungPesanan([latte], persen, 'langsung')).toThrow(RangeError);
  });
});

describe('kembalian', () => {
  it('uang pas menghasilkan nol', () => {
    expect(kembalian(80_000, 80_000)).toBe(0);
  });

  it('uang lebih menghasilkan selisihnya', () => {
    expect(kembalian(80_000, 100_000)).toBe(20_000);
  });

  it('uang kurang menghasilkan null', () => {
    expect(kembalian(80_000, 79_999)).toBeNull();
  });

  it('menolak nilai pecahan atau negatif', () => {
    expect(() => kembalian(80_000, 100_000.5)).toThrow(RangeError);
    expect(() => kembalian(-1, 100_000)).toThrow(RangeError);
  });
});

describe('nominal cepat', () => {
  it('menawarkan uang pas dan pembulatan ke pecahan uang', () => {
    expect(nominalCepat(34_000)).toEqual([34_000, 35_000, 40_000, 50_000]);
    expect(nominalCepat(80_000)).toEqual([80_000, 100_000]);
    expect(nominalCepat(107_800)).toEqual([107_800, 110_000, 120_000, 150_000]);
  });

  it('tidak mengulang nominal yang sama', () => {
    expect(nominalCepat(100_000)).toEqual([100_000]);
    expect(nominalCepat(50_000)).toEqual([50_000, 60_000, 100_000]);
  });

  it('total nol hanya menawarkan nol', () => {
    expect(nominalCepat(0)).toEqual([0]);
  });
});
