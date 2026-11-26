import { expect, test, type Page } from '@playwright/test';
import {
  admin, buatTabletKedua, buatTokoE2e, hapusTokoE2e, ketikPin, masukSebagaiKasir, PIN_KASIR, PIN_PEMILIK, type TokoE2e, AWALAN_CABANG, angkaNomor,
} from './bantuan';

let toko: TokoE2e;
let tabletKedua: { sesi: unknown; akunId: string };

test.beforeAll(async () => {
  toko = await buatTokoE2e();
  tabletKedua = await buatTabletKedua(toko);
});
test.afterAll(async () => {
  await hapusTokoE2e(toko);
  if (tabletKedua) await admin.auth.admin.deleteUser(tabletKedua.akunId);
});

const navigasi = (page: Page) => page.getByRole('navigation', { name: 'Layar' });
const kolom = (page: Page, nama: string) => page.getByRole('region', { name: nama });

/** Memesan satu Espresso tunai dengan uang pas dan mengembalikan nomor pesanannya ("001"). */
async function pesanEspresso(page: Page): Promise<string> {
  await navigasi(page).getByRole('link', { name: 'Kasir' }).click();
  await page.getByRole('region', { name: 'Menu' }).getByRole('button', { name: /Espresso/ }).click();
  await page.getByRole('region', { name: 'Pesanan baru' }).getByRole('button', { name: 'Bayar' }).click();
  const bayar = page.getByRole('dialog', { name: 'Pembayaran' });
  await bayar.getByRole('button', { name: 'Tunai' }).click();
  await bayar.getByRole('button', { name: 'Uang pas' }).click();
  await bayar.getByRole('button', { name: 'Terima pembayaran' }).click();
  const nomor = (await page.getByTestId('nomor-pesanan').textContent())!;
  await page.getByRole('button', { name: 'Pesanan berikutnya' }).click();
  return nomor;
}

async function statusDiServer(nomor: string): Promise<string> {
  const { data } = await admin.from('pesanan').select('status').eq('toko_id', toko.tokoId).eq('nomor', angkaNomor(nomor)).single();
  return data!.status;
}

test('pesanan yang dibayar di satu tablet muncul di tablet lain tanpa dimuat ulang, lalu jadi, diambil, dan diurungkan', async ({ page, browser }) => {
  // Tablet barista: browser terpisah dengan akun tablet kedua, terbuka di layar Pesanan.
  const konteks = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
  const barista = await konteks.newPage();
  const ref = new URL(process.env.VITE_SUPABASE_URL!).hostname.split('.')[0];
  await barista.addInitScript(([kunci, nilai]) => window.localStorage.setItem(kunci!, nilai!), [`sb-${ref}-auth-token`, JSON.stringify(tabletKedua.sesi)]);
  await barista.goto('http://localhost:5180/');
  await barista.getByRole('button', { name: /Sari/ }).click();
  await ketikPin(barista, PIN_KASIR);
  await navigasi(barista).getByRole('link', { name: 'Pesanan' }).click();
  await expect(kolom(barista, 'Sedang dibuat')).toContainText('Tidak ada pesanan yang sedang dibuat.');
  // Beri waktu sambungan pembaruan seketika terpasang.
  await barista.waitForTimeout(1500);

  await masukSebagaiKasir(page, toko);
  const mulai = Date.now();
  const nomor = await pesanEspresso(page);

  const kartu = kolom(barista, 'Sedang dibuat').getByRole('listitem', { name: `Pesanan ${nomor}` });
  await expect(kartu).toBeVisible({ timeout: 4000 });
  const jeda = Date.now() - mulai;
  console.log(`Pesanan ${nomor} muncul di tablet kedua ${jeda} ms setelah kasir mulai memesan`);
  await expect(kartu).toContainText('1x Espresso');
  await barista.screenshot({ path: 'test-results/tangkapan/pesanan-dua-kolom.png' });

  // Barista menandai jadi: kartu pindah kolom di kedua tablet.
  await navigasi(page).getByRole('link', { name: 'Pesanan' }).click();
  await expect(kolom(page, 'Sedang dibuat').getByRole('listitem', { name: `Pesanan ${nomor}` })).toBeVisible();
  await kartu.getByRole('button', { name: 'Jadi' }).click();
  await expect(kolom(barista, 'Siap diambil').getByRole('listitem', { name: `Pesanan ${nomor}` })).toBeVisible();
  await expect(kolom(page, 'Siap diambil').getByRole('listitem', { name: `Pesanan ${nomor}` })).toBeVisible({ timeout: 4000 });
  expect(await statusDiServer(nomor)).toBe('siap_diambil');

  // Urungkan: kembali ke sedang dibuat.
  await barista.getByRole('status').getByRole('button', { name: 'Urungkan' }).click();
  await expect(kolom(barista, 'Sedang dibuat').getByRole('listitem', { name: `Pesanan ${nomor}` })).toBeVisible();
  expect(await statusDiServer(nomor)).toBe('sedang_dibuat');
  await expect(barista.getByRole('status')).toHaveCount(0);

  // Jadi lalu diambil dari tablet kasir: hilang dari kedua layar.
  await kolom(page, 'Sedang dibuat').getByRole('listitem', { name: `Pesanan ${nomor}` }).getByRole('button', { name: 'Jadi' }).click();
  await kolom(page, 'Siap diambil').getByRole('listitem', { name: `Pesanan ${nomor}` }).getByRole('button', { name: 'Sudah diambil' }).click();
  await expect(page.getByRole('listitem', { name: `Pesanan ${nomor}` })).toHaveCount(0);
  await expect(barista.getByRole('listitem', { name: `Pesanan ${nomor}` })).toHaveCount(0, { timeout: 4000 });
  expect(await statusDiServer(nomor)).toBe('sudah_diambil');

  await konteks.close();
});

