import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  admin,
  buatAkun,
  buatTokoUji,
  hapusAkun,
  hapusTokoUji,
  klienDenganKepala,
  type Akun,
  type TokoUji,
} from './bantuan';

const PIN_KASIR = '1234';
const PIN_PEMILIK = '987654';

let toko: TokoUji;
let tokoLain: TokoUji;
let tabletBaru: Akun;
/** Token sesi kasir cabang 1 di tablet 1, dan kasir cabang 2 di tablet 2. */
let sesiKasir1: string;
let sesiKasir2: string;
let sesiKasirLain: string;
/** Menu tanpa pilihan, untuk pesanan sederhana. */
let menuPolos: string;
let pilihanEkstra: string;

type Jawaban = { data: any; error: { message: string; details?: string } | null };

async function atur(tabel: string, isi: Record<string, unknown>, kolom: string, nilai: string) {
  const { error } = await admin.from(tabel).update(isi).eq(kolom, nilai);
  if (error) throw new Error(`Gagal mengubah ${tabel}: ${error.message}`);
}

async function bukaSesi(klien: SupabaseClient, penggunaId: string, pin: string): Promise<Jawaban> {
  return klien.rpc('buka_sesi', { p_pengguna_id: penggunaId, p_pin: pin });
}

type Pesan = {
  klien?: SupabaseClient;
  token?: string;
  kunci?: string;
  saluran?: string;
  baris?: unknown;
  total: number;
  caraBayar?: string | null;
  uang?: number | null;
  referensi?: string | null;
  nomorLayanan?: string | null;
};

/** Memanggil catat_pesanan; bawaannya pesanan tunai di tablet 1 oleh kasir 1. */
async function catat(p: Pesan): Promise<Jawaban> {
  return (p.klien ?? toko.tablet[0].klien).rpc('catat_pesanan', {
    p_token: p.token ?? sesiKasir1,
    p_kunci_permintaan: p.kunci ?? randomUUID(),
    p_saluran_id: p.saluran ?? toko.id.saluranLangsung,
    p_baris: p.baris ?? [{ menu_id: menuPolos, jumlah: 1 }],
    p_total_tampil: p.total,
    p_cara_bayar_id: p.caraBayar === undefined ? toko.id.tunai : p.caraBayar,
    p_uang_diterima: p.uang === undefined ? p.total : p.uang,
    p_nomor_referensi: p.referensi ?? null,
    p_nomor_pesanan_layanan: p.nomorLayanan ?? null,
  });
}

async function jumlahPesanan(cabangId: string): Promise<number> {
  const { count } = await admin.from('pesanan').select('*', { count: 'exact', head: true }).eq('cabang_id', cabangId);
  return count ?? 0;
}

beforeAll(async () => {
  [toko, tokoLain, tabletBaru] = await Promise.all([buatTokoUji('F'), buatTokoUji('G'), buatAkun('tablet-baru')]);

  // Mulai dari cabang tanpa pesanan, supaya nomor dapat diperiksa dari 001.
  for (const t of [toko, tokoLain]) {
    await admin.from('pesanan').delete().eq('toko_id', t.tokoId);
    await admin.from('penghitung_nomor').delete().in('cabang_id', t.cabang);
    await admin.from('ketersediaan_menu').delete().eq('toko_id', t.tokoId);
  }

  const polos = await admin
    .from('menu')
    .insert({ toko_id: toko.tokoId, kategori_id: toko.id.kategori, nama: 'Americano', harga_dasar: 22_000 })
    .select()
    .single();
  menuPolos = polos.data!.id;

  // Kelompok kedua pada Latte: tambahan, boleh lebih dari satu, tidak wajib.
  const kelompok = await admin
    .from('kelompok_pilihan')
    .insert({ toko_id: toko.tokoId, nama: 'Tambahan', pilih_banyak: true, wajib: false, urutan: 1 })
    .select()
    .single();
  const ekstra = await admin
    .from('pilihan')
    .insert({ toko_id: toko.tokoId, kelompok_id: kelompok.data!.id, nama: 'Extra shot', harga: 5_000 })
    .select()
    .single();
  pilihanEkstra = ekstra.data!.id;
  await admin.from('menu_kelompok_pilihan').insert({
    toko_id: toko.tokoId, menu_id: toko.id.menu, kelompok_id: kelompok.data!.id, urutan: 1,
  });
  // Pilihan kedua di kelompok "Ukuran" (pilih satu, wajib).
  await admin.from('pilihan').insert({ toko_id: toko.tokoId, kelompok_id: toko.id.kelompok, nama: 'Regular', harga: 0 });

  for (const [id, pin] of [
    [toko.id.kasir[0], PIN_KASIR],
    [toko.id.kasir[1], PIN_KASIR],
    [toko.id.penggunaPemilik, PIN_PEMILIK],
    [tokoLain.id.kasir[0], PIN_KASIR],
  ] as const) {
    const { error } = await admin.rpc('atur_pin', { p_pengguna_id: id, p_pin: pin });
    if (error) throw new Error(`Gagal mengatur PIN: ${error.message}`);
  }

  sesiKasir1 = (await bukaSesi(toko.tablet[0].klien, toko.id.kasir[0], PIN_KASIR)).data.token;
  sesiKasir2 = (await bukaSesi(toko.tablet[1].klien, toko.id.kasir[1], PIN_KASIR)).data.token;
  sesiKasirLain = (await bukaSesi(tokoLain.tablet[0].klien, tokoLain.id.kasir[0], PIN_KASIR)).data.token;
  if (!sesiKasir1 || !sesiKasir2 || !sesiKasirLain) throw new Error('Gagal membuka sesi kasir');
});

