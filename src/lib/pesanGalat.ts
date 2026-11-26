/** Menerjemahkan kode galat dari server menjadi kalimat untuk kasir dan pemilik toko. */
const PESAN: Record<string, string> = {
  sesi_tidak_sah: 'Sesi sudah berakhir. Masukkan PIN lagi.',
  bukan_pemilik_toko: 'Tindakan ini hanya untuk pemilik toko.',
  wewenang_habis: 'Bagian pemilik toko sudah terkunci. Masukkan PIN pemilik lagi.',
  perangkat_tidak_terdaftar: 'Tablet ini belum terdaftar di cabang mana pun.',
  pengguna_tidak_ditemukan: 'Pengguna tidak ditemukan.',
  pin_tidak_sah: 'PIN harus 4 sampai 6 angka.',
  kode_tidak_sah: 'Kode pendaftaran salah atau sudah kedaluwarsa.',
  belum_masuk: 'Anda belum masuk.',
  total_tidak_cocok: 'Harga berubah. Periksa ulang pesanan lalu coba lagi.',
  menu_tidak_tersedia: 'Ada menu yang sudah tidak tersedia.',
  menu_habis: 'Ada menu yang habis.',
  pilihan_tidak_sah: 'Ada pilihan yang tidak sah.',
  pilihan_wajib_kosong: 'Ada pilihan wajib yang belum diisi.',
  pilihan_terlalu_banyak: 'Pilihan ini hanya boleh satu.',
  keranjang_tidak_sah: 'Isi pesanan tidak sah.',
  saluran_tidak_sah: 'Saluran penjualan tidak tersedia.',
  cara_bayar_tidak_sah: 'Cara bayar tidak tersedia.',
  pembayaran_tidak_sah: 'Data pembayaran tidak sah.',
  uang_kurang: 'Uang yang diterima kurang dari total.',
  pesanan_tidak_ditemukan: 'Pesanan tidak ditemukan.',
  pesanan_sudah_dibatalkan: 'Pesanan ini sudah dibatalkan.',
  bukan_hari_ini: 'Pesanan dari hari sebelumnya hanya dapat diubah pemilik toko.',
  alasan_wajib: 'Alasan pembatalan wajib diisi.',
  perangkat_tidak_ditemukan: 'Tablet tidak ditemukan.',
  pesan_sendiri_tutup: 'Pemesanan dari meja ini sedang tidak tersedia. Silakan pesan di kasir.',
  terlalu_ramai: 'Kedai sedang sangat ramai. Coba sebentar lagi atau pesan di kasir.',
  pesanan_kedaluwarsa: 'Pesanan ini sudah kedaluwarsa. Minta pelanggan memesan lagi.',
  'Invalid login credentials': 'Email atau kata sandi salah.',
  'New password should be different from the old password.': 'Kata sandi baru harus berbeda dari yang lama.',
  'Anonymous sign-ins are disabled': 'Pendaftaran tablet belum diaktifkan di server. Hubungi pengelola aplikasi.',
};

export function pesanGalat(galat: unknown): string {
  const teks =
    typeof galat === 'string'
      ? galat
      : galat && typeof galat === 'object' && 'message' in galat
        ? String((galat as { message: unknown }).message)
        : '';
  if (PESAN[teks]) return PESAN[teks];
  if (/^Password should (be|contain)|weak password|password is known to be weak/i.test(teks)) {
    return 'Kata sandi terlalu lemah. Pakai yang lebih panjang dan tidak mudah ditebak.';
  }
  // Pesan yang sudah berupa kalimat untuk pengguna diteruskan apa adanya.
  if (/^Foto |^Berkas |^Jendela cetak/.test(teks)) return teks;
  if (/fetch|network/i.test(teks)) return 'Tidak dapat terhubung ke server. Periksa sambungan internet.';
  if (/perangkat_akun_id_fkey/.test(teks)) return 'Sesi perangkat ini sudah tidak berlaku. Muat ulang halaman lalu coba lagi.';
  if (/violates foreign key constraint/.test(teks)) return 'Tidak dapat dihapus karena masih dipakai. Matikan saja supaya tidak tampil lagi.';
  if (/cabang_kode_unik/.test(teks)) return 'Awalan itu sudah dipakai cabang lain di toko ini. Pilih awalan yang berbeda.';
  if (/saluran_satu_langsung|cara_bayar_satu_tunai/.test(teks)) return 'Setiap toko hanya punya satu saluran Langsung dan satu cara bayar tunai.';
  if (/row-level security|permission denied/.test(teks)) return 'Tindakan ini hanya untuk pemilik toko. Bila bagian pemilik terkunci, masukkan PIN lagi.';
  return teks ? `Terjadi kesalahan: ${teks}` : 'Terjadi kesalahan.';
}
