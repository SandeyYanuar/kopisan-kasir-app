-- Kasir boleh mengelola menu dari tablet cabangnya, dan setiap perubahan menu, perubahan
-- pengaturan, serta unduhan CSV dicatat di log yang hanya dapat dibaca pemilik toko.
-- Rancangan: docs/superpowers/specs/2026-11-26-menu-kasir-dan-log-design.md

-- ---------------------------------------------------------------------------
-- Siapa pemanggilnya
-- ---------------------------------------------------------------------------

-- Token sesi kasir yang dikirim tablet lewat kepala permintaan `x-sesi-kasir`.
create function private.token_kasir() returns text
language sql stable set search_path = ''
as $$
  select nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-sesi-kasir', '')
$$;

-- Toko yang menunya boleh diubah pemanggil: pemilik toko, atau tablet dengan sesi PIN yang sah.
create function private.id_toko_pengelola_menu() returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    private.id_toko_pemilik(),
    (select s.toko_id from private.sesi_sah(private.token_kasir()) s where s.id is not null)
  )
$$;

-- Cabang tablet pemanggil, hanya bila ada sesi PIN yang sah di tablet itu.
create function private.id_cabang_kasir() returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.cabang_id
  from private.sesi_sah(private.token_kasir()) s
  join public.perangkat d on d.id = s.perangkat_id
$$;

-- Orang yang sedang bertindak, untuk log: pemilik lewat akunnya, pemilik lewat PIN di tablet,
-- atau kasir yang sedang masuk di tablet. Kosong untuk skrip server dan tablet tanpa sesi.
create function private.pelaku()
returns table (toko_id uuid, pengguna_id uuid, nama text, peran text, cabang_id uuid)
language sql stable security definer set search_path = ''
as $$
  (
    select p.toko_id, p.id, p.nama, p.peran, null::uuid
    from public.pengguna p
    where p.akun_id = (select auth.uid()) and p.peran = 'pemilik_toko' and p.aktif
  )
  union all
  (
    select s.toko_id, p.id, p.nama, s.peran, d.cabang_id
    from private.sesi_sah(private.token_kepala()) s
    join public.pengguna p on p.id = s.pengguna_id
    join public.perangkat d on d.id = s.perangkat_id
    where s.peran = 'pemilik_toko' and s.wewenang_sampai > now()
  )
  union all
  (
    select s.toko_id, p.id, p.nama, s.peran, d.cabang_id
    from private.sesi_sah(private.token_kasir()) s
    join public.pengguna p on p.id = s.pengguna_id
    join public.perangkat d on d.id = s.perangkat_id
  )
  limit 1
$$;

revoke all on function
  private.token_kasir(), private.id_toko_pengelola_menu(), private.id_cabang_kasir(), private.pelaku()
from public, anon;
grant execute on function private.id_toko_pengelola_menu(), private.id_cabang_kasir() to authenticated;