afterAll(async () => {
  await Promise.all([hapusTokoUji(toko), hapusTokoUji(tokoLain), hapusAkun(tabletBaru)]);
});

describe('PIN dan sesi', () => {
  it('PIN tersimpan teracak, bukan sebagai teks', async () => {
    const { data } = await admin.from('rahasia_pengguna').select('pin_hash').eq('pengguna_id', toko.id.kasir[0]).single();
    expect(data?.pin_hash).not.toContain(PIN_KASIR);
    expect(data?.pin_hash).toMatch(/^\$2[aby]\$/);
  });

  it('token sesi tidak tersimpan apa adanya', async () => {
    const { data } = await admin.from('sesi_pin').select('token_hash').eq('pengguna_id', toko.id.kasir[0]);
    expect(JSON.stringify(data)).not.toContain(sesiKasir1);
  });

  it('PIN benar menghasilkan sesi atas nama kasirnya', async () => {
    const { data, error } = await bukaSesi(toko.tablet[0].klien, toko.id.kasir[0], PIN_KASIR);
    expect(error).toBeNull();
    expect(data.token).toMatch(/^[0-9a-f]{64}$/);
    expect(data).toMatchObject({ pengguna_id: toko.id.kasir[0], peran: 'kasir' });
  });

  it('tablet tidak dapat membuka sesi untuk kasir cabang lain atau toko lain', async () => {
    expect((await bukaSesi(toko.tablet[0].klien, toko.id.kasir[1], PIN_KASIR)).error).not.toBeNull();
    expect((await bukaSesi(toko.tablet[0].klien, tokoLain.id.kasir[0], PIN_KASIR)).error).not.toBeNull();
  });

  it('akun pemilik toko dan akun tanpa tablet tidak dapat membuka sesi tablet', async () => {
    expect((await bukaSesi(toko.pemilik.klien, toko.id.kasir[0], PIN_KASIR)).error).not.toBeNull();
    expect((await bukaSesi(tabletBaru.klien, toko.id.kasir[0], PIN_KASIR)).error).not.toBeNull();
  });

  it('token sesi tidak berlaku di tablet lain', async () => {
    const { error } = await catat({ klien: toko.tablet[1].klien, token: sesiKasir1, total: 22_000 });
    expect(error?.message).toBe('sesi_tidak_sah');
  });

  it('lima kali PIN salah mengunci, dan PIN benar pun ditolak selama terkunci', async () => {
    const kasir = toko.id.kasir[1];
    for (let sisa = 4; sisa >= 1; sisa--) {
      const { data } = await bukaSesi(toko.tablet[1].klien, kasir, '0000');
      expect(data).toEqual({ galat: 'pin_salah', sisa_percobaan: sisa });
    }
    expect((await bukaSesi(toko.tablet[1].klien, kasir, '0000')).data.galat).toBe('terkunci');
    expect((await bukaSesi(toko.tablet[1].klien, kasir, PIN_KASIR)).data.galat).toBe('terkunci');
    // Kunci dibuka lagi untuk pengujian berikutnya.
    await atur('rahasia_pengguna', { terkunci_sampai: null, gagal_berturut: 0 }, 'pengguna_id', kasir);
    expect((await bukaSesi(toko.tablet[1].klien, kasir, PIN_KASIR)).data.token).toBeTruthy();
  });

  it('PIN benar setelah beberapa kali salah mengembalikan hitungan ke nol', async () => {
    await bukaSesi(toko.tablet[0].klien, toko.id.kasir[0], '0000');
    await bukaSesi(toko.tablet[0].klien, toko.id.kasir[0], PIN_KASIR);
    const { data } = await admin.from('rahasia_pengguna').select('gagal_berturut').eq('pengguna_id', toko.id.kasir[0]).single();
    expect(data?.gagal_berturut).toBe(0);
  });

  it('PIN harus 4 sampai 6 angka, dan kasir tidak dapat mengatur PIN', async () => {
    const buruk = await toko.pemilik.klien.rpc('atur_pin', { p_pengguna_id: toko.id.kasir[0], p_pin: '12a4' });
    expect(buruk.error?.message).toBe('pin_tidak_sah');
    const kasir = await toko.tablet[0].klien.rpc('atur_pin', {
      p_pengguna_id: toko.id.kasir[0], p_pin: '5555', p_token: sesiKasir1,
    });
    expect(kasir.error?.message).toBe('bukan_pemilik_toko');
    const silang = await tokoLain.pemilik.klien.rpc('atur_pin', { p_pengguna_id: toko.id.kasir[0], p_pin: '5555' });
    expect(silang.error).not.toBeNull();
    expect((await bukaSesi(toko.tablet[0].klien, toko.id.kasir[0], PIN_KASIR)).data.token).toBeTruthy();
  });
});

