import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  admin,
  buatAkun,
  buatTokoUji,
  hapusAkun,
  hapusTokoUji,
  klienTanpaLogin,
  SEMUA_TABEL,
  TABEL_BERTOKO,
  TABEL_PER_CABANG,
  TABEL_TERTUTUP,
  type Akun,
  type TokoUji,
} from './bantuan';

let tokoA: TokoUji;
let tokoB: TokoUji;
let orangLuar: Akun;

beforeAll(async () => {
  [tokoA, tokoB, orangLuar] = await Promise.all([buatTokoUji('A'), buatTokoUji('B'), buatAkun('orang-luar')]);
});

afterAll(async () => {
  await Promise.all([hapusTokoUji(tokoA), hapusTokoUji(tokoB), hapusAkun(orangLuar)]);
});

type Baris = Record<string, unknown>;

/** Baris yang terlihat oleh sebuah klien. Penolakan akses dihitung sebagai tidak melihat apa pun. */
async function baca(klien: SupabaseClient, tabel: string): Promise<Baris[]> {
  const { data } = await klien.from(tabel).select('*');
  return (data ?? []) as Baris[];
}

/** Seluruh isi sebuah toko menurut klien admin, untuk dibandingkan sebelum dan sesudah percobaan. */
async function potret(toko: TokoUji): Promise<string> {
  const hasil: Record<string, string[]> = {};
  const tokoBaris = await admin.from('toko').select('*').eq('id', toko.tokoId);
  hasil.toko = (tokoBaris.data ?? []).map((b) => JSON.stringify(b));
  for (const tabel of TABEL_BERTOKO) {
    const { data, error } = await admin.from(tabel).select('*').eq('toko_id', toko.tokoId);
    if (error) throw new Error(`Gagal memotret ${tabel}: ${error.message}`);
    hasil[tabel] = (data ?? []).map((b) => JSON.stringify(b)).sort();
  }
  const rahasia = await admin.from('rahasia_pengguna').select('*').in('pengguna_id', toko.id.kasir);
  hasil.rahasia_pengguna = (rahasia.data ?? []).map((b) => JSON.stringify(b)).sort();
  const hitung = await admin.from('penghitung_nomor').select('*').in('cabang_id', toko.cabang);
  hasil.penghitung_nomor = (hitung.data ?? []).map((b) => JSON.stringify(b)).sort();
  return JSON.stringify(hasil);
}

/** Perubahan yang dicoba pada setiap tabel. Nilainya sah, sehingga hanya aturan akses yang dapat menolaknya. */
const UBAHAN: Record<(typeof TABEL_BERTOKO)[number], Baris> = {
  cabang: { nama: 'DIBAJAK' },
  pengguna: { nama: 'DIBAJAK' },
  perangkat: { nama: 'DIBAJAK' },
  saluran: { nama: 'DIBAJAK' },
  cara_bayar: { nama: 'DIBAJAK' },
  kategori: { nama: 'DIBAJAK' },
  menu: { harga_dasar: 1 },
  harga_saluran: { harga: 1 },
  ketersediaan_menu: { dijual: false },
  kelompok_pilihan: { nama: 'DIBAJAK' },
  pilihan: { harga: 1 },
  menu_kelompok_pilihan: { urutan: 99 },
  pesanan: { nama_kasir: 'DIBAJAK' },
  baris_pesanan: { catatan: 'DIBAJAK' },
  pembayaran: { nomor_referensi: 'DIBAJAK' },
};

