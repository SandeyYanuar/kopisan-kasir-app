import { supabase } from './supabase';
import { GalatServer } from './pesanan';
import type { Kategori, MenuKatalog, StatusPesanan } from './jenis';
import type { BarisKirim } from './pesanan';

/** Menu seperti yang dilihat pelanggan: harga saluran Langsung, ditambah fotonya. */
export type MenuPesan = MenuKatalog & { foto_url: string | null };

export type KatalogPesan = {
  toko: { nama: string; warna_utama: string; logo_url: string | null; pajak_persen: number; percobaan: boolean };
  cabang: { nama: string };
  meja: { nama: string; jenis: 'meja' | 'ambil_sendiri' };
  kategori: Pick<Kategori, 'id' | 'nama'>[];
  menu: MenuPesan[];
};

export type StatusMandiri = {
  kunci: string;
  kode: string;
  nama_meja: string;
  subtotal: number;
  pajak: number;
  total: number;
  dibuat_pada: string;
  status: 'menunggu' | 'lunas' | 'tidak_dibayar';
  baris: { nama_menu: string; jumlah: number; harga_satuan: number; pilihan: { nama: string }[]; catatan: string }[];
  /** Terisi setelah lunas: nomor yang dipanggil barista dan perjalanannya. */
  pesanan: { nomor: number; kode_cabang: string; status: StatusPesanan } | null;
};

type MenuMentah = {
  id: string; nama: string; kategori_id: string; foto_url: string | null; harga: number; habis: boolean;
  kelompok: { id: string; nama: string; wajib: boolean; pilih_banyak: boolean; pilihan: { id: string; nama: string; harga: number }[] | null }[];
};

/** Menu untuk QR sebuah meja. Dapat dipanggil tanpa akun. */
export async function muatKatalogPesan(kode: string): Promise<KatalogPesan> {
  const { data, error } = await supabase.rpc('katalog_pesan', { p_kode: kode });
  if (error) throw new GalatServer(error.message);
  const mentah = data as Omit<KatalogPesan, 'menu'> & { menu: MenuMentah[] };
  const adaMenu = new Set(mentah.menu.map((m) => m.kategori_id));
  return {
    ...mentah,
    kategori: mentah.kategori.filter((k) => adaMenu.has(k.id)),
    menu: mentah.menu.map((m) => ({
      id: m.id, nama: m.nama, kategori_id: m.kategori_id, foto_url: m.foto_url, habis: m.habis,
      harga_dasar: m.harga, hargaSaluran: {},
      kelompok: m.kelompok.map((k) => ({ ...k, pilihan: k.pilihan ?? [] })),
    })),
  };
}

export async function buatPesananMandiri(kode: string, kunci: string, baris: BarisKirim[], totalTampil: number): Promise<StatusMandiri> {
  const { data, error } = await supabase.rpc('buat_pesanan_mandiri', { p_kode: kode, p_kunci: kunci, p_baris: baris, p_total_tampil: totalTampil });
  if (error) throw new GalatServer(error.message, error.details ?? undefined);
  return data as StatusMandiri;
}

export async function statusPesananMandiri(kunci: string[]): Promise<StatusMandiri[]> {
  if (kunci.length === 0) return [];
  const { data, error } = await supabase.rpc('status_pesanan_mandiri', { p_kunci: kunci });
  if (error) throw new GalatServer(error.message);
  return (data ?? []) as StatusMandiri[];
}

// --- Sisi kasir ------------------------------------------------------------

/** Pesan sendiri yang menunggu pembayaran, seperti yang dibaca tablet cabang. */
export type MandiriMenunggu = {
  id: string;
  nama_meja: string;
  kode: string;
  total: number;
  dibuat_pada: string;
  hitung: { siap: StatusMandiri['baris'] };
};

/** Kasir masih boleh mengonfirmasi sampai satu jam; setelah itu pesanan hilang dari layar. */
const BATAS_TAMPIL = 60 * 60_000;

export async function muatMandiriMenunggu(cabangId: string): Promise<MandiriMenunggu[]> {
  const { data, error } = await supabase
    .from('pesanan_mandiri')
    .select('id, nama_meja, kode, total, dibuat_pada, hitung')
    .eq('cabang_id', cabangId)
    .eq('status', 'menunggu')
    .gt('dibuat_pada', new Date(Date.now() - BATAS_TAMPIL).toISOString())
    .order('dibuat_pada');
  if (error) throw new GalatServer(error.message);
  return (data ?? []) as MandiriMenunggu[];
}

export function pantauMandiri(cabangId: string, saatBerubah: () => void): () => void {
  const kanal = supabase
    .channel(`mandiri:${cabangId}:${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pesanan_mandiri', filter: `cabang_id=eq.${cabangId}` }, saatBerubah)
    .subscribe();
  return () => {
    void supabase.removeChannel(kanal);
  };
}

export async function konfirmasiBayarMandiri(p: { token: string; id: string; caraBayarId: string; uangDiterima: number | null; nomorReferensi: string }): Promise<void> {
  const { error } = await supabase.rpc('konfirmasi_bayar_mandiri', {
    p_token: p.token, p_mandiri_id: p.id, p_cara_bayar_id: p.caraBayarId,
    p_uang_diterima: p.uangDiterima, p_nomor_referensi: p.nomorReferensi.trim() || null,
  });
  if (error) throw new GalatServer(error.message);
}

export async function tolakPesananMandiri(token: string, id: string): Promise<void> {
  const { error } = await supabase.rpc('tolak_pesanan_mandiri', { p_token: token, p_mandiri_id: id });
  if (error) throw new GalatServer(error.message);
}
