/** Angka rupiah dengan titik pemisah ribuan, tanpa desimal: `28000` menjadi `28.000`. */
export function formatAngka(nilai: number): string {
  if (!Number.isSafeInteger(nilai)) {
    throw new RangeError(`Nilai rupiah harus bilangan bulat: ${nilai}`);
  }
  const angka = Math.abs(nilai).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return nilai < 0 ? `-${angka}` : angka;
}

/** `28000` menjadi `Rp 28.000`. */
export function formatRupiah(nilai: number): string {
  const angka = formatAngka(nilai);
  return nilai < 0 ? `-Rp ${angka.slice(1)}` : `Rp ${angka}`;
}

/**
 * Nomor pesanan minimal tiga angka: `7` menjadi `007`, `1000` tetap `1000`.
 * Dengan awalan cabang (misalnya `K`) hasilnya `K-007`; awalan kosong berarti tanpa awalan.
 */
export function formatNomorPesanan(nomor: number, kodeCabang = ''): string {
  if (!Number.isSafeInteger(nomor) || nomor < 1) {
    throw new RangeError(`Nomor pesanan harus bilangan bulat minimal 1: ${nomor}`);
  }
  const angka = nomor.toString().padStart(3, '0');
  return kodeCabang ? `${kodeCabang}-${angka}` : angka;
}

/** Nomor pesanan seperti yang ditampilkan ke kasir dan pelanggan, lengkap dengan awalan cabangnya. */
export function nomorTampil(pesanan: { nomor: number; kode_cabang?: string | null }): string {
  return formatNomorPesanan(pesanan.nomor, pesanan.kode_cabang ?? '');
}
