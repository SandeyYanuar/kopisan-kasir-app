import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { admin, buatAkun, hapusAkun, type Akun } from './bantuan';
import { buatToko, hapusToko, isiMenu, kosongkanPesanan, tambahKasir } from '../../supabase/seed/bersama.mjs';
import { ID_TOKO_CONTOH } from '../../supabase/seed/toko-contoh.mjs';

const email = `uji-pemilik-${randomUUID()}@contoh.test`;
let toko: Awaited<ReturnType<typeof buatToko>>;
let pemilik: SupabaseClient;
let tablet: Akun;
let kasirId: string;

async function masuk(alamat: string, kataSandi: string): Promise<SupabaseClient> {
  const klien = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await klien.auth.signInWithPassword({ email: alamat, password: kataSandi });
  if (error) throw new Error(`Gagal masuk: ${error.message}`);
  return klien;
}

beforeAll(async () => {
  toko = await buatToko(admin, {
    nama: `Toko Skrip ${randomUUID().slice(0, 8)}`,
    emailPemilik: email,
    namaPemilik: 'Pemilik Skrip',
    cabang: [{ nama: 'Cabang Skrip', zonaWaktu: 'WIT' }],
  });
  await isiMenu(admin, toko.tokoId, {
    hargaPesanAntar: (harga: number) => harga + 5_000,
    kelompok: [{ kunci: 'ukuran', nama: 'Ukuran', wajib: true, pilihan: [['Regular', 0], ['Large', 6_000]] }],
    kategori: [
      { nama: 'Kopi', menu: [{ nama: 'Latte', harga: 28_000, kelompok: ['ukuran'] }, { nama: 'Espresso', harga: 18_000 }] },
    ],
  });
  kasirId = (await tambahKasir(admin, toko.tokoId, toko.cabang[0].id, 'Kasir Skrip', '1357')).id;
  pemilik = await masuk(email, toko.kataSandi);
  tablet = await buatAkun('tablet-skrip');
});

afterAll(async () => {
  if (toko) await hapusToko(admin, toko.tokoId);
  await hapusAkun(tablet);
});

