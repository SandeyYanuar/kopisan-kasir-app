-- Perbaikan: catat_pesanan dan konfirmasi_bayar_mandiri mengembalikan kosong, karena pesanan_json
-- (stable) dipanggil dalam pernyataan yang sama dengan penyimpanannya dan tidak melihat baris barunya.
-- Pesanannya sendiri tersimpan dengan benar; hanya jawabannya yang kosong.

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

create or replace function public.konfirmasi_bayar_mandiri(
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
