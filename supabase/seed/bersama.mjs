// Fungsi bersama untuk skrip server: membuat toko, mengisi menu, dan mengosongkan pesanan.
// Memakai kunci service_role, jadi hanya dijalankan di komputer pengelola, tidak pernah di tablet.
import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomInt } from 'node:crypto';

export function klienServer() {
  const url = process.env.VITE_SUPABASE_URL;
  const kunci = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !kunci) {
    throw new Error('VITE_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY harus diisi di .env');
  }
  return createClient(url, kunci, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const kataSandiAcak = () => randomBytes(12).toString('base64url');
export const pinAcak = (panjang = 6) =>
  Array.from({ length: panjang }, () => randomInt(10)).join('');

async function sisip(db, tabel, baris) {
  const { data, error } = await db.from(tabel).insert(baris).select();
  if (error) throw new Error(`Gagal mengisi ${tabel}: ${error.message}`);
  return data;
}

async function aturPin(db, penggunaId, pin) {
  const { error } = await db.rpc('atur_pin', { p_pengguna_id: penggunaId, p_pin: pin });
  if (error) throw new Error(`Gagal mengatur PIN: ${error.message}`);
}

export const SALURAN_BAWAAN = [
  { nama: 'Langsung', jenis: 'langsung' },
  { nama: 'GoFood', jenis: 'pesan_antar' },
  { nama: 'GrabFood', jenis: 'pesan_antar' },
  { nama: 'ShopeeFood', jenis: 'pesan_antar' },
];

export const CARA_BAYAR_BAWAAN = [
  { nama: 'Tunai', jenis: 'tunai' },
  { nama: 'Kartu', jenis: 'non_tunai' },
  { nama: 'QRIS', jenis: 'non_tunai' },
];

/**
 * Membuat toko baru: toko, cabang, satu tablet per cabang, saluran dan cara bayar bawaan,
 * serta akun dan PIN pemilik toko. Bila ada langkah yang gagal, semua yang sudah dibuat dihapus lagi.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} db
 * @param {{
 *   id?: string, nama: string, warnaUtama?: string, emailPemilik: string, namaPemilik: string,
 *   kataSandi?: string, pinPemilik?: string,
 *   cabang: { nama: string, alamat?: string, zonaWaktu?: 'WIB' | 'WITA' | 'WIT' }[],
 * }} isi
 */
export async function buatToko(db, isi) {
  if (!isi.nama?.trim()) throw new Error('Nama toko wajib diisi');
  if (!/^\S+@\S+\.\S+$/.test(isi.emailPemilik ?? '')) throw new Error('Email pemilik toko tidak sah');
  if (!isi.cabang?.length) throw new Error('Toko harus punya minimal satu cabang');
  const kataSandi = isi.kataSandi ?? kataSandiAcak();
  const pinPemilik = isi.pinPemilik ?? pinAcak(6);
  if (!/^[0-9]{4,6}$/.test(pinPemilik)) throw new Error('PIN pemilik harus 4 sampai 6 angka');

  let akunId;
  let tokoId;
  try {
    const akun = await db.auth.admin.createUser({
      email: isi.emailPemilik,
      password: kataSandi,
      email_confirm: true,
    });
    if (akun.error || !akun.data.user) {
      throw new Error(`Gagal membuat akun pemilik toko: ${akun.error?.message}`);
    }
    akunId = akun.data.user.id;

    const [toko] = await sisip(db, 'toko', {
      ...(isi.id ? { id: isi.id } : {}),
      nama: isi.nama.trim(),
      ...(isi.warnaUtama ? { warna_utama: isi.warnaUtama } : {}),
    });
    tokoId = toko.id;

    const cabang = await sisip(
      db,
      'cabang',
      isi.cabang.map((c) => ({
        toko_id: tokoId,
        nama: c.nama,
        alamat: c.alamat ?? '',
        zona_waktu: c.zonaWaktu ?? 'WIB',
      })),
    );
    await sisip(
      db,
      'perangkat',
      cabang.map((c) => ({ toko_id: tokoId, cabang_id: c.id, nama: `Tablet Kasir 1 (${c.nama})` })),
    );
    const saluran = await sisip(
      db,
      'saluran',
      SALURAN_BAWAAN.map((s, urutan) => ({ toko_id: tokoId, ...s, urutan })),
    );
    await sisip(
      db,
      'cara_bayar',
      CARA_BAYAR_BAWAAN.map((c, urutan) => ({ toko_id: tokoId, ...c, urutan })),
    );
    const [pemilik] = await sisip(db, 'pengguna', {
      toko_id: tokoId,
      nama: isi.namaPemilik,
      peran: 'pemilik_toko',
      akun_id: akunId,
    });
    await aturPin(db, pemilik.id, pinPemilik);

    return { tokoId, cabang, saluran, pemilikId: pemilik.id, akunId, email: isi.emailPemilik, kataSandi, pinPemilik };
  } catch (galat) {
    if (tokoId) await db.from('toko').delete().eq('id', tokoId);
    if (akunId) await db.auth.admin.deleteUser(akunId);
    throw galat;
  }
}

/** Menghapus semua pesanan sebuah toko dan mengembalikan nomor pesanan ke 001. */
export async function kosongkanPesanan(db, tokoId) {
  const { data: cabang, error } = await db.from('cabang').select('id').eq('toko_id', tokoId);
  if (error) throw new Error(`Gagal membaca cabang: ${error.message}`);
  const hapus = await db.from('pesanan').delete({ count: 'exact' }).eq('toko_id', tokoId);
  if (hapus.error) throw new Error(`Gagal menghapus pesanan: ${hapus.error.message}`);
  const hitung = await db.from('penghitung_nomor').delete().in('cabang_id', cabang.map((c) => c.id));
  if (hitung.error) throw new Error(`Gagal mengosongkan nomor: ${hitung.error.message}`);
  return hapus.count ?? 0;
}

/** Menghapus toko beserta seluruh datanya dan akun pemiliknya. Tidak dapat dibatalkan. */
export async function hapusToko(db, tokoId) {
  const { data: pemilik } = await db.from('pengguna').select('akun_id').eq('toko_id', tokoId).not('akun_id', 'is', null);
  const { data: perangkat } = await db.from('perangkat').select('akun_id').eq('toko_id', tokoId).not('akun_id', 'is', null);
  await kosongkanPesanan(db, tokoId);
  const { error } = await db.from('toko').delete().eq('id', tokoId);
  if (error) throw new Error(`Gagal menghapus toko: ${error.message}`);
  for (const baris of [...(pemilik ?? []), ...(perangkat ?? [])]) {
    await db.auth.admin.deleteUser(baris.akun_id);
  }
}

/**
 * Mengisi menu sebuah toko.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} db
 * @param {string} tokoId
 * @param {{
 *   kelompok: { kunci: string, nama: string, wajib?: boolean, pilihBanyak?: boolean, pilihan: [string, number][] }[],
 *   kategori: { nama: string, menu: { nama: string, harga: number, kelompok?: string[] }[] }[],
 *   hargaPesanAntar?: (harga: number) => number,
 * }} isi
 */
export async function isiMenu(db, tokoId, isi) {
  const kelompokId = {};
  for (const [urutan, k] of isi.kelompok.entries()) {
    const [baris] = await sisip(db, 'kelompok_pilihan', {
      toko_id: tokoId,
      nama: k.nama,
      wajib: k.wajib ?? false,
      pilih_banyak: k.pilihBanyak ?? false,
      urutan,
    });
    kelompokId[k.kunci] = baris.id;
    await sisip(
      db,
      'pilihan',
      k.pilihan.map(([nama, harga], i) => ({ toko_id: tokoId, kelompok_id: baris.id, nama, harga, urutan: i })),
    );
  }

  const { data: saluranAntar, error } = await db
    .from('saluran')
    .select('id')
    .eq('toko_id', tokoId)
    .eq('jenis', 'pesan_antar');
  if (error) throw new Error(`Gagal membaca saluran: ${error.message}`);

  let jumlahMenu = 0;
  for (const [urutanKategori, k] of isi.kategori.entries()) {
    const [kategori] = await sisip(db, 'kategori', { toko_id: tokoId, nama: k.nama, urutan: urutanKategori });
    const menu = await sisip(
      db,
      'menu',
      k.menu.map((m, urutan) => ({
        toko_id: tokoId,
        kategori_id: kategori.id,
        nama: m.nama,
        harga_dasar: m.harga,
        urutan,
      })),
    );
    jumlahMenu += menu.length;

    const pasangan = [];
    const hargaKhusus = [];
    for (const [i, m] of k.menu.entries()) {
      for (const [urutan, kunci] of (m.kelompok ?? []).entries()) {
        if (!kelompokId[kunci]) throw new Error(`Kelompok pilihan tidak dikenal: ${kunci}`);
        pasangan.push({ toko_id: tokoId, menu_id: menu[i].id, kelompok_id: kelompokId[kunci], urutan });
      }
      if (isi.hargaPesanAntar) {
        for (const s of saluranAntar) {
          hargaKhusus.push({ toko_id: tokoId, menu_id: menu[i].id, saluran_id: s.id, harga: isi.hargaPesanAntar(m.harga) });
        }
      }
    }
    if (pasangan.length) await sisip(db, 'menu_kelompok_pilihan', pasangan);
    if (hargaKhusus.length) await sisip(db, 'harga_saluran', hargaKhusus);
  }
  return jumlahMenu;
}

/** Menambah kasir dengan PIN-nya di sebuah cabang. */
export async function tambahKasir(db, tokoId, cabangId, nama, pin) {
  const [kasir] = await sisip(db, 'pengguna', { toko_id: tokoId, nama, peran: 'kasir', cabang_id: cabangId });
  await aturPin(db, kasir.id, pin);
  return kasir;
}
