import { useEffect, useState } from 'react';
import type { Pesanan, StatusPesanan } from '../../data/jenis';
import { ubahStatusPesanan } from '../../data/pesanan';
import { nomorTampil } from '../../lib/format';
import { pesanGalat } from '../../lib/pesanGalat';
import { useSesi } from '../../sesi/Sesi';
import { useHariUsaha, usePesanan } from './usePesanan';
import { RangkaPesanan } from '../../ui/Rangka';
import { KolomMenungguBayar, useMandiriMenunggu } from './MenungguBayar';

type StatusAktif = Exclude<StatusPesanan, 'dibatalkan'>;
type Urungan = { pesanan: Pesanan; kembaliKe: StatusAktif };

const LAMA_URUNGKAN = 8_000;

function lamaMenunggu(sejak: string, kini: number): string {
  const menit = Math.max(0, Math.floor((kini - new Date(sejak).getTime()) / 60_000));
  if (menit < 1) return 'baru saja';
  if (menit < 60) return `${menit} mnt`;
  return `${Math.floor(menit / 60)} jam ${menit % 60} mnt`;
}

function Kartu({ pesanan, kini, label, onKetuk, sibuk }: { pesanan: Pesanan; kini: number; label: string; onKetuk: () => void; sibuk: boolean }) {
  // Baris yang panjang dipotong dengan "…" supaya kartu tetap ringkas; mengetuk daftar barang
  // menampilkan semuanya, karena barista tetap perlu bisa membaca seluruh pilihannya.
  const [lengkap, setLengkap] = useState(false);
  return (
    <li className="flex min-w-0 flex-col rounded-2xl bg-white p-4 shadow-sm" aria-label={`Pesanan ${nomorTampil(pesanan)}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-5xl font-bold leading-none tabular-nums">{nomorTampil(pesanan)}</p>
          {pesanan.nama_meja && (
            <p className="mt-2 inline-block rounded-md bg-utama px-2 py-1 text-sm font-semibold text-utama-teks">{pesanan.nama_meja}</p>
          )}
          {pesanan.jenis_saluran === 'pesan_antar' && (
            <p className="mt-2 inline-block rounded-md bg-stone-900 px-2 py-1 text-sm font-semibold text-white">
              {pesanan.nama_saluran}
              {pesanan.nomor_pesanan_layanan ? ` ${pesanan.nomor_pesanan_layanan}` : ''}
            </p>
          )}
        </div>
        <p className="shrink-0 text-sm text-stone-600">
          {lamaMenunggu(pesanan.status === 'siap_diambil' && pesanan.jadi_pada ? pesanan.jadi_pada : pesanan.dibuat_pada, kini)}
        </p>
      </div>
      <ul
        className="mt-3 mb-4 flex cursor-pointer flex-col gap-1 text-base"
        aria-label={lengkap ? 'Isi pesanan, ketuk untuk meringkas' : 'Isi pesanan, ketuk untuk melihat semuanya'}
        onClick={() => setLengkap((lama) => !lama)}
      >
        {pesanan.baris.map((baris) => {
          const pilihan = baris.pilihan.map((p) => p.nama).join(', ');
          return (
            <li key={baris.id} className="min-w-0">
              <p className={lengkap ? '' : 'truncate'} title={`${baris.jumlah}x ${baris.nama_menu}${pilihan ? ` (${pilihan})` : ''}`}>
                <span className="font-semibold">
                  {baris.jumlah}x {baris.nama_menu}
                </span>
                {pilihan && <span className="text-stone-600"> ({pilihan})</span>}
              </p>
              {baris.catatan && (
                <p className={`text-sm font-medium text-amber-800 ${lengkap ? '' : 'truncate'}`}>Catatan: {baris.catatan}</p>
              )}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        // mt-auto: kartu dalam satu baris sama tinggi, jadi tombolnya selalu sejajar di dasar kartu.
        className="mt-auto min-h-14 w-full rounded-xl bg-utama text-lg font-semibold text-utama-teks disabled:opacity-50"
        disabled={sibuk}
        onClick={onKetuk}
      >
        {label}
      </button>
    </li>
  );
}

/** Dua kolom pesanan hari ini: sedang dibuat dan siap diambil. Diperbarui seketika di semua tablet cabang. */
export function LayarPesanan() {
  const { keadaan, sesiKasir } = useSesi();
  const diTablet = keadaan.jenis === 'tablet';
  const hari = useHariUsaha(diTablet ? keadaan.toko : ({ jam_ganti_hari: 4 } as never), diTablet ? keadaan.cabang : null);
  const { pesanan, galat, muatUlang } = usePesanan(diTablet ? keadaan.cabang.id : null, hari);
  const mandiri = useMandiriMenunggu(diTablet ? keadaan.cabang.id : null);
  const [kini, setKini] = useState(() => Date.now());
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);
  const [urungan, setUrungan] = useState<Urungan | null>(null);

  useEffect(() => {
    const pengatur = window.setInterval(() => setKini(Date.now()), 30_000);
    return () => window.clearInterval(pengatur);
  }, []);

  useEffect(() => {
    if (!urungan) return;
    const pengatur = window.setTimeout(() => setUrungan(null), LAMA_URUNGKAN);
    return () => window.clearTimeout(pengatur);
  }, [urungan]);

  if (!diTablet || !sesiKasir) return null;

  const ubah = async (satu: Pesanan, tujuan: StatusAktif, bisaDiurungkan: boolean) => {
    setSibuk(satu.id);
    setPesan(null);
    try {
      await ubahStatusPesanan(sesiKasir.token, satu.id, tujuan);
      setUrungan(bisaDiurungkan ? { pesanan: satu, kembaliKe: satu.status as StatusAktif } : null);
      await muatUlang();
    } catch (kesalahan) {
      setPesan(pesanGalat(kesalahan));
      await muatUlang();
    } finally {
      setSibuk(null);
    }
  };

  // Kolom pembayaran hanya tampil di cabang yang membuka pesan sendiri, atau selama masih ada yang menunggu.
  const adaMandiri = keadaan.cabang.pesan_sendiri || mandiri.daftar.length > 0;
  const dibuat = (pesanan ?? []).filter((p) => p.status === 'sedang_dibuat');
  const siap = (pesanan ?? []).filter((p) => p.status === 'siap_diambil');

  const kolom = (judul: string, daftar: Pesanan[], kosong: string, label: string, tujuan: StatusAktif) => (
    <section className="flex min-h-0 flex-col" aria-label={judul}>
      <h2 className="kaca kaca-rapat mx-4 mt-4 w-fit px-4 py-2 text-xl font-semibold">
        {judul} <span className="font-normal text-stone-500">({daftar.length})</span>
      </h2>
      {daftar.length === 0 ? (
        <p className="kaca kaca-rapat m-4 w-fit px-4 py-2 text-stone-600">{kosong}</p>
      ) : (
        <ul className="grid min-h-0 flex-1 auto-rows-min gap-3 overflow-auto p-4 xl:grid-cols-2">
          {daftar.map((satu) => (
            <Kartu key={satu.id} pesanan={satu} kini={kini} label={label} sibuk={sibuk === satu.id} onKetuk={() => void ubah(satu, tujuan, true)} />
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="relative flex h-full flex-col">
      {(galat || pesan) && (
        <p role="alert" className="bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {pesan ?? galat}
        </p>
      )}
      {pesanan === null && !galat ? (
        <RangkaPesanan />
      ) : (
        <div className={`grid min-h-0 flex-1 grid-cols-1 divide-stone-200 md:divide-x ${adaMandiri ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
          {adaMandiri && (
            <KolomMenungguBayar
              token={sesiKasir.token}
              daftar={mandiri.daftar}
              kini={kini}
              onBerubah={async () => {
                await Promise.all([mandiri.muatUlang(), muatUlang()]);
              }}
            />
          )}
          {kolom('Sedang dibuat', dibuat, 'Tidak ada pesanan yang sedang dibuat.', 'Jadi', 'siap_diambil')}
          {kolom('Siap diambil', siap, 'Belum ada pesanan yang siap diambil.', 'Sudah diambil', 'sudah_diambil')}
        </div>
      )}

      {urungan && (
        <div
          role="status"
          className="absolute inset-x-0 bottom-4 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-4 rounded-2xl bg-stone-900 px-5 py-3 text-white shadow-lg"
        >
          <span className="text-base">
            Pesanan {nomorTampil(urungan.pesanan)}{' '}
            {urungan.kembaliKe === 'sedang_dibuat' ? 'ditandai jadi' : 'ditandai sudah diambil'}.
          </span>
          <button
            type="button"
            className="min-h-11 rounded-lg bg-white px-4 text-base font-semibold text-stone-900"
            onClick={() => void ubah({ ...urungan.pesanan, status: urungan.kembaliKe }, urungan.kembaliKe, false)}
          >
            Urungkan
          </button>
        </div>
      )}
    </div>
  );
}
