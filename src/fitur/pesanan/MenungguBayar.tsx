import { useCallback, useEffect, useState } from 'react';
import type { CaraBayar } from '../../data/jenis';
import { konfirmasiBayarMandiri, muatMandiriMenunggu, pantauMandiri, tolakPesananMandiri, type MandiriMenunggu } from '../../data/pesanSendiri';
import { supabase } from '../../data/supabase';
import { formatRupiah } from '../../lib/format';
import { pesanGalat } from '../../lib/pesanGalat';
import { IsianRupiah, Isian, PesanGalat } from '../../ui/Formulir';
import { Lembar } from '../../ui/Lembar';
import { Pemutar } from '../../ui/Rangka';

const JEDA_CADANGAN = 20_000;

/** Pesan sendiri yang menunggu pembayaran di sebuah cabang, diperbarui seketika. */
export function useMandiriMenunggu(cabangId: string | null) {
  const [daftar, setDaftar] = useState<MandiriMenunggu[]>([]);
  const muat = useCallback(async () => {
    if (!cabangId) return;
    try {
      setDaftar(await muatMandiriMenunggu(cabangId));
    } catch {
      // Dicoba lagi oleh muat ulang berkala.
    }
  }, [cabangId]);
  useEffect(() => {
    void muat();
    if (!cabangId) return;
    const berhenti = pantauMandiri(cabangId, () => void muat());
    const pengatur = window.setInterval(() => void muat(), JEDA_CADANGAN);
    return () => {
      berhenti();
      window.clearInterval(pengatur);
    };
  }, [cabangId, muat]);
  return { daftar, muatUlang: muat };
}

type PropertiLembar = { token: string; pesanan: MandiriMenunggu; onTutup: () => void; onSelesai: () => Promise<void> };

/** Kasir menyatakan sebuah pesan sendiri sudah dibayar, dengan cara bayar yang dipakai pelanggan. */
function LembarKonfirmasi({ token, pesanan, onTutup, onSelesai }: PropertiLembar) {
  const [caraBayar, setCaraBayar] = useState<CaraBayar[] | null>(null);
  const [dipilih, setDipilih] = useState<CaraBayar | null>(null);
  const [uang, setUang] = useState<number | null>(null);
  const [referensi, setReferensi] = useState('');
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<string | null>(null);

  useEffect(() => {
    void supabase
      .from('cara_bayar')
      .select('id, nama, jenis, urutan')
      .eq('aktif', true)
      .order('urutan')
      .order('nama')
      .then(({ data, error }) => {
        if (error) return setPesan(pesanGalat(error));
        const semua = (data ?? []) as CaraBayar[];
        setCaraBayar(semua);
        // QRIS adalah cara yang diharapkan untuk pesan sendiri, jadi dipilihkan lebih dulu.
        setDipilih(semua.find((c) => c.nama.toLowerCase() === 'qris') ?? semua.find((c) => c.jenis === 'non_tunai') ?? semua[0] ?? null);
      });
  }, []);

  const tunai = dipilih?.jenis === 'tunai';
  const kurang = tunai && (uang === null || uang < pesanan.total);

  const jalankan = async (aksi: () => Promise<void>) => {
    setSibuk(true);
    setPesan(null);
    try {
      await aksi();
      await onSelesai();
      onTutup();
    } catch (kesalahan) {
      setPesan(pesanGalat(kesalahan));
      setSibuk(false);
    }
  };

  return (
    <Lembar judul={`Pembayaran ${pesanan.nama_meja} · ${pesanan.kode}`} onTutup={sibuk ? () => undefined : onTutup}>
      <div className="flex flex-col gap-4 p-5">
        <div>
          <p className="text-sm text-stone-600">Total yang harus dibayar</p>
          <p className="text-4xl font-bold tabular-nums">{formatRupiah(pesanan.total)}</p>
        </div>
        <div>
          <p className="text-base font-semibold">Cara bayar</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(caraBayar ?? []).map((satu) => (
              <button
                key={satu.id}
                type="button"
                aria-pressed={satu.id === dipilih?.id}
                disabled={sibuk}
                className={`min-h-14 rounded-xl border-2 px-5 text-base font-semibold ${
                  satu.id === dipilih?.id ? 'border-utama bg-utama text-utama-teks' : 'border-stone-300 bg-white'
                }`}
                onClick={() => setDipilih(satu)}
              >
                {satu.nama}
              </button>
            ))}
          </div>
        </div>
        {tunai ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-40 flex-1">
              <IsianRupiah label="Uang diterima (Rp)" nilai={uang} onUbah={setUang} />
            </div>
            <button type="button" className="min-h-12 rounded-xl border-2 border-stone-300 bg-white px-4 text-base font-semibold" onClick={() => setUang(pesanan.total)}>
              Uang pas
            </button>
            {!kurang && uang !== null && <p className="w-full text-base">Kembalian {formatRupiah(uang - pesanan.total)}</p>}
          </div>
        ) : (
          <Isian label="Nomor referensi (boleh kosong)" value={referensi} maxLength={60} onChange={(kejadian) => setReferensi(kejadian.target.value)} />
        )}
        <PesanGalat pesan={pesan} />
        <button
          type="button"
          className="min-h-14 rounded-xl bg-utama px-5 text-lg font-semibold text-utama-teks disabled:opacity-50"
          disabled={sibuk || !dipilih || kurang}
          onClick={() =>
            dipilih &&
            void jalankan(() =>
              konfirmasiBayarMandiri({ token, id: pesanan.id, caraBayarId: dipilih.id, uangDiterima: tunai ? uang : null, nomorReferensi: tunai ? '' : referensi }),
            )
          }
        >
          {sibuk && <Pemutar />}
          Sudah dibayar
        </button>
        <button
          type="button"
          className="min-h-12 rounded-xl border-2 border-red-300 px-5 text-base font-semibold text-red-800 disabled:opacity-50"
          disabled={sibuk}
          onClick={() => void jalankan(() => tolakPesananMandiri(token, pesanan.id))}
        >
          Tidak jadi
        </button>
      </div>
    </Lembar>
  );
}

