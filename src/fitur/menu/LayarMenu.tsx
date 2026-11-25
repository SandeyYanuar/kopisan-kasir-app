import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Cabang, Saluran } from '../../data/jenis';
import { supabase } from '../../data/supabase';
import { formatAngka } from '../../lib/format';
import { pesanGalat } from '../../lib/pesanGalat';
import { useSesi } from '../../sesi/Sesi';
import { Isian, IsianRupiah, kelasIsian, pastikan, PesanGalat, Saklar, Tombol, useAksi } from '../../ui/Formulir';
import { Lembar } from '../../ui/Lembar';

type Kategori = { id: string; nama: string; urutan: number; aktif: boolean };
type Menu = { id: string; kategori_id: string; nama: string; harga_dasar: number; urutan: number; aktif: boolean };
type Kelompok = { id: string; nama: string; wajib: boolean; pilih_banyak: boolean; urutan: number };
type Pilihan = { id: string; kelompok_id: string; nama: string; harga: number; urutan: number; aktif: boolean };
type Pasangan = { menu_id: string; kelompok_id: string; urutan: number };
type HargaSaluran = { menu_id: string; saluran_id: string; harga: number };
type Ketersediaan = { menu_id: string; cabang_id: string; dijual: boolean; habis: boolean };
/** Keadaan sebuah menu di satu cabang, seperti yang ditampilkan dua saklar di lembar menu. */
type Ketersediaan3 = 'dijual' | 'habis' | 'tidak_dijual';

type Data = {
  kategori: Kategori[];
  menu: Menu[];
  kelompok: Kelompok[];
  pilihan: Pilihan[];
  pasangan: Pasangan[];
  harga: HargaSaluran[];
  ketersediaan: Ketersediaan[];
  saluranAntar: Saluran[];
  cabang: Cabang[];
};

async function muatData(): Promise<Data> {
  const [kategori, menu, kelompok, pilihan, pasangan, harga, ketersediaan, saluran, cabang] = await Promise.all([
    supabase.from('kategori').select('*').order('urutan').order('nama'),
    supabase.from('menu').select('*').order('urutan').order('nama'),
    supabase.from('kelompok_pilihan').select('*').order('urutan').order('nama'),
    supabase.from('pilihan').select('*').order('urutan').order('nama'),
    supabase.from('menu_kelompok_pilihan').select('*').order('urutan'),
    supabase.from('harga_saluran').select('*'),
    supabase.from('ketersediaan_menu').select('*'),
    supabase.from('saluran').select('*').eq('jenis', 'pesan_antar').eq('aktif', true).order('urutan').order('nama'),
    supabase.from('cabang').select('*').eq('aktif', true).order('nama'),
  ]);
  const galat = [kategori, menu, kelompok, pilihan, pasangan, harga, ketersediaan, saluran, cabang].find((j) => j.error)?.error;
  if (galat) throw new Error(galat.message);
  return {
    kategori: kategori.data as Kategori[],
    menu: menu.data as Menu[],
    kelompok: kelompok.data as Kelompok[],
    pilihan: pilihan.data as Pilihan[],
    pasangan: pasangan.data as Pasangan[],
    harga: harga.data as HargaSaluran[],
    ketersediaan: ketersediaan.data as Ketersediaan[],
    saluranAntar: saluran.data as Saluran[],
    cabang: cabang.data as Cabang[],
  };
}

const berikutnya = (daftar: { urutan: number }[]) => daftar.reduce((maks, satu) => Math.max(maks, satu.urutan), -1) + 1;

// ---------------------------------------------------------------------------
// Kategori
// ---------------------------------------------------------------------------

function LembarKategori({ tokoId, data, kategori, onTutup, onSimpan }: { tokoId: string; data: Data; kategori: Kategori | null; onTutup: () => void; onSimpan: () => Promise<void> }) {
  const [nama, setNama] = useState(kategori?.nama ?? '');
  const [aktif, setAktif] = useState(kategori?.aktif ?? true);
  const { sibuk, pesan, jalankan } = useAksi();

  const simpan = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    const berhasil = await jalankan(async () => {
      if (kategori) pastikan(await supabase.from('kategori').update({ nama: nama.trim(), aktif }).eq('id', kategori.id));
      else pastikan(await supabase.from('kategori').insert({ toko_id: tokoId, nama: nama.trim(), urutan: berikutnya(data.kategori) }));
      await onSimpan();
    });
    if (berhasil) onTutup();
  };

  return (
    <Lembar judul={kategori ? 'Ubah kategori' : 'Kategori baru'} onTutup={onTutup}>
      <form className="flex flex-col gap-4 p-5" onSubmit={(kejadian) => void simpan(kejadian)}>
        <Isian label="Nama kategori" value={nama} maxLength={40} required onChange={(kejadian) => setNama(kejadian.target.value)} />
        {kategori && <Saklar label="Tampil di kasir" nilai={aktif} onUbah={setAktif} />}
        <PesanGalat pesan={pesan} />
        <Tombol ragam="utama" type="submit" disabled={sibuk || nama.trim() === ''}>
          {sibuk ? 'Menyimpan' : 'Simpan kategori'}
        </Tombol>
      </form>
    </Lembar>
  );
}

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------

