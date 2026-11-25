import type { Cabang, Pesanan, Toko } from '../data/jenis';

/**
 * Tempat sambungan printer struk. Bagian lain aplikasi hanya mengenal "cetak struk ini";
 * printer mana yang dipakai, dan tersambung ke tablet mana, diputuskan di sini (tahap 5).
 */
export type DataStruk = { toko: Toko; cabang: Cabang; pesanan: Pesanan };
export type HasilCetak = { dicetak: boolean; pesan?: string };

export interface Pencetak {
  readonly nama: string;
  cetakStruk(data: DataStruk): Promise<HasilCetak>;
}

/** Tanpa printer: struk hanya tampil di layar dan kasir menyebutkan nomornya. */
export const tanpaPrinter: Pencetak = {
  nama: 'Tanpa printer',
  cetakStruk: async () => ({ dicetak: false }),
};

let aktif: Pencetak = tanpaPrinter;

export function pasangPencetak(pencetak: Pencetak): void {
  aktif = pencetak;
}

/** Mencetak lewat printer yang terpasang. Kegagalan mencetak tidak pernah menggagalkan pesanan. */
export async function cetakStruk(data: DataStruk): Promise<HasilCetak> {
  try {
    return await aktif.cetakStruk(data);
  } catch (galat) {
    return { dicetak: false, pesan: galat instanceof Error ? galat.message : 'Printer tidak menjawab' };
  }
}
