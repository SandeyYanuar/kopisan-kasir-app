import { useState } from 'react';
import { supabase } from '../../data/supabase';
import { kelasIsian, pastikan, PesanGalat, Saklar, useAksi } from '../../ui/Formulir';

type Kategori = { id: string; nama: string; aktif: boolean };
type Menu = { id: string; kategori_id: string; nama: string; aktif: boolean };
type Cabang = { id: string; nama: string };
/** Hanya baris yang menyimpang dari bawaan; menu tanpa baris berarti dijual dan tidak habis. */
export type Ketersediaan = { menu_id: string; cabang_id: string; dijual: boolean; habis: boolean };
type Keadaan = 'dijual' | 'habis' | 'tidak_dijual';

const SEMUA = 'semua';
/** Di atas jumlah ini daftar cabang diberi kotak cari, supaya toko bercabang ratusan tidak menggulir panjang. */
const BATAS_CARI = 10;

type Properti = {
  /** Pemilik toko mengatur semua cabang; kasir hanya cabang tabletnya. */
  pemilik: boolean;
  tokoId: string;
  kategori: Kategori[];
  menu: Menu[];
  cabang: Cabang[];
  ketersediaan: Ketersediaan[];
  onBerubah: () => Promise<void>;
};

/**
 * Mengatur menu mana yang tampil di kasir. Satu cabang dipilih dulu, lalu hanya menu cabang itu
 * yang tampil, sehingga panjang layar tidak bergantung pada jumlah cabang.
 */
