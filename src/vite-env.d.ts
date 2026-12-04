/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  /** Alamat umum aplikasi untuk isi QR meja; kosong berarti alamat yang sedang dibuka. */
  readonly VITE_ALAMAT_APLIKASI?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
