-- Pesan sendiri: pelanggan memindai QR meja, memesan dari HP tanpa akun, lalu membayar.
-- Rancangan: docs/superpowers/specs/2026-11-26-pesan-sendiri-design.md
--
-- Pesanan yang belum dibayar disimpan di tabel tersendiri (pesanan_mandiri) dan baru menjadi
-- baris `pesanan` saat lunas, sehingga layar kasir, riwayat, dan ringkasan yang sudah ada tidak
-- pernah melihat pesanan yang belum dibayar.

-- ---------------------------------------------------------------------------
-- Kolom baru
-- ---------------------------------------------------------------------------

alter table public.menu add column foto_url text;
alter table public.cabang add column pesan_sendiri boolean not null default false;
grant update (pesan_sendiri) on public.cabang to authenticated;
-- Mode percobaan: pesan sendiri langsung lunas. Hanya untuk demo; tidak ada hak ubah dari aplikasi.
alter table public.toko add column mode_percobaan boolean not null default false;

alter table public.pesanan
  add column asal text not null default 'kasir' check (asal in ('kasir', 'mandiri')),
  add column nama_meja text;

-- ---------------------------------------------------------------------------
-- Meja
-- ---------------------------------------------------------------------------

create function private.kode_acak(p_panjang integer) returns text
language sql volatile set search_path = ''
as $$
  -- Huruf dan angka yang tidak mudah tertukar saat dibaca (tanpa 0, O, 1, I, L).
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(b, i) % 31), 1), '')
  from (select extensions.gen_random_bytes(p_panjang) as b) x, generate_series(0, p_panjang - 1) i
$$;

create table public.meja (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  cabang_id uuid not null,
  nama text not null check (length(btrim(nama)) between 1 and 30),
  -- 'ambil_sendiri': satu per cabang, untuk pelanggan yang tidak duduk.
  jenis text not null default 'meja' check (jenis in ('meja', 'ambil_sendiri')),
  -- Isi QR. Acak dan panjang supaya tidak dapat ditebak; dapat diganti bila bocor.
  kode text not null unique default private.kode_acak(14),
  aktif boolean not null default true,
  urutan integer not null default 0,
  dibuat_pada timestamptz not null default now(),
  unique (id, toko_id),
  foreign key (cabang_id, toko_id) references public.cabang (id, toko_id) on delete cascade
);
create index on public.meja (cabang_id);
create index on public.meja (toko_id);
create unique index meja_satu_ambil_sendiri on public.meja (cabang_id) where jenis = 'ambil_sendiri';

alter table public.meja enable row level security;
revoke all on public.meja from public, anon, authenticated;
grant select, delete on public.meja to authenticated;
grant insert (toko_id, cabang_id, nama, aktif, urutan) on public.meja to authenticated;
grant update (nama, aktif, urutan) on public.meja to authenticated;

create policy baca_pemilik on public.meja for select to authenticated
  using (toko_id = (select private.id_toko_pemilik()));
create policy tambah_pemilik on public.meja for insert to authenticated
  with check (toko_id = (select private.id_toko_pemilik()) and jenis = 'meja');
create policy ubah_pemilik on public.meja for update to authenticated
  using (toko_id = (select private.id_toko_pemilik()))
  with check (toko_id = (select private.id_toko_pemilik()));
create policy hapus_pemilik on public.meja for delete to authenticated
  using (toko_id = (select private.id_toko_pemilik()) and jenis = 'meja');

create trigger catat_log after insert or update or delete on public.meja
  for each row execute function private.catat_log('pengaturan');

-- Setiap cabang punya satu QR "Ambil sendiri".
create function private.buat_meja_ambil_sendiri() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.meja (toko_id, cabang_id, nama, jenis, urutan)
  values (new.toko_id, new.id, 'Ambil sendiri', 'ambil_sendiri', -1)
  on conflict do nothing;
  return null;
end $$;
create trigger buat_meja_ambil_sendiri after insert on public.cabang
  for each row execute function private.buat_meja_ambil_sendiri();
insert into public.meja (toko_id, cabang_id, nama, jenis, urutan)
select c.toko_id, c.id, 'Ambil sendiri', 'ambil_sendiri', -1 from public.cabang c
on conflict do nothing;

