import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Cabang, Pengguna, Toko, ZonaWaktu } from '../../data/jenis';
import { supabase } from '../../data/supabase';
import { pesanGalat } from '../../lib/pesanGalat';
import { useSesi } from '../../sesi/Sesi';
import { Bagian, Isian, kelasIsian, pastikan, PesanGalat, Saklar, Tombol, useAksi } from '../../ui/Formulir';
import { Lembar } from '../../ui/Lembar';
import { BagianTablet } from './BagianTablet';
import { BagianMeja } from './BagianMeja';
import { Pemutar, RangkaBaris } from '../../ui/Rangka';

const barisDaftar = 'flex w-full items-center justify-between gap-4 rounded-xl border border-stone-200 px-4 py-3 text-left active:bg-stone-100';

/** Memuat sebuah tabel milik toko dan menyediakan fungsi muat ulangnya. */
function useTabel<T>(tabel: string, urut: string[]): { baris: T[] | null; galat: string | null; muat: () => Promise<void> } {
  const [baris, setBaris] = useState<T[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const kunciUrut = urut.join(',');
  const muat = useCallback(async () => {
    let kueri = supabase.from(tabel).select('*');
    for (const kolom of kunciUrut.split(',')) kueri = kueri.order(kolom);
    const { data, error } = await kueri;
    if (error) setGalat(pesanGalat(error));
    else {
      setBaris(data as T[]);
      setGalat(null);
    }
  }, [tabel, kunciUrut]);
  useEffect(() => {
    void muat();
  }, [muat]);
  return { baris, galat, muat };
}

// ---------------------------------------------------------------------------
// Toko
// ---------------------------------------------------------------------------

function BagianToko({ toko }: { toko: Toko }) {
  const { muatUlang } = useSesi();
  const [nama, setNama] = useState(toko.nama);
  const [warna, setWarna] = useState(toko.warna_utama);
  const [logo, setLogo] = useState(toko.logo_url ?? '');
  const [pajak, setPajak] = useState(String(Number(toko.pajak_persen)));
  const [jam, setJam] = useState(toko.jam_ganti_hari);
  const [kepala, setKepala] = useState(toko.teks_kepala_struk);
  const [kaki, setKaki] = useState(toko.teks_kaki_struk);
  const [tersimpan, setTersimpan] = useState(false);
  const { sibuk, pesan, jalankan } = useAksi();

  const persen = Number(pajak.replace(',', '.'));
  const pajakSah = pajak.trim() !== '' && Number.isFinite(persen) && persen >= 0 && persen <= 100;
  const warnaSah = /^#[0-9a-fA-F]{6}$/.test(warna);

  const simpan = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    setTersimpan(false);
    const berhasil = await jalankan(async () => {
      pastikan(
        await supabase
          .from('toko')
          .update({
            nama: nama.trim(), warna_utama: warna, logo_url: logo.trim() || null, pajak_persen: persen,
            jam_ganti_hari: jam, teks_kepala_struk: kepala, teks_kaki_struk: kaki,
          })
          .eq('id', toko.id),
      );
      await muatUlang();
    });
    setTersimpan(berhasil);
  };

  return (
    <Bagian judul="Toko" keterangan="Nama dan warna tampil di semua tablet toko ini.">
      <form className="flex flex-col gap-4" onSubmit={(kejadian) => void simpan(kejadian)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Isian label="Nama toko" value={nama} maxLength={60} required onChange={(kejadian) => setNama(kejadian.target.value)} />
          <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
            Warna utama
            <span className="flex gap-2">
              <input type="color" aria-label="Pilih warna utama" className="h-12 w-16 rounded-xl border border-stone-300 bg-white p-1" value={warnaSah ? warna : '#000000'} onChange={(kejadian) => setWarna(kejadian.target.value)} />
              <input className={kelasIsian} aria-label="Kode warna utama" value={warna} maxLength={7} onChange={(kejadian) => setWarna(kejadian.target.value)} />
            </span>
          </label>
          <Isian label="Alamat gambar logo (boleh kosong)" type="url" value={logo} placeholder="https://" onChange={(kejadian) => setLogo(kejadian.target.value)} />
          <Isian
            label="Pajak (%)"
            bantuan="0 berarti tanpa pajak. Pesanan pesan-antar tidak dikenai pajak."
            inputMode="decimal"
            value={pajak}
            onChange={(kejadian) => setPajak(kejadian.target.value.replace(/[^0-9.,]/g, '').slice(0, 6))}
          />
          <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
            Pergantian hari usaha
            <select className={kelasIsian} value={jam} onChange={(kejadian) => setJam(Number(kejadian.target.value))}>
              {Array.from({ length: 24 }, (_, i) => (
                <option key={i} value={i}>
                  Pukul {String(i).padStart(2, '0')}.00
                </option>
              ))}
            </select>
            <span className="text-sm font-normal text-stone-500">Nomor pesanan kembali ke 001 pada jam ini, menurut waktu setempat cabang.</span>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
          Teks kepala struk
          <textarea className={`${kelasIsian} min-h-20 py-2`} value={kepala} maxLength={200} onChange={(kejadian) => setKepala(kejadian.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
          Teks kaki struk
          <textarea className={`${kelasIsian} min-h-20 py-2`} value={kaki} maxLength={200} onChange={(kejadian) => setKaki(kejadian.target.value)} />
        </label>
        <PesanGalat pesan={pesan ?? (!pajakSah ? 'Pajak harus angka antara 0 dan 100.' : !warnaSah ? 'Warna harus berbentuk #rrggbb, misalnya #225577.' : null)} />
        <div className="flex items-center gap-4">
          <Tombol ragam="utama" type="submit" disabled={sibuk || !pajakSah || !warnaSah || nama.trim() === ''}>
            {sibuk && <Pemutar />}
            Simpan pengaturan toko
          </Tombol>
          {tersimpan && (
            <span role="status" className="text-sm font-medium text-green-800">
              Tersimpan.
            </span>
          )}
        </div>
      </form>
    </Bagian>
  );
}

// ---------------------------------------------------------------------------
// Cabang
// ---------------------------------------------------------------------------

function LembarCabang({ tokoId, cabang, onTutup, onSimpan }: { tokoId: string; cabang: Cabang | null; onTutup: () => void; onSimpan: () => Promise<void> }) {
  const [nama, setNama] = useState(cabang?.nama ?? '');
  const [alamat, setAlamat] = useState(cabang?.alamat ?? '');
  // Cabang baru: awalan dikosongkan supaya server mengusulkannya dari nama cabang.
  const [kode, setKode] = useState(cabang?.kode ?? '');
  const [zona, setZona] = useState<ZonaWaktu>(cabang?.zona_waktu ?? 'WIB');
  const [aktif, setAktif] = useState(cabang?.aktif ?? true);
  const { sibuk, pesan, jalankan } = useAksi();

  const simpan = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    const isi = { nama: nama.trim(), alamat: alamat.trim(), zona_waktu: zona, aktif, kode };
    const berhasil = await jalankan(async () => {
      if (cabang) pastikan(await supabase.from('cabang').update(isi).eq('id', cabang.id));
      else pastikan(await supabase.from('cabang').insert({ toko_id: tokoId, ...isi }));
      await onSimpan();
    });
    if (berhasil) onTutup();
  };

  return (
    <Lembar judul={cabang ? `Ubah ${cabang.nama}` : 'Cabang baru'} onTutup={onTutup}>
      <form className="flex flex-col gap-4 p-5" onSubmit={(kejadian) => void simpan(kejadian)}>
        <Isian label="Nama cabang" value={nama} maxLength={60} required onChange={(kejadian) => setNama(kejadian.target.value)} />
        <Isian label="Alamat (tampil di struk)" value={alamat} maxLength={200} onChange={(kejadian) => setAlamat(kejadian.target.value)} />
        <Isian
          label="Awalan nomor pesanan"
          bantuan={
            cabang
              ? `Paling banyak 3 huruf atau angka. Nomor pesanan tampil sebagai ${kode ? `${kode}-001` : '001'}. Pesanan lama tidak berubah.`
              : 'Paling banyak 3 huruf atau angka, misalnya K sehingga nomornya K-001. Kosongkan untuk diisi otomatis dari nama cabang.'
          }
          className="w-28 font-mono uppercase"
          value={kode}
          maxLength={3}
          autoCapitalize="characters"
          onChange={(kejadian) => setKode(kejadian.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))}
        />
        <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
          Zona waktu
          <select className={kelasIsian} value={zona} onChange={(kejadian) => setZona(kejadian.target.value as ZonaWaktu)}>
            <option value="WIB">WIB (Jakarta)</option>
            <option value="WITA">WITA (Makassar, Denpasar)</option>
            <option value="WIT">WIT (Jayapura)</option>
          </select>
        </label>
        {cabang && (
          <div>
            <Saklar label="Cabang aktif" nilai={aktif} onUbah={setAktif} />
            {!aktif && <p className="text-sm text-stone-600">Tablet di cabang yang tidak aktif tidak dapat dipakai.</p>}
          </div>
        )}
        <PesanGalat pesan={pesan} />
        <Tombol ragam="utama" type="submit" disabled={sibuk || nama.trim() === ''}>
          {sibuk && <Pemutar />}
          Simpan cabang
        </Tombol>
      </form>
    </Lembar>
  );
}

// ---------------------------------------------------------------------------
// Saluran dan cara bayar: daftar bernama dengan satu baris tetap
// ---------------------------------------------------------------------------

type BarisBernama = { id: string; nama: string; jenis: string; urutan: number; aktif: boolean };

type PropertiDaftar = {
  tokoId: string;
  tabel: 'saluran' | 'cara_bayar';
  judul: string;
  keterangan: string;
  /** Jenis baris yang selalu ada dan tidak dapat dimatikan. */
  jenisTetap: string;
  jenisBaru: string;
  labelTambah: string;
};

function BagianDaftar({ tokoId, tabel, judul, keterangan, jenisTetap, jenisBaru, labelTambah }: PropertiDaftar) {
  const { baris, galat, muat } = useTabel<BarisBernama>(tabel, ['urutan', 'nama']);
  const [dibuka, setDibuka] = useState<BarisBernama | 'baru' | null>(null);
  const [nama, setNama] = useState('');
  const [aktif, setAktif] = useState(true);
  const { sibuk, pesan, jalankan, hapusPesan } = useAksi();

  const buka = (satu: BarisBernama | 'baru') => {
    hapusPesan();
    setNama(satu === 'baru' ? '' : satu.nama);
    setAktif(satu === 'baru' ? true : satu.aktif);
    setDibuka(satu);
  };

  const simpan = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    const berhasil = await jalankan(async () => {
      if (dibuka === 'baru') {
        const urutan = (baris ?? []).reduce((maks, b) => Math.max(maks, b.urutan), -1) + 1;
        pastikan(await supabase.from(tabel).insert({ toko_id: tokoId, nama: nama.trim(), jenis: jenisBaru, urutan }));
      } else if (dibuka) {
        pastikan(await supabase.from(tabel).update({ nama: nama.trim(), aktif }).eq('id', dibuka.id));
      }
      await muat();
    });
    if (berhasil) setDibuka(null);
  };

  const tetap = dibuka !== 'baru' && dibuka?.jenis === jenisTetap;

  return (
    <Bagian judul={judul} keterangan={keterangan} aksi={<Tombol onClick={() => buka('baru')}>{labelTambah}</Tombol>}>
      <PesanGalat pesan={galat} />
      <ul className="flex flex-col gap-2" aria-label={`Daftar ${judul.toLowerCase()}`}>
        {baris === null && !galat && <RangkaBaris jumlah={2} className="rounded-xl border border-stone-200 px-4 py-3" />}
        {(baris ?? []).map((satu) => (
          <li key={satu.id}>
            <button type="button" className={`${barisDaftar} ${satu.aktif ? '' : 'opacity-60'}`} onClick={() => buka(satu)}>
              <span className="text-base font-medium">{satu.nama}</span>
              <span className="text-sm text-stone-600">{satu.jenis === jenisTetap ? 'Selalu aktif' : satu.aktif ? 'Aktif' : 'Dimatikan'}</span>
            </button>
          </li>
        ))}
      </ul>

      {dibuka && (
        <Lembar judul={dibuka === 'baru' ? labelTambah : `Ubah ${dibuka.nama}`} onTutup={() => setDibuka(null)}>
          <form className="flex flex-col gap-4 p-5" onSubmit={(kejadian) => void simpan(kejadian)}>
            <Isian label="Nama" value={nama} maxLength={40} required onChange={(kejadian) => setNama(kejadian.target.value)} />
            {dibuka !== 'baru' && !tetap && <Saklar label="Aktif" nilai={aktif} onUbah={setAktif} />}
            {tetap && <p className="text-sm text-stone-600">Yang ini selalu aktif dan tidak dapat dimatikan; namanya boleh diganti.</p>}
            <PesanGalat pesan={pesan} />
            <Tombol ragam="utama" type="submit" disabled={sibuk || nama.trim() === ''}>
              {sibuk && <Pemutar />}
              Simpan
            </Tombol>
          </form>
        </Lembar>
      )}
    </Bagian>
  );
}

