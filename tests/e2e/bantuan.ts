import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';
import { buatToko, hapusToko, isiMenu, klienServer, tambahKasir } from '../../supabase/seed/bersama.mjs';

export const admin = klienServer();

export const PIN_KASIR = '1357';
export const PIN_PEMILIK = '864209';
export const WARNA_TOKO = '#225577';

export type TokoE2e = Awaited<ReturnType<typeof buatToko>> & {
  nama: string;
  kasirId: string;
  /** Sesi login akun tablet, untuk disuntikkan ke browser. */
  sesiTablet: unknown;
  akunTabletId: string;
};

/** Toko uji lengkap dengan menu, satu kasir, dan satu tablet yang sudah terikat ke cabangnya. */
export async function buatTokoE2e(): Promise<TokoE2e> {
  const nama = `Kopi Uji ${randomUUID().slice(0, 6)}`;
  const toko = await buatToko(admin, {
    nama,
    warnaUtama: WARNA_TOKO,
    emailPemilik: `e2e-pemilik-${randomUUID()}@contoh.test`,
    namaPemilik: 'Bu Rina',
    pinPemilik: PIN_PEMILIK,
    cabang: [{ nama: 'Cabang Utama', alamat: 'Jl. Uji No. 1', zonaWaktu: 'WIB' }],
  });
  await isiMenu(admin, toko.tokoId, {
    hargaPesanAntar: (harga: number) => harga + 5_000,
    kelompok: [
      { kunci: 'ukuran', nama: 'Ukuran', wajib: true, pilihan: [['Regular', 0], ['Large', 6_000]] },
      { kunci: 'tambahan', nama: 'Tambahan', pilihBanyak: true, pilihan: [['Extra shot', 6_000], ['Sirup vanila', 4_000]] },
    ],
    kategori: [
      {
        nama: 'Kopi',
        menu: [
          { nama: 'Americano', harga: 22_000, kelompok: ['ukuran'] },
          { nama: 'Latte', harga: 28_000, kelompok: ['ukuran', 'tambahan'] },
          { nama: 'Espresso', harga: 18_000 },
        ],
      },
      { nama: 'Makanan', menu: [{ nama: 'Croissant', harga: 22_000 }, { nama: 'Cheesecake', harga: 32_000 }] },
    ],
  });
  const kasir = await tambahKasir(admin, toko.tokoId, toko.cabang[0].id, 'Sari', PIN_KASIR);

  // Akun tablet dibuat dengan email supaya uji ini tidak bergantung pada login anonim,
  // lalu diikat ke tablet toko seperti yang dilakukan kode pendaftaran.
  const email = `e2e-tablet-${randomUUID()}@contoh.test`;
  const kataSandi = `Tablet-${randomUUID()}`;
  const akun = await admin.auth.admin.createUser({ email, password: kataSandi, email_confirm: true });
  if (akun.error || !akun.data.user) throw new Error(`Gagal membuat akun tablet: ${akun.error?.message}`);
  const ikat = await admin.from('perangkat').update({ akun_id: akun.data.user.id }).eq('toko_id', toko.tokoId);
  if (ikat.error) throw new Error(`Gagal mengikat tablet: ${ikat.error.message}`);

  const klien = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const masuk = await klien.auth.signInWithPassword({ email, password: kataSandi });
  if (masuk.error || !masuk.data.session) throw new Error(`Gagal masuk sebagai tablet: ${masuk.error?.message}`);

  return { ...toko, nama, kasirId: kasir.id, sesiTablet: masuk.data.session, akunTabletId: akun.data.user.id };
}

export async function hapusTokoE2e(toko: TokoE2e | undefined): Promise<void> {
  if (!toko) return;
  await hapusToko(admin, toko.tokoId);
  await admin.auth.admin.deleteUser(toko.akunTabletId);
}

/** Membuat browser ini menjadi tablet cabang yang sudah terdaftar. */
export async function jadikanTablet(page: Page, toko: TokoE2e): Promise<void> {
  const ref = new URL(process.env.VITE_SUPABASE_URL!).hostname.split('.')[0];
  await page.addInitScript(
    ([kunci, nilai]) => {
      if (!window.localStorage.getItem(kunci!)) window.localStorage.setItem(kunci!, nilai!);
    },
    [`sb-${ref}-auth-token`, JSON.stringify(toko.sesiTablet)],
  );
}

/** Mengetuk angka PIN pada papan PIN lalu menekan Masuk. */
export async function ketikPin(page: Page, pin: string): Promise<void> {
  for (const angka of pin) {
    await page.getByRole('button', { name: angka, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
}

export async function masukSebagaiKasir(page: Page, toko: TokoE2e): Promise<void> {
  await jadikanTablet(page, toko);
  await page.goto('/');
  await page.getByRole('button', { name: /Sari/ }).click();
  await ketikPin(page, PIN_KASIR);
  await page.getByRole('navigation', { name: 'Layar' }).waitFor();
}

/** Tablet kedua di cabang yang sama; mengembalikan sesi login untuk disuntikkan ke browser lain. */
export async function buatTabletKedua(toko: TokoE2e): Promise<{ sesi: unknown; akunId: string }> {
  const email = `e2e-tablet2-${randomUUID()}@contoh.test`;
  const kataSandi = `Tablet-${randomUUID()}`;
  const akun = await admin.auth.admin.createUser({ email, password: kataSandi, email_confirm: true });
  if (akun.error || !akun.data.user) throw new Error(`Gagal membuat akun tablet kedua: ${akun.error?.message}`);
  const baris = await admin
    .from('perangkat')
    .insert({ toko_id: toko.tokoId, cabang_id: toko.cabang[0].id, nama: 'Tablet Barista', akun_id: akun.data.user.id });
  if (baris.error) throw new Error(`Gagal menambah tablet kedua: ${baris.error.message}`);
  const klien = createClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const masuk = await klien.auth.signInWithPassword({ email, password: kataSandi });
  if (masuk.error || !masuk.data.session) throw new Error(`Gagal masuk sebagai tablet kedua: ${masuk.error?.message}`);
  return { sesi: masuk.data.session, akunId: akun.data.user.id };
}

/** Awalan nomor pesanan cabang toko uji ("Cabang Utama" mendapat awalan U dari server). */
export const AWALAN_CABANG = 'U';

/** Angka dari nomor pesanan seperti yang tampil di layar: "U-007" menjadi 7. */
export function angkaNomor(tampil: string): number {
  return Number(tampil.replace(/\D/g, ''));
}
