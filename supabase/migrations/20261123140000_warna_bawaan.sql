-- Warna tombol bawaan aplikasi menjadi #e0a526. Toko yang masih memakai warna bawaan lama ikut diganti;
-- toko yang sudah memilih warnanya sendiri tidak disentuh.
alter table public.toko alter column warna_utama set default '#e0a526';
update public.toko set warna_utama = '#e0a526' where warna_utama = '#7c4a21';
