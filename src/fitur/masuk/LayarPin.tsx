import { useState } from 'react';
import type { Pengguna } from '../../data/jenis';
import { useSesi } from '../../sesi/Sesi';
import { PapanPin } from '../../ui/PapanPin';

/** Layar pembuka tablet cabang: pilih nama, lalu masukkan PIN. */
export function LayarPin() {
  const { keadaan, masukDenganPin, bukaWewenang, keluarAkun, pemilikToko } = useSesi();
  const [dipilih, setDipilih] = useState<Pengguna | null>(null);
  const [melepas, setMelepas] = useState(false);
  if (keadaan.jenis !== 'tablet') return null;

  // Melepas perangkat dari cabang hanya dengan PIN pemilik toko, supaya tidak dilakukan sembarang orang.
  const lepaskan = async (pin: string) => {
    const hasil = await bukaWewenang(pin);
    if (hasil.berhasil) await keluarAkun();
    return hasil;
  };

  return (
    <div className="flex min-h-full flex-col">
      <header className="bilah-kaca px-6 py-4">
        <p className="text-xl font-semibold">{keadaan.toko.nama}</p>
        <p className="text-sm opacity-90">{keadaan.cabang.nama}</p>
      </header>

      <div className="flex flex-1 items-center justify-center p-6">
        {melepas ? (
          pemilikToko ? (
            <PapanPin
              judul="Lepaskan perangkat ini"
              keterangan={`Perangkat ini tidak lagi menjadi tablet ${keadaan.cabang.nama}. Masukkan PIN ${pemilikToko.nama}.`}
              onKirim={lepaskan}
              onBatal={() => setMelepas(false)}
              labelBatal="Tidak jadi"
            />
          ) : (
            <p className="kaca kaca-lapang text-stone-600">Toko ini belum punya pemilik toko yang aktif.</p>
          )
        ) : dipilih ? (
          <PapanPin
            judul={dipilih.nama}
            keterangan="Masukkan PIN Anda"
            onKirim={(pin) => masukDenganPin(dipilih.id, pin)}
            onBatal={() => setDipilih(null)}
            labelBatal="Bukan saya"
          />
        ) : (
          <div className="kaca kaca-lapang w-full max-w-2xl">
            <h1 className="text-center text-2xl font-semibold">Siapa yang bertugas?</h1>
            {keadaan.pengguna.length === 0 ? (
              <p className="mt-6 text-center text-stone-600">
                Belum ada kasir di cabang ini. Pemilik toko dapat menambahkannya di Pengaturan.
              </p>
            ) : (
              <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
                {keadaan.pengguna.map((orang) => (
                  <li key={orang.id}>
                    <button
                      type="button"
                      className="flex h-24 w-full flex-col items-center justify-center rounded-2xl bg-white px-3 shadow-sm active:bg-stone-200"
                      onClick={() => setDipilih(orang)}
                    >
                      <span className="text-xl font-semibold">{orang.nama}</span>
                      <span className="text-sm text-stone-600">
                        {orang.peran === 'pemilik_toko' ? 'Pemilik toko' : 'Kasir'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-10 text-center">
              <button
                type="button"
                className="min-h-11 px-4 text-sm font-medium text-stone-600 underline"
                onClick={() => setMelepas(true)}
              >
                Lepaskan perangkat ini dari cabang
              </button>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
