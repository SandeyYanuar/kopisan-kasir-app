import type { ReactNode } from 'react';

/**
 * Tanda sedang memuat tanpa tulisan: balok berdenyut yang menempati tempat isi yang akan datang,
 * sehingga layar tidak melompat saat datanya tiba.
 */
export function Rangka({ className = '', terang = false }: { className?: string; terang?: boolean }) {
  return <span aria-hidden="true" className={`rangka block ${terang ? 'rangka-terang' : ''} ${className}`} />;
}

/** Pembungkus rangka; pembaca layar tetap mendengar "Memuat" walau tidak ada tulisannya. */
export function SedangMemuat({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-label="Memuat" aria-busy="true" className={className}>
      {children}
    </div>
  );
}

const urut = (jumlah: number) => Array.from({ length: jumlah }, (_, i) => i);
const LEBAR = ['w-2/3', 'w-1/2', 'w-3/5', 'w-2/5'];

/** Putaran kecil di dalam tombol yang sedang bekerja; tulisan tombolnya tidak berubah. */
export function Pemutar() {
  return <span aria-hidden="true" className="pemutar" />;
}

/** Baris daftar: judul dan keterangan di kiri, angka di kanan. */
export function RangkaBaris({ jumlah = 4, className = 'rounded-2xl bg-white px-4 py-3 shadow-sm' }: { jumlah?: number; className?: string }) {
  return (
    <>
      {urut(jumlah).map((i) => (
        <li key={i} aria-hidden="true" className={`flex items-center gap-4 ${className}`}>
          <span className="min-w-0 flex-1">
            <Rangka className={`h-5 ${LEBAR[i % LEBAR.length]}`} />
            <Rangka className="mt-2 h-4 w-1/3" />
          </span>
          <Rangka className="h-6 w-20 shrink-0" />
        </li>
      ))}
    </>
  );
}

/** Aplikasi baru dibuka dan belum tahu siapa yang masuk. */
export function RangkaAwal() {
  return (
    <SedangMemuat className="flex h-full items-center justify-center p-6">
      <div className="kaca kaca-lapang flex w-64 flex-col items-center gap-4">
        <Rangka className="h-16 w-16 !rounded-full" />
        <Rangka className="h-5 w-40" />
        <Rangka className="h-4 w-28" />
      </div>
    </SedangMemuat>
  );
}

/** Layar pemilik toko yang masih diunduh atau menunggu datanya. */
export function RangkaLayar({ lebar = 'max-w-5xl' }: { lebar?: string }) {
  return (
    <SedangMemuat className={`kaca mx-auto flex flex-col gap-4 p-4 sm:p-6 ${lebar}`}>
      <div className="flex items-center justify-between gap-3">
        <Rangka className="h-8 w-40" />
        <Rangka className="h-11 w-48" />
      </div>
      <div className="flex gap-2">
        {urut(3).map((i) => (
          <Rangka key={i} className="h-11 w-24" />
        ))}
      </div>
      <ul className="flex flex-col gap-2">
        <RangkaBaris jumlah={5} />
      </ul>
    </SedangMemuat>
  );
}

/** Layar Kasir: deretan kategori, kartu menu, dan panel pesanan baru. */
export function RangkaKasir() {
  return (
    <SedangMemuat className="grid h-full grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-1">
      <div className="flex min-h-0 flex-col">
        {/* Memakai ul/li, bukan div: div putih mendapat efek buram di baliknya, terlalu berat untuk selusin kartu. */}
        <ul className="flex gap-2 p-3">
          {urut(4).map((i) => (
            <li key={i} className="h-12 w-28 shrink-0 rounded-xl bg-white shadow-sm" />
          ))}
        </ul>
        <ul className="grid auto-rows-min grid-cols-2 gap-3 overflow-hidden p-3 pt-0 sm:grid-cols-3 xl:grid-cols-4">
          {urut(12).map((i) => (
            <li key={i} className="flex h-24 flex-col justify-between rounded-2xl bg-white p-3 shadow-sm">
              <Rangka className={`h-5 ${LEBAR[i % LEBAR.length]}`} />
              <Rangka className="h-4 w-16" />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex max-h-[45vh] min-h-40 flex-col gap-4 border-t border-stone-200 bg-white p-4 lg:max-h-none lg:border-l lg:border-t-0">
        <div className="flex gap-2">
          <Rangka className="h-11 w-24" />
          <Rangka className="h-11 w-24" />
        </div>
        <Rangka className="h-5 w-3/4" />
        <Rangka className="h-5 w-1/2" />
        <Rangka className="mt-auto h-14 w-full" />
      </div>
    </SedangMemuat>
  );
}

/** Layar Pesanan: dua kolom kartu pesanan. */
export function RangkaPesanan() {
  return (
    <SedangMemuat className="grid min-h-0 flex-1 grid-cols-1 divide-stone-200 md:grid-cols-2 md:divide-x">
      {urut(2).map((kolom) => (
        <div key={kolom} className="flex min-h-0 flex-col">
          <div className="kaca kaca-rapat mx-4 mt-4 w-fit px-4 py-2">
            <Rangka className="h-7 w-40" />
          </div>
          <ul className="grid auto-rows-min gap-3 p-4 xl:grid-cols-2">
            {urut(2).map((i) => (
              <li key={i} className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm">
                <Rangka className="h-10 w-20" />
                <Rangka className="h-5 w-3/4" />
                <Rangka className="h-5 w-1/2" />
                <Rangka className="h-14 w-full" />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </SedangMemuat>
  );
}

/** Layar Ringkasan: empat angka utama dan empat tabel. */
export function RangkaRingkasan() {
  return (
    <SedangMemuat className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {urut(4).map((i) => (
          <div key={i} className="rounded-2xl bg-white p-4 shadow-sm">
            <Rangka className="h-4 w-24" />
            <Rangka className="mt-2 h-8 w-32 max-w-full" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {urut(4).map((i) => (
          <div key={i} className="rounded-2xl bg-white p-4 shadow-sm">
            <Rangka className="h-6 w-36" />
            {urut(3).map((j) => (
              <div key={j} className="mt-4 flex justify-between gap-4">
                <Rangka className={`h-5 ${LEBAR[(i + j) % LEBAR.length]}`} />
                <Rangka className="h-5 w-16 shrink-0" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </SedangMemuat>
  );
}