describe('mencatat pesanan', () => {
  it('pesanan tunai sederhana: nomor, total, baris, dan kembalian', async () => {
    const { data, error } = await catat({ total: 22_000, uang: 50_000 });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      nomor: 1, status: 'sedang_dibuat', subtotal: 22_000, pajak: 0, total: 22_000,
      nama_saluran: 'Langsung', kasir_id: toko.id.kasir[0], cabang_id: toko.cabang[0],
    });
    expect(data.baris).toHaveLength(1);
    expect(data.baris[0]).toMatchObject({ nama_menu: 'Americano', harga_satuan: 22_000, jumlah: 1, total_baris: 22_000 });
    expect(data.pembayaran).toMatchObject({
      nama_cara_bayar: 'Tunai', jenis_cara_bayar: 'tunai', jumlah: 22_000, uang_diterima: 50_000, kembalian: 28_000,
    });
  });

  it('menghitung pilihan dan mengunci nama serta harganya', async () => {
    const { data: pilihan } = await admin.from('pilihan').select('id, nama').eq('kelompok_id', toko.id.kelompok);
    const large = pilihan!.find((p) => p.nama === 'Large')!.id;
    const { data, error } = await catat({
      baris: [
        { menu_id: toko.id.menu, jumlah: 2, pilihan_ids: [large, pilihanEkstra], catatan: '  kurang manis  ' },
        { menu_id: menuPolos, jumlah: 1 },
      ],
      total: (28_000 + 6_000 + 5_000) * 2 + 22_000,
    });
    expect(error).toBeNull();
    expect(data.baris[0]).toMatchObject({ nama_menu: 'Latte', harga_satuan: 39_000, jumlah: 2, total_baris: 78_000, catatan: 'kurang manis' });
    expect(data.baris[0].pilihan.map((p: { nama: string; harga: number }) => [p.nama, p.harga])).toEqual([
      ['Large', 6_000],
      ['Extra shot', 5_000],
    ]);
    // Harga menu berubah setelah transaksi: riwayat tidak ikut berubah.
    await atur('menu', { harga_dasar: 30_000 }, 'id', toko.id.menu);
    const { data: baris } = await admin.from('baris_pesanan').select('harga_satuan').eq('pesanan_id', data.id).order('urutan');
    expect(baris![0]!.harga_satuan).toBe(39_000);
    await atur('menu', { harga_dasar: 28_000 }, 'id', toko.id.menu);
  });

  it('menolak total yang tidak cocok dengan hitungan server, tanpa memakai nomor', async () => {
    const sebelum = await jumlahPesanan(toko.cabang[0]);
    const { error } = await catat({ total: 1_000, uang: 50_000 });
    expect(error?.message).toBe('total_tidak_cocok');
    expect(error?.details).toBe('22000');
    expect(await jumlahPesanan(toko.cabang[0])).toBe(sebelum);
    const berikut = await catat({ total: 22_000 });
    expect(berikut.data.nomor).toBe(sebelum + 1);
  });

  it('menolak uang tunai yang kurang', async () => {
    expect((await catat({ total: 22_000, uang: 21_999 })).error?.message).toBe('uang_kurang');
  });

  it('pembayaran non-tunai tidak punya uang diterima dan menyimpan nomor referensi', async () => {
    const { data, error } = await catat({ total: 22_000, caraBayar: toko.id.qris, uang: null, referensi: ' REF-1 ' });
    expect(error).toBeNull();
    expect(data.pembayaran).toMatchObject({ jenis_cara_bayar: 'non_tunai', uang_diterima: null, kembalian: null, nomor_referensi: 'REF-1' });
    expect((await catat({ total: 22_000, caraBayar: toko.id.qris, uang: 22_000 })).error?.message).toBe('pembayaran_tidak_sah');
  });

  it('menolak cara bayar yang mati, kosong, atau milik toko lain', async () => {
    expect((await catat({ total: 22_000, caraBayar: null, uang: null })).error?.message).toBe('cara_bayar_tidak_sah');
    expect((await catat({ total: 22_000, caraBayar: tokoLain.id.tunai })).error?.message).toBe('cara_bayar_tidak_sah');
    await atur('cara_bayar', { aktif: false }, 'id', toko.id.qris);
    expect((await catat({ total: 22_000, caraBayar: toko.id.qris, uang: null })).error?.message).toBe('cara_bayar_tidak_sah');
    await atur('cara_bayar', { aktif: true }, 'id', toko.id.qris);
  });

  it('menolak menu toko lain, menu mati, dan saluran toko lain', async () => {
    expect((await catat({ baris: [{ menu_id: tokoLain.id.menu, jumlah: 1 }], total: 28_000 })).error?.message).toBe('menu_tidak_tersedia');
    expect((await catat({ saluran: tokoLain.id.saluranLangsung, total: 22_000 })).error?.message).toBe('saluran_tidak_sah');
    await atur('menu', { aktif: false }, 'id', menuPolos);
    expect((await catat({ total: 22_000 })).error?.message).toBe('menu_tidak_tersedia');
    await atur('menu', { aktif: true }, 'id', menuPolos);
  });

  it('menolak keranjang kosong dan jumlah yang tidak sah', async () => {
    expect((await catat({ baris: [], total: 0 })).error?.message).toBe('keranjang_tidak_sah');
    for (const jumlah of [0, -1, 1.5, 1000, '2; drop table pesanan']) {
      const { error } = await catat({ baris: [{ menu_id: menuPolos, jumlah }], total: 22_000 });
      expect(error?.message, String(jumlah)).toBe('keranjang_tidak_sah');
    }
  });

  it('menegakkan aturan pilihan: wajib, pilih satu, kembar, dan pilihan menu lain', async () => {
    const { data: pilihan } = await admin.from('pilihan').select('id, nama').eq('kelompok_id', toko.id.kelompok);
    const large = pilihan!.find((p) => p.nama === 'Large')!.id;
    const regular = pilihan!.find((p) => p.nama === 'Regular')!.id;
    const pesan = (ids: string[]) => catat({ baris: [{ menu_id: toko.id.menu, jumlah: 1, pilihan_ids: ids }], total: 28_000 });
    expect((await pesan([])).error?.message).toBe('pilihan_wajib_kosong');
    expect((await pesan([large, regular])).error?.message).toBe('pilihan_terlalu_banyak');
    expect((await pesan([regular, regular])).error?.message).toBe('pilihan_tidak_sah');
    expect((await pesan([regular, tokoLain.id.pilihan])).error?.message).toBe('pilihan_tidak_sah');
    expect((await catat({ baris: [{ menu_id: menuPolos, jumlah: 1, pilihan_ids: [regular] }], total: 22_000 })).error?.message).toBe('pilihan_tidak_sah');
    expect((await pesan([regular])).error).toBeNull();
  });

  it('pajak dihitung server dari subtotal dan dibulatkan', async () => {
    await atur('toko', { pajak_persen: 11 }, 'id', toko.tokoId);
    await atur('menu', { harga_dasar: 18_505 }, 'id', menuPolos);
    const { data, error } = await catat({ total: 18_505 + 2_036, uang: 25_000 });
    expect(error).toBeNull();
    expect(data).toMatchObject({ subtotal: 18_505, pajak: 2_036, total: 20_541 });
    expect((await catat({ total: 18_505 })).error?.message).toBe('total_tidak_cocok');
    await atur('menu', { harga_dasar: 22_000 }, 'id', menuPolos);
  });

  it('pesan-antar memakai harga khusus, tanpa pajak dan tanpa pembayaran', async () => {
    const { data: pilihan } = await admin.from('pilihan').select('id, nama').eq('kelompok_id', toko.id.kelompok);
    const large = pilihan!.find((p) => p.nama === 'Large')!.id;
    const { data, error } = await catat({
      saluran: toko.id.saluranAntar,
      baris: [
        { menu_id: toko.id.menu, jumlah: 1, pilihan_ids: [large] },
        { menu_id: menuPolos, jumlah: 1 },
      ],
      total: 34_000 + 6_000 + 22_000,
      caraBayar: null,
      uang: null,
      nomorLayanan: 'GF-123',
    });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      nama_saluran: 'GoFood', jenis_saluran: 'pesan_antar', subtotal: 62_000, pajak: 0, total: 62_000,
      nomor_pesanan_layanan: 'GF-123', pembayaran: null,
    });
    const denganBayar = await catat({ saluran: toko.id.saluranAntar, total: 22_000, caraBayar: toko.id.tunai, uang: 22_000 });
    expect(denganBayar.error?.message).toBe('pembayaran_tidak_sah');
    await atur('toko', { pajak_persen: 0 }, 'id', toko.tokoId);
  });

  it('menu yang habis atau tidak dijual di cabang ini ditolak, cabang lain tidak terpengaruh', async () => {
    const tandai = await toko.tablet[0].klien.rpc('tandai_habis', { p_token: sesiKasir1, p_menu_id: menuPolos, p_habis: true });
    expect(tandai.error).toBeNull();
    const habis = await catat({ total: 22_000 });
    expect(habis.error?.message).toBe('menu_habis');
    const cabangLain = await catat({ klien: toko.tablet[1].klien, token: sesiKasir2, total: 22_000 });
    expect(cabangLain.error).toBeNull();
    await toko.tablet[0].klien.rpc('tandai_habis', { p_token: sesiKasir1, p_menu_id: menuPolos, p_habis: false });
    expect((await catat({ total: 22_000 })).error).toBeNull();
    const silang = await toko.tablet[0].klien.rpc('tandai_habis', { p_token: sesiKasir1, p_menu_id: tokoLain.id.menu, p_habis: true });
    expect(silang.error?.message).toBe('menu_tidak_tersedia');
  });

  it('permintaan yang dikirim ulang tidak membuat pesanan kedua', async () => {
    const kunci = randomUUID();
    const sebelum = await jumlahPesanan(toko.cabang[0]);
    const hasil = await Promise.all([1, 2, 3, 4, 5].map(() => catat({ kunci, total: 22_000 })));
    expect(hasil.every((h) => h.error === null)).toBe(true);
    expect(new Set(hasil.map((h) => h.data.id)).size).toBe(1);
    expect(await jumlahPesanan(toko.cabang[0])).toBe(sebelum + 1);
  });

  it('tanpa sesi yang sah tidak ada pesanan', async () => {
    expect((await catat({ token: 'token-palsu', total: 22_000 })).error?.message).toBe('sesi_tidak_sah');
    expect((await catat({ klien: toko.pemilik.klien, total: 22_000 })).error?.message).toBe('sesi_tidak_sah');
    await atur('sesi_pin', { kedaluwarsa_pada: new Date(Date.now() - 1000).toISOString() }, 'pengguna_id', tokoLain.id.kasir[0]);
    const kedaluwarsa = await tokoLain.tablet[0].klien.rpc('catat_pesanan', {
      p_token: sesiKasirLain, p_kunci_permintaan: randomUUID(), p_saluran_id: tokoLain.id.saluranLangsung,
      p_baris: [{ menu_id: tokoLain.id.menu, jumlah: 1, pilihan_ids: [tokoLain.id.pilihan] }],
      p_total_tampil: 34_000, p_cara_bayar_id: tokoLain.id.tunai, p_uang_diterima: 34_000,
    });
    expect(kedaluwarsa.error?.message).toBe('sesi_tidak_sah');
  });
});

