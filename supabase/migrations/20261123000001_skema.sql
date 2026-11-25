-- Tahap 1, langkah 3: skema data.
-- Semua tabel selain `toko` dan `admin_aplikasi` membawa `toko_id`.
-- Kunci asing gabungan (id, toko_id) memastikan sebuah baris tidak dapat menunjuk data toko lain.

-- Skema `private` tidak terbuka lewat API; isinya fungsi pembantu dan pemicu.
create schema if not exists private;

-- ---------------------------------------------------------------------------
-- Toko dan cabang
-- ---------------------------------------------------------------------------

create table public.toko (
  id uuid primary key default gen_random_uuid(),
  nama text not null check (length(btrim(nama)) > 0),
  logo_url text,
  warna_utama text not null default '#7c4a21' check (warna_utama ~ '^#[0-9a-fA-F]{6}$'),
  pajak_persen numeric(5, 2) not null default 0 check (pajak_persen >= 0 and pajak_persen <= 100),
  jam_ganti_hari smallint not null default 4 check (jam_ganti_hari between 0 and 23),
  teks_kepala_struk text not null default '',
  teks_kaki_struk text not null default '',
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now()
);

create table public.cabang (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  nama text not null check (length(btrim(nama)) > 0),
  alamat text not null default '',
  zona_waktu text not null default 'WIB' check (zona_waktu in ('WIB', 'WITA', 'WIT')),
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now(),
  unique (id, toko_id)
);
create index on public.cabang (toko_id);

-- ---------------------------------------------------------------------------
-- Orang dan perangkat
-- ---------------------------------------------------------------------------

-- Pemilik aplikasi: dapat mengelola semua toko (layarnya baru ada di tahap 4).
create table public.admin_aplikasi (
  akun_id uuid primary key references auth.users (id) on delete cascade
);

create table public.pengguna (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  nama text not null check (length(btrim(nama)) > 0),
  peran text not null check (peran in ('pemilik_toko', 'kasir')),
  -- Kasir terikat pada satu cabang; pemilik toko tidak.
  cabang_id uuid,
  -- Hanya pemilik toko yang punya akun login sendiri.
  akun_id uuid unique references auth.users (id) on delete set null,
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now(),
  unique (id, toko_id),
  foreign key (cabang_id, toko_id) references public.cabang (id, toko_id) on delete cascade,
  check ((peran = 'kasir') = (cabang_id is not null)),
  check (peran = 'pemilik_toko' or akun_id is null)
);
create index on public.pengguna (toko_id);
create index on public.pengguna (cabang_id);

-- PIN teracak. Dipisah dari `pengguna` supaya tidak pernah terbaca dari tablet;
-- hanya fungsi server yang mengaksesnya.
create table public.rahasia_pengguna (
  pengguna_id uuid primary key references public.pengguna (id) on delete cascade,
  pin_hash text not null,
  diubah_pada timestamptz not null default now()
);

create table public.perangkat (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  cabang_id uuid not null,
  nama text not null check (length(btrim(nama)) > 0),
  -- Akun login tablet; kosong sampai tablet didaftarkan dengan kodenya.
  akun_id uuid unique references auth.users (id) on delete set null,
  aktif boolean not null default true,
  dibuat_pada timestamptz not null default now(),
  unique (id, toko_id),
  foreign key (cabang_id, toko_id) references public.cabang (id, toko_id) on delete cascade
);
create index on public.perangkat (toko_id);
create index on public.perangkat (cabang_id);

-- Kode pendaftaran sekali pakai untuk tablet. Hanya fungsi server yang mengaksesnya.
create table public.pendaftaran_perangkat (
  perangkat_id uuid primary key references public.perangkat (id) on delete cascade,
  kode_hash text not null,
  kedaluwarsa_pada timestamptz not null
);

-- ---------------------------------------------------------------------------
-- Saluran penjualan dan cara bayar
-- ---------------------------------------------------------------------------

create table public.saluran (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  nama text not null check (length(btrim(nama)) > 0),
  jenis text not null check (jenis in ('langsung', 'pesan_antar')),
  urutan integer not null default 0,
  aktif boolean not null default true,
  unique (id, toko_id),
  -- Saluran "Langsung" tidak dapat dimatikan.
  check (jenis <> 'langsung' or aktif)
);
create index on public.saluran (toko_id);
-- Tepat satu saluran "Langsung" per toko.
create unique index saluran_satu_langsung on public.saluran (toko_id) where jenis = 'langsung';

create table public.cara_bayar (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  nama text not null check (length(btrim(nama)) > 0),
  jenis text not null check (jenis in ('tunai', 'non_tunai')),
  urutan integer not null default 0,
  aktif boolean not null default true,
  unique (id, toko_id),
  -- Cara bayar tunai tidak dapat dimatikan.
  check (jenis <> 'tunai' or aktif)
);
create index on public.cara_bayar (toko_id);
-- Tepat satu cara bayar tunai per toko.
create unique index cara_bayar_satu_tunai on public.cara_bayar (toko_id) where jenis = 'tunai';

