-- Tahap 1, langkah 3: aturan akses baris (row-level security).
--
-- Tiga jenis akun:
--   * pemilik toko : akun email, melihat dan mengatur seluruh tokonya;
--   * tablet cabang: akun perangkat, hanya membaca data cabangnya dan tidak menulis langsung;
--   * lainnya      : tidak melihat apa pun.
-- Pesanan, pembayaran, PIN, dan kode pendaftaran hanya ditulis lewat fungsi server (langkah 4).

-- ---------------------------------------------------------------------------
-- Fungsi pembantu: "siapa akun ini?"
-- Berjalan dengan hak pemilik fungsi supaya tidak terjebak aturan akses tabel yang dibacanya.
-- ---------------------------------------------------------------------------

create function private.id_toko_pemilik() returns uuid
language sql stable security definer set search_path = ''
as $$
  select p.toko_id
  from public.pengguna p
  join public.toko t on t.id = p.toko_id
  where p.akun_id = (select auth.uid())
    and p.peran = 'pemilik_toko'
    and p.aktif
    and t.aktif
$$;

create function private.id_toko_perangkat() returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.toko_id
  from public.perangkat d
  join public.cabang c on c.id = d.cabang_id
  join public.toko t on t.id = d.toko_id
  where d.akun_id = (select auth.uid())
    and d.aktif and c.aktif and t.aktif
$$;

create function private.id_cabang_perangkat() returns uuid
language sql stable security definer set search_path = ''
as $$
  select d.cabang_id
  from public.perangkat d
  join public.cabang c on c.id = d.cabang_id
  join public.toko t on t.id = d.toko_id
  where d.akun_id = (select auth.uid())
    and d.aktif and c.aktif and t.aktif
$$;

-- Toko yang boleh dibaca akun ini, sebagai pemilik toko atau sebagai tablet cabang.
create function private.id_toko_saya() returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.id_toko_pemilik(), private.id_toko_perangkat())
$$;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on function
  private.id_toko_pemilik(),
  private.id_toko_perangkat(),
  private.id_cabang_perangkat(),
  private.id_toko_saya()
to authenticated;

-- ---------------------------------------------------------------------------
-- Hak dasar: cabut semuanya, lalu beri seperlunya.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'toko', 'cabang', 'admin_aplikasi', 'pengguna', 'rahasia_pengguna', 'perangkat',
    'pendaftaran_perangkat', 'saluran', 'cara_bayar', 'kategori', 'menu', 'harga_saluran',
    'ketersediaan_menu', 'kelompok_pilihan', 'pilihan', 'menu_kelompok_pilihan',
    'pesanan', 'baris_pesanan', 'pembayaran', 'penghitung_nomor'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Tabel tanpa hak dan tanpa aturan sama sekali, hanya untuk fungsi server:
--   rahasia_pengguna, pendaftaran_perangkat, penghitung_nomor, admin_aplikasi.

