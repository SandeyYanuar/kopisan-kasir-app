/**
 * Tempat sambungan penyedia pembayaran untuk pesan sendiri. Halaman pelanggan hanya bertanya
 * "apa yang harus kutampilkan supaya pesanan ini dibayar?". Sambungan sungguhan (Midtrans,
 * Xendit, atau lainnya) ditambahkan di sini tanpa mengubah halaman pelanggan.
 *
 * Di server, pintunya satu: fungsi `private.tandai_lunas`. Penyedia sungguhan memanggilnya dari
 * pemberitahuan pembayarannya; sekarang yang memanggil adalah konfirmasi kasir.
 */
export type PermintaanBayarDaring = { total: number; kodePesanan: string };

export type TampilanBayar =
  /** Belum ada sambungan: pelanggan menunjukkan layar ke kasir, dan kasir yang menyatakan lunas. */
  | { jenis: 'tunjukkan_ke_kasir'; gambarQris: string | null; keteranganQris: string | null }
  /** Penyedia sungguhan: QR senilai total, yang lunas dengan sendirinya. */
  | { jenis: 'qr_dinamis'; isiQr: string };

export interface PenyediaBayarDaring {
  readonly nama: string;
  tampilan(permintaan: PermintaanBayarDaring): Promise<TampilanBayar>;
}

/** Gambar contoh, bukan QRIS sungguhan. Ganti dengan QRIS akun layanan bila sudah ada. */
const QRIS_CONTOH = '/qris-contoh.svg';

export const penyediaManual: PenyediaBayarDaring = {
  nama: 'Manual',
  tampilan: async () => ({
    jenis: 'tunjukkan_ke_kasir',
    gambarQris: QRIS_CONTOH,
    keteranganQris: 'Contoh QRIS. Pembayaran daring belum tersambung.',
  }),
};

let aktif: PenyediaBayarDaring = penyediaManual;

export function pasangPenyediaBayar(penyedia: PenyediaBayarDaring): void {
  aktif = penyedia;
}

export function tampilanBayar(permintaan: PermintaanBayarDaring): Promise<TampilanBayar> {
  return aktif.tampilan(permintaan);
}
