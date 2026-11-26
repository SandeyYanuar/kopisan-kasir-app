import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  admin, buatTokoE2e, hapusTokoE2e, ketikPin, masukSebagaiKasir, PIN_KASIR, PIN_PEMILIK, type TokoE2e, angkaNomor,
} from './bantuan';

let toko: TokoE2e;

test.beforeAll(async () => {
  toko = await buatTokoE2e();
});
test.afterAll(async () => {
  await hapusTokoE2e(toko);
});

const navigasi = (page: Page) => page.getByRole('navigation', { name: 'Layar' });
const menuKasir = (page: Page) => page.getByRole('region', { name: 'Menu' });
const keranjang = (page: Page) => page.getByRole('region', { name: 'Pesanan baru' });

async function masukPemilik(page: Page) {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Pemilik toko' }).click();
  await page.getByLabel('Email').fill(toko.email);
  await page.getByLabel('Kata sandi').fill(toko.kataSandi);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await navigasi(page).waitFor();
}

/** Membuka bagian pemilik dari tablet cabang dengan PIN pemilik. */
async function bukaBagianPemilik(page: Page, layar: string) {
  await navigasi(page).getByRole('link', { name: layar }).click();
  await ketikPin(page, PIN_PEMILIK);
  await expect(page.getByRole('heading', { name: layar, level: 1 })).toBeVisible();
}

/** Layar Menu terbuka untuk kasir tanpa PIN pemilik. */
async function bukaMenu(page: Page) {
  await navigasi(page).getByRole('link', { name: 'Menu' }).click();
  await expect(page.getByRole('heading', { name: 'Menu', level: 1 })).toBeVisible();
}

/** Baris log toko uji, terbaru di atas. */
async function logServer() {
  const { data } = await admin
    .from('log_aktivitas')
    .select('nama_pengguna, peran, nama_cabang, jenis, tabel, aksi, nama, rincian')
    .eq('toko_id', toko.tokoId)
    .order('id', { ascending: false });
  return data ?? [];
}

async function bayarTunaiPas(page: Page): Promise<string> {
  await keranjang(page).getByRole('button', { name: 'Bayar' }).click();
  const bayar = page.getByRole('dialog', { name: 'Pembayaran' });
  await bayar.getByRole('button', { name: 'Tunai' }).click();
  await bayar.getByRole('button', { name: 'Uang pas' }).click();
  await bayar.getByRole('button', { name: 'Terima pembayaran' }).click();
  const nomor = (await page.getByTestId('nomor-pesanan').textContent())!;
  await page.getByRole('button', { name: 'Pesanan berikutnya' }).click();
  return nomor;
}