-- ---------------------------------------------------------------------------
-- Tabel pengaturan milik toko: semua akun toko membaca, pemilik toko menulis.
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'kategori', 'menu', 'harga_saluran', 'kelompok_pilihan', 'pilihan', 'menu_kelompok_pilihan'
  ] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format(
      'create policy baca_toko on public.%I for select to authenticated
         using (toko_id = (select private.id_toko_saya()))', t);
    execute format(
      'create policy tambah_pemilik on public.%I for insert to authenticated
         with check (toko_id = (select private.id_toko_pemilik()))', t);
    execute format(
      'create policy ubah_pemilik on public.%I for update to authenticated
         using (toko_id = (select private.id_toko_pemilik()))
         with check (toko_id = (select private.id_toko_pemilik()))', t);
    execute format(
      'create policy hapus_pemilik on public.%I for delete to authenticated
         using (toko_id = (select private.id_toko_pemilik()))', t);
  end loop;
end $$;

-- Saluran dan cara bayar: sama, tetapi saluran "Langsung" dan cara bayar tunai tidak dapat dihapus.
grant select, insert, update, delete on public.saluran, public.cara_bayar to authenticated;

create policy baca_toko on public.saluran for select to authenticated
  using (toko_id = (select private.id_toko_saya()));
create policy tambah_pemilik on public.saluran for insert to authenticated
  with check (toko_id = (select private.id_toko_pemilik()));
create policy ubah_pemilik on public.saluran for update to authenticated
  using (toko_id = (select private.id_toko_pemilik()))
  with check (toko_id = (select private.id_toko_pemilik()));
create policy hapus_pemilik on public.saluran for delete to authenticated
  using (toko_id = (select private.id_toko_pemilik()) and jenis <> 'langsung');

create policy baca_toko on public.cara_bayar for select to authenticated
  using (toko_id = (select private.id_toko_saya()));
create policy tambah_pemilik on public.cara_bayar for insert to authenticated
  with check (toko_id = (select private.id_toko_pemilik()));
create policy ubah_pemilik on public.cara_bayar for update to authenticated
  using (toko_id = (select private.id_toko_pemilik()))
  with check (toko_id = (select private.id_toko_pemilik()));
create policy hapus_pemilik on public.cara_bayar for delete to authenticated
  using (toko_id = (select private.id_toko_pemilik()) and jenis <> 'tunai');

-- ---------------------------------------------------------------------------
-- Toko: dibaca akun toko itu; pemilik toko mengubah pengaturannya, tetapi tidak
-- dapat membuat, menghapus, atau mengaktifkan toko.
-- ---------------------------------------------------------------------------

grant select on public.toko to authenticated;
grant update (nama, logo_url, warna_utama, pajak_persen, jam_ganti_hari, teks_kepala_struk, teks_kaki_struk)
  on public.toko to authenticated;

create policy baca_toko on public.toko for select to authenticated
  using (id = (select private.id_toko_saya()));
create policy ubah_pemilik on public.toko for update to authenticated
  using (id = (select private.id_toko_pemilik()))
  with check (id = (select private.id_toko_pemilik()));

-- ---------------------------------------------------------------------------
-- Cabang: pemilik toko melihat semua cabangnya; tablet hanya cabangnya sendiri.
-- ---------------------------------------------------------------------------

grant select, delete on public.cabang to authenticated;
grant insert (toko_id, nama, alamat, zona_waktu, aktif) on public.cabang to authenticated;
grant update (nama, alamat, zona_waktu, aktif) on public.cabang to authenticated;

create policy baca_cabang on public.cabang for select to authenticated
  using (
    toko_id = (select private.id_toko_pemilik())
    or id = (select private.id_cabang_perangkat())
  );
create policy tambah_pemilik on public.cabang for insert to authenticated
  with check (toko_id = (select private.id_toko_pemilik()));
create policy ubah_pemilik on public.cabang for update to authenticated
  using (toko_id = (select private.id_toko_pemilik()))
  with check (toko_id = (select private.id_toko_pemilik()));
create policy hapus_pemilik on public.cabang for delete to authenticated
  using (toko_id = (select private.id_toko_pemilik()));

-- ---------------------------------------------------------------------------
-- Ketersediaan menu: pemilik toko mengatur semua cabang; tablet membaca cabangnya.
-- Penanda "habis" dari tablet diubah lewat fungsi server.
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on public.ketersediaan_menu to authenticated;

create policy baca_cabang on public.ketersediaan_menu for select to authenticated
  using (
    toko_id = (select private.id_toko_pemilik())
    or cabang_id = (select private.id_cabang_perangkat())
  );
create policy tambah_pemilik on public.ketersediaan_menu for insert to authenticated
  with check (toko_id = (select private.id_toko_pemilik()));
create policy ubah_pemilik on public.ketersediaan_menu for update to authenticated
  using (toko_id = (select private.id_toko_pemilik()))
  with check (toko_id = (select private.id_toko_pemilik()));
create policy hapus_pemilik on public.ketersediaan_menu for delete to authenticated
  using (toko_id = (select private.id_toko_pemilik()));

-- ---------------------------------------------------------------------------
-- Pengguna: pemilik toko melihat semua dan mengelola kasir. Tablet melihat kasir
-- cabangnya dan pemilik tokonya (untuk layar PIN). PIN diatur lewat fungsi server.
-- Baris pemilik toko dan tautan akun tidak dapat dibuat atau diubah dari sini.
-- ---------------------------------------------------------------------------

grant select, delete on public.pengguna to authenticated;
grant insert (toko_id, nama, peran, cabang_id, aktif) on public.pengguna to authenticated;
grant update (nama, cabang_id, aktif) on public.pengguna to authenticated;

create policy baca_pengguna on public.pengguna for select to authenticated
  using (
    toko_id = (select private.id_toko_pemilik())
    or cabang_id = (select private.id_cabang_perangkat())
    or (peran = 'pemilik_toko' and toko_id = (select private.id_toko_perangkat()))
  );
create policy tambah_kasir on public.pengguna for insert to authenticated
  with check (toko_id = (select private.id_toko_pemilik()) and peran = 'kasir');
create policy ubah_kasir on public.pengguna for update to authenticated
  using (toko_id = (select private.id_toko_pemilik()) and peran = 'kasir')
  with check (toko_id = (select private.id_toko_pemilik()) and peran = 'kasir');
create policy hapus_kasir on public.pengguna for delete to authenticated
  using (toko_id = (select private.id_toko_pemilik()) and peran = 'kasir');

-- ---------------------------------------------------------------------------
-- Perangkat: pemilik toko mengelola tablet tokonya; tablet melihat barisnya sendiri.
-- Tautan akun tablet hanya diisi fungsi server saat kode pendaftaran dipakai.
-- ---------------------------------------------------------------------------

grant select, delete on public.perangkat to authenticated;
grant insert (toko_id, cabang_id, nama, aktif) on public.perangkat to authenticated;
grant update (nama, aktif) on public.perangkat to authenticated;

create policy baca_perangkat on public.perangkat for select to authenticated
  using (
    toko_id = (select private.id_toko_pemilik())
    or akun_id = (select auth.uid())
  );
create policy tambah_pemilik on public.perangkat for insert to authenticated
  with check (toko_id = (select private.id_toko_pemilik()));
create policy ubah_pemilik on public.perangkat for update to authenticated
  using (toko_id = (select private.id_toko_pemilik()))
  with check (toko_id = (select private.id_toko_pemilik()));
create policy hapus_pemilik on public.perangkat for delete to authenticated
  using (toko_id = (select private.id_toko_pemilik()));

-- ---------------------------------------------------------------------------
-- Pesanan, baris pesanan, dan pembayaran: hanya dibaca. Pemilik toko melihat
-- semua cabangnya; tablet hanya cabangnya. Semua penulisan lewat fungsi server.
-- ---------------------------------------------------------------------------

grant select on public.pesanan, public.baris_pesanan, public.pembayaran to authenticated;

create policy baca_cabang on public.pesanan for select to authenticated
  using (
    toko_id = (select private.id_toko_pemilik())
    or cabang_id = (select private.id_cabang_perangkat())
  );
create policy baca_cabang on public.baris_pesanan for select to authenticated
  using (
    toko_id = (select private.id_toko_pemilik())
    or cabang_id = (select private.id_cabang_perangkat())
  );
create policy baca_cabang on public.pembayaran for select to authenticated
  using (
    toko_id = (select private.id_toko_pemilik())
    or cabang_id = (select private.id_cabang_perangkat())
  );