describe('nomor pesanan', () => {
  it('lima puluh pesanan bersamaan dari dua tablet mendapat nomor berurutan tanpa kembar dan tanpa lompatan', async () => {
    // Tablet kedua di cabang 1, didaftarkan lewat kode seperti tablet sungguhan.
    const baris = await toko.pemilik.klien
      .from('perangkat')
      .insert({ toko_id: toko.tokoId, cabang_id: toko.cabang[0], nama: 'Tablet Kedua' })
      .select()
      .single();
    expect(baris.error).toBeNull();
    const kode = await toko.pemilik.klien.rpc('buat_kode_perangkat', { p_perangkat_id: baris.data!.id });
    expect(kode.data).toMatch(/^[0-9A-F]{10}$/);
    const pakai = await tabletBaru.klien.rpc('pakai_kode_perangkat', { p_kode: ` ${String(kode.data).toLowerCase()} ` });
    expect(pakai.error).toBeNull();
    expect(pakai.data).toMatchObject({ cabang_id: toko.cabang[0], toko_id: toko.tokoId });
    const sesiBaru = (await bukaSesi(tabletBaru.klien, toko.id.kasir[0], PIN_KASIR)).data.token;
    expect(sesiBaru).toBeTruthy();

    const sebelum = await jumlahPesanan(toko.cabang[0]);
    const hasil = await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        i % 2 === 0
          ? catat({ total: 22_000 })
          : catat({ klien: tabletBaru.klien, token: sesiBaru, total: 22_000 }),
      ),
    );
    expect(hasil.filter((h) => h.error).map((h) => h.error?.message)).toEqual([]);
    const nomorBaru = hasil.map((h) => h.data.nomor as number).sort((a, b) => a - b);
    expect(nomorBaru).toEqual(Array.from({ length: 50 }, (_, i) => sebelum + 1 + i));

    const { data: semua } = await admin.from('pesanan').select('nomor, hari_usaha').eq('cabang_id', toko.cabang[0]);
    expect(new Set(semua!.map((p) => p.hari_usaha)).size).toBe(1);
    expect(semua!.map((p) => p.nomor).sort((a, b) => a - b)).toEqual(Array.from({ length: sebelum + 50 }, (_, i) => i + 1));
  }, 120_000);

  it('setiap cabang punya urutan nomornya sendiri', async () => {
    const { data: cabang2 } = await admin.from('pesanan').select('nomor').eq('cabang_id', toko.cabang[1]);
    expect(cabang2!.map((p) => p.nomor).sort((a, b) => a - b)).toEqual(cabang2!.map((_, i) => i + 1));
    expect(cabang2!.length).toBeLessThan(await jumlahPesanan(toko.cabang[0]));
  });

  it('kode pendaftaran tablet hanya sekali pakai, dan kode salah ditolak', async () => {
    const { data: perangkat } = await admin.from('perangkat').select('id').eq('nama', 'Tablet Kedua').eq('toko_id', toko.tokoId).single();
    const kode = await toko.pemilik.klien.rpc('buat_kode_perangkat', { p_perangkat_id: perangkat!.id });
    expect((await tokoLain.tablet[1].klien.rpc('pakai_kode_perangkat', { p_kode: 'SALAH12345' })).error?.message).toBe('kode_tidak_sah');
    expect((await tabletBaru.klien.rpc('pakai_kode_perangkat', { p_kode: kode.data })).error).toBeNull();
    expect((await tokoLain.tablet[1].klien.rpc('pakai_kode_perangkat', { p_kode: kode.data })).error?.message).toBe('kode_tidak_sah');
    const kasir = await toko.tablet[0].klien.rpc('buat_kode_perangkat', { p_perangkat_id: perangkat!.id, p_token: sesiKasir1 });
    expect(kasir.error?.message).toBe('bukan_pemilik_toko');
    const silang = await tokoLain.pemilik.klien.rpc('buat_kode_perangkat', { p_perangkat_id: perangkat!.id });
    expect(silang.error?.message).toBe('perangkat_tidak_ditemukan');
  });
});

