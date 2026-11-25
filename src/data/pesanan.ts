import { supabase } from './supabase';
import type { Pesanan } from './jenis';

export type BarisKirim = { menu_id: string; jumlah: number; pilihan_ids: string[]; catatan: string };

export type PermintaanPesanan = {
  token: string;
  /** Kunci yang sama pada kiriman ulang mencegah pesanan tercatat dua kali. */
  kunciPermintaan: string;
  saluranId: string;
  baris: BarisKirim[];
  totalTampil: number;
  caraBayarId?: string | null;
  uangDiterima?: number | null;
  nomorReferensi?: string | null;
  nomorPesananLayanan?: string | null;
};

/** Galat dari server berikut rinciannya (misalnya nama menu yang habis). */
export class GalatServer extends Error {
  constructor(
    message: string,
    readonly rincian?: string,
  ) {
    super(message);
  }
}

export async function catatPesanan(p: PermintaanPesanan): Promise<Pesanan> {
  const { data, error } = await supabase.rpc('catat_pesanan', {
    p_token: p.token,
    p_kunci_permintaan: p.kunciPermintaan,
    p_saluran_id: p.saluranId,
    p_baris: p.baris,
    p_total_tampil: p.totalTampil,
    p_cara_bayar_id: p.caraBayarId ?? null,
    p_uang_diterima: p.uangDiterima ?? null,
    p_nomor_referensi: p.nomorReferensi?.trim() || null,
    p_nomor_pesanan_layanan: p.nomorPesananLayanan?.trim() || null,
  });
  if (error) throw new GalatServer(error.message, error.details ?? undefined);
  return data as Pesanan;
}

type BarisMentah = Omit<Pesanan, 'baris' | 'pembayaran'> & {
  baris: Pesanan['baris'];
  pembayaran: NonNullable<Pesanan['pembayaran']>[] | NonNullable<Pesanan['pembayaran']> | null;
};

/** Semua pesanan sebuah cabang pada satu hari usaha, berurutan menurut nomor. */
export async function muatPesanan(cabangId: string, hariUsaha: string): Promise<Pesanan[]> {
  const { data, error } = await supabase
    .from('pesanan')
    .select('*, baris:baris_pesanan(*), pembayaran(*)')
    .eq('cabang_id', cabangId)
    .eq('hari_usaha', hariUsaha)
    .order('nomor');
  if (error) throw new GalatServer(error.message);
  return ((data ?? []) as BarisMentah[]).map((p) => ({
    ...p,
    baris: [...p.baris].sort((a, b) => a.urutan - b.urutan),
    pembayaran: Array.isArray(p.pembayaran) ? (p.pembayaran[0] ?? null) : p.pembayaran,
  }));
}

export async function ubahStatusPesanan(
  token: string,
  pesananId: string,
  status: 'sedang_dibuat' | 'siap_diambil' | 'sudah_diambil',
): Promise<void> {
  const { error } = await supabase.rpc('ubah_status_pesanan', { p_token: token, p_pesanan_id: pesananId, p_status: status });
  if (error) throw new GalatServer(error.message);
}

/** Membatalkan pesanan lunas. `token` diisi sesi pemilik toko bila dilakukan dari tablet cabang. */
export async function batalkanPesanan(pesananId: string, alasan: string, token: string | null): Promise<void> {
  const { error } = await supabase.rpc('batalkan_pesanan', { p_pesanan_id: pesananId, p_alasan: alasan, p_token: token });
  if (error) throw new GalatServer(error.message);
}

/** Memanggil `saatBerubah` setiap kali ada pesanan cabang ini yang bertambah atau berubah. */
export function pantauPesanan(cabangId: string, saatBerubah: () => void): () => void {
  const kanal = supabase
    .channel(`pesanan:${cabangId}:${crypto.randomUUID()}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pesanan', filter: `cabang_id=eq.${cabangId}` }, saatBerubah)
    .subscribe();
  return () => {
    void supabase.removeChannel(kanal);
  };
}

export type PesananBercabang = Pesanan & { nama_cabang: string };

const UKURAN_HALAMAN = 500;

/** Pesanan dalam rentang hari usaha untuk satu atau beberapa cabang, diambil halaman demi halaman. */
export async function muatPesananRentang(
  cabang: { id: string; nama: string }[],
  dari: string,
  sampai: string,
): Promise<PesananBercabang[]> {
  if (cabang.length === 0) return [];
  const nama = new Map(cabang.map((c) => [c.id, c.nama]));
  const hasil: PesananBercabang[] = [];
  for (let awal = 0; ; awal += UKURAN_HALAMAN) {
    const { data, error } = await supabase
      .from('pesanan')
      .select('*, baris:baris_pesanan(*), pembayaran(*)')
      .in('cabang_id', [...nama.keys()])
      .gte('hari_usaha', dari)
      .lte('hari_usaha', sampai)
      .order('hari_usaha')
      .order('cabang_id')
      .order('nomor')
      .range(awal, awal + UKURAN_HALAMAN - 1);
    if (error) throw new GalatServer(error.message);
    for (const p of (data ?? []) as BarisMentah[]) {
      hasil.push({
        ...p,
        baris: [...p.baris].sort((a, b) => a.urutan - b.urutan),
        pembayaran: Array.isArray(p.pembayaran) ? (p.pembayaran[0] ?? null) : p.pembayaran,
        nama_cabang: nama.get(p.cabang_id) ?? '',
      });
    }
    if ((data ?? []).length < UKURAN_HALAMAN) return hasil;
  }
}
