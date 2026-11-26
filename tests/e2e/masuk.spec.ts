import { expect, test, type Page } from '@playwright/test';
import {
  admin, buatTokoE2e, hapusTokoE2e, jadikanTablet, ketikPin, masukSebagaiKasir, PIN_KASIR, PIN_PEMILIK, type TokoE2e,
} from './bantuan';

let toko: TokoE2e;

/** ID akun yang sesinya tersimpan di sebuah halaman browser, atau null bila tidak ada. */
async function akunDiBrowser(halaman: Page): Promise<string | null> {
  return halaman.evaluate(() => {
    const kunci = Object.keys(window.localStorage).find((k) => k.endsWith('-auth-token'));
    if (!kunci) return null;
    try {
      return (JSON.parse(window.localStorage.getItem(kunci)!) as { user?: { id?: string } }).user?.id ?? null;
    } catch {
      return null;
    }
  });
}

test.beforeAll(async () => {
  toko = await buatTokoE2e();
});
test.afterAll(async () => {
  await hapusTokoE2e(toko);
});

test.describe('perangkat yang belum masuk', () => {
  test('kode pendaftaran yang salah ditolak dengan pesan yang jelas', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('tab', { name: 'Tablet cabang' })).toHaveAttribute('aria-selected', 'true');
    await page.getByLabel('Kode pendaftaran').fill('salah12345');
    await expect(page.getByLabel('Kode pendaftaran')).toHaveValue('SALAH12345');
    await page.getByRole('button', { name: 'Daftarkan tablet ini' }).click();
    await expect(page.getByRole('alert')).toHaveText('Kode pendaftaran salah atau sudah kedaluwarsa.');
    await expect(page.getByRole('button', { name: 'Daftarkan tablet ini' })).toBeEnabled();
  });

  test('pemilik toko: kata sandi salah ditolak, kata sandi benar membuka layar pemilik', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('tab', { name: 'Pemilik toko' }).click();
    await page.getByLabel('Email').fill(toko.email);
    await page.getByLabel('Kata sandi').fill('salah-sekali');
    await page.getByRole('button', { name: 'Masuk' }).click();
    await expect(page.getByRole('alert')).toHaveText('Email atau kata sandi salah.');

    await page.getByLabel('Kata sandi').fill(toko.kataSandi);
    await page.getByRole('button', { name: 'Masuk' }).click();
    await expect(page.getByRole('banner')).toContainText(toko.nama);
    await expect(page.getByRole('banner')).toContainText('Bu Rina');

    const navigasi = page.getByRole('navigation', { name: 'Layar' });
    await expect(navigasi.getByRole('link')).toHaveText(['Riwayat', 'Menu', 'Ringkasan', 'Pengaturan', 'Log']);
    await expect(page).toHaveURL(/\/ringkasan$/);

    // Akun pemilik tidak diminta PIN, dan dapat membuat kode pendaftaran tablet.
    await navigasi.getByRole('link', { name: 'Pengaturan' }).click();
    await expect(page.getByText('Belum terdaftar').or(page.getByText('Sudah terdaftar'))).toBeVisible();
    await page.getByRole('button', { name: /Buat kode|Daftarkan ulang/ }).click();
    await expect(page.getByText(/^[0-9A-F]{10}$/)).toBeVisible();
    await page.screenshot({ path: 'test-results/tangkapan/pemilik-pengaturan.png' });

    await page.getByRole('button', { name: 'Keluar' }).click();
    await expect(page.getByRole('tab', { name: 'Tablet cabang' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Tablet cabang' })).toBeVisible();
  });
});