describe('status pesanan', () => {
  const ubah = (klien: SupabaseClient, token: string, id: string, status: string): Promise<Jawaban> =>
    klien.rpc('ubah_status_pesanan', { p_token: token, p_pesanan_id: id, p_status: status }) as unknown as Promise<Jawaban>;

  it('jadi, diambil, lalu diurungkan kembali', async () => {
    const { data: pesanan } = await catat({ total: 22_000 });
    const t = toko.tablet[0].klien;
    const jadi = await ubah(t, sesiKasir1, pesanan.id, 'siap_diambil');
    expect(jadi.data).toMatchObject({ status: 'siap_diambil', diambil_pada: null });
    expect(jadi.data.jadi_pada).toBeTruthy();
    const diambil = await ubah(t, sesiKasir1, pesanan.id, 'sudah_diambil');
    expect(diambil.data.status).toBe('sudah_diambil');
    expect(diambil.data.diambil_pada).toBeTruthy();
    const urung = await ubah(t, sesiKasir1, pesanan.id, 'siap_diambil');
    expect(urung.data).toMatchObject({ status: 'siap_diambil', diambil_pada: null, jadi_pada: jadi.data.jadi_pada });
    const awal = await ubah(t, sesiKasir1, pesanan.id, 'sedang_dibuat');
    expect(awal.data).toMatchObject({ status: 'sedang_dibuat', jadi_pada: null, diambil_pada: null });
  });

  it('kasir tidak dapat mengubah pesanan cabang lain, memberi status batal, atau mengubah pesanan hari lain', async () => {
    const { data: pesanan } = await catat({ total: 22_000 });
    expect((await ubah(toko.tablet[1].klien, sesiKasir2, pesanan.id, 'siap_diambil')).error?.message).toBe('pesanan_tidak_ditemukan');
    expect((await ubah(toko.tablet[0].klien, sesiKasir1, pesanan.id, 'dibatalkan')).error?.message).toBe('status_tidak_sah');
    await atur('pesanan', { hari_usaha: '2020-01-01', nomor: 900 }, 'id', pesanan.id);
    expect((await ubah(toko.tablet[0].klien, sesiKasir1, pesanan.id, 'siap_diambil')).error?.message).toBe('bukan_hari_ini');
    await admin.from('pesanan').delete().eq('id', pesanan.id);
  });
});

