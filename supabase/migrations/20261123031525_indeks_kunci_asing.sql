-- Indeks yang menutup setiap kunci asing gabungan (x_id, toko_id), sesuai saran pemeriksa Supabase.
-- Indeks satu kolom yang lama menjadi berlebih dan dihapus.

create index baris_pesanan_pesanan_toko_idx on public.baris_pesanan (pesanan_id, toko_id);
create index baris_pesanan_menu_toko_idx on public.baris_pesanan (menu_id, toko_id);
create index baris_pesanan_cabang_toko_idx on public.baris_pesanan (cabang_id, toko_id);
drop index if exists public.baris_pesanan_pesanan_id_idx;
drop index if exists public.baris_pesanan_menu_id_idx;

create index harga_saluran_saluran_toko_idx on public.harga_saluran (saluran_id, toko_id);
create index harga_saluran_menu_toko_idx on public.harga_saluran (menu_id, toko_id);
drop index if exists public.harga_saluran_saluran_id_idx;

create index ketersediaan_menu_cabang_toko_idx on public.ketersediaan_menu (cabang_id, toko_id);
create index ketersediaan_menu_menu_toko_idx on public.ketersediaan_menu (menu_id, toko_id);
drop index if exists public.ketersediaan_menu_cabang_id_idx;

create index menu_kategori_toko_idx on public.menu (kategori_id, toko_id);
drop index if exists public.menu_kategori_id_idx;

create index menu_kelompok_pilihan_kelompok_toko_idx on public.menu_kelompok_pilihan (kelompok_id, toko_id);
create index menu_kelompok_pilihan_menu_toko_idx on public.menu_kelompok_pilihan (menu_id, toko_id);
drop index if exists public.menu_kelompok_pilihan_kelompok_id_idx;

create index pembayaran_pesanan_toko_idx on public.pembayaran (pesanan_id, toko_id);
create index pembayaran_cara_bayar_toko_idx on public.pembayaran (cara_bayar_id, toko_id);
create index pembayaran_cabang_toko_idx on public.pembayaran (cabang_id, toko_id);
drop index if exists public.pembayaran_cara_bayar_id_idx;

create index pengguna_cabang_toko_idx on public.pengguna (cabang_id, toko_id);
drop index if exists public.pengguna_cabang_id_idx;

create index perangkat_cabang_toko_idx on public.perangkat (cabang_id, toko_id);
drop index if exists public.perangkat_cabang_id_idx;

create index pesanan_cabang_toko_idx on public.pesanan (cabang_id, toko_id);
create index pesanan_saluran_toko_idx on public.pesanan (saluran_id, toko_id);
create index pesanan_kasir_toko_idx on public.pesanan (kasir_id, toko_id);
create index pesanan_perangkat_toko_idx on public.pesanan (perangkat_id, toko_id);
create index pesanan_dibatalkan_oleh_toko_idx on public.pesanan (dibatalkan_oleh, toko_id);

create index pilihan_kelompok_toko_idx on public.pilihan (kelompok_id, toko_id);
drop index if exists public.pilihan_kelompok_id_idx;

create index sesi_pin_toko_idx on public.sesi_pin (toko_id);
