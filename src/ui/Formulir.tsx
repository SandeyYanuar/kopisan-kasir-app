import { useCallback, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { pesanGalat } from '../lib/pesanGalat';

export const kelasIsian =
  'min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base outline-none focus:border-utama disabled:bg-stone-100';

export function Isian({ label, bantuan, className, ...lain }: { label: string; bantuan?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium text-stone-700">
      {label}
      <input className={`${kelasIsian} ${className ?? ''}`} {...lain} />
      {bantuan && <span className="text-sm font-normal text-stone-500">{bantuan}</span>}
    </label>
  );
}

/** Isian rupiah bulat; mengembalikan `null` bila dikosongkan. */
export function IsianRupiah({
  label, nilai, onUbah, bantuan, wajib,
}: { label: string; nilai: number | null; onUbah: (nilai: number | null) => void; bantuan?: string; wajib?: boolean }) {
  return (
    <Isian
      label={label}
      bantuan={bantuan}
      inputMode="numeric"
      required={wajib}
      value={nilai === null ? '' : String(nilai)}
      onChange={(kejadian) => {
        const angka = kejadian.target.value.replace(/\D/g, '').slice(0, 9);
        onUbah(angka === '' ? null : Number(angka));
      }}
    />
  );
}

/** `teks` menggantikan tulisan yang tampil bila `label` (yang dibacakan pembaca layar) terlalu panjang untuk diulang di tiap baris. */
export function Saklar({ label, teks, nilai, onUbah, disabled }: { label: string; teks?: string; nilai: boolean; onUbah: (nilai: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={nilai}
      aria-label={label}
      disabled={disabled}
      className="flex min-h-12 items-center gap-3 text-left text-base disabled:opacity-50"
      onClick={() => onUbah(!nilai)}
    >
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${nilai ? 'bg-stone-900' : 'bg-stone-300'}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${nilai ? 'left-[1.375rem]' : 'left-0.5'}`} />
      </span>
      <span>{teks ?? label}</span>
    </button>
  );
}

type PropertiTombol = ButtonHTMLAttributes<HTMLButtonElement> & { ragam?: 'utama' | 'biasa' | 'bahaya' };

export function Tombol({ ragam = 'biasa', className, type = 'button', ...lain }: PropertiTombol) {
  const warna =
    ragam === 'utama'
      ? 'bg-utama text-utama-teks'
      : ragam === 'bahaya'
        ? 'border-2 border-red-300 text-red-800'
        : 'border-2 border-stone-300 bg-white text-stone-800';
  return <button type={type} className={`min-h-12 rounded-xl px-4 text-base font-semibold disabled:opacity-50 ${warna} ${className ?? ''}`} {...lain} />;
}

export function Bagian({ judul, keterangan, aksi, children }: { judul: string; keterangan?: string; aksi?: ReactNode; children: ReactNode }) {
  const id = `bagian-${judul.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <section aria-labelledby={id} className="rounded-2xl bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={id} className="text-xl font-semibold">
            {judul}
          </h2>
          {keterangan && <p className="mt-1 text-sm text-stone-600">{keterangan}</p>}
        </div>
        {aksi}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function PesanGalat({ pesan }: { pesan: string | null }) {
  if (!pesan) return null;
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
      {pesan}
    </p>
  );
}

/** Menjalankan tindakan yang menulis ke server sambil mengurus keadaan sibuk dan pesan galatnya. */
export function useAksi() {
  const [sibuk, setSibuk] = useState(false);
  const [pesan, setPesan] = useState<string | null>(null);
  const jalankan = useCallback(async (aksi: () => Promise<void>): Promise<boolean> => {
    setSibuk(true);
    setPesan(null);
    try {
      await aksi();
      return true;
    } catch (galat) {
      setPesan(pesanGalat(galat));
      return false;
    } finally {
      setSibuk(false);
    }
  }, []);
  return { sibuk, pesan, jalankan, hapusPesan: () => setPesan(null) };
}

/** Melempar galat bila jawaban Supabase gagal; dipakai di dalam `jalankan`. */
export function pastikan<T extends { error: { message: string } | null }>(jawaban: T): T {
  if (jawaban.error) throw new Error(jawaban.error.message);
  return jawaban;
}
