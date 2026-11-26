import { useEffect, useState } from 'react';
import type { HasilBukaSesi } from '../data/jenis';
import { pesanGalat } from '../lib/pesanGalat';
import { Pemutar } from './Rangka';

type Properti = {
  judul: string;
  keterangan?: string;
  /** Mengirim PIN ke server. Hasil gagal ditampilkan di sini; hasil berhasil ditangani pemanggil. */
  onKirim: (pin: string) => Promise<HasilBukaSesi>;
  onBatal?: () => void;
  labelBatal?: string;
};

const PANJANG_MIN = 4;
const PANJANG_MAKS = 6;

function pesanGagal(hasil: Exclude<HasilBukaSesi, { berhasil: true }>): string {
  switch (hasil.galat) {
    case 'pin_salah':
      return `PIN salah. Sisa ${hasil.sisaPercobaan} percobaan.`;
    case 'terkunci': {
      const jam = new Date(hasil.terkunciSampai).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      return `Terlalu banyak percobaan. Coba lagi setelah pukul ${jam}.`;
    }
    case 'pin_belum_diatur':
      return 'PIN belum diatur. Minta pemilik toko mengaturnya.';
  }
}

export function PapanPin({ judul, keterangan, onKirim, onBatal, labelBatal = 'Kembali' }: Properti) {
  const [pin, setPin] = useState('');
  const [pesan, setPesan] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);

  const kirim = async () => {
    if (pin.length < PANJANG_MIN || sibuk) return;
    setSibuk(true);
    setPesan(null);
    try {
      const hasil = await onKirim(pin);
      if (!hasil.berhasil) setPesan(pesanGagal(hasil));
    } catch (galat) {
      setPesan(pesanGalat(galat));
    } finally {
      setPin('');
      setSibuk(false);
    }
  };

  const tekan = (angka: string) => {
    setPesan(null);
    setPin((lama) => (lama.length < PANJANG_MAKS ? lama + angka : lama));
  };
  const hapus = () => setPin((lama) => lama.slice(0, -1));

  // Papan ketik fisik juga dapat dipakai.
  useEffect(() => {
    const tangani = (kejadian: KeyboardEvent) => {
      if (/^[0-9]$/.test(kejadian.key)) tekan(kejadian.key);
      else if (kejadian.key === 'Backspace') hapus();
      else if (kejadian.key === 'Enter') void kirim();
    };
    window.addEventListener('keydown', tangani);
    return () => window.removeEventListener('keydown', tangani);
  });

  const tombol = 'h-16 rounded-2xl bg-white text-2xl font-semibold shadow-sm active:bg-stone-200 disabled:opacity-40';

  return (
    <div className="kaca kaca-lapang mx-auto flex w-full max-w-xs flex-col items-center gap-5">
      <div className="text-center">
        <h2 className="text-xl font-semibold">{judul}</h2>
        {keterangan && <p className="mt-1 text-sm text-stone-600">{keterangan}</p>}
      </div>

      <div className="flex h-6 items-center gap-3" aria-label={`${pin.length} angka dimasukkan`}>
        {Array.from({ length: PANJANG_MAKS }, (_, i) => (
          <span
            key={i}
            className={`h-4 w-4 rounded-full ${i < pin.length ? 'bg-stone-900' : i < PANJANG_MIN ? 'bg-stone-300' : 'bg-stone-200'}`}
          />
        ))}
      </div>

      <p role="alert" className="min-h-10 text-center text-sm font-medium text-red-700">
        {pesan}
      </p>

      <div className="grid w-full grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((angka) => (
          <button key={angka} type="button" className={tombol} disabled={sibuk} onClick={() => tekan(angka)}>
            {angka}
          </button>
        ))}
        <button type="button" className={`${tombol} text-base`} disabled={sibuk || pin.length === 0} onClick={hapus}>
          Hapus
        </button>
        <button type="button" className={tombol} disabled={sibuk} onClick={() => tekan('0')}>
          0
        </button>
        <button
          type="button"
          className="h-16 rounded-2xl bg-utama text-base font-semibold text-utama-teks shadow-sm disabled:opacity-40"
          disabled={sibuk || pin.length < PANJANG_MIN}
          onClick={() => void kirim()}
        >
          {sibuk && <Pemutar />}
          Masuk
        </button>
      </div>

      {onBatal && (
        <button type="button" className="px-4 py-2 text-base font-medium text-stone-600 underline" onClick={onBatal}>
          {labelBatal}
        </button>
      )}
    </div>
  );
}