describe('pembatalan dan wewenang pemilik toko', () => {
  const batal = (klien: SupabaseClient, id: string, alasan: string, token?: string): Promise<Jawaban> =>
    klien.rpc('batalkan_pesanan', { p_pesanan_id: id, p_alasan: alasan, p_token: token ?? null }) as unknown as Promise<Jawaban>;

  it('pemilik toko membatalkan dari akunnya sendiri dengan alasan; data tidak dihapus', async () => {
    const { data: pesanan } = await catat({ total: 22_000 });
    expect((await batal(toko.pemilik.klien, pesanan.id, '   ')).error?.message).toBe('alasan_wajib');
    const { data, error } = await batal(toko.pemilik.klien, pesanan.id, 'Salah pesanan');
    expect(error).toBeNull();
    expect(data).toMatchObject({ status: 'dibatalkan', alasan_batal: 'Salah pesanan', dibatalkan_oleh: toko.id.penggunaPemilik, total: 22_000 });
    expect(data.baris).toHaveLength(1);
    expect((await batal(toko.pemilik.klien, pesanan.id, 'Lagi')).error?.message).toBe('pesanan_sudah_dibatalkan');
    const status = await toko.tablet[0].klien.rpc('ubah_status_pesanan', { p_token: sesiKasir1, p_pesanan_id: pesanan.id, p_status: 'siap_diambil' });
    expect(status.error?.message).toBe('pesanan_sudah_dibatalkan');
  });

  it('kasir, tablet tanpa sesi pemilik, dan pemilik toko lain tidak dapat membatalkan', async () => {
    const { data: pesanan } = await catat({ total: 22_000 });
    expect((await batal(toko.tablet[0].klien, pesanan.id, 'Coba', sesiKasir1)).error?.message).toBe('bukan_pemilik_toko');
    expect((await batal(toko.tablet[0].klien, pesanan.id, 'Coba')).error?.message).toBe('bukan_pemilik_toko');
    expect((await batal(tokoLain.pemilik.klien, pesanan.id, 'Coba')).error?.message).toBe('pesanan_tidak_ditemukan');
    const { data } = await admin.from('pesanan').select('status').eq('id', pesanan.id).single();
    expect(data?.status).toBe('sedang_dibuat');
  });

  it('PIN pemilik di tablet membuka wewenang pemilik selama lima menit, lalu terkunci lagi', async () => {
    const tablet = toko.tablet[0];
    const sesi = (await bukaSesi(tablet.klien, toko.id.penggunaPemilik, PIN_PEMILIK)).data;
    expect(sesi).toMatchObject({ peran: 'pemilik_toko' });
    const sisa = new Date(sesi.wewenang_sampai).getTime() - Date.now();
    expect(sisa).toBeGreaterThan(4 * 60_000);
    expect(sisa).toBeLessThan(6 * 60_000);

    // Dengan token: pembatalan dan perubahan menu dari tablet diterima.
    const { data: pesanan } = await catat({ total: 22_000 });
    expect((await batal(tablet.klien, pesanan.id, 'Dibatalkan pemilik di tablet', sesi.token)).error).toBeNull();

    const sebagaiPemilik = await klienDenganKepala(tablet, { 'x-sesi-pemilik': sesi.token });
    const ubah = await sebagaiPemilik.from('menu').update({ harga_dasar: 23_000 }).eq('id', menuPolos).select();
    expect(ubah.data).toHaveLength(1);
    const lihat = await sebagaiPemilik.from('pesanan').select('cabang_id');
    expect(new Set(lihat.data!.map((p) => p.cabang_id))).toEqual(new Set(toko.cabang));

    // Tanpa token di kepala permintaan, tablet yang sama tetap hanya tablet.
    const tanpa = await tablet.klien.from('menu').update({ harga_dasar: 1 }).eq('id', menuPolos).select();
    expect(tanpa.data ?? []).toHaveLength(0);
    // Token sesi kasir di kepala permintaan tidak memberi wewenang pemilik.
    const sebagaiKasir = await klienDenganKepala(tablet, { 'x-sesi-pemilik': sesiKasir1 });
    expect((await sebagaiKasir.from('menu').update({ harga_dasar: 1 }).eq('id', menuPolos).select()).data ?? []).toHaveLength(0);
    // Token pemilik dipakai dari tablet lain tidak berlaku.
    const tabletLain = await klienDenganKepala(toko.tablet[1], { 'x-sesi-pemilik': sesi.token });
    expect((await tabletLain.from('menu').update({ harga_dasar: 1 }).eq('id', menuPolos).select()).data ?? []).toHaveLength(0);

    // Perpanjangan berhasil selama wewenang masih berlaku.
    expect((await tablet.klien.rpc('perpanjang_sesi', { p_token: sesi.token })).error).toBeNull();

    // Setelah lima menit berlalu, wewenang pemilik hilang tetapi sesi masih dapat dipakai sebagai kasir.
    await atur('sesi_pin', { wewenang_sampai: new Date(Date.now() - 1000).toISOString() }, 'pengguna_id', toko.id.penggunaPemilik);
    expect((await sebagaiPemilik.from('menu').update({ harga_dasar: 1 }).eq('id', menuPolos).select()).data ?? []).toHaveLength(0);
    const { data: lagi } = await catat({ token: sesi.token, total: 23_000 });
    expect(lagi).toMatchObject({ kasir_id: toko.id.penggunaPemilik, total: 23_000 });
    expect((await batal(tablet.klien, lagi.id, 'Terlambat', sesi.token)).error?.message).toBe('bukan_pemilik_toko');
    expect((await tablet.klien.rpc('perpanjang_sesi', { p_token: sesi.token })).error?.message).toBe('wewenang_habis');

    const { data: menu } = await admin.from('menu').select('harga_dasar').eq('id', menuPolos).single();
    expect(menu?.harga_dasar).toBe(23_000);
  });

  it('menutup sesi membuat tokennya tidak berlaku', async () => {
    const sesi = (await bukaSesi(toko.tablet[0].klien, toko.id.kasir[0], PIN_KASIR)).data;
    expect((await catat({ token: sesi.token, total: 23_000 })).error).toBeNull();
    await toko.tablet[0].klien.rpc('tutup_sesi', { p_token: sesi.token });
    expect((await catat({ token: sesi.token, total: 23_000 })).error?.message).toBe('sesi_tidak_sah');
  });

  it('PIN baru mengakhiri sesi lama pengguna itu', async () => {
    const sesi = (await bukaSesi(toko.tablet[1].klien, toko.id.kasir[1], PIN_KASIR)).data;
    const { error } = await toko.pemilik.klien.rpc('atur_pin', { p_pengguna_id: toko.id.kasir[1], p_pin: '4321' });
    expect(error).toBeNull();
    const lama = await catat({ klien: toko.tablet[1].klien, token: sesi.token, total: 23_000 });
    expect(lama.error?.message).toBe('sesi_tidak_sah');
    expect((await bukaSesi(toko.tablet[1].klien, toko.id.kasir[1], '4321')).data.token).toBeTruthy();
  });
});

