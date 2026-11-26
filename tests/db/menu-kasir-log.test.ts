import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { admin, buatTokoUji, hapusTokoUji, klienDenganKepala, type TokoUji } from './bantuan';

const PIN_KASIR = '1234';
const PIN_PEMILIK = '987654';

let toko: TokoUji;
let tokoLain: TokoUji;
/** Tablet cabang 1 dengan kasir 1 yang sedang masuk. */
let kasir1: SupabaseClient;
let tokenKasir1: string;
/** Tablet toko lain dengan kasirnya sendiri yang sedang masuk. */
let kasirLain: SupabaseClient;

async function buka(klien: SupabaseClient, penggunaId: string, pin: string): Promise<string> {
  const { data, error } = await klien.rpc('buka_sesi', { p_pengguna_id: penggunaId, p_pin: pin });
  if (error || !data?.token) throw new Error(`Gagal membuka sesi: ${error?.message}`);
  return data.token;
}

async function log(tokoId = toko.tokoId) {
  const { data, error } = await admin.from('log_aktivitas').select('*').eq('toko_id', tokoId).order('id', { ascending: false });
  if (error) throw new Error(error.message);
  return data;
}

beforeAll(async () => {
  [toko, tokoLain] = await Promise.all([buatTokoUji('L'), buatTokoUji('M')]);
  for (const [id, pin] of [
    [toko.id.kasir[0], PIN_KASIR],
    [toko.id.penggunaPemilik, PIN_PEMILIK],
    [tokoLain.id.kasir[0], PIN_KASIR],
  ] as const) {
    const { error } = await admin.rpc('atur_pin', { p_pengguna_id: id, p_pin: pin });
    if (error) throw new Error(`Gagal mengatur PIN: ${error.message}`);
  }
  tokenKasir1 = await buka(toko.tablet[0].klien, toko.id.kasir[0], PIN_KASIR);
  kasir1 = await klienDenganKepala(toko.tablet[0], { 'x-sesi-kasir': tokenKasir1 });
  const tokenLain = await buka(tokoLain.tablet[0].klien, tokoLain.id.kasir[0], PIN_KASIR);
  kasirLain = await klienDenganKepala(tokoLain.tablet[0], { 'x-sesi-kasir': tokenLain });
});

afterAll(async () => {
  await Promise.all([hapusTokoUji(toko), hapusTokoUji(tokoLain)]);
});

