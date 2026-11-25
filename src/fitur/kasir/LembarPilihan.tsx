import { useState } from 'react';
import type { MenuKatalog } from '../../data/jenis';
import { formatAngka, formatRupiah } from '../../lib/format';
import { Lembar } from '../../ui/Lembar';
import { hargaDenganPilihan, JUMLAH_MAKS, periksaPilihan } from './keranjang';

type Properti = {
  menu: MenuKatalog;
  saluranId: string;
  onBatal: () => void;
  onTambah: (isi: { pilihanIds: string[]; jumlah: number; catatan: string }) => void;
};

/** Lembar untuk memilih ukuran, suhu, tambahan, jumlah, dan catatan sebuah menu. */
export function LembarPilihan({ menu, saluranId, onBatal, onTambah }: Properti) {
  // Kelompok wajib yang hanya punya satu pilihan langsung terpilih.
  const [pilihanIds, setPilihanIds] = useState<string[]>(() =>
    menu.kelompok.filter((k) => k.wajib && k.pilihan.length === 1).map((k) => k.pilihan[0]!.id),
  );
  const [jumlah, setJumlah] = useState(1);
  const [catatan, setCatatan] = useState('');

  const kurang = periksaPilihan(menu, pilihanIds);
  const satuan = hargaDenganPilihan(menu, saluranId, pilihanIds);

  const ketuk = (kelompokId: string, pilihanId: string) => {
    const kelompok = menu.kelompok.find((k) => k.id === kelompokId)!;
    setPilihanIds((lama) => {
      if (kelompok.pilih_banyak) {
        return lama.includes(pilihanId) ? lama.filter((id) => id !== pilihanId) : [...lama, pilihanId];
      }
      const lain = lama.filter((id) => !kelompok.pilihan.some((p) => p.id === id));
      // Pilihan tunggal yang tidak wajib dapat dilepas dengan mengetuknya lagi.
      return lama.includes(pilihanId) && !kelompok.wajib ? lain : [...lain, pilihanId];
    });
  };

  return (
    <Lembar judul={menu.nama} onTutup={onBatal}>
      <div className="flex flex-col gap-5 p-5">
        {menu.kelompok.map((kelompok) => (
          <fieldset key={kelompok.id}>
            <legend className="text-base font-semibold">
              {kelompok.nama}{' '}
              <span className="text-sm font-normal text-stone-600">
                {kelompok.wajib ? '(wajib)' : kelompok.pilih_banyak ? '(boleh lebih dari satu)' : '(boleh dilewati)'}
              </span>
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {kelompok.pilihan.map((pilihan) => {
                const terpilih = pilihanIds.includes(pilihan.id);
                return (
                  <button
                    key={pilihan.id}
                    type="button"
                    aria-pressed={terpilih}
                    className={`min-h-14 rounded-xl border-2 px-4 py-2 text-left text-base font-medium ${
                      terpilih ? 'border-utama bg-utama text-utama-teks' : 'border-stone-300 bg-white'
                    }`}
                    onClick={() => ketuk(kelompok.id, pilihan.id)}
                  >
                    {pilihan.nama}
                    {pilihan.harga > 0 && <span className="ml-2 opacity-80">+{formatAngka(pilihan.harga)}</span>}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}

        <label className="flex flex-col gap-2">
          <span className="text-base font-semibold">Catatan</span>
          <input
            className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:border-utama"
            value={catatan}
            onChange={(kejadian) => setCatatan(kejadian.target.value)}
            maxLength={200}
            placeholder="Misalnya: kurang manis"
          />
        </label>

        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3" role="group" aria-label="Jumlah">
            <button
              type="button"
              aria-label="Kurangi jumlah"
              className="h-14 w-14 rounded-xl bg-white text-2xl font-semibold shadow-sm disabled:opacity-40"
              disabled={jumlah <= 1}
              onClick={() => setJumlah((j) => j - 1)}
            >
              −
            </button>
            <span className="w-10 text-center text-2xl font-semibold tabular-nums" aria-live="polite">
              {jumlah}
            </span>
            <button
              type="button"
              aria-label="Tambah jumlah"
              className="h-14 w-14 rounded-xl bg-white text-2xl font-semibold shadow-sm disabled:opacity-40"
              disabled={jumlah >= JUMLAH_MAKS}
              onClick={() => setJumlah((j) => j + 1)}
            >
              +
            </button>
          </div>
          <button
            type="button"
            className="min-h-14 flex-1 rounded-xl bg-utama px-5 text-lg font-semibold text-utama-teks disabled:opacity-50"
            disabled={kurang !== null}
            onClick={() => onTambah({ pilihanIds, jumlah, catatan })}
          >
            {kurang ?? `Tambah · ${formatRupiah(satuan * jumlah)}`}
          </button>
        </div>
      </div>
    </Lembar>
  );
}