function LembarMenu({ tokoId, data, menu, kategoriAwal, onTutup, onSimpan }: { tokoId: string; data: Data; menu: Menu | null; kategoriAwal: string; onTutup: () => void; onSimpan: () => Promise<void> }) {
  const [nama, setNama] = useState(menu?.nama ?? '');
  const [kategoriId, setKategoriId] = useState(menu?.kategori_id ?? kategoriAwal);
  const [harga, setHarga] = useState<number | null>(menu?.harga_dasar ?? null);
  const [aktif, setAktif] = useState(menu?.aktif ?? true);
  const [hargaAntar, setHargaAntar] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(data.saluranAntar.map((s) => [s.id, data.harga.find((h) => h.menu_id === menu?.id && h.saluran_id === s.id)?.harga ?? null])),
  );
  const [kelompokIds, setKelompokIds] = useState<string[]>(() =>
    data.pasangan.filter((p) => p.menu_id === menu?.id).sort((a, b) => a.urutan - b.urutan).map((p) => p.kelompok_id),
  );
  // Tiap cabang berada di salah satu dari tiga keadaan. Dua saklar di layar saling meniadakan:
  // menyalakan "Habis" mematikan "Dijual", dan sebaliknya; keduanya mati berarti tidak dijual di cabang itu.
  const [tersedia, setTersedia] = useState<Record<string, Ketersediaan3>>(() =>
    Object.fromEntries(
      data.cabang.map((c) => {
        const ada = data.ketersediaan.find((k) => k.menu_id === menu?.id && k.cabang_id === c.id);
        const keadaan: Ketersediaan3 = ada && !ada.dijual ? 'tidak_dijual' : ada?.habis ? 'habis' : 'dijual';
        return [c.id, keadaan];
      }),
    ),
  );
  const aturTersedia = (cabangId: string, keadaan: Ketersediaan3) => setTersedia((lama) => ({ ...lama, [cabangId]: keadaan }));
  const { sibuk, pesan, jalankan } = useAksi();

  const simpan = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    if (harga === null) return;
    const berhasil = await jalankan(async () => {
      let id = menu?.id;
      const isi = { nama: nama.trim(), kategori_id: kategoriId, harga_dasar: harga, aktif };
      if (id) {
        pastikan(await supabase.from('menu').update(isi).eq('id', id));
      } else {
        const urutan = berikutnya(data.menu.filter((m) => m.kategori_id === kategoriId));
        const baru = pastikan(await supabase.from('menu').insert({ toko_id: tokoId, ...isi, urutan }).select('id').single());
        id = (baru.data as { id: string }).id;
      }

      // Harga pesan-antar: isian kosong berarti memakai harga dasar.
      for (const saluran of data.saluranAntar) {
        const nilai = hargaAntar[saluran.id] ?? null;
        if (nilai === null) pastikan(await supabase.from('harga_saluran').delete().eq('menu_id', id).eq('saluran_id', saluran.id));
        else pastikan(await supabase.from('harga_saluran').upsert({ toko_id: tokoId, menu_id: id, saluran_id: saluran.id, harga: nilai }));
      }

      pastikan(await supabase.from('menu_kelompok_pilihan').delete().eq('menu_id', id));
      if (kelompokIds.length > 0) {
        pastikan(
          await supabase
            .from('menu_kelompok_pilihan')
            .insert(kelompokIds.map((kelompok_id, urutan) => ({ toko_id: tokoId, menu_id: id, kelompok_id, urutan }))),
        );
      }

      if (data.cabang.length > 0) {
        pastikan(
          await supabase
            .from('ketersediaan_menu')
            .upsert(
              data.cabang.map((c) => ({
                toko_id: tokoId,
                menu_id: id,
                cabang_id: c.id,
                // "Habis" tetap tampil di kasir sebagai menu abu-abu; "tidak dijual" tidak tampil sama sekali.
                dijual: tersedia[c.id] !== 'tidak_dijual',
                habis: tersedia[c.id] === 'habis',
              })),
            ),
        );
      }
      await onSimpan();
    });
    if (berhasil) onTutup();
  };

  return (
    <Lembar judul={menu ? `Ubah ${menu.nama}` : 'Menu baru'} onTutup={onTutup} lebar="lebar">
      <form className="flex flex-col gap-5 p-5" onSubmit={(kejadian) => void simpan(kejadian)}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Isian label="Nama menu" value={nama} maxLength={60} required onChange={(kejadian) => setNama(kejadian.target.value)} />
          <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
            Kategori
            <select className={kelasIsian} value={kategoriId} onChange={(kejadian) => setKategoriId(kejadian.target.value)}>
              {data.kategori.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ))}
            </select>
          </label>
          <IsianRupiah label="Harga (Rp)" nilai={harga} onUbah={setHarga} wajib />
        </div>

        {data.saluranAntar.length > 0 && (
          <fieldset>
            <legend className="text-base font-semibold">Harga pesan-antar</legend>
            <p className="text-sm text-stone-600">Kosongkan untuk memakai harga di atas.</p>
            <div className="mt-2 grid gap-4 sm:grid-cols-3">
              {data.saluranAntar.map((saluran) => (
                <IsianRupiah
                  key={saluran.id}
                  label={`${saluran.nama} (Rp)`}
                  nilai={hargaAntar[saluran.id] ?? null}
                  onUbah={(nilai) => setHargaAntar((lama) => ({ ...lama, [saluran.id]: nilai }))}
                />
              ))}
            </div>
          </fieldset>
        )}

        <fieldset>
          <legend className="text-base font-semibold">Pilihan yang ditawarkan</legend>
          {data.kelompok.length === 0 ? (
            <p className="text-sm text-stone-600">Belum ada kelompok pilihan. Buat di tab Pilihan.</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {data.kelompok.map((kelompok) => {
                const terpilih = kelompokIds.includes(kelompok.id);
                return (
                  <button
                    key={kelompok.id}
                    type="button"
                    aria-pressed={terpilih}
                    className={`min-h-12 rounded-xl border-2 px-4 text-base font-medium ${terpilih ? 'border-utama bg-utama text-utama-teks' : 'border-stone-300 bg-white'}`}
                    onClick={() => setKelompokIds((lama) => (terpilih ? lama.filter((id) => id !== kelompok.id) : [...lama, kelompok.id]))}
                  >
                    {kelompok.nama}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>

        {menu && <Saklar label="Tampil di kasir" nilai={aktif} onUbah={setAktif} />}

        <fieldset disabled={!aktif} className={aktif ? '' : 'opacity-50'}>
          <legend className="text-base font-semibold">Ketersediaan per cabang</legend>
          <p className="text-sm text-stone-600">
            {aktif
              ? 'Dijual: bisa dipesan. Habis: tampil abu-abu di kasir dan tidak bisa dipesan. Keduanya mati: tidak tampil di cabang itu.'
              : 'Menu ini disembunyikan dari kasir di semua cabang, jadi ketersediaannya tidak berlaku.'}
          </p>
          <ul className="mt-2 flex flex-col divide-y divide-stone-200">
            {data.cabang.map((cabang) => (
              <li key={cabang.id} className="flex flex-wrap items-center justify-between gap-x-6 py-1">
                <span className="text-base font-medium">{cabang.nama}</span>
                <span className="flex flex-wrap gap-x-6">
                  <Saklar
                    label={`Dijual di ${cabang.nama}`}
                    nilai={tersedia[cabang.id] === 'dijual'}
                    disabled={!aktif}
                    onUbah={(nyala) => aturTersedia(cabang.id, nyala ? 'dijual' : 'tidak_dijual')}
                  />
                  <Saklar
                    label={`Habis di ${cabang.nama}`}
                    nilai={tersedia[cabang.id] === 'habis'}
                    disabled={!aktif}
                    onUbah={(nyala) => aturTersedia(cabang.id, nyala ? 'habis' : 'dijual')}
                  />
                </span>
              </li>
            ))}
          </ul>
        </fieldset>
        <PesanGalat pesan={pesan} />
        <Tombol ragam="utama" type="submit" disabled={sibuk || nama.trim() === '' || harga === null}>
          {sibuk ? 'Menyimpan' : 'Simpan menu'}
        </Tombol>
      </form>
    </Lembar>
  );
}

// ---------------------------------------------------------------------------
// Kelompok pilihan
// ---------------------------------------------------------------------------

type BarisPilihan = { id: string | null; nama: string; harga: number | null; aktif: boolean };

function LembarKelompok({ tokoId, data, kelompok, onTutup, onSimpan }: { tokoId: string; data: Data; kelompok: Kelompok | null; onTutup: () => void; onSimpan: () => Promise<void> }) {
  const [nama, setNama] = useState(kelompok?.nama ?? '');
  const [wajib, setWajib] = useState(kelompok?.wajib ?? false);
  const [pilihBanyak, setPilihBanyak] = useState(kelompok?.pilih_banyak ?? false);
  const [baris, setBaris] = useState<BarisPilihan[]>(() => {
    const ada = data.pilihan.filter((p) => p.kelompok_id === kelompok?.id).map((p) => ({ id: p.id, nama: p.nama, harga: p.harga, aktif: p.aktif }));
    return ada.length > 0 ? ada : [{ id: null, nama: '', harga: 0, aktif: true }];
  });
  const { sibuk, pesan, jalankan } = useAksi();
  const dipakai = data.pasangan.filter((p) => p.kelompok_id === kelompok?.id).length;

  const ubahBaris = (urutan: number, isi: Partial<BarisPilihan>) => setBaris((lama) => lama.map((b, i) => (i === urutan ? { ...b, ...isi } : b)));
  const terisi = baris.filter((b) => b.nama.trim() !== '');

  const simpan = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    const berhasil = await jalankan(async () => {
      let id = kelompok?.id;
      const isi = { nama: nama.trim(), wajib, pilih_banyak: pilihBanyak };
      if (id) {
        pastikan(await supabase.from('kelompok_pilihan').update(isi).eq('id', id));
      } else {
        const baru = pastikan(
          await supabase.from('kelompok_pilihan').insert({ toko_id: tokoId, ...isi, urutan: berikutnya(data.kelompok) }).select('id').single(),
        );
        id = (baru.data as { id: string }).id;
      }
      const dipertahankan = terisi.map((b) => b.id).filter((satu): satu is string => satu !== null);
      const dihapus = data.pilihan.filter((p) => p.kelompok_id === id && !dipertahankan.includes(p.id)).map((p) => p.id);
      if (dihapus.length > 0) pastikan(await supabase.from('pilihan').delete().in('id', dihapus));
      for (const [urutan, b] of terisi.entries()) {
        const nilai = { nama: b.nama.trim(), harga: b.harga ?? 0, aktif: b.aktif, urutan };
        if (b.id) pastikan(await supabase.from('pilihan').update(nilai).eq('id', b.id));
        else pastikan(await supabase.from('pilihan').insert({ toko_id: tokoId, kelompok_id: id, ...nilai }));
      }
      await onSimpan();
    });
    if (berhasil) onTutup();
  };

  const hapus = async () => {
    if (!kelompok) return;
    const tanya = dipakai > 0 ? `Kelompok ini dipakai ${dipakai} menu dan akan dilepas dari semuanya. Hapus?` : 'Hapus kelompok pilihan ini?';
    if (!window.confirm(tanya)) return;
    const berhasil = await jalankan(async () => {
      pastikan(await supabase.from('kelompok_pilihan').delete().eq('id', kelompok.id));
      await onSimpan();
    });
    if (berhasil) onTutup();
  };

  return (
    <Lembar judul={kelompok ? `Ubah ${kelompok.nama}` : 'Kelompok pilihan baru'} onTutup={onTutup} lebar="lebar">
      <form className="flex flex-col gap-5 p-5" onSubmit={(kejadian) => void simpan(kejadian)}>
        <Isian label="Nama kelompok" bantuan="Misalnya: Ukuran, Suhu, Tambahan" value={nama} maxLength={40} required onChange={(kejadian) => setNama(kejadian.target.value)} />
        <div className="flex flex-wrap gap-x-8">
          <Saklar label="Wajib dipilih" nilai={wajib} onUbah={setWajib} />
          <Saklar label="Boleh lebih dari satu" nilai={pilihBanyak} onUbah={setPilihBanyak} />
        </div>

        <fieldset>
          <legend className="text-base font-semibold">Pilihan</legend>
          <ul className="mt-2 flex flex-col gap-3">
            {baris.map((b, urutan) => (
              <li key={b.id ?? `baru-${urutan}`} className="grid grid-cols-[minmax(0,1fr)_7rem] items-end gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto_auto]">
                <Isian label={`Nama pilihan ${urutan + 1}`} value={b.nama} maxLength={40} onChange={(kejadian) => ubahBaris(urutan, { nama: kejadian.target.value })} />
                <IsianRupiah label="Tambahan (Rp)" nilai={b.harga} onUbah={(harga) => ubahBaris(urutan, { harga })} />
                <Saklar label="Tampil" nilai={b.aktif} onUbah={(aktif) => ubahBaris(urutan, { aktif })} />
                <Tombol ragam="bahaya" aria-label={`Hapus pilihan ${urutan + 1}`} onClick={() => setBaris((lama) => lama.filter((_, i) => i !== urutan))}>
                  Hapus
                </Tombol>
              </li>
            ))}
          </ul>
          <Tombol className="mt-3" onClick={() => setBaris((lama) => [...lama, { id: null, nama: '', harga: 0, aktif: true }])}>
            Tambah pilihan
          </Tombol>
        </fieldset>

        <PesanGalat pesan={pesan} />
        <div className="flex flex-wrap gap-2">
          <Tombol ragam="utama" type="submit" className="flex-1" disabled={sibuk || nama.trim() === '' || terisi.length === 0}>
            {sibuk ? 'Menyimpan' : 'Simpan kelompok'}
          </Tombol>
          {kelompok && (
            <Tombol ragam="bahaya" disabled={sibuk} onClick={() => void hapus()}>
              Hapus kelompok
            </Tombol>
          )}
        </div>
      </form>
    </Lembar>
  );
}

// ---------------------------------------------------------------------------
// Layar
// ---------------------------------------------------------------------------

type Dibuka =
  | { jenis: 'kategori'; kategori: Kategori | null }
  | { jenis: 'menu'; menu: Menu | null }
  | { jenis: 'kelompok'; kelompok: Kelompok | null };

/** Layar pemilik toko untuk mengatur kategori, menu, harga per saluran, pilihan, dan ketersediaan per cabang. */
export function LayarMenu() {
  const { keadaan } = useSesi();
  const tokoId = 'toko' in keadaan ? keadaan.toko.id : null;
  const [data, setData] = useState<Data | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [tab, setTab] = useState<'menu' | 'pilihan'>('menu');
  const [kategoriId, setKategoriId] = useState<string | null>(null);
  const [dibuka, setDibuka] = useState<Dibuka | null>(null);

  const muat = useCallback(async () => {
    try {
      setData(await muatData());
      setGalat(null);
    } catch (kesalahan) {
      setGalat(pesanGalat(kesalahan));
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  if (!tokoId) return null;
  if (!data) return <div className="p-6">{galat ? <PesanGalat pesan={galat} /> : <p className="text-stone-600">Memuat menu</p>}</div>;

  const kategoriAktif = data.kategori.find((k) => k.id === kategoriId) ?? data.kategori[0] ?? null;
  const menuTampil = data.menu.filter((m) => m.kategori_id === kategoriAktif?.id);
  const tutup = () => setDibuka(null);

  const tombolTab = (nilai: 'menu' | 'pilihan', label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === nilai}
      className={`min-h-11 rounded-lg px-4 text-base font-semibold ${tab === nilai ? 'bg-white shadow-sm' : 'text-stone-600'}`}
      onClick={() => setTab(nilai)}
    >
      {label}
    </button>
  );

  return (
    <div className="kaca mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Menu</h1>
        <div role="tablist" aria-label="Bagian menu" className="flex gap-1 rounded-xl bg-stone-200 p-1">
          {tombolTab('menu', 'Daftar menu')}
          {tombolTab('pilihan', 'Pilihan')}
        </div>
      </div>
      <PesanGalat pesan={galat} />

      {tab === 'menu' && (
        <>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Kategori">
            {data.kategori.map((kategori) => (
              <button
                key={kategori.id}
                type="button"
                aria-pressed={kategori.id === kategoriAktif?.id}
                className={`min-h-11 rounded-xl px-4 text-base font-semibold ${
                  kategori.id === kategoriAktif?.id ? 'bg-utama text-utama-teks' : 'bg-white text-stone-700 shadow-sm'
                } ${kategori.aktif ? '' : 'line-through opacity-60'}`}
                onClick={() => setKategoriId(kategori.id)}
              >
                {kategori.nama}
              </button>
            ))}
            <Tombol onClick={() => setDibuka({ jenis: 'kategori', kategori: null })}>Tambah kategori</Tombol>
          </div>

          {!kategoriAktif ? (
            <p className="text-stone-600">Belum ada kategori. Mulai dengan menambah kategori, misalnya "Kopi".</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-stone-600">
                  {menuTampil.length} menu di {kategoriAktif.nama}
                  {kategoriAktif.aktif ? '' : ' (kategori disembunyikan dari kasir)'}
                </p>
                <div className="flex gap-2">
                  <Tombol onClick={() => setDibuka({ jenis: 'kategori', kategori: kategoriAktif })}>Ubah kategori</Tombol>
                  <Tombol ragam="utama" onClick={() => setDibuka({ jenis: 'menu', menu: null })}>
                    Tambah menu
                  </Tombol>
                </div>
              </div>
              <ul className="flex flex-col gap-2" aria-label="Daftar menu">
                {menuTampil.map((menu) => {
                  const habisDi = data.ketersediaan.filter((k) => k.menu_id === menu.id && k.dijual && k.habis).length;
                  const khusus = data.harga.filter((h) => h.menu_id === menu.id).length;
                  return (
                    <li key={menu.id}>
                      <button
                        type="button"
                        className={`flex w-full items-center justify-between gap-4 rounded-2xl bg-white px-4 py-3 text-left shadow-sm active:bg-stone-200 ${menu.aktif ? '' : 'opacity-60'}`}
                        onClick={() => setDibuka({ jenis: 'menu', menu })}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-lg font-semibold">{menu.nama}</span>
                          <span className="block text-sm text-stone-600">
                            {[
                              menu.aktif ? null : 'Disembunyikan',
                              khusus > 0 ? `${khusus} harga pesan-antar` : null,
                              habisDi > 0 ? `Habis di ${habisDi} cabang` : null,
                              data.pasangan.filter((p) => p.menu_id === menu.id).length > 0
                                ? data.pasangan
                                    .filter((p) => p.menu_id === menu.id)
                                    .map((p) => data.kelompok.find((k) => k.id === p.kelompok_id)?.nama)
                                    .join(', ')
                                : 'Tanpa pilihan',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        <span className="shrink-0 text-lg font-semibold tabular-nums">{formatAngka(menu.harga_dasar)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}

      {tab === 'pilihan' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-stone-600">Kelompok pilihan dibuat sekali, lalu dipasang ke menu yang membutuhkannya.</p>
            <Tombol ragam="utama" onClick={() => setDibuka({ jenis: 'kelompok', kelompok: null })}>
              Tambah kelompok
            </Tombol>
          </div>
          <ul className="flex flex-col gap-2" aria-label="Daftar kelompok pilihan">
            {data.kelompok.map((kelompok) => (
              <li key={kelompok.id}>
                <button
                  type="button"
                  className="w-full rounded-2xl bg-white px-4 py-3 text-left shadow-sm active:bg-stone-200"
                  onClick={() => setDibuka({ jenis: 'kelompok', kelompok })}
                >
                  <span className="block text-lg font-semibold">{kelompok.nama}</span>
                  <span className="block text-sm text-stone-600">
                    {kelompok.wajib ? 'Wajib' : 'Tidak wajib'} · {kelompok.pilih_banyak ? 'boleh lebih dari satu' : 'pilih satu'} ·{' '}
                    {data.pilihan
                      .filter((p) => p.kelompok_id === kelompok.id)
                      .map((p) => `${p.nama}${p.harga > 0 ? ` +${formatAngka(p.harga)}` : ''}${p.aktif ? '' : ' (disembunyikan)'}`)
                      .join(', ') || 'belum ada pilihan'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {data.kelompok.length === 0 && <p className="text-stone-600">Belum ada kelompok pilihan.</p>}
        </>
      )}

      {dibuka?.jenis === 'kategori' && <LembarKategori tokoId={tokoId} data={data} kategori={dibuka.kategori} onTutup={tutup} onSimpan={muat} />}
      {dibuka?.jenis === 'menu' && kategoriAktif && (
        <LembarMenu tokoId={tokoId} data={data} menu={dibuka.menu} kategoriAwal={kategoriAktif.id} onTutup={tutup} onSimpan={muat} />
      )}
      {dibuka?.jenis === 'kelompok' && <LembarKelompok tokoId={tokoId} data={data} kelompok={dibuka.kelompok} onTutup={tutup} onSimpan={muat} />}
    </div>
  );
}
