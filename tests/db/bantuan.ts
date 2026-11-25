import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

function wajib(nama: string): string {
  const nilai = process.env[nama];
  if (!nilai) throw new Error(`Variabel ${nama} belum diisi di .env`);
  return nilai;
}

const URL_SUPABASE = wajib('VITE_SUPABASE_URL');
const KUNCI_ANON = wajib('VITE_SUPABASE_ANON_KEY');
const KUNCI_SERVICE = wajib('SUPABASE_SERVICE_ROLE_KEY');

const tanpaSesi = { auth: { persistSession: false, autoRefreshToken: false } };

/** Klien dengan hak penuh, melewati aturan akses. Hanya untuk menyiapkan dan membersihkan data uji. */
export const admin: SupabaseClient = createClient(URL_SUPABASE, KUNCI_SERVICE, tanpaSesi);

/** Klien tanpa login, seperti orang luar yang hanya tahu alamat aplikasi. */
export function klienTanpaLogin(): SupabaseClient {
  return createClient(URL_SUPABASE, KUNCI_ANON, tanpaSesi);
}

export type Akun = { id: string; klien: SupabaseClient };

const KATA_SANDI = `Uji-${randomUUID()}`;

/** Membuat akun login baru dan klien yang sudah masuk sebagai akun itu. */
export async function buatAkun(label: string): Promise<Akun> {
  const email = `uji-${label}-${randomUUID()}@contoh.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: KATA_SANDI,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`Gagal membuat akun ${label}: ${error?.message}`);
  const klien = createClient(URL_SUPABASE, KUNCI_ANON, tanpaSesi);
  const masuk = await klien.auth.signInWithPassword({ email, password: KATA_SANDI });
  if (masuk.error) throw new Error(`Gagal masuk sebagai ${label}: ${masuk.error.message}`);
  return { id: data.user.id, klien };
}

export async function hapusAkun(akun: Akun | undefined): Promise<void> {
  if (akun) await admin.auth.admin.deleteUser(akun.id);
}

async function sisip<T extends Record<string, unknown>>(tabel: string, baris: T): Promise<T & { id: string }> {
  const { data, error } = await admin.from(tabel).insert(baris).select().single();
  if (error) throw new Error(`Gagal mengisi ${tabel}: ${error.message}`);
  return data as T & { id: string };
}

export type TokoUji = {
  tokoId: string;
  cabang: [string, string];
  pemilik: Akun;
  /** Tablet di cabang pertama dan kedua. */
  tablet: [Akun, Akun];
  /** id baris contoh di setiap tabel, untuk dicoba dibaca dan diubah pihak lain. */
  id: {
    penggunaPemilik: string;
    kasir: [string, string];
    perangkat: [string, string];
    saluranLangsung: string;
    saluranAntar: string;
    tunai: string;
    qris: string;
    kategori: string;
    menu: string;
    kelompok: string;
    pilihan: string;
    pesanan: [string, string];
  };
};

/**
 * Membuat satu toko lengkap dengan dua cabang, pemilik, dua tablet, menu, dan
 * satu pesanan lunas di tiap cabang. Semua lewat klien admin.
 */
export async function buatTokoUji(label: string): Promise<TokoUji> {
  const toko = await sisip('toko', { nama: `Toko Uji ${label} ${randomUUID().slice(0, 8)}` });
  const tokoId = toko.id;
  const cabang1 = await sisip('cabang', { toko_id: tokoId, nama: `${label} Cabang 1`, zona_waktu: 'WIB' });
  const cabang2 = await sisip('cabang', { toko_id: tokoId, nama: `${label} Cabang 2`, zona_waktu: 'WITA' });

  const pemilik = await buatAkun(`pemilik-${label}`);
  const tablet1 = await buatAkun(`tablet-${label}-1`);
  const tablet2 = await buatAkun(`tablet-${label}-2`);

  const penggunaPemilik = await sisip('pengguna', {
    toko_id: tokoId, nama: `Pemilik ${label}`, peran: 'pemilik_toko', akun_id: pemilik.id,
  });
  const kasir1 = await sisip('pengguna', { toko_id: tokoId, nama: `Kasir ${label} 1`, peran: 'kasir', cabang_id: cabang1.id });
  const kasir2 = await sisip('pengguna', { toko_id: tokoId, nama: `Kasir ${label} 2`, peran: 'kasir', cabang_id: cabang2.id });
  await sisip('rahasia_pengguna', { pengguna_id: kasir1.id, pin_hash: 'rahasia-uji' } as never);

  const perangkat1 = await sisip('perangkat', { toko_id: tokoId, cabang_id: cabang1.id, nama: 'Tablet 1', akun_id: tablet1.id });
  const perangkat2 = await sisip('perangkat', { toko_id: tokoId, cabang_id: cabang2.id, nama: 'Tablet 2', akun_id: tablet2.id });
  await admin.from('pendaftaran_perangkat').insert({
    perangkat_id: perangkat1.id, kode_hash: 'kode-uji', kedaluwarsa_pada: new Date(Date.now() + 3_600_000).toISOString(),
  });

  const saluranLangsung = await sisip('saluran', { toko_id: tokoId, nama: 'Langsung', jenis: 'langsung' });
  const saluranAntar = await sisip('saluran', { toko_id: tokoId, nama: 'GoFood', jenis: 'pesan_antar' });
  const tunai = await sisip('cara_bayar', { toko_id: tokoId, nama: 'Tunai', jenis: 'tunai' });
  const qris = await sisip('cara_bayar', { toko_id: tokoId, nama: 'QRIS', jenis: 'non_tunai' });

  const kategori = await sisip('kategori', { toko_id: tokoId, nama: 'Kopi' });
  const menu = await sisip('menu', { toko_id: tokoId, kategori_id: kategori.id, nama: 'Latte', harga_dasar: 28_000 });
  const kelompok = await sisip('kelompok_pilihan', { toko_id: tokoId, nama: 'Ukuran', wajib: true });
  const pilihan = await sisip('pilihan', { toko_id: tokoId, kelompok_id: kelompok.id, nama: 'Large', harga: 6_000 });

  const isi = async (tabel: string, baris: Record<string, unknown>) => {
    const { error } = await admin.from(tabel).insert(baris);
    if (error) throw new Error(`Gagal mengisi ${tabel}: ${error.message}`);
  };
  await isi('menu_kelompok_pilihan', { toko_id: tokoId, menu_id: menu.id, kelompok_id: kelompok.id });
  await isi('harga_saluran', { toko_id: tokoId, menu_id: menu.id, saluran_id: saluranAntar.id, harga: 34_000 });
  await isi('ketersediaan_menu', { toko_id: tokoId, menu_id: menu.id, cabang_id: cabang1.id, habis: true });
  await isi('ketersediaan_menu', { toko_id: tokoId, menu_id: menu.id, cabang_id: cabang2.id });

  const pesanan: string[] = [];
  for (const [cabangId, kasirId, perangkatId] of [
    [cabang1.id, kasir1.id, perangkat1.id],
    [cabang2.id, kasir2.id, perangkat2.id],
  ] as const) {
    const satu = await sisip('pesanan', {
      toko_id: tokoId, cabang_id: cabangId, hari_usaha: '2026-11-23', nomor: 1,
      saluran_id: saluranLangsung.id, nama_saluran: 'Langsung', jenis_saluran: 'langsung',
      subtotal: 34_000, pajak: 0, total: 34_000,
      kasir_id: kasirId, nama_kasir: 'Kasir', perangkat_id: perangkatId,
    });
    await isi('baris_pesanan', {
      toko_id: tokoId, cabang_id: cabangId, pesanan_id: satu.id, menu_id: menu.id,
      nama_menu: 'Latte', harga_satuan: 34_000, jumlah: 1, total_baris: 34_000,
    });
    await isi('pembayaran', {
      toko_id: tokoId, cabang_id: cabangId, pesanan_id: satu.id, cara_bayar_id: tunai.id,
      nama_cara_bayar: 'Tunai', jenis_cara_bayar: 'tunai', jumlah: 34_000, uang_diterima: 50_000, kembalian: 16_000,
    });
    await isi('penghitung_nomor', { cabang_id: cabangId, hari_usaha: '2026-11-23', terakhir: 1 });
    pesanan.push(satu.id);
  }

  return {
    tokoId,
    cabang: [cabang1.id, cabang2.id],
    pemilik,
    tablet: [tablet1, tablet2],
    id: {
      penggunaPemilik: penggunaPemilik.id,
      kasir: [kasir1.id, kasir2.id],
      perangkat: [perangkat1.id, perangkat2.id],
      saluranLangsung: saluranLangsung.id,
      saluranAntar: saluranAntar.id,
      tunai: tunai.id,
      qris: qris.id,
      kategori: kategori.id,
      menu: menu.id,
      kelompok: kelompok.id,
      pilihan: pilihan.id,
      pesanan: [pesanan[0]!, pesanan[1]!],
    },
  };
}

export async function hapusTokoUji(toko: TokoUji | undefined): Promise<void> {
  if (!toko) return;
  // Pesanan menahan penghapusan cabang, saluran, dan cara bayar, jadi dihapus lebih dulu.
  await admin.from('pesanan').delete().eq('toko_id', toko.tokoId);
  await admin.from('toko').delete().eq('id', toko.tokoId);
  await Promise.all([hapusAkun(toko.pemilik), hapusAkun(toko.tablet[0]), hapusAkun(toko.tablet[1])]);
}

/** Semua tabel yang membawa `toko_id`. */
export const TABEL_BERTOKO = [
  'cabang', 'pengguna', 'perangkat', 'saluran', 'cara_bayar', 'kategori', 'menu', 'harga_saluran',
  'ketersediaan_menu', 'kelompok_pilihan', 'pilihan', 'menu_kelompok_pilihan',
  'pesanan', 'baris_pesanan', 'pembayaran',
] as const;

/** Tabel yang hanya boleh disentuh fungsi server. */
export const TABEL_TERTUTUP = [
  'rahasia_pengguna', 'pendaftaran_perangkat', 'penghitung_nomor', 'admin_aplikasi',
] as const;

/** Tabel bertoko yang juga membawa `cabang_id` dan harus terbatas per cabang untuk tablet. */
export const TABEL_PER_CABANG = ['ketersediaan_menu', 'pesanan', 'baris_pesanan', 'pembayaran'] as const;

export const SEMUA_TABEL = ['toko', ...TABEL_BERTOKO, ...TABEL_TERTUTUP] as const;

/** Klien kedua untuk akun yang sama, dengan kepala permintaan tambahan (misalnya sesi pemilik toko). */
export async function klienDenganKepala(akun: Akun, kepala: Record<string, string>): Promise<SupabaseClient> {
  const { data } = await akun.klien.auth.getSession();
  if (!data.session) throw new Error('Akun uji tidak punya sesi login');
  const klien = createClient(URL_SUPABASE, KUNCI_ANON, { ...tanpaSesi, global: { headers: kepala } });
  const { error } = await klien.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (error) throw new Error(`Gagal menyalin sesi login: ${error.message}`);
  return klien;
}
