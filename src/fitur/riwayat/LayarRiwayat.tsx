import { useEffect, useMemo, useState } from 'react';
import type { Cabang, Pesanan, StatusPesanan, Toko } from '../../data/jenis';
import { batalkanPesanan, ubahStatusPesanan } from '../../data/pesanan';
import { supabase } from '../../data/supabase';
import { nomorTampil, formatRupiah } from '../../lib/format';
import { hariUsaha } from '../../lib/hariUsaha';
import { pesanGalat } from '../../lib/pesanGalat';
import { useSesi } from '../../sesi/Sesi';
import { Lembar } from '../../ui/Lembar';
import { PapanPin } from '../../ui/PapanPin';
import { useHariUsaha, usePesanan } from '../pesanan/usePesanan';
import { Struk } from './Struk';
import { Pemutar, Rangka, RangkaBaris } from '../../ui/Rangka';

const NAMA_STATUS: Record<StatusPesanan, string> = {
  sedang_dibuat: 'Sedang dibuat',
  siap_diambil: 'Siap diambil',
  sudah_diambil: 'Sudah diambil',
  dibatalkan: 'Dibatalkan',
};

const ZONA: Record<Cabang['zona_waktu'], string> = { WIB: 'Asia/Jakarta', WITA: 'Asia/Makassar', WIT: 'Asia/Jayapura' };

function jam(waktu: string, cabang: Cabang): string {
  return new Date(waktu).toLocaleTimeString('id-ID', { timeZone: ZONA[cabang.zona_waktu], hour: '2-digit', minute: '2-digit' });
}

type PropertiRincian = {
  toko: Toko;
  cabang: Cabang;
  pesanan: Pesanan;
  hariIni: boolean;
  onTutup: () => void;
  onBerubah: () => Promise<void>;
};