test('menu: ubah harga dari tablet dengan PIN pemilik, langsung berlaku di kasir tanpa mengubah pesanan lama', async ({ page }) => {
  await masukSebagaiKasir(page, toko);
  await menuKasir(page).getByRole('button', { name: /Espresso/ }).click();
  const nomorLama = await bayarTunaiPas(page);

  await bukaMenu(page);
  await page.getByRole('list', { name: 'Daftar menu' }).getByRole('button', { name: /Espresso/ }).click();
  const lembar = page.getByRole('dialog', { name: 'Ubah Espresso' });
  await lembar.getByLabel('Harga (Rp)').fill('21000');
  await lembar.getByLabel('GoFood (Rp)').fill('27500');
  await lembar.getByRole('button', { name: 'Simpan menu' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Daftar menu' }).getByRole('button', { name: /Espresso/ })).toContainText('21.000');
  // Kasir mengubahnya tanpa PIN pemilik, dan server mencatat namanya.
  const catatan = await logServer();
  expect(catatan).toContainEqual(
    expect.objectContaining({ nama_pengguna: 'Sari', peran: 'kasir', nama_cabang: 'Cabang Utama', jenis: 'menu', tabel: 'menu', aksi: 'ubah', nama: 'Espresso', rincian: { harga_dasar: [18000, 21000] } }),
  );
  expect(catatan).toContainEqual(expect.objectContaining({ nama_pengguna: 'Sari', tabel: 'harga_saluran', nama: 'Espresso · GoFood' }));
  await page.screenshot({ path: 'test-results/tangkapan/menu-daftar.png' });

  await navigasi(page).getByRole('link', { name: 'Kasir' }).click();
  await expect(menuKasir(page).getByRole('button', { name: /Espresso/ })).toContainText('21.000');
  await keranjang(page).getByRole('button', { name: 'GoFood' }).click();
  await expect(menuKasir(page).getByRole('button', { name: /Espresso/ })).toContainText('27.500');
  await keranjang(page).getByRole('button', { name: 'GrabFood' }).click();
  await expect(menuKasir(page).getByRole('button', { name: /Espresso/ })).toContainText('23.000');

  const { data: lama } = await admin.from('pesanan').select('total').eq('toko_id', toko.tokoId).eq('nomor', angkaNomor(nomorLama)).single();
  expect(lama?.total).toBe(18_000);
});

test('menu: kategori, kelompok pilihan, dan menu baru dari ponsel pemilik, lalu dapat dipesan di kasir', async ({ page, browser }) => {
  const ponsel = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta', hasTouch: true });
  const hp = await ponsel.newPage();
  await hp.goto('http://localhost:5180/');
  await hp.getByRole('tab', { name: 'Pemilik toko' }).click();
  await hp.getByLabel('Email').fill(toko.email);
  await hp.getByLabel('Kata sandi').fill(toko.kataSandi);
  await hp.getByRole('button', { name: 'Masuk' }).click();
  await navigasi(hp).getByRole('link', { name: 'Menu' }).click();
  await expect(hp.getByRole('heading', { name: 'Menu', level: 1 })).toBeVisible();
  const tidakMelebar = () => hp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await tidakMelebar()).toBe(true);

  // Kelompok pilihan baru
  await hp.getByRole('tab', { name: 'Pilihan' }).click();
  await hp.getByRole('button', { name: 'Tambah kelompok' }).click();
  const kelompok = hp.getByRole('dialog', { name: 'Kelompok pilihan baru' });
  await kelompok.getByLabel('Nama kelompok').fill('Suhu');
  await kelompok.getByRole('switch', { name: 'Wajib dipilih' }).click();
  await kelompok.getByLabel('Nama pilihan 1').fill('Panas');
  await kelompok.getByRole('button', { name: 'Tambah pilihan' }).click();
  await kelompok.getByLabel('Nama pilihan 2').fill('Dingin');
  await kelompok.getByLabel('Tambahan (Rp)').nth(1).fill('2000');
  await kelompok.getByRole('button', { name: 'Simpan kelompok' }).click();
  await expect(hp.getByRole('list', { name: 'Daftar kelompok pilihan' }).getByRole('button', { name: /Suhu/ })).toContainText('Wajib · pilih satu · Panas, Dingin +2.000');

  // Kategori dan menu baru
  await hp.getByRole('tab', { name: 'Daftar menu' }).click();
  await hp.getByRole('button', { name: 'Tambah kategori' }).click();
  await hp.getByRole('dialog', { name: 'Kategori baru' }).getByLabel('Nama kategori').fill('Teh');
  await hp.getByRole('dialog', { name: 'Kategori baru' }).getByRole('button', { name: 'Simpan kategori' }).click();
  await hp.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Teh' }).click();
  await hp.getByRole('button', { name: 'Tambah menu' }).click();
  const menuBaru = hp.getByRole('dialog', { name: 'Menu baru' });
  await menuBaru.getByLabel('Nama menu').fill('Teh Tarik');
  await menuBaru.getByLabel('Harga (Rp)').fill('20000');
  await menuBaru.getByLabel('ShopeeFood (Rp)').fill('25000');
  await menuBaru.getByRole('button', { name: 'Suhu' }).click();
  expect(await tidakMelebar()).toBe(true);
  await hp.screenshot({ path: 'test-results/tangkapan/menu-baru-ponsel.png' });
  await menuBaru.getByRole('button', { name: 'Simpan menu' }).click();
  await expect(hp.getByRole('list', { name: 'Daftar menu' }).getByRole('button', { name: /Teh Tarik/ })).toContainText('1 harga pesan-antar · Suhu');
  await ponsel.close();

  // Di kasir: kategori dan menu baru tampil, pilihan wajibnya ditegakkan, dan dapat dibayar.
  await masukSebagaiKasir(page, toko);
  await page.getByRole('tab', { name: 'Teh' }).click();
  await menuKasir(page).getByRole('button', { name: /Teh Tarik/ }).click();
  const pilih = page.getByRole('dialog', { name: 'Teh Tarik' });
  await expect(pilih.getByRole('button', { name: 'Pilih suhu dulu' })).toBeDisabled();
  await pilih.getByRole('button', { name: /Dingin/ }).click();
  await pilih.getByRole('button', { name: 'Tambah · Rp 22.000' }).click();
  await keranjang(page).getByRole('button', { name: 'ShopeeFood' }).click();
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 27.000');
  await keranjang(page).getByRole('button', { name: 'Langsung' }).click();
  await bayarTunaiPas(page);
  const { data: baris } = await admin.from('baris_pesanan').select('nama_menu, harga_satuan').eq('toko_id', toko.tokoId).eq('nama_menu', 'Teh Tarik').single();
  expect(baris).toEqual({ nama_menu: 'Teh Tarik', harga_satuan: 22_000 });
});

test('menu habis: kasir menandai dari layar kasir dan mengatur ketersediaan cabangnya, pemilik menyembunyikan menu, semuanya tercatat di log', async ({ page, browser }) => {
  await masukSebagaiKasir(page, toko);
  await page.getByRole('tab', { name: 'Makanan' }).click();

  await page.getByRole('button', { name: 'Tandai habis' }).click();
  await menuKasir(page).getByRole('button', { name: /Croissant/ }).click();
  await expect(menuKasir(page).getByRole('button', { name: /Croissant/ })).toContainText('Habis');
  await expect(keranjang(page).getByRole('listitem')).toHaveCount(0);
  await page.getByRole('button', { name: 'Selesai menandai' }).click();
  await expect(menuKasir(page).getByRole('button', { name: /Croissant/ })).toBeDisabled();
  const { data: tersedia } = await admin.from('ketersediaan_menu').select('habis, menu!inner(nama)').eq('toko_id', toko.tokoId).eq('menu.nama', 'Croissant').single();
  expect(tersedia?.habis).toBe(true);

  // Tersedia lagi.
  await page.getByRole('button', { name: 'Tandai habis' }).click();
  await menuKasir(page).getByRole('button', { name: /Croissant/ }).click();
  await page.getByRole('button', { name: 'Selesai menandai' }).click();
  await expect(menuKasir(page).getByRole('button', { name: /Croissant/ })).toBeEnabled();

  // Pemilik: ketersediaan diatur di tabnya sendiri, tidak lagi di lembar menu.
  await bukaMenu(page);
  await page.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Makanan' }).click();
  await page.getByRole('list', { name: 'Daftar menu' }).getByRole('button', { name: /Cheesecake/ }).click();
  await expect(page.getByRole('dialog').getByRole('switch')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toContainText('tab Ketersediaan');
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup' }).click();

  await page.getByRole('tab', { name: 'Ketersediaan' }).click();
  await page.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Makanan' }).click();
  const daftar = page.getByRole('list', { name: 'Ketersediaan menu' });
  const dijual = daftar.getByRole('switch', { name: 'Cheesecake dijual' });
  const habis = daftar.getByRole('switch', { name: 'Cheesecake habis' });
  const diServer = async (nama: string) =>
    (await admin.from('ketersediaan_menu').select('dijual, habis, menu!inner(nama)').eq('toko_id', toko.tokoId).eq('menu.nama', nama).maybeSingle()).data;
  await expect(dijual).toHaveAttribute('aria-checked', 'true');
  // Menyalakan "Habis" otomatis mematikan "Dijual", dan sebaliknya. Tiap ketukan langsung tersimpan.
  await habis.click();
  await expect(habis).toHaveAttribute('aria-checked', 'true');
  await expect(dijual).toHaveAttribute('aria-checked', 'false');
  expect(await diServer('Cheesecake')).toMatchObject({ dijual: true, habis: true });

  // "Habis" tetap tampil di kasir sebagai menu abu-abu, bukan hilang.
  await navigasi(page).getByRole('link', { name: 'Kasir' }).click();
  await page.getByRole('tab', { name: 'Makanan' }).click();
  await expect(menuKasir(page).getByRole('button', { name: /Cheesecake/ })).toBeDisabled();
  await expect(menuKasir(page).getByRole('button', { name: /Cheesecake/ })).toContainText('Habis');

  await bukaMenu(page);
  await page.getByRole('tab', { name: 'Ketersediaan' }).click();
  await page.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Makanan' }).click();
  await dijual.click();
  await expect(dijual).toHaveAttribute('aria-checked', 'true');
  await expect(habis).toHaveAttribute('aria-checked', 'false');
  // Keduanya mati: tidak dijual di cabang ini.
  await dijual.click();
  await expect(dijual).toHaveAttribute('aria-checked', 'false');
  await expect(habis).toHaveAttribute('aria-checked', 'false');
  expect(await diServer('Cheesecake')).toMatchObject({ dijual: false, habis: false });
  await page.screenshot({ path: 'test-results/tangkapan/menu-ketersediaan.png' });

  // Kasir hanya mengatur cabangnya sendiri: tidak ada pilihan cabang lain atau "Semua cabang".
  await expect(page.getByText('Cabang Cabang Utama')).toBeVisible();
  await expect(page.getByLabel('Cabang', { exact: true })).toBeHidden();

  // Pemilik, dari ponselnya: Croissant disembunyikan dari kasir di semua cabang.
  const ponsel = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta', hasTouch: true });
  const hp = await ponsel.newPage();
  await hp.goto('http://localhost:5180/');
  await hp.getByRole('tab', { name: 'Pemilik toko' }).click();
  await hp.getByLabel('Email').fill(toko.email);
  await hp.getByLabel('Kata sandi').fill(toko.kataSandi);
  await hp.getByRole('button', { name: 'Masuk' }).click();
  await navigasi(hp).getByRole('link', { name: 'Menu' }).click();
  await hp.getByRole('tab', { name: 'Ketersediaan' }).click();
  await hp.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Makanan' }).click();
  await hp.getByLabel('Cabang', { exact: true }).selectOption({ label: 'Semua cabang' });
  const tampil = hp.getByRole('list', { name: 'Ketersediaan menu' }).getByRole('switch', { name: 'Croissant tampil di kasir' });
  await tampil.click();
  await expect(tampil).toHaveAttribute('aria-checked', 'false');

  // Log: pemilik melihat siapa melakukan apa, kasir maupun dirinya sendiri.
  await navigasi(hp).getByRole('link', { name: 'Log' }).click();
  const log = hp.getByRole('list', { name: 'Log aktivitas' });
  await expect(log.getByRole('listitem').filter({ hasText: 'Menyembunyikan menu Croissant dari kasir' })).toContainText('Bu Rina (pemilik)');
  await expect(log.getByRole('listitem').filter({ hasText: 'Berhenti menjual Cheesecake di Cabang Utama' }).first()).toContainText('Sari (kasir, Cabang Utama)');
  await expect(log.getByRole('listitem').filter({ hasText: 'Menandai Cheesecake habis di Cabang Utama' })).toContainText('Sari');
  // Tanda habis dari layar Kasir ikut tercatat.
  await expect(log.getByRole('listitem').filter({ hasText: 'Menandai Croissant habis di Cabang Utama' })).toContainText('Sari');
  expect(await hp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await hp.screenshot({ path: 'test-results/tangkapan/log.png' });
  await hp.getByLabel('Jenis').selectOption({ label: 'Unduhan' });
  await expect(hp.getByText('Tidak ada catatan pada rentang dan saringan ini.')).toBeVisible();
  await ponsel.close();

  // Di tablet, Log terkunci PIN pemilik, dan Croissant yang disembunyikan pemilik tidak bisa dinyalakan kasir.
  await navigasi(page).getByRole('link', { name: 'Log' }).click();
  await expect(page.getByRole('heading', { name: 'Khusus pemilik toko' })).toBeVisible();
  await bukaMenu(page);
  await page.getByRole('tab', { name: 'Ketersediaan' }).click();
  await page.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Makanan' }).click();
  await expect(daftar.getByRole('switch', { name: 'Croissant dijual' })).toBeDisabled();

  // Daftar menu tetap menampilkan keduanya, dengan tanda supaya pemilik tidak bingung.
  await page.getByRole('tab', { name: 'Daftar menu' }).click();
  await page.getByRole('group', { name: 'Kategori' }).getByRole('button', { name: 'Makanan' }).click();
  await expect(page.getByRole('list', { name: 'Daftar menu' }).getByRole('button', { name: /Croissant/ })).toContainText('Belum dijual');
  await expect(page.getByRole('list', { name: 'Daftar menu' }).getByRole('button', { name: /Cheesecake/ })).toContainText('Belum dijual');
  await page.screenshot({ path: 'test-results/tangkapan/menu-belum-dijual.png' });

  await navigasi(page).getByRole('link', { name: 'Kasir' }).click();
  await expect(menuKasir(page).getByRole('button', { name: /Espresso/ })).toBeVisible();
  // Kategori Makanan tidak lagi punya menu yang dijual di cabang ini, jadi tidak tampil.
  await expect(page.getByRole('tab', { name: 'Makanan' })).toHaveCount(0);
});

test('ringkasan: angkanya cocok dengan riwayat dan server, pesanan batal dikeluarkan, CSV dapat diunduh', async ({ page }) => {
  await masukSebagaiKasir(page, toko);
  // Satu pesanan tunai, satu QRIS, satu GoFood, dan satu yang dibatalkan.
  await menuKasir(page).getByRole('button', { name: /Americano/ }).click();
  await page.getByRole('dialog', { name: 'Americano' }).getByRole('button', { name: 'Regular' }).click();
  await page.getByRole('dialog', { name: 'Americano' }).getByRole('button', { name: /^Tambah ·/ }).click();
  await bayarTunaiPas(page);

  await menuKasir(page).getByRole('button', { name: /Espresso/ }).click();
  await keranjang(page).getByRole('button', { name: 'Bayar' }).click();
  await page.getByRole('dialog', { name: 'Pembayaran' }).getByRole('button', { name: 'QRIS' }).click();
  await page.getByRole('dialog', { name: 'Pembayaran' }).getByRole('button', { name: 'Pembayaran berhasil' }).click();
  await page.getByRole('button', { name: 'Pesanan berikutnya' }).click();

  await keranjang(page).getByRole('button', { name: 'GoFood' }).click();
  await menuKasir(page).getByRole('button', { name: /Espresso/ }).click();
  await keranjang(page).getByRole('button', { name: 'Bayar' }).click();
  await page.getByRole('dialog', { name: 'Pembayaran' }).getByRole('button', { name: 'Catat pesanan' }).click();
  await page.getByRole('button', { name: 'Pesanan berikutnya' }).click();

  await menuKasir(page).getByRole('button', { name: /Espresso/ }).click();
  const nomorBatal = await bayarTunaiPas(page);
  const { data: dibatalkan } = await admin.from('pesanan').select('id').eq('toko_id', toko.tokoId).eq('nomor', angkaNomor(nomorBatal)).single();
  await admin.from('pesanan').update({ status: 'dibatalkan', dibatalkan_pada: new Date().toISOString(), alasan_batal: 'Uji batal' }).eq('id', dibatalkan!.id);

  // Angka acuan dihitung langsung dari server.
  const { data: semua } = await admin.from('pesanan').select('total, status, jenis_saluran').eq('toko_id', toko.tokoId);
  const sah = semua!.filter((p) => p.status !== 'dibatalkan');
  const total = sah.reduce((j, p) => j + p.total, 0);
  const antar = sah.filter((p) => p.jenis_saluran === 'pesan_antar').reduce((j, p) => j + p.total, 0);
  const rp = (nilai: number) => `Rp ${nilai.toLocaleString('id-ID')}`;

  await navigasi(page).getByRole('link', { name: 'Riwayat' }).click();
  await expect(page.getByTestId('ringkas-riwayat')).toContainText(`${sah.length} pesanan · ${rp(total)}`);

  await bukaBagianPemilik(page, 'Ringkasan');
  const angka = page.getByTestId('angka-ringkasan');
  await expect(angka).toContainText(`Total penjualan${rp(total)}`);
  await expect(angka).toContainText(`Jumlah pesanan${sah.length}`);
  await expect(angka).toContainText(`Diterima di kasir${rp(total - antar)}`);
  await expect(angka).toContainText(`Lewat pesan-antar${rp(antar)}`);
  await expect(page.getByRole('region', { name: 'Per saluran' })).toContainText('GoFood');
  await expect(page.getByRole('region', { name: 'Per cara bayar' })).toContainText('QRIS');
  await expect(page.getByRole('region', { name: 'Per cara bayar' })).not.toContainText('GoFood');
  await expect(page.getByRole('region', { name: 'Menu terlaris' }).getByRole('row').nth(1)).toContainText('Espresso');
  await expect(page.getByRole('region', { name: 'Pesanan dibatalkan' })).toContainText('Uji batal');
  await page.screenshot({ path: 'test-results/tangkapan/ringkasan.png' });

  const [unduhan] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Unduh CSV' }).click()]);
  expect(unduhan.suggestedFilename()).toMatch(/^penjualan_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/);
  const isi = await readFile((await unduhan.path())!, 'utf8');
  const baris = isi.trim().split('\r\n');
  expect(baris[0]).toContain('Hari usaha;Cabang;Nomor');
  const { count: jumlahBaris } = await admin.from('baris_pesanan').select('*', { count: 'exact', head: true }).eq('toko_id', toko.tokoId);
  expect(baris).toHaveLength(1 + jumlahBaris!);
  expect(isi).toContain(';Dibatalkan;');
  expect(isi).toContain(';Uji batal');
  // Unduhan tercatat di log atas nama pemilik yang membuka Ringkasan.
  expect(await logServer()).toContainEqual(expect.objectContaining({ nama_pengguna: 'Bu Rina', peran: 'pemilik_toko', jenis: 'unduhan', aksi: 'unduh', nama: 'Semua cabang' }));

  // Rentang tanggal lain: kosong, dan rentang terbalik ditolak.
  await page.getByLabel('Dari').fill('2026-01-01');
  await page.getByLabel('Sampai').fill('2026-01-02');
  await expect(angka).toContainText('Jumlah pesanan0');
  await expect(page.getByRole('button', { name: 'Unduh CSV' })).toBeDisabled();
  await page.getByLabel('Dari').fill('2026-02-01');
  await expect(page.getByRole('alert')).toContainText('Tanggal "sampai" harus sama atau setelah');
});

test('pengaturan: toko, pajak, cabang, saluran, cara bayar, kasir dan PIN, semuanya berlaku di tablet', async ({ page, browser }) => {
  await masukPemilik(page);
  await navigasi(page).getByRole('link', { name: 'Pengaturan' }).click();

  // Toko: nama, warna, pajak.
  const bagianToko = page.getByRole('region', { name: 'Toko', exact: true });
  await bagianToko.getByLabel('Nama toko').fill('Kopi Senja');
  await bagianToko.getByLabel('Kode warna utama').fill('#8a1c1c');
  await bagianToko.getByLabel('Pajak (%)').fill('abc');
  await expect(bagianToko.getByRole('button', { name: 'Simpan pengaturan toko' })).toBeDisabled();
  await bagianToko.getByLabel('Pajak (%)').fill('10');
  await bagianToko.getByLabel('Teks kaki struk').fill('Sampai jumpa lagi');
  await bagianToko.getByRole('button', { name: 'Simpan pengaturan toko' }).click();
  await expect(bagianToko.getByRole('status')).toHaveText('Tersimpan.');
  await expect(page.getByRole('banner')).toContainText('Kopi Senja');
  // Bilah atas berupa kaca; warna utama toko tampil di tab layar yang sedang dibuka.
  await expect(page.getByRole('banner').getByRole('link', { name: 'Pengaturan' })).toHaveCSS('background-color', 'rgb(138, 28, 28)');

  // Cabang baru.
  await page.getByRole('button', { name: 'Tambah cabang' }).click();
  const cabang = page.getByRole('dialog', { name: 'Cabang baru' });
  await cabang.getByLabel('Nama cabang', { exact: true }).fill('Cabang Denpasar');
  await cabang.getByLabel('Zona waktu').selectOption('WITA');
  await cabang.getByRole('button', { name: 'Simpan cabang' }).click();
  await expect(page.getByRole('list', { name: 'Daftar cabang' })).toContainText('Cabang Denpasar');
  // Awalan nomor pesanan diisi otomatis dari nama cabang, dan dapat diganti pemilik toko.
  const barisDenpasar = page.getByRole('list', { name: 'Daftar cabang' }).getByRole('button', { name: /Cabang Denpasar/ });
  await expect(barisDenpasar).toContainText('D-001');
  await barisDenpasar.click();
  const ubahCabang = page.getByRole('dialog', { name: 'Ubah Cabang Denpasar' });
  await expect(ubahCabang.getByLabel('Awalan nomor pesanan')).toHaveValue('D');
  // Awalan yang sudah dipakai cabang lain ditolak.
  await ubahCabang.getByLabel('Awalan nomor pesanan').fill('u');
  await expect(ubahCabang.getByLabel('Awalan nomor pesanan')).toHaveValue('U');
  await ubahCabang.getByRole('button', { name: 'Simpan cabang' }).click();
  await expect(ubahCabang.getByRole('alert')).toHaveText('Awalan itu sudah dipakai cabang lain di toko ini. Pilih awalan yang berbeda.');
  // Kolomnya dibatasi tiga karakter; huruf kecil dijadikan huruf besar.
  await ubahCabang.getByLabel('Awalan nomor pesanan').fill('dps');
  await expect(ubahCabang.getByLabel('Awalan nomor pesanan')).toHaveValue('DPS');
  await ubahCabang.getByRole('button', { name: 'Simpan cabang' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Daftar cabang' }).getByRole('button', { name: /Cabang Denpasar/ })).toContainText('DPS-001');

  // Saluran dan cara bayar baru; yang tetap tidak dapat dimatikan.
  await page.getByRole('button', { name: 'Tambah layanan pesan-antar' }).click();
  await page.getByRole('dialog').getByLabel('Nama').fill('Maxim Food');
  await page.getByRole('dialog').getByRole('button', { name: 'Simpan' }).click();
  await page.getByRole('list', { name: 'Daftar saluran penjualan' }).getByRole('button', { name: /Langsung/ }).click();
  await expect(page.getByRole('dialog').getByRole('switch')).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup' }).click();
  await page.getByRole('list', { name: 'Daftar saluran penjualan' }).getByRole('button', { name: /ShopeeFood/ }).click();
  await page.getByRole('dialog').getByRole('switch', { name: 'Aktif' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Simpan' }).click();

  await page.getByRole('button', { name: 'Tambah cara bayar' }).click();
  await page.getByRole('dialog').getByLabel('Nama').fill('Transfer');
  await page.getByRole('dialog').getByRole('button', { name: 'Simpan' }).click();
  await expect(page.getByRole('list', { name: 'Daftar cara bayar' })).toContainText('Transfer');

  // Kasir baru dengan PIN; PIN yang salah bentuk ditolak.
  await page.getByRole('button', { name: 'Tambah kasir' }).click();
  const kasir = page.getByRole('dialog', { name: 'Kasir baru' });
  await kasir.getByLabel('Nama kasir').fill('Budi');
  await kasir.getByLabel('Cabang').selectOption({ label: 'Cabang Utama' });
  await kasir.getByLabel(/^PIN/).fill('12');
  await expect(kasir.getByRole('button', { name: 'Simpan' })).toBeDisabled();
  await kasir.getByLabel(/^PIN/).fill('2468');
  await kasir.getByRole('button', { name: 'Simpan' }).click();
  await expect(page.getByRole('list', { name: 'Daftar pengguna' })).toContainText('BudiKasir · Cabang Utama');

  // Sari: PIN diganti. PIN tersimpan teracak.
  await page.getByRole('list', { name: 'Daftar pengguna' }).getByRole('button', { name: /Sari/ }).click();
  await page.getByRole('dialog').getByLabel(/^PIN baru/).fill('9090');
  await page.getByRole('dialog').getByRole('button', { name: 'Simpan' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const { data: rahasia } = await admin.from('rahasia_pengguna').select('pin_hash').eq('pengguna_id', toko.kasirId).single();
  expect(rahasia?.pin_hash).not.toContain('9090');

  // Tablet baru untuk cabang baru.
  await page.getByRole('button', { name: 'Tambah tablet' }).click();
  await page.getByRole('dialog', { name: 'Tablet baru' }).getByLabel('Nama tablet').fill('Tablet Denpasar');
  await page.getByRole('dialog', { name: 'Tablet baru' }).getByLabel('Cabang').selectOption({ label: 'Cabang Denpasar' });
  await page.getByRole('dialog', { name: 'Tablet baru' }).getByRole('button', { name: 'Simpan tablet' }).click();
  await expect(page.getByRole('list', { name: 'Daftar tablet' })).toContainText('Tablet DenpasarCabang Denpasar · Belum terdaftar');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/tangkapan/pengaturan.png', fullPage: true });

  // Di tablet cabang: semua perubahan berlaku.
  const konteks = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
  const tablet = await konteks.newPage();
  const ref = new URL(process.env.VITE_SUPABASE_URL!).hostname.split('.')[0];
  await tablet.addInitScript(([kunci, nilai]) => window.localStorage.setItem(kunci!, nilai!), [`sb-${ref}-auth-token`, JSON.stringify(toko.sesiTablet)]);
  await tablet.goto('http://localhost:5180/');
  await expect(tablet.getByRole('banner')).toContainText('Kopi Senja');
  await expect.poll(() => tablet.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--warna-utama').trim())).toBe('#8a1c1c');
  await expect(tablet.getByRole('button', { name: /Budi/ })).toBeVisible();

  // PIN lama Sari ditolak, PIN baru diterima.
  await tablet.getByRole('button', { name: /Sari/ }).click();
  await ketikPin(tablet, '1357');
  await expect(tablet.getByRole('alert')).toContainText('PIN salah');
  await ketikPin(tablet, '9090');
  await expect(tablet).toHaveURL(/\/kasir$/);

  await expect(keranjang(tablet).getByRole('button', { name: 'Maxim Food' })).toBeVisible();
  await expect(keranjang(tablet).getByRole('button', { name: 'ShopeeFood' })).toHaveCount(0);
  // Harga Espresso dibaca dari server karena uji lain dapat mengubahnya.
  const { data: espresso } = await admin.from('menu').select('harga_dasar').eq('toko_id', toko.tokoId).eq('nama', 'Espresso').single();
  const harga = espresso!.harga_dasar as number;
  const pajak = Math.round(harga * 0.1);
  const ribuan = (nilai: number) => nilai.toLocaleString('id-ID');
  await menuKasir(tablet).getByRole('button', { name: /Espresso/ }).click();
  await expect(keranjang(tablet)).toContainText(`Pajak${ribuan(pajak)}`);
  await expect(tablet.getByTestId('total-keranjang')).toHaveText(`Rp ${ribuan(harga + pajak)}`);
  await keranjang(tablet).getByRole('button', { name: 'Bayar' }).click();
  const bayar = tablet.getByRole('dialog', { name: 'Pembayaran' });
  await expect(bayar.getByRole('button', { name: 'Transfer' })).toBeVisible();
  await bayar.getByRole('button', { name: 'Transfer' }).click();
  await bayar.getByRole('button', { name: 'Pembayaran berhasil' }).click();
  await expect(tablet.getByRole('article', { name: 'Struk' })).toContainText('Sampai jumpa lagi');
  await expect(tablet.getByRole('article', { name: 'Struk' })).toContainText(`Transfer${ribuan(harga + pajak)}`);

  // Kasir dinonaktifkan pemilik: hilang dari layar PIN setelah tablet dimuat ulang.
  await page.getByRole('list', { name: 'Daftar pengguna' }).getByRole('button', { name: /Budi/ }).click();
  await page.getByRole('dialog').getByRole('switch', { name: 'Kasir aktif' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Simpan' }).click();
  await expect(page.getByRole('list', { name: 'Daftar pengguna' })).toContainText('Tidak aktif');
  await tablet.reload();
  await expect(tablet.getByRole('button', { name: /Sari/ })).toBeVisible();
  await expect(tablet.getByRole('button', { name: /Budi/ })).toHaveCount(0);
  await konteks.close();
});

test('akun: pemilik mengganti kata sandinya; kata sandi lama ditolak dan yang baru diterima', async ({ page }) => {
  const sandiBaru = `Baru-${Date.now()}-kopi`;
  await masukPemilik(page);
  await navigasi(page).getByRole('link', { name: 'Pengaturan' }).click();
  const akun = page.getByRole('region', { name: 'Akun', exact: true });
  const tombol = akun.getByRole('button', { name: 'Ganti kata sandi' });
  await expect(tombol).toBeDisabled();

  await akun.getByLabel(/^Kata sandi baru/).fill('pendek');
  await expect(akun.getByRole('alert')).toHaveText('Kata sandi minimal 8 karakter.');
  await akun.getByLabel(/^Kata sandi baru/).fill(sandiBaru);
  await akun.getByLabel('Ulangi kata sandi baru').fill(`${sandiBaru}x`);
  await expect(akun.getByRole('alert')).toHaveText('Kedua kata sandi belum sama.');
  await expect(tombol).toBeDisabled();
  await akun.getByLabel('Ulangi kata sandi baru').fill(sandiBaru);
  await tombol.click();
  await expect(akun.getByRole('status')).toContainText('Kata sandi diganti.');
  await expect(akun.getByLabel(/^Kata sandi baru/)).toHaveValue('');

  await page.getByRole('button', { name: 'Keluar' }).click();
  await page.getByRole('tab', { name: 'Pemilik toko' }).click();
  await page.getByLabel('Email').fill(toko.email);
  await page.getByLabel('Kata sandi').fill(toko.kataSandi);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('alert')).toHaveText('Email atau kata sandi salah.');
  await page.getByLabel('Kata sandi').fill(sandiBaru);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('banner')).toContainText('Bu Rina');
});

test('akun: bagian ganti kata sandi tidak tampil di tablet cabang walau PIN pemilik dimasukkan', async ({ page }) => {
  // Uji lain dapat mengganti PIN kasir atau menonaktifkannya; kembalikan dulu supaya uji ini berdiri sendiri.
  await admin.from('pengguna').update({ aktif: true }).eq('id', toko.kasirId);
  const pin = await admin.rpc('atur_pin', { p_pengguna_id: toko.kasirId, p_pin: PIN_KASIR });
  expect(pin.error).toBeNull();
  await masukSebagaiKasir(page, toko);
  await bukaBagianPemilik(page, 'Pengaturan');
  await expect(page.getByRole('region', { name: 'Toko', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Akun', exact: true })).toHaveCount(0);
});