-- Pemilik toko mengganti isi QR sebuah meja (QR lama langsung tidak berlaku).
create function public.ganti_kode_meja(p_meja_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_kode text := private.kode_acak(14);
begin
  update public.meja set kode = v_kode
  where id = p_meja_id and toko_id = (select w.toko_id from private.wewenang_pemilik(null) w);
  if not found then
    raise exception 'bukan_pemilik_toko' using errcode = '42501';
  end if;
  return v_kode;
end $$;

-- ---------------------------------------------------------------------------
-- Foto menu: dibaca umum, ditulis pengelola menu toko itu. Berkas disimpan di folder toko.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('foto-menu', 'foto-menu', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy foto_menu_tambah on storage.objects for insert to authenticated
  with check (bucket_id = 'foto-menu' and (storage.foldername(name))[1] = (select private.id_toko_pengelola_menu())::text);
create policy foto_menu_ubah on storage.objects for update to authenticated
  using (bucket_id = 'foto-menu' and (storage.foldername(name))[1] = (select private.id_toko_pengelola_menu())::text);
create policy foto_menu_hapus on storage.objects for delete to authenticated
  using (bucket_id = 'foto-menu' and (storage.foldername(name))[1] = (select private.id_toko_pengelola_menu())::text);

-- ---------------------------------------------------------------------------
-- Perhitungan dan penyimpanan pesanan dipisah dari catat_pesanan, supaya pesanan kasir dan
-- pesan sendiri memakai aturan harga yang sama persis.
-- ---------------------------------------------------------------------------

-- Memeriksa keranjang dan menghitung harganya dari data menu.
-- Hasil: { siap: [baris terhitung], subtotal, pajak, total }.
create function private.hitung_baris(p_toko_id uuid, p_cabang_id uuid, p_saluran_id uuid, p_baris jsonb)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_toko public.toko;
  v_sal public.saluran;
  v_menu public.menu;
  v_b jsonb;
  v_k record;
  v_ids uuid[];
  v_n integer;
  v_jumlah integer;
  v_harga integer;
  v_tambahan integer;
  v_pilihan jsonb;
  v_satuan bigint;
  v_subtotal bigint := 0;
  v_pajak integer;
  v_urut integer := 0;
  v_siap jsonb := '[]'::jsonb;
begin
  select * into v_toko from public.toko where id = p_toko_id;
  select * into v_sal from public.saluran where id = p_saluran_id and toko_id = p_toko_id and aktif;
  if not found then
    raise exception 'saluran_tidak_sah';
  end if;

  if p_baris is null or jsonb_typeof(p_baris) <> 'array'
     or jsonb_array_length(p_baris) < 1 or jsonb_array_length(p_baris) > 100 then
    raise exception 'keranjang_tidak_sah';
  end if;

  for v_b in select * from jsonb_array_elements(p_baris) loop
    if jsonb_typeof(v_b) <> 'object' or v_b ->> 'jumlah' !~ '^[0-9]{1,3}$' then
      raise exception 'keranjang_tidak_sah';
    end if;
    v_jumlah := (v_b ->> 'jumlah')::integer;
    if v_jumlah < 1 then
      raise exception 'keranjang_tidak_sah';
    end if;

    select m.* into v_menu
    from public.menu m
    join public.kategori k on k.id = m.kategori_id
    where m.id = (v_b ->> 'menu_id')::uuid and m.toko_id = p_toko_id and m.aktif and k.aktif;
    if not found then
      raise exception 'menu_tidak_tersedia';
    end if;
    if exists (
      select 1 from public.ketersediaan_menu a
      where a.menu_id = v_menu.id and a.cabang_id = p_cabang_id and (not a.dijual or a.habis)
    ) then
      raise exception 'menu_habis' using detail = v_menu.nama;
    end if;

    if jsonb_typeof(coalesce(v_b -> 'pilihan_ids', '[]'::jsonb)) <> 'array' then
      raise exception 'pilihan_tidak_sah';
    end if;
    v_ids := array(
      select x::uuid from jsonb_array_elements_text(coalesce(v_b -> 'pilihan_ids', '[]'::jsonb)) x
    );
    if cardinality(v_ids) <> (select count(distinct x) from unnest(v_ids) x) then
      raise exception 'pilihan_tidak_sah';
    end if;

    -- Setiap pilihan harus aktif dan berasal dari kelompok yang dipasang pada menu ini.
    select count(*) into v_n
    from public.pilihan p
    join public.menu_kelompok_pilihan mk on mk.kelompok_id = p.kelompok_id and mk.menu_id = v_menu.id
    where p.id = any (v_ids) and p.aktif and p.toko_id = p_toko_id;
    if v_n <> cardinality(v_ids) then
      raise exception 'pilihan_tidak_sah' using detail = v_menu.nama;
    end if;

    for v_k in
      select g.nama, g.wajib, g.pilih_banyak,
        (select count(*) from public.pilihan p where p.kelompok_id = g.id and p.id = any (v_ids)) as dipilih,
        exists (select 1 from public.pilihan p where p.kelompok_id = g.id and p.aktif) as ada_pilihan
      from public.kelompok_pilihan g
      join public.menu_kelompok_pilihan mk on mk.kelompok_id = g.id
      where mk.menu_id = v_menu.id
    loop
      if v_k.wajib and v_k.ada_pilihan and v_k.dipilih = 0 then
        raise exception 'pilihan_wajib_kosong' using detail = v_menu.nama || ': ' || v_k.nama;
      end if;
      if not v_k.pilih_banyak and v_k.dipilih > 1 then
        raise exception 'pilihan_terlalu_banyak' using detail = v_menu.nama || ': ' || v_k.nama;
      end if;
    end loop;

    v_harga := coalesce(
      (select h.harga from public.harga_saluran h where h.menu_id = v_menu.id and h.saluran_id = v_sal.id),
      v_menu.harga_dasar
    );
    select
      coalesce(sum(p.harga), 0),
      coalesce(
        jsonb_agg(
          jsonb_build_object('pilihan_id', p.id, 'kelompok', g.nama, 'nama', p.nama, 'harga', p.harga)
          order by mk.urutan, g.urutan, g.nama, p.urutan, p.nama
        ),
        '[]'::jsonb
      )
    into v_tambahan, v_pilihan
    from public.pilihan p
    join public.kelompok_pilihan g on g.id = p.kelompok_id
    join public.menu_kelompok_pilihan mk on mk.kelompok_id = g.id and mk.menu_id = v_menu.id
    where p.id = any (v_ids);

    v_satuan := v_harga::bigint + v_tambahan;
    v_subtotal := v_subtotal + v_satuan * v_jumlah;
    if v_satuan > 100000000 or v_subtotal > 2000000000 then
      raise exception 'nilai_terlalu_besar';
    end if;

    v_siap := v_siap || jsonb_build_object(
      'urutan', v_urut, 'menu_id', v_menu.id, 'nama_menu', v_menu.nama,
      'harga_satuan', v_satuan::integer, 'jumlah', v_jumlah, 'pilihan', v_pilihan,
      'catatan', left(btrim(coalesce(v_b ->> 'catatan', '')), 200)
    );
    v_urut := v_urut + 1;
  end loop;

  v_pajak := case
    when v_sal.jenis = 'pesan_antar' then 0
    else round(v_subtotal * v_toko.pajak_persen / 100)::integer
  end;
  return jsonb_build_object(
    'siap', v_siap, 'subtotal', v_subtotal, 'pajak', v_pajak, 'total', v_subtotal + v_pajak
  );
end $$;

-- Memberi nomor dan menyimpan pesanan yang sudah terhitung, berikut baris dan pembayarannya.
create function private.simpan_pesanan(
  p_toko_id uuid, p_cabang_id uuid, p_saluran_id uuid, p_hitung jsonb, p_kunci uuid,
  p_kasir_id uuid, p_nama_kasir text, p_perangkat_id uuid,
  p_cara_bayar_id uuid, p_uang_diterima integer, p_nomor_referensi text, p_nomor_pesanan_layanan text,
  p_asal text default 'kasir', p_nama_meja text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_toko public.toko;
  v_cabang public.cabang;
  v_sal public.saluran;
  v_cb public.cara_bayar;
  v_total integer := (p_hitung ->> 'total')::integer;
  v_hari date;
  v_nomor integer;
  v_id uuid := gen_random_uuid();
begin
  select * into v_toko from public.toko where id = p_toko_id;
  select * into v_cabang from public.cabang where id = p_cabang_id and toko_id = p_toko_id;
  select * into v_sal from public.saluran where id = p_saluran_id and toko_id = p_toko_id;

  if v_sal.jenis = 'pesan_antar' then
    if p_cara_bayar_id is not null or p_uang_diterima is not null or p_nomor_referensi is not null then
      raise exception 'pembayaran_tidak_sah' using hint = 'Pesanan pesan-antar tidak dibayar di kasir';
    end if;
  else
    if p_nomor_pesanan_layanan is not null then
      raise exception 'pembayaran_tidak_sah';
    end if;
    select * into v_cb from public.cara_bayar
      where id = p_cara_bayar_id and toko_id = p_toko_id and aktif;
    if not found then
      raise exception 'cara_bayar_tidak_sah';
    end if;
    if v_cb.jenis = 'tunai' then
      if p_uang_diterima is null or p_uang_diterima < v_total then
        raise exception 'uang_kurang';
      end if;
    elsif p_uang_diterima is not null then
      raise exception 'pembayaran_tidak_sah';
    end if;
  end if;

  v_hari := private.hari_usaha(v_cabang.zona_waktu, v_toko.jam_ganti_hari);

  -- Baris penghitung terkunci sampai transaksi selesai, jadi dua tablet tidak mungkin
  -- mendapat nomor yang sama, dan nomor tidak terpakai bila pesanan gagal disimpan.
  insert into public.penghitung_nomor as n (cabang_id, hari_usaha, terakhir)
  values (v_cabang.id, v_hari, 1)
  on conflict (cabang_id, hari_usaha) do update set terakhir = n.terakhir + 1
  returning n.terakhir into v_nomor;

  insert into public.pesanan (
    id, toko_id, cabang_id, hari_usaha, nomor, saluran_id, nama_saluran, jenis_saluran,
    nomor_pesanan_layanan, subtotal, pajak, total, kasir_id, nama_kasir, perangkat_id, kunci_permintaan,
    asal, nama_meja
  ) values (
    v_id, p_toko_id, v_cabang.id, v_hari, v_nomor, v_sal.id, v_sal.nama, v_sal.jenis,
    case when v_sal.jenis = 'pesan_antar' then nullif(left(btrim(coalesce(p_nomor_pesanan_layanan, '')), 60), '') end,
    (p_hitung ->> 'subtotal')::integer, (p_hitung ->> 'pajak')::integer, v_total,
    p_kasir_id, p_nama_kasir, p_perangkat_id, p_kunci, p_asal, p_nama_meja
  );

  insert into public.baris_pesanan (
    toko_id, cabang_id, pesanan_id, menu_id, nama_menu, harga_satuan, jumlah, total_baris, pilihan, catatan, urutan
  )
  select p_toko_id, v_cabang.id, v_id,
         -- Menu yang sudah dihapus sejak dipesan tetap tercatat dengan namanya.
         (select m.id from public.menu m where m.id = s.menu_id),
         s.nama_menu, s.harga_satuan, s.jumlah, s.harga_satuan * s.jumlah, s.pilihan, s.catatan, s.urutan
  from jsonb_to_recordset(p_hitung -> 'siap') as s (
    urutan integer, menu_id uuid, nama_menu text, harga_satuan integer, jumlah integer,
    pilihan jsonb, catatan text
  );

  if v_sal.jenis = 'langsung' then
    insert into public.pembayaran (
      toko_id, cabang_id, pesanan_id, cara_bayar_id, nama_cara_bayar, jenis_cara_bayar,
      jumlah, uang_diterima, kembalian, nomor_referensi
    ) values (
      p_toko_id, v_cabang.id, v_id, v_cb.id, v_cb.nama, v_cb.jenis, v_total,
      case when v_cb.jenis = 'tunai' then p_uang_diterima end,
      case when v_cb.jenis = 'tunai' then p_uang_diterima - v_total end,
      nullif(left(btrim(coalesce(p_nomor_referensi, '')), 60), '')
    );
  end if;
  return v_id;
end $$;

-- catat_pesanan: perilaku dan bentuk panggilannya tidak berubah; isinya kini memakai dua fungsi di atas.
create or replace function public.catat_pesanan(
  p_token text,
  p_kunci_permintaan uuid,
  p_saluran_id uuid,
  p_baris jsonb,
  p_total_tampil integer,
  p_cara_bayar_id uuid default null,
  p_uang_diterima integer default null,
  p_nomor_referensi text default null,
  p_nomor_pesanan_layanan text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.sesi_pin;
  v_dev public.perangkat;
  v_kasir public.pengguna;
  v_hitung jsonb;
  v_ada uuid;
begin
  v_s := private.sesi_sah(p_token);
  if v_s.id is null then
    raise exception 'sesi_tidak_sah' using errcode = '42501';
  end if;
  select * into v_dev from public.perangkat where id = v_s.perangkat_id;
  select * into v_kasir from public.pengguna where id = v_s.pengguna_id;

  if p_kunci_permintaan is null then
    raise exception 'kunci_permintaan_wajib';
  end if;
  -- Permintaan kembar menunggu di sini, lalu mendapat pesanan yang sama.
  perform pg_advisory_xact_lock(hashtextextended(p_kunci_permintaan::text, 0));
  select id into v_ada from public.pesanan
    where cabang_id = v_dev.cabang_id and kunci_permintaan = p_kunci_permintaan;
  if v_ada is not null then
    return private.pesanan_json(v_ada);
  end if;

  v_hitung := private.hitung_baris(v_dev.toko_id, v_dev.cabang_id, p_saluran_id, p_baris);
  if p_total_tampil is distinct from (v_hitung ->> 'total')::integer then
    raise exception 'total_tidak_cocok' using detail = v_hitung ->> 'total';
  end if;

  -- Disimpan dulu, baru dibaca di pernyataan berikutnya: pesanan_json (stable) tidak melihat baris
  -- yang dibuat di dalam pernyataan yang sama.
  v_ada := private.simpan_pesanan(
    v_dev.toko_id, v_dev.cabang_id, p_saluran_id, v_hitung, p_kunci_permintaan,
    v_kasir.id, v_kasir.nama, v_dev.id,
    p_cara_bayar_id, p_uang_diterima, p_nomor_referensi, p_nomor_pesanan_layanan
  );
  return private.pesanan_json(v_ada);
end $$;

-- ---------------------------------------------------------------------------
-- Pesanan yang menunggu pembayaran
-- ---------------------------------------------------------------------------

create table public.pesanan_mandiri (
  id uuid primary key default gen_random_uuid(),
  toko_id uuid not null references public.toko (id) on delete cascade,
  cabang_id uuid not null,
  meja_id uuid references public.meja (id) on delete set null,
  nama_meja text not null,
  -- Dibuat HP pelanggan dan hanya diketahui HP itu: kunci untuk melihat status pesanannya.
  kunci uuid not null unique,
  -- Kode pendek yang disebut pelanggan ke kasir.
  kode text not null default private.kode_acak(4),
  hitung jsonb not null,
  total integer not null check (total >= 0),
  status text not null default 'menunggu' check (status in ('menunggu', 'lunas', 'tidak_dibayar')),
  pesanan_id uuid references public.pesanan (id) on delete set null,
  -- Siapa yang menyatakan lunas: 'kasir', 'percobaan', atau kelak nama penyedia pembayaran.
  sumber_lunas text,
  dibuat_pada timestamptz not null default now(),
  selesai_pada timestamptz,
  foreign key (cabang_id, toko_id) references public.cabang (id, toko_id) on delete cascade
);
create index on public.pesanan_mandiri (cabang_id, status, dibuat_pada);
create index on public.pesanan_mandiri (toko_id);
create index on public.pesanan_mandiri (meja_id);
create index on public.pesanan_mandiri (pesanan_id);

-- Dibaca tablet cabangnya dan pemilik toko; ditulis hanya lewat fungsi di bawah.
alter table public.pesanan_mandiri enable row level security;
revoke all on public.pesanan_mandiri from public, anon, authenticated;
grant select on public.pesanan_mandiri to authenticated;
create policy baca_cabang on public.pesanan_mandiri for select to authenticated
  using (
    toko_id = (select private.id_toko_pemilik())
    or cabang_id = (select private.id_cabang_perangkat())
  );
alter publication supabase_realtime add table public.pesanan_mandiri;

-- Meja, cabang, dan toko dari isi QR; kosong bila QR tidak berlaku atau pesan sendiri dimatikan.
create function private.meja_dari_kode(p_kode text)
returns table (meja_id uuid, nama_meja text, jenis_meja text, cabang_id uuid, toko_id uuid)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.nama, m.jenis, c.id, t.id
  from public.meja m
  join public.cabang c on c.id = m.cabang_id
  join public.toko t on t.id = m.toko_id
  where m.kode = p_kode and m.aktif and c.aktif and c.pesan_sendiri and t.aktif
$$;

-- Satu-satunya pintu sebuah pesan sendiri menjadi lunas. Sekarang dipanggil konfirmasi kasir
-- (atau mode percobaan); kelak dipanggil pemberitahuan penyedia pembayaran.
-- Pesanan yang sudah kedaluwarsa tetap dilunaskan: pelanggan sudah membayar.
create function private.tandai_lunas(
  p_mandiri_id uuid, p_sumber text, p_referensi text default null,
  p_cara_bayar_id uuid default null, p_uang_diterima integer default null,
  p_kasir_id uuid default null, p_nama_kasir text default null, p_perangkat_id uuid default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_m public.pesanan_mandiri;
  v_saluran uuid;
  v_cb uuid := p_cara_bayar_id;
  v_id uuid;
begin
  select * into v_m from public.pesanan_mandiri where id = p_mandiri_id for update;
  if not found then
    raise exception 'pesanan_tidak_ditemukan';
  end if;
  if v_m.status = 'lunas' then
    return v_m.pesanan_id;
  end if;

  select s.id into v_saluran from public.saluran s where s.toko_id = v_m.toko_id and s.jenis = 'langsung';
  if v_cb is null then
    -- Tanpa kasir (penyedia pembayaran atau percobaan): dicatat sebagai QRIS bila toko punya, atau cara non-tunai pertama.
    select c.id into v_cb from public.cara_bayar c
    where c.toko_id = v_m.toko_id and c.jenis = 'non_tunai' and c.aktif
    order by (lower(c.nama) = 'qris') desc, c.urutan, c.nama
    limit 1;
    if v_cb is null then
      raise exception 'cara_bayar_tidak_sah' using hint = 'Toko belum punya cara bayar non-tunai yang aktif';
    end if;
  end if;

  v_id := private.simpan_pesanan(
    v_m.toko_id, v_m.cabang_id, v_saluran, v_m.hitung, v_m.kunci,
    p_kasir_id, coalesce(p_nama_kasir, 'Pesan sendiri'), p_perangkat_id,
    v_cb, p_uang_diterima, p_referensi, null, 'mandiri', v_m.nama_meja
  );
  update public.pesanan_mandiri
    set status = 'lunas', pesanan_id = v_id, sumber_lunas = p_sumber, selesai_pada = now()
    where id = v_m.id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Fungsi untuk pelanggan: dapat dipanggil tanpa akun, hanya berbekal isi QR.
-- ---------------------------------------------------------------------------

create function public.katalog_pesan(p_kode text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v record;
begin
  select * into v from private.meja_dari_kode(p_kode);
  if v.meja_id is null then
    raise exception 'pesan_sendiri_tutup' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'toko', (select jsonb_build_object('nama', t.nama, 'warna_utama', t.warna_utama, 'logo_url', t.logo_url,
                                       'pajak_persen', t.pajak_persen, 'percobaan', t.mode_percobaan)
             from public.toko t where t.id = v.toko_id),
    'cabang', (select jsonb_build_object('nama', c.nama) from public.cabang c where c.id = v.cabang_id),
    'meja', jsonb_build_object('nama', v.nama_meja, 'jenis', v.jenis_meja),
    'kategori', (
      select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'nama', k.nama) order by k.urutan, k.nama), '[]'::jsonb)
      from public.kategori k where k.toko_id = v.toko_id and k.aktif
    ),
    'menu', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'nama', m.nama, 'kategori_id', m.kategori_id, 'foto_url', m.foto_url,
        'harga', coalesce((select h.harga from public.harga_saluran h join public.saluran s on s.id = h.saluran_id
                           where h.menu_id = m.id and s.jenis = 'langsung'), m.harga_dasar),
        'habis', coalesce(a.habis, false),
        'kelompok', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', g.id, 'nama', g.nama, 'wajib', g.wajib, 'pilih_banyak', g.pilih_banyak,
            'pilihan', (select jsonb_agg(jsonb_build_object('id', p.id, 'nama', p.nama, 'harga', p.harga) order by p.urutan, p.nama)
                        from public.pilihan p where p.kelompok_id = g.id and p.aktif)
          ) order by mk.urutan, g.urutan, g.nama), '[]'::jsonb)
          from public.menu_kelompok_pilihan mk
          join public.kelompok_pilihan g on g.id = mk.kelompok_id
          where mk.menu_id = m.id and exists (select 1 from public.pilihan p where p.kelompok_id = g.id and p.aktif)
        )
      ) order by m.urutan, m.nama), '[]'::jsonb)
      from public.menu m
      join public.kategori k on k.id = m.kategori_id and k.aktif
      left join public.ketersediaan_menu a on a.menu_id = m.id and a.cabang_id = v.cabang_id
      where m.toko_id = v.toko_id and m.aktif and coalesce(a.dijual, true)
    )
  );
