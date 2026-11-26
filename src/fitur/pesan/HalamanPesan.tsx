import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Saluran } from '../../data/jenis';
import { buatPesananMandiri, muatKatalogPesan, statusPesananMandiri, type KatalogPesan, type MenuPesan, type StatusMandiri } from '../../data/pesanSendiri';
import { GalatServer } from '../../data/pesanan';
import { formatRupiah } from '../../lib/format';
import { pesanGalat } from '../../lib/pesanGalat';
import { warnaTeksKontras } from '../../lib/warna';
import { Lembar } from '../../ui/Lembar';
import { Pemutar, Rangka } from '../../ui/Rangka';
import { hargaMenu, hitungKeranjang, JUMLAH_MAKS, tambahBaris, ubahJumlah, type BarisKeranjang } from '../kasir/keranjang';
import { LembarPilihan } from '../kasir/LembarPilihan';
import { bacaKeranjang, bacaKunciPesanan, ingatPesanan, lupakanPesanan, simpanKeranjang } from './penyimpanan';
import { StatusPesan } from './StatusPesan';

/** Pesan sendiri selalu memakai harga saluran Langsung; server menghitung dengan aturan yang sama. */
const SALURAN: Saluran = { id: 'langsung', nama: 'Langsung', jenis: 'langsung', urutan: 0 };
const SEMUA = 'semua';
/** Pelanggan tanpa akun tidak menerima pembaruan seketika, jadi status ditanyakan berkala. */
const JEDA_STATUS = 4000;

function PitaMeja({ katalog }: { katalog: KatalogPesan }) {
  return (
    <p className="bg-utama px-4 py-2 text-center text-base font-semibold text-utama-teks" data-testid="pita-meja">
      {katalog.meja.jenis === 'meja' ? katalog.meja.nama : 'Ambil sendiri di kasir'}
    </p>
  );
}

function GambarMenu({ menu }: { menu: MenuPesan }) {
  const [gagal, setGagal] = useState(false);
  if (menu.foto_url && !gagal) {
    return <img src={menu.foto_url} alt="" loading="lazy" className="aspect-square w-full rounded-xl object-cover" onError={() => setGagal(true)} />;
  }
  // Gambar pengganti: cangkir sederhana, supaya kartu tanpa foto tetap rapi.
  return (
    <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-stone-100" aria-hidden="true">
      <svg viewBox="0 0 48 48" className="h-14 w-14 text-stone-400" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 18h22v10a10 10 0 0 1-10 10h-2a10 10 0 0 1-10-10z" />
        <path d="M32 21h3a5 5 0 0 1 0 10h-3" />
        <path d="M16 8c0 2 2 2 2 4s-2 2-2 4M24 8c0 2 2 2 2 4s-2 2-2 4" />
      </svg>
    </div>
  );
}

