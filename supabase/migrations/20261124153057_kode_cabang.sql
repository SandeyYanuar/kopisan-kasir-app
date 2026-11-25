-- Awalan nomor pesanan per cabang, misalnya "K" sehingga nomornya tampil sebagai K-001.
-- Nomor di tiap cabang tetap berjalan sendiri dari 001 setiap hari; awalan ini membuat nomor dari
-- cabang yang berbeda dapat dibedakan ketika struknya dikumpulkan di satu tempat.

alter table public.cabang
  add column kode text not null default '' check (kode ~ '^[A-Z0-9]{0,3}$');

-- Dalam satu toko, dua cabang tidak boleh memakai awalan yang sama (awalan kosong boleh).
create unique index cabang_kode_unik on public.cabang (toko_id, kode) where kode <> '';

-- Awalan yang diusulkan untuk sebuah cabang: huruf pertama namanya (tanpa kata "Cabang"), dan bila
-- sudah dipakai cabang lain di toko itu, dua lalu tiga huruf pertama. Kosong bila semuanya terpakai.
create function private.usul_kode_cabang(p_toko uuid, p_nama text, p_kecuali uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_bersih text := regexp_replace(upper(regexp_replace(p_nama, '^\s*cabang\s+', '', 'i')), '[^A-Z0-9]', '', 'g');
  v_calon text;
begin
  for panjang in 1..3 loop
    v_calon := left(v_bersih, panjang);
    if length(v_calon) = panjang and not exists (
      select 1 from public.cabang c
      where c.toko_id = p_toko and c.kode = v_calon and c.id is distinct from p_kecuali
    ) then
      return v_calon;
    end if;
  end loop;
  return '';
end;
$$;

-- Cabang baru yang awalannya tidak diisi mendapat awalan usulan.
create function private.isi_kode_cabang() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.kode = '' then
    new.kode := private.usul_kode_cabang(new.toko_id, new.nama, new.id);
  end if;
  return new;
end;
$$;

create trigger cabang_isi_kode before insert on public.cabang
  for each row execute function private.isi_kode_cabang();

-- Cabang yang sudah ada diberi awalan satu per satu, yang lebih dulu dibuat lebih dulu memilih.
do $$
declare
  c record;
begin
  for c in select id, toko_id, nama from public.cabang order by dibuat_pada, id loop
    update public.cabang set kode = private.usul_kode_cabang(c.toko_id, c.nama, c.id) where id = c.id;
  end loop;
end $$;

-- Pesanan menyimpan awalan yang berlaku saat dibuat, supaya struk lama tidak berubah bila
-- pemilik toko mengganti awalan cabangnya di kemudian hari.
alter table public.pesanan add column kode_cabang text not null default '';
update public.pesanan p set kode_cabang = c.kode from public.cabang c where c.id = p.cabang_id;

create function private.isi_kode_pesanan() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select c.kode into new.kode_cabang from public.cabang c where c.id = new.cabang_id;
  new.kode_cabang := coalesce(new.kode_cabang, '');
  return new;
end;
$$;

create trigger pesanan_isi_kode before insert on public.pesanan
  for each row execute function private.isi_kode_pesanan();

-- Pemilik toko boleh mengisi dan mengubah awalan cabangnya.
grant insert (kode) on public.cabang to authenticated;
grant update (kode) on public.cabang to authenticated;

revoke all on function private.usul_kode_cabang(uuid, text, uuid) from public, anon;
revoke all on function private.isi_kode_cabang() from public, anon;
revoke all on function private.isi_kode_pesanan() from public, anon;