-- ---------------------------------------------------------------------------
-- Menu
-- ---------------------------------------------------------------------------

create table public.kategori (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  nama text not null check (length(btrim(nama)) > 0),
  urutan integer not null default 0,
  aktif boolean not null default true,
  unique (id, toko_id)
);
create index on public.kategori (toko_id);

create table public.menu (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  kategori_id uuid not null,
  nama text not null check (length(btrim(nama)) > 0),
  harga_dasar integer not null check (harga_dasar >= 0),
  urutan integer not null default 0,
  aktif boolean not null default true,
  unique (id, toko_id),
  foreign key (kategori_id, toko_id) references public.kategori (id, toko_id)
);
create index on public.menu (toko_id);
create index on public.menu (kategori_id);

-- Harga khusus sebuah menu di saluran tertentu. Tanpa baris di sini, harga dasar yang dipakai.
create table public.harga_saluran (
  menu_id uuid not null,
  saluran_id uuid not null,
  toko_id uuid not null references public.toko (id) on delete cascade,
  harga integer not null check (harga >= 0),
  primary key (menu_id, saluran_id),
  foreign key (menu_id, toko_id) references public.menu (id, toko_id) on delete cascade,
  foreign key (saluran_id, toko_id) references public.saluran (id, toko_id) on delete cascade
);
create index on public.harga_saluran (toko_id);
create index on public.harga_saluran (saluran_id);

-- Ketersediaan menu di tiap cabang. Tanpa baris di sini, menu dijual dan tidak habis.
create table public.ketersediaan_menu (
  menu_id uuid not null,
  cabang_id uuid not null,
  toko_id uuid not null references public.toko (id) on delete cascade,
  dijual boolean not null default true,
  habis boolean not null default false,
  primary key (menu_id, cabang_id),
  foreign key (menu_id, toko_id) references public.menu (id, toko_id) on delete cascade,
  foreign key (cabang_id, toko_id) references public.cabang (id, toko_id) on delete cascade
);
create index on public.ketersediaan_menu (toko_id);
create index on public.ketersediaan_menu (cabang_id);

create table public.kelompok_pilihan (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  nama text not null check (length(btrim(nama)) > 0),
  pilih_banyak boolean not null default false,
  wajib boolean not null default false,
  urutan integer not null default 0,
  unique (id, toko_id)
);
create index on public.kelompok_pilihan (toko_id);

create table public.pilihan (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  kelompok_id uuid not null,
  nama text not null check (length(btrim(nama)) > 0),
  harga integer not null default 0 check (harga >= 0),
  urutan integer not null default 0,
  aktif boolean not null default true,
  unique (id, toko_id),
  foreign key (kelompok_id, toko_id) references public.kelompok_pilihan (id, toko_id) on delete cascade
);
create index on public.pilihan (toko_id);
create index on public.pilihan (kelompok_id);

create table public.menu_kelompok_pilihan (
  menu_id uuid not null,
  kelompok_id uuid not null,
  toko_id uuid not null references public.toko (id) on delete cascade,
  urutan integer not null default 0,
  primary key (menu_id, kelompok_id),
  foreign key (menu_id, toko_id) references public.menu (id, toko_id) on delete cascade,
  foreign key (kelompok_id, toko_id) references public.kelompok_pilihan (id, toko_id) on delete cascade
);
create index on public.menu_kelompok_pilihan (toko_id);
create index on public.menu_kelompok_pilihan (kelompok_id);

-- ---------------------------------------------------------------------------
-- Pesanan
-- ---------------------------------------------------------------------------

