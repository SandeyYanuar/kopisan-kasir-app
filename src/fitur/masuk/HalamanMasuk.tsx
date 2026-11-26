import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { daftarkanTablet, masukPemilik } from '../../data/masuk';
import { pesanGalat } from '../../lib/pesanGalat';
import { useSesi } from '../../sesi/Sesi';
import { Maskot } from './Maskot';
import './masuk.css';
import { Pemutar } from '../../ui/Rangka';

type Cara = 'tablet' | 'pemilik';
type Tahap = 'awal' | 'masuk' | 'jemput' | 'pegang' | 'siap' | 'tarik' | 'sandar';

/** Lama tiap tahap pembukaan, sama dengan lama gerakannya di masuk.css. */
// "awal" hanya menaruh barista di luar layar selama satu-dua bingkai, supaya langkah pertamanya ikut bergerak halus.
const LAMA: Record<Exclude<Tahap, 'sandar'>, number> = { awal: 50, masuk: 1300, jemput: 1350, pegang: 380, siap: 400, tarik: 1500 };
const BERIKUT: Record<Exclude<Tahap, 'sandar'>, Tahap> = {
  awal: 'masuk', masuk: 'jemput', jemput: 'pegang', pegang: 'siap', siap: 'tarik', tarik: 'sandar',
};
const KUNCI_SUDAH_TAMPIL = 'kasir:pembukaan-masuk';

/** Pembukaan hanya diputar sekali per jendela, di layar lebar, dan bila gerakan tidak dikurangi. */
function tahapAwal(): Tahap {
  try {
    if (window.sessionStorage.getItem(KUNCI_SUDAH_TAMPIL)) return 'sandar';
  } catch {
    return 'sandar';
  }
  const sempit = window.matchMedia('(max-width: 767px)').matches;
  const tenang = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return sempit || tenang ? 'sandar' : 'awal';
}

function Ikon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-500"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const ikonKunci = (
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>
);
const ikonSurat = (
  <>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="m4 7 8 6 8-6" />
  </>
);
const ikonTablet = (
  <>
    <rect x="4" y="3" width="16" height="18" rx="2.5" />
    <path d="M10.5 17.5h3" />
  </>
);

const isian =
  'h-14 w-full rounded-xl border border-transparent bg-white pl-12 pr-4 text-base text-stone-900 shadow-sm outline-none placeholder:text-stone-400 focus:border-utama';