describe('kasir mengelola menu', () => {
  it('kasir yang sedang masuk mengubah harga menu tokonya, dan namanya tercatat di log', async () => {
    const ubah = await kasir1.from('menu').update({ harga_dasar: 35_000 }).eq('id', toko.id.menu).select();
    expect(ubah.error).toBeNull();
    expect(ubah.data).toHaveLength(1);
    expect((await log())[0]).toMatchObject({
      pengguna_id: toko.id.kasir[0], peran: 'kasir', cabang_id: toko.cabang[0],
      jenis: 'menu', tabel: 'menu', aksi: 'ubah', nama: 'Latte', rincian: { harga_dasar: [28_000, 35_000] },
    });
  });

  it('menyimpan tanpa mengubah apa pun, atau hanya mengubah urutan, tidak menambah log', async () => {
    const sebelum = (await log()).length;
    await kasir1.from('menu').update({ harga_dasar: 35_000, urutan: 9 }).eq('id', toko.id.menu);
    expect((await log()).length).toBe(sebelum);
  });

  it('kasir menambah dan menghapus kategori', async () => {
    const tambah = await kasir1.from('kategori').insert({ toko_id: toko.tokoId, nama: 'Musiman' }).select().single();
    expect(tambah.error).toBeNull();
    expect((await kasir1.from('kategori').delete().eq('id', tambah.data!.id).select()).data).toHaveLength(1);
    const [hapus, baru] = await log();
    expect(baru).toMatchObject({ aksi: 'tambah', tabel: 'kategori', nama: 'Musiman' });
    expect(hapus).toMatchObject({ aksi: 'hapus', tabel: 'kategori', nama: 'Musiman' });
  });

  it('tablet tanpa sesi kasir, atau dengan token dari tablet lain, tidak dapat mengubah menu', async () => {
    const tanpa = await toko.tablet[0].klien.from('menu').update({ harga_dasar: 1 }).eq('id', toko.id.menu).select();
    expect(tanpa.data ?? []).toHaveLength(0);
    const tabletLain = await klienDenganKepala(toko.tablet[1], { 'x-sesi-kasir': tokenKasir1 });
    expect((await tabletLain.from('menu').update({ harga_dasar: 1 }).eq('id', toko.id.menu).select()).data ?? []).toHaveLength(0);
    const palsu = await klienDenganKepala(toko.tablet[0], { 'x-sesi-kasir': 'bukan-token' });
    expect((await palsu.from('menu').update({ harga_dasar: 1 }).eq('id', toko.id.menu).select()).data ?? []).toHaveLength(0);
  });

  it('kasir toko lain tidak dapat mengubah atau menambah menu toko ini', async () => {
    expect((await kasirLain.from('menu').update({ harga_dasar: 1 }).eq('id', toko.id.menu).select()).data ?? []).toHaveLength(0);
    const sisip = await kasirLain.from('kategori').insert({ toko_id: toko.tokoId, nama: 'Susupan' });
    expect(sisip.error).not.toBeNull();
    const { data } = await admin.from('menu').select('harga_dasar').eq('id', toko.id.menu).single();
    expect(data!.harga_dasar).toBe(35_000);
  });

  it('ketersediaan: kasir hanya mengatur cabang tabletnya', async () => {
    const sendiri = await kasir1
      .from('ketersediaan_menu')
      .upsert({ toko_id: toko.tokoId, menu_id: toko.id.menu, cabang_id: toko.cabang[0], dijual: false, habis: false })
      .select();
    expect(sendiri.error).toBeNull();
    expect((await log())[0]).toMatchObject({ tabel: 'ketersediaan_menu', aksi: 'ubah', rincian: { dijual: [true, false], habis: [true, false] } });

    const cabangLain = await kasir1
      .from('ketersediaan_menu')
      .update({ dijual: false })
      .eq('menu_id', toko.id.menu)
      .eq('cabang_id', toko.cabang[1])
      .select();
    expect(cabangLain.data ?? []).toHaveLength(0);
    const { data } = await admin.from('ketersediaan_menu').select('dijual').eq('menu_id', toko.id.menu).eq('cabang_id', toko.cabang[1]).single();
    expect(data!.dijual).toBe(true);
  });

  it('kasir tetap tidak dapat mengubah pengaturan toko', async () => {
    expect((await kasir1.from('toko').update({ pajak_persen: 50 }).eq('id', toko.tokoId).select()).data ?? []).toHaveLength(0);
    expect((await kasir1.from('saluran').insert({ toko_id: toko.tokoId, nama: 'Susupan', jenis: 'pesan_antar' })).error).not.toBeNull();
    expect((await kasir1.from('pengguna').update({ nama: 'Diubah' }).eq('id', toko.id.kasir[1]).select()).data ?? []).toHaveLength(0);
  });
});

