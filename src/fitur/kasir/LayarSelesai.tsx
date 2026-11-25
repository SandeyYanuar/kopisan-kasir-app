import { useEffect, useState } from 'react';
import type { Cabang, Pesanan, Toko } from '../../data/jenis';
import { nomorTampil, formatRupiah } from '../../lib/format';
import { cetakStruk } from '../../perangkat/pencetak';
import { Struk } from '../riwayat/Struk';

type Properti = { toko: Toko; cabang: Cabang; pesanan: Pesanan; onBerikutnya: () => void };

/** Layar setelah lunas: nomor pesanan besar untuk disebutkan ke pelanggan, struk, dan pesanan berikutnya. */
export function LayarSelesai({ toko, cabang, pesanan, onBerikutnya }: Properti) {
  const [cetak, setCetak] = useState<'mencetak' | 'dicetak' | 'tanpa' | string>('mencetak');

  useEffect(() => {
    let batal = false;
    void cetakStruk({ toko, cabang, pesanan }).then((hasil) => {
      if (!batal) setCetak(hasil.dicetak ? 'dicetak' : (hasil.pesan ?? 'tanpa'));
    });
    return () => {
      batal = true;
    };
  }, [toko, cabang, pesanan]);

  const kembali = pesanan.pembayaran?.kembalian ?? null;

  return (
    <div className="grid h-full gap-6 overflow-auto p-6 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="kaca kaca-rapat flex flex-col items-center justify-center gap-4 self-center justify-self-center p-8 text-center">
        <p className="text-lg font-medium text-stone-600">Pesanan tercatat. Nomor pesanan:</p>
        <p className="text-[9rem] font-bold leading-none tabular-nums text-stone-900" data-testid="nomor-pesanan">
          {nomorTampil(pesanan)}
        </p>
        {kembali !== null && kembali > 0 && (
          <p className="text-2xl font-semibold">
            Kembalian <span className="tabular-nums">{formatRupiah(kembali)}</span>
          </p>
        )}
        <p className="text-base text-stone-600" role="status">
          {cetak === 'mencetak'
            ? 'Mencetak struk'
            : cetak === 'dicetak'
              ? 'Struk dicetak.'
              : cetak === 'tanpa'
                ? 'Printer belum tersambung. Sebutkan atau tuliskan nomor ini untuk pelanggan.'
                : `Struk tidak tercetak: ${cetak}. Sebutkan nomor ini untuk pelanggan; struk dapat dilihat lagi di Riwayat.`}
        </p>
        <button
          type="button"
          autoFocus
          className="mt-2 min-h-16 rounded-xl bg-utama px-10 text-xl font-semibold text-utama-teks"
          onClick={onBerikutnya}
        >
          Pesanan berikutnya
        </button>
      </div>
      <div className="flex items-start justify-center">
        <Struk toko={toko} cabang={cabang} pesanan={pesanan} />
      </div>
    </div>
  );
}