test('riwayat: cari nomor, lihat struk, ubah status, dan pembatalan hanya dengan PIN pemilik serta alasan', async ({ page }) => {
  await masukSebagaiKasir(page, toko);
  const pertama = await pesanEspresso(page);
  const kedua = await pesanEspresso(page);

  await navigasi(page).getByRole('link', { name: 'Riwayat' }).click();
  const daftar = page.getByRole('list', { name: 'Daftar pesanan' });
  await expect(daftar.getByRole('button', { name: new RegExp(`^${kedua}`) })).toBeVisible();
  const ringkas = page.getByTestId('ringkas-riwayat');
  const sebelum = (await ringkas.textContent())!;
  const jumlahSebelum = Number(/^(\d+) pesanan/.exec(sebelum)![1]);

  expect(pertama).toMatch(new RegExp(`^${AWALAN_CABANG}-\\d{3}$`));
  await page.getByLabel('Cari nomor').fill(String(angkaNomor(pertama)));
  await expect(daftar.getByRole('button')).toHaveCount(1);
  await page.getByLabel('Cari nomor').fill('999');
  await expect(page.getByText('Tidak ada pesanan dengan nomor itu.')).toBeVisible();
  await page.getByLabel('Cari nomor').fill('');

  // Kasir membuka rincian dan mengubah status dari sini.
  await daftar.getByRole('button', { name: new RegExp(`^${pertama}`) }).click();
  const rincian = page.getByRole('dialog', { name: `Pesanan ${pertama}` });
  await expect(rincian.getByRole('article', { name: 'Struk' })).toContainText('1x Espresso');
  await rincian.getByRole('button', { name: 'Sudah diambil' }).click();
  await expect(rincian.getByRole('button', { name: 'Sudah diambil' })).toHaveAttribute('aria-pressed', 'true');
  expect(await statusDiServer(pertama)).toBe('sudah_diambil');
  await rincian.getByRole('button', { name: 'Sedang dibuat' }).click();
  await expect(rincian.getByRole('button', { name: 'Sedang dibuat' })).toHaveAttribute('aria-pressed', 'true');
  expect(await statusDiServer(pertama)).toBe('sedang_dibuat');

  // Pembatalan: PIN kasir ditolak, PIN pemilik diterima, alasan wajib.
  await rincian.getByRole('button', { name: 'Batalkan pesanan' }).click();
  await expect(rincian.getByRole('heading', { name: 'Pembatalan hanya oleh pemilik toko' })).toBeVisible();
  await ketikPin(page, PIN_KASIR);
  await expect(rincian.getByRole('alert').filter({ hasText: 'PIN salah' })).toBeVisible();
  expect(await statusDiServer(pertama)).toBe('sedang_dibuat');
  await ketikPin(page, PIN_PEMILIK);
  const tombolBatal = rincian.getByRole('button', { name: 'Ya, batalkan pesanan ini' });
  await expect(tombolBatal).toBeDisabled();
  await rincian.getByLabel('Alasan pembatalan').fill('Pelanggan salah pesan');
  await page.screenshot({ path: 'test-results/tangkapan/riwayat-batal.png' });
  await tombolBatal.click();

  await expect(rincian.getByText('Dibatalkan', { exact: true })).toBeVisible();
  await expect(rincian).toContainText('Alasan: Pelanggan salah pesan');
  await expect(rincian.getByRole('article', { name: 'Struk' })).toContainText('DIBATALKAN');
  await expect(rincian.getByRole('button', { name: 'Batalkan pesanan' })).toHaveCount(0);
  await expect(rincian.getByText('Ubah status')).toHaveCount(0);
  const { data: tersimpan } = await admin.from('pesanan').select('status, alasan_batal, total').eq('toko_id', toko.tokoId).eq('nomor', angkaNomor(pertama)).single();
  expect(tersimpan).toMatchObject({ status: 'dibatalkan', alasan_batal: 'Pelanggan salah pesan', total: 18_000 });

  await rincian.getByRole('button', { name: 'Tutup' }).click();
  await expect(ringkas).toContainText(`${jumlahSebelum - 1} pesanan`);
  await expect(ringkas).toContainText('1 dibatalkan');
  await page.screenshot({ path: 'test-results/tangkapan/riwayat-daftar.png' });

  // Pesanan batal tidak muncul di layar Pesanan, dan wewenang pemilik sudah terkunci lagi.
  await navigasi(page).getByRole('link', { name: 'Pesanan' }).click();
  await expect(page.getByRole('listitem', { name: `Pesanan ${pertama}` })).toHaveCount(0);
  await expect(page.getByRole('listitem', { name: `Pesanan ${kedua}` })).toBeVisible();
  await navigasi(page).getByRole('link', { name: 'Ringkasan' }).click();
  await expect(page.getByRole('heading', { name: 'Khusus pemilik toko' })).toBeVisible();
});