create table public.pesanan (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  cabang_id uuid not null,
  hari_usaha date not null,
  nomor integer not null check (nomor >= 1),
  saluran_id uuid not null,
  -- Nama dan jenis saluran saat transaksi, supaya riwayat tidak berubah bila saluran diganti nama.
  nama_saluran text not null,
  jenis_saluran text not null check (jenis_saluran in ('langsung', 'pesan_antar')),
  nomor_pesanan_layanan text,
  status text not null default 'sedang_dibuat'
    check (status in ('sedang_dibuat', 'siap_diambil', 'sudah_diambil', 'dibatalkan')),
  subtotal integer not null check (subtotal >= 0),
  pajak integer not null check (pajak >= 0),
  total integer not null check (total = subtotal + pajak),
  kasir_id uuid,
  nama_kasir text not null,
  perangkat_id uuid,
  dibuat_pada timestamptz not null default now(),
  jadi_pada timestamptz,
  diambil_pada timestamptz,
  dibatalkan_pada timestamptz,
  dibatalkan_oleh uuid,
  alasan_batal text,
  unique (id, toko_id),
  unique (cabang_id, hari_usaha, nomor),
  foreign key (cabang_id, toko_id) references public.cabang (id, toko_id),
  foreign key (saluran_id, toko_id) references public.saluran (id, toko_id),
  foreign key (kasir_id, toko_id) references public.pengguna (id, toko_id) on delete set null (kasir_id),
  foreign key (perangkat_id, toko_id) references public.perangkat (id, toko_id) on delete set null (perangkat_id),
  foreign key (dibatalkan_oleh, toko_id) references public.pengguna (id, toko_id) on delete set null (dibatalkan_oleh),
  check (jenis_saluran = 'pesan_antar' or nomor_pesanan_layanan is null),
  check ((status = 'dibatalkan') = (dibatalkan_pada is not null)),
  check (status <> 'dibatalkan' or length(btrim(coalesce(alasan_batal, ''))) > 0)
);
create index on public.pesanan (toko_id, hari_usaha);
create index on public.pesanan (cabang_id, hari_usaha, status);

create table public.baris_pesanan (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  cabang_id uuid not null,
  pesanan_id uuid not null,
  -- Tautan ke menu asal untuk perhitungan stok dan untung rugi di tahap berikutnya.
  menu_id uuid,
  -- Nama dan harga dikunci saat transaksi.
  nama_menu text not null,
  harga_satuan integer not null check (harga_satuan >= 0),
  jumlah integer not null check (jumlah >= 1),
  total_baris integer not null check (total_baris = harga_satuan * jumlah),
  -- Daftar pilihan yang diambil: [{ "pilihan_id", "kelompok", "nama", "harga" }]
  pilihan jsonb not null default '[]'::jsonb check (jsonb_typeof(pilihan) = 'array'),
  catatan text not null default '',
  urutan integer not null default 0,
  foreign key (pesanan_id, toko_id) references public.pesanan (id, toko_id) on delete cascade,
  foreign key (cabang_id, toko_id) references public.cabang (id, toko_id),
  foreign key (menu_id, toko_id) references public.menu (id, toko_id) on delete set null (menu_id)
);
create index on public.baris_pesanan (pesanan_id);
create index on public.baris_pesanan (toko_id);
create index on public.baris_pesanan (menu_id);

-- Satu pembayaran untuk setiap pesanan saluran "Langsung"; pesanan pesan-antar tidak punya baris di sini.
create table public.pembayaran (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  cabang_id uuid not null,
  pesanan_id uuid not null unique,
  cara_bayar_id uuid not null,
  nama_cara_bayar text not null,
  jenis_cara_bayar text not null check (jenis_cara_bayar in ('tunai', 'non_tunai')),
  jumlah integer not null check (jumlah >= 0),
  uang_diterima integer,
  kembalian integer,
  nomor_referensi text,
  dibuat_pada timestamptz not null default now(),
  foreign key (pesanan_id, toko_id) references public.pesanan (id, toko_id) on delete cascade,
  foreign key (cabang_id, toko_id) references public.cabang (id, toko_id),
  foreign key (cara_bayar_id, toko_id) references public.cara_bayar (id, toko_id),
  check (
    (jenis_cara_bayar = 'tunai'
      and uang_diterima is not null and kembalian is not null
      and uang_diterima >= jumlah and kembalian = uang_diterima - jumlah)
    or
    (jenis_cara_bayar = 'non_tunai' and uang_diterima is null and kembalian is null)
  )
);
create index on public.pembayaran (toko_id);
create index on public.pembayaran (cara_bayar_id);

-- Nomor pesanan terakhir per cabang dan hari usaha. Hanya fungsi server yang mengaksesnya.
create table public.penghitung_nomor (
  cabang_id uuid not null references public.cabang (id) on delete cascade,
  hari_usaha date not null,
  terakhir integer not null check (terakhir >= 0),
  primary key (cabang_id, hari_usaha)
);

-- ---------------------------------------------------------------------------
-- Penjaga tambahan
-- ---------------------------------------------------------------------------

-- Jenis saluran dan cara bayar tidak boleh diubah setelah dibuat, supaya setiap toko
-- selalu punya tepat satu saluran "Langsung" dan satu cara bayar tunai.
create function private.tolak_ubah_jenis() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.jenis is distinct from old.jenis then
    raise exception 'Jenis tidak dapat diubah' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger saluran_jenis_tetap before update on public.saluran
  for each row execute function private.tolak_ubah_jenis();
create trigger cara_bayar_jenis_tetap before update on public.cara_bayar
  for each row execute function private.tolak_ubah_jenis();

-- Pembaruan seketika antar-tablet untuk daftar pesanan dan penanda menu habis.
alter publication supabase_realtime add table public.pesanan, public.ketersediaan_menu;