describe('awalan nomor pesanan per cabang', () => {
  const kode = async (id: string) => (await admin.from('cabang').select('kode').eq('id', id).single()).data!.kode as string;

  it('cabang baru mendapat awalan dari namanya; nama yang berawalan sama mendapat awalan lebih panjang', async () => {
    // Toko uji punya "F Cabang 1" dan "F Cabang 2": yang pertama F, yang kedua FC.
    expect(new Set([await kode(toko.cabang[0]), await kode(toko.cabang[1])])).toEqual(new Set(['F', 'FC']));
    const baru = await toko.pemilik.klien.from('cabang').insert({ toko_id: toko.tokoId, nama: 'Cabang Kemang Raya' }).select().single();
    expect(baru.data?.kode).toBe('K');
    const kedua = await toko.pemilik.klien.from('cabang').insert({ toko_id: toko.tokoId, nama: 'Cabang Kuningan' }).select().single();
    expect(kedua.data?.kode).toBe('KU');
    // Toko lain bebas memakai awalan yang sama.
    const lain = await tokoLain.pemilik.klien.from('cabang').insert({ toko_id: tokoLain.tokoId, nama: 'Cabang Kemang' }).select().single();
    expect(lain.data?.kode).toBe('K');
  });

  it('awalan harus unik dalam satu toko dan hanya huruf besar atau angka, paling banyak tiga', async () => {
    const [c1, c2] = toko.cabang;
    const sama = await toko.pemilik.klien.from('cabang').update({ kode: await kode(c1) }).eq('id', c2);
    expect(sama.error?.message).toContain('cabang_kode_unik');
    for (const buruk of ['abcd', 'k-1', 'ab', 'ABCD']) {
      const { error } = await toko.pemilik.klien.from('cabang').update({ kode: buruk }).eq('id', c2);
      expect(error, buruk).not.toBeNull();
    }
    expect((await toko.pemilik.klien.from('cabang').update({ kode: 'Z9' }).eq('id', c2)).error).toBeNull();
    // Tablet cabang tidak dapat mengubah awalan.
    await toko.tablet[1].klien.from('cabang').update({ kode: 'XX' }).eq('id', c2);
    expect(await kode(c2)).toBe('Z9');
  });

  it('pesanan mengunci awalan yang berlaku saat dibuat', async () => {
    const [c1] = toko.cabang;
    const awal = await kode(c1);
    const { data: lama } = await catat({ total: 23_000 });
    expect(lama.kode_cabang).toBe(awal);
    expect((await toko.pemilik.klien.from('cabang').update({ kode: 'NEW' }).eq('id', c1)).error).toBeNull();
    const { data: baru } = await catat({ total: 23_000 });
    expect(baru.kode_cabang).toBe('NEW');
    expect(baru.nomor).toBe(lama.nomor + 1);
    const { data: tetap } = await admin.from('pesanan').select('kode_cabang').eq('id', lama.id).single();
    expect(tetap?.kode_cabang).toBe(awal);
  });
});

describe('fungsi server tertutup bagi yang tidak berhak', () => {
  it('tanpa login tidak ada fungsi yang dapat dipanggil', async () => {
    const { klienTanpaLogin } = await import('./bantuan');
    const luar = klienTanpaLogin();
    const panggilan: [string, Record<string, unknown>][] = [
      ['buka_sesi', { p_pengguna_id: toko.id.kasir[0], p_pin: PIN_KASIR }],
      ['atur_pin', { p_pengguna_id: toko.id.kasir[0], p_pin: '1111' }],
      ['pakai_kode_perangkat', { p_kode: 'ABCDEF1234' }],
      ['batalkan_pesanan', { p_pesanan_id: randomUUID(), p_alasan: 'x' }],
      ['tandai_habis', { p_token: sesiKasir1, p_menu_id: menuPolos, p_habis: true }],
    ];
    for (const [nama, argumen] of panggilan) {
      const { error } = await luar.rpc(nama, argumen);
      expect(error, nama).not.toBeNull();
    }
  });
});