end $$;

-- Yang boleh diketahui pemegang kunci tentang pesanannya.
create function private.status_mandiri_json(p_m public.pesanan_mandiri) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'kunci', p_m.kunci, 'kode', p_m.kode, 'nama_meja', p_m.nama_meja, 'total', p_m.total,
    'subtotal', (p_m.hitung ->> 'subtotal')::integer, 'pajak', (p_m.hitung ->> 'pajak')::integer,
    'baris', p_m.hitung -> 'siap', 'dibuat_pada', p_m.dibuat_pada,
    -- Lewat 15 menit tanpa pembayaran dianggap tidak dibayar, tanpa perlu penjadwal.
    'status', case when p_m.status = 'menunggu' and p_m.dibuat_pada < now() - interval '15 minutes'
                   then 'tidak_dibayar' else p_m.status end,
    'pesanan', (select jsonb_build_object('nomor', p.nomor, 'kode_cabang', p.kode_cabang, 'status', p.status)
                from public.pesanan p where p.id = p_m.pesanan_id)
  )
$$;

-- p_baris sama bentuknya dengan catat_pesanan. Harga selalu dihitung server.
create function public.buat_pesanan_mandiri(p_kode text, p_kunci uuid, p_baris jsonb, p_total_tampil integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v record;
  v_m public.pesanan_mandiri;
  v_hitung jsonb;
  v_saluran uuid;
  v_menunggu integer;
begin
  select * into v from private.meja_dari_kode(p_kode);
  if v.meja_id is null then
    raise exception 'pesan_sendiri_tutup' using errcode = 'P0002';
  end if;
  if p_kunci is null then
    raise exception 'kunci_permintaan_wajib';
  end if;

  -- Kiriman ulang dengan kunci yang sama mengembalikan pesanan yang sama.
  perform pg_advisory_xact_lock(hashtextextended(p_kunci::text, 0));
  select * into v_m from public.pesanan_mandiri where kunci = p_kunci;
  if found then
    return private.status_mandiri_json(v_m);
  end if;

  -- Pembatas supaya layar kasir tidak dapat dibanjiri pesanan palsu.
  perform pg_advisory_xact_lock(hashtextextended('mandiri:' || v.cabang_id::text, 0));
  select count(*) into v_menunggu from public.pesanan_mandiri m
    where m.cabang_id = v.cabang_id and m.status = 'menunggu' and m.dibuat_pada > now() - interval '15 minutes';
  if v_menunggu >= 200 then
    raise exception 'terlalu_ramai';
  end if;
  if v.jenis_meja = 'meja' then
    select count(*) into v_menunggu from public.pesanan_mandiri m
      where m.meja_id = v.meja_id and m.status = 'menunggu' and m.dibuat_pada > now() - interval '15 minutes';
    if v_menunggu >= 3 then
      raise exception 'terlalu_ramai' using detail = 'meja';
    end if;
  end if;

  select s.id into v_saluran from public.saluran s where s.toko_id = v.toko_id and s.jenis = 'langsung';
  v_hitung := private.hitung_baris(v.toko_id, v.cabang_id, v_saluran, p_baris);
  if p_total_tampil is distinct from (v_hitung ->> 'total')::integer then
    raise exception 'total_tidak_cocok' using detail = v_hitung ->> 'total';
  end if;

  insert into public.pesanan_mandiri (toko_id, cabang_id, meja_id, nama_meja, kunci, hitung, total)
  values (v.toko_id, v.cabang_id, v.meja_id, v.nama_meja, p_kunci, v_hitung, (v_hitung ->> 'total')::integer)
  returning * into v_m;

  if (select t.mode_percobaan from public.toko t where t.id = v.toko_id) then
    perform private.tandai_lunas(v_m.id, 'percobaan');
    select * into v_m from public.pesanan_mandiri where id = v_m.id;
  end if;
  return private.status_mandiri_json(v_m);
end $$;

-- Status beberapa pesanan sekaligus; kunci yang tidak dikenal dilewati tanpa pesan.
create function public.status_pesanan_mandiri(p_kunci uuid[]) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(private.status_mandiri_json(m) order by m.dibuat_pada), '[]'::jsonb)
  from public.pesanan_mandiri m
  where m.kunci = any (p_kunci[1:20])