/** Layar pertama pada perangkat yang belum masuk: daftarkan tablet cabang, atau masuk sebagai pemilik toko. */
export function HalamanMasuk() {
  const { muatUlang, keadaan } = useSesi();
  const catatan = keadaan.jenis === 'belum_masuk' ? keadaan.catatan : undefined;
  const [tahap, setTahap] = useState<Tahap>(tahapAwal);
  const [cara, setCara] = useState<Cara>('tablet');
  const [kode, setKode] = useState('');
  const [email, setEmail] = useState('');
  const [kataSandi, setKataSandi] = useState('');
  const [pesan, setPesan] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);

  // Maju ke tahap berikutnya; ketukan atau tombol apa pun melompat langsung ke akhir.
  useEffect(() => {
    if (tahap === 'sandar') {
      try {
        window.sessionStorage.setItem(KUNCI_SUDAH_TAMPIL, '1');
      } catch {
        // Penyimpanan tidak tersedia: pembukaan akan diputar lagi lain kali, tidak apa-apa.
      }
      return;
    }
    const pengatur = window.setTimeout(() => setTahap(BERIKUT[tahap]), LAMA[tahap]);
    const lewati = () => setTahap('sandar');
    window.addEventListener('pointerdown', lewati);
    window.addEventListener('keydown', lewati);
    return () => {
      window.clearTimeout(pengatur);
      window.removeEventListener('pointerdown', lewati);
      window.removeEventListener('keydown', lewati);
    };
  }, [tahap]);

  const kirim = async (kejadian: FormEvent) => {
    kejadian.preventDefault();
    setSibuk(true);
    setPesan(null);
    try {
      if (cara === 'tablet') await daftarkanTablet(kode);
      else await masukPemilik(email, kataSandi);
      await muatUlang();
    } catch (galat) {
      setPesan(pesanGalat(galat));
    } finally {
      setSibuk(false);
    }
  };

  const tab = (nilai: Cara, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={cara === nilai}
      className={`min-h-11 flex-1 rounded-lg px-3 text-base font-semibold ${cara === nilai ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'}`}
      onClick={() => {
        setCara(nilai);
        setPesan(null);
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="masuk flex min-h-full items-center justify-center p-6" data-tahap={tahap} data-testid="halaman-masuk">
      <div className="relative w-full max-w-md">
        <Maskot />
        <div className="masuk-form">
          <div className="masuk-isi">
            <h1 className="text-center text-4xl font-medium tracking-tight">Masuk</h1>
            <p className="mx-auto mt-3 max-w-xs text-center text-sm font-bold leading-snug">
              {cara === 'tablet'
                ? 'Isi kode dari pemilik toko untuk mendaftarkan tablet kasir ini.'
                : 'Masuk dengan akun pemilik toko untuk mengatur menu dan melihat penjualan.'}
            </p>

            {catatan && (
              <p role="status" className="mt-4 rounded-xl bg-amber-100 px-4 py-3 text-sm font-medium text-amber-900">
                {catatan}
              </p>
            )}

            <div role="tablist" className="mt-5 flex gap-1 rounded-xl bg-stone-200 p-1">
              {tab('tablet', 'Tablet cabang')}
              {tab('pemilik', 'Pemilik toko')}
            </div>

            <form className="mt-4 flex flex-col gap-3" onSubmit={(kejadian) => void kirim(kejadian)}>
              {cara === 'tablet' ? (
                <label className="flex flex-col gap-2">
                  <span className="text-center text-sm font-bold">Kode pendaftaran *</span>
                  <span className="relative">
                    <Ikon>{ikonTablet}</Ikon>
                    <input
                      className={`${isian} font-mono text-lg uppercase tracking-widest`}
                      value={kode}
                      onChange={(kejadian) => setKode(kejadian.target.value.replace(/\s/g, '').toUpperCase())}
                      maxLength={10}
                      placeholder="10 karakter"
                      autoCapitalize="characters"
                      autoComplete="off"
                      required
                    />
                  </span>
                  <span className="text-center text-sm text-stone-600">
                    Dibuat pemilik toko di Pengaturan, bagian Tablet. Berlaku 15 menit.
                  </span>
                </label>
              ) : (
                <>
                  <label className="flex flex-col gap-2">
                    <span className="text-center text-sm font-bold">Email *</span>
                    <span className="relative">
                      <Ikon>{ikonSurat}</Ikon>
                      <input
                        className={isian}
                        type="email"
                        value={email}
                        onChange={(kejadian) => setEmail(kejadian.target.value)}
                        placeholder="Misalnya: nama@toko.com"
                        autoComplete="username"
                        required
                      />
                    </span>
                  </label>
                  <label className="flex flex-col gap-2">
                    <span className="text-center text-sm font-bold">Kata sandi *</span>
                    <span className="relative">
                      <Ikon>{ikonKunci}</Ikon>
                      <input
                        className={isian}
                        type="password"
                        value={kataSandi}
                        onChange={(kejadian) => setKataSandi(kejadian.target.value)}
                        placeholder="Kata sandi"
                        autoComplete="current-password"
                        required
                      />
                    </span>
                  </label>
                </>
              )}

              <p role="alert" className="min-h-5 text-center text-sm font-medium text-red-700">
                {pesan}
              </p>
              <button
                type="submit"
                className="h-14 w-full rounded-xl bg-utama text-lg font-semibold text-utama-teks shadow-sm active:scale-[0.98] disabled:opacity-50"
                disabled={sibuk}
              >
                {sibuk && <Pemutar />}
                {cara === 'tablet' ? 'Daftarkan tablet ini' : 'Masuk'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