function RangkaHalaman() {
  return (
    <div className="flex h-full flex-col" role="status" aria-label="Memuat">
      <Rangka className="h-10 w-full !rounded-none" />
      <div className="kaca m-3 flex flex-col gap-3 p-4">
        <Rangka className="h-7 w-48" />
        <div className="flex gap-2">
          <Rangka className="h-10 w-20" />
          <Rangka className="h-10 w-24" />
          <Rangka className="h-10 w-20" />
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-3 px-3">
        {[0, 1, 2, 3].map((i) => (
          <li key={i} className="rounded-2xl bg-white p-3 shadow-sm">
            <Rangka className="aspect-square w-full" />
            <Rangka className="mt-3 h-5 w-3/4" />
            <Rangka className="mt-2 h-5 w-1/2" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Halaman pelanggan: memilih menu dari HP setelah memindai QR meja, lalu membayar dan melihat status pesanan. */
export function HalamanPesan({ kode }: { kode: string }) {
  const [katalog, setKatalog] = useState<KatalogPesan | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [keranjang, setKeranjang] = useState<BarisKeranjang[]>(() => bacaKeranjang(kode));
  const [kategoriId, setKategoriId] = useState<string>(SEMUA);
  const [cari, setCari] = useState('');
  const [mencari, setMencari] = useState(false);
  const [menuDipilih, setMenuDipilih] = useState<MenuPesan | null>(null);
  const [keranjangTerbuka, setKeranjangTerbuka] = useState(false);
  const [kunci, setKunci] = useState<string[]>(() => bacaKunciPesanan(kode));
  const [pesanan, setPesanan] = useState<StatusMandiri[]>([]);
  const [layar, setLayar] = useState<'menu' | 'pesanan'>(() => (bacaKunciPesanan(kode).length > 0 ? 'pesanan' : 'menu'));
  const [mengirim, setMengirim] = useState(false);
  const [pesanKirim, setPesanKirim] = useState<string | null>(null);
  // Kunci dibuat sekali per keranjang, supaya kiriman ulang karena jaringan tidak membuat pesanan kedua.
  const [kunciKirim, setKunciKirim] = useState(() => crypto.randomUUID());

  const muat = useCallback(async () => {
    try {
      setKatalog(await muatKatalogPesan(kode));
      setGalat(null);
    } catch (kesalahan) {
      setGalat(pesanGalat(kesalahan));
    }
  }, [kode]);

  useEffect(() => {
    void muat();
  }, [muat]);

  useEffect(() => simpanKeranjang(kode, keranjang), [kode, keranjang]);

  const warna = katalog?.toko.warna_utama;
  useEffect(() => {
    if (!warna) return;
    document.documentElement.style.setProperty('--warna-utama', warna);
    document.documentElement.style.setProperty('--warna-utama-teks', warnaTeksKontras(warna));
  }, [warna]);
  useEffect(() => {
    if (katalog) document.title = `${katalog.toko.nama} · Pesan`;
  }, [katalog]);

  // Status pesanan milik HP ini, ditanyakan berkala selama masih ada yang berjalan.
  const adaBerjalan = pesanan.some((p) => p.status === 'menunggu' || (p.pesanan && p.pesanan.status !== 'sudah_diambil' && p.pesanan.status !== 'dibatalkan'));
  const muatStatus = useCallback(async () => {
    try {
      setPesanan(await statusPesananMandiri(kunci));
    } catch {
      // Jaringan sesaat putus: dicoba lagi pada putaran berikutnya.
    }
  }, [kunci]);
  useEffect(() => {
    void muatStatus();
  }, [muatStatus]);
  useEffect(() => {
    if (!adaBerjalan) return;
    const pengatur = window.setInterval(() => void muatStatus(), JEDA_STATUS);
    return () => window.clearInterval(pengatur);
  }, [adaBerjalan, muatStatus]);

  const hitungan = useMemo(() => (katalog ? hitungKeranjang(keranjang, katalog.menu, SALURAN, katalog.toko.pajak_persen) : null), [katalog, keranjang]);

  if (galat && !katalog) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="kaca kaca-lapang flex max-w-sm flex-col items-center gap-4 text-center">
          <p className="text-lg font-medium">{galat}</p>
          <button type="button" className="min-h-12 rounded-xl bg-utama px-5 font-semibold text-utama-teks" onClick={() => void muat()}>
            Coba lagi
          </button>
        </div>
      </div>
    );
  }
  if (!katalog || !hitungan) return <RangkaHalaman />;

  const kata = cari.trim().toLowerCase();
  const menuTampil = katalog.menu.filter((m) => (kata ? m.nama.toLowerCase().includes(kata) : kategoriId === SEMUA || m.kategori_id === kategoriId));
  const jumlahBarang = keranjang.reduce((jumlah, b) => jumlah + b.jumlah, 0);
  const jumlahMenu = (menuId: string) => keranjang.filter((b) => b.menuId === menuId).reduce((jumlah, b) => jumlah + b.jumlah, 0);

  const ketukMenu = (menu: MenuPesan) => {
    if (menu.kelompok.length > 0) setMenuDipilih(menu);
    else setKeranjang((lama) => tambahBaris(lama, { menuId: menu.id, pilihanIds: [], catatan: '', jumlah: 1 }));
  };

  const kirim = async () => {
    if (mengirim || hitungan.bermasalah.length > 0) return;
    setMengirim(true);
    setPesanKirim(null);
    try {
      const baris = keranjang.map((b) => ({ menu_id: b.menuId, jumlah: b.jumlah, pilihan_ids: b.pilihanIds, catatan: b.catatan }));
      const hasil = await buatPesananMandiri(kode, kunciKirim, baris, hitungan.total);
      ingatPesanan(kode, hasil.kunci);
      setKunci((lama) => [...lama.filter((k) => k !== hasil.kunci), hasil.kunci]);
      setPesanan((lama) => [...lama.filter((p) => p.kunci !== hasil.kunci), hasil]);
      setKeranjang([]);
      setKunciKirim(crypto.randomUUID());
      setKeranjangTerbuka(false);
      setLayar('pesanan');
    } catch (kesalahan) {
      const rincian = kesalahan instanceof GalatServer && kesalahan.message === 'menu_habis' && kesalahan.rincian ? ` (${kesalahan.rincian})` : '';
      setPesanKirim(pesanGalat(kesalahan) + rincian);
      // Harga atau ketersediaan berubah sejak halaman dibuka: muat ulang supaya keranjang menunjukkannya.
      void muat();
    } finally {
      setMengirim(false);
    }
  };

  const lupakan = (satu: string) => {
    lupakanPesanan(satu);
    setKunci((lama) => lama.filter((k) => k !== satu));
    setPesanan((lama) => lama.filter((p) => p.kunci !== satu));
  };

  if (layar === 'pesanan' && pesanan.length > 0) {
    return (
      <div className="flex h-full flex-col overflow-auto">
        <PitaMeja katalog={katalog} />
        <header className="bilah-kaca px-4 py-3">
          <p className="truncate text-lg font-semibold">{katalog.toko.nama}</p>
          <p className="truncate text-sm opacity-90">{katalog.cabang.nama} · Pesanan Anda</p>
        </header>
        <StatusPesan pesanan={pesanan} onPesanLagi={() => setLayar('menu')} onLupakan={lupakan} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <PitaMeja katalog={katalog} />
      <header className="bilah-kaca px-4 pt-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{katalog.toko.nama}</p>
            <p className="truncate text-sm opacity-90">{katalog.cabang.nama}</p>
          </div>
          <button
            type="button"
            aria-label={mencari ? 'Tutup pencarian' : 'Cari menu'}
            aria-pressed={mencari}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/15"
            onClick={() => {
              setMencari((lama) => !lama);
              setCari('');
            }}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              {mencari ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" />}
            </svg>
          </button>
        </div>
        {mencari ? (
          <input
            autoFocus
            aria-label="Cari menu"
            placeholder="Cari menu"
            className="mt-2 mb-3 min-h-11 w-full rounded-xl border border-white/30 bg-white px-3 text-base text-stone-900 outline-none"
            value={cari}
            onChange={(kejadian) => setCari(kejadian.target.value)}
          />
        ) : (
          <nav className="mt-2 flex gap-1 overflow-x-auto pb-2" role="tablist" aria-label="Kategori">
            {[{ id: SEMUA, nama: 'Semua' }, ...katalog.kategori].map((kategori) => (
              <button
                key={kategori.id}
                type="button"
                role="tab"
                aria-selected={kategori.id === kategoriId}
                className={`min-h-10 shrink-0 rounded-lg px-4 text-base font-medium ${kategori.id === kategoriId ? 'bg-utama text-utama-teks' : 'hover:bg-white/10'}`}
                onClick={() => setKategoriId(kategori.id)}
              >
                {kategori.nama}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="min-h-0 flex-1 overflow-auto p-3 pb-28">
        {pesanan.length > 0 && (
          <button type="button" className="kaca kaca-rapat mb-3 w-full px-4 py-3 text-left text-base font-semibold" onClick={() => setLayar('pesanan')}>
            Lihat pesanan Anda ({pesanan.length}) ›
          </button>
        )}
        {menuTampil.length === 0 ? (
          <p className="kaca kaca-rapat w-fit px-4 py-3 text-stone-700">{kata ? 'Tidak ada menu dengan nama itu.' : 'Belum ada menu di sini.'}</p>
        ) : (
          <ul className="mx-auto grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Menu">
            {menuTampil.map((menu) => {
              const diKeranjang = jumlahMenu(menu.id);
              return (
                <li key={menu.id} className={`flex flex-col rounded-2xl bg-white p-3 shadow-sm ${menu.habis ? 'opacity-60' : ''}`}>
                  <GambarMenu menu={menu} />
                  <p className="mt-2 min-h-[2.75rem] text-base font-semibold leading-snug">{menu.nama}</p>
                  <p className="mt-1 text-base tabular-nums">{formatRupiah(hargaMenu(menu, SALURAN.id))}</p>
                  {menu.habis ? (
                    <p className="mt-2 flex min-h-11 items-center justify-center text-base font-semibold text-red-800">Habis</p>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Tambah ${menu.nama}`}
                      className={`mt-2 min-h-11 rounded-xl border-2 border-utama text-base font-semibold ${diKeranjang > 0 ? 'bg-utama text-utama-teks' : ''}`}
                      onClick={() => ketukMenu(menu)}
                    >
                      {diKeranjang > 0 ? `Tambah · ${diKeranjang}` : 'Tambah'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {jumlahBarang > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 p-3">
          <button
            type="button"
            className="mx-auto flex min-h-14 w-full max-w-3xl items-center justify-between gap-3 rounded-2xl bg-utama px-5 text-lg font-semibold text-utama-teks shadow-lg"
            onClick={() => {
              setPesanKirim(null);
              setKeranjangTerbuka(true);
            }}
          >
            <span>
              {jumlahBarang} barang · {formatRupiah(hitungan.total)}
            </span>
            <span>Lihat pesanan ›</span>
          </button>
        </div>
      )}

      {menuDipilih && (
        <LembarPilihan
          menu={menuDipilih}
          saluranId={SALURAN.id}
          onBatal={() => setMenuDipilih(null)}
          onTambah={(isi) => {
            setKeranjang((lama) => tambahBaris(lama, { menuId: menuDipilih.id, ...isi }));
            setMenuDipilih(null);
          }}
        />
      )}

      {keranjangTerbuka && (
        <Lembar judul="Pesanan Anda" onTutup={() => setKeranjangTerbuka(false)}>
          <div className="flex flex-col gap-4 p-5">
            {hitungan.baris.length === 0 ? (
              <p className="text-stone-600">Belum ada yang dipilih.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-stone-200" aria-label="Isi pesanan">
                {hitungan.baris.map((baris) => (
                  <li key={baris.kunci} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-semibold">{baris.nama}</p>
                      {baris.pilihan && <p className="text-sm text-stone-600">{baris.pilihan}</p>}
                      {baris.catatan && <p className="text-sm text-stone-600">Catatan: {baris.catatan}</p>}
                      {hitungan.bermasalah.includes(baris.kunci) && <p className="text-sm font-semibold text-red-700">Tidak tersedia lagi. Hapus dari pesanan.</p>}
                      <p className="text-base tabular-nums">{formatRupiah(baris.total)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Kurangi ${baris.nama}`}
                        className="h-11 w-11 rounded-xl border-2 border-stone-300 bg-white text-xl font-bold"
                        onClick={() => setKeranjang((lama) => ubahJumlah(lama, baris.kunci, baris.jumlah - 1))}
                      >
                        −
                      </button>
                      <span className="w-8 text-center text-lg font-semibold tabular-nums">{baris.jumlah}</span>
                      <button
                        type="button"
                        aria-label={`Tambah ${baris.nama}`}
                        className="h-11 w-11 rounded-xl border-2 border-stone-300 bg-white text-xl font-bold disabled:opacity-40"
                        disabled={baris.jumlah >= JUMLAH_MAKS}
                        onClick={() => setKeranjang((lama) => ubahJumlah(lama, baris.kunci, baris.jumlah + 1))}
                      >
                        +
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <dl className="flex flex-col gap-1 text-base">
              {hitungan.pajak > 0 && (
                <>
                  <div className="flex justify-between">
                    <dt>Subtotal</dt>
                    <dd className="tabular-nums">{formatRupiah(hitungan.subtotal)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Pajak</dt>
                    <dd className="tabular-nums">{formatRupiah(hitungan.pajak)}</dd>
                  </div>
                </>
              )}
              <div className="flex justify-between text-xl font-bold">
                <dt>Total</dt>
                <dd className="tabular-nums" data-testid="total-pesan">
                  {formatRupiah(hitungan.total)}
                </dd>
              </div>
            </dl>

            <p role="alert" className="min-h-6 text-base font-medium text-red-700">
              {pesanKirim}
            </p>
            <button
              type="button"
              className="min-h-14 rounded-xl bg-utama px-5 text-lg font-semibold text-utama-teks disabled:opacity-50"
              disabled={mengirim || hitungan.baris.length === 0 || hitungan.bermasalah.length > 0}
              onClick={() => void kirim()}
            >
              {mengirim && <Pemutar />}
              Pesan dan bayar
            </button>
          </div>
        </Lembar>
      )}
    </div>
  );
}