// ---------------------------------------------------------------------------
// Pengguna dan PIN
// ---------------------------------------------------------------------------

const PIN_SAH = /^[0-9]{4,6}$/;

function LembarPengguna({ tokoId, pengguna, cabang, onTutup, onSimpan }: { tokoId: string; pengguna: Pengguna | null; cabang: Cabang[]; onTutup: () => void; onSimpan: () => Promise<void> }) {
  const pemilik = pengguna?.peran === 'pemilik_toko';
  const [nama, setNama] = useState(pengguna?.nama ?? '');
  const [cabangId, setCabangId] = useState(pengguna?.cabang_id ?? cabang[0]?.id ?? '');
  const [aktif, setAktif] = useState(pengguna?.aktif ?? true);
  const [pin, setPin] = useState('');
  const { sibuk, pesan, jalankan } = useAksi();

  const pinWajib = pengguna === null;
  const pinSah = pin === '' ? !pinWajib : PIN_SAH.test(pin);

  const simpan = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    const berhasil = await jalankan(async () => {
      let id = pengguna?.id;
      if (!id) {
        const baru = pastikan(
          await supabase.from('pengguna').insert({ toko_id: tokoId, nama: nama.trim(), peran: 'kasir', cabang_id: cabangId }).select('id').single(),
        );
        id = (baru.data as { id: string }).id;
      } else if (!pemilik) {
        pastikan(await supabase.from('pengguna').update({ nama: nama.trim(), cabang_id: cabangId, aktif }).eq('id', id));
      }
      if (pin !== '') pastikan(await supabase.rpc('atur_pin', { p_pengguna_id: id, p_pin: pin }));
      await onSimpan();
    });
    if (berhasil) onTutup();
  };

  return (
    <Lembar judul={pengguna ? `Ubah ${pengguna.nama}` : 'Kasir baru'} onTutup={onTutup}>
      <form className="flex flex-col gap-4 p-5" onSubmit={(kejadian) => void simpan(kejadian)}>
        {pemilik ? (
          <p className="text-base text-stone-700">Pemilik toko. Di sini hanya PIN-nya yang dapat diganti.</p>
        ) : (
          <>
            <Isian label="Nama kasir" value={nama} maxLength={40} required onChange={(kejadian) => setNama(kejadian.target.value)} />
            <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
              Cabang
              <select className={kelasIsian} value={cabangId} onChange={(kejadian) => setCabangId(kejadian.target.value)}>
                {cabang.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nama}
                  </option>
                ))}
              </select>
            </label>
            {pengguna && <Saklar label="Kasir aktif" nilai={aktif} onUbah={setAktif} />}
          </>
        )}
        <Isian
          label={pinWajib ? 'PIN (4 sampai 6 angka)' : 'PIN baru (kosongkan bila tidak diganti)'}
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={pin}
          onChange={(kejadian) => setPin(kejadian.target.value.replace(/\D/g, '').slice(0, 6))}
        />
        <PesanGalat pesan={pesan ?? (pin !== '' && !pinSah ? 'PIN harus 4 sampai 6 angka.' : null)} />
        <Tombol ragam="utama" type="submit" disabled={sibuk || !pinSah || (!pemilik && (nama.trim() === '' || cabangId === ''))}>
          {sibuk && <Pemutar />}
          Simpan
        </Tombol>
      </form>
    </Lembar>
  );
}

