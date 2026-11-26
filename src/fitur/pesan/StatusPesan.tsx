import { useEffect, useState } from 'react';
import type { StatusMandiri } from '../../data/pesanSendiri';
import { formatNomorPesanan, formatRupiah } from '../../lib/format';
import { tampilanBayar, type TampilanBayar } from '../../perangkat/pembayaranDaring';
import { Rangka } from '../../ui/Rangka';

const BATAS_BAYAR = 15 * 60_000;

function sisaWaktu(dibuat: string, kini: number): string {
  const sisa = Math.max(0, new Date(dibuat).getTime() + BATAS_BAYAR - kini);
  const menit = Math.floor(sisa / 60_000);
  const detik = Math.floor((sisa % 60_000) / 1000);
  return `${menit}.${String(detik).padStart(2, '0')}`;
}

function IsiPesanan({ pesanan }: { pesanan: StatusMandiri }) {
  return (
    <ul className="flex flex-col gap-1 text-base">
      {pesanan.baris.map((baris, i) => (
        <li key={i} className="flex justify-between gap-3">
          <span className="min-w-0">
            <span className="font-medium">
              {baris.jumlah}x {baris.nama_menu}
            </span>
            {baris.pilihan.length > 0 && <span className="text-stone-600"> ({baris.pilihan.map((p) => p.nama).join(', ')})</span>}
            {baris.catatan && <span className="block text-sm text-stone-600">Catatan: {baris.catatan}</span>}
          </span>
          <span className="shrink-0 tabular-nums">{formatRupiah(baris.harga_satuan * baris.jumlah)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Menunggu pembayaran: total, kode pesanan, dan apa pun yang diminta penyedia pembayaran untuk ditampilkan. */
function Bayar({ pesanan, kini }: { pesanan: StatusMandiri; kini: number }) {
  const [tampilan, setTampilan] = useState<TampilanBayar | null>(null);
  useEffect(() => {
    let batal = false;
    void tampilanBayar({ total: pesanan.total, kodePesanan: pesanan.kode }).then((hasil) => {
      if (!batal) setTampilan(hasil);
    });
    return () => {
      batal = true;
    };
  }, [pesanan.total, pesanan.kode]);

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm" aria-label={`Pembayaran pesanan ${pesanan.kode}`}>
      <p className="text-sm font-semibold uppercase tracking-wide text-amber-800">Menunggu pembayaran</p>
      <p className="mt-2 text-sm text-stone-600">Total yang harus dibayar</p>
      <p className="text-4xl font-bold tabular-nums">{formatRupiah(pesanan.total)}</p>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-stone-100 px-4 py-3">
        <div>
          <p className="text-sm text-stone-600">Kode pesanan</p>
          <p className="text-2xl font-bold tracking-widest" data-testid="kode-pesanan">
            {pesanan.kode}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm text-stone-600">{pesanan.nama_meja}</p>
          <p className="text-sm text-stone-600">Sisa waktu {sisaWaktu(pesanan.dibuat_pada, kini)}</p>
        </div>
      </div>

      {tampilan === null ? (
        <Rangka className="mt-4 h-48 w-full" />
      ) : tampilan.jenis === 'tunjukkan_ke_kasir' ? (
        <>
          <p className="mt-4 text-base font-medium">Tunjukkan layar ini ke kasir, lalu bayar dengan QRIS di kasir.</p>
          <p className="mt-1 text-sm text-stone-600">Pesanan mulai dibuat setelah kasir menerima pembayaran. Halaman ini berganti sendiri.</p>
          {tampilan.gambarQris && (
            <figure className="mt-4 flex flex-col items-center">
              <img src={tampilan.gambarQris} alt="Contoh kode QRIS" className="h-48 w-48 rounded-xl bg-white p-2" />
              {tampilan.keteranganQris && <figcaption className="mt-2 text-center text-sm text-stone-600">{tampilan.keteranganQris}</figcaption>}
            </figure>
          )}
        </>
      ) : (
        <p className="mt-4 text-base font-medium">Pindai kode QRIS di bawah dengan aplikasi bank atau dompet Anda.</p>
      )}

      <details className="mt-4">
        <summary className="cursor-pointer text-base font-semibold">Lihat isi pesanan</summary>
        <div className="mt-2">
          <IsiPesanan pesanan={pesanan} />
        </div>
      </details>
    </section>
  );
}

const LANGKAH = [
  { status: 'sedang_dibuat', nama: 'Sedang dibuat' },
  { status: 'siap_diambil', nama: 'Siap diambil' },
  { status: 'sudah_diambil', nama: 'Sudah diambil' },
] as const;

function Berjalan({ pesanan }: { pesanan: StatusMandiri & { pesanan: NonNullable<StatusMandiri['pesanan']> } }) {
  const p = pesanan.pesanan;
  if (p.status === 'dibatalkan') {
    return (
      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <p className="text-lg font-semibold text-red-800">Pesanan dibatalkan</p>
        <p className="mt-1 text-base text-stone-700">Silakan hubungi kasir.</p>
      </section>
    );
  }
  const posisi = LANGKAH.findIndex((l) => l.status === p.status);
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm" aria-label={`Status pesanan ${formatNomorPesanan(p.nomor, p.kode_cabang)}`}>
      <p className="text-sm text-stone-600">Nomor pesanan · {pesanan.nama_meja}</p>
      <p className="text-6xl font-bold leading-tight tabular-nums" data-testid="nomor-pesanan-pelanggan">
        {formatNomorPesanan(p.nomor, p.kode_cabang)}
      </p>
      <p className="mt-1 text-xl font-semibold" role="status">
        {p.status === 'siap_diambil' ? 'Pesanan Anda siap diambil' : p.status === 'sudah_diambil' ? 'Sudah diambil. Selamat menikmati.' : 'Sedang dibuat'}
      </p>
      <ol className="mt-4 flex gap-2" aria-hidden="true">
        {LANGKAH.map((langkah, i) => (
          <li key={langkah.status} className="flex-1">
            <span className={`block h-2 rounded-full ${i <= posisi ? 'bg-utama' : 'bg-stone-200'}`} />
            <span className={`mt-1 block text-xs ${i <= posisi ? 'font-semibold' : 'text-stone-500'}`}>{langkah.nama}</span>
          </li>
        ))}
      </ol>
      <details className="mt-4">
        <summary className="cursor-pointer text-base font-semibold">Lihat isi pesanan · {formatRupiah(pesanan.total)}</summary>
        <div className="mt-2">
          <IsiPesanan pesanan={pesanan} />
        </div>
      </details>
    </section>
  );
}

/** Semua pesanan milik HP ini: yang menunggu pembayaran, yang sedang berjalan, dan yang tidak jadi. */
export function StatusPesan({ pesanan, onPesanLagi, onLupakan }: { pesanan: StatusMandiri[]; onPesanLagi: () => void; onLupakan: (kunci: string) => void }) {
  const [kini, setKini] = useState(() => Date.now());
  useEffect(() => {
    const pengatur = window.setInterval(() => setKini(Date.now()), 1000);
    return () => window.clearInterval(pengatur);
  }, []);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3 p-4">
      {[...pesanan].reverse().map((satu) =>
        satu.status === 'menunggu' ? (
          <Bayar key={satu.kunci} pesanan={satu} kini={kini} />
        ) : satu.status === 'lunas' && satu.pesanan ? (
          <Berjalan key={satu.kunci} pesanan={{ ...satu, pesanan: satu.pesanan }} />
        ) : (
          <section key={satu.kunci} className="rounded-2xl bg-white p-5 shadow-sm">
            <p className="text-lg font-semibold">Pesanan {satu.kode} tidak dilanjutkan</p>
            <p className="mt-1 text-base text-stone-700">Pembayarannya tidak diterima. Silakan pesan lagi.</p>
            <button type="button" className="mt-3 min-h-11 rounded-xl border-2 border-stone-300 px-4 text-base font-semibold" onClick={() => onLupakan(satu.kunci)}>
              Hapus dari daftar
            </button>
          </section>
        ),
      )}
      <button type="button" className="min-h-14 rounded-xl bg-utama px-5 text-lg font-semibold text-utama-teks" onClick={onPesanLagi}>
        Pesan lagi
      </button>
    </div>
  );
}
