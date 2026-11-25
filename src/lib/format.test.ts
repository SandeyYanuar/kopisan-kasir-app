import { describe, expect, it } from 'vitest';
import { formatAngka, formatNomorPesanan, formatRupiah, nomorTampil } from './format';

describe('format angka dan rupiah', () => {
  it.each([
    [0, '0'],
    [500, '500'],
    [1_000, '1.000'],
    [28_000, '28.000'],
    [1_250_000, '1.250.000'],
    [-20_000, '-20.000'],
  ])('%i menjadi %s', (nilai, teks) => {
    expect(formatAngka(nilai)).toBe(teks);
  });

  it('menambahkan Rp di depan', () => {
    expect(formatRupiah(28_000)).toBe('Rp 28.000');
    expect(formatRupiah(-20_000)).toBe('-Rp 20.000');
  });

  it('menolak nilai pecahan', () => {
    expect(() => formatAngka(28_000.5)).toThrow(RangeError);
  });
});

describe('format nomor pesanan', () => {
  it.each([
    [1, '001'],
    [12, '012'],
    [999, '999'],
    [1_000, '1000'],
  ])('%i menjadi %s', (nomor, teks) => {
    expect(formatNomorPesanan(nomor)).toBe(teks);
  });

  it.each([0, -1, 1.5])('menolak nomor %s', (nomor) => {
    expect(() => formatNomorPesanan(nomor)).toThrow(RangeError);
  });
});

describe('nomor pesanan dengan awalan cabang', () => {
  it('menaruh awalan di depan dengan tanda hubung', () => {
    expect(formatNomorPesanan(7, 'K')).toBe('K-007');
    expect(formatNomorPesanan(1000, 'DPS')).toBe('DPS-1000');
  });

  it('awalan kosong berarti tanpa awalan', () => {
    expect(formatNomorPesanan(7, '')).toBe('007');
  });

  it('nomor tampil mengambil awalan dari pesanan, juga pesanan lama yang belum punya awalan', () => {
    expect(nomorTampil({ nomor: 12, kode_cabang: 'K' })).toBe('K-012');
    expect(nomorTampil({ nomor: 12, kode_cabang: '' })).toBe('012');
    expect(nomorTampil({ nomor: 12 })).toBe('012');
    expect(nomorTampil({ nomor: 12, kode_cabang: null })).toBe('012');
  });
});