// ---------------------------------------------------------------------------
// Akun pemilik toko: ganti kata sandi
// ---------------------------------------------------------------------------

const PANJANG_SANDI_MIN = 8;

/** Hanya tampil saat pemilik toko masuk dengan akunnya sendiri, bukan lewat PIN di tablet cabang. */
function BagianAkun() {
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [tersimpan, setTersimpan] = useState(false);
  const { sibuk, pesan, jalankan } = useAksi();

  const terlaluPendek = baru !== '' && baru.length < PANJANG_SANDI_MIN;
  const tidakSama = ulang !== '' && baru !== ulang;
  const siap = baru.length >= PANJANG_SANDI_MIN && baru === ulang;

  const simpan = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    setTersimpan(false);
    const berhasil = await jalankan(async () => {
      pastikan(await supabase.auth.updateUser({ password: baru }));
    });
    if (berhasil) {
      setBaru('');
      setUlang('');
    }
    setTersimpan(berhasil);
  };

  return (
    <Bagian judul="Akun" keterangan="Kata sandi untuk masuk sebagai pemilik toko. PIN di tablet diatur di bagian Pengguna dan PIN.">
      <form className="flex flex-col gap-4" onSubmit={(kejadian) => void simpan(kejadian)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Isian
            label="Kata sandi baru"
            bantuan={`Minimal ${PANJANG_SANDI_MIN} karakter.`}
            type="password"
            autoComplete="new-password"
            value={baru}
            onChange={(kejadian) => setBaru(kejadian.target.value)}
          />
          <Isian
            label="Ulangi kata sandi baru"
            type="password"
            autoComplete="new-password"
            value={ulang}
            onChange={(kejadian) => setUlang(kejadian.target.value)}
          />
        </div>
        <PesanGalat
          pesan={
            pesan ??
            (terlaluPendek
              ? `Kata sandi minimal ${PANJANG_SANDI_MIN} karakter.`
              : tidakSama
                ? 'Kedua kata sandi belum sama.'
                : null)
          }
        />
        <div className="flex items-center gap-4">
          <Tombol ragam="utama" type="submit" disabled={sibuk || !siap}>
            {sibuk && <Pemutar />}
            Ganti kata sandi
          </Tombol>
          {tersimpan && (
            <span role="status" className="text-sm font-medium text-green-800">
              Kata sandi diganti. Pakai kata sandi baru saat masuk berikutnya.
            </span>
          )}
        </div>
      </form>
    </Bagian>
  );
}

