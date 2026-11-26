export type ZonaWaktu = 'WIB' | 'WITA' | 'WIT';
export type Peran = 'pemilik_toko' | 'kasir';

export type Toko = {
  id: string;
  nama: string;
  logo_url: string | null;
  warna_utama: string;
  pajak_persen: number;
  jam_ganti_hari: number;
  teks_kepala_struk: string;
  teks_kaki_struk: string;
};

export type Cabang = {
  id: string; toko_id: string; nama: string; kode: string; alamat: string; zona_waktu: ZonaWaktu; aktif: boolean;
  /** Pelanggan boleh memesan sendiri dari QR meja di cabang ini. */
  pesan_sendiri: boolean;
};

export type Pengguna = { id: string; toko_id: string; nama: string; peran: Peran; cabang_id: string | null; aktif: boolean };

export type Perangkat = {
  id: string;
  toko_id: string;
  cabang_id: string;
  nama: string;
  akun_id: string | null;
  aktif: boolean;
};

/** Sesi PIN seorang pengguna di tablet cabang. */
export type SesiPin = {
  token: string;
  pengguna_id: string;
  nama: string;
  peran: Peran;
  kedaluwarsa_pada: string;
  wewenang_sampai: string | null;
};

export type HasilBukaSesi =
  | { berhasil: true; sesi: SesiPin }
  | { berhasil: false; galat: 'pin_salah'; sisaPercobaan: number }
  | { berhasil: false; galat: 'terkunci'; terkunciSampai: string }
  | { berhasil: false; galat: 'pin_belum_diatur' };

export type JenisSaluran = 'langsung' | 'pesan_antar';
export type Saluran = { id: string; nama: string; jenis: JenisSaluran; urutan: number };
export type CaraBayar = { id: string; nama: string; jenis: 'tunai' | 'non_tunai'; urutan: number };
export type Kategori = { id: string; nama: string; urutan: number };

export type PilihanKatalog = { id: string; nama: string; harga: number };
export type KelompokKatalog = {
  id: string;
  nama: string;
  wajib: boolean;
  pilih_banyak: boolean;
  pilihan: PilihanKatalog[];
};
export type MenuKatalog = {
  id: string;
  nama: string;
  kategori_id: string;
  harga_dasar: number;
  /** Harga khusus per saluran; saluran yang tidak tercantum memakai harga dasar. */
  hargaSaluran: Record<string, number>;
  kelompok: KelompokKatalog[];
  habis: boolean;
};

/** Semua yang dibutuhkan layar Kasir di sebuah cabang. */
export type Katalog = {
  kategori: Kategori[];
  menu: MenuKatalog[];
  saluran: Saluran[];
  caraBayar: CaraBayar[];
};

export type StatusPesanan = 'sedang_dibuat' | 'siap_diambil' | 'sudah_diambil' | 'dibatalkan';

export type BarisPesanan = {
  id: string;
  nama_menu: string;
  harga_satuan: number;
  jumlah: number;
  total_baris: number;
  pilihan: { pilihan_id: string; kelompok: string; nama: string; harga: number }[];
  catatan: string;
  urutan: number;
};

export type Pembayaran = {
  nama_cara_bayar: string;
  jenis_cara_bayar: 'tunai' | 'non_tunai';
  jumlah: number;
  uang_diterima: number | null;
  kembalian: number | null;
  nomor_referensi: string | null;
};

export type Pesanan = {
  id: string;
  cabang_id: string;
  hari_usaha: string;
  nomor: number;
  /** Awalan cabang yang berlaku saat pesanan dibuat; kosong berarti tanpa awalan. */
  kode_cabang: string;
  nama_saluran: string;
  jenis_saluran: JenisSaluran;
  nomor_pesanan_layanan: string | null;
  status: StatusPesanan;
  subtotal: number;
  pajak: number;
  total: number;
  nama_kasir: string;
  dibuat_pada: string;
  jadi_pada: string | null;
  diambil_pada: string | null;
  dibatalkan_pada: string | null;
  alasan_batal: string | null;
  /** 'mandiri' untuk pesanan yang dibuat pelanggan dari HP-nya. */
  asal: 'kasir' | 'mandiri';
  /** Meja pemesan, hanya untuk pesan sendiri. */
  nama_meja: string | null;
  baris: BarisPesanan[];
  pembayaran: Pembayaran | null;
};
