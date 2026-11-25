import { expect, test, type Page } from '@playwright/test';
import {
  admin, buatTokoE2e, hapusTokoE2e, masukSebagaiKasir, type TokoE2e, AWALAN_CABANG,
} from './bantuan';

let toko: TokoE2e;

test.beforeAll(async () => {
  toko = await buatTokoE2e();
});
test.afterAll(async () => {
  await hapusTokoE2e(toko);
});

const menu = (page: Page) => page.getByRole('region', { name: 'Menu' });
const keranjang = (page: Page) => page.getByRole('region', { name: 'Pesanan baru' });
const lembar = (page: Page, judul: string) => page.getByRole('dialog', { name: judul });

async function pesananTerakhir() {
  const { data, error } = await admin
    .from('pesanan')
    .select('*, baris_pesanan(*), pembayaran(*)')
    .eq('toko_id', toko.tokoId)
    .order('dibuat_pada', { ascending: false })
    .limit(1)
    .single();
  if (error) throw new Error(error.message);
  // Sematan pembayaran datang sebagai daftar; satu pesanan punya paling banyak satu pembayaran.
  return { ...data, pembayaran: (data.pembayaran as unknown[])[0] ?? null };
}

/** Nomor yang seharusnya didapat pesanan berikutnya, dalam bentuk tiga angka. */
async function nomorBerikut(): Promise<{ angka: number; teks: string }> {
  const { count } = await admin.from('pesanan').select('*', { count: 'exact', head: true }).eq('toko_id', toko.tokoId);
  const angka = (count ?? 0) + 1;
  return { angka, teks: `${AWALAN_CABANG}-${String(angka).padStart(3, '0')}` };
}

async function idMenu(nama: string): Promise<string> {
  const { data } = await admin.from('menu').select('id').eq('toko_id', toko.tokoId).eq('nama', nama).single();
  return data!.id;
}

