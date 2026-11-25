import { useCallback, useEffect, useRef, useState } from 'react';
import type { Cabang, Pesanan, Toko } from '../../data/jenis';
import { muatPesanan, pantauPesanan } from '../../data/pesanan';
import { hariUsaha } from '../../lib/hariUsaha';
import { pesanGalat } from '../../lib/pesanGalat';

/** Hari usaha yang sedang berjalan di sebuah cabang; berganti sendiri saat jamnya tiba. */
export function useHariUsaha(toko: Toko, cabang: Cabang | null): string | null {
  const hitung = useCallback(
    () => (cabang ? hariUsaha(new Date(), cabang.zona_waktu, toko.jam_ganti_hari) : null),
    [cabang, toko.jam_ganti_hari],
  );
  const [hari, setHari] = useState(hitung);
  useEffect(() => {
    setHari(hitung());
    const pengatur = window.setInterval(() => setHari(hitung()), 30_000);
    return () => window.clearInterval(pengatur);
  }, [hitung]);
  return hari;
}

/** Jeda muat ulang cadangan bila pembaruan seketika tidak sampai. */
const JEDA_CADANGAN = 20_000;

/**
 * Pesanan sebuah cabang pada satu hari usaha. Diperbarui seketika saat ada perubahan,
 * dengan muat ulang berkala sebagai cadangan.
 */
export function usePesanan(cabangId: string | null, hari: string | null, seketika = true) {
  const [pesanan, setPesanan] = useState<Pesanan[] | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const urutan = useRef(0);

  const muat = useCallback(async () => {
    if (!cabangId || !hari) return;
    const ini = ++urutan.current;
    try {
      const hasil = await muatPesanan(cabangId, hari);
      // Jawaban yang lebih lama tidak boleh menimpa yang lebih baru.
      if (ini === urutan.current) {
        setPesanan(hasil);
        setGalat(null);
      }
    } catch (kesalahan) {
      if (ini === urutan.current) setGalat(pesanGalat(kesalahan));
    }
  }, [cabangId, hari]);

  useEffect(() => {
    setPesanan(null);
    void muat();
    if (!cabangId || !seketika) return;
    const berhenti = pantauPesanan(cabangId, () => void muat());
    const pengatur = window.setInterval(() => void muat(), JEDA_CADANGAN);
    return () => {
      berhenti();
      window.clearInterval(pengatur);
    };
  }, [cabangId, muat, seketika]);

  return { pesanan, galat, muatUlang: muat };
}