function menit(sejak: string, kini: number): string {
  const lama = Math.max(0, Math.floor((kini - new Date(sejak).getTime()) / 60_000));
  return lama < 1 ? 'baru saja' : `${lama} mnt`;
}

/** Kolom "Menunggu pembayaran" di layar Pesanan: pesan sendiri yang belum boleh dibuat barista. */
export function KolomMenungguBayar({ token, daftar, kini, onBerubah }: { token: string; daftar: MandiriMenunggu[]; kini: number; onBerubah: () => Promise<void> }) {
  const [dibukaId, setDibukaId] = useState<string | null>(null);
  const dibuka = daftar.find((satu) => satu.id === dibukaId) ?? null;
  return (
    <section className="flex min-h-0 flex-col" aria-label="Menunggu pembayaran">
      <h2 className="kaca kaca-rapat mx-4 mt-4 w-fit px-4 py-2 text-xl font-semibold">
        Menunggu pembayaran <span className="font-normal text-stone-500">({daftar.length})</span>
      </h2>
      {daftar.length === 0 ? (
        <p className="kaca kaca-rapat m-4 w-fit px-4 py-2 text-stone-600">Tidak ada pesan sendiri yang menunggu.</p>
      ) : (
        <ul className="grid min-h-0 flex-1 auto-rows-min gap-3 overflow-auto p-4">
          {daftar.map((satu) => (
            <li key={satu.id} className="flex min-w-0 flex-col rounded-2xl bg-white p-4 shadow-sm" aria-label={`Pesan sendiri ${satu.kode}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-2xl font-bold leading-tight">{satu.nama_meja}</p>
                  <p className="text-lg font-semibold tracking-widest text-stone-600">{satu.kode}</p>
                </div>
                <p className="shrink-0 text-sm text-stone-600">{menit(satu.dibuat_pada, kini)}</p>
              </div>
              <p className="mt-2 mb-3 truncate text-base">{satu.hitung.siap.map((b) => `${b.jumlah}x ${b.nama_menu}`).join(', ')}</p>
              <button
                type="button"
                className="mt-auto min-h-14 w-full rounded-xl border-2 border-utama text-lg font-semibold"
                onClick={() => setDibukaId(satu.id)}
              >
                Terima {formatRupiah(satu.total)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {dibuka && <LembarKonfirmasi token={token} pesanan={dibuka} onTutup={() => setDibukaId(null)} onSelesai={onBerubah} />}
    </section>
  );
}