/** Baris baru yang dicoba disisipkan ke toko sasaran. */
function barisBaru(sasaran: TokoUji): Record<string, Baris> {
  const t = sasaran.tokoId;
  const [c1] = sasaran.cabang;
  return {
    cabang: { toko_id: t, nama: 'Cabang Gelap' },
    pengguna: { toko_id: t, nama: 'Kasir Gelap', peran: 'kasir', cabang_id: c1 },
    perangkat: { toko_id: t, cabang_id: c1, nama: 'Tablet Gelap' },
    saluran: { toko_id: t, nama: 'Saluran Gelap', jenis: 'pesan_antar' },
    cara_bayar: { toko_id: t, nama: 'Bayar Gelap', jenis: 'non_tunai' },
    kategori: { toko_id: t, nama: 'Kategori Gelap' },
    menu: { toko_id: t, kategori_id: sasaran.id.kategori, nama: 'Menu Gelap', harga_dasar: 1 },
    harga_saluran: { toko_id: t, menu_id: sasaran.id.menu, saluran_id: sasaran.id.saluranLangsung, harga: 1 },
    kelompok_pilihan: { toko_id: t, nama: 'Kelompok Gelap' },
    pilihan: { toko_id: t, kelompok_id: sasaran.id.kelompok, nama: 'Pilihan Gelap', harga: 1 },
    pesanan: {
      toko_id: t, cabang_id: c1, hari_usaha: '2026-11-23', nomor: 99,
      saluran_id: sasaran.id.saluranLangsung, nama_saluran: 'Langsung', jenis_saluran: 'langsung',
      subtotal: 1, pajak: 0, total: 1, nama_kasir: 'Gelap',
    },
    baris_pesanan: {
      toko_id: t, cabang_id: c1, pesanan_id: sasaran.id.pesanan[0], nama_menu: 'Gelap',
      harga_satuan: 1, jumlah: 1, total_baris: 1,
    },
    rahasia_pengguna: { pengguna_id: sasaran.id.kasir[1], pin_hash: 'gelap' },
    penghitung_nomor: { cabang_id: c1, hari_usaha: '2026-11-24', terakhir: 500 },
  };
}

/** Mencoba mengubah, menghapus, dan menambah data di toko sasaran lewat klien yang diberikan. */
async function serang(klien: SupabaseClient, sasaran: TokoUji): Promise<void> {
  for (const tabel of TABEL_BERTOKO) {
    await klien.from(tabel).update(UBAHAN[tabel]).eq('toko_id', sasaran.tokoId);
    await klien.from(tabel).delete().eq('toko_id', sasaran.tokoId);
  }
  await klien.from('toko').update({ nama: 'DIBAJAK' }).eq('id', sasaran.tokoId);
  await klien.from('toko').delete().eq('id', sasaran.tokoId);
  await klien.from('rahasia_pengguna').update({ pin_hash: 'gelap' }).in('pengguna_id', sasaran.id.kasir);
  await klien.from('rahasia_pengguna').delete().in('pengguna_id', sasaran.id.kasir);
  await klien.from('penghitung_nomor').update({ terakhir: 0 }).in('cabang_id', sasaran.cabang);
  for (const [tabel, baris] of Object.entries(barisBaru(sasaran))) {
    await klien.from(tabel).insert(baris);
  }
}