$$;

-- ---------------------------------------------------------------------------
-- Fungsi untuk kasir
-- ---------------------------------------------------------------------------

create function public.konfirmasi_bayar_mandiri(
  p_token text, p_mandiri_id uuid, p_cara_bayar_id uuid,
  p_uang_diterima integer default null, p_nomor_referensi text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.sesi_pin;
  v_dev public.perangkat;
  v_kasir public.pengguna;
  v_m public.pesanan_mandiri;
  v_id uuid;
begin
  v_s := private.sesi_sah(p_token);
  if v_s.id is null then
    raise exception 'sesi_tidak_sah' using errcode = '42501';
  end if;
  select * into v_dev from public.perangkat where id = v_s.perangkat_id;
  select * into v_kasir from public.pengguna where id = v_s.pengguna_id;
  select * into v_m from public.pesanan_mandiri where id = p_mandiri_id and cabang_id = v_dev.cabang_id;
  if not found then
    raise exception 'pesanan_tidak_ditemukan';
  end if;
  if v_m.status = 'tidak_dibayar' or (v_m.status = 'menunggu' and v_m.dibuat_pada < now() - interval '60 minutes') then
    raise exception 'pesanan_kedaluwarsa';
  end if;
  if p_cara_bayar_id is null then
    raise exception 'cara_bayar_tidak_sah';
  end if;
  v_id := private.tandai_lunas(
    v_m.id, 'kasir', p_nomor_referensi, p_cara_bayar_id, p_uang_diterima, v_kasir.id, v_kasir.nama, v_dev.id
  );
  return private.pesanan_json(v_id);
end $$;

create function public.tolak_pesanan_mandiri(p_token text, p_mandiri_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.sesi_pin;
  v_dev public.perangkat;
begin
  v_s := private.sesi_sah(p_token);
  if v_s.id is null then
    raise exception 'sesi_tidak_sah' using errcode = '42501';
  end if;
  select * into v_dev from public.perangkat where id = v_s.perangkat_id;
  update public.pesanan_mandiri set status = 'tidak_dibayar', selesai_pada = now()
    where id = p_mandiri_id and cabang_id = v_dev.cabang_id and status = 'menunggu';
  if not found then
    raise exception 'pesanan_tidak_ditemukan';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Hak memanggil
-- ---------------------------------------------------------------------------

-- kode_acak dipakai sebagai nilai bawaan kolom meja.kode, jadi harus boleh dipanggil saat pemilik menambah meja.
revoke all on function private.kode_acak(integer) from public, anon;
grant execute on function private.kode_acak(integer) to authenticated;

revoke all on function
  private.buat_meja_ambil_sendiri(),
  private.hitung_baris(uuid, uuid, uuid, jsonb),
  private.simpan_pesanan(uuid, uuid, uuid, jsonb, uuid, uuid, text, uuid, uuid, integer, text, text, text, text),
  private.meja_dari_kode(text),
  private.tandai_lunas(uuid, text, text, uuid, integer, uuid, text, uuid),
  private.status_mandiri_json(public.pesanan_mandiri)
from public, anon, authenticated;

revoke all on function
  public.ganti_kode_meja(uuid), public.katalog_pesan(text),
  public.buat_pesanan_mandiri(text, uuid, jsonb, integer), public.status_pesanan_mandiri(uuid[]),
  public.konfirmasi_bayar_mandiri(text, uuid, uuid, integer, text), public.tolak_pesanan_mandiri(text, uuid)
from public, anon;

grant execute on function
  public.katalog_pesan(text), public.buat_pesanan_mandiri(text, uuid, jsonb, integer), public.status_pesanan_mandiri(uuid[])
to anon, authenticated;
grant execute on function
  public.ganti_kode_meja(uuid), public.konfirmasi_bayar_mandiri(text, uuid, uuid, integer, text), public.tolak_pesanan_mandiri(text, uuid)
to authenticated;
