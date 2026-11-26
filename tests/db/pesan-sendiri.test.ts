import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { admin, buatTokoUji, hapusTokoUji, klienDenganKepala, klienTanpaLogin, type TokoUji } from './bantuan';

const PIN = '1234';
const TEH = 15_000;

let toko: TokoUji;
let tokoLain: TokoUji;
/** Pelanggan: tanpa akun sama sekali. */
const pelanggan = klienTanpaLogin();
let kodeMeja: string;
let kodeAmbil: string;
let kodeCabangTutup: string;
let teh: string;
let tokenKasir1: string;
let tokenKasir2: string;

async function buka(klien: SupabaseClient, penggunaId: string): Promise<string> {
  const { data, error } = await klien.rpc('buka_sesi', { p_pengguna_id: penggunaId, p_pin: PIN });
  if (error || !data?.token) throw new Error(`Gagal membuka sesi: ${error?.message}`);
  return data.token;
}

const pesan = (kode: string, isi: { kunci?: string; baris?: unknown; total?: number } = {}) =>
  pelanggan.rpc('buat_pesanan_mandiri', {
    p_kode: kode, p_kunci: isi.kunci ?? randomUUID(), p_baris: isi.baris ?? [{ menu_id: teh, jumlah: 1 }], p_total_tampil: isi.total ?? TEH,
  });

const konfirmasi = (klien: SupabaseClient, token: string, id: string, caraBayar: string, uang: number | null = null) =>
  klien.rpc('konfirmasi_bayar_mandiri', { p_token: token, p_mandiri_id: id, p_cara_bayar_id: caraBayar, p_uang_diterima: uang });

async function barisMandiri(kunci: string) {
  const { data } = await admin.from('pesanan_mandiri').select('*').eq('kunci', kunci).single();
  return data!;
}

/** Mengosongkan antrean supaya pembatas per meja tidak terbawa dari uji sebelumnya. */
async function kosongkanMenunggu() {
  await admin.from('pesanan_mandiri').update({ status: 'tidak_dibayar' }).eq('toko_id', toko.tokoId).eq('status', 'menunggu');
}

beforeAll(async () => {
  [toko, tokoLain] = await Promise.all([buatTokoUji('S'), buatTokoUji('T')]);
  await admin.from('cabang').update({ pesan_sendiri: true }).eq('id', toko.cabang[0]);
  const meja = await admin.from('meja').insert({ toko_id: toko.tokoId, cabang_id: toko.cabang[0], nama: 'Meja 1' }).select().single();
  kodeMeja = meja.data!.kode;
  const ambil = await admin.from('meja').select('kode, cabang_id').eq('toko_id', toko.tokoId).eq('jenis', 'ambil_sendiri');
  kodeAmbil = ambil.data!.find((m) => m.cabang_id === toko.cabang[0])!.kode;
  kodeCabangTutup = ambil.data!.find((m) => m.cabang_id === toko.cabang[1])!.kode;
  const menu = await admin.from('menu').insert({ toko_id: toko.tokoId, kategori_id: toko.id.kategori, nama: 'Teh', harga_dasar: TEH }).select().single();
  teh = menu.data!.id;
  for (const id of toko.id.kasir) {
    const { error } = await admin.rpc('atur_pin', { p_pengguna_id: id, p_pin: PIN });
    if (error) throw new Error(error.message);
  }
  tokenKasir1 = await buka(toko.tablet[0].klien, toko.id.kasir[0]);
  tokenKasir2 = await buka(toko.tablet[1].klien, toko.id.kasir[1]);
});

afterAll(async () => {
  await Promise.all([hapusTokoUji(toko), hapusTokoUji(tokoLain)]);
});