test('pemilik toko dari ponsel: memilih cabang dan tanggal, lalu membatalkan tanpa PIN', async ({ page }) => {
  await masukSebagaiKasir(page, toko);
  const nomor = await pesanEspresso(page);

  const ponsel = await page.context().browser()!.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta', hasTouch: true });
  const hp = await ponsel.newPage();
  await hp.goto('http://localhost:5180/');
  await hp.getByRole('tab', { name: 'Pemilik toko' }).click();
  await hp.getByLabel('Email').fill(toko.email);
  await hp.getByLabel('Kata sandi').fill(toko.kataSandi);
  await hp.getByRole('button', { name: 'Masuk' }).click();
  await navigasi(hp).getByRole('link', { name: 'Riwayat' }).click();

  await expect(hp.getByLabel('Cabang')).toHaveValue(toko.cabang[0].id);
  const daftar = hp.getByRole('list', { name: 'Daftar pesanan' });
  await expect(daftar.getByRole('button', { name: new RegExp(`^${nomor}`) })).toBeVisible();
  // Tidak ada yang melebar keluar layar ponsel.
  expect(await hp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await hp.screenshot({ path: 'test-results/tangkapan/riwayat-ponsel.png' });

  // Tanggal lain: kosong. Kembali ke hari ini: ada lagi.
  const hariIni = await hp.getByLabel('Tanggal').inputValue();
  await hp.getByLabel('Tanggal').fill('2026-01-01');
  await expect(hp.getByText('Belum ada pesanan pada hari ini.')).toBeVisible();
  await hp.getByLabel('Tanggal').fill(hariIni);

  await daftar.getByRole('button', { name: new RegExp(`^${nomor}`) }).click();
  const rincian = hp.getByRole('dialog', { name: `Pesanan ${nomor}` });
  await expect(rincian.getByText('Ubah status')).toHaveCount(0);
  await rincian.getByRole('button', { name: 'Batalkan pesanan' }).click();
  await expect(rincian.getByRole('heading', { name: 'Pembatalan hanya oleh pemilik toko' })).toHaveCount(0);
  await rincian.getByLabel('Alasan pembatalan').fill('Dibatalkan dari ponsel');
  await rincian.getByRole('button', { name: 'Ya, batalkan pesanan ini' }).click();
  await expect(rincian).toContainText('Alasan: Dibatalkan dari ponsel');
  expect(await statusDiServer(nomor)).toBe('dibatalkan');

  // Tablet cabang ikut melihat pembatalannya tanpa dimuat ulang.
  await navigasi(page).getByRole('link', { name: 'Pesanan' }).click();
  await expect(page.getByRole('listitem', { name: `Pesanan ${nomor}` })).toHaveCount(0, { timeout: 4000 });
  await ponsel.close();
});

test('kartu pesanan dalam satu baris sama tinggi dan tombolnya sejajar, walau isinya berbeda', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Pesanan dari uji lain disingkirkan dulu, supaya dua kartu di bawah ini berada di baris yang sama.
  await admin.from('pesanan').update({ status: 'sudah_diambil' }).eq('toko_id', toko.tokoId).neq('status', 'dibatalkan');
  await masukSebagaiKasir(page, toko);
  // Kartu pertama: satu Espresso. Kartu kedua: pesanan GoFood dengan dua barang dan pilihan, jadi isinya lebih tinggi.
  const pendek = await pesanEspresso(page);
  await page.getByRole('region', { name: 'Pesanan baru' }).getByRole('button', { name: 'GoFood' }).click();
  await page.getByRole('region', { name: 'Menu' }).getByRole('button', { name: /Espresso/ }).click();
  await page.getByRole('region', { name: 'Menu' }).getByRole('button', { name: /Latte/ }).click();
  await page.getByRole('dialog', { name: 'Latte' }).getByRole('button', { name: /Large/ }).click();
  await page.getByRole('dialog', { name: 'Latte' }).getByRole('button', { name: /Extra shot/ }).click();
  await page.getByRole('dialog', { name: 'Latte' }).getByRole('button', { name: /^Tambah ·/ }).click();
  await page.getByRole('region', { name: 'Pesanan baru' }).getByRole('button', { name: 'Bayar' }).click();
  await page.getByRole('dialog', { name: 'Pembayaran' }).getByRole('button', { name: 'Catat pesanan' }).click();
  const tinggi = (await page.getByTestId('nomor-pesanan').textContent())!;
  await page.getByRole('button', { name: 'Pesanan berikutnya' }).click();

  await navigasi(page).getByRole('link', { name: 'Pesanan' }).click();
  const kartuPendek = kolom(page, 'Sedang dibuat').getByRole('listitem', { name: `Pesanan ${pendek}` });
  const kartuTinggi = kolom(page, 'Sedang dibuat').getByRole('listitem', { name: `Pesanan ${tinggi}` });
  await expect(kartuTinggi).toContainText('GoFood');
  const [a, b] = [(await kartuPendek.boundingBox())!, (await kartuTinggi.boundingBox())!];
  const [ta, tb] = [(await kartuPendek.getByRole('button', { name: 'Jadi' }).boundingBox())!, (await kartuTinggi.getByRole('button', { name: 'Jadi' }).boundingBox())!];
  // Hanya berlaku bila keduanya memang berada di baris yang sama.
  expect(Math.abs(a.y - b.y)).toBeLessThan(1);
  expect(Math.abs(a.height - b.height)).toBeLessThan(1);
  expect(Math.abs(ta.y - tb.y)).toBeLessThan(1);
  expect(Math.abs(a.y + a.height - (ta.y + ta.height) - (b.y + b.height - (tb.y + tb.height)))).toBeLessThan(1);
  await page.screenshot({ path: 'test-results/tangkapan/pesanan-kartu-sejajar.png', clip: { x: 0, y: 100, width: 760, height: 360 } });

  // Kolom "Siap diambil" memakai kartu yang sama: tombolnya juga sejajar.
  await kartuPendek.getByRole('button', { name: 'Jadi' }).click();
  await kartuTinggi.getByRole('button', { name: 'Jadi' }).click();
  const siapPendek = kolom(page, 'Siap diambil').getByRole('listitem', { name: `Pesanan ${pendek}` });
  const siapTinggi = kolom(page, 'Siap diambil').getByRole('listitem', { name: `Pesanan ${tinggi}` });
  await expect(siapTinggi).toBeVisible();
  const [c, d] = [(await siapPendek.boundingBox())!, (await siapTinggi.boundingBox())!];
  const [tc, td] = [(await siapPendek.getByRole('button', { name: 'Sudah diambil' }).boundingBox())!, (await siapTinggi.getByRole('button', { name: 'Sudah diambil' }).boundingBox())!];
  expect(Math.abs(c.y - d.y)).toBeLessThan(1);
  expect(Math.abs(c.height - d.height)).toBeLessThan(1);
  expect(Math.abs(tc.y - td.y)).toBeLessThan(1);
  await page.screenshot({ path: 'test-results/tangkapan/pesanan-siap-sejajar.png', clip: { x: 720, y: 100, width: 720, height: 360 } });
});