/** Rincian satu pesanan: struk, perubahan status oleh kasir, dan pembatalan oleh pemilik toko. */
function LembarPesanan({ toko, cabang, pesanan, hariIni, onTutup, onBerubah }: PropertiRincian) {
  const { keadaan, sesiKasir, sesiPemilik, bolehPemilik, bukaWewenang, kunciPemilik, pemilikToko } = useSesi();
  const diTablet = keadaan.jenis === 'tablet';
  const [membatalkan, setMembatalkan] = useState(false);
  const [alasan, setAlasan] = useState('');
  const [pesan, setPesan] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const tutup = () => {
    // Wewenang pemilik yang dibuka hanya untuk pembatalan ini dikunci lagi.
    if (diTablet && membatalkan) kunciPemilik();
    onTutup();
  };

  const jalankan = async (aksi: () => Promise<void>, lalu?: () => void) => {
    setSibuk(true);
    setPesan(null);
    try {
      await aksi();
      await onBerubah();
      lalu?.();
    } catch (kesalahan) {
      setPesan(pesanGalat(kesalahan));
    } finally {
      setSibuk(false);
    }
  };

  const batal = pesanan.status === 'dibatalkan';
  const bolehUbahStatus = diTablet && sesiKasir && !batal && (hariIni || bolehPemilik);

  return (
    <Lembar judul={`Pesanan ${nomorTampil(pesanan)}`} onTutup={tutup} lebar="lebar">
      <div className="grid gap-6 p-5 md:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex justify-center">
          <Struk toko={toko} cabang={cabang} pesanan={pesanan} />
        </div>

        <div className="flex flex-col gap-5">
          <div>
            <p className="text-sm text-stone-600">Status</p>
            <p className={`text-2xl font-semibold ${batal ? 'text-red-700' : ''}`}>{NAMA_STATUS[pesanan.status]}</p>
            {batal && <p className="mt-1 text-base text-stone-700">Alasan: {pesanan.alasan_batal}</p>}
          </div>

          <p role="alert" className="min-h-6 text-base font-medium text-red-700">
            {pesan}
          </p>

          {bolehUbahStatus && !membatalkan && (
            <div>
              <p className="text-base font-semibold">Ubah status</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(['sedang_dibuat', 'siap_diambil', 'sudah_diambil'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={pesanan.status === status}
                    disabled={sibuk || pesanan.status === status}
                    className={`min-h-14 rounded-xl border-2 px-4 text-base font-semibold ${
                      pesanan.status === status ? 'border-utama bg-utama text-utama-teks' : 'border-stone-300 bg-white'
                    }`}
                    onClick={() => void jalankan(() => ubahStatusPesanan(sesiKasir.token, pesanan.id, status))}
                  >
                    {NAMA_STATUS[status]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!batal && !membatalkan && (
            <button
              type="button"
              className="min-h-14 self-start rounded-xl border-2 border-red-300 px-5 text-base font-semibold text-red-800"
              onClick={() => {
                setMembatalkan(true);
                setPesan(null);
              }}
            >
              Batalkan pesanan
            </button>
          )}

          {membatalkan && !bolehPemilik && (
            <div className="rounded-2xl bg-stone-100 p-4">
              {pemilikToko ? (
                <PapanPin
                  judul="Pembatalan hanya oleh pemilik toko"
                  keterangan={`Masukkan PIN ${pemilikToko.nama}`}
                  onKirim={bukaWewenang}
                  onBatal={() => setMembatalkan(false)}
                  labelBatal="Tidak jadi"
                />
              ) : (
                <p className="text-stone-700">Toko ini belum punya pemilik toko yang aktif.</p>
              )}
            </div>
          )}

          {membatalkan && bolehPemilik && (
            <form
              className="flex flex-col gap-3"
              onSubmit={(kejadian) => {
                kejadian.preventDefault();
                void jalankan(
                  () => batalkanPesanan(pesanan.id, alasan, diTablet ? (sesiPemilik?.token ?? null) : null),
                  () => {
                    if (diTablet) kunciPemilik();
                    setMembatalkan(false);
                    setAlasan('');
                  },
                );
              }}
            >
              <label className="flex flex-col gap-2">
                <span className="text-base font-semibold">Alasan pembatalan</span>
                <textarea
                  className="min-h-24 rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:border-utama"
                  value={alasan}
                  maxLength={300}
                  required
                  onChange={(kejadian) => setAlasan(kejadian.target.value)}
                />
              </label>
              <p className="text-sm text-stone-600">
                Pesanan tetap tersimpan tetapi dikeluarkan dari penjualan. Pengembalian uang dilakukan di luar aplikasi.
              </p>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="min-h-14 flex-1 rounded-xl bg-red-700 px-5 text-base font-semibold text-white disabled:opacity-50"
                  disabled={sibuk || alasan.trim().length === 0}
                >
                  {sibuk && <Pemutar />}
                  Ya, batalkan pesanan ini
                </button>
                <button
                  type="button"
                  className="min-h-14 rounded-xl border-2 border-stone-300 px-5 text-base font-semibold"
                  onClick={() => {
                    if (diTablet) kunciPemilik();
                    setMembatalkan(false);
                  }}
                >
                  Tidak jadi
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </Lembar>
  );
}

/**
 * Riwayat pesanan. Di tablet cabang: pesanan hari ini di cabang itu. Di akun pemilik toko:
 * cabang dan tanggal mana pun, termasuk dari ponsel.
 */
export function LayarRiwayat() {
  const { keadaan } = useSesi();
  const diTablet = keadaan.jenis === 'tablet';
  const toko = 'toko' in keadaan ? keadaan.toko : null;

  const [daftarCabang, setDaftarCabang] = useState<Cabang[]>([]);
  const [cabangId, setCabangId] = useState<string | null>(diTablet ? keadaan.cabang.id : null);
  const [tanggal, setTanggal] = useState<string | null>(null);
  const [cari, setCari] = useState('');
  const [dibukaId, setDibukaId] = useState<string | null>(null);
  const [galatCabang, setGalatCabang] = useState<string | null>(null);

  useEffect(() => {
    if (diTablet) return;
    void supabase
      .from('cabang')
      .select('*')
      .order('nama')
      .then(({ data, error }) => {
        if (error) return setGalatCabang(pesanGalat(error));
        const semua = (data ?? []) as Cabang[];
        setDaftarCabang(semua);
        setCabangId((lama) => lama ?? semua[0]?.id ?? null);
      });
  }, [diTablet]);

  const cabang = diTablet ? keadaan.cabang : (daftarCabang.find((c) => c.id === cabangId) ?? null);
  const hariIni = useHariUsaha(toko ?? ({ jam_ganti_hari: 4 } as Toko), cabang);
  const hari = diTablet ? hariIni : (tanggal ?? hariIni);
  const { pesanan, galat, muatUlang } = usePesanan(cabang?.id ?? null, hari, hari === hariIni);

  const tampil = useMemo(() => {
    const kata = cari.trim();
    const semua = [...(pesanan ?? [])].reverse();
    if (!kata) return semua;
    const angka = Number(kata);
    return semua.filter((p) => (Number.isInteger(angka) && p.nomor === angka) || nomorTampil(p).includes(kata));
  }, [pesanan, cari]);

  if (!toko) return null;

  const sah = (pesanan ?? []).filter((p) => p.status !== 'dibatalkan');
  const dibuka = (pesanan ?? []).find((p) => p.id === dibukaId) ?? null;
  const isian = 'min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-base outline-none focus:border-utama';

  return (
    <div className="kaca mx-auto flex h-full max-w-4xl flex-col p-4 sm:p-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold">Riwayat</h1>
          {pesanan === null ? (
            <Rangka className="mt-1 h-5 w-44" />
          ) : (
            <p className="text-sm text-stone-600" data-testid="ringkas-riwayat">
              {`${sah.length} pesanan · ${formatRupiah(sah.reduce((jumlah, p) => jumlah + p.total, 0))}`}
              {pesanan.length > sah.length ? ` · ${pesanan.length - sah.length} dibatalkan` : ''}
            </p>
          )}
        </div>
        {!diTablet && (
          <>
            <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
              Cabang
              <select className={isian} value={cabangId ?? ''} onChange={(kejadian) => setCabangId(kejadian.target.value)}>
                {daftarCabang.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nama}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
              Tanggal
              <input
                className={isian}
                type="date"
                value={hari ?? ''}
                max={cabang ? hariUsaha(new Date(), cabang.zona_waktu, toko.jam_ganti_hari) : undefined}
                onChange={(kejadian) => setTanggal(kejadian.target.value || null)}
              />
            </label>
          </>
        )}
        <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
          Cari nomor
          <input
            className={`${isian} w-32`}
            inputMode="numeric"
            value={cari}
            onChange={(kejadian) => setCari(kejadian.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </label>
      </div>

      {(galat || galatCabang) && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {galat ?? galatCabang}
        </p>
      )}

      {pesanan !== null && tampil.length === 0 ? (
        <p className="mt-6 text-stone-600">{cari ? 'Tidak ada pesanan dengan nomor itu.' : 'Belum ada pesanan pada hari ini.'}</p>
      ) : (
        <ul className="mt-4 flex min-h-0 flex-1 flex-col gap-2 overflow-auto" aria-label="Daftar pesanan">
          {pesanan === null && !galat && <RangkaBaris jumlah={6} />}
          {tampil.map((satu) => (
            <li key={satu.id}>
              <button
                type="button"
                className="flex w-full items-center gap-4 rounded-2xl bg-white px-4 py-3 text-left shadow-sm active:bg-stone-200"
                onClick={() => setDibukaId(satu.id)}
              >
                <span className="min-w-16 shrink-0 text-3xl font-bold tabular-nums">{nomorTampil(satu)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium">
                    {satu.baris.map((b) => `${b.jumlah}x ${b.nama_menu}`).join(', ')}
                  </span>
                  <span className="block text-sm text-stone-600">
                    {cabang ? jam(satu.dibuat_pada, cabang) : ''} · {satu.nama_meja ? `${satu.nama_meja} · ` : ''}
                    {satu.nama_kasir} ·{' '}
                    {satu.pembayaran?.nama_cara_bayar ?? satu.nama_saluran}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`block text-lg font-semibold tabular-nums ${satu.status === 'dibatalkan' ? 'text-stone-400 line-through' : ''}`}>
                    {formatRupiah(satu.total)}
                  </span>
                  <span className={`block text-sm ${satu.status === 'dibatalkan' ? 'font-semibold text-red-700' : 'text-stone-600'}`}>
                    {NAMA_STATUS[satu.status]}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {dibuka && cabang && (
        <LembarPesanan
          toko={toko}
          cabang={cabang}
          pesanan={dibuka}
          hariIni={hari === hariIni}
          onTutup={() => setDibukaId(null)}
          onBerubah={muatUlang}
        />
      )}
    </div>
  );
}