describe('pelanggan tanpa akun', () => {
  it('tidak dapat membaca tabel mana pun secara langsung', async () => {
    for (const tabel of ['meja', 'pesanan_mandiri', 'menu', 'pesanan', 'toko', 'log_aktivitas']) {
      const { data } = await pelanggan.from(tabel).select('*').limit(1);
      expect(data ?? [], tabel).toHaveLength(0);
    }
  });

  it('melihat menu cabang lewat isi QR, dan hanya itu', async () => {
    const { data, error } = await pelanggan.rpc('katalog_pesan', { p_kode: kodeMeja });
    expect(error).toBeNull();
    expect(Object.keys(data).sort()).toEqual(['cabang', 'kategori', 'meja', 'menu', 'toko']);
    expect(data.meja).toEqual({ nama: 'Meja 1', jenis: 'meja' });
    expect(data.menu.map((m: { nama: string }) => m.nama).sort()).toEqual(['Latte', 'Teh']);
    // Latte ditandai habis di cabang 1 oleh data uji.
    expect(data.menu.find((m: { nama: string }) => m.nama === 'Latte')).toMatchObject({ habis: true, harga: 28_000 });
    expect(JSON.stringify(data)).not.toContain(toko.tokoId);
  });

  it('QR salah, meja dimatikan, atau cabang yang belum membuka pesan sendiri ditolak', async () => {
    expect((await pelanggan.rpc('katalog_pesan', { p_kode: 'TIDAKADA' })).error?.message).toBe('pesan_sendiri_tutup');
    expect((await pelanggan.rpc('katalog_pesan', { p_kode: kodeCabangTutup })).error?.message).toBe('pesan_sendiri_tutup');
    expect((await pesan(kodeCabangTutup)).error?.message).toBe('pesan_sendiri_tutup');
    await admin.from('meja').update({ aktif: false }).eq('kode', kodeMeja);
    expect((await pesan(kodeMeja)).error?.message).toBe('pesan_sendiri_tutup');
    await admin.from('meja').update({ aktif: true }).eq('kode', kodeMeja);
  });

  it('harga dihitung server: total yang salah ditolak, harga titipan diabaikan', async () => {
    expect((await pesan(kodeMeja, { total: 1 })).error?.message).toBe('total_tidak_cocok');
    const { data, error } = await pesan(kodeMeja, { baris: [{ menu_id: teh, jumlah: 2, harga: 1, harga_satuan: 1 }], total: 2 * TEH });
    expect(error).toBeNull();
    expect(data).toMatchObject({ status: 'menunggu', total: 2 * TEH, nama_meja: 'Meja 1', pesanan: null });
    expect(data.kode).toMatch(/^[A-Z2-9]{4}$/);
  });

  it('menu habis ditolak, dan pesanan yang belum dibayar tidak menjadi pesanan barista', async () => {
    const habis = await pesan(kodeMeja, { baris: [{ menu_id: toko.id.menu, jumlah: 1, pilihan_ids: [toko.id.pilihan] }], total: 34_000 });
    expect(habis.error?.message).toBe('menu_habis');
    const { count } = await admin.from('pesanan').select('*', { count: 'exact', head: true }).eq('toko_id', toko.tokoId).eq('asal', 'mandiri');
    expect(count).toBe(0);
  });

  it('kiriman ulang dengan kunci yang sama tidak membuat pesanan kedua', async () => {
    await kosongkanMenunggu();
    const kunci = randomUUID();
    const [a, b] = await Promise.all([pesan(kodeMeja, { kunci }), pesan(kodeMeja, { kunci })]);
    expect(a.error ?? b.error).toBeNull();
    expect(a.data.kode).toBe(b.data.kode);
    const { count } = await admin.from('pesanan_mandiri').select('*', { count: 'exact', head: true }).eq('kunci', kunci);
    expect(count).toBe(1);
  });

  it('paling banyak tiga pesanan menunggu per meja; QR ambil sendiri tidak dibatasi per meja', async () => {
    await kosongkanMenunggu();
    for (let i = 0; i < 3; i += 1) expect((await pesan(kodeMeja)).error).toBeNull();
    expect((await pesan(kodeMeja)).error?.message).toBe('terlalu_ramai');
    for (let i = 0; i < 4; i += 1) expect((await pesan(kodeAmbil)).error).toBeNull();
  });

  it('status hanya terbuka bagi pemegang kuncinya', async () => {
    await kosongkanMenunggu();
    const kunci = randomUUID();
    await pesan(kodeMeja, { kunci });
    const milik = await pelanggan.rpc('status_pesanan_mandiri', { p_kunci: [kunci] });
    expect(milik.data).toHaveLength(1);
    expect(milik.data[0]).toMatchObject({ kunci, status: 'menunggu' });
    expect((await pelanggan.rpc('status_pesanan_mandiri', { p_kunci: [randomUUID()] })).data).toEqual([]);
  });

  it('tidak dapat menyatakan lunas sendiri', async () => {
    const kunci = randomUUID();
    await kosongkanMenunggu();
    await pesan(kodeMeja, { kunci });
    const m = await barisMandiri(kunci);
    expect((await konfirmasi(pelanggan, tokenKasir1, m.id, toko.id.qris)).error).not.toBeNull();
    expect((await pelanggan.rpc('tolak_pesanan_mandiri', { p_token: tokenKasir1, p_mandiri_id: m.id })).error).not.toBeNull();
    expect((await barisMandiri(kunci)).status).toBe('menunggu');
  });
});

