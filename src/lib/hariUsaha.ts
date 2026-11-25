/**
 * Hari usaha: tanggal yang dipakai untuk nomor pesanan dan ringkasan.
 * Hari usaha berganti pada jam yang diatur toko (bawaan 04.00) menurut zona waktu cabang,
 * sehingga cabang yang buka lewat tengah malam tidak berganti hari di tengah jam buka.
 */

export type ZonaWaktu = 'WIB' | 'WITA' | 'WIT';

/** Indonesia tidak memakai waktu musim panas, jadi selisihnya tetap. */
const SELISIH_JAM: Record<ZonaWaktu, number> = { WIB: 7, WITA: 8, WIT: 9 };

export const JAM_GANTI_HARI_BAWAAN = 4;

const SATU_JAM = 3_600_000;

/** Mengembalikan hari usaha dalam bentuk `YYYY-MM-DD`. */
export function hariUsaha(
  waktu: Date,
  zonaWaktu: ZonaWaktu,
  jamGantiHari: number = JAM_GANTI_HARI_BAWAAN,
): string {
  if (Number.isNaN(waktu.getTime())) {
    throw new RangeError('Waktu tidak sah');
  }
  if (!Number.isInteger(jamGantiHari) || jamGantiHari < 0 || jamGantiHari > 23) {
    throw new RangeError(`Jam pergantian hari harus bilangan bulat 0 sampai 23: ${jamGantiHari}`);
  }
  const digeser = new Date(waktu.getTime() + (SELISIH_JAM[zonaWaktu] - jamGantiHari) * SATU_JAM);
  return digeser.toISOString().slice(0, 10);
}