test.describe('tablet cabang', () => {
  test('layar PIN: PIN salah ditolak, PIN benar membuka kasir atas nama kasirnya', async ({ page }) => {
    await jadikanTablet(page, toko);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Siapa yang bertugas?' })).toBeVisible();
    await expect(page.getByRole('banner')).toContainText(toko.nama);
    await expect(page.getByRole('banner')).toContainText('Cabang Utama');
    // Bilah atas berupa kaca; warna utama toko dipasang sebagai variabel dan dipakai tombol serta tab aktif.
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--warna-utama').trim())).toBe('#225577');
    await expect(page.getByRole('button', { name: /Sari/ })).toContainText('Kasir');
    await expect(page.getByRole('button', { name: /Bu Rina/ })).toContainText('Pemilik toko');
    await page.screenshot({ path: 'test-results/tangkapan/pin-pilih-nama.png' });

    await page.getByRole('button', { name: /Sari/ }).click();
    await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeDisabled();
    await ketikPin(page, '0000');
    await expect(page.getByRole('alert')).toHaveText('PIN salah. Sisa 4 percobaan.');
    await page.screenshot({ path: 'test-results/tangkapan/pin-salah.png' });

    await ketikPin(page, PIN_KASIR);
    await expect(page).toHaveURL(/\/kasir$/);
    await expect(page.getByRole('banner')).toContainText('Cabang Utama · Sari');
    await expect(page.getByRole('navigation', { name: 'Layar' }).getByRole('link')).toHaveText([
      'Kasir', 'Pesanan', 'Menu', 'Riwayat', 'Ringkasan', 'Pengaturan', 'Log',
    ]);
  });

  test('bagian pemilik meminta PIN pemilik, dan terkunci lagi begitu ditinggalkan', async ({ page }) => {
    await masukSebagaiKasir(page, toko);
    const navigasi = page.getByRole('navigation', { name: 'Layar' });

    await navigasi.getByRole('link', { name: 'Pengaturan' }).click();
    await expect(page.getByRole('heading', { name: 'Khusus pemilik toko' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tablet' })).toHaveCount(0);
    await page.screenshot({ path: 'test-results/tangkapan/gerbang-pemilik.png' });

    // PIN kasir tidak membuka bagian pemilik.
    await ketikPin(page, PIN_KASIR);
    await expect(page.getByRole('alert')).toContainText('PIN salah');
    await expect(page.getByRole('heading', { name: 'Tablet' })).toHaveCount(0);

    await ketikPin(page, PIN_PEMILIK);
    await expect(page.getByRole('heading', { name: 'Tablet' })).toBeVisible();
    await expect(page.getByText('Sudah terdaftar')).toBeVisible();

    // Berpindah di dalam bagian pemilik tidak meminta PIN lagi.
    await navigasi.getByRole('link', { name: 'Ringkasan' }).click();
    await expect(page.getByRole('heading', { name: 'Ringkasan' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Khusus pemilik toko' })).toHaveCount(0);

    // Menu terbuka untuk kasir tanpa PIN pemilik, tetapi meninggalkan bagian pemilik menguncinya lagi.
    await navigasi.getByRole('link', { name: 'Menu' }).click();
    await expect(page.getByRole('heading', { name: 'Menu', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Khusus pemilik toko' })).toHaveCount(0);
    await navigasi.getByRole('link', { name: 'Ringkasan' }).click();
    await expect(page.getByRole('heading', { name: 'Khusus pemilik toko' })).toBeVisible();
    await page.getByRole('button', { name: 'Kembali ke kasir' }).click();
    await expect(page).toHaveURL(/\/kasir$/);
  });

  test('memuat ulang atau ganti kasir kembali ke layar PIN', async ({ page }) => {
    await masukSebagaiKasir(page, toko);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Siapa yang bertugas?' })).toBeVisible();

    await page.getByRole('button', { name: /Sari/ }).click();
    await ketikPin(page, PIN_KASIR);
    await page.getByRole('button', { name: 'Ganti kasir' }).click();
    await expect(page.getByRole('heading', { name: 'Siapa yang bertugas?' })).toBeVisible();
  });
});

test.describe('pendaftaran tablet dengan kode', () => {
  test('pemilik membuat kode, tablet baru memakainya sekali, lalu langsung menjadi tablet cabang itu', async ({ page, browser }) => {
    // Pemilik menambah tablet dan membuat kodenya.
    await page.goto('/');
    await page.getByRole('tab', { name: 'Pemilik toko' }).click();
    await page.getByLabel('Email').fill(toko.email);
    await page.getByLabel('Kata sandi').fill(toko.kataSandi);
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.getByRole('navigation', { name: 'Layar' }).getByRole('link', { name: 'Pengaturan' }).click();
    await page.getByRole('button', { name: 'Tambah tablet' }).click();
    await page.getByRole('dialog', { name: 'Tablet baru' }).getByLabel('Nama tablet').fill('Tablet Barista');
    await page.getByRole('dialog', { name: 'Tablet baru' }).getByRole('button', { name: 'Simpan tablet' }).click();
    const baris = page.getByRole('list', { name: 'Daftar tablet' }).getByRole('listitem').filter({ hasText: 'Tablet Barista' });
    await expect(baris).toContainText('Belum terdaftar');
    await baris.getByRole('button', { name: 'Buat kode' }).click();
    const kode = (await baris.getByText(/^[0-9A-F]{10}$/).textContent())!;

    // Tablet baru: browser kosong tanpa login apa pun.
    const konteks = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 800 }, locale: 'id-ID', timezoneId: 'Asia/Jakarta' });
    const tablet = await konteks.newPage();
    await tablet.goto('http://localhost:5180/');
    await tablet.getByLabel('Kode pendaftaran').fill('0000000000');
    await tablet.getByRole('button', { name: 'Daftarkan tablet ini' }).click();
    await expect(tablet.getByRole('alert')).toHaveText('Kode pendaftaran salah atau sudah kedaluwarsa.');

    await tablet.getByLabel('Kode pendaftaran').fill(kode.toLowerCase());
    await tablet.getByRole('button', { name: 'Daftarkan tablet ini' }).click();
    await expect(tablet.getByRole('heading', { name: 'Siapa yang bertugas?' })).toBeVisible();
    await expect(tablet.getByRole('banner')).toContainText('Cabang Utama');
    await tablet.screenshot({ path: 'test-results/tangkapan/tablet-terdaftar.png' });

    // Tetap terdaftar setelah dimuat ulang, dan kasir dapat masuk lalu melihat menu.
    await tablet.reload();
    await tablet.getByRole('button', { name: /Sari/ }).click();
    await ketikPin(tablet, PIN_KASIR);
    await expect(tablet.getByRole('region', { name: 'Menu' }).getByRole('button', { name: /Espresso/ })).toBeVisible();

    // Kode yang sama tidak dapat dipakai tablet lain.
    const konteksLain = await browser.newContext({ reducedMotion: 'reduce' });
    const lain = await konteksLain.newPage();
    await lain.goto('http://localhost:5180/');
    await lain.getByLabel('Kode pendaftaran').fill(kode);
    await lain.getByRole('button', { name: 'Daftarkan tablet ini' }).click();
    await expect(lain.getByRole('alert')).toHaveText('Kode pendaftaran salah atau sudah kedaluwarsa.');

    // Pemilik melihat tablet itu sudah terdaftar, lalu mematikannya: tablet kehilangan akses.
    await page.reload();
    const barisBaru = page.getByRole('list', { name: 'Daftar tablet' }).getByRole('listitem').filter({ hasText: 'Tablet Barista' });
    await expect(barisBaru).toContainText('Sudah terdaftar');
    await barisBaru.getByRole('switch', { name: 'Tablet Barista aktif' }).click();
    await expect(barisBaru.getByRole('switch', { name: 'Tablet Barista aktif' })).toHaveAttribute('aria-checked', 'false');
    await tablet.reload();
    await expect(tablet.getByRole('status')).toContainText('Tablet ini sudah tidak aktif.');
    await expect(tablet.getByRole('tab', { name: 'Tablet cabang' })).toBeVisible();
    await expect(tablet.getByRole('heading', { name: 'Siapa yang bertugas?' })).toHaveCount(0);

    // Bersihkan hanya akun perangkat yang dibuat dua browser uji ini. Akun anonim lain di proyek ini
    // adalah tablet sungguhan milik orang lain dan tidak boleh disentuh.
    for (const halaman of [tablet, lain]) {
      const id = await akunDiBrowser(halaman);
      if (id) await admin.auth.admin.deleteUser(id);
    }
    await konteks.close();
    await konteksLain.close();
  });
});

test.describe('sesi perangkat yang sudah tidak berlaku', () => {
  test('perangkat yang akunnya sudah dihapus di server tetap dapat didaftarkan dengan kode baru', async ({ page, browser }) => {
    // Pemilik membuat tablet dan dua kode (kode kedua dibuat setelah yang pertama terpakai).
    const { data: cabang } = await admin.from('cabang').select('id').eq('toko_id', toko.tokoId).single();
    const { data: perangkat } = await admin
      .from('perangkat')
      .insert({ toko_id: toko.tokoId, cabang_id: cabang!.id, nama: 'Tablet Sesi Lama' })
      .select()
      .single();
    await page.goto('/');
    await page.getByRole('tab', { name: 'Pemilik toko' }).click();
    await page.getByLabel('Email').fill(toko.email);
    await page.getByLabel('Kata sandi').fill(toko.kataSandi);
    await page.getByRole('button', { name: 'Masuk' }).click();
    await page.getByRole('navigation', { name: 'Layar' }).getByRole('link', { name: 'Pengaturan' }).click();
    const baris = page.getByRole('list', { name: 'Daftar tablet' }).getByRole('listitem').filter({ hasText: 'Tablet Sesi Lama' });
    const buatKode = async () => {
      await baris.getByRole('button', { name: /Buat kode|Daftarkan ulang/ }).click();
      return (await baris.getByText(/^[0-9A-F]{10}$/).textContent())!;
    };

    const konteks = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
    const hp = await konteks.newPage();
    await hp.goto('http://localhost:5180/');
    await hp.getByLabel('Kode pendaftaran').fill(await buatKode());
    await hp.getByRole('button', { name: 'Daftarkan tablet ini' }).click();
    await expect(hp.getByRole('heading', { name: 'Siapa yang bertugas?' })).toBeVisible();
    const akunLama = (await akunDiBrowser(hp))!;

    // Akun perangkat itu dihapus di server; browser masih menyimpan sesinya.
    await admin.auth.admin.deleteUser(akunLama);
    await hp.reload();
    await expect(hp.getByRole('tab', { name: 'Tablet cabang' })).toBeVisible();

    // Kode baru: pendaftaran berhasil dengan akun perangkat baru, tanpa pesan galat.
    await page.reload();
    await hp.getByLabel('Kode pendaftaran').fill(await buatKode());
    await hp.getByRole('button', { name: 'Daftarkan tablet ini' }).click();
    await expect(hp.getByRole('heading', { name: 'Siapa yang bertugas?' })).toBeVisible();
    const akunBaru = (await akunDiBrowser(hp))!;
    expect(akunBaru).not.toBe(akunLama);
    const { data: terikat } = await admin.from('perangkat').select('akun_id').eq('id', perangkat!.id).single();
    expect(terikat?.akun_id).toBe(akunBaru);

    await admin.auth.admin.deleteUser(akunBaru);
    await konteks.close();
  });
});

test.describe('melepas perangkat', () => {
  test('tablet dilepas dari cabang hanya dengan PIN pemilik, lalu kembali ke halaman masuk', async ({ page }) => {
    await jadikanTablet(page, toko);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Siapa yang bertugas?' })).toBeVisible();
    await page.getByRole('button', { name: 'Lepaskan perangkat ini dari cabang' }).click();
    await expect(page.getByRole('heading', { name: 'Lepaskan perangkat ini' })).toBeVisible();

    // Tidak jadi: kembali ke pilihan nama.
    await page.getByRole('button', { name: 'Tidak jadi' }).click();
    await expect(page.getByRole('heading', { name: 'Siapa yang bertugas?' })).toBeVisible();

    // PIN kasir ditolak; perangkat tetap terdaftar.
    await page.getByRole('button', { name: 'Lepaskan perangkat ini dari cabang' }).click();
    await ketikPin(page, PIN_KASIR);
    await expect(page.getByRole('alert')).toContainText('PIN salah');
    await expect(page.getByRole('heading', { name: 'Lepaskan perangkat ini' })).toBeVisible();

    // PIN pemilik: perangkat keluar dan sesi loginnya terhapus dari browser.
    await ketikPin(page, PIN_PEMILIK);
    await expect(page.getByRole('tab', { name: 'Tablet cabang' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Siapa yang bertugas?' })).toHaveCount(0);
    const tersisa = await page.evaluate(() => Object.keys(window.localStorage).filter((kunci) => kunci.endsWith('-auth-token')));
    expect(tersisa).toEqual([]);
  });
});