describe('data uji benar-benar ada', () => {
  it('setiap tabel bertoko berisi data untuk kedua toko', async () => {
    for (const tabel of TABEL_BERTOKO) {
      for (const toko of [tokoA, tokoB]) {
        const { count } = await admin.from(tabel).select('*', { count: 'exact', head: true }).eq('toko_id', toko.tokoId);
        expect(count, `${tabel} toko ${toko.tokoId}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('membaca: pemilik toko', () => {
  it('melihat tokonya sendiri dan bukan toko lain', async () => {
    const baris = await baca(tokoA.pemilik.klien, 'toko');
    expect(baris.map((b) => b.id)).toEqual([tokoA.tokoId]);
  });

  it.each(TABEL_BERTOKO)('%s: hanya baris tokonya', async (tabel) => {
    for (const [toko, lain] of [[tokoA, tokoB], [tokoB, tokoA]] as const) {
      const baris = await baca(toko.pemilik.klien, tabel);
      expect(baris.length, `${tabel}: pemilik harus melihat datanya`).toBeGreaterThan(0);
      expect(baris.every((b) => b.toko_id === toko.tokoId)).toBe(true);
      expect(baris.some((b) => b.toko_id === lain.tokoId)).toBe(false);
    }
  });

  it('melihat kedua cabangnya', async () => {
    const baris = await baca(tokoA.pemilik.klien, 'pesanan');
    expect(new Set(baris.map((b) => b.cabang_id))).toEqual(new Set(tokoA.cabang));
  });
});

describe('membaca: tablet cabang', () => {
  it.each(TABEL_BERTOKO)('%s: tidak ada baris toko lain', async (tabel) => {
    const baris = await baca(tokoA.tablet[0].klien, tabel);
    expect(baris.length, `${tabel}: tablet harus melihat data cabangnya`).toBeGreaterThan(0);
    expect(baris.every((b) => b.toko_id === tokoA.tokoId)).toBe(true);
  });

  it.each(TABEL_PER_CABANG)('%s: hanya baris cabangnya', async (tabel) => {
    for (const urutan of [0, 1] as const) {
      const baris = await baca(tokoA.tablet[urutan].klien, tabel);
      expect(baris.length).toBeGreaterThan(0);
      expect(baris.every((b) => b.cabang_id === tokoA.cabang[urutan])).toBe(true);
    }
  });

  it('melihat hanya cabangnya sendiri di tabel cabang', async () => {
    const baris = await baca(tokoA.tablet[0].klien, 'cabang');
    expect(baris.map((b) => b.id)).toEqual([tokoA.cabang[0]]);
  });

  it('melihat kasir cabangnya dan pemilik tokonya, bukan kasir cabang lain', async () => {
    const baris = await baca(tokoA.tablet[0].klien, 'pengguna');
    expect(new Set(baris.map((b) => b.id))).toEqual(new Set([tokoA.id.kasir[0], tokoA.id.penggunaPemilik]));
  });

  it('melihat hanya barisnya sendiri di tabel perangkat', async () => {
    const baris = await baca(tokoA.tablet[0].klien, 'perangkat');
    expect(baris.map((b) => b.id)).toEqual([tokoA.id.perangkat[0]]);
  });

  it('melihat tokonya sendiri dan bukan toko lain', async () => {
    const baris = await baca(tokoA.tablet[0].klien, 'toko');
    expect(baris.map((b) => b.id)).toEqual([tokoA.tokoId]);
  });
});

describe('membaca: pihak yang tidak berhak', () => {
  it.each(SEMUA_TABEL)('%s: akun tanpa toko tidak melihat apa pun', async (tabel) => {
    expect(await baca(orangLuar.klien, tabel)).toEqual([]);
  });

  it.each(SEMUA_TABEL)('%s: tanpa login tidak melihat apa pun', async (tabel) => {
    expect(await baca(klienTanpaLogin(), tabel)).toEqual([]);
  });

  it.each(TABEL_TERTUTUP)('%s: tertutup juga bagi pemilik toko dan tablet', async (tabel) => {
    expect(await baca(tokoA.pemilik.klien, tabel)).toEqual([]);
    expect(await baca(tokoA.tablet[0].klien, tabel)).toEqual([]);
  });
});

describe('menulis: lintas toko', () => {
  it('pemilik toko A tidak dapat mengubah, menghapus, atau menambah apa pun di toko B', async () => {
    const sebelum = await potret(tokoB);
    await serang(tokoA.pemilik.klien, tokoB);
    expect(await potret(tokoB)).toBe(sebelum);
  });

  it('tablet toko A tidak dapat mengubah apa pun di toko B', async () => {
    const sebelum = await potret(tokoB);
    await serang(tokoA.tablet[0].klien, tokoB);
    expect(await potret(tokoB)).toBe(sebelum);
  });

  it('akun tanpa toko dan tanpa login tidak dapat mengubah apa pun', async () => {
    const sebelum = await potret(tokoB);
    await serang(orangLuar.klien, tokoB);
    await serang(klienTanpaLogin(), tokoB);
    expect(await potret(tokoB)).toBe(sebelum);
  });

  it('pemilik toko A tidak dapat membuat menu yang menunjuk kategori toko B', async () => {
    const { error } = await tokoA.pemilik.klien
      .from('menu')
      .insert({ toko_id: tokoA.tokoId, kategori_id: tokoB.id.kategori, nama: 'Menu Silang', harga_dasar: 1 });
    expect(error).not.toBeNull();
  });

  it('pemilik toko A tidak dapat memindahkan menunya ke toko B', async () => {
    await tokoA.pemilik.klien.from('menu').update({ toko_id: tokoB.tokoId }).eq('id', tokoA.id.menu);
    const { data } = await admin.from('menu').select('toko_id').eq('id', tokoA.id.menu).single();
    expect(data?.toko_id).toBe(tokoA.tokoId);
  });
});

describe('menulis: tablet cabang', () => {
  it('tidak dapat mengubah apa pun secara langsung, termasuk di tokonya sendiri', async () => {
    const sebelum = await potret(tokoA);
    await serang(tokoA.tablet[0].klien, tokoA);
    expect(await potret(tokoA)).toBe(sebelum);
  });
});

describe('menulis: batas pemilik toko di tokonya sendiri', () => {
  const pemilik = () => tokoA.pemilik.klien;

  it('tidak dapat menulis pesanan, baris pesanan, atau pembayaran', async () => {
    const ambil = async () =>
      JSON.stringify(
        await Promise.all(
          (['pesanan', 'baris_pesanan', 'pembayaran'] as const).map(async (tabel) => {
            const { data } = await admin.from(tabel).select('*').eq('toko_id', tokoA.tokoId).order('id');
            return data;
          }),
        ),
      );
    const sebelum = await ambil();
    for (const tabel of ['pesanan', 'baris_pesanan', 'pembayaran'] as const) {
      await pemilik().from(tabel).update(UBAHAN[tabel]).eq('toko_id', tokoA.tokoId);
      await pemilik().from(tabel).delete().eq('toko_id', tokoA.tokoId);
    }
    await pemilik().from('pesanan').insert(barisBaru(tokoA).pesanan!);
    expect(await ambil()).toBe(sebelum);
  });

  it('tidak dapat menonaktifkan atau mengaktifkan tokonya', async () => {
    const { error } = await pemilik().from('toko').update({ aktif: false }).eq('id', tokoA.tokoId);
    expect(error).not.toBeNull();
    const { data } = await admin.from('toko').select('aktif').eq('id', tokoA.tokoId).single();
    expect(data?.aktif).toBe(true);
  });

  it('tidak dapat membuat pemilik toko baru atau menautkan akun ke pengguna', async () => {
    const tambah = await pemilik().from('pengguna').insert({ toko_id: tokoA.tokoId, nama: 'Pemilik Gelap', peran: 'pemilik_toko' });
    expect(tambah.error).not.toBeNull();
    const taut = await pemilik().from('pengguna').update({ akun_id: orangLuar.id }).eq('id', tokoA.id.kasir[0]);
    expect(taut.error).not.toBeNull();
    const { data } = await admin.from('pengguna').select('peran, akun_id').eq('toko_id', tokoA.tokoId);
    expect(data?.filter((b) => b.peran === 'pemilik_toko')).toHaveLength(1);
    expect(data?.some((b) => b.akun_id === orangLuar.id)).toBe(false);
  });

  it('tidak dapat menautkan akun ke perangkat', async () => {
    const { error } = await pemilik().from('perangkat').update({ akun_id: orangLuar.id }).eq('id', tokoA.id.perangkat[0]);
    expect(error).not.toBeNull();
  });

  it('tidak dapat menghapus, mematikan, atau mengubah jenis saluran Langsung dan cara bayar tunai', async () => {
    await pemilik().from('saluran').delete().eq('id', tokoA.id.saluranLangsung);
    await pemilik().from('cara_bayar').delete().eq('id', tokoA.id.tunai);
    const matikan = await pemilik().from('cara_bayar').update({ aktif: false }).eq('id', tokoA.id.tunai);
    expect(matikan.error).not.toBeNull();
    const ubahJenis = await pemilik().from('cara_bayar').update({ jenis: 'non_tunai' }).eq('id', tokoA.id.tunai);
    expect(ubahJenis.error).not.toBeNull();
    const saluran = await admin.from('saluran').select('jenis, aktif').eq('id', tokoA.id.saluranLangsung).single();
    expect(saluran.data).toEqual({ jenis: 'langsung', aktif: true });
    const tunai = await admin.from('cara_bayar').select('jenis, aktif').eq('id', tokoA.id.tunai).single();
    expect(tunai.data).toEqual({ jenis: 'tunai', aktif: true });
  });

  it('tidak dapat menambah saluran Langsung atau cara bayar tunai kedua', async () => {
    const saluran = await pemilik().from('saluran').insert({ toko_id: tokoA.tokoId, nama: 'Langsung 2', jenis: 'langsung' });
    expect(saluran.error).not.toBeNull();
    const tunai = await pemilik().from('cara_bayar').insert({ toko_id: tokoA.tokoId, nama: 'Tunai 2', jenis: 'tunai' });
    expect(tunai.error).not.toBeNull();
  });
});

describe('menulis: yang memang boleh dilakukan pemilik toko', () => {
  const pemilik = () => tokoA.pemilik.klien;

  it('mengubah pengaturan tokonya', async () => {
    const { error } = await pemilik().from('toko').update({ pajak_persen: 10, warna_utama: '#225577' }).eq('id', tokoA.tokoId);
    expect(error).toBeNull();
    const { data } = await admin.from('toko').select('pajak_persen, warna_utama').eq('id', tokoA.tokoId).single();
    expect(Number(data?.pajak_persen)).toBe(10);
    expect(data?.warna_utama).toBe('#225577');
  });

  it('menambah kategori dan menu, mengubah harga, lalu menghapusnya', async () => {
    const kategori = await pemilik().from('kategori').insert({ toko_id: tokoA.tokoId, nama: 'Teh' }).select().single();
    expect(kategori.error).toBeNull();
    const menu = await pemilik()
      .from('menu')
      .insert({ toko_id: tokoA.tokoId, kategori_id: kategori.data!.id, nama: 'Teh Tarik', harga_dasar: 20_000 })
      .select()
      .single();
    expect(menu.error).toBeNull();
    const ubah = await pemilik().from('menu').update({ harga_dasar: 22_000 }).eq('id', menu.data!.id).select().single();
    expect(ubah.data?.harga_dasar).toBe(22_000);
    const harga = await pemilik()
      .from('harga_saluran')
      .insert({ toko_id: tokoA.tokoId, menu_id: menu.data!.id, saluran_id: tokoA.id.saluranAntar, harga: 26_000 });
    expect(harga.error).toBeNull();
    expect((await pemilik().from('menu').delete().eq('id', menu.data!.id)).error).toBeNull();
    expect((await pemilik().from('kategori').delete().eq('id', kategori.data!.id)).error).toBeNull();
  });

  it('menambah kasir, cabang, tablet, saluran, dan cara bayar', async () => {
    const cabang = await pemilik().from('cabang').insert({ toko_id: tokoA.tokoId, nama: 'Cabang 3', zona_waktu: 'WIT' }).select().single();
    expect(cabang.error).toBeNull();
    const kasir = await pemilik()
      .from('pengguna')
      .insert({ toko_id: tokoA.tokoId, nama: 'Kasir Baru', peran: 'kasir', cabang_id: cabang.data!.id });
    expect(kasir.error).toBeNull();
    const tablet = await pemilik().from('perangkat').insert({ toko_id: tokoA.tokoId, cabang_id: cabang.data!.id, nama: 'Tablet Baru' });
    expect(tablet.error).toBeNull();
    const saluran = await pemilik().from('saluran').insert({ toko_id: tokoA.tokoId, nama: 'GrabFood', jenis: 'pesan_antar' });
    expect(saluran.error).toBeNull();
    const bayar = await pemilik().from('cara_bayar').insert({ toko_id: tokoA.tokoId, nama: 'Transfer', jenis: 'non_tunai' });
    expect(bayar.error).toBeNull();
  });

  it('menandai menu habis di salah satu cabangnya', async () => {
    const { error } = await pemilik()
      .from('ketersediaan_menu')
      .update({ habis: true })
      .eq('menu_id', tokoA.id.menu)
      .eq('cabang_id', tokoA.cabang[1]);
    expect(error).toBeNull();
    const { data } = await admin
      .from('ketersediaan_menu')
      .select('habis')
      .eq('menu_id', tokoA.id.menu)
      .eq('cabang_id', tokoA.cabang[1])
      .single();
    expect(data?.habis).toBe(true);
  });
});

describe('akun yang dinonaktifkan kehilangan akses', () => {
  it('tablet yang dimatikan tidak lagi melihat pesanan', async () => {
    expect((await baca(tokoB.tablet[1].klien, 'pesanan')).length).toBeGreaterThan(0);
    await admin.from('perangkat').update({ aktif: false }).eq('id', tokoB.id.perangkat[1]);
    for (const tabel of ['toko', ...TABEL_BERTOKO.filter((t) => t !== 'perangkat')]) {
      expect(await baca(tokoB.tablet[1].klien, tabel), tabel).toEqual([]);
    }
  });

  it('toko yang dinonaktifkan menutup akses pemilik dan tabletnya', async () => {
    await admin.from('toko').update({ aktif: false }).eq('id', tokoB.tokoId);
    for (const tabel of ['toko', ...TABEL_BERTOKO.filter((t) => t !== 'perangkat')]) {
      expect(await baca(tokoB.pemilik.klien, tabel), `pemilik ${tabel}`).toEqual([]);
      expect(await baca(tokoB.tablet[0].klien, tabel), `tablet ${tabel}`).toEqual([]);
    }
    const sebelum = await potret(tokoB);
    await serang(tokoB.pemilik.klien, tokoB);
    expect(await potret(tokoB)).toBe(sebelum);
  });
});
