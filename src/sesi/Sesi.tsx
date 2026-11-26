import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { aturTokenKasir, aturTokenPemilik } from '../data/supabase';
import {
  bukaSesi,
  keluar,
  muatKeadaan,
  perpanjangWewenang,
  tutupSesi,
  type Keadaan,
} from '../data/masuk';
import type { HasilBukaSesi, Pengguna, SesiPin } from '../data/jenis';
import { warnaTeksKontras } from '../lib/warna';
import { pesanGalat } from '../lib/pesanGalat';

export type KeadaanAplikasi = Keadaan | { jenis: 'memuat' } | { jenis: 'galat'; pesan: string };

/** Lama wewenang pemilik toko bertahan tanpa sentuhan. Server memakai batas yang sama. */
export const BATAS_DIAM_PEMILIK = 5 * 60_000;
const JEDA_PERPANJANG = 60_000;

type NilaiSesi = {
  keadaan: KeadaanAplikasi;
  muatUlang: () => Promise<void>;
  keluarAkun: () => Promise<void>;
  /** Pengguna yang sedang memegang tablet (kasir, atau pemilik toko yang ikut menjaga kasir). */
  sesiKasir: SesiPin | null;
  masukDenganPin: (penggunaId: string, pin: string) => Promise<HasilBukaSesi>;
  gantiKasir: () => void;
  /** Wewenang pemilik toko di tablet cabang; `null` berarti bagian pemilik terkunci. */
  sesiPemilik: SesiPin | null;
  bukaWewenang: (pin: string) => Promise<HasilBukaSesi>;
  kunciPemilik: () => void;
  /** Benar bila layar pemilik toko boleh tampil: akun pemilik, atau tablet dengan wewenang terbuka. */
  bolehPemilik: boolean;
  pemilikToko: Pengguna | null;
};

const Konteks = createContext<NilaiSesi | null>(null);

export function useSesi(): NilaiSesi {
  const nilai = useContext(Konteks);
  if (!nilai) throw new Error('useSesi dipakai di luar PenyediaSesi');
  return nilai;
}

export function PenyediaSesi({ children }: { children: ReactNode }) {
  const [keadaan, setKeadaan] = useState<KeadaanAplikasi>({ jenis: 'memuat' });
  const [sesiKasir, setSesiKasir] = useState<SesiPin | null>(null);
  const [sesiPemilik, setSesiPemilik] = useState<SesiPin | null>(null);
  const terakhirAktif = useRef(0);
  const terakhirPerpanjang = useRef(0);

  const kunciPemilik = useCallback(() => {
    setSesiPemilik((lama) => {
      if (lama) void tutupSesi(lama.token);
      return null;
    });
    aturTokenPemilik(null);
  }, []);

  const muatUlang = useCallback(async () => {
    try {
      setKeadaan(await muatKeadaan());
    } catch (galat) {
      setKeadaan({ jenis: 'galat', pesan: pesanGalat(galat) });
    }
  }, []);

  useEffect(() => {
    void muatUlang();
  }, [muatUlang]);

  // Warna utama toko diterapkan ke seluruh tampilan.
  const warna = 'toko' in keadaan ? keadaan.toko.warna_utama : null;
  useEffect(() => {
    if (!warna) return;
    const akar = document.documentElement.style;
    akar.setProperty('--warna-utama', warna);
    akar.setProperty('--warna-utama-teks', warnaTeksKontras(warna));
  }, [warna]);

  const pemilikToko = useMemo(() => {
    if (keadaan.jenis === 'pemilik') return keadaan.pengguna;
    if (keadaan.jenis === 'tablet') return keadaan.pengguna.find((p) => p.peran === 'pemilik_toko') ?? null;
    return null;
  }, [keadaan]);

  const masukDenganPin = useCallback(async (penggunaId: string, pin: string) => {
    const hasil = await bukaSesi(penggunaId, pin);
    if (hasil.berhasil) {
      // Dipasang sebelum layar berikutnya tampil, supaya permintaan pertamanya sudah membawa token.
      aturTokenKasir(hasil.sesi.token);
      setSesiKasir(hasil.sesi);
    }
    return hasil;
  }, []);

  const gantiKasir = useCallback(() => {
    kunciPemilik();
    aturTokenKasir(null);
    setSesiKasir((lama) => {
      if (lama) void tutupSesi(lama.token);
      return null;
    });
  }, [kunciPemilik]);

  const bukaWewenang = useCallback(
    async (pin: string): Promise<HasilBukaSesi> => {
      if (!pemilikToko) throw new Error('pengguna_tidak_ditemukan');
      const hasil = await bukaSesi(pemilikToko.id, pin);
      if (hasil.berhasil) {
        terakhirAktif.current = Date.now();
        terakhirPerpanjang.current = Date.now();
        aturTokenPemilik(hasil.sesi.token);
        setSesiPemilik(hasil.sesi);
      }
      return hasil;
    },
    [pemilikToko],
  );

  // Selama wewenang pemilik terbuka: sentuhan memperpanjangnya, diam lima menit menguncinya.
  const tokenPemilik = sesiPemilik?.token;
  useEffect(() => {
    if (!tokenPemilik) return;
    const catatAktif = () => {
      terakhirAktif.current = Date.now();
    };
    window.addEventListener('pointerdown', catatAktif);
    window.addEventListener('keydown', catatAktif);
    const pengatur = window.setInterval(() => {
      const kini = Date.now();
      if (kini - terakhirAktif.current >= BATAS_DIAM_PEMILIK) {
        kunciPemilik();
      } else if (terakhirAktif.current > terakhirPerpanjang.current && kini - terakhirPerpanjang.current >= JEDA_PERPANJANG) {
        terakhirPerpanjang.current = kini;
        perpanjangWewenang(tokenPemilik).catch(kunciPemilik);
      }
    }, 10_000);
    return () => {
      window.removeEventListener('pointerdown', catatAktif);
      window.removeEventListener('keydown', catatAktif);
      window.clearInterval(pengatur);
    };
  }, [tokenPemilik, kunciPemilik]);

  const keluarAkun = useCallback(async () => {
    gantiKasir();
    await keluar();
    document.documentElement.style.removeProperty('--warna-utama');
    document.documentElement.style.removeProperty('--warna-utama-teks');
    setKeadaan({ jenis: 'belum_masuk' });
  }, [gantiKasir]);

  const nilai = useMemo<NilaiSesi>(
    () => ({
      keadaan,
      muatUlang,
      keluarAkun,
      sesiKasir,
      masukDenganPin,
      gantiKasir,
      sesiPemilik,
      bukaWewenang,
      kunciPemilik,
      bolehPemilik: keadaan.jenis === 'pemilik' || sesiPemilik !== null,
      pemilikToko,
    }),
    [keadaan, muatUlang, keluarAkun, sesiKasir, masukDenganPin, gantiKasir, sesiPemilik, bukaWewenang, kunciPemilik, pemilikToko],
  );

  return <Konteks.Provider value={nilai}>{children}</Konteks.Provider>;
}
