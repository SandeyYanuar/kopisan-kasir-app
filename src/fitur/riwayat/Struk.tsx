import type { Cabang, Pesanan, Toko } from '../../data/jenis';
import { formatAngka, nomorTampil } from '../../lib/format';

type Properti = { toko: Toko; cabang: Cabang; pesanan: Pesanan };

const ZONA: Record<Cabang['zona_waktu'], string> = { WIB: 'Asia/Jakarta', WITA: 'Asia/Makassar', WIT: 'Asia/Jayapura' };

function Baris({ kiri, kanan, tebal }: { kiri: string; kanan: string; tebal?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${tebal ? 'font-bold' : ''}`}>
      <span>{kiri}</span>
      <span className="shrink-0 tabular-nums">{kanan}</span>
    </div>
  );
}

/** Struk seperti yang akan dicetak: nomor pesanan paling besar, lalu rincian dan pembayaran. */
export function Struk({ toko, cabang, pesanan }: Properti) {
  const waktu = new Date(pesanan.dibuat_pada).toLocaleString('id-ID', {
    timeZone: ZONA[cabang.zona_waktu],
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const bayar = pesanan.pembayaran;

  return (
    <article aria-label="Struk" className="w-80 max-w-full bg-white p-5 font-mono text-sm leading-relaxed text-stone-900 shadow-sm">
      <header className="text-center">
        <p className="text-base font-bold">{toko.nama}</p>
        <p>{cabang.nama}</p>
        {cabang.alamat && <p>{cabang.alamat}</p>}
        {toko.teks_kepala_struk && <p className="mt-1 whitespace-pre-line">{toko.teks_kepala_struk}</p>}
      </header>

      <div className="my-3 border-y border-dashed border-stone-400 py-3 text-center">
        <p className="text-xs uppercase tracking-widest">Nomor pesanan</p>
        <p className="text-5xl font-bold leading-tight">{nomorTampil(pesanan)}</p>
        {pesanan.status === 'dibatalkan' && <p className="mt-1 font-bold">DIBATALKAN</p>}
      </div>

      <Baris kiri={`${waktu} ${cabang.zona_waktu}`} kanan="" />
      <Baris kiri={`Kasir: ${pesanan.nama_kasir}`} kanan={pesanan.nama_meja ?? ''} />
      {pesanan.jenis_saluran === 'pesan_antar' && (
        <Baris kiri={`${pesanan.nama_saluran}${pesanan.nomor_pesanan_layanan ? ` ${pesanan.nomor_pesanan_layanan}` : ''}`} kanan="" />
      )}

      <ul className="my-3 flex flex-col gap-2 border-y border-dashed border-stone-400 py-3">
        {pesanan.baris.map((baris) => (
          <li key={baris.id}>
            <Baris kiri={`${baris.jumlah}x ${baris.nama_menu}`} kanan={formatAngka(baris.total_baris)} />
            {baris.pilihan.length > 0 && <p className="pl-4 text-stone-600">{baris.pilihan.map((p) => p.nama).join(', ')}</p>}
            {baris.catatan && <p className="pl-4 text-stone-600">Catatan: {baris.catatan}</p>}
          </li>
        ))}
      </ul>

      {pesanan.pajak > 0 && (
        <>
          <Baris kiri="Subtotal" kanan={formatAngka(pesanan.subtotal)} />
          <Baris kiri="Pajak" kanan={formatAngka(pesanan.pajak)} />
        </>
      )}
      <Baris kiri="Total" kanan={formatAngka(pesanan.total)} tebal />
      {bayar ? (
        <>
          <Baris kiri={bayar.nama_cara_bayar} kanan={formatAngka(bayar.uang_diterima ?? bayar.jumlah)} />
          {bayar.kembalian !== null && <Baris kiri="Kembalian" kanan={formatAngka(bayar.kembalian)} />}
          {bayar.nomor_referensi && <Baris kiri="Ref" kanan={bayar.nomor_referensi} />}
        </>
      ) : (
        <Baris kiri="Dibayar lewat" kanan={pesanan.nama_saluran} />
      )}

      {toko.teks_kaki_struk && <p className="mt-3 whitespace-pre-line text-center">{toko.teks_kaki_struk}</p>}
    </article>
  );
}
