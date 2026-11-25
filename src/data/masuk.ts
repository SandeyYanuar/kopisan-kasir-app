import { supabase } from './supabase';
import type { Cabang, HasilBukaSesi, Pengguna, Perangkat, SesiPin, Toko } from './jenis';

export type Keadaan =
  | { jenis: 'belum_masuk'; catatan?: string }
  | { jenis: 'tablet'; toko: Toko; cabang: Cabang; perangkat: Perangkat; pengguna: Pengguna[] }
  | { jenis: 'pemilik'; toko: Toko; pengguna: Pengguna };

function lempar(galat: { message: string } | null): void {
  if (galat) throw new Error(galat.message);
}

/** Menentukan apa perangkat ini: belum masuk, tablet cabang, atau akun pemilik toko. */
export async function muatKeadaan(): Promise<Keadaan> {
  const { data: sesi } = await supabase.auth.getSession();
  const akunId = sesi.session?.user.id;
  if (!akunId) return { jenis: 'belum_masuk' };

  const perangkat = await supabase.from('perangkat').select('*').eq('akun_id', akunId).maybeSingle();
  lempar(perangkat.error);
  if (perangkat.data) {
    const [toko, cabang, pengguna] = await Promise.all([
      supabase.from('toko').select('*').maybeSingle(),
      supabase.from('cabang').select('*').eq('id', perangkat.data.cabang_id).maybeSingle(),
      supabase.from('pengguna').select('*').eq('aktif', true).order('peran').order('nama'),
    ]);
    lempar(toko.error ?? cabang.error ?? pengguna.error);
    // Tablet, cabang, atau tokonya dimatikan: server tidak lagi memberi data apa pun.
    if (!perangkat.data.aktif || !toko.data || !cabang.data) {
      return {
        jenis: 'belum_masuk',
        catatan: 'Tablet ini sudah tidak aktif. Minta pemilik toko mengaktifkannya lagi atau membuat kode pendaftaran baru.',
      };
    }
    return {
      jenis: 'tablet',
      toko: toko.data as Toko,
      cabang: cabang.data as Cabang,
      perangkat: perangkat.data as Perangkat,
      pengguna: (pengguna.data ?? []) as Pengguna[],
    };
  }

  const pemilik = await supabase.from('pengguna').select('*').eq('akun_id', akunId).maybeSingle();
  lempar(pemilik.error);
  if (pemilik.data) {
    const toko = await supabase.from('toko').select('*').maybeSingle();
    lempar(toko.error);
    if (!toko.data || !pemilik.data.aktif) {
      return { jenis: 'belum_masuk', catatan: 'Toko ini sedang tidak aktif. Hubungi pengelola aplikasi.' };
    }
    return { jenis: 'pemilik', toko: toko.data as Toko, pengguna: pemilik.data as Pengguna };
  }

  // Akun ada tetapi belum terikat ke apa pun, misalnya tablet yang belum memakai kodenya.
  return { jenis: 'belum_masuk' };
}

export async function masukPemilik(email: string, kataSandi: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: kataSandi });
  lempar(error);
}

/** Membuang sesi login yang tersimpan di perangkat ini lalu membuat akun perangkat baru. */
async function akunPerangkatBaru(): Promise<void> {
  await supabase.auth.signOut({ scope: 'local' });
  const { error } = await supabase.auth.signInAnonymously();
  lempar(error);
}

/**
 * Mengikat tablet ini ke sebuah cabang dengan kode sekali pakai dari pemilik toko.
 *
 * Perangkat bisa masih menyimpan sesi dari akun yang sudah tidak ada di server (misalnya akun
 * perangkat lama yang dihapus). Sesi seperti itu tidak dapat diikat ke tablet mana pun, jadi
 * diperiksa dulu ke server dan diganti akun perangkat baru bila sudah tidak berlaku.
 */
export async function daftarkanTablet(kode: string): Promise<void> {
  const { data: sesi } = await supabase.auth.getSession();
  if (!sesi.session) {
    await akunPerangkatBaru();
  } else {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) await akunPerangkatBaru();
  }

  let { error } = await supabase.rpc('pakai_kode_perangkat', { p_kode: kode });
  // Akun terhapus tepat di antara pemeriksaan dan pendaftaran: ganti akun lalu coba sekali lagi.
  if (error && /perangkat_akun_id_fkey/.test(error.message)) {
    await akunPerangkatBaru();
    ({ error } = await supabase.rpc('pakai_kode_perangkat', { p_kode: kode }));
  }
  lempar(error);
}

export async function keluar(): Promise<void> {
  await supabase.auth.signOut();
}

export async function bukaSesi(penggunaId: string, pin: string): Promise<HasilBukaSesi> {
  const { data, error } = await supabase.rpc('buka_sesi', { p_pengguna_id: penggunaId, p_pin: pin });
  lempar(error);
  if (data?.galat === 'pin_salah') return { berhasil: false, galat: 'pin_salah', sisaPercobaan: data.sisa_percobaan };
  if (data?.galat === 'terkunci') return { berhasil: false, galat: 'terkunci', terkunciSampai: data.terkunci_sampai };
  if (data?.galat === 'pin_belum_diatur') return { berhasil: false, galat: 'pin_belum_diatur' };
  if (!data?.token) throw new Error('Jawaban server tidak dikenal');
  return { berhasil: true, sesi: data as SesiPin };
}

export async function tutupSesi(token: string): Promise<void> {
  await supabase.rpc('tutup_sesi', { p_token: token });
}

/** Memperpanjang wewenang pemilik toko; mengembalikan batas waktu barunya. */
export async function perpanjangWewenang(token: string): Promise<string> {
  const { data, error } = await supabase.rpc('perpanjang_sesi', { p_token: token });
  lempar(error);
  return data as string;
}