-- ---------------------------------------------------------------------------
-- Tabel menu: ditulis pemilik toko atau kasir yang sedang masuk di tablet toko itu.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'kategori', 'menu', 'harga_saluran', 'kelompok_pilihan', 'pilihan', 'menu_kelompok_pilihan'
  ] loop
    execute format('drop policy tambah_pemilik on public.%I', t);
    execute format('drop policy ubah_pemilik on public.%I', t);
    execute format('drop policy hapus_pemilik on public.%I', t);
    execute format(
      'create policy tambah_pengelola on public.%I for insert to authenticated
         with check (toko_id = (select private.id_toko_pengelola_menu()))', t);
    execute format(
      'create policy ubah_pengelola on public.%I for update to authenticated
         using (toko_id = (select private.id_toko_pengelola_menu()))
         with check (toko_id = (select private.id_toko_pengelola_menu()))', t);
    execute format(
      'create policy hapus_pengelola on public.%I for delete to authenticated
         using (toko_id = (select private.id_toko_pengelola_menu()))', t);
  end loop;
end $$;

-- Ketersediaan: pemilik toko tetap mengatur semua cabang; kasir hanya cabang tabletnya.
create policy tambah_kasir on public.ketersediaan_menu for insert to authenticated
  with check (cabang_id = (select private.id_cabang_kasir()));
create policy ubah_kasir on public.ketersediaan_menu for update to authenticated
  using (cabang_id = (select private.id_cabang_kasir()))
  with check (cabang_id = (select private.id_cabang_kasir()));

-- ---------------------------------------------------------------------------
-- Log aktivitas
-- ---------------------------------------------------------------------------

create table public.log_aktivitas (
  id bigint generated always as identity primary key,
  toko_id uuid not null references public.toko (id) on delete cascade,
  waktu timestamptz not null default now(),
  -- Nama dan peran disalin saat kejadian, supaya log tetap terbaca setelah orangnya dihapus.
  pengguna_id uuid,
  nama_pengguna text not null,
  peran text not null,
  -- Cabang tablet tempat tindakan dilakukan; kosong bila dari akun pemilik toko.
  cabang_id uuid,
  nama_cabang text,
  jenis text not null check (jenis in ('menu', 'pengaturan', 'unduhan')),
  tabel text not null,
  aksi text not null check (aksi in ('tambah', 'ubah', 'hapus', 'unduh')),
  -- Nama benda yang diubah, misalnya "Latte" atau "Latte · GoFood".
  nama text not null default '',
  -- Untuk "ubah": { kolom: [sebelum, sesudah] }. Untuk "tambah": nilai awal yang penting.
  rincian jsonb not null default '{}'
);
create index log_aktivitas_toko_waktu on public.log_aktivitas (toko_id, waktu desc);

-- Hanya dibaca pemilik toko. Tidak ada hak tulis, ubah, atau hapus untuk akun mana pun:
-- baris hanya masuk lewat pemicu dan fungsi di bawah.
alter table public.log_aktivitas enable row level security;
revoke all on public.log_aktivitas from public, anon, authenticated;
grant select on public.log_aktivitas to authenticated;
create policy baca_pemilik on public.log_aktivitas for select to authenticated
  using (toko_id = (select private.id_toko_pemilik()));

create function private.tulis_log(
  p_jenis text, p_tabel text, p_aksi text, p_nama text, p_rincian jsonb, p_toko uuid default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_p record;
  v_toko uuid;
begin
  select * into v_p from private.pelaku();
  -- Tanpa pelaku berarti skrip server (data contoh, pengujian) atau tablet yang belum masuk.
  if v_p.pengguna_id is null then
    return;
  end if;
  v_toko := coalesce(p_toko, v_p.toko_id);
  insert into public.log_aktivitas (toko_id, pengguna_id, nama_pengguna, peran, cabang_id, nama_cabang, jenis, tabel, aksi, nama, rincian)
  values (
    v_toko, v_p.pengguna_id, v_p.nama, v_p.peran, v_p.cabang_id,
    (select c.nama from public.cabang c where c.id = v_p.cabang_id),
    p_jenis, p_tabel, p_aksi, coalesce(p_nama, ''), coalesce(p_rincian, '{}'::jsonb)
  );
  -- Log disimpan 12 bulan. Dibersihkan sesekali di sini supaya tidak bergantung pada penjadwal.
  if random() < 0.02 then
    delete from public.log_aktivitas l where l.toko_id = v_toko and l.waktu < now() - interval '12 months';
  end if;
end $$;

create function private.catat_log() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_lama jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_baru jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_baris jsonb;
  v_rincian jsonb := '{}'::jsonb;
  v_nama text;
  k text;
begin
  -- Baris yang ikut terhapus karena induknya dihapus tidak dicatat satu per satu.
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  v_baris := coalesce(v_baru, v_lama);

  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_baru) loop
      -- Urutan tampil bukan perubahan yang berarti; PIN, kode, dan tautan akun tidak pernah dicatat.
      if k not in ('urutan', 'diubah_pada', 'pin_hash', 'kode_hash', 'kedaluwarsa_pada', 'akun_id',
                   'gagal_berturut', 'terkunci_sampai')
         and (v_baru -> k) is distinct from (v_lama -> k) then
        v_rincian := v_rincian || jsonb_build_object(k, jsonb_build_array(v_lama -> k, v_baru -> k));
      end if;
    end loop;
    if v_rincian = '{}'::jsonb and tg_table_name not in ('rahasia_pengguna', 'pendaftaran_perangkat') then
      return null;
    end if;
  elsif tg_op = 'INSERT' then
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_rincian
    from jsonb_each(v_baru) e
    where e.key in ('harga_dasar', 'harga', 'dijual', 'habis', 'wajib', 'pilih_banyak', 'zona_waktu', 'peran', 'jenis');
  end if;

  v_nama := case tg_table_name
    when 'harga_saluran' then
      (select m.nama from public.menu m where m.id = (v_baris ->> 'menu_id')::uuid) || ' · ' ||
      (select s.nama from public.saluran s where s.id = (v_baris ->> 'saluran_id')::uuid)
    when 'ketersediaan_menu' then
      (select m.nama from public.menu m where m.id = (v_baris ->> 'menu_id')::uuid) || ' · ' ||
      (select c.nama from public.cabang c where c.id = (v_baris ->> 'cabang_id')::uuid)
    when 'menu_kelompok_pilihan' then
      (select m.nama from public.menu m where m.id = (v_baris ->> 'menu_id')::uuid) || ' · ' ||
      (select g.nama from public.kelompok_pilihan g where g.id = (v_baris ->> 'kelompok_id')::uuid)
    when 'pilihan' then
      (select g.nama from public.kelompok_pilihan g where g.id = (v_baris ->> 'kelompok_id')::uuid) || ' · ' || (v_baris ->> 'nama')
    when 'rahasia_pengguna' then
      (select p.nama from public.pengguna p where p.id = (v_baris ->> 'pengguna_id')::uuid)
    when 'pendaftaran_perangkat' then
      (select d.nama from public.perangkat d where d.id = (v_baris ->> 'perangkat_id')::uuid)
    else v_baris ->> 'nama'
  end;

  perform private.tulis_log(
    tg_argv[0], tg_table_name,
    case tg_op when 'INSERT' then 'tambah' when 'UPDATE' then 'ubah' else 'hapus' end,
    v_nama, v_rincian,
    case when tg_table_name = 'toko' then (v_baris ->> 'id')::uuid else (v_baris ->> 'toko_id')::uuid end
  );
  return null;
end $$;

revoke all on function private.tulis_log(text, text, text, text, jsonb, uuid), private.catat_log() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'kategori', 'menu', 'harga_saluran', 'kelompok_pilihan', 'pilihan', 'menu_kelompok_pilihan', 'ketersediaan_menu'
  ] loop
    execute format(
      'create trigger catat_log after insert or update or delete on public.%I
         for each row execute function private.catat_log(''menu'')', t);
  end loop;
  foreach t in array array['toko', 'cabang', 'saluran', 'cara_bayar', 'pengguna', 'perangkat'] loop
    execute format(
      'create trigger catat_log after insert or update or delete on public.%I
         for each row execute function private.catat_log(''pengaturan'')', t);
  end loop;
end $$;

-- PIN: hanya saat PIN-nya sendiri diatur, bukan saat percobaan masuk mengubah hitungan gagal.
create trigger catat_log after insert or update of pin_hash on public.rahasia_pengguna
  for each row execute function private.catat_log('pengaturan');
-- Kode pendaftaran tablet: saat dibuat, bukan saat dipakai.
create trigger catat_log after insert or update on public.pendaftaran_perangkat
  for each row execute function private.catat_log('pengaturan');

-- ---------------------------------------------------------------------------
-- Unduhan CSV: dicatat sebelum berkas dibuat. Hanya pemilik toko yang boleh mengunduh.
-- ---------------------------------------------------------------------------

create function public.catat_unduhan(p_dari date, p_sampai date, p_cabang text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_p record;
begin
  select * into v_p from private.pelaku();
  if v_p.pengguna_id is null or v_p.peran <> 'pemilik_toko' then
    raise exception 'bukan_pemilik' using errcode = '42501';
  end if;
  if p_dari is null or p_sampai is null or p_dari > p_sampai then
    raise exception 'rentang_tidak_sah' using errcode = '22023';
  end if;
  perform private.tulis_log(
    'unduhan', 'pesanan', 'unduh', left(coalesce(nullif(btrim(p_cabang), ''), 'Semua cabang'), 120),
    jsonb_build_object('dari', p_dari, 'sampai', p_sampai)
  );
end $$;

revoke all on function public.catat_unduhan(date, date, text) from public, anon;
grant execute on function public.catat_unduhan(date, date, text) to authenticated;
