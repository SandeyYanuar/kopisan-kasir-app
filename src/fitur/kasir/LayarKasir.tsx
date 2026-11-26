import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Katalog, MenuKatalog, Pesanan } from '../../data/jenis';
import { muatKatalog } from '../../data/katalog';
import { supabase } from '../../data/supabase';
import { formatAngka, formatRupiah } from '../../lib/format';
import { pesanGalat } from '../../lib/pesanGalat';
import { useSesi } from '../../sesi/Sesi';
import { hargaMenu, hitungKeranjang, tambahBaris, ubahJumlah, type BarisKeranjang } from './keranjang';
import { LayarBayar } from './LayarBayar';
import { LayarSelesai } from './LayarSelesai';
import { LembarPilihan } from './LembarPilihan';
import { RangkaKasir } from '../../ui/Rangka';

export function LayarKasir() {
  const { keadaan, sesiKasir } = useSesi();
  const [katalog, setKatalog] = useState<Katalog | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [peringatan, setPeringatan] = useState<string | null>(null);
  const [kategoriId, setKategoriId] = useState<string | null>(null);
  const [saluranId, setSaluranId] = useState<string | null>(null);
  const [keranjang, setKeranjang] = useState<BarisKeranjang[]>([]);
  const [menuDipilih, setMenuDipilih] = useState<MenuKatalog | null>(null);
  const [membayar, setMembayar] = useState(false);
  const [selesai, setSelesai] = useState<Pesanan | null>(null);
  /** Mode menandai stok: ketukan pada menu mengubah penanda habis, bukan menambah ke keranjang. */
  const [menandai, setMenandai] = useState(false);

  const cabangId = keadaan.jenis === 'tablet' ? keadaan.cabang.id : null;

  const muat = useCallback(async () => {
    if (!cabangId) return;
    try {
      setKatalog(await muatKatalog(cabangId));
      setGalat(null);
    } catch (kesalahan) {
      setGalat(pesanGalat(kesalahan));
    }
  }, [cabangId]);

  useEffect(() => {
    void muat();
  }, [muat]);

  const saluran = useMemo(() => {
    if (!katalog) return null;
    return (
      katalog.saluran.find((s) => s.id === saluranId) ??
      katalog.saluran.find((s) => s.jenis === 'langsung') ??
      katalog.saluran[0] ??
      null
    );
  }, [katalog, saluranId]);

  const pajakPersen = keadaan.jenis === 'tablet' ? Number(keadaan.toko.pajak_persen) : 0;
  const hitungan = useMemo(
    () => (katalog && saluran ? hitungKeranjang(keranjang, katalog.menu, saluran, pajakPersen) : null),
    [katalog, saluran, keranjang, pajakPersen],
  );

  if (keadaan.jenis !== 'tablet' || !sesiKasir) return null;
  if (galat && !katalog) {
    return (
      <div className="kaca flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-lg text-stone-700">{galat}</p>
        <button type="button" className="rounded-xl bg-utama px-5 py-3 font-semibold text-utama-teks" onClick={() => void muat()}>
          Coba lagi
        </button>
      </div>
    );
  }
  if (!katalog || !saluran || !hitungan) return <RangkaKasir />;

  if (selesai) {
    return (
      <LayarSelesai
        toko={keadaan.toko}
        cabang={keadaan.cabang}
        pesanan={selesai}
        onBerikutnya={() => {
          setSelesai(null);
          void muat();
        }}
      />
    );
  }

  const kategoriAktif = katalog.kategori.find((k) => k.id === kategoriId) ?? katalog.kategori[0];
  const menuTampil = katalog.menu.filter((m) => m.kategori_id === kategoriAktif?.id);

  const tandaiHabis = async (menu: MenuKatalog) => {
    const { error } = await supabase.rpc('tandai_habis', { p_token: sesiKasir.token, p_menu_id: menu.id, p_habis: !menu.habis });
    if (error) setPeringatan(pesanGalat(error));
    await muat();
  };

  const ketukMenu = (menu: MenuKatalog) => {
    setPeringatan(null);
    if (menandai) return void tandaiHabis(menu);
    if (menu.kelompok.length > 0) setMenuDipilih(menu);
    else setKeranjang((lama) => tambahBaris(lama, { menuId: menu.id, pilihanIds: [], catatan: '', jumlah: 1 }));
  };

  const kosong = keranjang.length === 0;
  const adaMasalah = hitungan.bermasalah.length > 0;

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-1">
      <section className="flex min-h-0 flex-col" aria-label="Menu">
        <div className="flex gap-2 overflow-x-auto p-3" role="tablist" aria-label="Kategori">
          {katalog.kategori.map((kategori) => (
            <button
              key={kategori.id}
              type="button"
              role="tab"
              aria-selected={kategori.id === kategoriAktif?.id}
              className={`min-h-12 shrink-0 rounded-xl px-5 text-base font-semibold ${
                kategori.id === kategoriAktif?.id ? 'bg-utama text-utama-teks' : 'bg-white text-stone-700 shadow-sm'
              }`}
              onClick={() => setKategoriId(kategori.id)}
            >
              {kategori.nama}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={menandai}
            className={`ml-auto min-h-12 shrink-0 rounded-xl border-2 px-4 text-base font-semibold ${
              menandai ? 'border-amber-600 bg-amber-100 text-amber-900' : 'border-stone-300 bg-white text-stone-700'
            }`}
            onClick={() => setMenandai((lama) => !lama)}
          >
            {menandai ? 'Selesai menandai' : 'Tandai habis'}
          </button>
        </div>
        {menandai && (
          <p className="mx-3 mb-3 rounded-xl bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900">
            Ketuk menu untuk menandainya habis atau tersedia lagi di cabang ini.
          </p>
        )}
        {katalog.menu.length === 0 ? (
          <p className="kaca w-fit p-6 text-stone-600">Belum ada menu. Pemilik toko dapat menambahkannya di layar Menu.</p>
        ) : (
          <ul className="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-3 overflow-auto p-3 pt-0 sm:grid-cols-3 xl:grid-cols-4">
            {menuTampil.map((menu) => (
              <li key={menu.id}>
                <button
                  type="button"
                  disabled={menu.habis && !menandai}
                  className={`flex h-24 w-full flex-col justify-between rounded-2xl p-3 text-left active:bg-stone-200 disabled:bg-stone-200 disabled:text-stone-500 disabled:shadow-none ${
                    menu.habis ? 'bg-stone-200 text-stone-500' : 'bg-white shadow-sm'
                  }`}
                  onClick={() => ketukMenu(menu)}
                >
                  <span className="text-lg font-semibold leading-tight">{menu.nama}</span>
                  <span className="text-base tabular-nums">{menu.habis ? 'Habis' : formatAngka(hargaMenu(menu, saluran.id))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex max-h-[45vh] min-h-0 flex-col border-t border-stone-200 bg-white lg:max-h-none lg:border-l lg:border-t-0" aria-label="Pesanan baru">
        <div className="flex flex-wrap gap-1 border-b border-stone-200 p-2" role="group" aria-label="Saluran">
          {katalog.saluran.map((satu) => (
            <button
              key={satu.id}
              type="button"
              aria-pressed={satu.id === saluran.id}
              className={`min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold ${
                satu.id === saluran.id ? 'bg-utama text-utama-teks' : 'text-stone-700 hover:bg-stone-100'
              }`}
              onClick={() => setSaluranId(satu.id)}
            >
              {satu.nama}
            </button>
          ))}
        </div>

        {peringatan && (
          <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            {peringatan}
          </p>
        )}

        {kosong ? (
          <p className="flex-1 p-6 text-center text-stone-500">Ketuk menu untuk memulai pesanan.</p>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-stone-100 overflow-auto">
            {hitungan.baris.map((baris) => {
              const masalah = hitungan.bermasalah.includes(baris.kunci);
              return (
                <li key={baris.kunci} className={`px-4 py-3 ${masalah ? 'bg-red-50' : ''}`}>
                  <div className="flex justify-between gap-3">
                    <p className="text-base font-semibold leading-tight">{baris.nama}</p>
                    <p className="shrink-0 text-base font-semibold tabular-nums">{formatAngka(baris.total)}</p>
                  </div>
                  {baris.pilihan && <p className="text-sm text-stone-600">{baris.pilihan}</p>}
                  {baris.catatan && <p className="text-sm text-stone-600">Catatan: {baris.catatan}</p>}
                  {masalah && <p className="text-sm font-medium text-red-700">Tidak tersedia lagi. Hapus baris ini.</p>}
                  <div className="mt-2 flex items-center gap-2" role="group" aria-label={`Jumlah ${baris.nama}`}>
                    <button
                      type="button"
                      aria-label={baris.jumlah === 1 ? `Hapus ${baris.nama}` : `Kurangi ${baris.nama}`}
                      className="h-11 w-11 rounded-lg bg-stone-100 text-xl font-semibold"
                      onClick={() => setKeranjang((lama) => ubahJumlah(lama, baris.kunci, baris.jumlah - 1))}
                    >
                      {baris.jumlah === 1 ? '×' : '−'}
                    </button>
                    <span className="w-8 text-center text-lg font-semibold tabular-nums">{baris.jumlah}</span>
                    <button
                      type="button"
                      aria-label={`Tambah ${baris.nama}`}
                      className="h-11 w-11 rounded-lg bg-stone-100 text-xl font-semibold"
                      onClick={() => setKeranjang((lama) => ubahJumlah(lama, baris.kunci, baris.jumlah + 1))}
                    >
                      +
                    </button>
                    <span className="ml-auto text-sm text-stone-500 tabular-nums">@ {formatAngka(baris.hargaSatuan)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="border-t border-stone-200 p-4">
          {hitungan.pajak > 0 && (
            <>
              <div className="flex justify-between text-sm text-stone-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatAngka(hitungan.subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm text-stone-600">
                <span>Pajak</span>
                <span className="tabular-nums">{formatAngka(hitungan.pajak)}</span>
              </div>
            </>
          )}
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-semibold">Total</span>
            <span className="text-3xl font-bold tabular-nums" data-testid="total-keranjang">
              {formatRupiah(hitungan.total)}
            </span>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="min-h-16 rounded-xl border-2 border-stone-300 px-4 text-base font-semibold text-stone-700 disabled:opacity-40"
              disabled={kosong}
              onClick={() => {
                setKeranjang([]);
                setPeringatan(null);
              }}
            >
              Kosongkan
            </button>
            <button
              type="button"
              className="min-h-16 flex-1 rounded-xl bg-utama text-2xl font-bold text-utama-teks disabled:opacity-40"
              disabled={kosong || adaMasalah}
              onClick={() => setMembayar(true)}
            >
              Bayar
            </button>
          </div>
        </div>
      </section>

      {menuDipilih && (
        <LembarPilihan
          menu={menuDipilih}
          saluranId={saluran.id}
          onBatal={() => setMenuDipilih(null)}
          onTambah={(isi) => {
            setKeranjang((lama) => tambahBaris(lama, { menuId: menuDipilih.id, ...isi }));
            setMenuDipilih(null);
          }}
        />
      )}

      {membayar && (
        <LayarBayar
          token={sesiKasir.token}
          keranjang={hitungan}
          saluran={saluran}
          caraBayar={katalog.caraBayar}
          onBatal={() => setMembayar(false)}
          onLunas={(pesanan) => {
            setMembayar(false);
            setKeranjang([]);
            setSaluranId(null);
            setPeringatan(null);
            setSelesai(pesanan);
          }}
          onMenuBerubah={(pesan) => {
            setMembayar(false);
            setPeringatan(pesan);
            void muat();
          }}
        />
      )}
    </div>
  );
}
