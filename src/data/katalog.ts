import { supabase } from './supabase';
import type { CaraBayar, Katalog, Kategori, KelompokKatalog, MenuKatalog, Saluran } from './jenis';

/** Memuat menu, pilihan, harga per saluran, dan ketersediaan untuk satu cabang. */
export async function muatKatalog(cabangId: string): Promise<Katalog> {
  const [kategori, menu, kelompok, pilihan, pasangan, harga, tersedia, saluran, caraBayar] = await Promise.all([
    supabase.from('kategori').select('id, nama, urutan').eq('aktif', true).order('urutan').order('nama'),
    supabase.from('menu').select('id, nama, kategori_id, harga_dasar, urutan').eq('aktif', true).order('urutan').order('nama'),
    supabase.from('kelompok_pilihan').select('id, nama, wajib, pilih_banyak, urutan'),
    supabase.from('pilihan').select('id, kelompok_id, nama, harga, urutan').eq('aktif', true).order('urutan').order('nama'),
    supabase.from('menu_kelompok_pilihan').select('menu_id, kelompok_id, urutan').order('urutan'),
    supabase.from('harga_saluran').select('menu_id, saluran_id, harga'),
    supabase.from('ketersediaan_menu').select('menu_id, dijual, habis').eq('cabang_id', cabangId),
    supabase.from('saluran').select('id, nama, jenis, urutan').eq('aktif', true).order('urutan').order('nama'),
    supabase.from('cara_bayar').select('id, nama, jenis, urutan').eq('aktif', true).order('urutan').order('nama'),
  ]);
  const galat = [kategori, menu, kelompok, pilihan, pasangan, harga, tersedia, saluran, caraBayar].find((j) => j.error)?.error;
  if (galat) throw new Error(galat.message);

  const kelompokMenurutId = new Map<string, KelompokKatalog>();
  for (const k of kelompok.data ?? []) {
    kelompokMenurutId.set(k.id, { id: k.id, nama: k.nama, wajib: k.wajib, pilih_banyak: k.pilih_banyak, pilihan: [] });
  }
  for (const p of pilihan.data ?? []) {
    kelompokMenurutId.get(p.kelompok_id)?.pilihan.push({ id: p.id, nama: p.nama, harga: p.harga });
  }

  const ketersediaan = new Map((tersedia.data ?? []).map((t) => [t.menu_id, t]));
  const kategoriAktif = new Set((kategori.data ?? []).map((k) => k.id));

  const daftarMenu: MenuKatalog[] = [];
  for (const m of menu.data ?? []) {
    if (!kategoriAktif.has(m.kategori_id)) continue;
    const status = ketersediaan.get(m.id);
    if (status && !status.dijual) continue;
    daftarMenu.push({
      id: m.id,
      nama: m.nama,
      kategori_id: m.kategori_id,
      harga_dasar: m.harga_dasar,
      hargaSaluran: Object.fromEntries((harga.data ?? []).filter((h) => h.menu_id === m.id).map((h) => [h.saluran_id, h.harga])),
      kelompok: (pasangan.data ?? [])
        .filter((p) => p.menu_id === m.id)
        .map((p) => kelompokMenurutId.get(p.kelompok_id))
        // Kelompok tanpa pilihan aktif tidak ditampilkan dan tidak dituntut server.
        .filter((k): k is KelompokKatalog => k !== undefined && k.pilihan.length > 0),
      habis: status?.habis ?? false,
    });
  }

  const adaMenu = new Set(daftarMenu.map((m) => m.kategori_id));
  return {
    kategori: ((kategori.data ?? []) as Kategori[]).filter((k) => adaMenu.has(k.id)),
    menu: daftarMenu,
    saluran: (saluran.data ?? []) as Saluran[],
    caraBayar: (caraBayar.data ?? []) as CaraBayar[],
  };
}