describe('skrip toko baru', () => {
  it('pemilik toko dapat masuk dan melihat toko, cabang, saluran, dan cara bayar bawaannya', async () => {
    const { data: tokoTerlihat } = await pemilik.from('toko').select('id');
    expect(tokoTerlihat?.map((t) => t.id)).toEqual([toko.tokoId]);
    const { data: cabang } = await pemilik.from('cabang').select('nama, zona_waktu');
    expect(cabang).toEqual([{ nama: 'Cabang Skrip', zona_waktu: 'WIT' }]);
    const { data: saluran } = await pemilik.from('saluran').select('nama, jenis').order('urutan');
    expect(saluran?.map((s) => s.nama)).toEqual(['Langsung', 'GoFood', 'GrabFood', 'ShopeeFood']);
    expect(saluran?.filter((s) => s.jenis === 'langsung')).toHaveLength(1);
    const { data: bayar } = await pemilik.from('cara_bayar').select('nama, jenis').order('urutan');
    expect(bayar).toEqual([
      { nama: 'Tunai', jenis: 'tunai' },
      { nama: 'Kartu', jenis: 'non_tunai' },
      { nama: 'QRIS', jenis: 'non_tunai' },
    ]);
  });

  it('menu terisi berikut pilihan dan harga pesan-antar di setiap saluran pesan-antar', async () => {
    const { data: menu } = await pemilik.from('menu').select('id, nama, harga_dasar').order('urutan');
    expect(menu?.map((m) => [m.nama, m.harga_dasar])).toEqual([['Latte', 28_000], ['Espresso', 18_000]]);
    const { data: harga } = await pemilik.from('harga_saluran').select('harga').eq('menu_id', menu![0]!.id);
    expect(harga).toEqual([{ harga: 33_000 }, { harga: 33_000 }, { harga: 33_000 }]);
    const { data: pasangan } = await pemilik.from('menu_kelompok_pilihan').select('menu_id');
    expect(pasangan?.map((p) => p.menu_id)).toEqual([menu![0]!.id]);
  });

  it('tablet dapat didaftarkan, lalu kasir mencatat pesanan dari awal sampai nomor 001', async () => {
    const { data: perangkat } = await pemilik.from('perangkat').select('id').single();
    const kode = await pemilik.rpc('buat_kode_perangkat', { p_perangkat_id: perangkat!.id });
    expect((await tablet.klien.rpc('pakai_kode_perangkat', { p_kode: kode.data })).error).toBeNull();
    const sesi = await tablet.klien.rpc('buka_sesi', { p_pengguna_id: kasirId, p_pin: '1357' });
    expect(sesi.data.token).toBeTruthy();

    const { data: menu } = await tablet.klien.from('menu').select('id, nama');
    const { data: pilihan } = await tablet.klien.from('pilihan').select('id, nama');
    const { data: saluran } = await tablet.klien.from('saluran').select('id, nama');
    const { data: bayar } = await tablet.klien.from('cara_bayar').select('id, nama');
    const cari = (daftar: { id: string; nama: string }[] | null, nama: string) => daftar!.find((b) => b.nama === nama)!.id;

    const pesan = (saluranNama: string, total: number, tunai: boolean) =>
      tablet.klien.rpc('catat_pesanan', {
        p_token: sesi.data.token,
        p_kunci_permintaan: randomUUID(),
        p_saluran_id: cari(saluran, saluranNama),
        p_baris: [{ menu_id: cari(menu, 'Latte'), jumlah: 1, pilihan_ids: [cari(pilihan, 'Large')] }],
        p_total_tampil: total,
        p_cara_bayar_id: tunai ? cari(bayar, 'Tunai') : null,
        p_uang_diterima: tunai ? 50_000 : null,
      });

    const langsung = await pesan('Langsung', 34_000, true);
    expect(langsung.error).toBeNull();
    expect(langsung.data).toMatchObject({ nomor: 1, total: 34_000, nama_kasir: 'Kasir Skrip' });
    const antar = await pesan('GrabFood', 39_000, false);
    expect(antar.data).toMatchObject({ nomor: 2, total: 39_000, pembayaran: null });
  });

  it('mengosongkan pesanan mengembalikan nomor ke 001 tanpa menyentuh menu', async () => {
    expect(await kosongkanPesanan(admin, toko.tokoId)).toBe(2);
    const { count } = await admin.from('pesanan').select('*', { count: 'exact', head: true }).eq('toko_id', toko.tokoId);
    expect(count).toBe(0);
    const { data: hitung } = await admin.from('penghitung_nomor').select('*').eq('cabang_id', toko.cabang[0].id);
    expect(hitung).toEqual([]);
    const { count: menu } = await admin.from('menu').select('*', { count: 'exact', head: true }).eq('toko_id', toko.tokoId);
    expect(menu).toBe(2);
  });

  it('email yang sudah dipakai menggagalkan pembuatan toko tanpa meninggalkan sisa', async () => {
    const nama = `Toko Kembar ${randomUUID()}`;
    await expect(
      buatToko(admin, { nama, emailPemilik: email, namaPemilik: 'Kembar', cabang: [{ nama: 'Cabang' }] }),
    ).rejects.toThrow(/akun pemilik toko/);
    const { data } = await admin.from('toko').select('id').eq('nama', nama);
    expect(data).toEqual([]);
  });

  it('kegagalan di tengah jalan menghapus lagi toko dan akun yang sudah dibuat', async () => {
    const emailBaru = `uji-gagal-${randomUUID()}@contoh.test`;
    const nama = `Toko Gagal ${randomUUID()}`;
    await expect(
      buatToko(admin, {
        nama, emailPemilik: emailBaru, namaPemilik: 'Gagal',
        cabang: [{ nama: 'Cabang', zonaWaktu: 'GMT' as never }],
      }),
    ).rejects.toThrow(/cabang/);
    expect((await admin.from('toko').select('id').eq('nama', nama)).data).toEqual([]);
    const { data: akun } = await admin.auth.admin.listUsers({ perPage: 1000 });
    expect(akun.users.some((a) => a.email === emailBaru)).toBe(false);
  });

  it('perintah toko:baru menolak isian yang kurang atau salah tanpa membuat apa pun', () => {
    const jalankan = (argumen: string[]) => {
      try {
        execFileSync('node', ['--env-file=.env', 'supabase/seed/toko-baru.mjs', ...argumen], { stdio: 'pipe' });
        return 0;
      } catch (galat) {
        return (galat as { status: number }).status;
      }
    };
    expect(jalankan(['--nama', 'Tanpa Email'])).toBe(1);
    expect(jalankan(['--nama', 'X', '--email', 'a@b.test', '--pemilik', 'Y', '--zona', 'GMT'])).toBe(1);
    expect(jalankan(['--nama', 'X', '--email', 'a@b.test', '--pemilik', 'Y', '--warna', 'merah'])).toBe(1);
  });
});

describe('Toko Contoh', () => {
  it('berisi dua cabang, empat kasir, dan menu dengan harga pesan-antar yang lebih tinggi', async () => {
    const { data: cabang } = await admin.from('cabang').select('nama, zona_waktu').eq('toko_id', ID_TOKO_CONTOH).order('nama');
    expect(cabang).toEqual([
      { nama: 'Cabang Denpasar', zona_waktu: 'WITA' },
      { nama: 'Cabang Kemang', zona_waktu: 'WIB' },
    ]);
    const { data: pengguna } = await admin.from('pengguna').select('peran').eq('toko_id', ID_TOKO_CONTOH);
    expect(pengguna?.filter((p) => p.peran === 'kasir')).toHaveLength(4);
    expect(pengguna?.filter((p) => p.peran === 'pemilik_toko')).toHaveLength(1);
    const { data: rahasia } = await admin
      .from('rahasia_pengguna')
      .select('pengguna_id, pengguna!inner(toko_id)')
      .eq('pengguna.toko_id', ID_TOKO_CONTOH);
    expect(rahasia).toHaveLength(5);

    const { data: menu } = await admin.from('menu').select('id, nama, harga_dasar').eq('toko_id', ID_TOKO_CONTOH);
    expect(menu!.length).toBeGreaterThanOrEqual(15);
    const { data: harga } = await admin.from('harga_saluran').select('menu_id, harga').eq('toko_id', ID_TOKO_CONTOH);
    expect(harga).toHaveLength(menu!.length * 3);
    for (const h of harga!) {
      const dasar = menu!.find((m) => m.id === h.menu_id)!.harga_dasar;
      expect(h.harga).toBeGreaterThan(dasar);
      expect(h.harga % 500).toBe(0);
    }
  });
});
