import { lazy } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { GerbangPemilik } from './fitur/masuk/GerbangPemilik';
import { LayarKasir } from './fitur/kasir/LayarKasir';
import { HalamanMasuk } from './fitur/masuk/HalamanMasuk';
import { LayarPin } from './fitur/masuk/LayarPin';
import { LayarPesanan } from './fitur/pesanan/LayarPesanan';
import { LayarRiwayat } from './fitur/riwayat/LayarRiwayat';
import { useSesi } from './sesi/Sesi';

// Layar pemilik toko jarang dibuka di tablet kasir, jadi baru diunduh saat dibutuhkan.
const LayarMenu = lazy(() => import('./fitur/menu/LayarMenu').then((m) => ({ default: m.LayarMenu })));
const LayarRingkasan = lazy(() => import('./fitur/ringkasan/LayarRingkasan').then((m) => ({ default: m.LayarRingkasan })));
const LayarPengaturan = lazy(() => import('./fitur/pengaturan/LayarPengaturan').then((m) => ({ default: m.LayarPengaturan })));

type Layar = { jalur: string; nama: string };

const LAYAR_KASIR: Layar[] = [
  { jalur: '/kasir', nama: 'Kasir' },
  { jalur: '/pesanan', nama: 'Pesanan' },
  { jalur: '/riwayat', nama: 'Riwayat' },
];

const LAYAR_PEMILIK: Layar[] = [
  { jalur: '/menu', nama: 'Menu' },
  { jalur: '/ringkasan', nama: 'Ringkasan' },
];

function PesanLayarPenuh({ teks, aksi }: { teks: string; aksi?: { label: string; jalankan: () => void } }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg text-stone-700">{teks}</p>
      {aksi && (
        <button type="button" className="rounded-xl bg-utama px-5 py-3 font-semibold text-utama-teks" onClick={aksi.jalankan}>
          {aksi.label}
        </button>
      )}
    </div>
  );
}

export function Aplikasi() {
  const { keadaan, muatUlang, sesiKasir, gantiKasir, keluarAkun } = useSesi();

  if (keadaan.jenis === 'memuat') return <PesanLayarPenuh teks="Memuat" />;
  if (keadaan.jenis === 'galat') {
    return <PesanLayarPenuh teks={keadaan.pesan} aksi={{ label: 'Coba lagi', jalankan: () => void muatUlang() }} />;
  }
  if (keadaan.jenis === 'belum_masuk') return <HalamanMasuk />;
  if (keadaan.jenis === 'tablet' && !sesiKasir) return <LayarPin />;

  const diTablet = keadaan.jenis === 'tablet';
  const layarUmum = diTablet ? LAYAR_KASIR : LAYAR_KASIR.filter((l) => l.jalur === '/riwayat');
  const semuaLayar = [...layarUmum, ...LAYAR_PEMILIK, { jalur: '/pengaturan', nama: 'Pengaturan' }];
  const awal = diTablet ? '/kasir' : '/ringkasan';

  return (
    <div className="flex h-full flex-col">
      <header className="bilah-kaca">
        <div className="flex items-center justify-between gap-3 px-4 pt-3">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{keadaan.toko.nama}</p>
            <p className="truncate text-sm opacity-90">
              {diTablet ? `${keadaan.cabang.nama} · ${sesiKasir?.nama}` : keadaan.pengguna.nama}
            </p>
          </div>
          <button
            type="button"
            className="shrink-0 rounded-lg bg-white/15 px-4 py-2 text-sm font-medium"
            onClick={diTablet ? gantiKasir : () => void keluarAkun()}
          >
            {diTablet ? 'Ganti kasir' : 'Keluar'}
          </button>
        </div>
        <nav className="mt-2 flex gap-1 overflow-x-auto px-3 pb-2" aria-label="Layar">
          {semuaLayar.map((layar) => (
            <NavLink
              key={layar.jalur}
              to={layar.jalur}
              className={({ isActive }) =>
                `shrink-0 rounded-lg px-4 py-2 text-base font-medium ${isActive ? 'bg-utama text-utama-teks' : 'hover:bg-white/10'}`
              }
            >
              {layar.nama}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="min-h-0 flex-1 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to={awal} replace />} />
          {layarUmum.map((layar) => (
            <Route
              key={layar.jalur}
              path={layar.jalur}
              element={
                layar.jalur === '/kasir' ? <LayarKasir /> : layar.jalur === '/pesanan' ? <LayarPesanan /> : <LayarRiwayat />
              }
            />
          ))}
          <Route element={<GerbangPemilik />}>
            <Route path="/menu" element={<LayarMenu />} />
            <Route path="/ringkasan" element={<LayarRingkasan />} />
            <Route path="/pengaturan" element={<LayarPengaturan />} />
          </Route>
          <Route path="*" element={<Navigate to={awal} replace />} />
        </Routes>
      </main>
    </div>
  );
}
