import { createClient } from '@supabase/supabase-js';

const alamat = import.meta.env.VITE_SUPABASE_URL;
const kunci = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!alamat || !kunci) {
  throw new Error('VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum diisi di .env');
}

/**
 * Token sesi pemilik toko di tablet cabang. Selama terisi, token ikut di setiap permintaan
 * sehingga server memperlakukan tablet ini sebagai pemilik toko (selama wewenangnya berlaku).
 */
let tokenPemilik: string | null = null;

export function aturTokenPemilik(token: string | null): void {
  tokenPemilik = token;
}

/**
 * Token sesi kasir yang sedang masuk di tablet cabang. Dengan token ini server mengizinkan
 * kasir mengubah menu dan mencatat namanya di log aktivitas.
 */
let tokenKasir: string | null = null;

export function aturTokenKasir(token: string | null): void {
  tokenKasir = token;
}

export const supabase = createClient(alamat, kunci, {
  global: {
    fetch: (masukan, pilihan) => {
      if (!tokenPemilik && !tokenKasir) return fetch(masukan, pilihan);
      const kepala = new Headers(pilihan?.headers);
      if (tokenPemilik) kepala.set('x-sesi-pemilik', tokenPemilik);
      if (tokenKasir) kepala.set('x-sesi-kasir', tokenKasir);
      return fetch(masukan, { ...pilihan, headers: kepala });
    },
  },
});
