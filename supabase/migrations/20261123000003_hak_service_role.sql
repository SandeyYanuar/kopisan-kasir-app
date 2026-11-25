-- Skrip server (data contoh, toko baru, pengujian) memakai kunci service_role, yang melewati
-- aturan akses baris tetapi tetap membutuhkan hak tabel. Proyek Supabase baru tidak lagi
-- memberikannya secara otomatis.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