describe('log aktivitas', () => {
  it('hanya pemilik toko itu yang dapat membacanya', async () => {
    expect((await toko.pemilik.klien.from('log_aktivitas').select('id')).data!.length).toBeGreaterThan(0);
    expect((await kasir1.from('log_aktivitas').select('id')).data ?? []).toHaveLength(0);
    expect((await tokoLain.pemilik.klien.from('log_aktivitas').select('id').eq('toko_id', toko.tokoId)).data ?? []).toHaveLength(0);
  });

  it('tidak dapat ditulis, diubah, atau dihapus oleh pemilik maupun kasir', async () => {
    const sebelum = await log();
    for (const klien of [toko.pemilik.klien, kasir1]) {
      const sisip = await klien.from('log_aktivitas').insert({
        toko_id: toko.tokoId, nama_pengguna: 'Palsu', peran: 'kasir', jenis: 'menu', tabel: 'menu', aksi: 'ubah',
      });
      expect(sisip.error).not.toBeNull();
      expect((await klien.from('log_aktivitas').update({ nama_pengguna: 'Palsu' }).eq('toko_id', toko.tokoId).select()).data ?? []).toHaveLength(0);
      expect((await klien.from('log_aktivitas').delete().eq('toko_id', toko.tokoId).select()).data ?? []).toHaveLength(0);
    }
    expect(await log()).toEqual(sebelum);
  });

  it('perubahan pengaturan oleh pemilik tercatat atas namanya, tanpa cabang', async () => {
    const ubah = await toko.pemilik.klien.from('toko').update({ pajak_persen: 11 }).eq('id', toko.tokoId).select();
    expect(ubah.data).toHaveLength(1);
    expect((await log())[0]).toMatchObject({
      pengguna_id: toko.id.penggunaPemilik, peran: 'pemilik_toko', cabang_id: null, jenis: 'pengaturan', tabel: 'toko', aksi: 'ubah',
    });
  });

  it('pemilik lewat PIN di tablet tercatat sebagai pemilik, bukan kasir yang sedang masuk', async () => {
    const tokenPemilik = await buka(toko.tablet[0].klien, toko.id.penggunaPemilik, PIN_PEMILIK);
    const keduanya = await klienDenganKepala(toko.tablet[0], { 'x-sesi-kasir': tokenKasir1, 'x-sesi-pemilik': tokenPemilik });
    expect((await keduanya.from('menu').update({ harga_dasar: 36_000 }).eq('id', toko.id.menu).select()).data).toHaveLength(1);
    expect((await log())[0]).toMatchObject({ pengguna_id: toko.id.penggunaPemilik, peran: 'pemilik_toko', cabang_id: toko.cabang[0] });
  });

  it('mengatur PIN tercatat tanpa isi PIN; salah PIN saat masuk tidak tercatat', async () => {
    expect((await toko.pemilik.klien.rpc('atur_pin', { p_pengguna_id: toko.id.kasir[1], p_pin: '4321' })).error).toBeNull();
    const [pin] = await log();
    expect(pin).toMatchObject({ jenis: 'pengaturan', tabel: 'rahasia_pengguna', pengguna_id: toko.id.penggunaPemilik });
    expect(JSON.stringify(pin)).not.toMatch(/pin_hash|4321/);

    const sebelum = (await log()).length;
    await kasir1.rpc('buka_sesi', { p_pengguna_id: toko.id.penggunaPemilik, p_pin: '000000' });
    expect((await log()).length).toBe(sebelum);
  });

  it('unduhan CSV: pemilik tercatat, kasir ditolak', async () => {
    const tolak = await kasir1.rpc('catat_unduhan', { p_dari: '2026-11-20', p_sampai: '2026-11-26', p_cabang: 'Semua cabang' });
    expect(tolak.error?.message).toBe('bukan_pemilik');
    const terbalik = await toko.pemilik.klien.rpc('catat_unduhan', { p_dari: '2026-11-26', p_sampai: '2026-11-20', p_cabang: '' });
    expect(terbalik.error?.message).toBe('rentang_tidak_sah');
    expect((await toko.pemilik.klien.rpc('catat_unduhan', { p_dari: '2026-11-20', p_sampai: '2026-11-26', p_cabang: '' })).error).toBeNull();
    expect((await log())[0]).toMatchObject({
      jenis: 'unduhan', aksi: 'unduh', nama: 'Semua cabang', rincian: { dari: '2026-11-20', sampai: '2026-11-26' }, peran: 'pemilik_toko',
    });
  });

  it('perubahan oleh skrip server tidak tercatat', async () => {
    const sebelum = (await log()).length;
    await admin.from('menu').update({ harga_dasar: 34_000 }).eq('id', toko.id.menu);
    expect((await log()).length).toBe(sebelum);
  });
});
