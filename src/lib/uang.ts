/**
 * Perhitungan uang untuk pesanan. Semua nilai adalah bilangan bulat rupiah.
 * Server menghitung ulang dengan aturan yang sama saat pesanan dicatat (langkah 4).
 */

export type JenisSaluran = 'langsung' | 'pesan_antar';

export type BarisHitung = {
  /** Harga menu untuk saluran "Langsung". */
  hargaDasar: number;
  /** Harga khusus menu di saluran yang dipilih; kosong berarti memakai harga dasar. */
  hargaSaluran?: number | null;
  /** Tambahan harga dari pilihan yang diambil, sama di semua saluran. */
  hargaPilihan: number[];
  jumlah: number;
};

export type HasilHitung = { subtotal: number; pajak: number; total: number };

function pastikanRupiah(nilai: number, nama: string): void {
  if (!Number.isSafeInteger(nilai) || nilai < 0) {
    throw new RangeError(`${nama} harus bilangan bulat rupiah yang tidak negatif: ${nilai}`);
  }
}

/** Harga satu satuan: harga saluran (atau harga dasar) ditambah semua pilihan. */
export function hargaSatuan(baris: BarisHitung): number {
  const hargaMenu = baris.hargaSaluran ?? baris.hargaDasar;
  pastikanRupiah(hargaMenu, 'Harga menu');
  let satuan = hargaMenu;
  for (const harga of baris.hargaPilihan) {
    pastikanRupiah(harga, 'Harga pilihan');
    satuan += harga;
  }
  return satuan;
}

export function hargaBaris(baris: BarisHitung): number {
  if (!Number.isSafeInteger(baris.jumlah) || baris.jumlah < 1) {
    throw new RangeError(`Jumlah harus bilangan bulat minimal 1: ${baris.jumlah}`);
  }
  return hargaSatuan(baris) * baris.jumlah;
}

/**
 * Pajak dihitung dari subtotal dan dibulatkan ke rupiah terdekat.
 * Pesanan pesan-antar tidak dikenai pajak karena harganya sudah harga akhir.
 */
export function hitungPesanan(
  baris: BarisHitung[],
  pajakPersen: number,
  jenisSaluran: JenisSaluran,
): HasilHitung {
  if (!Number.isFinite(pajakPersen) || pajakPersen < 0 || pajakPersen > 100) {
    throw new RangeError(`Pajak harus antara 0 dan 100 persen: ${pajakPersen}`);
  }
  const subtotal = baris.reduce((jumlah, satu) => jumlah + hargaBaris(satu), 0);
  // Persen dijadikan perseratus-persen bulat dulu supaya hasilnya sama persis dengan hitungan server.
  const pajak =
    jenisSaluran === 'pesan_antar' ? 0 : Math.round((subtotal * Math.round(pajakPersen * 100)) / 10_000);
  return { subtotal, pajak, total: subtotal + pajak };
}

/** Kembalian untuk pembayaran tunai, atau `null` bila uang yang diterima kurang. */
export function kembalian(total: number, uangDiterima: number): number | null {
  pastikanRupiah(total, 'Total');
  pastikanRupiah(uangDiterima, 'Uang diterima');
  return uangDiterima < total ? null : uangDiterima - total;
}

/**
 * Nominal cepat untuk pembayaran tunai: uang pas, lalu pembulatan ke pecahan uang
 * yang lazim dibayarkan pelanggan, paling banyak empat pilihan.
 */
export function nominalCepat(total: number): number[] {
  pastikanRupiah(total, 'Total');
  if (total === 0) return [0];
  const hasil = new Set<number>([total]);
  for (const pecahan of [5_000, 10_000, 20_000, 50_000, 100_000]) {
    hasil.add(Math.ceil(total / pecahan) * pecahan);
  }
  return [...hasil].sort((a, b) => a - b).slice(0, 4);
}
