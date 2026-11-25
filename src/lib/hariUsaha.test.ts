import { describe, expect, it } from 'vitest';
import { hariUsaha } from './hariUsaha';

/** Waktu setempat WIB ditulis dengan selisih +07:00, dan seterusnya. */
const pada = (teks: string) => new Date(teks);

describe('hari usaha', () => {
  it('siang hari masuk tanggal yang sama', () => {
    expect(hariUsaha(pada('2026-11-23T13:00:00+07:00'), 'WIB')).toBe('2026-11-23');
  });

  it('pukul 03.59 masih hari usaha kemarin', () => {
    expect(hariUsaha(pada('2026-11-24T03:59:59+07:00'), 'WIB')).toBe('2026-11-23');
  });

  it('pukul 04.00 sudah hari usaha baru', () => {
    expect(hariUsaha(pada('2026-11-24T04:00:00+07:00'), 'WIB')).toBe('2026-11-24');
  });

  it('lewat tengah malam tetap hari usaha yang sama', () => {
    expect(hariUsaha(pada('2026-11-24T00:30:00+07:00'), 'WIB')).toBe('2026-11-23');
  });

  it('saat yang sama dapat jatuh di hari usaha berbeda menurut zona waktu', () => {
    const saat = pada('2026-11-23T20:30:00Z'); // 03.30 WIB, 04.30 WITA, 05.30 WIT
    expect(hariUsaha(saat, 'WIB')).toBe('2026-11-23');
    expect(hariUsaha(saat, 'WITA')).toBe('2026-11-24');
    expect(hariUsaha(saat, 'WIT')).toBe('2026-11-24');
  });

  it('batas pukul 04.00 berlaku di WITA dan WIT', () => {
    expect(hariUsaha(pada('2026-11-24T03:59:59+08:00'), 'WITA')).toBe('2026-11-23');
    expect(hariUsaha(pada('2026-11-24T04:00:00+08:00'), 'WITA')).toBe('2026-11-24');
    expect(hariUsaha(pada('2026-11-24T03:59:59+09:00'), 'WIT')).toBe('2026-11-23');
    expect(hariUsaha(pada('2026-11-24T04:00:00+09:00'), 'WIT')).toBe('2026-11-24');
  });

  it('jam pergantian 0 berarti berganti tepat tengah malam', () => {
    expect(hariUsaha(pada('2026-11-23T23:59:59+07:00'), 'WIB', 0)).toBe('2026-11-23');
    expect(hariUsaha(pada('2026-11-24T00:00:00+07:00'), 'WIB', 0)).toBe('2026-11-24');
  });

  it('melewati pergantian bulan dan tahun', () => {
    expect(hariUsaha(pada('2027-01-01T02:00:00+07:00'), 'WIB')).toBe('2026-12-31');
  });

  it.each([-1, 24, 4.5])('menolak jam pergantian %s', (jam) => {
    expect(() => hariUsaha(pada('2026-11-23T13:00:00+07:00'), 'WIB', jam)).toThrow(RangeError);
  });

  it('menolak waktu yang tidak sah', () => {
    expect(() => hariUsaha(new Date('bukan tanggal'), 'WIB')).toThrow(RangeError);
  });
});