describe('kasir menerima pembayaran', () => {
  it('kasir cabang itu mengonfirmasi; pesanan mendapat nomor, meja, dan pembayarannya', async () => {
    await kosongkanMenunggu();
    const kunci = randomUUID();
    await pesan(kodeMeja, { kunci, baris: [{ menu_id: teh, jumlah: 2, catatan: 'sedikit gula' }], total: 2 * TEH });
    const m = await barisMandiri(kunci);

    // Kasir cabang lain tidak melihat dan tidak dapat mengonfirmasi.
    expect((await konfirmasi(toko.tablet[1].klien, tokenKasir2, m.id, toko.id.qris)).error?.message).toBe('pesanan_tidak_ditemukan');
    expect((await toko.tablet[1].klien.from('pesanan_mandiri').select('id').eq('id', m.id)).data).toHaveLength(0);
    expect((await toko.tablet[0].klien.from('pesanan_mandiri').select('id').eq('id', m.id)).data).toHaveLength(1);

    const { data, error } = await konfirmasi(toko.tablet[0].klien, tokenKasir1, m.id, toko.id.qris);
    expect(error).toBeNull();
    expect(data).toMatchObject({
      asal: 'mandiri', nama_meja: 'Meja 1', status: 'sedang_dibuat', total: 2 * TEH, kasir_id: toko.id.kasir[0],
      pembayaran: { nama_cara_bayar: 'QRIS', jumlah: 2 * TEH },
    });
    expect(data.nomor).toBeGreaterThanOrEqual(1);
    expect(data.baris[0]).toMatchObject({ nama_menu: 'Teh', jumlah: 2, catatan: 'sedikit gula' });

    // Pelanggan kini melihat nomornya; konfirmasi kedua tidak membuat pesanan kedua.
    const status = await pelanggan.rpc('status_pesanan_mandiri', { p_kunci: [kunci] });
    expect(status.data[0]).toMatchObject({ status: 'lunas', pesanan: { nomor: data.nomor, status: 'sedang_dibuat' } });
    const lagi = await konfirmasi(toko.tablet[0].klien, tokenKasir1, m.id, toko.id.qris);
    expect(lagi.data.id).toBe(data.id);
    const { count } = await admin.from('pesanan').select('*', { count: 'exact', head: true }).eq('kunci_permintaan', kunci);
    expect(count).toBe(1);
  });

  it('tunai: uang kurang ditolak, uang lebih menghasilkan kembalian', async () => {
    await kosongkanMenunggu();
    const kunci = randomUUID();
    await pesan(kodeMeja, { kunci });
    const m = await barisMandiri(kunci);
    expect((await konfirmasi(toko.tablet[0].klien, tokenKasir1, m.id, toko.id.tunai, 10_000)).error?.message).toBe('uang_kurang');
    expect((await barisMandiri(kunci)).status).toBe('menunggu');
    const { data } = await konfirmasi(toko.tablet[0].klien, tokenKasir1, m.id, toko.id.tunai, 20_000);
    expect(data.pembayaran).toMatchObject({ jenis_cara_bayar: 'tunai', uang_diterima: 20_000, kembalian: 5_000 });
  });

  it('"Tidak jadi" menutup pesanan tanpa mencatat penjualan atau pembatalan', async () => {
    await kosongkanMenunggu();
    const kunci = randomUUID();
    await pesan(kodeMeja, { kunci });
    const m = await barisMandiri(kunci);
    expect((await toko.tablet[0].klien.rpc('tolak_pesanan_mandiri', { p_token: tokenKasir1, p_mandiri_id: m.id })).error).toBeNull();
    expect((await pelanggan.rpc('status_pesanan_mandiri', { p_kunci: [kunci] })).data[0]).toMatchObject({ status: 'tidak_dibayar', pesanan: null });
    expect((await konfirmasi(toko.tablet[0].klien, tokenKasir1, m.id, toko.id.qris)).error?.message).toBe('pesanan_kedaluwarsa');
    const { count } = await admin.from('pesanan').select('*', { count: 'exact', head: true }).eq('kunci_permintaan', kunci);
    expect(count).toBe(0);
  });

  it('lewat 15 menit pelanggan melihat tidak dibayar, tetapi kasir masih dapat menerima sampai 60 menit', async () => {
    await kosongkanMenunggu();
    const [k1, k2] = [randomUUID(), randomUUID()];
    await pesan(kodeAmbil, { kunci: k1 });
    await pesan(kodeAmbil, { kunci: k2 });
    const menit = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
    await admin.from('pesanan_mandiri').update({ dibuat_pada: menit(20) }).eq('kunci', k1);
    await admin.from('pesanan_mandiri').update({ dibuat_pada: menit(61) }).eq('kunci', k2);
    expect((await pelanggan.rpc('status_pesanan_mandiri', { p_kunci: [k1] })).data[0].status).toBe('tidak_dibayar');
    expect((await konfirmasi(toko.tablet[0].klien, tokenKasir1, (await barisMandiri(k1)).id, toko.id.qris)).error).toBeNull();
    expect((await pelanggan.rpc('status_pesanan_mandiri', { p_kunci: [k1] })).data[0].status).toBe('lunas');
    expect((await konfirmasi(toko.tablet[0].klien, tokenKasir1, (await barisMandiri(k2)).id, toko.id.qris)).error?.message).toBe('pesanan_kedaluwarsa');
  });
});