test('baris pesanan yang panjang dipotong dengan elipsis, dan ketukan menampilkan seluruhnya', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await admin.from('pesanan').update({ status: 'sudah_diambil' }).eq('toko_id', toko.tokoId).neq('status', 'dibatalkan');
  await masukSebagaiKasir(page, toko);
  await page.getByRole('region', { name: 'Menu' }).getByRole('button', { name: /Latte/ }).click();
  const pilih = page.getByRole('dialog', { name: 'Latte' });
  await pilih.getByRole('button', { name: /Large/ }).click();
  await pilih.getByRole('button', { name: /Extra shot/ }).click();
  await pilih.getByRole('button', { name: /Sirup vanila/ }).click();
  await pilih.getByLabel('Catatan').fill('gula sedikit saja, es dipisah, dan tolong pakai gelas besar untuk dibawa pulang');
  await pilih.getByRole('button', { name: /^Tambah ·/ }).click();
  await page.getByRole('region', { name: 'Pesanan baru' }).getByRole('button', { name: 'Bayar' }).click();
  const bayar = page.getByRole('dialog', { name: 'Pembayaran' });
  await bayar.getByRole('button', { name: 'Tunai' }).click();
  await bayar.getByRole('button', { name: 'Uang pas' }).click();
  await bayar.getByRole('button', { name: 'Terima pembayaran' }).click();
  const nomor = (await page.getByTestId('nomor-pesanan').textContent())!;
  await page.getByRole('button', { name: 'Pesanan berikutnya' }).click();
  // Kartu kedua di baris yang sama, supaya kartunya selebar setengah kolom.
  await pesanEspresso(page);

  await navigasi(page).getByRole('link', { name: 'Pesanan' }).click();
  const kartu = kolom(page, 'Sedang dibuat').getByRole('listitem', { name: `Pesanan ${nomor}` });
  const barisNama = kartu.locator('p[title]').first();
  const catatan = kartu.getByText(/^Catatan:/);
  const terpotong = (lokasi: typeof barisNama) => lokasi.evaluate((el) => el.scrollWidth > el.clientWidth);
  const satuBaris = async (lokasi: typeof barisNama) => (await lokasi.boundingBox())!.height < 30;

  // Ringkas: masing-masing satu baris, terpotong, dan tidak melebar keluar kartu.
  // Baris nama bisa saja muat di kartu selebar ini; yang pasti ia tidak boleh turun ke baris kedua.
  // Catatannya sengaja dibuat sangat panjang, jadi harus terpotong.
  expect(await satuBaris(barisNama)).toBe(true);
  expect(await satuBaris(catatan)).toBe(true);
  expect(await terpotong(catatan)).toBe(true);
  await expect(barisNama).toHaveCSS('text-overflow', 'ellipsis');
  const kotakKartu = (await kartu.boundingBox())!;
  const kotakBaris = (await barisNama.boundingBox())!;
  expect(kotakBaris.x + kotakBaris.width).toBeLessThanOrEqual(kotakKartu.x + kotakKartu.width);
  await page.screenshot({ path: 'test-results/tangkapan/pesanan-elipsis.png', clip: { x: 0, y: 100, width: 760, height: 320 } });

  // Ketuk isi pesanan: semuanya terbaca.
  await barisNama.click();
  expect(await terpotong(barisNama)).toBe(false);
  expect(await terpotong(catatan)).toBe(false);
  expect(await satuBaris(catatan)).toBe(false);
  await expect(kartu).toContainText('Large, Extra shot, Sirup vanila');
  await expect(kartu).toContainText('untuk dibawa pulang');
  await page.screenshot({ path: 'test-results/tangkapan/pesanan-elipsis-lengkap.png', clip: { x: 0, y: 100, width: 760, height: 380 } });
  // Mengetuk isi pesanan tidak menandai pesanan jadi.
  await expect(kartu.getByRole('button', { name: 'Jadi' })).toBeVisible();
});