// ---------------------------------------------------------------------------
// Layar
// ---------------------------------------------------------------------------

/** Pengaturan toko: toko, cabang, saluran, cara bayar, pengguna dan PIN, serta tablet. */
export function LayarPengaturan() {
  const { keadaan } = useSesi();
  const toko = 'toko' in keadaan ? keadaan.toko : null;
  const cabang = useTabel<Cabang>('cabang', ['nama']);
  const pengguna = useTabel<Pengguna>('pengguna', ['peran', 'nama']);
  const [cabangDibuka, setCabangDibuka] = useState<Cabang | 'baru' | null>(null);
  const [penggunaDibuka, setPenggunaDibuka] = useState<Pengguna | 'baru' | null>(null);

  if (!toko) return null;
  const namaCabang = (id: string | null) => cabang.baris?.find((c) => c.id === id)?.nama ?? '';
  const cabangAktif = (cabang.baris ?? []).filter((c) => c.aktif);

  return (
    <div className="kaca mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold">Pengaturan</h1>

      <BagianToko key={toko.id} toko={toko} />
      {keadaan.jenis === 'pemilik' && <BagianAkun />}

      <Bagian judul="Cabang" aksi={<Tombol onClick={() => setCabangDibuka('baru')}>Tambah cabang</Tombol>}>
        <PesanGalat pesan={cabang.galat} />
        <ul className="flex flex-col gap-2" aria-label="Daftar cabang">
          {cabang.baris === null && !cabang.galat && <RangkaBaris jumlah={2} className="rounded-xl border border-stone-200 px-4 py-3" />}
          {(cabang.baris ?? []).map((satu) => (
            <li key={satu.id}>
              <button type="button" className={`${barisDaftar} ${satu.aktif ? '' : 'opacity-60'}`} onClick={() => setCabangDibuka(satu)}>
                <span className="min-w-0">
                  <span className="block text-base font-medium">{satu.nama}</span>
                  <span className="block truncate text-sm text-stone-600">{satu.alamat || 'Alamat belum diisi'}</span>
                </span>
                <span className="shrink-0 text-sm text-stone-600">
                  {satu.kode ? `${satu.kode}-001 · ` : ''}
                  {satu.zona_waktu}
                  {satu.aktif ? '' : ' · Tidak aktif'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Bagian>

      <BagianDaftar
        tokoId={toko.id}
        tabel="saluran"
        judul="Saluran penjualan"
        keterangan="Langsung untuk pelanggan di kasir; sisanya layanan pesan-antar dengan harga khususnya sendiri."
        jenisTetap="langsung"
        jenisBaru="pesan_antar"
        labelTambah="Tambah layanan pesan-antar"
      />
      <BagianDaftar
        tokoId={toko.id}
        tabel="cara_bayar"
        judul="Cara bayar"
        keterangan="Tunai selalu ada. Tambahkan cara bayar non-tunai yang diterima toko, misalnya Transfer."
        jenisTetap="tunai"
        jenisBaru="non_tunai"
        labelTambah="Tambah cara bayar"
      />

      <Bagian
        judul="Pengguna dan PIN"
        keterangan="Kasir membuka tablet cabangnya dengan PIN. PIN pemilik toko membuka layar ini dari tablet."
        aksi={
          <Tombol onClick={() => setPenggunaDibuka('baru')} disabled={cabangAktif.length === 0}>
            Tambah kasir
          </Tombol>
        }
      >
        <PesanGalat pesan={pengguna.galat} />
        <ul className="flex flex-col gap-2" aria-label="Daftar pengguna">
          {pengguna.baris === null && !pengguna.galat && <RangkaBaris jumlah={2} className="rounded-xl border border-stone-200 px-4 py-3" />}
          {(pengguna.baris ?? []).map((satu) => (
            <li key={satu.id}>
              <button type="button" className={`${barisDaftar} ${satu.aktif ? '' : 'opacity-60'}`} onClick={() => setPenggunaDibuka(satu)}>
                <span className="text-base font-medium">{satu.nama}</span>
                <span className="text-sm text-stone-600">
                  {satu.peran === 'pemilik_toko' ? 'Pemilik toko' : `Kasir · ${namaCabang(satu.cabang_id)}`}
                  {satu.aktif ? '' : ' · Tidak aktif'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Bagian>

      <div className="rounded-2xl bg-white p-4 shadow-sm sm:p-5">
        <BagianTablet tokoId={toko.id} cabang={cabangAktif} />
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm sm:p-5">
        <BagianMeja tokoId={toko.id} namaToko={toko.nama} cabang={cabangAktif} onCabangBerubah={cabang.muat} />
      </div>

      {cabangDibuka && (
        <LembarCabang tokoId={toko.id} cabang={cabangDibuka === 'baru' ? null : cabangDibuka} onTutup={() => setCabangDibuka(null)} onSimpan={cabang.muat} />
      )}
      {penggunaDibuka && (
        <LembarPengguna
          tokoId={toko.id}
          pengguna={penggunaDibuka === 'baru' ? null : penggunaDibuka}
          cabang={cabangAktif}
          onTutup={() => setPenggunaDibuka(null)}
          onSimpan={pengguna.muat}
        />
      )}
    </div>
  );
}