describe('meja dan foto', () => {
  it('pemilik mengelola meja dan mengganti QR; tablet dan toko lain tidak', async () => {
    const tambah = await toko.pemilik.klien.from('meja').insert({ toko_id: toko.tokoId, cabang_id: toko.cabang[0], nama: 'Meja 2' }).select().single();
    expect(tambah.error).toBeNull();
    expect(tambah.data!.kode).toMatch(/^[A-Z2-9]{14}$/);
    expect((await toko.tablet[0].klien.from('meja').select('id')).data ?? []).toHaveLength(0);
    expect((await tokoLain.pemilik.klien.from('meja').select('id').eq('toko_id', toko.tokoId)).data ?? []).toHaveLength(0);
    // Kode QR tidak dapat ditentukan sendiri, dan QR "Ambil sendiri" tidak dapat dihapus.
    expect((await toko.pemilik.klien.from('meja').update({ kode: 'GAMPANG' }).eq('id', tambah.data!.id)).error).not.toBeNull();
    expect((await toko.pemilik.klien.from('meja').delete().eq('kode', kodeAmbil).select()).data ?? []).toHaveLength(0);

    const baru = await toko.pemilik.klien.rpc('ganti_kode_meja', { p_meja_id: tambah.data!.id });
    expect(baru.error).toBeNull();
    expect(baru.data).not.toBe(tambah.data!.kode);
    expect((await pelanggan.rpc('katalog_pesan', { p_kode: tambah.data!.kode })).error?.message).toBe('pesan_sendiri_tutup');
    expect((await pelanggan.rpc('katalog_pesan', { p_kode: baru.data })).error).toBeNull();
    expect((await tokoLain.pemilik.klien.rpc('ganti_kode_meja', { p_meja_id: tambah.data!.id })).error).not.toBeNull();
    expect((await toko.tablet[0].klien.rpc('ganti_kode_meja', { p_meja_id: tambah.data!.id })).error).not.toBeNull();
  });

  it('pemilik membuka dan menutup pesan sendiri, tetapi tidak dapat menyalakan mode percobaan', async () => {
    expect((await toko.pemilik.klien.from('cabang').update({ pesan_sendiri: true }).eq('id', toko.cabang[0]).select()).data).toHaveLength(1);
    expect((await toko.pemilik.klien.from('toko').update({ mode_percobaan: true }).eq('id', toko.tokoId)).error).not.toBeNull();
  });

  it('foto menu: ditulis ke folder toko sendiri saja, dibaca siapa pun', async () => {
    const gambar = new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46])], { type: 'image/webp' });
    const jalur = `${toko.tokoId}/uji-${randomUUID()}.webp`;
    expect((await toko.pemilik.klien.storage.from('foto-menu').upload(jalur, gambar)).error).toBeNull();
    expect((await tokoLain.pemilik.klien.storage.from('foto-menu').upload(`${toko.tokoId}/susupan.webp`, gambar)).error).not.toBeNull();
    expect((await pelanggan.storage.from('foto-menu').upload(`${toko.tokoId}/susupan2.webp`, gambar)).error).not.toBeNull();
    const umum = await fetch(pelanggan.storage.from('foto-menu').getPublicUrl(jalur).data.publicUrl);
    expect(umum.status).toBe(200);

    // Kasir yang sedang masuk di tablet ikut boleh, karena ia juga mengelola menu; tablet tanpa sesi tidak.
    const kasir = await klienDenganKepala(toko.tablet[0], { 'x-sesi-kasir': tokenKasir1 });
    const jalurKasir = `${toko.tokoId}/kasir-${randomUUID()}.webp`;
    expect((await kasir.storage.from('foto-menu').upload(jalurKasir, gambar)).error).toBeNull();
    expect((await toko.tablet[0].klien.storage.from('foto-menu').upload(`${toko.tokoId}/tanpa-sesi.webp`, gambar)).error).not.toBeNull();
    await admin.storage.from('foto-menu').remove([jalur, jalurKasir]);
  });
});