export function TabKetersediaan({ pemilik, tokoId, kategori, menu, cabang, ketersediaan, onBerubah }: Properti) {
  const [cabangId, setCabangId] = useState(!pemilik || cabang.length === 1 ? (cabang[0]?.id ?? SEMUA) : SEMUA);
  const [cari, setCari] = useState('');
  const [kategoriId, setKategoriId] = useState<string | null>(null);
  const { sibuk, pesan, jalankan } = useAksi();

  const kategoriAktif = kategori.find((k) => k.id === kategoriId) ?? kategori[0] ?? null;
  const menuTampil = menu.filter((m) => m.kategori_id === kategoriAktif?.id);
  const cabangDipilih = cabang.find((c) => c.id === cabangId) ?? null;
  const kata = cari.trim().toLowerCase();
  const pilihanCabang = cabang.filter((c) => c.id === cabangId || kata === '' || c.nama.toLowerCase().includes(kata));

  const baris = (menuId: string, cabangIni: string) => ketersediaan.find((k) => k.menu_id === menuId && k.cabang_id === cabangIni);
  const keadaan = (menuId: string): Keadaan => {
    const ada = cabangDipilih ? baris(menuId, cabangDipilih.id) : undefined;
    return ada && !ada.dijual ? 'tidak_dijual' : ada?.habis ? 'habis' : 'dijual';
  };

  const simpan = (isi: { menu_id: string; dijual: boolean; habis: boolean }[]) =>
    jalankan(async () => {
      if (!cabangDipilih || isi.length === 0) return;
      pastikan(await supabase.from('ketersediaan_menu').upsert(isi.map((satu) => ({ toko_id: tokoId, cabang_id: cabangDipilih.id, ...satu }))));
      await onBerubah();
    });

  const atur = (menuId: string, baru: Keadaan) =>
    // "Habis" tetap tampil di kasir sebagai menu abu-abu; "tidak dijual" tidak tampil sama sekali.
    simpan([{ menu_id: menuId, dijual: baru !== 'tidak_dijual', habis: baru === 'habis' }]);

  /** Meniru menu yang dijual di cabang lain. Penanda habis tidak ikut: itu keadaan harian tiap cabang. */
  const salinDari = (sumberId: string) =>
    simpan(
      menu.map((m) => {
        const dijual = baris(m.id, sumberId)?.dijual ?? true;
        return { menu_id: m.id, dijual, habis: dijual && keadaan(m.id) === 'habis' };
      }),
    );

  const aturTampil = (satu: Menu, aktif: boolean) =>
    jalankan(async () => {
      pastikan(await supabase.from('menu').update({ aktif }).eq('id', satu.id));
      await onBerubah();
    });

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        {pemilik && cabang.length > BATAS_CARI && (
          <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
            Cari cabang
            <input className={`${kelasIsian} sm:w-48`} value={cari} placeholder="Ketik nama cabang" onChange={(kejadian) => setCari(kejadian.target.value)} />
          </label>
        )}
        {!pemilik && cabangDipilih && <p className="text-base font-semibold">Cabang {cabangDipilih.nama}</p>}
        <label className={`flex flex-col gap-1 text-sm font-medium text-stone-700 ${pemilik ? '' : 'hidden'}`}>
          Cabang
          <select aria-label="Cabang" className={`${kelasIsian} sm:w-64`} value={cabangId} onChange={(kejadian) => setCabangId(kejadian.target.value)}>
            <option value={SEMUA}>Semua cabang</option>
            {pilihanCabang.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nama}
              </option>
            ))}
          </select>
        </label>
        {pemilik && cabangDipilih && cabang.length > 1 && (
          <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
            Samakan dengan cabang lain
            <select
              aria-label="Samakan dengan cabang lain"
              className={`${kelasIsian} sm:w-64`}
              value=""
              disabled={sibuk}
              onChange={(kejadian) => {
                if (kejadian.target.value) void salinDari(kejadian.target.value);
              }}
            >
              <option value="">Pilih cabang yang ditiru</option>
              {pilihanCabang
                .filter((c) => c.id !== cabangDipilih.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nama}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>

      <p className="text-sm text-stone-600">
        {cabangDipilih
          ? `Dijual: bisa dipesan di ${cabangDipilih.nama}. Habis: tampil abu-abu di kasir dan tidak bisa dipesan. Keduanya mati: tidak tampil di kasir cabang ini.`
          : 'Tampil di kasir dimatikan: menu disembunyikan dari kasir di semua cabang. Pilih satu cabang untuk mengatur cabang itu saja.'}
      </p>
      <PesanGalat pesan={pesan} />

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Kategori">
        {kategori.map((satu) => (
          <button
            key={satu.id}
            type="button"
            aria-pressed={satu.id === kategoriAktif?.id}
            className={`min-h-11 rounded-xl px-4 text-base font-semibold ${
              satu.id === kategoriAktif?.id ? 'bg-utama text-utama-teks' : 'bg-white text-stone-700 shadow-sm'
            }`}
            onClick={() => setKategoriId(satu.id)}
          >
            {satu.nama}
          </button>
        ))}
      </div>

      {menuTampil.length === 0 ? (
        <p className="text-stone-600">{kategoriAktif ? `Belum ada menu di ${kategoriAktif.nama}.` : 'Belum ada menu.'}</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Ketersediaan menu">
          {menuTampil.map((satu) => {
            const kini = keadaan(satu.id);
            return (
              <li key={satu.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-2xl bg-white px-4 py-2 shadow-sm">
                <span className="min-w-0">
                  <span className="block truncate text-lg font-semibold">{satu.nama}</span>
                  {cabangDipilih && !satu.aktif && <span className="block text-sm text-stone-600">Disembunyikan di semua cabang</span>}
                </span>
                {cabangDipilih ? (
                  <span className="flex flex-wrap gap-x-6">
                    <Saklar
                      label={`${satu.nama} dijual`}
                      teks="Dijual"
                      nilai={kini === 'dijual'}
                      disabled={sibuk || !satu.aktif}
                      onUbah={(nyala) => void atur(satu.id, nyala ? 'dijual' : 'tidak_dijual')}
                    />
                    <Saklar
                      label={`${satu.nama} habis`}
                      teks="Habis"
                      nilai={kini === 'habis'}
                      disabled={sibuk || !satu.aktif}
                      onUbah={(nyala) => void atur(satu.id, nyala ? 'habis' : 'dijual')}
                    />
                  </span>
                ) : (
                  <Saklar label={`${satu.nama} tampil di kasir`} teks="Tampil di kasir" nilai={satu.aktif} disabled={sibuk} onUbah={(nyala) => void aturTampil(satu, nyala)} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
