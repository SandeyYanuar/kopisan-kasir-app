import { Suspense, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useSesi } from '../../sesi/Sesi';
import { PapanPin } from '../../ui/PapanPin';
import { RangkaLayar } from '../../ui/Rangka';

/**
 * Menjaga layar pemilik toko di tablet cabang: meminta PIN pemilik saat dibuka,
 * dan mengunci lagi begitu bagian ini ditinggalkan. Akun pemilik toko sendiri lewat tanpa PIN.
 */
export function GerbangPemilik() {
  const { keadaan, bolehPemilik, bukaWewenang, kunciPemilik, pemilikToko } = useSesi();
  const navigasi = useNavigate();
  const diTablet = keadaan.jenis === 'tablet';

  useEffect(() => {
    if (!diTablet) return;
    return kunciPemilik;
  }, [diTablet, kunciPemilik]);

  // Batas tunggu berada di dalam gerbang: saat layar pemilik masih diunduh, gerbangnya sendiri
  // tidak ikut disembunyikan, sehingga wewenang yang baru dibuka tidak terkunci lagi.
  if (bolehPemilik) {
    return (
      <Suspense fallback={<RangkaLayar />}>
        <Outlet />
      </Suspense>
    );
  }

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      {pemilikToko ? (
        <PapanPin
          judul="Khusus pemilik toko"
          keterangan={`Masukkan PIN ${pemilikToko.nama}`}
          onKirim={bukaWewenang}
          onBatal={() => navigasi('/kasir')}
          labelBatal="Kembali ke kasir"
        />
      ) : (
        <p className="kaca kaca-lapang text-stone-600">Toko ini belum punya pemilik toko yang aktif.</p>
      )}
    </div>
  );
}