describe('mode percobaan dan beban', () => {
  it('lima puluh pesan sendiri bersamaan semuanya tercatat sekali dengan nomor berurutan', async () => {
    await kosongkanMenunggu();
    await admin.from('toko').update({ mode_percobaan: true }).eq('id', toko.tokoId);
    const kunci = Array.from({ length: 50 }, () => randomUUID());
    const hasil = await Promise.all(kunci.map((k) => pesan(kodeAmbil, { kunci: k })));
    await admin.from('toko').update({ mode_percobaan: false }).eq('id', toko.tokoId);

    expect(hasil.filter((h) => h.error).map((h) => h.error!.message)).toEqual([]);
    const nomor = hasil.map((h) => h.data.pesanan.nomor as number).sort((a, b) => a - b);
    // Berurutan tanpa kembar dan tanpa lompatan, melanjutkan nomor terakhir cabang hari ini.
    expect(nomor).toEqual(Array.from({ length: 50 }, (_, i) => nomor[0]! + i));
    expect(hasil.every((h) => h.data.status === 'lunas')).toBe(true);
    const { data } = await admin.from('pesanan').select('nama_kasir, asal, pembayaran(nama_cara_bayar)').in('kunci_permintaan', kunci);
    expect(data).toHaveLength(50);
    expect(data![0]).toMatchObject({ nama_kasir: 'Pesan sendiri', asal: 'mandiri' });
  }, 120_000);
});
