import { useEffect, type ReactNode } from 'react';

type Properti = { judul: string; onTutup: () => void; children: ReactNode; lebar?: 'sedang' | 'lebar' };

/** Lembar di atas layar (dialog) dengan latar gelap. Tombol Escape dan ketukan di latar menutupnya. */
export function Lembar({ judul, onTutup, children, lebar = 'sedang' }: Properti) {
  useEffect(() => {
    const tangani = (kejadian: KeyboardEvent) => {
      if (kejadian.key === 'Escape') onTutup();
    };
    window.addEventListener('keydown', tangani);
    return () => window.removeEventListener('keydown', tangani);
  }, [onTutup]);

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onPointerDown={onTutup}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={judul}
        className={`flex max-h-full w-full flex-col overflow-hidden rounded-t-3xl bg-stone-50 shadow-xl sm:rounded-3xl ${
          lebar === 'lebar' ? 'sm:max-w-4xl' : 'sm:max-w-xl'
        }`}
        onPointerDown={(kejadian) => kejadian.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-stone-200 px-5 py-4">
          <h2 className="text-xl font-semibold">{judul}</h2>
          <button type="button" className="rounded-lg px-3 py-2 text-base font-medium text-stone-600 hover:bg-stone-200" onClick={onTutup}>
            Tutup
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
      </div>
    </div>
  );
}
