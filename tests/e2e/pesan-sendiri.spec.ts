import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { admin, buatTokoE2e, hapusTokoE2e, masukSebagaiKasir, type TokoE2e } from './bantuan';

let toko: TokoE2e;

test.beforeAll(async () => {
  toko = await buatTokoE2e();
});
test.afterAll(async () => {
  await hapusTokoE2e(toko);
});

const navigasi = (page: Page) => page.getByRole('navigation', { name: 'Layar' });
const kolom = (page: Page, nama: string) => page.getByRole('region', { name: nama });
const tidakMelebar = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

// Foto sungguhan (latar aplikasi) dipakai sebagai foto menu, supaya pengecilan gambar ikut teruji.
const FOTO = readFileSync('public/latar-kedai.jpg');

test('pemilik menyiapkan meja dan foto, pelanggan memesan dari HP, kasir menerima pembayaran, barista menyelesaikan', async ({ page, browser }) => {
  test.setTimeout(120_000);

  // --- Pemilik: foto menu, buka pesan sendiri, tambah meja, ambil alamat QR-nya.
  const pemilik = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
  const pm = await pemilik.newPage();
  await pm.goto('http://localhost:5180/');
  await pm.getByRole('tab', { name: 'Pemilik toko' }).click();
  await pm.getByLabel('Email').fill(toko.email);
  await pm.getByLabel('Kata sandi').fill(toko.kataSandi);
  await pm.getByRole('button', { name: 'Masuk' }).click();

  await navigasi(pm).getByRole('link', { name: 'Menu' }).click();
  await pm.getByRole('list', { name: 'Daftar menu' }).getByRole('button', { name: /Espresso/ }).click();
  await pm.getByRole('dialog').getByLabel('Foto menu').setInputFiles({ name: 'espresso.jpg', mimeType: 'image/jpeg', buffer: FOTO });
  await expect(pm.getByRole('dialog').getByRole('img', { name: 'Foto Espresso' })).toBeVisible();
  await pm.getByRole('dialog').getByRole('button', { name: 'Simpan menu' }).click();
  await expect(pm.getByRole('dialog')).toHaveCount(0);
  const { data: menuFoto } = await admin.from('menu').select('foto_url').eq('toko_id', toko.tokoId).eq('nama', 'Espresso').single();
  expect(menuFoto!.foto_url).toContain('/foto-menu/');

  await navigasi(pm).getByRole('link', { name: 'Pengaturan' }).click();
  const bagianMeja = pm.getByRole('region', { name: 'Meja dan pesan sendiri' });
  await bagianMeja.getByRole('switch', { name: 'Pesan sendiri di Cabang Utama' }).click();
  await expect(bagianMeja.getByRole('switch', { name: 'Pesan sendiri di Cabang Utama' })).toHaveAttribute('aria-checked', 'true');
  await bagianMeja.getByLabel('Meja baru').fill('Meja 8');
  await bagianMeja.getByRole('button', { name: 'Tambah meja' }).click();
  await expect(bagianMeja.getByRole('list', { name: 'Daftar meja' })).toContainText('Ambil sendiri');
  await bagianMeja.getByRole('button', { name: 'QR Meja 8' }).click();
  await expect(pm.getByRole('dialog').getByRole('img', { name: 'QR Meja 8' })).toBeVisible();
  const alamat = (await pm.getByTestId('alamat-pesan').textContent())!.trim();
  expect(alamat).toMatch(/\/pesan\/[A-Z2-9]{14}$/);
  await pm.screenshot({ path: 'test-results/tangkapan/meja-qr.png' });
  await pemilik.close();

  // --- Pelanggan di HP, tanpa akun.
  const ponsel = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta', hasTouch: true, isMobile: true });
  const hp = await ponsel.newPage();
  await hp.goto(alamat);
  await expect(hp.getByTestId('pita-meja')).toHaveText('Meja 8');
  await expect(hp.getByRole('banner')).toContainText(toko.nama);
  const menu = hp.getByRole('list', { name: 'Menu' });
  await expect(menu.getByRole('listitem')).toHaveCount(5);
  await expect(menu.getByRole('listitem').filter({ hasText: 'Espresso' }).locator('img')).toHaveAttribute('src', /foto-menu/);
  expect(await tidakMelebar(hp)).toBe(true);
  await hp.screenshot({ path: 'test-results/tangkapan/pesan-menu.png' });

  // Kategori dan pencarian.
  await hp.getByRole('tab', { name: 'Makanan' }).click();
  await expect(menu.getByRole('listitem')).toHaveCount(2);
  await hp.getByRole('button', { name: 'Cari menu' }).click();
  await hp.getByRole('textbox', { name: 'Cari menu' }).fill('esp');
  await expect(menu.getByRole('listitem')).toHaveCount(1);
  await hp.getByRole('button', { name: 'Tambah Espresso' }).click();
  await hp.getByRole('button', { name: 'Tutup pencarian' }).click();
  await hp.getByRole('tab', { name: 'Semua' }).click();

  // Menu berpilihan membuka lembar pilihan.
  await hp.getByRole('button', { name: 'Tambah Latte' }).click();
  const pilihan = hp.getByRole('dialog', { name: 'Latte' });
  await pilihan.getByRole('button', { name: 'Large' }).click();
  await pilihan.getByRole('button', { name: /^Tambah ·/ }).click();

  await hp.getByRole('button', { name: /2 barang/ }).click();
  const keranjang = hp.getByRole('dialog', { name: 'Pesanan Anda' });
  await keranjang.getByRole('button', { name: 'Tambah Espresso' }).click();
  // 2 Espresso (18.000) + 1 Latte Large (28.000 + 6.000)
  await expect(keranjang.getByTestId('total-pesan')).toHaveText('Rp 70.000');
  await hp.screenshot({ path: 'test-results/tangkapan/pesan-keranjang.png' });
  await keranjang.getByRole('button', { name: 'Pesan dan bayar' }).click();

  const kode = (await hp.getByTestId('kode-pesanan').textContent())!.trim();
  expect(kode).toMatch(/^[A-Z2-9]{4}$/);
  await expect(hp.getByRole('region', { name: `Pembayaran pesanan ${kode}` })).toContainText('Rp 70.000');
  await expect(hp.getByRole('img', { name: 'Contoh kode QRIS' })).toBeVisible();
  expect(await tidakMelebar(hp)).toBe(true);
  await hp.screenshot({ path: 'test-results/tangkapan/pesan-bayar.png', fullPage: true });

  // Belum dibayar: belum ada pesanan untuk barista.
  const { count } = await admin.from('pesanan').select('*', { count: 'exact', head: true }).eq('toko_id', toko.tokoId);
  expect(count).toBe(0);

  // Memuat ulang HP tidak menghilangkan pesanannya.
  await hp.reload();
  await expect(hp.getByTestId('kode-pesanan')).toHaveText(kode);

  // --- Kasir di tablet menerima pembayaran.
  await masukSebagaiKasir(page, toko);
  await navigasi(page).getByRole('link', { name: 'Pesanan' }).click();
  const menunggu = kolom(page, 'Menunggu pembayaran');
  const kartu = menunggu.getByRole('listitem', { name: `Pesan sendiri ${kode}` });
  await expect(kartu).toContainText('Meja 8');
  await expect(kartu).toContainText('2x Espresso, 1x Latte');
  await page.screenshot({ path: 'test-results/tangkapan/pesanan-menunggu-bayar.png' });
  await kartu.getByRole('button', { name: 'Terima Rp 70.000' }).click();
  const bayar = page.getByRole('dialog', { name: `Pembayaran Meja 8 · ${kode}` });
  await expect(bayar.getByRole('button', { name: 'QRIS' })).toHaveAttribute('aria-pressed', 'true');
  await bayar.getByRole('button', { name: 'Sudah dibayar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(menunggu.getByRole('listitem')).toHaveCount(0);

  const dibuat = kolom(page, 'Sedang dibuat').getByRole('listitem').filter({ hasText: 'Meja 8' });
  await expect(dibuat).toContainText('2x Espresso');
  await expect(dibuat).toContainText('Latte');

  // --- HP berganti sendiri menjadi nomor pesanan dan mengikuti statusnya.
  const nomor = hp.getByTestId('nomor-pesanan-pelanggan');
  await expect(nomor).toHaveText(/^U-\d{3}$/, { timeout: 15_000 });
  await expect(hp.getByRole('status')).toHaveText('Sedang dibuat');
  await hp.screenshot({ path: 'test-results/tangkapan/pesan-status.png' });
  await dibuat.getByRole('button', { name: 'Jadi' }).click();
  await expect(hp.getByRole('status')).toHaveText('Pesanan Anda siap diambil', { timeout: 15_000 });

  // Tercatat sebagai pesan sendiri dengan mejanya, dibayar QRIS.
  const { data: tersimpan } = await admin.from('pesanan').select('asal, nama_meja, total, nama_kasir, pembayaran(nama_cara_bayar)').eq('toko_id', toko.tokoId).single();
  expect(tersimpan).toMatchObject({ asal: 'mandiri', nama_meja: 'Meja 8', total: 70_000, nama_kasir: 'Sari' });

  // Riwayat kasir menampilkan mejanya; pelanggan dapat memesan lagi.
  await navigasi(page).getByRole('link', { name: 'Riwayat' }).click();
  await expect(page.getByRole('list', { name: 'Daftar pesanan' })).toContainText('Meja 8');
  await hp.getByRole('button', { name: 'Pesan lagi' }).click();
  await expect(hp.getByRole('button', { name: /Lihat pesanan Anda \(1\)/ })).toBeVisible();
  await ponsel.close();
});

test('QR yang tidak berlaku dan "Tidak jadi" dari kasir', async ({ page, browser }) => {
  const ponsel = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta', hasTouch: true, isMobile: true });
  const hp = await ponsel.newPage();
  await hp.goto('http://localhost:5180/pesan/QRSUDAHTIDAKADA');
  await expect(hp.getByText('Pemesanan dari meja ini sedang tidak tersedia')).toBeVisible();

  const { data: ambil } = await admin.from('meja').select('kode').eq('toko_id', toko.tokoId).eq('jenis', 'ambil_sendiri').single();
  await admin.from('cabang').update({ pesan_sendiri: true }).eq('toko_id', toko.tokoId);
  await hp.goto(`http://localhost:5180/pesan/${ambil!.kode}`);
  await expect(hp.getByTestId('pita-meja')).toHaveText('Ambil sendiri di kasir');
  await hp.getByRole('button', { name: 'Tambah Croissant' }).click();
  await hp.getByRole('button', { name: /1 barang/ }).click();
  await hp.getByRole('dialog', { name: 'Pesanan Anda' }).getByRole('button', { name: 'Pesan dan bayar' }).click();
  const kode = (await hp.getByTestId('kode-pesanan').textContent())!.trim();

  await masukSebagaiKasir(page, toko);
  await navigasi(page).getByRole('link', { name: 'Pesanan' }).click();
  await kolom(page, 'Menunggu pembayaran').getByRole('listitem', { name: `Pesan sendiri ${kode}` }).getByRole('button', { name: /^Terima/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Tidak jadi' }).click();
  await expect(kolom(page, 'Menunggu pembayaran').getByRole('listitem')).toHaveCount(0);
  await expect(hp.getByText(`Pesanan ${kode} tidak dilanjutkan`)).toBeVisible({ timeout: 15_000 });
  await ponsel.close();
});
