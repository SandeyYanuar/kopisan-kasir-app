-- Tahap 1, langkah 4: fungsi server.
--
-- Semua penulisan pesanan, PIN, dan pendaftaran tablet lewat fungsi di berkas ini.
-- Fungsi berjalan dengan hak pemiliknya (security definer) dan memeriksa sendiri siapa pemanggilnya.
--
-- Sesi PIN: setelah PIN benar, server memberi token acak. Token itu yang dikirim pada tindakan
-- berikutnya, sehingga PIN hanya dikirim sekali dan setiap pesanan tercatat atas nama kasirnya.
-- Sesi berlaku satu giliran kerja. Wewenang pemilik toko di dalam sesinya (ubah menu, batal
-- pesanan, pengaturan) hanya berlaku lima menit dan diperpanjang selama bagian pemilik dipakai;
-- setelah itu sesi pemilik tetap dapat dipakai untuk pekerjaan kasir.

create extension if not exists pgcrypto with schema extensions;

alter table public.rahasia_pengguna
  add column gagal_berturut integer not null default 0,
  add column terkunci_sampai timestamptz;

-- Kunci permintaan mencegah pesanan tercatat dua kali bila tablet mengirim ulang karena jaringan.
alter table public.pesanan add column kunci_permintaan uuid;
create unique index pesanan_kunci_permintaan on public.pesanan (cabang_id, kunci_permintaan);

create table public.sesi_pin (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea not null unique,
  pengguna_id uuid not null references public.pengguna (id) on delete cascade,
  toko_id uuid not null references public.toko (id) on delete cascade,
  perangkat_id uuid not null references public.perangkat (id) on delete cascade,
  akun_id uuid not null,
  peran text not null check (peran in ('pemilik_toko', 'kasir')),
  dibuat_pada timestamptz not null default now(),
  kedaluwarsa_pada timestamptz not null,
  -- Hanya untuk sesi pemilik toko: batas waktu wewenang pemiliknya.
  wewenang_sampai timestamptz
);
create index on public.sesi_pin (pengguna_id);
create index on public.sesi_pin (perangkat_id);
alter table public.sesi_pin enable row level security;
revoke all on public.sesi_pin from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Pembantu
-- ---------------------------------------------------------------------------

create function private.hash_token(p_token text) returns bytea
language sql immutable set search_path = ''
as $$ select sha256(convert_to(p_token, 'UTF8')) $$;

-- Token sesi pemilik toko yang dikirim tablet lewat kepala permintaan `x-sesi-pemilik`.
create function private.token_kepala() returns text
language sql stable set search_path = ''
as $$
  select nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-sesi-pemilik', '')
$$;

-- Baris sesi bila token sah untuk akun tablet yang memanggil; selain itu semua kolomnya kosong.
create function private.sesi_sah(p_token text) returns public.sesi_pin
language sql stable security definer set search_path = ''
as $$
  select s.*
  from public.sesi_pin s
  join public.perangkat d on d.id = s.perangkat_id
  join public.cabang c on c.id = d.cabang_id
  join public.toko t on t.id = s.toko_id
  join public.pengguna p on p.id = s.pengguna_id
  where p_token is not null
    and s.token_hash = private.hash_token(p_token)
    and s.akun_id = (select auth.uid())
    and d.akun_id = s.akun_id
    and s.kedaluwarsa_pada > now()
    and d.aktif and c.aktif and t.aktif and p.aktif
$$;

-- Toko yang dikelola pemanggil sebagai pemilik toko: lewat akun emailnya sendiri, atau lewat
-- sesi PIN pemilik toko yang masih berlaku di tablet cabang.
create or replace function private.id_toko_pemilik() returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (
      select p.toko_id
      from public.pengguna p
      join public.toko t on t.id = p.toko_id
      where p.akun_id = (select auth.uid())
        and p.peran = 'pemilik_toko'
        and p.aktif
        and t.aktif
    ),
    (
      select s.toko_id
      from private.sesi_sah(private.token_kepala()) s
      where s.peran = 'pemilik_toko' and s.wewenang_sampai > now()
    )
  )
$$;

