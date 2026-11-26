import type { BarisKeranjang } from '../kasir/keranjang';

/**
 * Yang diingat HP pelanggan: isi keranjang per QR, dan kunci pesanan yang pernah dibuatnya.
 * Penyimpanan browser bisa ditolak (mode pribadi), jadi setiap akses boleh gagal tanpa merusak halaman.
 */
const KUNCI_PESANAN = 'kopisan:pesanan';
const LAMA_SIMPAN = 12 * 60 * 60_000;

function baca<T>(kunci: string, bawaan: T): T {
  try {
    const isi = window.localStorage.getItem(kunci);
    return isi ? (JSON.parse(isi) as T) : bawaan;
  } catch {
    return bawaan;
  }
}

function tulis(kunci: string, isi: unknown): void {
  try {
    window.localStorage.setItem(kunci, JSON.stringify(isi));
  } catch {
    // Tidak tersimpan: halaman tetap berjalan, hanya tidak ingat setelah dimuat ulang.
  }
}

export const bacaKeranjang = (kode: string): BarisKeranjang[] => baca<BarisKeranjang[]>(`kopisan:keranjang:${kode}`, []);
export const simpanKeranjang = (kode: string, keranjang: BarisKeranjang[]): void => tulis(`kopisan:keranjang:${kode}`, keranjang);

type Catatan = { kunci: string; kode: string; waktu: number };

/** Kunci pesanan yang dibuat dari QR ini dalam 12 jam terakhir. */
export function bacaKunciPesanan(kode: string): string[] {
  const kini = Date.now();
  return baca<Catatan[]>(KUNCI_PESANAN, [])
    .filter((c) => c.kode === kode && kini - c.waktu < LAMA_SIMPAN)
    .map((c) => c.kunci);
}

export function ingatPesanan(kode: string, kunci: string): void {
  const kini = Date.now();
  const lama = baca<Catatan[]>(KUNCI_PESANAN, []).filter((c) => kini - c.waktu < LAMA_SIMPAN && c.kunci !== kunci);
  tulis(KUNCI_PESANAN, [...lama, { kunci, kode, waktu: kini }]);
}

export function lupakanPesanan(kunci: string): void {
  tulis(KUNCI_PESANAN, baca<Catatan[]>(KUNCI_PESANAN, []).filter((c) => c.kunci !== kunci));
}