test('tiga minuman dengan pilihan, bayar tunai, dapat nomor 001, dan angkanya sama dengan server', async ({ page }) => {
  await masukSebagaiKasir(page, toko);

  // Americano Large
  await menu(page).getByRole('button', { name: /Americano/ }).click();
  const pilihAmericano = lembar(page, 'Americano');
  await expect(pilihAmericano.getByRole('button', { name: 'Pilih ukuran dulu' })).toBeDisabled();
  await pilihAmericano.getByRole('button', { name: /Large/ }).click();
  await pilihAmericano.getByRole('button', { name: 'Tambah · Rp 28.000' }).click();

  // Dua Latte Regular dengan extra shot dan catatan
  await menu(page).getByRole('button', { name: /Latte/ }).click();
  const pilihLatte = lembar(page, 'Latte');
  await pilihLatte.getByRole('button', { name: 'Regular' }).click();
  await pilihLatte.getByRole('button', { name: /Extra shot/ }).click();
  await pilihLatte.getByLabel('Catatan').fill('kurang manis');
  await pilihLatte.getByRole('button', { name: 'Tambah jumlah' }).click();
  await pilihLatte.getByRole('button', { name: 'Tambah · Rp 68.000' }).click();

  // Espresso tanpa pilihan langsung masuk keranjang
  await menu(page).getByRole('button', { name: /Espresso/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect(keranjang(page).getByRole('listitem')).toHaveCount(3);
  await expect(keranjang(page)).toContainText('Regular, Extra shot');
  await expect(keranjang(page)).toContainText('Catatan: kurang manis');
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 114.000');
  await page.screenshot({ path: 'test-results/tangkapan/kasir-keranjang.png' });

  await keranjang(page).getByRole('button', { name: 'Bayar' }).click();
  const bayar = lembar(page, 'Pembayaran');
  await expect(bayar.getByTestId('total-bayar')).toHaveText('Rp 114.000');
  await bayar.getByRole('button', { name: 'Tunai' }).click();
  await expect(bayar.getByRole('button', { name: 'Terima pembayaran' })).toBeDisabled();
  await expect(bayar.getByTestId('kembalian')).toHaveText('Rp 114.000');

  // Uang kurang: tombol tetap mati.
  for (const angka of ['1', '0', '0', '000']) await bayar.getByRole('group', { name: 'Papan angka' }).getByRole('button', { name: angka, exact: true }).click();
  await expect(bayar.getByTestId('uang-diterima')).toHaveText('Rp 100.000');
  await expect(bayar.getByRole('button', { name: 'Terima pembayaran' })).toBeDisabled();

  await bayar.getByRole('button', { name: 'Rp 120.000' }).click();
  await expect(bayar.getByTestId('kembalian')).toHaveText('Rp 6.000');
  await page.screenshot({ path: 'test-results/tangkapan/kasir-bayar-tunai.png' });
  await bayar.getByRole('button', { name: 'Terima pembayaran' }).click();

  await expect(page.getByTestId('nomor-pesanan')).toHaveText(`${AWALAN_CABANG}-001`);
  await expect(page.getByRole('article', { name: 'Struk' })).toContainText(`${AWALAN_CABANG}-001`);
  await expect(page.getByText('Kembalian Rp 6.000')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Printer belum tersambung');
  const struk = page.getByRole('article', { name: 'Struk' });
  await expect(struk).toContainText(toko.nama);
  await expect(struk).toContainText('Cabang Utama');
  await expect(struk).toContainText('Kasir: Sari');
  await expect(struk).toContainText('2x Latte');
  await expect(struk).toContainText('68.000');
  await expect(struk).toContainText('Total114.000');
  await expect(struk).toContainText('Tunai120.000');
  await expect(struk).toContainText('Kembalian6.000');
  await page.screenshot({ path: 'test-results/tangkapan/kasir-selesai.png' });

  const tersimpan = await pesananTerakhir();
  expect(tersimpan).toMatchObject({ nomor: 1, subtotal: 114_000, pajak: 0, total: 114_000, nama_kasir: 'Sari', status: 'sedang_dibuat', jenis_saluran: 'langsung' });
  expect(tersimpan.baris_pesanan.map((b: { nama_menu: string; jumlah: number; total_baris: number }) => [b.nama_menu, b.jumlah, b.total_baris]).sort()).toEqual([
    ['Americano', 1, 28_000],
    ['Espresso', 1, 18_000],
    ['Latte', 2, 68_000],
  ]);
  expect(tersimpan.pembayaran).toMatchObject({ jenis_cara_bayar: 'tunai', jumlah: 114_000, uang_diterima: 120_000, kembalian: 6_000 });

  await page.getByRole('button', { name: 'Pesanan berikutnya' }).click();
  await expect(keranjang(page)).toContainText('Ketuk menu untuk memulai pesanan.');
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 0');
});

test('mengubah keranjang: tambah, kurangi, hapus, gabung, dan kosongkan', async ({ page }) => {
  await masukSebagaiKasir(page, toko);
  await expect(keranjang(page).getByRole('button', { name: 'Bayar' })).toBeDisabled();

  await menu(page).getByRole('button', { name: /Espresso/ }).click();
  await menu(page).getByRole('button', { name: /Espresso/ }).click();
  await expect(keranjang(page).getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 36.000');

  await keranjang(page).getByRole('button', { name: 'Tambah Espresso' }).click();
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 54.000');
  await keranjang(page).getByRole('button', { name: 'Kurangi Espresso' }).click();
  await keranjang(page).getByRole('button', { name: 'Kurangi Espresso' }).click();
  await keranjang(page).getByRole('button', { name: 'Hapus Espresso' }).click();
  await expect(keranjang(page).getByRole('listitem')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Makanan' }).click();
  await menu(page).getByRole('button', { name: /Croissant/ }).click();
  await menu(page).getByRole('button', { name: /Cheesecake/ }).click();
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 54.000');
  await keranjang(page).getByRole('button', { name: 'Kosongkan' }).click();
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 0');
});

test('pembayaran QRIS: tanpa uang diterima, menyimpan nomor referensi, nomor berlanjut', async ({ page }) => {
  await masukSebagaiKasir(page, toko);
  await menu(page).getByRole('button', { name: /Espresso/ }).click();
  await keranjang(page).getByRole('button', { name: 'Bayar' }).click();
  const bayar = lembar(page, 'Pembayaran');
  await bayar.getByRole('button', { name: 'QRIS' }).click();
  await expect(bayar).toContainText('Proses pembayaran QRIS sebesar Rp 18.000 di mesin EDC');
  await bayar.getByLabel(/Nomor referensi/).fill('QR-778899');
  const nomor = await nomorBerikut();
  await bayar.getByRole('button', { name: 'Pembayaran berhasil' }).click();

  await expect(page.getByTestId('nomor-pesanan')).toHaveText(nomor.teks);
  await expect(page.getByRole('article', { name: 'Struk' })).toContainText('RefQR-778899');
  const tersimpan = await pesananTerakhir();
  expect(tersimpan.nomor).toBe(nomor.angka);
  expect(tersimpan.pembayaran).toMatchObject({ nama_cara_bayar: 'QRIS', jenis_cara_bayar: 'non_tunai', uang_diterima: null, kembalian: null, nomor_referensi: 'QR-778899' });
});

test('pesanan GoFood: harga khusus, tanpa pembayaran di kasir, lalu saluran kembali ke Langsung', async ({ page }) => {
  await masukSebagaiKasir(page, toko);
  await expect(menu(page).getByRole('button', { name: /Espresso/ })).toContainText('18.000');

  await keranjang(page).getByRole('button', { name: 'GoFood' }).click();
  await expect(menu(page).getByRole('button', { name: /Espresso/ })).toContainText('23.000');
  await menu(page).getByRole('button', { name: /Espresso/ }).click();
  await menu(page).getByRole('button', { name: /Latte/ }).click();
  await lembar(page, 'Latte').getByRole('button', { name: /Large/ }).click();
  await lembar(page, 'Latte').getByRole('button', { name: 'Tambah · Rp 39.000' }).click();
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 62.000');

  // Berpindah saluran mengganti harga isi keranjang.
  await keranjang(page).getByRole('button', { name: 'Langsung' }).click();
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 52.000');
  await keranjang(page).getByRole('button', { name: 'GoFood' }).click();
  await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 62.000');

  await keranjang(page).getByRole('button', { name: 'Bayar' }).click();
  const bayar = lembar(page, 'Pembayaran');
  await expect(bayar).toContainText('Pembayaran sudah dilakukan lewat GoFood');
  await expect(bayar.getByRole('button', { name: 'Tunai' })).toHaveCount(0);
  await bayar.getByLabel(/Nomor pesanan GoFood/).fill('GF-4521');
  const nomor = await nomorBerikut();
  await bayar.getByRole('button', { name: 'Catat pesanan' }).click();

  await expect(page.getByTestId('nomor-pesanan')).toHaveText(nomor.teks);
  await expect(page.getByRole('article', { name: 'Struk' })).toContainText('GoFood GF-4521');
  await expect(page.getByRole('article', { name: 'Struk' })).toContainText('Dibayar lewatGoFood');
  const tersimpan = await pesananTerakhir();
  expect(tersimpan).toMatchObject({ nomor: nomor.angka, jenis_saluran: 'pesan_antar', nama_saluran: 'GoFood', total: 62_000, pajak: 0, nomor_pesanan_layanan: 'GF-4521' });
  expect(tersimpan.pembayaran).toBeNull();

  await page.getByRole('button', { name: 'Pesanan berikutnya' }).click();
  await expect(keranjang(page).getByRole('button', { name: 'Langsung' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu(page).getByRole('button', { name: /Espresso/ })).toContainText('18.000');
});

test('pajak tampil sebagai baris tersendiri dan totalnya diterima server', async ({ page }) => {
  await admin.from('toko').update({ pajak_persen: 11 }).eq('id', toko.tokoId);
  try {
    await masukSebagaiKasir(page, toko);
    await menu(page).getByRole('button', { name: /Espresso/ }).click();
    await expect(keranjang(page)).toContainText('Subtotal18.000');
    await expect(keranjang(page)).toContainText('Pajak1.980');
    await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 19.980');

    // Pesan-antar tidak dikenai pajak.
    await keranjang(page).getByRole('button', { name: 'GrabFood' }).click();
    await expect(page.getByTestId('total-keranjang')).toHaveText('Rp 23.000');
    await keranjang(page).getByRole('button', { name: 'Langsung' }).click();

    await keranjang(page).getByRole('button', { name: 'Bayar' }).click();
    const bayar = lembar(page, 'Pembayaran');
    await bayar.getByRole('button', { name: 'Tunai' }).click();
    await bayar.getByRole('button', { name: 'Uang pas' }).click();
    await bayar.getByRole('button', { name: 'Terima pembayaran' }).click();
    await expect(page.getByTestId('nomor-pesanan')).toBeVisible();
    await expect(page.getByRole('article', { name: 'Struk' })).toContainText('Pajak1.980');
    expect(await pesananTerakhir()).toMatchObject({ subtotal: 18_000, pajak: 1_980, total: 19_980 });
  } finally {
    await admin.from('toko').update({ pajak_persen: 0 }).eq('id', toko.tokoId);
  }
});

test('menu habis tidak dapat dipesan, dan menu yang habis saat keranjang terisi ditolak dengan jelas', async ({ page }) => {
  const croissant = await idMenu('Croissant');
  const cheesecake = await idMenu('Cheesecake');
  const tandai = (menuId: string, habis: boolean) =>
    admin.from('ketersediaan_menu').upsert({ toko_id: toko.tokoId, cabang_id: toko.cabang[0].id, menu_id: menuId, habis });
  await tandai(croissant, true);
  try {
    await masukSebagaiKasir(page, toko);
    await page.getByRole('tab', { name: 'Makanan' }).click();
    await expect(menu(page).getByRole('button', { name: /Croissant/ })).toBeDisabled();
    await expect(menu(page).getByRole('button', { name: /Croissant/ })).toContainText('Habis');

    // Cheesecake habis setelah masuk keranjang: server menolak, tidak ada pesanan baru.
    await menu(page).getByRole('button', { name: /Cheesecake/ }).click();
    const sebelum = (await pesananTerakhir()).id;
    await tandai(cheesecake, true);
    await keranjang(page).getByRole('button', { name: 'Bayar' }).click();
    const bayar = lembar(page, 'Pembayaran');
    await bayar.getByRole('button', { name: 'Tunai' }).click();
    await bayar.getByRole('button', { name: 'Uang pas' }).click();
    await bayar.getByRole('button', { name: 'Terima pembayaran' }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(keranjang(page).getByRole('alert')).toHaveText('Ada menu yang habis. (Cheesecake)');
    await expect(keranjang(page)).toContainText('Tidak tersedia lagi. Hapus baris ini.');
    await expect(keranjang(page).getByRole('button', { name: 'Bayar' })).toBeDisabled();
    await expect(menu(page).getByRole('button', { name: /Cheesecake/ })).toBeDisabled();
    expect((await pesananTerakhir()).id).toBe(sebelum);
    await page.screenshot({ path: 'test-results/tangkapan/kasir-menu-habis.png' });
  } finally {
    await tandai(croissant, false);
    await tandai(cheesecake, false);
  }
});