-- Wewenang pemilik toko untuk fungsi server: mengembalikan toko dan pengguna pemiliknya.
create function private.wewenang_pemilik(p_token text)
returns table (toko_id uuid, pengguna_id uuid)
language sql stable security definer set search_path = ''
as $$
  (
    select p.toko_id, p.id
    from public.pengguna p
    join public.toko t on t.id = p.toko_id
    where p.akun_id = (select auth.uid())
      and p.peran = 'pemilik_toko'
      and p.aktif
      and t.aktif
  )
  union all
  (
    select s.toko_id, s.pengguna_id
    from private.sesi_sah(coalesce(p_token, private.token_kepala())) s
    where s.peran = 'pemilik_toko' and s.wewenang_sampai > now()
  )
  limit 1
$$;

create function private.hari_usaha(p_zona text, p_jam_ganti integer) returns date
language sql stable set search_path = ''
as $$
  select (
    (now() at time zone case p_zona
      when 'WIB' then 'Asia/Jakarta'
      when 'WITA' then 'Asia/Makassar'
      else 'Asia/Jayapura'
    end) - make_interval(hours => p_jam_ganti)
  )::date
$$;

create function private.pesanan_json(p_pesanan_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select to_jsonb(p) - 'kunci_permintaan' || jsonb_build_object(
    'baris', (
      select coalesce(jsonb_agg(to_jsonb(b) order by b.urutan), '[]'::jsonb)
      from public.baris_pesanan b where b.pesanan_id = p.id
    ),
    'pembayaran', (select to_jsonb(x) from public.pembayaran x where x.pesanan_id = p.id)
  )
  from public.pesanan p
  where p.id = p_pesanan_id
$$;

-- ---------------------------------------------------------------------------
-- PIN dan sesi
-- ---------------------------------------------------------------------------

-- Mengatur PIN seorang pengguna. Boleh dipanggil pemilik toko (akun atau sesi PIN) untuk
-- pengguna di tokonya, atau skrip server dengan kunci service_role.
create function public.atur_pin(p_pengguna_id uuid, p_pin text, p_token text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_toko uuid;
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'pin_tidak_sah' using hint = 'PIN harus 4 sampai 6 angka';
  end if;

  if coalesce((select auth.jwt()) ->> 'role', '') <> 'service_role' then
    select w.toko_id into v_toko from private.wewenang_pemilik(p_token) w;
    if v_toko is null then
      raise exception 'bukan_pemilik_toko' using errcode = '42501';
    end if;
    if not exists (select 1 from public.pengguna where id = p_pengguna_id and toko_id = v_toko) then
      raise exception 'pengguna_tidak_ditemukan';
    end if;
  elsif not exists (select 1 from public.pengguna where id = p_pengguna_id) then
    raise exception 'pengguna_tidak_ditemukan';
  end if;

  insert into public.rahasia_pengguna (pengguna_id, pin_hash)
  values (p_pengguna_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (pengguna_id) do update
    set pin_hash = excluded.pin_hash, gagal_berturut = 0, terkunci_sampai = null, diubah_pada = now();

  -- PIN baru mengakhiri semua sesi lama pengguna itu.
  delete from public.sesi_pin where pengguna_id = p_pengguna_id;
end;
$$;

-- Membuka sesi di tablet cabang dengan PIN. PIN salah tidak memunculkan galat basis data,
-- supaya hitungan percobaan gagal tetap tersimpan; lima kali salah mengunci lima menit.
create function public.buka_sesi(p_pengguna_id uuid, p_pin text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_dev public.perangkat;
  v_p public.pengguna;
  v_r public.rahasia_pengguna;
  v_token text;
  v_habis timestamptz;
  v_wewenang timestamptz;
  v_gagal integer;
begin
  select d.* into v_dev
  from public.perangkat d
  join public.cabang c on c.id = d.cabang_id
  join public.toko t on t.id = d.toko_id
  where d.akun_id = (select auth.uid()) and d.aktif and c.aktif and t.aktif;
  if not found then
    raise exception 'perangkat_tidak_terdaftar' using errcode = '42501';
  end if;

  select p.* into v_p
  from public.pengguna p
  where p.id = p_pengguna_id
    and p.toko_id = v_dev.toko_id
    and p.aktif
    and (p.peran = 'pemilik_toko' or p.cabang_id = v_dev.cabang_id);
  if not found then
    raise exception 'pengguna_tidak_ditemukan';
  end if;

  select r.* into v_r from public.rahasia_pengguna r where r.pengguna_id = v_p.id for update;
  if not found then
    return jsonb_build_object('galat', 'pin_belum_diatur');
  end if;
  if v_r.terkunci_sampai is not null and v_r.terkunci_sampai > now() then
    return jsonb_build_object('galat', 'terkunci', 'terkunci_sampai', v_r.terkunci_sampai);
  end if;

  if p_pin is null or p_pin !~ '^[0-9]{4,6}$'
     or v_r.pin_hash <> extensions.crypt(p_pin, v_r.pin_hash) then
    v_gagal := v_r.gagal_berturut + 1;
    if v_gagal >= 5 then
      update public.rahasia_pengguna
        set gagal_berturut = 0, terkunci_sampai = now() + interval '5 minutes'
        where pengguna_id = v_p.id;
      return jsonb_build_object('galat', 'terkunci', 'terkunci_sampai', now() + interval '5 minutes');
    end if;
    update public.rahasia_pengguna set gagal_berturut = v_gagal where pengguna_id = v_p.id;
    return jsonb_build_object('galat', 'pin_salah', 'sisa_percobaan', 5 - v_gagal);
  end if;

  update public.rahasia_pengguna
    set gagal_berturut = 0, terkunci_sampai = null
    where pengguna_id = v_p.id;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_habis := now() + interval '18 hours';
  v_wewenang := case when v_p.peran = 'pemilik_toko' then now() + interval '5 minutes' end;

  delete from public.sesi_pin where kedaluwarsa_pada < now() - interval '1 day';
  insert into public.sesi_pin (
    token_hash, pengguna_id, toko_id, perangkat_id, akun_id, peran, kedaluwarsa_pada, wewenang_sampai
  ) values (
    private.hash_token(v_token), v_p.id, v_p.toko_id, v_dev.id, v_dev.akun_id, v_p.peran, v_habis, v_wewenang
  );

  return jsonb_build_object(
    'token', v_token,
    'pengguna_id', v_p.id,
    'nama', v_p.nama,
    'peran', v_p.peran,
    'kedaluwarsa_pada', v_habis,
    'wewenang_sampai', v_wewenang
  );
end;
$$;

-- Memperpanjang wewenang pemilik toko lima menit lagi selama bagian pemilik masih dipakai.
-- Wewenang yang sudah habis tidak dapat diperpanjang; pemilik harus memasukkan PIN lagi.
create function public.perpanjang_sesi(p_token text)
returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.sesi_pin;
  v_habis timestamptz := now() + interval '5 minutes';
begin
  v_s := private.sesi_sah(p_token);
  if v_s.id is null then
    raise exception 'sesi_tidak_sah' using errcode = '42501';
  end if;
  if v_s.peran <> 'pemilik_toko' or v_s.wewenang_sampai is null or v_s.wewenang_sampai <= now() then
    raise exception 'wewenang_habis' using errcode = '42501';
  end if;
  update public.sesi_pin set wewenang_sampai = v_habis where id = v_s.id;
  return v_habis;
end;
$$;

create function public.tutup_sesi(p_token text)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.sesi_pin
  where token_hash = private.hash_token(p_token) and akun_id = (select auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Pendaftaran tablet
-- ---------------------------------------------------------------------------

-- Pemilik toko membuat kode sekali pakai (berlaku 15 menit) untuk sebuah tablet.
create function public.buat_kode_perangkat(p_perangkat_id uuid, p_token text default null)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_toko uuid;
  v_kode text;
begin
  select w.toko_id into v_toko from private.wewenang_pemilik(p_token) w;
  if v_toko is null then
    raise exception 'bukan_pemilik_toko' using errcode = '42501';
  end if;
  if not exists (select 1 from public.perangkat where id = p_perangkat_id and toko_id = v_toko) then
    raise exception 'perangkat_tidak_ditemukan';
  end if;

  v_kode := upper(encode(extensions.gen_random_bytes(5), 'hex'));
  insert into public.pendaftaran_perangkat (perangkat_id, kode_hash, kedaluwarsa_pada)
  values (p_perangkat_id, encode(private.hash_token(v_kode), 'hex'), now() + interval '15 minutes')
  on conflict (perangkat_id) do update
    set kode_hash = excluded.kode_hash, kedaluwarsa_pada = excluded.kedaluwarsa_pada;
  return v_kode;
end;
$$;

-- Tablet yang sudah punya akun login memakai kode untuk mengikat dirinya ke sebuah cabang.
create function public.pakai_kode_perangkat(p_kode text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_akun uuid := (select auth.uid());
  v_id uuid;
  v_dev public.perangkat;
begin
  if v_akun is null then
    raise exception 'belum_masuk' using errcode = '42501';
  end if;

  select r.perangkat_id into v_id
  from public.pendaftaran_perangkat r
  join public.perangkat d on d.id = r.perangkat_id
  where r.kode_hash = encode(private.hash_token(upper(btrim(coalesce(p_kode, '')))), 'hex')
    and r.kedaluwarsa_pada > now()
    and d.aktif
  for update of r;
  if v_id is null then
    raise exception 'kode_tidak_sah';
  end if;

  -- Satu akun hanya untuk satu tablet; tablet yang didaftarkan ulang melepas ikatan lamanya.
  update public.perangkat set akun_id = null where akun_id = v_akun and id <> v_id;
  delete from public.sesi_pin where perangkat_id = v_id;
  update public.perangkat set akun_id = v_akun where id = v_id returning * into v_dev;
  delete from public.pendaftaran_perangkat where perangkat_id = v_id;

  return jsonb_build_object(
    'perangkat_id', v_dev.id, 'nama', v_dev.nama, 'toko_id', v_dev.toko_id, 'cabang_id', v_dev.cabang_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Pesanan
-- ---------------------------------------------------------------------------

-- Mencatat pesanan yang sudah dibayar. Server menghitung ulang semua harga dari data menu,
-- menolak bila totalnya berbeda dari yang tampil di tablet, lalu memberi nomor pesanan dan
-- menyimpan pesanan, barisnya, dan pembayarannya dalam satu transaksi.
--
-- p_baris: [{ "menu_id": uuid, "jumlah": int, "pilihan_ids": [uuid], "catatan": text }]
create function public.catat_pesanan(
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
  v_toko public.toko;
  v_cabang public.cabang;
  v_kasir public.pengguna;
  v_sal public.saluran;
  v_cb public.cara_bayar;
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
  v_total bigint;
  v_hari date;
  v_nomor integer;
  v_urut integer := 0;
  v_siap jsonb := '[]'::jsonb;
  v_id uuid := gen_random_uuid();
  v_ada uuid;
begin
  v_s := private.sesi_sah(p_token);
  if v_s.id is null then
    raise exception 'sesi_tidak_sah' using errcode = '42501';
  end if;
  select * into v_dev from public.perangkat where id = v_s.perangkat_id;
  select * into v_toko from public.toko where id = v_dev.toko_id;
  select * into v_cabang from public.cabang where id = v_dev.cabang_id;
  select * into v_kasir from public.pengguna where id = v_s.pengguna_id;

  if p_kunci_permintaan is null then
    raise exception 'kunci_permintaan_wajib';
  end if;
  -- Permintaan kembar menunggu di sini, lalu mendapat pesanan yang sama.
  perform pg_advisory_xact_lock(hashtextextended(p_kunci_permintaan::text, 0));
  select id into v_ada from public.pesanan
    where cabang_id = v_cabang.id and kunci_permintaan = p_kunci_permintaan;
  if v_ada is not null then
    return private.pesanan_json(v_ada);
  end if;

  select * into v_sal from public.saluran
    where id = p_saluran_id and toko_id = v_toko.id and aktif;
  if not found then
    raise exception 'saluran_tidak_sah';
  end if;

  if p_baris is null or jsonb_typeof(p_baris) <> 'array'
     or jsonb_array_length(p_baris) < 1 or jsonb_array_length(p_baris) > 100 then
    raise exception 'keranjang_tidak_sah';
  end if;

  -- Baris yang sudah dihitung dikumpulkan di v_siap; nomor pesanan baru diambil setelah semuanya sah.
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
    where m.id = (v_b ->> 'menu_id')::uuid and m.toko_id = v_toko.id and m.aktif and k.aktif;
    if not found then
      raise exception 'menu_tidak_tersedia';
    end if;
    if exists (
      select 1 from public.ketersediaan_menu a
      where a.menu_id = v_menu.id and a.cabang_id = v_cabang.id and (not a.dijual or a.habis)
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
    where p.id = any (v_ids) and p.aktif and p.toko_id = v_toko.id;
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
  v_total := v_subtotal + v_pajak;
  if p_total_tampil is distinct from v_total::integer then
    raise exception 'total_tidak_cocok' using detail = v_total::text;
  end if;

  if v_sal.jenis = 'pesan_antar' then
    if p_cara_bayar_id is not null or p_uang_diterima is not null or p_nomor_referensi is not null then
      raise exception 'pembayaran_tidak_sah' using hint = 'Pesanan pesan-antar tidak dibayar di kasir';
    end if;
  else
    if p_nomor_pesanan_layanan is not null then
      raise exception 'pembayaran_tidak_sah';
    end if;
    select * into v_cb from public.cara_bayar
      where id = p_cara_bayar_id and toko_id = v_toko.id and aktif;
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
    nomor_pesanan_layanan, subtotal, pajak, total, kasir_id, nama_kasir, perangkat_id, kunci_permintaan
  ) values (
    v_id, v_toko.id, v_cabang.id, v_hari, v_nomor, v_sal.id, v_sal.nama, v_sal.jenis,
    case when v_sal.jenis = 'pesan_antar' then nullif(left(btrim(coalesce(p_nomor_pesanan_layanan, '')), 60), '') end,
    v_subtotal::integer, v_pajak, v_total::integer, v_kasir.id, v_kasir.nama, v_dev.id, p_kunci_permintaan
  );

  insert into public.baris_pesanan (
    toko_id, cabang_id, pesanan_id, menu_id, nama_menu, harga_satuan, jumlah, total_baris, pilihan, catatan, urutan
  )
  select v_toko.id, v_cabang.id, v_id, s.menu_id, s.nama_menu, s.harga_satuan, s.jumlah,
         s.harga_satuan * s.jumlah, s.pilihan, s.catatan, s.urutan
  from jsonb_to_recordset(v_siap) as s (
    urutan integer, menu_id uuid, nama_menu text, harga_satuan integer, jumlah integer,
    pilihan jsonb, catatan text
  );

  if v_sal.jenis = 'langsung' then
    insert into public.pembayaran (
      toko_id, cabang_id, pesanan_id, cara_bayar_id, nama_cara_bayar, jenis_cara_bayar,
      jumlah, uang_diterima, kembalian, nomor_referensi
    ) values (
      v_toko.id, v_cabang.id, v_id, v_cb.id, v_cb.nama, v_cb.jenis, v_total::integer,
      case when v_cb.jenis = 'tunai' then p_uang_diterima end,
      case when v_cb.jenis = 'tunai' then p_uang_diterima - v_total::integer end,
      nullif(left(btrim(coalesce(p_nomor_referensi, '')), 60), '')
    );
  end if;

  return private.pesanan_json(v_id);
end;
$$;

-- Menandai pesanan jadi, sudah diambil, atau mengurungkannya. Kasir hanya untuk pesanan
-- cabangnya pada hari usaha yang sedang berjalan.
create function public.ubah_status_pesanan(p_token text, p_pesanan_id uuid, p_status text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.sesi_pin;
  v_dev public.perangkat;
  v_p public.pesanan;
  v_hari date;
begin
  v_s := private.sesi_sah(p_token);
  if v_s.id is null then
    raise exception 'sesi_tidak_sah' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('sedang_dibuat', 'siap_diambil', 'sudah_diambil') then
    raise exception 'status_tidak_sah';
  end if;
  select * into v_dev from public.perangkat where id = v_s.perangkat_id;

  select * into v_p from public.pesanan
    where id = p_pesanan_id and cabang_id = v_dev.cabang_id
    for update;
  if not found then
    raise exception 'pesanan_tidak_ditemukan';
  end if;
  if v_p.status = 'dibatalkan' then
    raise exception 'pesanan_sudah_dibatalkan';
  end if;

  if v_s.peran = 'kasir' then
    select private.hari_usaha(c.zona_waktu, t.jam_ganti_hari) into v_hari
    from public.cabang c join public.toko t on t.id = c.toko_id
    where c.id = v_dev.cabang_id;
    if v_p.hari_usaha <> v_hari then
      raise exception 'bukan_hari_ini';
    end if;
  end if;

  update public.pesanan set
    status = p_status,
    jadi_pada = case when p_status = 'sedang_dibuat' then null else coalesce(jadi_pada, now()) end,
    diambil_pada = case when p_status = 'sudah_diambil' then coalesce(diambil_pada, now()) end
  where id = v_p.id;

  return private.pesanan_json(v_p.id);
end;
$$;

-- Membatalkan pesanan yang sudah lunas. Hanya pemilik toko: dari akunnya sendiri (misalnya
-- dari ponsel) atau dari tablet cabang dengan sesi PIN pemilik. Data tidak dihapus.
create function public.batalkan_pesanan(p_pesanan_id uuid, p_alasan text, p_token text default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_toko uuid;
  v_pemilik uuid;
  v_p public.pesanan;
begin
  select w.toko_id, w.pengguna_id into v_toko, v_pemilik from private.wewenang_pemilik(p_token) w;
  if v_toko is null then
    raise exception 'bukan_pemilik_toko' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_alasan, ''))) = 0 then
    raise exception 'alasan_wajib';
  end if;

  select * into v_p from public.pesanan where id = p_pesanan_id and toko_id = v_toko for update;
  if not found then
    raise exception 'pesanan_tidak_ditemukan';
  end if;
  if v_p.status = 'dibatalkan' then
    raise exception 'pesanan_sudah_dibatalkan';
  end if;

  update public.pesanan set
    status = 'dibatalkan',
    dibatalkan_pada = now(),
    dibatalkan_oleh = v_pemilik,
    alasan_batal = left(btrim(p_alasan), 300)
  where id = v_p.id;

  return private.pesanan_json(v_p.id);
end;
$$;

-- Kasir menandai menu habis atau tersedia lagi di cabangnya.
create function public.tandai_habis(p_token text, p_menu_id uuid, p_habis boolean)
returns void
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
  if p_habis is null then
    raise exception 'nilai_tidak_sah';
  end if;
  select * into v_dev from public.perangkat where id = v_s.perangkat_id;
  if not exists (select 1 from public.menu where id = p_menu_id and toko_id = v_dev.toko_id) then
    raise exception 'menu_tidak_tersedia';
  end if;

  insert into public.ketersediaan_menu (menu_id, cabang_id, toko_id, habis)
  values (p_menu_id, v_dev.cabang_id, v_dev.toko_id, p_habis)
  on conflict (menu_id, cabang_id) do update set habis = excluded.habis;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak memanggil
-- ---------------------------------------------------------------------------

revoke all on all functions in schema public from public, anon;
revoke all on all functions in schema private from public, anon;

grant execute on function
  public.buka_sesi(uuid, text),
  public.perpanjang_sesi(text),
  public.tutup_sesi(text),
  public.atur_pin(uuid, text, text),
  public.buat_kode_perangkat(uuid, text),
  public.pakai_kode_perangkat(text),
  public.catat_pesanan(text, uuid, uuid, jsonb, integer, uuid, integer, text, text),
  public.ubah_status_pesanan(text, uuid, text),
  public.batalkan_pesanan(uuid, text, text),
  public.tandai_habis(text, uuid, boolean)
to authenticated;

grant execute on function public.atur_pin(uuid, text, text) to service_role;
