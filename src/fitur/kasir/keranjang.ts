import { hargaSatuan, hitungPesanan, type BarisHitung, type HasilHitung } from '../../lib/uang';
import type { MenuKatalog, Saluran } from '../../data/jenis';

/** Satu baris di keranjang. Harga tidak disimpan; dihitung dari katalog dan saluran yang dipilih. */
export type BarisKeranjang = {
  kunci: string;
  menuId: string;
  pilihanIds: string[];
  catatan: string;
  jumlah: number;
};

export const JUMLAH_MAKS = 99;

function kunciBaris(menuId: string, pilihanIds: string[], catatan: string): string {
  return [menuId, [...pilihanIds].sort().join(','), catatan.trim().toLowerCase()].join('|');
}

/** Menambah ke keranjang; baris dengan menu, pilihan, dan catatan yang sama digabung. */
export function tambahBaris(
  keranjang: BarisKeranjang[],
  baru: { menuId: string; pilihanIds: string[]; catatan: string; jumlah: number },
): BarisKeranjang[] {
  const kunci = kunciBaris(baru.menuId, baru.pilihanIds, baru.catatan);
  const ada = keranjang.find((b) => b.kunci === kunci);
  if (ada) {
    return keranjang.map((b) => (b.kunci === kunci ? { ...b, jumlah: Math.min(JUMLAH_MAKS, b.jumlah + baru.jumlah) } : b));
  }
  return [
    ...keranjang,
    { kunci, menuId: baru.menuId, pilihanIds: baru.pilihanIds, catatan: baru.catatan.trim(), jumlah: Math.min(JUMLAH_MAKS, baru.jumlah) },
  ];
}

/** Mengubah jumlah sebuah baris; jumlah nol atau kurang menghapus barisnya. */
export function ubahJumlah(keranjang: BarisKeranjang[], kunci: string, jumlah: number): BarisKeranjang[] {
  if (jumlah <= 0) return keranjang.filter((b) => b.kunci !== kunci);
  return keranjang.map((b) => (b.kunci === kunci ? { ...b, jumlah: Math.min(JUMLAH_MAKS, jumlah) } : b));
}

/** Harga menu di sebuah saluran, belum termasuk pilihan. */
export function hargaMenu(menu: MenuKatalog, saluranId: string): number {
  return menu.hargaSaluran[saluranId] ?? menu.harga_dasar;
}

function barisHitung(menu: MenuKatalog, saluranId: string, pilihanIds: string[], jumlah: number): BarisHitung {
  const semuaPilihan = menu.kelompok.flatMap((k) => k.pilihan);
  return {
    hargaDasar: menu.harga_dasar,
    hargaSaluran: menu.hargaSaluran[saluranId] ?? null,
    hargaPilihan: pilihanIds.map((id) => semuaPilihan.find((p) => p.id === id)?.harga ?? 0),
    jumlah,
  };
}

/** Harga satu satuan menu dengan pilihan tertentu di sebuah saluran. */
export function hargaDenganPilihan(menu: MenuKatalog, saluranId: string, pilihanIds: string[]): number {
  return hargaSatuan(barisHitung(menu, saluranId, pilihanIds, 1));
}

/** Nama pilihan yang diambil, berurutan seperti di menu: "Large, Extra shot". */
export function ringkasPilihan(menu: MenuKatalog, pilihanIds: string[]): string {
  return menu.kelompok
    .flatMap((k) => k.pilihan)
    .filter((p) => pilihanIds.includes(p.id))
    .map((p) => p.nama)
    .join(', ');
}

/** Pesan bila pilihan belum lengkap atau berlebih; `null` bila sah. */
export function periksaPilihan(menu: MenuKatalog, pilihanIds: string[]): string | null {
  for (const kelompok of menu.kelompok) {
    const dipilih = kelompok.pilihan.filter((p) => pilihanIds.includes(p.id)).length;
    if (kelompok.wajib && dipilih === 0) return `Pilih ${kelompok.nama.toLowerCase()} dulu`;
    if (!kelompok.pilih_banyak && dipilih > 1) return `${kelompok.nama} hanya boleh satu`;
  }
  return null;
}

export type BarisTampil = BarisKeranjang & {
  nama: string;
  pilihan: string;
  hargaSatuan: number;
  total: number;
};

export type KeranjangTampil = HasilHitung & {
  baris: BarisTampil[];
  /** Baris yang menunya sudah tidak ada di katalog, habis, atau pilihannya tidak lagi sah. */
  bermasalah: string[];
};

/** Menghitung keranjang untuk saluran dan pajak tertentu, dengan aturan yang sama seperti server. */
export function hitungKeranjang(
  keranjang: BarisKeranjang[],
  menu: MenuKatalog[],
  saluran: Saluran,
  pajakPersen: number,
): KeranjangTampil {
  const baris: BarisTampil[] = [];
  const hitung: BarisHitung[] = [];
  const bermasalah: string[] = [];
  for (const b of keranjang) {
    const m = menu.find((satu) => satu.id === b.menuId);
    const pilihanSah = m ? m.kelompok.flatMap((k) => k.pilihan).map((p) => p.id) : [];
    if (!m || m.habis || b.pilihanIds.some((id) => !pilihanSah.includes(id)) || periksaPilihan(m, b.pilihanIds)) {
      bermasalah.push(b.kunci);
    }
    if (!m) {
      baris.push({ ...b, nama: 'Menu tidak tersedia', pilihan: '', hargaSatuan: 0, total: 0 });
      continue;
    }
    const satu = barisHitung(m, saluran.id, b.pilihanIds.filter((id) => pilihanSah.includes(id)), b.jumlah);
    hitung.push(satu);
    const satuan = hargaSatuan(satu);
    baris.push({ ...b, nama: m.nama, pilihan: ringkasPilihan(m, b.pilihanIds), hargaSatuan: satuan, total: satuan * b.jumlah });
  }
  return { baris, bermasalah, ...hitungPesanan(hitung, pajakPersen, saluran.jenis) };
}
