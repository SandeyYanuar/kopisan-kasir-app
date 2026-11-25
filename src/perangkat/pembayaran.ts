import type { CaraBayar } from '../data/jenis';

/**
 * Tempat sambungan mesin EDC. Bagian lain aplikasi hanya mengenal "minta pembayaran sebesar ini".
 * Sambungan otomatis ke mesin dari bank ditambahkan di sini (tahap 5).
 */
export type PermintaanBayar = { jumlah: number; caraBayar: CaraBayar };

export type HasilBayar =
  /** Tidak ada sambungan ke mesin: kasir memproses di mesin lalu menekan "Pembayaran berhasil". */
  | { status: 'konfirmasi_kasir' }
  | { status: 'berhasil'; nomorReferensi?: string }
  | { status: 'gagal'; pesan: string };

export interface TerminalPembayaran {
  readonly nama: string;
  mintaPembayaran(permintaan: PermintaanBayar): Promise<HasilBayar>;
}

export const terminalManual: TerminalPembayaran = {
  nama: 'Manual',
  mintaPembayaran: async () => ({ status: 'konfirmasi_kasir' }),
};

let aktif: TerminalPembayaran = terminalManual;

export function pasangTerminal(terminal: TerminalPembayaran): void {
  aktif = terminal;
}

export async function mintaPembayaran(permintaan: PermintaanBayar): Promise<HasilBayar> {
  try {
    return await aktif.mintaPembayaran(permintaan);
  } catch (galat) {
    return { status: 'gagal', pesan: galat instanceof Error ? galat.message : 'Mesin EDC tidak menjawab' };
  }
}
