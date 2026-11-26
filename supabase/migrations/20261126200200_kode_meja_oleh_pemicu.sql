-- Kode QR meja diisi pemicu, bukan nilai bawaan kolom: nilai bawaan dijalankan dengan hak
-- pemanggil, sehingga skrip server (service_role) gagal menambah meja. Dengan pemicu, kode juga
-- selalu acak walau pemanggil mencoba menentukannya sendiri.
create function private.isi_kode_meja() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.kode := private.kode_acak(14);
  return new;
end $$;
revoke all on function private.isi_kode_meja() from public, anon, authenticated;

alter table public.meja alter column kode drop default;
create trigger isi_kode_meja before insert on public.meja
  for each row execute function private.isi_kode_meja();
revoke execute on function private.kode_acak(integer) from authenticated;
